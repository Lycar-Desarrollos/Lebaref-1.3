import { NextResponse } from "next/server";
import crypto from "crypto";
import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { firebaseConfig } from "@/lib/firebase";
import {
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  updateDoc,
} from "firebase/firestore";
import type { Quote } from "@/components/admin/quote-manager";
import type { PurchaseOrder } from "@/components/admin/purchase-order-manager";
import type { Solicitud } from "@/lib/solicitudes-tipos";
import {
  computeNextRunAt,
  describeScheduleCadence,
  resolveScheduleDateRange,
  type ReportScheduleConfig,
} from "@/lib/report-schedules";
import {
  buildEmailPayloadForReport,
  unifyComprasRecords,
} from "@/lib/reports-engine";
import type { ReportUserDirectoryEntry } from "@/lib/quotes-report-excel";
import { dispatchCorporateReportEmail } from "@/lib/report-mailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CRON_APP_NAME = "lebaref-cron-worker";
/**
 * Presupuesto seguro para Netlify Serverless (límite Free = 10s, Pro = 26s):
 * Procesa hasta 5 correos por ciclo o corta limpiamente a los 6.8s, guardando
 * cada envío individual en Firestore al instante para evitar duplicados o 504 Timeout.
 * El resto de la cola sale automáticamente en el siguiente pulso del Cron de cPanel.
 */
const MAX_EMAILS_PER_INVOCATION = 5;
const TIME_BUDGET_MS = 6_800;

function safeCompareSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getCronFirebaseApp(): FirebaseApp {
  const existing = getApps().find((a) => a.name === CRON_APP_NAME);
  if (existing) return existing;

  return initializeApp(firebaseConfig, CRON_APP_NAME);
}

async function runDueSchedules(req: Request) {
  const startedAt = Date.now();
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "CRON_SECRET no está configurado en las variables de entorno del servidor.",
      },
      { status: 503 }
    );
  }

  const url = new URL(req.url);
  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const headerToken = req.headers.get("x-cron-secret")?.trim() || "";
  const queryToken = url.searchParams.get("key")?.trim() || "";
  const candidateToken = bearerToken || headerToken || queryToken;

  if (!candidateToken || !safeCompareSecret(candidateToken, cronSecret)) {
    return NextResponse.json(
      { ok: false, error: "No autorizado para ejecutar trabajos programados." },
      { status: 401 }
    );
  }

  const cronEmail = process.env.CRON_FIREBASE_EMAIL?.trim();
  const cronPassword = process.env.CRON_FIREBASE_PASSWORD?.trim();
  if (!cronEmail || !cronPassword) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Faltan CRON_FIREBASE_EMAIL / CRON_FIREBASE_PASSWORD en las variables de entorno.",
      },
      { status: 503 }
    );
  }

  const app = getCronFirebaseApp();
  const auth = getAuth(app);
  await setPersistence(auth, inMemoryPersistence);
  if (
    !auth.currentUser ||
    auth.currentUser.email?.toLowerCase() !== cronEmail.toLowerCase()
  ) {
    await signInWithEmailAndPassword(auth, cronEmail, cronPassword);
  }

  const db = getFirestore(app);
  const usersSnap = await getDocs(collection(db, "users"));
  const now = Date.now();

  // Mapa mutable de programaciones por usuario para guardar checkpoint inmediato tras cada correo
  const userSchedulesMap = new Map<
    string,
    {
      data: Record<string, any>;
      schedules: ReportScheduleConfig[];
    }
  >();

  type QueuedJob = {
    uid: string;
    schedule: ReportScheduleConfig;
  };
  const dueQueue: QueuedJob[] = [];

  const allUsersDirectory: ReportUserDirectoryEntry[] = [];

  usersSnap.forEach((userDoc) => {
    const data = userDoc.data();
    allUsersDirectory.push({
      uid: userDoc.id,
      userCode: data.userCode,
      displayName: data.displayName,
      name: data.name,
      department: data.department,
      role: data.role,
    });
    const schedules: ReportScheduleConfig[] = Array.isArray(data.reportSchedules)
      ? data.reportSchedules
      : [];
    const dueForUser = schedules.filter(
      (s) => s.enabled && s.nextRunAt > 0 && s.nextRunAt <= now
    );
    if (dueForUser.length > 0) {
      userSchedulesMap.set(userDoc.id, { data, schedules: [...schedules] });
      dueForUser.forEach((schedule) => {
        dueQueue.push({ uid: userDoc.id, schedule });
      });
    }
  });

  if (dueQueue.length === 0) {
    return NextResponse.json({
      ok: true,
      checkedUsers: usersSnap.size,
      totalDueFound: 0,
      processedSchedules: 0,
      deferredToNextCycle: 0,
      elapsedMs: Date.now() - startedAt,
      timestamp: new Date(now).toISOString(),
    });
  }

  // Orden FIFO: primero los que llevan más tiempo vencidos
  dueQueue.sort((a, b) => a.schedule.nextRunAt - b.schedule.nextRunAt);

  // Cargar colecciones una sola vez para todo el lote
  const [quotesSnap, poSnap, solicitudesSnap] = await Promise.all([
    getDocs(collection(db, "quotes")),
    getDocs(collection(db, "purchase_orders")),
    getDocs(collection(db, "solicitudes")),
  ]);

  const allQuotes = quotesSnap.docs.map(
    (d) => ({ id: d.id, ...d.data() } as Quote)
  );
  const allPOs = poSnap.docs.map(
    (d) => ({ id: d.id, ...d.data() } as PurchaseOrder)
  );
  const allSolicitudes = solicitudesSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Solicitud),
  }));

  const dispatchedDetails: {
    userUid: string;
    scheduleId: string;
    reportType: string;
    recipients: string[];
    nextRunAt: string;
  }[] = [];

  for (const job of dueQueue) {
    if (dispatchedDetails.length >= MAX_EMAILS_PER_INVOCATION) {
      break;
    }
    if (
      dispatchedDetails.length > 0 &&
      Date.now() - startedAt >= TIME_BUDGET_MS
    ) {
      break;
    }

    const userEntry = userSchedulesMap.get(job.uid);
    if (!userEntry) continue;

    const isUserAdmin = userEntry.data.role === "admin";
    const perms = userEntry.data.permissions || {};
    const senderName =
      userEntry.data.displayName ||
      userEntry.data.name ||
      userEntry.data.email ||
      "Usuario LEBAREF";
    const senderEmail = userEntry.data.email || "";

    // Aislar estrictamente los registros que le corresponden según su rol y permisos
    const userQuotes = isUserAdmin
      ? allQuotes
      : allQuotes.filter((q) => q.userId === job.uid);

    const userPOs = isUserAdmin
      ? allPOs
      : allPOs.filter((po) => po.userId === job.uid);

    const canReadAllSolicitudes = Boolean(
      isUserAdmin ||
        perms.purchase_requests_encargado ||
        perms.purchase_requests_all ||
        perms.purchase_requests_jefe ||
        perms.purchase_requests_director ||
        perms.purchase_requests_direccion
    );

    const userSolicitudes = canReadAllSolicitudes
      ? allSolicitudes
      : allSolicitudes.filter((s) => s.solicitanteUid === job.uid);

    const unifiedCompras = unifyComprasRecords(userPOs, userSolicitudes);

    const sched = job.schedule;
    const dynamicRange = resolveScheduleDateRange(sched, new Date(now));
    const currentUserProfile: ReportUserDirectoryEntry = {
      uid: job.uid,
      userCode: userEntry.data.userCode,
      displayName: userEntry.data.displayName,
      name: userEntry.data.name,
      department: userEntry.data.department,
      role: userEntry.data.role,
    };
    const payload = buildEmailPayloadForReport({
      reportType: sched.reportType,
      range: dynamicRange,
      selectedClient:
        sched.reportType !== "purchases" ? sched.filterEntity : null,
      selectedSupplier:
        sched.reportType === "purchases" ? sched.filterEntity : null,
      quoteStatusFilter: sched.quoteStatusFilter || "ALL",
      visibleQuotes: userQuotes,
      unifiedCompras,
      isAdmin: isUserAdmin,
      attachPdf: sched.attachPdf,
      attachExcel: sched.attachExcel,
      currentUserUid: job.uid,
      currentUserProfile,
      usersDirectory: isUserAdmin ? allUsersDirectory : undefined,
    });

    const mailRes = await dispatchCorporateReportEmail({
      to: sched.recipients,
      subject: `[Reporte Programado] ${payload.defaultSubject}`,
      message:
        sched.customNote?.trim() ||
        `Hola,\n\nSe entrega automáticamente el ${payload.title.toLowerCase()} programado (${describeScheduleCadence(
          sched
        )}) correspondiente al periodo "${payload.periodLabel}".\n\nSaludos,\n${senderName}`,
      reportTitle: payload.title,
      periodLabel: payload.periodLabel,
      filterLabel: payload.filterLabel,
      senderName,
      senderEmail,
      metrics: payload.metrics,
      attachments: payload.attachments,
    });

    if (mailRes.ok) {
      const dispatchTime = Date.now();
      const nextRun = computeNextRunAt(
        { ...sched, lastSentAt: dispatchTime },
        new Date(dispatchTime + 1000)
      );
      userEntry.schedules = userEntry.schedules.map((item) =>
        item.id === sched.id
          ? {
              ...item,
              lastSentAt: dispatchTime,
              nextRunAt: nextRun,
              updatedAt: dispatchTime,
            }
          : item
      );

      // Checkpoint inmediato en Firestore tras cada correo individual para evitar duplicados
      await updateDoc(doc(db, "users", job.uid), {
        reportSchedules: userEntry.schedules,
      });

      dispatchedDetails.push({
        userUid: job.uid,
        scheduleId: sched.id,
        reportType: sched.reportType,
        recipients: mailRes.recipients,
        nextRunAt: new Date(nextRun).toISOString(),
      });
    }
  }

  return NextResponse.json({
    ok: true,
    checkedUsers: usersSnap.size,
    totalDueFound: dueQueue.length,
    processedSchedules: dispatchedDetails.length,
    deferredToNextCycle: Math.max(0, dueQueue.length - dispatchedDetails.length),
    elapsedMs: Date.now() - startedAt,
    dispatched: dispatchedDetails,
    timestamp: new Date(now).toISOString(),
  });
}

export async function GET(req: Request) {
  try {
    return await runDueSchedules(req);
  } catch (err: any) {
    console.error("Error en GET /api/reports/run-scheduled:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error interno ejecutando Cron." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    return await runDueSchedules(req);
  } catch (err: any) {
    console.error("Error en POST /api/reports/run-scheduled:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error interno ejecutando Cron." },
      { status: 500 }
    );
  }
}
