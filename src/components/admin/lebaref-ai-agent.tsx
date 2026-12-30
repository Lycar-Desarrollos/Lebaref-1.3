"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { calcularEstadisticasUnidad, evaluarAlertasVehiculo, type VehiculoFlotilla } from "@/lib/flotilla-utils";
import { validarComprobanteFiscal, type ComprobanteXml } from "@/lib/cfdi-xml-parser";
import { calcularEstadoContrato, type ContratoCorporativo } from "@/lib/contratos-utils";
import { db } from "@/lib/firebase";
import type { User as FirebaseUser } from "firebase/auth";
import * as XLSX from "xlsx";
import {
  Plus,
  X,
  ArrowUp,
  Mic,
  MicOff,
  ArrowUpRight,
  Loader2,
  Copy,
  Check,
  Download,
  FileText,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  compareQuotesRecencyDesc,
  getRequiredDomainsForMessage,
  normalizeSpanish,
  resolveUserCapabilityProfile,
  type AiActionLink,
  type MarianoConversationMemory,
  type MarianoDataDomain,
  type MarianoDataSnapshot,
  type MarianoDirectoryUser,
  type MarianoInventoryItem,
  type MarianoQuoteItem,
  type MarianoQuoteRecord,
} from "@/lib/mariano-ai-engine";
import {
  downloadQuotesReportExcel,
  type ReportUserDirectoryEntry,
} from "@/lib/quotes-report-excel";
import { buildQuoteItemsRows } from "@/lib/quote-excel";
import {
  buildVentasWorkbook,
  generateCotizacionesPDFDoc,
  generateVentasPDFDoc,
} from "@/lib/reports-engine";
import type { Quote } from "@/components/admin/quote-manager";
import { mapearPerfilLebaref, type Solicitud } from "@/lib/solicitudes-tipos";
import {
  puedeAprobar as puedeAprobarSolicitud,
  puedeAutorizar as puedeAutorizarSolicitud,
} from "@/lib/solicitudes-datos";

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos de caché en memoria (ultra-ahorro Firebase)

export type AgentUserProfile = {
  displayName?: string;
  name?: string;
  role: "admin" | "employee";
  userCode?: string;
  jobTitle?: string;
  department?: string;
  permissions?: { [key: string]: boolean };
};

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  engine?: "gemini-2.5-flash" | "mariano-local" | "security-guard";
  actions?: AiActionLink[];
  followUpPrompts?: string[];
  ts: number;
}

/** Calcula subtotal/IVA/total exactos de una cotización (soportando sub-partidas) */
function computeQuoteTotals(q: Record<string, any>): {
  subtotal: number;
  iva: number;
  ivaAmount: number;
  total: number;
  paidAmount: number;
  createdAtMs: number;
  itemsCount: number;
  items: MarianoQuoteItem[];
} {
  const rawItems = Array.isArray(q.items) ? q.items : [];
  const items: MarianoQuoteItem[] = rawItems.map((it: any) => {
    const subItems = Array.isArray(it?.subItems)
      ? it.subItems.map((s: any) => ({
          description: String(s?.description || ""),
          unidad: s?.unidad ? String(s.unidad) : "PZA",
          quantity: Number(s?.quantity || 0),
          price: Number(s?.price || 0),
        }))
      : undefined;
    return {
      description: String(it?.description || ""),
      unidad: it?.unidad ? String(it.unidad) : "PZA",
      quantity: Number(it?.quantity || 0),
      price: Number(it?.price || 0),
      ...(subItems && subItems.length > 0 ? { subItems } : {}),
    };
  });

  const computedSubtotal = items.reduce((sum, it) => {
    if (it.subItems && it.subItems.length > 0) {
      return sum + it.subItems.reduce((sSum, s) => sSum + s.quantity * s.price, 0);
    }
    return sum + it.quantity * it.price;
  }, 0);

  const subtotal =
    typeof q.subtotal === "number" && q.subtotal > 0 ? q.subtotal : computedSubtotal;
  const iva = typeof q.iva === "number" ? q.iva : 16;
  const ivaAmount = Math.round((subtotal * (iva / 100) + Number.EPSILON) * 100) / 100;
  const total =
    typeof q.total === "number" && q.total > 0
      ? q.total
      : Math.round((subtotal + ivaAmount + Number.EPSILON) * 100) / 100;
  const paidAmount = Number(q.paidAmount || 0);

  const createdAtRaw = q.createdAt;
  const createdAtMs =
    typeof createdAtRaw?.toMillis === "function"
      ? createdAtRaw.toMillis()
      : typeof createdAtRaw?.seconds === "number"
      ? createdAtRaw.seconds * 1000
      : typeof createdAtRaw === "string"
      ? Date.parse(createdAtRaw) || 0
      : 0;

  return {
    subtotal,
    iva,
    ivaAmount,
    total,
    paidAmount,
    createdAtMs,
    itemsCount: items.length,
    items,
  };
}

function parseIsoDateLocal(iso?: string): Date | undefined {
  if (!iso) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Payload compacto (<120 KB) anti-413 para producción (665+ cotizaciones):
 * envía `items` completos únicamente para el folio activo, el mencionado en el mensaje,
 * los primeros 10 de la última lista en memoria y los 15 más recientes.
 */
function buildCompactSnapshotForApi(
  full: MarianoDataSnapshot,
  message: string,
  memory: MarianoConversationMemory
): MarianoDataSnapshot {
  if (!full.quotes || full.quotes.recientes.length <= 20) {
    return full;
  }

  const keepFullItems = new Set<string>();
  if (memory.activeEntity?.type === "quote" && memory.activeEntity.id) {
    keepFullItems.add(memory.activeEntity.id.toUpperCase());
  }
  const mentioned = message.toUpperCase().match(/\bC\d{2}-(?:\d{6}-)?\d+\b/g) || [];
  mentioned.forEach((f) => keepFullItems.add(f));
  (memory.lastListIds || []).slice(0, 10).forEach((id) => keepFullItems.add(id.toUpperCase()));
  full.quotes.recientes.slice(0, 15).forEach((q) => keepFullItems.add(q.quoteNumber.toUpperCase()));

  return {
    ...full,
    quotes: {
      ...full.quotes,
      recientes: full.quotes.recientes.map((q) =>
        keepFullItems.has(q.quoteNumber.toUpperCase())
          ? q
          : {
              ...q,
              itemsCount: typeof q.itemsCount === "number" ? q.itemsCount : q.items.length,
              items: [],
            }
      ),
    },
  };
}

/** Renderizador mínimo y seguro de negritas (**texto**), cursivas (*texto*), código (`x`) y saltos de línea */
function FormattedAiText({ text }: { text: string }) {
  const lines = String(text || "").split("\n");
  return (
    <div className="space-y-1 text-xs leading-relaxed text-left">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
        return (
          <p key={i} className="text-left">
            {parts.map((part, j) => {
              if (part.startsWith("**") && part.endsWith("**")) {
                return (
                  <strong key={j} className="font-semibold text-foreground">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              if (part.startsWith("`") && part.endsWith("`")) {
                return (
                  <code
                    key={j}
                    className="px-1 py-0.5 rounded bg-muted font-mono text-[11px] text-foreground"
                  >
                    {part.slice(1, -1)}
                  </code>
                );
              }
              if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
                return (
                  <em key={j} className="italic text-muted-foreground">
                    {part.slice(1, -1)}
                  </em>
                );
              }
              return <React.Fragment key={j}>{part}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

/** Botón píldora `Mariano IA` limpio y minimalista en la barra superior */
export function LebarefAiTriggerButton({
  isOpen,
  onClick,
  hasAlerts,
}: {
  isOpen: boolean;
  onClick: () => void;
  hasAlerts?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Abrir/cerrar Mariano IA (Ctrl + J)"
      aria-expanded={isOpen}
      className={cn(
        "lebaref-ask-pill-border p-[1.5px] rounded-full transition-transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-sky-400/50 shrink-0",
        isOpen && "shadow-sm"
      )}
    >
      <span
        className={cn(
          "flex items-center gap-2 pl-1.5 pr-3.5 py-1 rounded-full transition-colors",
          isOpen
            ? "bg-[#0b1d35] text-white"
            : "bg-background hover:bg-muted/50 text-foreground"
        )}
      >
        <span className="relative w-7 h-7 rounded-full lebaref-mini-orb flex items-center justify-center shrink-0">
          <span className="flex items-center gap-[4px]">
            <span
              className="lebaref-orb-eye w-[3.5px] h-[7px] rounded-full bg-sky-50"
              style={{ boxShadow: "0 0 6px rgba(125,211,252,0.9)" }}
            />
            <span
              className="lebaref-orb-eye w-[3.5px] h-[7px] rounded-full bg-sky-50"
              style={{ boxShadow: "0 0 6px rgba(125,211,252,0.9)" }}
            />
          </span>
          {hasAlerts && (
            <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-sky-400 ring-2 ring-background" />
          )}
        </span>
        <span className="text-xs font-semibold tracking-tight whitespace-nowrap">
          Mariano IA
        </span>
      </span>
    </button>
  );
}

/** Panel lateral derecho minimalista de Mariano IA v3 (Ultra-Ahorro Firebase + 6 Descargas 0-Lecturas) */
export function LebarefAiPanel({
  isOpen,
  onClose,
  user,
  userProfile,
  pathname,
  currentTab,
}: {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  userProfile: AgentUserProfile | null;
  pathname: string;
  currentTab: string;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memory, setMemory] = useState<MarianoConversationMemory>({ activeEntity: null });
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Caché perezoso por dominio (TTL 5 min) — 0 lecturas al abrir/cerrar el panel!
  const snapshotRef = useRef<MarianoDataSnapshot>({});
  const domainLoadedAtRef = useRef<Partial<Record<MarianoDataDomain, number>>>({});
  const rawQuotesRef = useRef<Quote[]>([]);
  const usersDirRef = useRef<ReportUserDirectoryEntry[]>([]);

  const storageKey = user?.uid ? `mariano_ia_chat_${user.uid}` : null;
  const memoryStorageKey = user?.uid ? `mariano_ia_memory_${user.uid}` : null;

  const fullName = useMemo(
    () =>
      userProfile?.displayName ||
      userProfile?.name ||
      user?.displayName ||
      user?.email?.split("@")[0] ||
      "Ingeniero",
    [user, userProfile]
  );

  const firstName = useMemo(() => fullName.split(" ")[0], [fullName]);

  const capability = useMemo(
    () =>
      userProfile
        ? resolveUserCapabilityProfile({
            role: userProfile.role,
            permissions: userProfile.permissions,
            userCode: userProfile.userCode,
            department: userProfile.department,
            jobTitle: userProfile.jobTitle,
            name: fullName,
          })
        : null,
    [userProfile, fullName]
  );

  // Limpiar caché cuando cambia el usuario logueado
  useEffect(() => {
    snapshotRef.current = {};
    domainLoadedAtRef.current = {};
    rawQuotesRef.current = [];
    usersDirRef.current = [];
  }, [user?.uid]);

  // Cargar historial y memoria conversacional privados del usuario
  useEffect(() => {
    if (!storageKey || !memoryStorageKey) {
      setMessages([]);
      setMemory({ activeEntity: null });
      return;
    }
    try {
      const raw = localStorage.getItem(storageKey);
      setMessages(raw ? JSON.parse(raw) : []);
      const rawMem = localStorage.getItem(memoryStorageKey);
      setMemory(rawMem ? JSON.parse(rawMem) : { activeEntity: null });
    } catch {
      setMessages([]);
      setMemory({ activeEntity: null });
    }
  }, [storageKey, memoryStorageKey]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch {}
  }, [messages, storageKey]);

  useEffect(() => {
    if (!memoryStorageKey) return;
    try {
      localStorage.setItem(memoryStorageKey, JSON.stringify(memory));
    } catch {}
  }, [memory, memoryStorageKey]);

  useEffect(() => {
    if (messages.length > 0 || isSending) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isSending]);

  /**
   * Carga perezosa por dominio con caché TTL de 5 minutos.
   * Solo lee de Firestore las colecciones que realmente necesita la pregunta actual.
   */
  const ensureDomainsLoaded = useCallback(
    async (
      requestedDomains: MarianoDataDomain[],
      forceRefresh = false
    ): Promise<MarianoDataSnapshot> => {
      if (!user?.uid || !userProfile || !capability) return snapshotRef.current;
      const cap = capability;
      const nowMs = Date.now();
      const userNameNorm = normalizeSpanish(fullName);
      const userFirstNorm = userNameNorm.split(" ").filter((w) => w.length >= 3)[0] || "";

      const isAllowed = (d: MarianoDataDomain): boolean => {
        if (d === "quotes") return cap.quotesScope !== "none" || cap.cxcScope !== "none";
        if (d === "workOrders") return cap.workOrdersScope !== "none";
        if (d === "solicitudes") return true;
        if (d === "inventory") return cap.inventoryScope !== "none";
        if (d === "projects") return cap.hasProjects;
        if (d === "calendar") return cap.hasCalendar;
        if (d === "clients") {
          return cap.isAdmin || cap.hasClients || cap.quotesScope !== "none" || cap.cxcScope !== "none";
        }
        if (d === "suppliers") {
          return cap.isAdmin || cap.hasSuppliers || cap.purchasesScope === "encargado";
        }
        if (d === "flotilla") return cap.hasFlotilla;
        if (d === "comprobantes") return cap.hasComprobantes;
        if (d === "contratos") return cap.hasContratos;
        if (d === "usersDirectory") return cap.isAdmin;
        return false;
      };

      const toFetch = Array.from(new Set(requestedDomains)).filter((d) => {
        if (!isAllowed(d)) return false;
        if (forceRefresh) return true;
        const lastAt = domainLoadedAtRef.current[d] || 0;
        return nowMs - lastAt >= CACHE_TTL_MS;
      });

      if (toFetch.length === 0) return snapshotRef.current;

      const nextSnap: MarianoDataSnapshot = { ...snapshotRef.current };
      const tasks: Promise<void>[] = [];

      if (toFetch.includes("quotes")) {
        tasks.push(
          (async () => {
            try {
              const qRef =
                cap.isAdmin || cap.cxcScope === "all"
                  ? collection(db, "quotes")
                  : query(collection(db, "quotes"), where("userId", "==", user.uid));
              const snap = await getDocs(qRef);
              const rawDocs: Quote[] = snap.docs.map(
                (d) => ({ id: d.id, ...d.data() } as Quote)
              );
              rawQuotesRef.current = cap.isAdmin
                ? rawDocs
                : rawDocs.filter((q) => q.userId === user.uid);

              const docs: MarianoQuoteRecord[] = snap.docs
                .map((d) => {
                  const q = d.data() as Record<string, any>;
                  const calc = computeQuoteTotals(q);
                  return {
                    id: d.id,
                    quoteNumber: String(q.quoteNumber || ""),
                    userId: q.userId ? String(q.userId) : undefined,
                    clientName: String(q.clientName || "—"),
                    clientPhone: q.clientPhone ? String(q.clientPhone) : undefined,
                    clientEmail: q.clientEmail ? String(q.clientEmail) : undefined,
                    responsable: q.responsable ? String(q.responsable) : undefined,
                    status: String(q.status || ""),
                    date: String(q.date || ""),
                    expirationDate: q.expirationDate ? String(q.expirationDate) : undefined,
                    invoiceNumber: q.invoiceNumber ? String(q.invoiceNumber) : undefined,
                    tipoServicio: q.tipoServicio ? String(q.tipoServicio) : undefined,
                    tipoTrabajo: q.tipoTrabajo ? String(q.tipoTrabajo) : undefined,
                    equipoLugar: q.equipoLugar ? String(q.equipoLugar) : undefined,
                    shortDescription: q.shortDescription ? String(q.shortDescription) : undefined,
                    ...calc,
                  };
                })
                .filter((q) => {
                  if (cap.isAdmin) return true;
                  if (q.userId === user.uid) return true;
                  if (cap.cxcScope === "all" && (q.status === "Aceptada" || q.status === "Pagada")) {
                    return true;
                  }
                  return false;
                });

              docs.sort(compareQuotesRecencyDesc);

              let borradores = 0;
              let enviadas = 0;
              let aceptadas = 0;
              let pagadas = 0;
              let rechazadas = 0;
              let montoAceptadoPagado = 0;
              let montoPorCobrar = 0;
              for (const q of docs) {
                if (q.status === "Borrador") borradores++;
                else if (q.status === "Enviada") enviadas++;
                else if (q.status === "Aceptada") {
                  aceptadas++;
                  montoAceptadoPagado += q.total;
                  montoPorCobrar += Math.max(0, q.total - q.paidAmount);
                } else if (q.status === "Pagada") {
                  pagadas++;
                  montoAceptadoPagado += q.total;
                } else if (q.status === "Rechazada") rechazadas++;
              }

              nextSnap.quotes = {
                total: docs.length,
                borradores,
                enviadas,
                aceptadas,
                pagadas,
                rechazadas,
                montoAceptadoPagado,
                ...(cap.cxcScope !== "none" ? { montoPorCobrar } : {}),
                recientes: docs,
              };
              domainLoadedAtRef.current.quotes = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("workOrders")) {
        tasks.push(
          (async () => {
            try {
              const qRef =
                cap.workOrdersScope === "all" || cap.workOrdersScope === "assigned"
                  ? collection(db, "ordenes_de_trabajo")
                  : query(collection(db, "ordenes_de_trabajo"), where("userId", "==", user.uid));
              const snap = await getDocs(qRef);
              const docs = snap.docs
                .map((d) => d.data() as Record<string, any>)
                .filter((o) => {
                  if (cap.workOrdersScope === "all") return true;
                  if (cap.workOrdersScope === "assigned") {
                    if (o.userId === user.uid) return true;
                    const techNorm = normalizeSpanish(String(o.technician || ""));
                    if (!techNorm) return false;
                    return (
                      (userNameNorm && techNorm.includes(userNameNorm)) ||
                      (userFirstNorm && techNorm.includes(userFirstNorm))
                    );
                  }
                  return o.userId === user.uid;
                });
              docs.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
              nextSnap.workOrders = {
                total: docs.length,
                pendientes: docs.filter((d) => d.status === "Pendiente").length,
                enProceso: docs.filter((d) => d.status === "En Proceso").length,
                recientes: docs.map((o) => ({
                  otNumber: String(o.otNumber || ""),
                  userId: o.userId ? String(o.userId) : undefined,
                  quoteNumber: o.quoteNumber ? String(o.quoteNumber) : undefined,
                  clientName: String(o.clientName || "—"),
                  status: String(o.status || ""),
                  date: String(o.date || ""),
                  tipoServicio: o.tipoServicio ? String(o.tipoServicio) : undefined,
                  technician: o.technician ? String(o.technician) : undefined,
                })),
              };
              domainLoadedAtRef.current.workOrders = Date.now();
            } catch {}
          })()
        );
      }

      // 1 solo getDocs() para solicitudes (antes hacía 2 lecturas cuando era aprobador!)
      if (toFetch.includes("solicitudes")) {
        tasks.push(
          (async () => {
            try {
              const snapSol = cap.canApprovePurchases
                ? await getDocs(collection(db, "solicitudes"))
                : await getDocs(
                    query(collection(db, "solicitudes"), where("solicitanteUid", "==", user.uid))
                  );
              const rawSol = snapSol.docs.map((d) => d.data() as Solicitud);
              const miasDocs = rawSol.filter((s) => s.solicitanteUid === user.uid);
              const listasAlmacen = miasDocs.filter((s) => s.estatus === "LISTO_ALMACEN").length;

              let porAprobar = 0;
              let scopedDocs = miasDocs;
              if (cap.canApprovePurchases) {
                const perfil = mapearPerfilLebaref(user.uid, userProfile, user);
                scopedDocs =
                  cap.purchasesScope === "jefe_area"
                    ? rawSol.filter(
                        (s) =>
                          s.solicitanteUid === user.uid ||
                          normalizeSpanish(s.area || "") === normalizeSpanish(perfil.area || "")
                      )
                    : rawSol;
                porAprobar = scopedDocs.filter(
                  (s) =>
                    (s.estatus === "ENVIADA" && puedeAprobarSolicitud(perfil, s)) ||
                    (s.estatus === "EN_AUTORIZACION" && puedeAutorizarSolicitud(perfil, s))
                ).length;
              }

              scopedDocs.sort(
                (a, b) => Number(b.actualizadaEn || 0) - Number(a.actualizadaEn || 0)
              );

              nextSnap.solicitudes = {
                mias: miasDocs.length,
                listasAlmacen,
                porAprobar,
                recientes: scopedDocs.slice(0, 40).map((s) => ({
                  folioWeb: String(s.folioWeb || ""),
                  solicitanteUid: s.solicitanteUid ? String(s.solicitanteUid) : undefined,
                  area: s.area ? String(s.area) : undefined,
                  proyecto: String(s.proyecto || "General"),
                  estatus: String(s.estatus || ""),
                  urgencia: s.urgencia ? String(s.urgencia) : undefined,
                  autorizacionNivel: s.autorizacion?.nivel
                    ? String(s.autorizacion.nivel)
                    : undefined,
                  motivoRechazo: s.motivoRechazo ? String(s.motivoRechazo) : undefined,
                  solicitanteNombre: s.solicitante?.nombre
                    ? String(s.solicitante.nombre)
                    : undefined,
                  partidasCount: Array.isArray(s.partidas) ? s.partidas.length : 0,
                  folioSistemaLocal: s.folioSistemaLocal ? String(s.folioSistemaLocal) : undefined,
                  fechaRequerida: s.fechaRequerida ? String(s.fechaRequerida) : undefined,
                  modalidad: s.modalidad ? String(s.modalidad) : undefined,
                  sinPrdCount: Array.isArray(s.partidas)
                    ? s.partidas.filter((p) => !p.codigoLocal?.trim()).length
                    : 0,
                })),
              };
              domainLoadedAtRef.current.solicitudes = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("inventory")) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDocs(collection(db, "spare_parts"));
              const docs = snap.docs.map((d) => d.data() as Record<string, any>);
              const mapItem = (item: Record<string, any>): MarianoInventoryItem => ({
                name: String(item.name || "Artículo"),
                code: item.code ? String(item.code) : item.sku ? String(item.sku) : undefined,
                stock: Number(item.stock ?? item.quantity ?? 0),
                minStock: Number(item.minStock ?? item.stockMinimo ?? 2),
                location: item.location ? String(item.location) : undefined,
                ...(cap.canSeeInventoryCosts
                  ? { unitCost: Number(item.price ?? item.unitCost ?? 0) }
                  : {}),
              });
              const allItems = docs.map(mapItem);
              const criticos = allItems.filter((it) => it.stock <= it.minStock);
              const valorTotal = cap.canSeeInventoryCosts
                ? docs.reduce(
                    (acc, item) =>
                      acc +
                      Number(item.stock ?? item.quantity ?? 0) *
                        Number(item.price ?? item.unitCost ?? 0),
                    0
                  )
                : undefined;
              nextSnap.inventory = {
                total: allItems.length,
                bajoMinimo: criticos.length,
                puedeVerCostos: cap.canSeeInventoryCosts,
                ...(cap.canSeeInventoryCosts ? { valorTotal } : {}),
                criticos: criticos.slice(0, 20),
                items: allItems.slice(0, 250),
              };
              domainLoadedAtRef.current.inventory = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("projects")) {
        tasks.push(
          (async () => {
            try {
              const qRef = cap.isAdmin
                ? collection(db, "projects")
                : query(collection(db, "projects"), where("userId", "==", user.uid));
              const snap = await getDocs(qRef);
              const docs = snap.docs.map((d) => d.data() as Record<string, any>);
              nextSnap.projects = {
                total: docs.length,
                activos: docs.filter(
                  (p) => p.status !== "Completado" && p.status !== "Cancelado"
                ).length,
                recientes: docs.slice(0, 15).map((p) => ({
                  userId: p.userId ? String(p.userId) : undefined,
                  name: String(p.name || "Proyecto"),
                  clientName: p.clientName ? String(p.clientName) : undefined,
                  status: String(p.status || ""),
                })),
              };
              domainLoadedAtRef.current.projects = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("calendar")) {
        tasks.push(
          (async () => {
            try {
              const qRef = cap.isAdmin
                ? collection(db, "calendar_events")
                : query(collection(db, "calendar_events"), where("userId", "==", user.uid));
              const snap = await getDocs(qRef);
              const docs = snap.docs.map((d) => d.data() as Record<string, any>);
              const todayIso = new Date().toISOString().split("T")[0];
              const upcoming = docs
                .filter((e) => String(e.date || "") >= todayIso)
                .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
              nextSnap.calendar = {
                proximos: upcoming.slice(0, 10).map((e) => ({
                  userId: e.userId ? String(e.userId) : undefined,
                  title: String(e.title || "Evento"),
                  date: String(e.date || ""),
                  time: e.time ? String(e.time) : undefined,
                })),
              };
              domainLoadedAtRef.current.calendar = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("clients")) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDocs(collection(db, "clients"));
              nextSnap.clients = snap.docs.slice(0, 150).map((d) => {
                const c = d.data() as Record<string, any>;
                return {
                  name: String(c.name || ""),
                  rfc: c.rfc ? String(c.rfc) : undefined,
                  phone: c.phone ? String(c.phone) : undefined,
                  email: c.email ? String(c.email) : undefined,
                };
              });
              domainLoadedAtRef.current.clients = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("suppliers")) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDocs(collection(db, "suppliers"));
              nextSnap.suppliers = snap.docs.slice(0, 100).map((d) => {
                const s = d.data() as Record<string, any>;
                return {
                  name: String(s.name || ""),
                  category: s.category ? String(s.category) : undefined,
                  phone: s.phone ? String(s.phone) : undefined,
                  email: s.email ? String(s.email) : undefined,
                  rfc: s.rfc ? String(s.rfc) : undefined,
                };
              });
              domainLoadedAtRef.current.suppliers = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("flotilla") && cap.hasFlotilla) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDoc(doc(db, "config", "flotilla_vehiculos"));
              const raw = snap.exists() ? ((snap.data()?.vehiculos || []) as VehiculoFlotilla[]) : [];
              const vehs = Array.isArray(raw) ? raw : [];
              const alertas = vehs.flatMap((v) =>
                evaluarAlertasVehiculo(v).map((a) => ({
                  codigo: v.codigoCorporativo || v.economico,
                  economico: v.economico,
                  placas: v.placas,
                  label: a.label,
                  severidad: a.severidad,
                  detalle: a.detalle,
                }))
              );
              nextSnap.flotilla = {
                total: vehs.length,
                activas: vehs.filter((v) => v.estatus === "ACTIVA").length,
                tallerOTramite: vehs.filter((v) => v.estatus === "TALLER" || v.estatus === "EN_TRAMITE").length,
                gastoTotal: vehs.reduce((s, v) => s + calcularEstadisticasUnidad(v).gastoTotal, 0),
                alertas,
                unidades: vehs.slice(0, 20).map((v) => ({
                  codigoCorporativo: v.codigoCorporativo,
                  claveNumerica: v.claveNumerica,
                  economico: v.economico,
                  placas: v.placas,
                  marcaModelo: `${v.marca} ${v.modelo} ${v.anio}`.trim(),
                  estatus: v.estatus,
                  kilometraje: v.kilometraje || 0,
                  responsable: v.responsable,
                })),
              };
              domainLoadedAtRef.current.flotilla = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("comprobantes") && cap.hasComprobantes) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDoc(doc(db, "config", "comprobantes_xml"));
              const raw = snap.exists() ? ((snap.data()?.items || []) as ComprobanteXml[]) : [];
              const list = Array.isArray(raw) ? raw : [];
              const pend = list.filter((x) => x.estatus === "PENDIENTE");
              const val = list.filter((x) => x.estatus === "VALIDADO");
              const pag = list.filter((x) => x.estatus === "PAGADO");
              const sum = (arr: ComprobanteXml[]) => arr.reduce((s, x) => s + Number(x.total || 0), 0);
              nextSnap.comprobantes = {
                total: list.length,
                pendientes: pend.length,
                pendientesMonto: sum(pend),
                validados: val.length,
                validadosMonto: sum(val),
                pagados: pag.length,
                pagadosMonto: sum(pag),
                ppdCount: list.filter((x) => (x.metodoPago || "").toUpperCase() === "PPD").length,
                alertasCount: list.filter((x) => validarComprobanteFiscal(x).length > 0).length,
                recientes: list
                  .slice()
                  .sort((a, b) => (b.creadoEn || 0) - (a.creadoEn || 0))
                  .slice(0, 8)
                  .map((x) => ({
                    codigoCorporativo: x.codigoCorporativo,
                    folio: [x.serie, x.folio].filter(Boolean).join("-") || "S/F",
                    proveedor: x.nombreEmisor,
                    total: Number(x.total || 0),
                    estatus: x.estatus,
                    metodoPago: x.metodoPago,
                    fechaVencimiento: x.fechaVencimiento,
                  })),
              };
              domainLoadedAtRef.current.comprobantes = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("contratos") && cap.hasContratos) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDoc(doc(db, "config", "contratos_corporativos"));
              const raw = snap.exists() ? ((snap.data()?.items || []) as ContratoCorporativo[]) : [];
              const list = Array.isArray(raw) ? raw : [];
              const enriched = list.map((c) => {
                const est = calcularEstadoContrato(c);
                return {
                  codigoCorporativo: c.codigoCorporativo,
                  empresa: c.empresa,
                  titulo: c.titulo,
                  contraparte: c.contraparte,
                  tipo: c.tipo,
                  monto: Number(c.monto || 0),
                  moneda: c.moneda || "MXN",
                  fechaFin: c.fechaFin || "",
                  estatusEfectivo: est.estatusEfectivo,
                  diasRestantes: est.diasRestantes,
                };
              });
              nextSnap.contratos = {
                total: enriched.length,
                vigentes: enriched.filter((x) => x.estatusEfectivo === "VIGENTE").length,
                porVencer: enriched.filter((x) => x.estatusEfectivo === "POR_VENCER").length,
                vencidos: enriched.filter((x) => x.estatusEfectivo === "VENCIDO").length,
                montoTotal: enriched
                  .filter((x) => x.estatusEfectivo !== "CANCELADO")
                  .reduce((s, x) => s + x.monto, 0),
                lista: enriched.slice(0, 12),
              };
              domainLoadedAtRef.current.contratos = Date.now();
            } catch {}
          })()
        );
      }

      if (toFetch.includes("usersDirectory") && cap.isAdmin) {
        tasks.push(
          (async () => {
            try {
              const snap = await getDocs(collection(db, "users"));
              const dir: MarianoDirectoryUser[] = [];
              const reportDir: ReportUserDirectoryEntry[] = [];
              snap.docs.forEach((d) => {
                const u = d.data() as AgentUserProfile;
                dir.push({
                  uid: d.id,
                  userCode: u.userCode,
                  name: u.displayName || u.name,
                  department: u.department,
                });
                reportDir.push({
                  uid: d.id,
                  userCode: u.userCode,
                  displayName: u.displayName,
                  name: u.name,
                  department: u.department,
                  role: u.role,
                });
              });
              nextSnap.usersDirectory = dir;
              usersDirRef.current = reportDir;
              domainLoadedAtRef.current.usersDirectory = Date.now();
            } catch {}
          })()
        );
      }

      await Promise.all(tasks);
      snapshotRef.current = nextSnap;
      return nextSnap;
    },
    [user, userProfile, capability, fullName]
  );

  // Botón manual ↻ para refrescar caché cuando el usuario acaba de guardar un cambio
  const handleManualRefresh = async () => {
    if (isRefreshing || !capability) return;
    const loadedDomains = Object.keys(domainLoadedAtRef.current) as MarianoDataDomain[];
    setIsRefreshing(true);
    try {
      domainLoadedAtRef.current = {};
      if (loadedDomains.length > 0) {
        await ensureDomainsLoaded(loadedDomains, true);
      }
      setStatusNote("Datos actualizados");
      setTimeout(() => setStatusNote(null), 2000);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Sugerencias iniciales 100% adaptadas al rango real y módulo actual
  const suggestions = useMemo<string[]>(() => {
    if (!capability) return ["Resumen de mi día"];
    const cap = capability;
    const list: string[] = [];

    if (pathname.includes("/solicitudes-compra") || pathname.includes("/purchase-orders")) {
      if (cap.canApprovePurchases) {
        list.push("Tablero Kanban de compras");
        list.push("¿Qué solicitudes están vencidas?");
        list.push("Solicitudes sin código PRD");
      } else {
        list.push("Material listo en almacén");
        list.push("Mis solicitudes de compra");
        list.push("Resumen de mi día");
      }
      return list.slice(0, 3);
    }
    if (pathname.includes("/spare-parts") && cap.inventoryScope !== "none") {
      list.push("Artículos con stock bajo");
      list.push("Mis solicitudes de compra");
      list.push("Resumen de mi día");
      return list.slice(0, 3);
    }
    if (pathname.includes("/cuentas-por-cobrar") && cap.cxcScope !== "none") {
      list.push("Saldos pendientes de cobranza");
      list.push("Cotizaciones aceptadas este mes");
      list.push("Resumen de mi día");
      return list.slice(0, 3);
    }
    if (pathname.includes("/reports") && cap.hasReports) {
      list.push("Cotizaciones por atender");
      list.push("Descargar Excel de cotizaciones");
      if (cap.isAdmin) list.push("¿Qué departamento vendió más?");
      else list.push("Resumen de mi día");
      return list.slice(0, 3);
    }

    if (cap.isAdmin) {
      return ["¿Cuál fue la última cotización?", "Cotizaciones por atender", "¿Qué departamento vendió más?"];
    }
    if (cap.canApprovePurchases) list.push("¿Qué tengo por aprobar hoy?");
    if (cap.quotesScope !== "none") {
      list.push("¿Cuál fue la última cotización?");
      list.push("Cotizaciones por atender");
    }
    if (cap.cxcScope !== "none" && list.length < 3) list.push("Saldos pendientes de cobranza");
    if (cap.inventoryScope !== "none" && list.length < 3) list.push("Artículos con stock bajo");
    if (list.length < 3) list.push("Resumen de mi día");
    return list.slice(0, 3);
  }, [pathname, capability]);

  const sendMessage = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || !user || isSending) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: clean,
        ts: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setIsSending(true);

      try {
        // Carga perezosa: solo lee de Firestore los dominios que pide ESTA pregunta
        const requiredDomains = getRequiredDomainsForMessage(
          clean,
          memory.activeEntity?.type || null,
          Boolean(capability?.isAdmin)
        );
        const fullSnap = await ensureDomainsLoaded(requiredDomains);
        const compactSnap = buildCompactSnapshotForApi(fullSnap, clean, memory);

        const idToken = await user.getIdToken();
        const res = await fetch("/api/ai/agent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            message: clean,
            history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
            pathname,
            tab: currentTab,
            activeEntity: memory.activeEntity,
            memory,
            dataSnapshot: compactSnap,
          }),
        });
        const data = await res.json();
        if (data?.memory) {
          setMemory(data.memory);
        } else if (data?.activeEntity !== undefined) {
          setMemory((prev) => ({ ...prev, activeEntity: data.activeEntity }));
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content:
              data?.reply || data?.error || "No pude generar una respuesta en este momento.",
            engine: data?.engine,
            actions: Array.isArray(data?.actions) ? data.actions : [],
            followUpPrompts: Array.isArray(data?.followUpPrompts) ? data.followUpPrompts : [],
            ts: Date.now(),
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: "Ocurrió un problema al consultar Mariano IA. Intenta de nuevo.",
            ts: Date.now(),
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [user, isSending, messages, pathname, currentTab, memory, capability?.isAdmin, ensureDomainsLoaded]
  );

  const handleResetChat = () => {
    setMessages([]);
    setMemory({ activeEntity: null });
  };

  const handleCopy = (id: string, text: string) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {}
  };

  /** Ejecutor local de las 6 descargas (PDF / Excel individual y reportes) — 0 lecturas extra */
  const handleActionClick = async (msgId: string, act: AiActionLink) => {
    if (act.actionType === "copy_text" && act.payload?.copyText) {
      handleCopy(`${msgId}-copy`, act.payload.copyText);
      return;
    }

    const isDownload =
      act.actionType === "download_quote_pdf" ||
      act.actionType === "download_quote_excel" ||
      act.actionType === "download_quotes_excel" ||
      act.actionType === "download_quotes_pdf" ||
      act.actionType === "download_sales_excel" ||
      act.actionType === "download_sales_pdf";

    if (isDownload && user && userProfile && capability) {
      // Solo lee Firestore si la caché en RAM aún no tiene cotizaciones (ej. historial restaurado)
      if (rawQuotesRef.current.length === 0) {
        await ensureDomainsLoaded(["quotes"]);
      }
      const from = parseIsoDateLocal(act.payload?.fromIso);
      const to = parseIsoDateLocal(act.payload?.toIso);
      const range = from ? { from, to: to || from } : undefined;
      const clientFilter = act.payload?.clientFilter || null;
      const statusFilter = act.payload?.statusFilter || "ALL";

      if (act.actionType === "download_quote_pdf" || act.actionType === "download_quote_excel") {
        const targetNum = (act.payload?.quoteNumber || "").toUpperCase();
        const quote = rawQuotesRef.current.find(
          (q) => (q.quoteNumber || "").toUpperCase() === targetNum
        );
        if (!quote) {
          setStatusNote("No se encontró ese folio en memoria. Pulsa ↻.");
          setTimeout(() => setStatusNote(null), 2600);
          return;
        }
        if (act.actionType === "download_quote_pdf") {
          const { generateQuotePDFDoc } = await import("@/components/admin/quote-manager");
          const pdfDoc = generateQuotePDFDoc(quote);
          pdfDoc.save(`Cotizacion_${quote.quoteNumber}.pdf`);
          return;
        }
        const rows = buildQuoteItemsRows(quote.items || []);
        const ws = XLSX.utils.aoa_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Partidas");
        XLSX.writeFile(wb, `Cotizacion_${quote.quoteNumber}.xlsx`);
        return;
      }

      if (act.actionType === "download_quotes_excel") {
        if (capability.isAdmin && usersDirRef.current.length === 0) {
          await ensureDomainsLoaded(["usersDirectory"]);
        }
        downloadQuotesReportExcel(rawQuotesRef.current, capability.isAdmin, range, clientFilter, {
          statusFilter,
          currentUserUid: user.uid,
          currentUserProfile: {
            uid: user.uid,
            userCode: userProfile.userCode,
            displayName: userProfile.displayName,
            name: userProfile.name,
            department: userProfile.department,
            role: userProfile.role,
          },
          usersDirectory: capability.isAdmin ? usersDirRef.current : undefined,
        });
        return;
      }

      if (act.actionType === "download_quotes_pdf") {
        const { doc: pdfDoc, fileName } = generateCotizacionesPDFDoc(
          rawQuotesRef.current,
          capability.isAdmin,
          range,
          clientFilter,
          statusFilter
        );
        pdfDoc.save(fileName);
        return;
      }

      if (act.actionType === "download_sales_excel") {
        const { workbook, fileName } = buildVentasWorkbook(
          rawQuotesRef.current,
          range,
          clientFilter
        );
        XLSX.writeFile(workbook, fileName);
        return;
      }

      if (act.actionType === "download_sales_pdf") {
        const { doc: pdfDoc, fileName } = generateVentasPDFDoc(
          rawQuotesRef.current,
          range,
          clientFilter
        );
        pdfDoc.save(fileName);
        return;
      }
    }

    if (act.href) {
      router.push(act.href);
    }
  };

  const toggleVoice = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      return;
    }
    const SpeechRec =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechRec) {
      setVoiceNote("Tu navegador no soporta dictado por voz.");
      setTimeout(() => setVoiceNote(null), 2600);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "es-MX";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || "";
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  if (!isOpen || !user || !userProfile) return null;

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return i;
    }
    return -1;
  })();

  return (
    <>
      <div
        className="fixed inset-0 bg-black/30 z-40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={cn(
          "fixed inset-y-0 right-0 z-50 w-full max-w-[390px] lg:static lg:z-auto lg:w-[375px] xl:w-[395px] shrink-0",
          "border-l border-border bg-card flex flex-col shadow-xl lg:shadow-none min-h-0"
        )}
        style={{ textAlign: "left" }}
      >
        {/* Cabecera minimalista con botones Nueva conversación, Actualizar caché y rango/folio */}
        <div className="px-4 py-2.5 border-b border-border/50 flex items-center justify-between gap-2 shrink-0 bg-card">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleResetChat}
              title="Nueva conversación"
              className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors shrink-0"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleManualRefresh}
              title="Actualizar datos desde Firebase (caché 5 min)"
              disabled={isRefreshing}
              className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            </button>
            {memory.activeEntity ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted/70 text-[11px] font-mono text-foreground max-w-[180px]">
                <span className="truncate">{memory.activeEntity.id}</span>
                <button
                  type="button"
                  onClick={() => setMemory((prev) => ({ ...prev, activeEntity: null }))}
                  title="Soltar folio en memoria"
                  className="text-muted-foreground hover:text-foreground shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ) : capability ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-muted/50 text-[10px] font-medium text-muted-foreground truncate max-w-[190px]">
                {capability.rankLabel}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Cerrar (Ctrl + J)"
            className="w-8 h-8 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {statusNote && (
          <div className="px-5 pb-1 text-[10px] text-emerald-600 dark:text-emerald-400">
            {statusNote}
          </div>
        )}

        {/* Contenido principal con fondo sólido limpio */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 flex flex-col min-h-0 bg-card">
          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-6 py-4">
              <div
                className={cn(
                  "flex flex-col items-center gap-4",
                  isSending && "lebaref-orb-thinking"
                )}
              >
                <div className="relative lebaref-orb-float">
                  <div
                    className="absolute -inset-3 rounded-full blur-xl opacity-35 pointer-events-none"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(56,189,248,0.55) 0%, rgba(30,62,98,0.18) 60%, transparent 100%)",
                    }}
                  />
                  <div className="lebaref-marine-core relative w-[70px] h-[70px] rounded-[22px] flex items-center justify-center">
                    <div className="flex items-center gap-[11px]">
                      <span
                        className="lebaref-orb-eye w-[7px] h-[16px] rounded-full bg-sky-50"
                        style={{ boxShadow: "0 0 10px rgba(125,211,252,0.9)" }}
                      />
                      <span
                        className="lebaref-orb-eye w-[7px] h-[16px] rounded-full bg-sky-50"
                        style={{ boxShadow: "0 0 10px rgba(125,211,252,0.9)" }}
                      />
                    </div>
                  </div>
                </div>

                <h2 className="text-lg font-semibold tracking-tight text-foreground text-center">
                  Soy Mariano IA, ¿en qué te ayudo, {firstName}?
                </h2>
              </div>

              <div className="w-full rounded-2xl bg-muted/40 overflow-hidden divide-y divide-border/50">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => sendMessage(s)}
                    className="w-full text-left px-4 py-3 hover:bg-muted/70 transition-colors flex items-center gap-2.5 text-xs font-medium text-foreground"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#1e3e62] dark:text-sky-400 shrink-0" />
                    <span className="text-left leading-snug">{s}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((m, idx) => (
                <div
                  key={m.id}
                  className={cn(
                    "flex flex-col gap-1.5",
                    m.role === "user" ? "items-end" : "items-start"
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-left break-words",
                      m.role === "user"
                        ? "rounded-tr-sm bg-[#1e3e62] text-white text-xs leading-relaxed"
                        : "rounded-tl-sm bg-muted/45 text-foreground"
                    )}
                  >
                    {m.role === "user" ? (
                      <p className="text-left whitespace-pre-wrap">{m.content}</p>
                    ) : (
                      <FormattedAiText text={m.content} />
                    )}
                  </div>

                  {m.role === "assistant" && (
                    <div className="flex flex-wrap items-center gap-1.5 max-w-[92%]">
                      {m.actions &&
                        m.actions.map((act, aIdx) => {
                          const isPdfBtn =
                            act.actionType === "download_quote_pdf" ||
                            act.actionType === "download_quotes_pdf" ||
                            act.actionType === "download_sales_pdf";
                          const isExcelBtn =
                            act.actionType === "download_quote_excel" ||
                            act.actionType === "download_quotes_excel" ||
                            act.actionType === "download_sales_excel";
                          return (
                            <button
                              key={`${m.id}-${act.label}-${aIdx}`}
                              type="button"
                              onClick={() => handleActionClick(m.id, act)}
                              className={cn(
                                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-opacity hover:opacity-90",
                                act.variant === "primary"
                                  ? "bg-[#1e3e62] text-white"
                                  : "bg-muted/60 text-foreground hover:bg-muted"
                              )}
                            >
                              {isPdfBtn && <FileText className="h-3 w-3" />}
                              {isExcelBtn && <Download className="h-3 w-3" />}
                              {act.actionType === "copy_text" &&
                                (copiedId === `${m.id}-copy` ? (
                                  <Check className="h-3 w-3 text-emerald-300" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                ))}
                              <span>
                                {act.actionType === "copy_text" && copiedId === `${m.id}-copy`
                                  ? "¡Copiado!"
                                  : act.label}
                              </span>
                            </button>
                          );
                        })}
                      <button
                        type="button"
                        onClick={() => handleCopy(m.id, m.content)}
                        title="Copiar respuesta"
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                      >
                        {copiedId === m.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {m.role === "assistant" &&
                    idx === lastAssistantIdx &&
                    !isSending &&
                    m.followUpPrompts &&
                    m.followUpPrompts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5 max-w-[95%]">
                        {m.followUpPrompts.map((chip) => (
                          <button
                            key={`${m.id}-chip-${chip}`}
                            type="button"
                            onClick={() => sendMessage(chip)}
                            className="px-2.5 py-1 rounded-full border border-border/80 bg-background hover:bg-muted/70 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              ))}

              {isSending && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1e3e62] dark:text-sky-400" />
                  <span>Consultando...</span>
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Composer inferior limpio */}
        <div className="px-4 pb-3 pt-2 bg-card shrink-0 space-y-2">
          {voiceNote && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400 px-1 text-left">
              {voiceNote}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="rounded-2xl border border-border focus-within:border-[#1e3e62] dark:focus-within:border-sky-400/60 bg-background px-3.5 py-2.5 flex items-center gap-2 transition-colors"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregunta en lenguaje natural..."
              style={{ textTransform: "none", textAlign: "left" }}
              className="flex-1 min-w-0 bg-transparent text-xs outline-none text-foreground placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={toggleVoice}
              title={isListening ? "Detener dictado" : "Dictar por voz"}
              className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors",
                isListening
                  ? "bg-red-500/15 text-red-600 dark:text-red-400"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
              )}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              type="submit"
              disabled={isSending || !input.trim()}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white disabled:opacity-35 transition-transform active:scale-95 shrink-0"
              style={{ backgroundColor: "#1e3e62" }}
              title="Enviar"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
          <p className="text-[10px] text-muted-foreground text-center">
            Mariano IA · {capability ? capability.rankLabel : "Solo datos de tu cuenta"} · Caché 5 min
          </p>
        </div>
      </aside>
    </>
  );
}
