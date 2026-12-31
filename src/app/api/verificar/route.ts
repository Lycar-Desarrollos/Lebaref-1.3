import { NextResponse } from "next/server";
import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { firebaseConfig } from "@/lib/firebase";
import {
  buscarFolioEnFirestore,
  extraerFolioDeEscaneo,
} from "@/lib/verificador-folios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VERIFIER_APP_NAME = "lebaref-verifier-worker";

function getVerifierFirebaseApp(): FirebaseApp {
  const existing = getApps().find((a) => a.name === VERIFIER_APP_NAME);
  if (existing) return existing;
  return initializeApp(firebaseConfig, VERIFIER_APP_NAME);
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const folioParam = url.searchParams.get("folio") || "";
    const folio = extraerFolioDeEscaneo(folioParam);

    if (!folio || folio.length > 80) {
      return NextResponse.json(
        {
          ok: false,
          error: "Proporciona un folio válido (máximo 80 caracteres).",
        },
        { status: 400 }
      );
    }

    const email = process.env.CRON_FIREBASE_EMAIL?.trim();
    const password = process.env.CRON_FIREBASE_PASSWORD?.trim();
    if (!email || !password) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "El validador público requiere CRON_FIREBASE_EMAIL y CRON_FIREBASE_PASSWORD en el servidor. Puedes usar el verificador interno en /admin/verificar con tu sesión.",
        },
        { status: 503 }
      );
    }

    const app = getVerifierFirebaseApp();
    const workerAuth = getAuth(app);
    await setPersistence(workerAuth, inMemoryPersistence);
    if (!workerAuth.currentUser) {
      await signInWithEmailAndPassword(workerAuth, email, password);
    }

    const workerDb = getFirestore(app);
    const res = await buscarFolioEnFirestore(workerDb, folio);

    return NextResponse.json({
      ok: true,
      resultado: res.publico,
    });
  } catch (err: any) {
    const code = String(err?.code || "");
    const message = String(err?.message || "Error verificando el folio.");
    if (
      code.includes("auth/") ||
      code.includes("permission-denied") ||
      message.toLowerCase().includes("permission")
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "La cuenta de servicio de verificación no pudo autenticar o leer este proyecto Firebase. Usa /admin/verificar con tu sesión iniciada.",
          detail: code || message,
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 }
    );
  }
}
