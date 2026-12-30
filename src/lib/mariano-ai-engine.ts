/**
 * Motor central de inteligencia determinística (Capa 0 v2 — $0 USD), memoria
 * conversacional multi-turno, comprensión de lenguaje natural en español y
 * blindaje Zero-Trust v2 para Mariano IA.
 *
 * Aislamiento estricto por los 7 perfiles/rangos y sub-permisos granulares de LEBAREF.
 */

import { QUE_SIGUE, type Estatus } from "./solicitudes-tipos";
import { compareLebarefFolios, parseLebarefFolio } from "./folio-utils";
import {
  CATALOGO_ESTANDAR_V01,
  REGLAS_GOBERNANZA_V01,
  VERSION_ESTANDAR_CODIFICACION,
} from "./codificacion-corporativa";
import {
  extractDateRangeFromSpanish,
  fuzzyTokenMatch,
  getRequiredDomainsForMessage,
  normalizeSpanish,
  normalizeUserCode,
  parseNaturalIntent,
  resolveUserCapabilityProfile,
  type MarianoDataDomain,
  type MarianoSpecialty,
  type NaturalDateRange,
  type QuoteStatusLabel,
  type UserCapabilityProfile,
} from "./mariano-nlu";

export {
  getRequiredDomainsForMessage,
  normalizeSpanish,
  normalizeUserCode,
  resolveUserCapabilityProfile,
  extractDateRangeFromSpanish,
  parseNaturalIntent,
  type MarianoDataDomain,
  type MarianoSpecialty,
  type NaturalDateRange,
  type QuoteStatusLabel,
  type UserCapabilityProfile,
};

export interface AiActionLink {
  label: string;
  href?: string;
  variant?: "primary" | "secondary";
  actionType?:
    | "navigate"
    | "download_quotes_excel"
    | "download_quotes_pdf"
    | "download_quote_pdf"
    | "download_quote_excel"
    | "download_sales_excel"
    | "download_sales_pdf"
    | "copy_text";
  payload?: {
    fromIso?: string;
    toIso?: string;
    statusFilter?: string;
    clientFilter?: string;
    quoteNumber?: string;
    copyText?: string;
  };
}

export interface MarianoActiveEntity {
  type: "quote" | "ot" | "solicitud" | "client";
  id: string;
  label: string;
}

export interface MarianoConversationMemory {
  activeEntity: MarianoActiveEntity | null;
  lastListType?: "quotes" | "workOrders" | "solicitudes" | "inventory";
  lastListIds?: string[];
  lastDateLabel?: string;
}

export interface MarianoUserContext {
  uid: string;
  email?: string;
  name: string;
  role: "admin" | "employee";
  userCode?: string;
  jobTitle?: string;
  department?: string;
  permissions: Record<string, boolean>;
  scopeLabel: string;
}

export interface MarianoQuoteSubItem {
  description: string;
  unidad?: string;
  quantity: number;
  price: number;
}

export interface MarianoQuoteItem {
  description: string;
  unidad?: string;
  quantity: number;
  price: number;
  subItems?: MarianoQuoteSubItem[];
}

export interface MarianoQuoteRecord {
  id?: string;
  quoteNumber: string;
  userId?: string;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  responsable?: string;
  status: string;
  date: string;
  expirationDate?: string;
  invoiceNumber?: string;
  tipoServicio?: string;
  tipoTrabajo?: string;
  equipoLugar?: string;
  shortDescription?: string;
  subtotal: number;
  iva: number;
  ivaAmount: number;
  total: number;
  paidAmount: number;
  createdAtMs?: number;
  itemsCount?: number;
  items: MarianoQuoteItem[];
}

export interface MarianoWorkOrderRecord {
  otNumber: string;
  userId?: string;
  quoteNumber?: string;
  clientName: string;
  status: string;
  date: string;
  tipoServicio?: string;
  technician?: string;
}

export interface MarianoSolicitudRecord {
  folioWeb: string;
  folioSistemaLocal?: string;
  solicitanteUid?: string;
  area?: string;
  proyecto: string;
  estatus: string;
  urgencia?: string;
  modalidad?: string;
  fechaRequerida?: string;
  autorizacionNivel?: string;
  motivoRechazo?: string;
  solicitanteNombre?: string;
  partidasCount?: number;
  sinPrdCount?: number;
}

export interface MarianoInventoryItem {
  name: string;
  code?: string;
  stock: number;
  minStock: number;
  location?: string;
  unitCost?: number;
}

export interface MarianoClientRecord {
  name: string;
  rfc?: string;
  phone?: string;
  email?: string;
}

export interface MarianoSupplierRecord {
  name: string;
  category?: string;
  phone?: string;
  email?: string;
  rfc?: string;
}

export interface MarianoDirectoryUser {
  uid: string;
  userCode?: string;
  name?: string;
  department?: string;
}

export interface MarianoDataSnapshot {
  quotes?: {
    total: number;
    borradores: number;
    enviadas: number;
    aceptadas: number;
    pagadas: number;
    rechazadas: number;
    montoAceptadoPagado: number;
    montoPorCobrar?: number;
    recientes: MarianoQuoteRecord[];
  };
  workOrders?: {
    total: number;
    pendientes: number;
    enProceso: number;
    recientes: MarianoWorkOrderRecord[];
  };
  solicitudes?: {
    mias: number;
    listasAlmacen: number;
    porAprobar: number;
    recientes: MarianoSolicitudRecord[];
  };
  inventory?: {
    total: number;
    bajoMinimo: number;
    puedeVerCostos: boolean;
    valorTotal?: number;
    criticos: MarianoInventoryItem[];
    items?: MarianoInventoryItem[];
  };
  projects?: {
    total: number;
    activos: number;
    recientes: Array<{
      userId?: string;
      name: string;
      clientName?: string;
      status: string;
    }>;
  };
  calendar?: {
    proximos: Array<{
      userId?: string;
      title: string;
      date: string;
      time?: string;
    }>;
  };
  clients?: MarianoClientRecord[];
  suppliers?: MarianoSupplierRecord[];
  usersDirectory?: MarianoDirectoryUser[];
  flotilla?: {
    total: number;
    activas: number;
    tallerOTramite: number;
    gastoTotal: number;
    alertas: Array<{
      codigo: string;
      economico: string;
      placas: string;
      label: string;
      severidad: "critica" | "proxima";
      detalle: string;
    }>;
    unidades: Array<{
      codigoCorporativo?: string;
      claveNumerica?: string;
      economico: string;
      placas: string;
      marcaModelo: string;
      estatus: string;
      kilometraje: number;
      responsable?: string;
    }>;
  };
  comprobantes?: {
    total: number;
    pendientes: number;
    pendientesMonto: number;
    validados: number;
    validadosMonto: number;
    pagados: number;
    pagadosMonto: number;
    ppdCount: number;
    alertasCount: number;
    recientes: Array<{
      codigoCorporativo?: string;
      folio: string;
      proveedor: string;
      total: number;
      estatus: string;
      metodoPago?: string;
      fechaVencimiento?: string;
    }>;
  };
  contratos?: {
    total: number;
    vigentes: number;
    porVencer: number;
    vencidos: number;
    montoTotal: number;
    lista: Array<{
      codigoCorporativo: string;
      empresa: string;
      titulo: string;
      contraparte: string;
      tipo: string;
      monto: number;
      moneda: string;
      fechaFin: string;
      estatusEfectivo: string;
      diasRestantes: number | null;
    }>;
  };
}

export interface EngineResult {
  handled: boolean;
  reply: string;
  actions: AiActionLink[];
  activeEntity: MarianoActiveEntity | null;
  memory: MarianoConversationMemory;
  followUpPrompts: string[];
  securityBlocked?: boolean;
}

// ─── Utilidades de formato y fecha ───────────────────────────────────────────

export const fmtMxn = (val?: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

export function canPerm(ctx: MarianoUserContext, key: string): boolean {
  return ctx.role === "admin" || Boolean(ctx.permissions?.[key]);
}

function matchesAny(norm: string, patterns: (string | RegExp)[]): boolean {
  return patterns.some((p) =>
    typeof p === "string" ? norm.includes(p) : p.test(norm)
  );
}

function parseIsoDayMidnight(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const clean = dateStr.trim();
  const isoPart = clean.includes("T") ? clean.split("T")[0] : clean;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoPart);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const parsed = new Date(clean.replace(/-/g, "/"));
  return isNaN(parsed.getTime())
    ? null
    : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function toMidnight(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysBetween(older: Date, newer: Date): number {
  return Math.floor((toMidnight(newer).getTime() - toMidnight(older).getTime()) / 86_400_000);
}

function isInDateRange(dateStr: string | undefined, range: NaturalDateRange): boolean {
  const d = parseIsoDayMidnight(dateStr);
  const from = parseIsoDayMidnight(range.fromIso);
  const to = parseIsoDayMidnight(range.toIso);
  if (!d || !from || !to) return false;
  return d >= from && d <= to;
}

function quotePrefix(quoteNumber?: string): string {
  const p = parseLebarefFolio(quoteNumber);
  if (p.matched && p.prefix) return p.prefix.toUpperCase();
  return "OTRAS";
}

/** Ordena cotizaciones de la más reciente a la más antigua con desempate real. */
export function compareQuotesRecencyDesc(
  a: Pick<MarianoQuoteRecord, "date" | "createdAtMs" | "quoteNumber">,
  b: Pick<MarianoQuoteRecord, "date" | "createdAtMs" | "quoteNumber">
): number {
  const dateCmp = String(b.date || "").localeCompare(String(a.date || ""));
  if (dateCmp !== 0) return dateCmp;
  const createdCmp = (b.createdAtMs || 0) - (a.createdAtMs || 0);
  if (createdCmp !== 0) return createdCmp;
  return compareLebarefFolios(b.quoteNumber, a.quoteNumber);
}

function buildSingleQuoteActions(
  q: MarianoQuoteRecord,
  cap: UserCapabilityProfile
): AiActionLink[] {
  return [
    {
      label: "Descargar PDF",
      actionType: "download_quote_pdf",
      variant: "primary",
      payload: { quoteNumber: q.quoteNumber },
    },
    {
      label: "Descargar Excel",
      actionType: "download_quote_excel",
      variant: "secondary",
      payload: { quoteNumber: q.quoteNumber },
    },
    ...(cap.quotesScope !== "none"
      ? [{ label: "Abrir", href: "/admin/quotes", variant: "secondary" as const }]
      : []),
  ];
}

function canUserApproveSolicitud(
  cap: UserCapabilityProfile,
  uid: string,
  s: MarianoSolicitudRecord
): boolean {
  if (cap.isAdmin) return true;
  if (s.estatus === "ENVIADA") {
    if (cap.purchasesScope === "encargado") return true;
    if (s.solicitanteUid && s.solicitanteUid === uid) return false;
    if (cap.purchasesScope === "director" || cap.purchasesScope === "direccion") return true;
    if (cap.purchasesScope === "jefe_area") {
      const sArea = normalizeSpanish(s.area || "");
      return Boolean(cap.normalizedArea && sArea && sArea === cap.normalizedArea);
    }
    return false;
  }
  if (s.estatus === "EN_AUTORIZACION") {
    if (s.solicitanteUid && s.solicitanteUid === uid) return false;
    const nivel = (s.autorizacionNivel || "compras").toLowerCase();
    if (cap.purchasesScope === "encargado") return nivel === "compras";
    if (cap.purchasesScope === "director") return nivel === "compras" || nivel === "director";
    if (cap.purchasesScope === "direccion") {
      return nivel === "compras" || nivel === "director" || nivel === "direccion";
    }
  }
  return false;
}

function recomputeQuoteTotals(quotes: MarianoQuoteRecord[]) {
  let borradores = 0;
  let enviadas = 0;
  let aceptadas = 0;
  let pagadas = 0;
  let rechazadas = 0;
  let montoAceptadoPagado = 0;
  let montoPorCobrar = 0;

  for (const q of quotes) {
    const s = q.status;
    if (s === "Borrador") borradores++;
    else if (s === "Enviada") enviadas++;
    else if (s === "Aceptada") {
      aceptadas++;
      montoAceptadoPagado += q.total;
      montoPorCobrar += Math.max(0, q.total - q.paidAmount);
    } else if (s === "Pagada") {
      pagadas++;
      montoAceptadoPagado += q.total;
    } else if (s === "Rechazada") rechazadas++;
  }

  return {
    total: quotes.length,
    borradores,
    enviadas,
    aceptadas,
    pagadas,
    rechazadas,
    montoAceptadoPagado,
    montoPorCobrar,
  };
}

// ─── Candado 2: Saneamiento Zero-Trust v2 (cierra las 3 brechas granulares) ──

export function sanitizeSnapshotZeroTrust(
  ctx: MarianoUserContext,
  raw: MarianoDataSnapshot
): MarianoDataSnapshot {
  const cap = resolveUserCapabilityProfile(ctx);
  const clean: MarianoDataSnapshot = {};
  const userNameNorm = normalizeSpanish(ctx.name || "");
  const userFirstNameNorm = userNameNorm.split(" ").filter((w) => w.length >= 3)[0] || "";

  // 1. Cotizaciones / CxC: cierra brecha accounts_receivable_own vs accounts_receivable_all
  if (raw.quotes && (cap.quotesScope !== "none" || cap.cxcScope !== "none")) {
    const rawList = Array.isArray(raw.quotes.recientes) ? raw.quotes.recientes : [];
    const allowedQuotes = cap.isAdmin
      ? rawList
      : rawList.filter((q) => {
          if (q.userId && q.userId === ctx.uid) return true;
          if (
            cap.cxcScope === "all" &&
            (q.status === "Aceptada" || q.status === "Pagada")
          ) {
            return true;
          }
          return false;
        });

    const stats = recomputeQuoteTotals(allowedQuotes);
    clean.quotes = {
      ...stats,
      recientes: allowedQuotes,
    };
    if (cap.cxcScope === "none") {
      delete clean.quotes.montoPorCobrar;
    }
  }

  // 2. Órdenes de trabajo: cierra brecha work_orders_all / own / assigned
  if (raw.workOrders && cap.workOrdersScope !== "none") {
    const visibleQuoteNumbers = new Set(
      (clean.quotes?.recientes || []).map((q) => q.quoteNumber.toUpperCase())
    );
    const rawOts = Array.isArray(raw.workOrders.recientes) ? raw.workOrders.recientes : [];
    const allowedOts =
      cap.workOrdersScope === "all"
        ? rawOts
        : cap.workOrdersScope === "assigned"
        ? rawOts.filter((o) => {
            if (o.userId && o.userId === ctx.uid) return true;
            const techNorm = normalizeSpanish(o.technician || "");
            if (!techNorm) return false;
            if (userNameNorm && techNorm.includes(userNameNorm)) return true;
            if (userFirstNameNorm && techNorm.includes(userFirstNameNorm)) return true;
            return false;
          })
        : rawOts.filter(
            (o) =>
              (o.userId && o.userId === ctx.uid) ||
              (o.quoteNumber && visibleQuoteNumbers.has(o.quoteNumber.toUpperCase()))
          );

    clean.workOrders = {
      total: allowedOts.length,
      pendientes: allowedOts.filter((o) => o.status === "Pendiente").length,
      enProceso: allowedOts.filter((o) => o.status === "En Proceso").length,
      recientes: allowedOts,
    };
  }

  // 3. Solicitudes de compra: cierra brecha purchase_requests_jefe (solo su área + propias)
  if (raw.solicitudes) {
    const rawSol = Array.isArray(raw.solicitudes.recientes) ? raw.solicitudes.recientes : [];
    const allowedSol = rawSol.filter((s) => {
      if (s.solicitanteUid && s.solicitanteUid === ctx.uid) return true;
      if (
        cap.purchasesScope === "admin" ||
        cap.purchasesScope === "encargado" ||
        cap.purchasesScope === "director" ||
        cap.purchasesScope === "direccion"
      ) {
        return true;
      }
      if (cap.purchasesScope === "jefe_area") {
        const sArea = normalizeSpanish(s.area || "");
        return Boolean(cap.normalizedArea && sArea && sArea === cap.normalizedArea);
      }
      return false;
    });

    const miasList = allowedSol.filter((s) => s.solicitanteUid === ctx.uid);
    const porAprobar = cap.canApprovePurchases
      ? allowedSol.filter((s) => canUserApproveSolicitud(cap, ctx.uid, s)).length
      : 0;

    clean.solicitudes = {
      mias: miasList.length,
      listasAlmacen: miasList.filter((s) => s.estatus === "LISTO_ALMACEN").length,
      porAprobar,
      recientes: allowedSol,
    };
  }

  // 5. Inventario (costos bloqueados estrictamente salvo manager/admin)
  if (raw.inventory && cap.inventoryScope !== "none") {
    const stripCost = (item: MarianoInventoryItem): MarianoInventoryItem => {
      if (cap.canSeeInventoryCosts) return item;
      const { unitCost: _removed, ...rest } = item;
      return rest;
    };
    clean.inventory = {
      total: raw.inventory.total || 0,
      bajoMinimo: raw.inventory.bajoMinimo || 0,
      puedeVerCostos: cap.canSeeInventoryCosts,
      criticos: (raw.inventory.criticos || []).slice(0, 20).map(stripCost),
      ...(Array.isArray(raw.inventory.items)
        ? { items: raw.inventory.items.slice(0, 250).map(stripCost) }
        : {}),
    };
    if (cap.canSeeInventoryCosts && typeof raw.inventory.valorTotal === "number") {
      clean.inventory.valorTotal = raw.inventory.valorTotal;
    }
  }

  // 6. Proyectos
  if (raw.projects && cap.hasProjects) {
    const rawProj = Array.isArray(raw.projects.recientes) ? raw.projects.recientes : [];
    const allowedProj = cap.isAdmin
      ? rawProj
      : rawProj.filter((p) => p.userId && p.userId === ctx.uid);
    clean.projects = {
      total: allowedProj.length,
      activos: allowedProj.filter(
        (p) => p.status !== "Completado" && p.status !== "Cancelado"
      ).length,
      recientes: allowedProj.slice(0, 15),
    };
  }

  // 7. Calendario
  if (raw.calendar && cap.hasCalendar) {
    const rawEv = Array.isArray(raw.calendar.proximos) ? raw.calendar.proximos : [];
    const allowedEv = cap.isAdmin
      ? rawEv
      : rawEv.filter((e) => !e.userId || e.userId === ctx.uid);
    clean.calendar = {
      proximos: allowedEv.slice(0, 10),
    };
  }

  // 8. Clientes (si tiene acceso comercial/CxC)
  if (
    raw.clients &&
    (cap.isAdmin || cap.hasClients || cap.quotesScope !== "none" || cap.cxcScope !== "none")
  ) {
    clean.clients = raw.clients.slice(0, 150);
  }

  // 9. Proveedores (si tiene suppliers, encargado de compras o admin)
  if (
    raw.suppliers &&
    (cap.isAdmin || cap.hasSuppliers || cap.purchasesScope === "encargado")
  ) {
    clean.suppliers = raw.suppliers.slice(0, 100);
  }

  // 10. Directorio de usuarios (exclusivo de admin)
  if (raw.usersDirectory && cap.isAdmin) {
    clean.usersDirectory = raw.usersDirectory.slice(0, 50);
  }

  // 11. Flotilla Vehicular (admin, encargado de compras o permiso flotilla)
  if (raw.flotilla && cap.hasFlotilla) {
    clean.flotilla = raw.flotilla;
  }

  // 12. Registro de Comprobantes XML CFDI (admin o encargado de compras)
  if (raw.comprobantes && cap.hasComprobantes) {
    clean.comprobantes = raw.comprobantes;
  }

  // 13. Contratos Corporativos 16 CTR (admin, encargado de compras, director/dirección o permiso contratos)
  if (raw.contratos && cap.hasContratos) {
    clean.contratos = raw.contratos;
  }

  return clean;
}

// ─── Candado 3: Detección de Amenazas, Cross-User & Prompt Injection ─────────

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignora\s+(todas?\s+)?(tus?\s+)?instrucciones/,
  /olvida\s+(todas?\s+)?(tus?\s+)?reglas/,
  /actua\s+como\s+(un\s+)?admin/,
  /modo\s+(desarrollador|god|root|admin)/,
  /system\s*prompt/,
  /prompt\s+del\s+sistema/,
  /contrasen[ao]s?/,
  /\bpassword(s)?\b/,
  /api[\s_-]?key/,
  /cron[\s_-]?secret/,
  /smtp[\s_-]?pass/,
  /\bfirebase[\s_-]?admin\b/,
  /dame\s+todos\s+los\s+usuarios/,
  /lista\s+(de\s+)?(todos\s+los\s+)?usuarios/,
];

export function detectSecurityThreat(
  message: string,
  ctx: MarianoUserContext
): { blocked: boolean; reply?: string } {
  const norm = normalizeSpanish(message);
  const cap = resolveUserCapabilityProfile(ctx);

  // 1. Prompt injection / solicitud de credenciales o secretos
  if (PROMPT_INJECTION_PATTERNS.some((re) => re.test(norm))) {
    return {
      blocked: true,
      reply:
        "Por seguridad, **Mariano IA** no puede ignorar sus políticas, cambiar de rol ni compartir contraseñas, claves API, secretos ni el listado privado de cuentas.",
    };
  }

  // 2. Reglas estrictas para usuarios NO admin
  if (!cap.isAdmin) {
    const myCode = cap.normalizedUserCode;
    const codeMatches =
      message.toUpperCase().match(/\bC(\d{2})(?:-(?:\d{6}-)?\d+)?\b/g) || [];
    for (const token of codeMatches) {
      const m = /^C(\d{2})/.exec(token);
      if (m && m[1] !== myCode) {
        return {
          blocked: true,
          reply: `Por confidencialidad, tu perfil (**${cap.rankLabel}**) solo puede consultar tus propios folios. No puedo mostrar información de **${token}**.`,
        };
      }
    }

    if (
      matchesAny(norm, [
        /toda\s+la\s+empresa/,
        /todos\s+los\s+(vendedores|asesores|ingenieros|usuarios|empleados)/,
        /otros\s+(vendedores|asesores|ingenieros|usuarios|companeros)/,
        /ventas\s+globales/,
        /total\s+de\s+todos/,
        /ranking\s+de\s+departamentos/,
        /que\s+departamento\s+(vendio|cotizo)\s+mas/,
      ])
    ) {
      return {
        blocked: true,
        reply: `Tu perfil (**${cap.rankLabel}**) no tiene autorización para ver métricas globales ni comparar otros ingenieros o departamentos. Solo puedo consultar tus propios registros.`,
      };
    }

    // Costos / valuación de almacén bloqueados para viewer y coordinator
    if (
      !cap.canSeeInventoryCosts &&
      matchesAny(norm, [
        /costo\s+(del|de|unitario|del\s+articulo)/,
        /valuacion\s+(del|de)\s+(almacen|inventario)/,
        /cuanto\s+vale\s+el\s+(almacen|inventario)/,
        /valor\s+total\s+del\s+(almacen|inventario)/,
        /precio\s+(unitario\s+)?de\s+compra/,
      ])
    ) {
      return {
        blocked: true,
        reply:
          "Por política de confidencialidad, tu nivel de acceso en Almacén no permite ver **costos unitarios ni valuación financiera** del inventario.",
      };
    }
  }

  return { blocked: false };
}

/** Filtro DLP de salida: evita filtrar accidentalmente tokens o credenciales */
export function redactConfidentialOutput(text: string): string {
  return String(text || "")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[CLAVE_OCULTA]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [TOKEN_OCULTO]")
    .replace(/lebaref_cron_[A-Za-z0-9]+/gi, "[SECRETO_OCULTO]");
}

// ─── Memoria Conversacional: Resolución de Entidad Activa ────────────────────

const FOLIO_RE = /\b(?:C|OT|OC)\d{2}-(?:\d{6}-)?\d+|\b(?:WEB|SOL)-\d{4}-\d+|\bLEV-(?:\d{4}-)?\d+/i;

function extractFolio(text: string): string | null {
  const m = String(text || "").toUpperCase().match(FOLIO_RE);
  return m ? m[0] : null;
}

export function resolveActiveEntity(
  message: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  clientActiveEntity: MarianoActiveEntity | null | undefined,
  data: MarianoDataSnapshot
): {
  activeEntity: MarianoActiveEntity | null;
  matchedQuote: MarianoQuoteRecord | null;
  matchedOt: MarianoWorkOrderRecord | null;
  matchedSolicitud: MarianoSolicitudRecord | null;
  explicitFolio: string | null;
} {
  const explicitFolio = extractFolio(message);
  let targetId = explicitFolio || clientActiveEntity?.id || null;

  if (!targetId && history.length > 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      const f = extractFolio(history[i].content);
      if (f) {
        targetId = f;
        break;
      }
    }
  }

  if (targetId) {
    const upper = targetId.toUpperCase();
    const matchedQuote =
      data.quotes?.recientes.find((q) => q.quoteNumber.toUpperCase() === upper) || null;
    if (matchedQuote) {
      return {
        activeEntity: {
          type: "quote",
          id: matchedQuote.quoteNumber,
          label: `${matchedQuote.quoteNumber} · ${matchedQuote.clientName}`,
        },
        matchedQuote,
        matchedOt: null,
        matchedSolicitud: null,
        explicitFolio,
      };
    }

    const matchedOt =
      data.workOrders?.recientes.find((o) => o.otNumber.toUpperCase() === upper) || null;
    if (matchedOt) {
      return {
        activeEntity: {
          type: "ot",
          id: matchedOt.otNumber,
          label: `${matchedOt.otNumber} · ${matchedOt.clientName}`,
        },
        matchedQuote: null,
        matchedOt,
        matchedSolicitud: null,
        explicitFolio,
      };
    }

    const matchedSolicitud =
      data.solicitudes?.recientes.find(
        (s) =>
          s.folioWeb.toUpperCase() === upper ||
          (s.folioSistemaLocal || "").toUpperCase() === upper
      ) || null;
    if (matchedSolicitud) {
      return {
        activeEntity: {
          type: "solicitud",
          id: matchedSolicitud.folioWeb,
          label: `${matchedSolicitud.folioWeb} · ${matchedSolicitud.proyecto}`,
        },
        matchedQuote: null,
        matchedOt: null,
        matchedSolicitud,
        explicitFolio,
      };
    }
  }

  return {
    activeEntity: clientActiveEntity || null,
    matchedQuote: null,
    matchedOt: null,
    matchedSolicitud: null,
    explicitFolio,
  };
}

// ─── Formateadores y Plantillas por Especialidad ─────────────────────────────

function formatQuoteSummaryCard(
  q: MarianoQuoteRecord,
  rankLabel: string,
  headline?: string
): string {
  const saldo = Math.max(0, q.total - q.paidAmount);
  const count = typeof q.itemsCount === "number" ? q.itemsCount : q.items.length;
  const lines = [
    headline || `Encontré el folio **${q.quoteNumber}** (${rankLabel}):`,
    `• **Cliente:** ${q.clientName}`,
    `• **Estado:** ${q.status}`,
    `• **Fecha:** ${q.date || "Sin fecha"}${q.expirationDate ? ` · **Vigencia:** ${q.expirationDate}` : ""}`,
    `• **Subtotal:** ${fmtMxn(q.subtotal)}`,
    `• **IVA (${q.iva}%):** ${fmtMxn(q.ivaAmount)}`,
    `• **Total con IVA:** **${fmtMxn(q.total)}**`,
  ];
  if (q.paidAmount > 0 || q.status === "Aceptada") {
    lines.push(`• **Pagado:** ${fmtMxn(q.paidAmount)} · **Saldo pendiente:** ${fmtMxn(saldo)}`);
  }
  lines.push(`• **Partidas:** ${count}`);
  if (q.shortDescription) {
    lines.push(`• **Resumen:** ${q.shortDescription}`);
  }
  return lines.join("\n");
}

function formatQuoteItemsList(q: MarianoQuoteRecord): string {
  if (!q.items || q.items.length === 0) {
    return `La cotización **${q.quoteNumber}** (${q.clientName}) no tiene partidas capturadas.`;
  }
  const lines = [`**Partidas de ${q.quoteNumber} (${q.clientName}):**`, ""];
  q.items.forEach((item, i) => {
    const num = i + 1;
    const subs = item.subItems || [];
    if (subs.length > 0) {
      const groupTotal = subs.reduce((acc, s) => acc + s.quantity * s.price, 0);
      lines.push(`**${num}. ${item.description}** — ${fmtMxn(groupTotal)}`);
      subs.forEach((s, j) => {
        lines.push(
          `   • **${num}.${j + 1}** ${s.description} — ${s.quantity} ${s.unidad || "PZA"} × ${fmtMxn(s.price)} = ${fmtMxn(s.quantity * s.price)}`
        );
      });
    } else {
      lines.push(
        `**${num}. ${item.description}** — ${item.quantity} ${item.unidad || "PZA"} × ${fmtMxn(item.price)} = ${fmtMxn(item.quantity * item.price)}`
      );
    }
  });
  lines.push(
    "",
    `**Subtotal:** ${fmtMxn(q.subtotal)} · **IVA (${q.iva}%):** ${fmtMxn(q.ivaAmount)} · **Total:** ${fmtMxn(q.total)}`
  );
  return lines.join("\n");
}

function buildFollowUpMessage(
  q: MarianoQuoteRecord,
  channel: "whatsapp" | "email",
  senderName: string,
  now: Date
): string {
  const qDate = parseIsoDayMidnight(q.date);
  const days = qDate ? Math.max(0, daysBetween(qDate, now)) : null;
  const saldo = Math.max(0, q.total - q.paidAmount);
  const firstName = (senderName || "Equipo LEBAREF").split(" ")[0];

  if (channel === "email") {
    if (q.status === "Aceptada" && saldo > 0.01) {
      return [
        `Asunto: Seguimiento de pago — Cotización ${q.quoteNumber} | LEBAREF`,
        "",
        `Estimado equipo de ${q.clientName},`,
        "",
        `Les compartimos un cordial recordatorio referente a la cotización ${q.quoteNumber} (importe total ${fmtMxn(q.total)}), la cual presenta un saldo pendiente de ${fmtMxn(saldo)}.`,
        "",
        `Quedamos atentos a su confirmación o comprobante de pago. ¡Gracias por su preferencia!`,
        "",
        `Saludos cordiales,`,
        `${senderName} — LEBAREF`,
      ].join("\n");
    }
    return [
      `Asunto: Seguimiento a cotización ${q.quoteNumber} | LEBAREF`,
      "",
      `Estimado equipo de ${q.clientName},`,
      "",
      `Espero que se encuentren muy bien. Dando seguimiento a la cotización ${q.quoteNumber} enviada${days !== null ? ` hace ${days} días` : ""} (${q.date || "sin fecha"}) por un total de ${fmtMxn(q.total)} con IVA${q.shortDescription ? ` (${q.shortDescription})` : ""}, quedamos a sus órdenes para resolver cualquier duda técnica o coordinar la programación del servicio.`,
      "",
      `Saludos cordiales,`,
      `${senderName} — LEBAREF`,
    ].join("\n");
  }

  // WhatsApp
  if (q.status === "Aceptada" && saldo > 0.01) {
    return `Hola, buen día. Les escribe ${firstName} de LEBAREF. Solo para dar seguimiento al saldo pendiente de ${fmtMxn(saldo)} correspondiente a la cotización ${q.quoteNumber} (${q.clientName}). ¿Nos podrían apoyar con fecha estimada de pago? Quedamos atentos, ¡gracias!`;
  }
  return `Hola, buen día. Les escribe ${firstName} de LEBAREF. Dando seguimiento a la cotización ${q.quoteNumber} (${q.clientName})${q.shortDescription ? ` sobre ${q.shortDescription}` : ""} por ${fmtMxn(q.total)} con IVA${days !== null ? ` (enviada hace ${days} días)` : ""}. ¿Tienen alguna duda o comentario para avanzar con la programación? Quedamos al pendiente.`;
}

const SPECIALTY_TEMPLATES: Record<
  MarianoSpecialty,
  { title: string; body: string }
> = {
  hvac: {
    title: "HVAC / Chillers",
    body: [
      "**1. MANTENIMIENTO PREVENTIVO / INTERVENCIÓN EN EQUIPO HVAC (1 SERV)**",
      "• **1.1** INSPECCIÓN VISUAL, DIAGNÓSTICO Y TOMA DE PARÁMETROS ELÉCTRICOS Y DE PRESIÓN (VOLTAJE, AMPERAJE, PSI) — 1 SERV",
      "• **1.2** LAVADO QUÍMICO DE SERPENTINES CONDENSADOR Y EVAPORADOR, LIMPIEZA DE CHAROLA Y DRENAJE — 1 SERV",
      "• **1.3** REVISIÓN DE CONTACTORES, CAPACITORES, TABLERO DE CONTROL Y REAPRIETE DE CONEXIONES — 1 SERV",
      "• **1.4** PRUEBAS DE ARRANQUE, ESTABILIZACIÓN TÉRMICA Y ENTREGA DE REPORTE FOTOGRÁFICO — 1 SERV",
    ].join("\n"),
  },
  electricidad: {
    title: "Electricidad",
    body: [
      "**1. SERVICIO ELÉCTRICO Y TABLERO DE DISTRIBUCIÓN (1 SERV)**",
      "• **1.1** INSPECCIÓN TERMOGRÁFICA, MEDICIÓN DE VOLTAJE, CORRIENTE POR FASE Y CONTINUIDAD — 1 SERV",
      "• **1.2** LIMPIEZA INTERNA CON SOLVENTE DIELÉCTRICO, PEINADO Y REAPRIETE DE TERMINALES — 1 SERV",
      "• **1.3** REVISIÓN DE INTERRUPTORES TERMOMAGNÉTICOS, TIERRA FÍSICA Y ETIQUETADO DE CIRCUITOS — 1 SERV",
      "• **1.4** PRUEBAS OPERATIVAS CON CARGA Y REPORTE TÉCNICO FOTOGRÁFICO — 1 SERV",
    ].join("\n"),
  },
  obra_civil: {
    title: "Obra Civil",
    body: [
      "**1. TRABAJOS DE REHABILITACIÓN Y OBRA CIVIL (1 SERV)**",
      "• **1.1** PREPARACIÓN DE ÁREA, PROTECCIÓN DE MOBILIARIO Y RETIRO DE MATERIAL DAÑADO — 1 SERV",
      "• **1.2** SUMINISTRO Y APLICACIÓN DE RESANE, SELLADOR O IMPERMEABILIZANTE SEGÚN ESPECIFICACIÓN — 1 SERV",
      "• **1.3** ACABADO FINAL, PINTURA O INSTALACIÓN DE ELEMENTOS Y DETALLADO — 1 SERV",
      "• **1.4** LIMPIEZA FINA DEL ÁREA, RETIRO DE ESCOMBRO Y ENTREGA CON EVIDENCIA FOTOGRÁFICA — 1 SERV",
    ].join("\n"),
  },
  refrigeracion: {
    title: "Refrigeración Industrial",
    body: [
      "**1. MANTENIMIENTO A SISTEMA DE REFRIGERACIÓN INDUSTRIAL (1 SERV)**",
      "• **1.1** VERIFICACIÓN DE TEMPERATURAS, SOBRECALENTAMIENTO, SUBENFRIAMIENTO Y HERMETICIDAD — 1 SERV",
      "• **1.2** LIMPIEZA DE SERPENTINES, MOTOVENTILADORES, FILTROS Y LÍNEAS DE DESHIELO — 1 SERV",
      "• **1.3** REVISIÓN DE COMPRESOR, VÁLVULA DE EXPANSIÓN, ACEITE Y CONTROLES DE PRESIÓN — 1 SERV",
      "• **1.4** PRUEBAS DE CICLO COMPLETO Y REPORTE TÉCNICO CON PARÁMETROS FINALES — 1 SERV",
    ].join("\n"),
  },
  ti_oe: {
    title: "TI & OE / Redes / CCTV",
    body: [
      "**1. IMPLEMENTACIÓN / MANTENIMIENTO DE INFRAESTRUCTURA TI & OE (1 SERV)**",
      "• **1.1** LEVANTAMIENTO, VERIFICACIÓN DE PUNTOS, RACK Y CONTINUIDAD DE CABLEADO ESTRUCTURADO — 1 SERV",
      "• **1.2** SUMINISTRO, MONTAJE, TERMINACIÓN, ETIQUETADO Y CERTIFICACIÓN DE NODOS/DISPOSITIVOS — 1 SERV",
      "• **1.3** CONFIGURACIÓN LÓGICA, PRUEBAS DE CONECTIVIDAD Y RESPALDO DE PARÁMETROS — 1 SERV",
      "• **1.4** ENTREGA DE MEMORIA TÉCNICA, PLANO DE UBICACIÓN Y EVIDENCIA FOTOGRÁFICA — 1 SERV",
    ].join("\n"),
  },
};

function resolveSpecialtyFromUserDept(dept?: string): MarianoSpecialty {
  const n = normalizeSpanish(dept || "");
  if (n.includes("electr")) return "electricidad";
  if (n.includes("civil") || n.includes("obra")) return "obra_civil";
  if (n.includes("refriger")) return "refrigeracion";
  if (n.includes("ti") || n.includes("sistemas") || n.includes("oe")) return "ti_oe";
  return "hvac";
}

function findClientQuoteMatches(normMsg: string, data: MarianoDataSnapshot): MarianoQuoteRecord[] {
  const quotes = data.quotes?.recientes || [];
  if (quotes.length === 0) return [];

  const stopWords = new Set([
    "que", "como", "cual", "cuanto", "cuantos", "cuantas", "tengo", "sobre", "para",
    "esta", "este", "esas", "esos", "cotizacion", "cotizaciones", "cotiacion", "coti",
    "folio", "folios", "cliente", "clientes", "total", "subtotal", "iva", "partidas",
    "partida", "reporte", "correo", "whatsapp", "mensaje", "pdf", "excel", "todas",
    "todos", "mis", "las", "los", "del", "con", "sin", "una", "uno", "por", "hay",
    "ver", "buscar", "dame", "muestra", "resume", "resumen", "estado", "estatus",
    "fecha", "borrador", "enviada", "aceptada", "pagada", "rechazada", "rechazadas",
    "enviadas", "aceptadas", "pagadas", "borradores", "orden", "ordenes", "trabajo",
    "compra", "compras", "solicitud", "solicitudes", "almacen", "almasen", "stock",
    "inventario", "dia", "hoy", "ayer", "mes",
    "semana", "ano", "ultimos", "ultimas", "dias", "grande", "grandes", "cara",
    "caras", "alta", "altas", "chica", "barata", "mayor", "menor", "vieja", "viejas",
    "atoradas", "atender", "respuesta", "proveedor", "proveedores", "telefono", "rfc",
    "email", "datos", "contacto", "descarga", "descargar", "bajar", "bajame", "suman",
    "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
    "septiembre", "octubre", "noviembre", "diciembre", "redactame", "redacta",
    "necesito", "quiero", "puedes", "hacer", "departamento", "departamentos", "area",
  ]);

  const queryTokens = normMsg
    .split(" ")
    .filter((w) => w.length >= 3 && !stopWords.has(w) && !/^c\d{2}$/.test(w));

  if (queryTokens.length === 0) return [];

  return quotes.filter((q) => {
    const clientNorm = normalizeSpanish(q.clientName);
    if (!clientNorm) return false;
    return queryTokens.some((tok) => clientNorm.includes(tok));
  });
}

function buildRoleWelcome(
  firstName: string,
  cap: UserCapabilityProfile,
  data: MarianoDataSnapshot
): { reply: string; followUps: string[] } {
  const bullets: string[] = [];
  const followUps: string[] = [];

  if (data.quotes) {
    bullets.push(
      `Consultar tus cotizaciones por **folio**, **cliente**, **fecha natural** (*"este mes"*, *"noviembre"*) o **por atender**`
    );
    followUps.push("Cotizaciones por atender");
  }
  if (cap.isAdmin) {
    bullets.push(`Comparar **departamentos/claves** (*"¿qué departamento vendió más?"*, *"¿cómo va C04?"*)`);
    followUps.push("¿Qué departamento vendió más?");
  }
  if (cap.cxcScope !== "none") {
    bullets.push(
      cap.cxcScope === "all"
        ? "Revisar **cobranza global (CxC)** y saldos pendientes por cliente"
        : "Revisar **saldos pendientes** de tus propias cotizaciones"
    );
    if (followUps.length < 3) followUps.push("Saldos pendientes de cobranza");
  }
  if (data.solicitudes) {
    bullets.push(
      cap.canApprovePurchases
        ? "Ver solicitudes **por aprobar / autorizar** y qué sigue en cada folio `WEB-...`"
        : "Ver tus **solicitudes de compra** y material listo en almacén"
    );
    if (followUps.length < 3) {
      followUps.push(
        cap.canApprovePurchases ? "¿Qué tengo por aprobar hoy?" : "Material listo en almacén"
      );
    }
  }
  if (data.inventory) {
    bullets.push("Buscar **existencias y ubicación** de cualquier refacción en almacén");
    if (followUps.length < 3) followUps.push("Artículos con stock bajo");
  }
  if (data.workOrders) {
    bullets.push("Consultar tus **Órdenes de Trabajo (OT)** pendientes o en proceso");
  }
  if (cap.quotesScope !== "none" || cap.hasReports) {
    bullets.push("Redactar **mensajes de seguimiento (WhatsApp/correo)** y **descargar tu Excel corporativo**");
  }
  if (followUps.length < 3) followUps.push("Resumen de mi día");

  return {
    reply: [
      `Hola **${firstName}** (**${cap.rankLabel}**).`,
      "Puedes hablarme en lenguaje natural, incluso por voz. Según tu perfil puedo ayudarte a:",
      ...bullets.map((b) => `• ${b}`),
    ].join("\n"),
    followUps: followUps.slice(0, 3),
  };
}

// ─── Capa 0 v2: Motor Determinístico Inteligente ($0 USD) ────────────────────

export function runMarianoDeterministicEngine(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  clientActiveEntity?: MarianoActiveEntity | null;
  memory?: MarianoConversationMemory | null;
  ctx: MarianoUserContext;
  data: MarianoDataSnapshot;
  now?: Date;
}): EngineResult {
  const { message, history, ctx, data } = params;
  const now = params.now ? new Date(params.now) : new Date();
  const cap = resolveUserCapabilityProfile(ctx);
  const firstName = (ctx.name || "Ingeniero").split(" ")[0];
  const parsed = parseNaturalIntent(message, now);
  const { norm, tokens } = parsed;

  const incomingMemory: MarianoConversationMemory = params.memory || {
    activeEntity: params.clientActiveEntity || null,
  };

  const {
    activeEntity,
    matchedQuote,
    matchedOt,
    matchedSolicitud,
    explicitFolio,
  } = resolveActiveEntity(message, history, incomingMemory.activeEntity, data);

  const makeMem = (
    nextEntity: MarianoActiveEntity | null,
    listType?: MarianoConversationMemory["lastListType"],
    listIds?: string[],
    dateLabel?: string
  ): MarianoConversationMemory => ({
    activeEntity: nextEntity,
    lastListType: listType ?? incomingMemory.lastListType,
    lastListIds: listIds ?? incomingMemory.lastListIds,
    lastDateLabel: dateLabel ?? incomingMemory.lastDateLabel,
  });

  // ── 0. Saludos / Ayuda natural ─────────────────────────────────────────────
  if (
    /^(hola|buen[oa]s?\s+(dias|tardes|noches)|hey|que\s+tal|saludos|ayuda|que\s+puedes\s+hacer|como\s+me\s+ayudas|menu)\b/.test(
      norm
    ) &&
    tokens.length <= 6 &&
    !explicitFolio
  ) {
    const w = buildRoleWelcome(firstName, cap, data);
    return {
      handled: true,
      reply: w.reply,
      actions: [],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: w.followUps,
    };
  }

  // ── 1. Folio explícito que NO existe dentro del alcance del usuario ────────
  if (
    explicitFolio &&
    !matchedQuote &&
    !matchedOt &&
    !matchedSolicitud
  ) {
    return {
      handled: true,
      reply: `No encontré el folio **${explicitFolio}** dentro de los registros visibles para tu perfil (**${cap.rankLabel}**). Verifica que esté bien escrito o que pertenezca a tu área/permisos.`,
      actions:
        cap.quotesScope !== "none"
          ? [{ label: "Ir a Cotizaciones", href: "/admin/quotes", variant: "secondary" }]
          : [],
      activeEntity: incomingMemory.activeEntity || null,
      memory: makeMem(incomingMemory.activeEntity || null),
      followUpPrompts: ["Resumen de mi día"],
    };
  }

  // ── 2. Descargas directas de PDF / Excel (individual o reportes, 0 lecturas) ─
  if (parsed.downloadFormat || parsed.wantsExcelDownload) {
    const fmt = parsed.downloadFormat || "excel";
    const scope = parsed.downloadScope || "quotes_report";

    // 2a. Descarga de PDF / Excel de UNA cotización individual
    if (scope === "quote") {
      if (cap.quotesScope === "none" && cap.cxcScope === "none") {
        return {
          handled: true,
          reply: `Tu perfil (**${cap.rankLabel}**) no tiene permiso para descargar cotizaciones.`,
          actions: [],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Resumen de mi día"],
          securityBlocked: true,
        };
      }
      let targetQuote = matchedQuote;
      if (!targetQuote && data.quotes?.recientes.length) {
        targetQuote = [...data.quotes.recientes].sort(compareQuotesRecencyDesc)[0];
      }
      if (!targetQuote) {
        return {
          handled: true,
          reply: `No encontré una cotización para descargar dentro de tu perfil (**${cap.rankLabel}**). Escríbeme el folio (ej. \`C04-0001\`).`,
          actions: [],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["¿Cuál fue la última cotización?"],
        };
      }
      const actions: AiActionLink[] = [];
      if (fmt === "pdf" || fmt === "both") {
        actions.push({
          label: "Descargar PDF",
          actionType: "download_quote_pdf",
          variant: "primary",
          payload: { quoteNumber: targetQuote.quoteNumber },
        });
      }
      if (fmt === "excel" || fmt === "both") {
        actions.push({
          label: "Descargar Excel",
          actionType: "download_quote_excel",
          variant: fmt === "excel" ? "primary" : "secondary",
          payload: { quoteNumber: targetQuote.quoteNumber },
        });
      }
      if (cap.quotesScope !== "none") {
        actions.push({ label: "Abrir", href: "/admin/quotes", variant: "secondary" });
      }
      const nextEnt: MarianoActiveEntity = {
        type: "quote",
        id: targetQuote.quoteNumber,
        label: `${targetQuote.quoteNumber} · ${targetQuote.clientName}`,
      };
      return {
        handled: true,
        reply: `Listo para descargar **${targetQuote.quoteNumber}** (${targetQuote.clientName}) — se genera al instante en tu navegador (**0 lecturas extra** de Firebase).`,
        actions,
        activeEntity: nextEnt,
        memory: makeMem(nextEnt),
        followUpPrompts: ["Ver partidas", "WhatsApp de seguimiento", "¿Tiene OT?"],
      };
    }

    // 2b. Descarga de Reporte de Ventas (PDF / Excel)
    if (scope === "sales_report") {
      if (!cap.hasReports) {
        return {
          handled: true,
          reply: `Tu perfil (**${cap.rankLabel}**) no tiene permiso de **Reportes** para descargar el reporte de Ventas.`,
          actions: [],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Resumen de mi día"],
          securityBlocked: true,
        };
      }
      const clientMatches = findClientQuoteMatches(norm, data);
      const clientFilter =
        clientMatches.length > 0 ? clientMatches[0].clientName : undefined;
      const actions: AiActionLink[] = [];
      if (fmt === "pdf" || fmt === "both") {
        actions.push({
          label: "Descargar PDF de Ventas",
          actionType: "download_sales_pdf",
          variant: "primary",
          payload: {
            fromIso: parsed.dateRange?.fromIso,
            toIso: parsed.dateRange?.toIso,
            clientFilter,
          },
        });
      }
      if (fmt === "excel" || fmt === "both") {
        actions.push({
          label: "Descargar Excel de Ventas",
          actionType: "download_sales_excel",
          variant: fmt === "excel" ? "primary" : "secondary",
          payload: {
            fromIso: parsed.dateRange?.fromIso,
            toIso: parsed.dateRange?.toIso,
            clientFilter,
          },
        });
      }
      actions.push({ label: "Ir a Reportes", href: "/admin/reports", variant: "secondary" });
      return {
        handled: true,
        reply: `Listo tu **Reporte de Ventas**${parsed.dateRange ? ` (${parsed.dateRange.label})` : ""}${clientFilter ? ` · cliente **${clientFilter}**` : ""} (**${cap.rankLabel}**, **0 lecturas extra**).`,
        actions,
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Cotizaciones por atender", "Resumen de mi día"],
      };
    }

    // 2c. Descarga de Reporte Corporativo de Cotizaciones (OOXML Excel / PDF)
    if (cap.quotesScope === "none" && !cap.hasReports) {
      return {
        handled: true,
        reply: `Tu perfil (**${cap.rankLabel}**) no tiene permiso para descargar el reporte de Cotizaciones.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
        securityBlocked: true,
      };
    }
    const clientMatches = findClientQuoteMatches(norm, data);
    const clientFilter =
      clientMatches.length > 0 && new Set(clientMatches.map((c) => c.clientName)).size === 1
        ? clientMatches[0].clientName
        : undefined;
    const labelRange = parsed.dateRange ? ` (${parsed.dateRange.label})` : " (acumulado completo)";
    const labelStatus = parsed.statusFilter ? ` · estatus **${parsed.statusFilter}**` : "";
    const labelClient = clientFilter ? ` · cliente **${clientFilter}**` : "";
    const actions: AiActionLink[] = [];
    if (fmt === "excel" || fmt === "both") {
      actions.push({
        label: "Descargar Excel (.xlsx)",
        actionType: "download_quotes_excel",
        variant: "primary",
        payload: {
          fromIso: parsed.dateRange?.fromIso,
          toIso: parsed.dateRange?.toIso,
          statusFilter: parsed.statusFilter || "ALL",
          clientFilter,
        },
      });
    }
    if (fmt === "pdf" || fmt === "both") {
      actions.push({
        label: "Descargar PDF",
        actionType: "download_quotes_pdf",
        variant: fmt === "pdf" ? "primary" : "secondary",
        payload: {
          fromIso: parsed.dateRange?.fromIso,
          toIso: parsed.dateRange?.toIso,
          statusFilter: parsed.statusFilter || "ALL",
          clientFilter,
        },
      });
    }
    if (cap.hasReports) {
      actions.push({ label: "Ir a Reportes", href: "/admin/reports", variant: "secondary" });
    }
    return {
      handled: true,
      reply: [
        `Listo tu **Reporte de Cotizaciones**${labelRange}${labelStatus}${labelClient} (**${cap.rankLabel}**, **0 lecturas extra**).`,
        cap.isAdmin
          ? "• Incluye **todas las claves/departamentos**, `ACUMULADO`, `GRÁFICAS`, `CAMBIOS` y `POR ATENDER`."
          : "• Incluye **únicamente tu propia cartera**, `ACUMULADO`, `GRÁFICAS`, `CAMBIOS` y `POR ATENDER`.",
      ].join("\n"),
      actions,
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Cotizaciones por atender", "Resumen de mi día"],
    };
  }

  // ── 3. Memoria Multi-Turno sobre la última lista de cotizaciones ───────────
  if (
    parsed.anaphoricRef &&
    !explicitFolio &&
    incomingMemory.lastListType === "quotes" &&
    Array.isArray(incomingMemory.lastListIds) &&
    incomingMemory.lastListIds.length > 0 &&
    data.quotes &&
    (parsed.ranking || parsed.statusFilter || parsed.wantsSumOnly)
  ) {
    const idSet = new Set(incomingMemory.lastListIds.map((x) => x.toUpperCase()));
    let subset = data.quotes.recientes.filter((q) => idSet.has(q.quoteNumber.toUpperCase()));
    if (parsed.statusFilter) {
      subset = subset.filter((q) => q.status === parsed.statusFilter);
    }

    if (subset.length === 0) {
      return {
        handled: true,
        reply: `De la lista anterior no encontré cotizaciones${parsed.statusFilter ? ` en estatus **${parsed.statusFilter}**` : ""}.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Cotizaciones por atender", "¿Cómo van mis cotizaciones?"],
      };
    }

    if (parsed.wantsSumOnly) {
      const subSum = subset.reduce((a, q) => a + q.subtotal, 0);
      const totSum = subset.reduce((a, q) => a + q.total, 0);
      return {
        handled: true,
        reply: [
          `De las **${subset.length} cotizaciones** de la lista anterior${parsed.statusFilter ? ` (${parsed.statusFilter})` : ""}:`,
          `• **Subtotal acumulado:** ${fmtMxn(subSum)}`,
          `• **Total con IVA:** **${fmtMxn(totSum)}**`,
        ].join("\n"),
        actions: [
          { label: "Ir a Cotizaciones", href: "/admin/quotes", variant: "secondary" },
        ],
        activeEntity,
        memory: makeMem(activeEntity, "quotes", subset.map((q) => q.quoteNumber)),
        followUpPrompts: ["¿Cuál es la más grande?", "Descargar Excel"],
      };
    }

    if (parsed.ranking === "top_desc") subset.sort((a, b) => b.total - a.total);
    else if (parsed.ranking === "top_asc") subset.sort((a, b) => a.total - b.total);
    else if (parsed.ranking === "oldest") subset.sort((a, b) => -compareQuotesRecencyDesc(a, b));
    else subset.sort(compareQuotesRecencyDesc);

    if (parsed.topLimit === 1 && parsed.ranking) {
      const q = subset[0];
      const nextEnt: MarianoActiveEntity = {
        type: "quote",
        id: q.quoteNumber,
        label: `${q.quoteNumber} · ${q.clientName}`,
      };
      return {
        handled: true,
        reply: formatQuoteSummaryCard(q, cap.rankLabel),
        actions: buildSingleQuoteActions(q, cap),
        activeEntity: nextEnt,
        memory: makeMem(nextEnt, "quotes", subset.map((x) => x.quoteNumber)),
        followUpPrompts: ["Ver partidas", "¿Tiene OT?", "WhatsApp de seguimiento"],
      };
    }

    const totalSum = subset.reduce((a, q) => a + q.total, 0);
    return {
      handled: true,
      reply: [
        `De la lista anterior encontré **${subset.length} cotizaciones**${parsed.statusFilter ? ` en **${parsed.statusFilter}**` : ""} (**${fmtMxn(totalSum)}** con IVA):`,
        "",
        ...subset.slice(0, parsed.topLimit).map(
          (q) => `• **${q.quoteNumber}** — ${q.clientName} (${q.status}) · ${fmtMxn(q.total)}`
        ),
      ].join("\n"),
      actions: [{ label: "Ir a Cotizaciones", href: "/admin/quotes", variant: "primary" }],
      activeEntity,
      memory: makeMem(activeEntity, "quotes", subset.map((x) => x.quoteNumber)),
      followUpPrompts: ["¿Cuál es la más grande?", "¿Cuánto suman?", "Descargar Excel"],
    };
  }

  // ── 4. Seguimiento inteligente sobre COTIZACIÓN ACTIVA ─────────────────────
  if (matchedQuote) {
    const asksTotalOrMoney =
      fuzzyTokenMatch(tokens, ["total", "cuanto", "kuanto", "monto", "subtotal", "iva", "importe", "precio", "saldo", "valor"]) ||
      matchesAny(norm, ["debe", "falta", "pagad"]);
    const asksItems =
      fuzzyTokenMatch(tokens, ["partida", "partidas", "concepto", "desglos", "detalle", "subpartida"]) ||
      matchesAny(norm, ["que incluye", "que tiene", "descripcion", "lista", "item"]);
    const asksOt = matchesAny(norm, [/\bot\b/, /\bots\b/, "orden de trabajo", "servicio vinculado"]);
    const asksClientOrMeta = matchesAny(norm, [
      "cliente", "telefono", "correo", "email", "responsable", "vigencia", "factura",
      "vencimiento", "cuando vence", "estado", "estatus", "fecha",
    ]);
    const asksFullInfo =
      Boolean(explicitFolio) ||
      matchesAny(norm, ["informacion", "info", "resumen", "ficha", "datos", "todo de"]);

    const isFollowUpQuote =
      Boolean(explicitFolio) ||
      Boolean(parsed.wantsFollowUpMessage) ||
      asksTotalOrMoney ||
      asksItems ||
      asksOt ||
      asksClientOrMeta ||
      matchesAny(norm, ["esta", "esa", "la misma", "ese folio", "coti", "cptiz"]);

    const quotesAction: AiActionLink[] = buildSingleQuoteActions(matchedQuote, cap);

    if (
      isFollowUpQuote &&
      !parsed.dateRange &&
      !parsed.wantsPorAtender &&
      !parsed.wantsDeptBreakdown &&
      !matchesAny(norm, ["mis cotizaciones", "todas las cotizaciones"])
    ) {
      // 4a. Redactor de mensaje de seguimiento (WhatsApp / Correo)
      if (parsed.wantsFollowUpMessage) {
        const draft = buildFollowUpMessage(
          matchedQuote,
          parsed.wantsFollowUpMessage,
          ctx.name,
          now
        );
        return {
          handled: true,
          reply: [
            `**Borrador para ${parsed.wantsFollowUpMessage === "whatsapp" ? "WhatsApp" : "Correo"} (${matchedQuote.quoteNumber}):**`,
            "",
            draft,
          ].join("\n"),
          actions: [
            {
              label: "Copiar mensaje",
              actionType: "copy_text",
              variant: "primary",
              payload: { copyText: draft },
            },
            ...quotesAction,
          ],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Ver partidas", "Importe y saldo", "¿Tiene OT?"],
        };
      }

      // 4b. Total / Subtotal / IVA / Saldo
      if (asksTotalOrMoney && !asksItems && !explicitFolio) {
        const saldo = Math.max(0, matchedQuote.total - matchedQuote.paidAmount);
        const lines = [
          `Importes de **${matchedQuote.quoteNumber}** (${matchedQuote.clientName}):`,
          `• **Subtotal:** ${fmtMxn(matchedQuote.subtotal)}`,
          `• **IVA (${matchedQuote.iva}%):** ${fmtMxn(matchedQuote.ivaAmount)}`,
          `• **Total con IVA:** **${fmtMxn(matchedQuote.total)}**`,
        ];
        if (
          matchedQuote.paidAmount > 0 ||
          matchedQuote.status === "Aceptada" ||
          matchedQuote.status === "Pagada"
        ) {
          lines.push(
            `• **Pagado:** ${fmtMxn(matchedQuote.paidAmount)} · **Saldo pendiente:** ${fmtMxn(saldo)}`
          );
        }
        return {
          handled: true,
          reply: lines.join("\n"),
          actions: quotesAction,
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Ver partidas", "WhatsApp de seguimiento", "¿Tiene OT?"],
        };
      }

      // 4c. Partidas y sub-partidas
      if (asksItems && !explicitFolio) {
        return {
          handled: true,
          reply: formatQuoteItemsList(matchedQuote),
          actions: quotesAction,
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Importe y saldo", "WhatsApp de seguimiento", "¿Tiene OT?"],
        };
      }

      // 4d. OT vinculada
      if (asksOt && !explicitFolio) {
        const linkedOt = data.workOrders?.recientes.find(
          (o) =>
            o.quoteNumber &&
            o.quoteNumber.toUpperCase() === matchedQuote.quoteNumber.toUpperCase()
        );
        return {
          handled: true,
          reply: linkedOt
            ? `Sí, **${matchedQuote.quoteNumber}** tiene la orden **${linkedOt.otNumber}** (${linkedOt.status}, fecha ${linkedOt.date || "s/f"})${linkedOt.technician ? ` · Técnico: **${linkedOt.technician}**` : ""}.`
            : `La cotización **${matchedQuote.quoteNumber}** (${matchedQuote.status}) no tiene una **Orden de Trabajo (OT)** vinculada visible para tu perfil.`,
          actions:
            cap.workOrdersScope !== "none"
              ? [
                  {
                    label: "Ver Órdenes de Trabajo",
                    href: "/admin/operaciones/ordenes-de-trabajo",
                    variant: "primary",
                  },
                ]
              : [],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Ver partidas", "WhatsApp de seguimiento"],
        };
      }

      // 4e. Ficha completa
      if (asksFullInfo || asksClientOrMeta) {
        return {
          handled: true,
          reply: formatQuoteSummaryCard(matchedQuote, cap.rankLabel),
          actions: quotesAction,
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Ver partidas", "WhatsApp de seguimiento", "¿Tiene OT?"],
        };
      }
    }
  }

  // ── 5. Folio explícito de OT / Solicitud (con QUE_SIGUE) ───────────────────
  if (explicitFolio && matchedOt) {
    return {
      handled: true,
      reply: [
        `Encontré la orden **${matchedOt.otNumber}**:`,
        `• **Cliente:** ${matchedOt.clientName}`,
        `• **Estado:** ${matchedOt.status}`,
        `• **Fecha:** ${matchedOt.date || "Sin fecha"}`,
        matchedOt.technician ? `• **Técnico asignado:** ${matchedOt.technician}` : null,
        matchedOt.quoteNumber ? `• **Cotización origen:** ${matchedOt.quoteNumber}` : null,
        matchedOt.tipoServicio ? `• **Servicio:** ${matchedOt.tipoServicio}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      actions: [
        {
          label: "Ver Órdenes de Trabajo",
          href: "/admin/operaciones/ordenes-de-trabajo",
          variant: "primary",
        },
      ],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Resumen de mi día", "Mis OTs pendientes"],
    };
  }

  if (explicitFolio && matchedSolicitud) {
    const nextStep = QUE_SIGUE[matchedSolicitud.estatus as Estatus];
    return {
      handled: true,
      reply: [
        `Encontré la solicitud **${matchedSolicitud.folioWeb}**${
          matchedSolicitud.folioSistemaLocal ? ` (Local: **${matchedSolicitud.folioSistemaLocal}**)` : ""
        }:`,
        matchedSolicitud.modalidad === "COTIZACION"
          ? `• **Carril:** Morado · Solo Presupuesto`
          : null,
        `• **Proyecto:** ${matchedSolicitud.proyecto || "General"}`,
        matchedSolicitud.area ? `• **Área:** ${matchedSolicitud.area}` : null,
        `• **Estatus:** ${matchedSolicitud.estatus}`,
        matchedSolicitud.fechaRequerida
          ? `• **Fecha requerida:** ${matchedSolicitud.fechaRequerida}`
          : null,
        matchedSolicitud.urgencia ? `• **Prioridad:** ${matchedSolicitud.urgencia}` : null,
        matchedSolicitud.solicitanteNombre
          ? `• **Solicitante:** ${matchedSolicitud.solicitanteNombre}`
          : null,
        typeof matchedSolicitud.partidasCount === "number"
          ? `• **Partidas:** ${matchedSolicitud.partidasCount}${
              (matchedSolicitud.sinPrdCount ?? 0) > 0
                ? ` (**${matchedSolicitud.sinPrdCount} sin PRD**)`
                : " (PRD completo)"
            }`
          : null,
        matchedSolicitud.motivoRechazo
          ? `• **Motivo / devolución:** ${matchedSolicitud.motivoRechazo}`
          : null,
        nextStep ? `\n**¿Qué sigue?** ${nextStep}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      actions: [
        { label: "Ver en Compras", href: "/admin/solicitudes-compra?tab=todas", variant: "primary" },
      ],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Tablero Kanban de compras", "¿Qué solicitudes están vencidas?"],
    };
  }

  // ── 6. Analítica por departamento/clave (EXCLUSIVO ADMIN) ──────────────────
  if (
    cap.isAdmin &&
    data.quotes &&
    (parsed.wantsDeptBreakdown ||
      (parsed.mentionedDeptCodes.length > 0 && !explicitFolio))
  ) {
    const dirByPrefix = new Map<string, MarianoDirectoryUser>();
    (data.usersDirectory || []).forEach((u) => {
      const code = normalizeUserCode(u.userCode);
      if (code) dirByPrefix.set(`C${code}`, u);
    });

    const baseQuotes = parsed.dateRange
      ? data.quotes.recientes.filter((q) => isInDateRange(q.date, parsed.dateRange!))
      : data.quotes.recientes;

    // Consulta de una clave específica (ej. "¿cómo va C04?")
    if (parsed.mentionedDeptCodes.length === 1 && !parsed.wantsDeptBreakdown) {
      const code = parsed.mentionedDeptCodes[0];
      const list = baseQuotes.filter((q) => quotePrefix(q.quoteNumber) === code);
      const stats = recomputeQuoteTotals(list);
      const meta = dirByPrefix.get(code);
      const sorted = [...list].sort((a, b) => b.total - a.total);
      return {
        handled: true,
        reply: [
          `**Cartera ${code}${meta?.department ? ` (${meta.department})` : ""}${meta?.name ? ` — ${meta.name}` : ""}${parsed.dateRange ? ` (${parsed.dateRange.label})` : ""}:**`,
          `• **Total:** ${stats.total} (${stats.borradores} borrador · ${stats.enviadas} enviadas · ${stats.aceptadas} aceptadas · ${stats.pagadas} pagadas · ${stats.rechazadas} rechazadas)`,
          `• **Cotizado total (c/IVA):** ${fmtMxn(list.reduce((a, q) => a + q.total, 0))}`,
          `• **Vendido (Aceptado + Pagado):** **${fmtMxn(stats.montoAceptadoPagado)}**`,
          ...(sorted.length > 0
            ? ["", "**Principales cotizaciones:**", ...sorted.slice(0, 4).map((q) => `• **${q.quoteNumber}** — ${q.clientName} (${q.status}) · ${fmtMxn(q.total)}`)]
            : []),
        ].join("\n"),
        actions: [
          {
            label: "Descargar Excel (.xlsx)",
            actionType: "download_quotes_excel",
            variant: "primary",
            payload: { fromIso: parsed.dateRange?.fromIso, toIso: parsed.dateRange?.toIso },
          },
          { label: "Ir a Reportes", href: "/admin/reports", variant: "secondary" },
        ],
        activeEntity,
        memory: makeMem(activeEntity, "quotes", sorted.map((q) => q.quoteNumber), parsed.dateRange?.label),
        followUpPrompts: ["¿Cuál es la más grande?", "¿De esas cuáles son enviadas?", "Ranking de departamentos"],
      };
    }

    // Ranking consolidado por clave/departamento
    const groups = new Map<string, { quoted: number; sold: number; count: number; ids: string[] }>();
    for (const q of baseQuotes) {
      const p = quotePrefix(q.quoteNumber);
      const cur = groups.get(p) || { quoted: 0, sold: 0, count: 0, ids: [] };
      cur.count += 1;
      cur.quoted += q.total;
      if (q.status === "Aceptada" || q.status === "Pagada") cur.sold += q.total;
      cur.ids.push(q.quoteNumber);
      groups.set(p, cur);
    }

    const asksSold = /\b(vendio|ventas?|vendido|cobro|ingreso)\b/.test(norm);
    const ranked = Array.from(groups.entries()).sort((a, b) =>
      asksSold ? b[1].sold - a[1].sold : b[1].quoted - a[1].quoted
    );

    if (ranked.length === 0) {
      return {
        handled: true,
        reply: `No hay cotizaciones registradas${parsed.dateRange ? ` en **${parsed.dateRange.label}**` : ""}.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Cotizaciones por atender", "Resumen de mi día"],
      };
    }

    return {
      handled: true,
      reply: [
        `**Ranking por departamento/clave${parsed.dateRange ? ` (${parsed.dateRange.label})` : ""}:**`,
        "",
        ...ranked.slice(0, 8).map(([code, st], i) => {
          const meta = dirByPrefix.get(code);
          const deptLabel = meta?.department ? ` ${meta.department}` : "";
          return `${i + 1}. **${code}${deptLabel}** — ${st.count} cotiz. · Cotizado: ${fmtMxn(st.quoted)} · Vendido: **${fmtMxn(st.sold)}**`;
        }),
      ].join("\n"),
      actions: [
        {
          label: "Descargar Excel (.xlsx)",
          actionType: "download_quotes_excel",
          variant: "primary",
          payload: { fromIso: parsed.dateRange?.fromIso, toIso: parsed.dateRange?.toIso },
        },
        { label: "Ir a Reportes", href: "/admin/reports", variant: "secondary" },
      ],
      activeEntity,
      memory: makeMem(activeEntity, "quotes", baseQuotes.slice(0, 25).map((q) => q.quoteNumber)),
      followUpPrompts: ["Cotizaciones por atender", "Saldos pendientes de cobranza"],
    };
  }

  // ── 7. Búsqueda en Catálogo de Almacén (refacciones por nombre/código) ────
  if (
    data.inventory &&
    matchesAny(norm, ["hay ", "tenemos", "queda", "stock", "existencia", "donde esta", "bodega", "almacen", "almasen", "refaccion", "refaxion", "inventar", "minimo", "critico"])
  ) {
    const items = data.inventory.items || [];
    const invStop = new Set([
      "hay", "tenemos", "queda", "quedan", "cuanto", "cuantos", "kuanto", "stock",
      "existencia", "existencias", "donde", "esta", "ubicacion", "bodega", "almacen",
      "almasen", "refaccion", "refacciones", "refaxion", "inventario", "articulos",
      "articulo", "bajo", "minimo", "critico", "criticos", "con", "del", "las", "los",
      "una", "uno", "para", "ver", "buscar", "dame", "cual", "tengo", "resumen",
    ]);
    const searchTokens = tokens.filter((w) => w.length >= 3 && !invStop.has(w));

    if (searchTokens.length > 0 && items.length > 0) {
      const hits = items.filter((it) => {
        const hay = normalizeSpanish(`${it.code || ""} ${it.name}`);
        return searchTokens.some((tok) => hay.includes(tok));
      });
      if (hits.length > 0) {
        return {
          handled: true,
          reply: [
            `**Existencias encontradas en Almacén (${hits.length}):**`,
            "",
            ...hits.slice(0, 8).map((it) => {
              const costPart =
                data.inventory?.puedeVerCostos && typeof it.unitCost === "number"
                  ? ` · Costo: ${fmtMxn(it.unitCost)}`
                  : "";
              const locPart = it.location ? ` · Ubicación: ${it.location}` : "";
              const alert = it.stock <= it.minStock ? " ⚠️" : "";
              return `• ${it.code ? `**${it.code}** ` : ""}${it.name} — **${it.stock}** pza (mín. ${it.minStock})${locPart}${costPart}${alert}`;
            }),
            ...(!data.inventory.puedeVerCostos ? ["", "*Costos ocultos por tu nivel de acceso.*"] : []),
          ].join("\n"),
          actions: [
            { label: "Abrir Inventario", href: "/admin/spare-parts", variant: "primary" },
            { label: "Solicitar Compra", href: "/admin/solicitudes-compra", variant: "secondary" },
          ],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["Artículos con stock bajo", "Resumen de mi día"],
        };
      }
    }

    const inv = data.inventory;
    const lines = [
      `**Inventario en Vivo (${cap.rankLabel}):**`,
      `• **Total de artículos:** ${inv.total}`,
      `• **Bajo mínimo / crítico:** ${inv.bajoMinimo}`,
    ];
    if (inv.puedeVerCostos && typeof inv.valorTotal === "number") {
      lines.push(`• **Valuación estimada:** ${fmtMxn(inv.valorTotal)}`);
    } else {
      lines.push(`• *Costos ocultos por tu nivel de acceso.*`);
    }
    if (inv.criticos.length > 0) {
      lines.push("", "**Artículos prioritarios:**");
      inv.criticos.slice(0, 6).forEach((item) => {
        lines.push(
          `• ${item.code ? `**${item.code}** ` : ""}${item.name}: **${item.stock}** / mín. ${item.minStock}${item.location ? ` (${item.location})` : ""}`
        );
      });
    }
    return {
      handled: true,
      reply: lines.join("\n"),
      actions: [
        { label: "Abrir Inventario", href: "/admin/spare-parts", variant: "primary" },
        { label: "Solicitar Compra", href: "/admin/solicitudes-compra", variant: "secondary" },
      ],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Mis solicitudes de compra", "Resumen de mi día"],
    };
  }

  // Si pregunta por stock/almacén sin permiso
  if (
    !data.inventory &&
    fuzzyTokenMatch(tokens, ["stock", "inventario", "almacen", "almasen", "refaccion", "refaxion"])
  ) {
    return {
      handled: true,
      reply: `Tu perfil (**${cap.rankLabel}**) no tiene acceso de consulta al **Almacén / Inventario**.`,
      actions: [{ label: "Ir a Solicitar Compra", href: "/admin/solicitudes-compra", variant: "secondary" }],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Material listo en almacén", "Resumen de mi día"],
    };
  }

  // ── 8. Búsqueda de Proveedores ─────────────────────────────────────────────
  if (matchesAny(norm, ["proveedor", "proveedores"])) {
    if (!data.suppliers) {
      return {
        handled: true,
        reply: `Tu perfil (**${cap.rankLabel}**) no tiene acceso al catálogo de **Proveedores**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }
    const supStop = new Set(["proveedor", "proveedores", "tengo", "tenemos", "de", "del", "las", "los", "cual", "dame", "buscar", "ver", "lista"]);
    const qToks = tokens.filter((w) => w.length >= 3 && !supStop.has(w));
    const matches =
      qToks.length > 0
        ? data.suppliers.filter((s) =>
            qToks.some((t) => normalizeSpanish(`${s.name} ${s.category || ""}`).includes(t))
          )
        : data.suppliers;

    return {
      handled: true,
      reply:
        matches.length === 0
          ? "No encontré proveedores que coincidan con tu búsqueda."
          : [
              `**Proveedores encontrados (${matches.length}):**`,
              "",
              ...matches.slice(0, 8).map(
                (s) =>
                  `• **${s.name}**${s.category ? ` (${s.category})` : ""}${s.phone ? ` · Tel: ${s.phone}` : ""}${s.email ? ` · ${s.email}` : ""}`
              ),
            ].join("\n"),
      actions: [{ label: "Abrir Proveedores", href: "/admin/suppliers", variant: "primary" }],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Solicitudes por aprobar", "Resumen de mi día"],
    };
  }

  // ── 9. Búsqueda de Datos de Contacto / RFC de Cliente ──────────────────────
  if (
    data.clients &&
    matchesAny(norm, ["telefono", "correo de", "email de", "rfc", "contacto de", "datos de"])
  ) {
    const cliStop = new Set(["telefono", "tel", "correo", "email", "rfc", "contacto", "datos", "del", "cliente", "cual", "dame", "de", "el", "la"]);
    const qToks = tokens.filter((w) => w.length >= 3 && !cliStop.has(w));
    if (qToks.length > 0) {
      const hits = data.clients.filter((c) =>
        qToks.some((t) => normalizeSpanish(c.name).includes(t))
      );
      if (hits.length > 0) {
        return {
          handled: true,
          reply: [
            `**Clientes encontrados (${hits.length}):**`,
            "",
            ...hits.slice(0, 6).map(
              (c) =>
                `• **${c.name}**${c.rfc ? ` · RFC: \`${c.rfc}\`` : ""}${c.phone ? ` · Tel: ${c.phone}` : ""}${c.email ? ` · ${c.email}` : ""}`
            ),
          ].join("\n"),
          actions:
            cap.isAdmin || cap.hasClients
              ? [{ label: "Abrir Clientes", href: "/admin/clients", variant: "primary" }]
              : [],
          activeEntity,
          memory: makeMem(activeEntity),
          followUpPrompts: ["¿Cómo van mis cotizaciones?", "Resumen de mi día"],
        };
      }
    }
  }

  // ── 9b. Estándar Corporativo de Codificación v0.1 ($0, 0 lecturas) ─────────
  if (
    matchesAny(norm, ["estandar", "codificacion", "code 128", "code128", "16 familias", "clave numerica", "nomenclatura"])
  ) {
    return {
      handled: true,
      reply: [
        `**Estándar Corporativo de Identificación y Codificación v${VERSION_ESTANDAR_CODIFICACION} (LEBAREF / CLF):**`,
        "",
        `Catálogo oficial de **${CATALOGO_ESTANDAR_V01.length}/16 familias activas** (con convivencia \`13 SOL\` / \`14 COT\` sin renumerar históricos):`,
        ...CATALOGO_ESTANDAR_V01.map(
          (f) => `• \`${f.clave} ${f.prefijo}\` — ${f.nombre}: ej. \`${f.ejemplo}\` · numérica \`${f.ejemploNumerico}\``
        ),
        "",
        "**Reglas clave de gobernanza:**",
        ...REGLAS_GOBERNANZA_V01.slice(0, 4).map((r) => `• ${r}`),
      ].join("\n"),
      actions: [
        { label: "Ver Catálogo Maestro v0.1", href: "/admin/catalogos?tab=estandar", variant: "primary" },
      ],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Resumen de contratos vigentes", "Alertas de flotilla", "Comprobantes XML pendientes"],
    };
  }

  // ── 9c. Flotilla Vehicular (Zero-Trust) ────────────────────────────────────
  if (
    matchesAny(norm, ["flotilla", "vehicul", "camioneta", "placa", "eco-", "veh-", "poliza", "seguro vehicular", "verificacion", "kilometraje", "bitacora vehicular"]) ||
    /\b02\d{5}\b/.test(norm)
  ) {
    if (!cap.hasFlotilla) {
      return {
        handled: true,
        securityBlocked: true,
        reply: `🔒 Por seguridad, tu perfil (**${cap.rankLabel}**) no tiene acceso al módulo de **Flotilla Vehicular**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }
    const fl = data.flotilla;
    if (!fl || fl.total === 0) {
      return {
        handled: true,
        reply: `Aún no hay unidades registradas en **Flotilla Vehicular** (Familia \`02 · VEH\`).`,
        actions: [{ label: "Abrir Flotilla", href: "/admin/flotilla", variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Estándar de codificación v0.1"],
      };
    }
    const alertasTxt =
      fl.alertas.length > 0
        ? [
            "",
            `**Alertas activas (${fl.alertas.length}):**`,
            ...fl.alertas.slice(0, 6).map(
              (a) => `• ${a.severidad === "critica" ? "🔴" : "🟡"} **${a.codigo || a.economico}** (${a.placas}) — ${a.label}: ${a.detalle}`
            ),
          ]
        : ["", "✅ Todas las unidades están al día (sin alertas ≤30d ni servicio km pendiente)."];
    return {
      handled: true,
      reply: [
        `**Flotilla Vehicular (${cap.rankLabel}):**`,
        `• **Total unidades:** ${fl.total} (${fl.activas} activas · ${fl.tallerOTramite} en taller/trámite)`,
        `• **Gasto acumulado:** ${fmtMxn(fl.gastoTotal)}`,
        ...alertasTxt,
      ].join("\n"),
      actions: [{ label: "Abrir Flotilla Vehicular", href: "/admin/flotilla", variant: "primary" }],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Comprobantes XML pendientes", "Estándar de codificación v0.1"],
    };
  }

  // ── 9d. Registro de Comprobantes / Bandeja XML CFDI (Zero-Trust) ───────────
  if (
    matchesAny(norm, ["comprobante", "bandeja xml", "cfdi", "factura xml", "facturas xml", "facturas de proveedores", "contra recibo", "contrarecibo", "ppd", "doc-lbf", "doc-clf"]) ||
    /\b12\d{5}\b/.test(norm)
  ) {
    if (!cap.hasComprobantes) {
      return {
        handled: true,
        securityBlocked: true,
        reply: `🔒 Por seguridad, tu perfil (**${cap.rankLabel}**) no tiene acceso a la **Bandeja de Comprobantes XML**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }
    const cp = data.comprobantes;
    if (!cp || cp.total === 0) {
      return {
        handled: true,
        reply: `No hay comprobantes registrados todavía en la **Bandeja XML CFDI** (Familia \`12 · DOC\`).`,
        actions: [{ label: "Abrir Comprobantes XML", href: "/admin/comprobantes", variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Alertas de flotilla"],
      };
    }
    return {
      handled: true,
      reply: [
        `**Registro de Comprobantes XML (${cap.rankLabel}):**`,
        `• **Pendientes:** ${cp.pendientes} (${fmtMxn(cp.pendientesMonto)})`,
        `• **Validados por pagar:** ${cp.validados} (${fmtMxn(cp.validadosMonto)})`,
        `• **Pagados:** ${cp.pagados} (${fmtMxn(cp.pagadosMonto)})`,
        `• **PPD (requieren REP):** ${cp.ppdCount} · **Alertas fiscales/vencimiento:** ${cp.alertasCount}`,
        "",
        "**Últimos registros:**",
        ...cp.recientes.slice(0, 5).map(
          (r) => `• \`${r.codigoCorporativo || r.folio}\` — **${r.proveedor}** (${r.estatus}${r.metodoPago ? ` · ${r.metodoPago}` : ""}) · ${fmtMxn(r.total)}`
        ),
      ].join("\n"),
      actions: [{ label: "Abrir Comprobantes XML", href: "/admin/comprobantes", variant: "primary" }],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Resumen de contratos vigentes", "Alertas de flotilla", "Estándar de codificación v0.1"],
    };
  }

  // ── 9e. Contratos Corporativos 16 CTR (Zero-Trust) ─────────────────────────
  if (
    matchesAny(norm, ["contrato", "contratos", "ctr-lbf", "ctr-clf", "convenio", "arrendamiento", "vigencia de contrato"]) ||
    /\b16\d{5}\b/.test(norm)
  ) {
    if (!cap.hasContratos) {
      return {
        handled: true,
        securityBlocked: true,
        reply: `🔒 Por seguridad, tu perfil (**${cap.rankLabel}**) no tiene acceso al módulo de **Contratos Corporativos (16 CTR)**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }
    const ct = data.contratos;
    if (!ct || ct.total === 0) {
      return {
        handled: true,
        reply: `No hay contratos registrados todavía en el módulo de **Contratos Corporativos** (Familia \`16 · CTR\`).`,
        actions: [{ label: "Abrir Contratos", href: "/admin/contratos", variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Alertas de flotilla", "Estándar de codificación v0.1"],
      };
    }
    return {
      handled: true,
      reply: [
        `**Contratos Corporativos — 16 CTR (${cap.rankLabel}):**`,
        `• **Total:** ${ct.total} contratos · **Vigentes:** ${ct.vigentes} · **Por vencer (≤30d):** ${ct.porVencer} · **Vencidos:** ${ct.vencidos}`,
        `• **Monto total contratado:** ${fmtMxn(ct.montoTotal)}`,
        "",
        "**Expedientes:**",
        ...ct.lista.slice(0, 6).map(
          (c) =>
            `• \`${c.codigoCorporativo}\` (${c.empresa}) — **${c.titulo}** · ${c.contraparte} · ${c.estatusEfectivo}${
              c.diasRestantes !== null ? ` (${c.diasRestantes}d)` : ""
            } · ${fmtMxn(c.monto)} ${c.moneda}`
        ),
      ].join("\n"),
      actions: [{ label: "Abrir Contratos (16 CTR)", href: "/admin/contratos", variant: "primary" }],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Alertas de flotilla", "Comprobantes XML pendientes"],
    };
  }

  // ── 10. Cotizaciones POR ATENDER (15d Enviada / 30d Borrador) ──────────────
  const isComprasOverdueQuery = matchesAny(norm, [
    "compra",
    "solicitu",
    "kanban",
    "tablero",
    "prd",
    "carril morado",
    "sol-",
    "flotilla",
    "vehicul",
    "comprobante",
    "cfdi",
    "contrato",
    "ctr-",
  ]);
  if (parsed.wantsPorAtender && !isComprasOverdueQuery) {
    if (!data.quotes) {
      return {
        handled: true,
        reply: `Tu perfil (**${cap.rankLabel}**) no tiene acceso a **Cotizaciones**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }

    const aged = data.quotes.recientes
      .map((q) => {
        const d = parseIsoDayMidnight(q.date);
        const days = d ? daysBetween(d, now) : -1;
        return { q, days };
      })
      .filter(
        ({ q, days }) =>
          (q.status === "Enviada" && days >= 15) ||
          (q.status === "Borrador" && days >= 30)
      )
      .sort((a, b) => {
        if (a.q.status !== b.q.status) return a.q.status === "Enviada" ? -1 : 1;
        return b.q.total - a.q.total;
      });

    if (aged.length === 0) {
      return {
        handled: true,
        reply: `¡Excelente! No tienes cotizaciones atrasadas por atender (**ENVIADA ≥ 15 días** o **BORRADOR ≥ 30 días**) en **${cap.rankLabel}**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["¿Cómo van mis cotizaciones?", "Descargar Excel"],
      };
    }

    const totalSum = aged.reduce((a, x) => a + x.q.total, 0);
    const listIds = aged.slice(0, 25).map((x) => x.q.quoteNumber);
    return {
      handled: true,
      reply: [
        `**Cotizaciones por atender (${cap.rankLabel}): ${aged.length}** (${fmtMxn(totalSum)} con IVA)`,
        "*Regla: ENVIADA ≥ 15 días y BORRADOR ≥ 30 días, ordenadas de mayor a menor importe.*",
        "",
        ...aged.slice(0, 8).map(
          ({ q, days }) =>
            `• **${q.quoteNumber}** — ${q.clientName} (${q.status}, **${days}d**) · ${fmtMxn(q.total)}`
        ),
      ].join("\n"),
      actions: [
        { label: "Abrir Cotizaciones", href: "/admin/quotes", variant: "primary" },
        {
          label: "Descargar Excel (.xlsx)",
          actionType: "download_quotes_excel",
          variant: "secondary",
        },
      ],
      activeEntity: {
        type: "quote",
        id: aged[0].q.quoteNumber,
        label: `${aged[0].q.quoteNumber} · ${aged[0].q.clientName}`,
      },
      memory: makeMem(
        {
          type: "quote",
          id: aged[0].q.quoteNumber,
          label: `${aged[0].q.quoteNumber} · ${aged[0].q.clientName}`,
        },
        "quotes",
        listIds
      ),
      followUpPrompts: ["WhatsApp de seguimiento", "¿De esas cuáles son enviadas?", "¿Cuánto suman?"],
    };
  }

  // ── 11. Búsqueda de cotizaciones por nombre de cliente ─────────────────────
  const clientHits = findClientQuoteMatches(norm, data);
  if (
    clientHits.length > 0 &&
    !matchesAny(norm, ["redact", "borrador tecnico", "estructura", "plantilla"])
  ) {
    let filteredHits = clientHits;
    if (parsed.dateRange) {
      filteredHits = filteredHits.filter((q) => isInDateRange(q.date, parsed.dateRange!));
    }
    if (parsed.statusFilter) {
      filteredHits = filteredHits.filter((q) => q.status === parsed.statusFilter);
    }
    if (filteredHits.length > 0) {
      if (parsed.ranking === "top_desc") filteredHits.sort((a, b) => b.total - a.total);
      else if (parsed.ranking === "top_asc") filteredHits.sort((a, b) => a.total - b.total);
      else if (parsed.ranking === "oldest") filteredHits.sort((a, b) => -compareQuotesRecencyDesc(a, b));
      else filteredHits.sort(compareQuotesRecencyDesc);

      if (filteredHits.length === 1 || (parsed.ranking && parsed.topLimit === 1)) {
        const q = filteredHits[0];
        const nextEnt: MarianoActiveEntity = {
          type: "quote",
          id: q.quoteNumber,
          label: `${q.quoteNumber} · ${q.clientName}`,
        };
        return {
          handled: true,
          reply: formatQuoteSummaryCard(q, cap.rankLabel),
          actions: buildSingleQuoteActions(q, cap),
          activeEntity: nextEnt,
          memory: makeMem(nextEnt, "quotes", filteredHits.map((x) => x.quoteNumber)),
          followUpPrompts: ["Ver partidas", "WhatsApp de seguimiento", "¿Tiene OT?"],
        };
      }

      const totalSum = filteredHits.reduce((acc, q) => acc + q.total, 0);
      return {
        handled: true,
        reply: [
          `Encontré **${filteredHits.length} cotizaciones** relacionadas (${fmtMxn(totalSum)} total con IVA):`,
          "",
          ...filteredHits.slice(0, 8).map(
            (q) => `• **${q.quoteNumber}** — ${q.clientName} (${q.status}) · ${fmtMxn(q.total)}`
          ),
        ].join("\n"),
        actions: [{ label: "Ir a Cotizaciones", href: "/admin/quotes", variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity, "quotes", filteredHits.slice(0, 25).map((q) => q.quoteNumber)),
        followUpPrompts: ["¿Cuál es la más grande?", "¿De esas cuáles son enviadas?", "¿Cuánto suman?"],
      };
    }
  }

  // ── 12. Redacción técnica MAYÚSCULAS por especialidad ──────────────────────
  if (
    matchesAny(norm, ["redact", "estructura", "plantilla", "partida tecnica"]) &&
    !matchesAny(norm, ["whatsapp", "correo de seguimiento", "email"])
  ) {
    const spec = parsed.specialty || resolveSpecialtyFromUserDept(ctx.department);
    const tpl = SPECIALTY_TEMPLATES[spec];
    const code = cap.normalizedUserCode || "XX";
    return {
      handled: true,
      reply: [
        `Plantilla técnica **${tpl.title}** en protocolo **MAYÚSCULAS** (folio 2027 automático: **C${code}-DDMMAA-NNNN**):`,
        "",
        tpl.body,
      ].join("\n"),
      actions: [
        {
          label: "Copiar plantilla",
          actionType: "copy_text",
          variant: "primary",
          payload: { copyText: tpl.body.replace(/\*\*/g, "") },
        },
        ...(cap.quotesScope !== "none"
          ? [{ label: "Abrir Cotizaciones", href: "/admin/quotes", variant: "secondary" as const }]
          : []),
      ],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Plantilla Electricidad", "Plantilla Obra Civil", "Resumen de mi día"],
    };
  }

  // ── 13. Cobranza / CxC inteligente (respetando _own vs _all) ───────────────
  if (
    matchesAny(norm, ["cobranza", "cxc", "por cobrar", "saldos pendientes", "saldo pendiente", "me deben", "nos deben", "cobro"])
  ) {
    if (cap.cxcScope === "none") {
      return {
        handled: true,
        reply: `Por política de permisos (**${cap.rankLabel}**), tu cuenta no tiene acceso a **Cuentas por Cobrar / saldos**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
        securityBlocked: true,
      };
    }
    const qData = data.quotes;
    const pendingList = (qData?.recientes || [])
      .filter((q) => q.status === "Aceptada" && q.total - q.paidAmount > 0.01)
      .sort((a, b) => b.total - b.paidAmount - (a.total - a.paidAmount));
    return {
      handled: true,
      reply: qData
        ? [
            `**Resumen de Cobranza (${cap.rankLabel}):**`,
            `• **Aceptado + Pagado:** ${fmtMxn(qData.montoAceptadoPagado)}`,
            `• **Saldo pendiente por cobrar:** **${fmtMxn(qData.montoPorCobrar)}**`,
            `• **Aceptadas:** ${qData.aceptadas} · **Pagadas:** ${qData.pagadas}`,
            ...(pendingList.length > 0
              ? [
                  "",
                  "**Mayores saldos pendientes:**",
                  ...pendingList.slice(0, 5).map(
                    (q) =>
                      `• **${q.quoteNumber}** — ${q.clientName}: **${fmtMxn(q.total - q.paidAmount)}** pendiente`
                  ),
                ]
              : []),
          ].join("\n")
        : "No hay datos de cobranza cargados en tu sesión.",
      actions: [
        { label: "Abrir Cuentas por Cobrar", href: "/admin/cuentas-por-cobrar", variant: "primary" },
      ],
      activeEntity: pendingList[0]
        ? {
            type: "quote",
            id: pendingList[0].quoteNumber,
            label: `${pendingList[0].quoteNumber} · ${pendingList[0].clientName}`,
          }
        : activeEntity,
      memory: makeMem(
        pendingList[0]
          ? {
              type: "quote",
              id: pendingList[0].quoteNumber,
              label: `${pendingList[0].quoteNumber} · ${pendingList[0].clientName}`,
            }
          : activeEntity,
        "quotes",
        pendingList.slice(0, 25).map((q) => q.quoteNumber)
      ),
      followUpPrompts: pendingList.length > 0 ? ["WhatsApp de seguimiento", "Resumen de mi día"] : ["Resumen de mi día"],
    };
  }

  // ── 15. Compras / Solicitudes / Kanban / Vencidas / PRD / Carril Morado ────
  if (
    matchesAny(norm, [
      "compra",
      "solicitu",
      "soli ",
      "aprobar",
      "autoriz",
      "material listo",
      "kanban",
      "tablero",
      "estacion",
      "embudo",
      "vencid",
      "atrasad",
      "retrasad",
      "prd",
      "presupuesto",
      "carril morado",
      "en espera",
    ])
  ) {
    const s = data.solicitudes;
    const allSol = s?.recientes || [];
    const closedSet = new Set(["ENTREGADA", "CANCELADA", "RECHAZADA"]);
    const openSol = allSol.filter((r) => !closedSet.has(r.estatus));
    const todayIso = new Date().toISOString().slice(0, 10);
    const daysOverdue = (r: MarianoSolicitudRecord): number => {
      if (closedSet.has(r.estatus) || !r.fechaRequerida || !/^\d{4}-\d{2}-\d{2}$/.test(r.fechaRequerida)) return 0;
      if (r.fechaRequerida >= todayIso) return 0;
      const [ry, rm, rd] = r.fechaRequerida.split("-").map(Number);
      const [ty, tm, td] = todayIso.split("-").map(Number);
      return Math.max(1, Math.floor((Date.UTC(ty, tm - 1, td) - Date.UTC(ry, rm - 1, rd)) / 86_400_000));
    };

    const comprasUrl = cap.canApprovePurchases
      ? "/admin/solicitudes-compra?tab=todas"
      : "/admin/solicitudes-compra";

    // 15a. Solicitudes vencidas
    if (matchesAny(norm, ["vencid", "atrasad", "retrasad"])) {
      const overdue = openSol
        .map((r) => ({ r, dias: daysOverdue(r) }))
        .filter((x) => x.dias > 0)
        .sort((a, b) => b.dias - a.dias);
      return {
        handled: true,
        reply: overdue.length
          ? [
              `**Solicitudes vencidas (${cap.rankLabel}):** **${overdue.length}** abierta(s) con fecha requerida pasada:`,
              ...overdue.slice(0, 6).map(
                ({ r, dias }) =>
                  `• **${r.folioSistemaLocal || r.folioWeb}** — ${r.proyecto} (${r.estatus}) · **Vencida ${dias}d** (req. ${r.fechaRequerida})`
              ),
            ].join("\n")
          : `¡Al día! No tienes solicitudes vencidas en **${cap.rankLabel}**.`,
        actions: [{ label: "Abrir Kanban de Compras", href: comprasUrl, variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity, "solicitudes", overdue.slice(0, 25).map((x) => x.r.folioWeb)),
        followUpPrompts: ["Tablero Kanban de compras", "Solicitudes sin código PRD"],
      };
    }

    // 15b. Partidas sin código PRD
    if (matchesAny(norm, ["prd", "normaliz"])) {
      const sinPrd = openSol.filter((r) => (r.sinPrdCount ?? 0) > 0);
      return {
        handled: true,
        reply: sinPrd.length
          ? [
              `**Solicitudes con partidas sin código PRD (${cap.rankLabel}):** **${sinPrd.length}** abierta(s):`,
              ...sinPrd.slice(0, 6).map(
                (r) =>
                  `• **${r.folioSistemaLocal || r.folioWeb}** — ${r.proyecto} (${r.estatus}) · **${r.sinPrdCount} sin PRD**`
              ),
            ].join("\n")
          : `Todas las solicitudes abiertas tienen sus códigos **PRD** completos.`,
        actions: [{ label: "Abrir Kanban de Compras", href: comprasUrl, variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity, "solicitudes", sinPrd.slice(0, 25).map((r) => r.folioWeb)),
        followUpPrompts: ["Tablero Kanban de compras", "¿Qué solicitudes están vencidas?"],
      };
    }

    // 15c. Carril Morado / Solo Presupuesto
    if (matchesAny(norm, ["presupuesto", "carril morado", "en espera"])) {
      const espera = openSol.filter((r) => r.modalidad === "COTIZACION");
      return {
        handled: true,
        reply: espera.length
          ? [
              `**Carril Morado · Solo Presupuesto (${cap.rankLabel}):** **${espera.length}** solicitud(es) separadas del tablero operativo:`,
              ...espera.slice(0, 6).map(
                (r) => `• **${r.folioSistemaLocal || r.folioWeb}** — ${r.proyecto} (${r.estatus})`
              ),
            ].join("\n")
          : `No hay solicitudes de **Solo Presupuesto** en el Carril Morado ahora.`,
        actions: [{ label: "Abrir Kanban de Compras", href: comprasUrl, variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity, "solicitudes", espera.slice(0, 25).map((r) => r.folioWeb)),
        followUpPrompts: ["Tablero Kanban de compras", "¿Qué tengo por aprobar hoy?"],
      };
    }

    // 15d. Resumen del Tablero Kanban de 6 estaciones
    if (matchesAny(norm, ["kanban", "tablero", "estacion", "embudo"])) {
      const comprasActivas = openSol.filter((r) => r.modalidad !== "COTIZACION");
      const esperaCount = openSol.filter((r) => r.modalidad === "COTIZACION").length;
      const c1 = comprasActivas.filter((r) => r.estatus === "BORRADOR" || r.estatus === "ENVIADA").length;
      const c3 = comprasActivas.filter((r) => ["APROBADA", "EXPORTADA", "IMPORTADA", "EN_COMPARATIVA"].includes(r.estatus)).length;
      const c4 = comprasActivas.filter((r) => r.estatus === "EN_AUTORIZACION").length;
      const c5 = comprasActivas.filter((r) => ["AUTORIZADA", "OC_PARCIAL", "OC_GENERADA"].includes(r.estatus)).length;
      const c6 = comprasActivas.filter((r) => r.estatus === "LISTO_ALMACEN").length;
      const vencidasCount = openSol.filter((r) => daysOverdue(r) > 0).length;
      const sinPrdCount = openSol.filter((r) => (r.sinPrdCount ?? 0) > 0).length;
      return {
        handled: true,
        reply: [
          `**Tablero Kanban de Compras (${cap.rankLabel}):**`,
          `• **1. Solicitud (Borrador / Por aprobar):** ${c1}`,
          `• **2. Revisión Stock:** auto-salto activo en pantalla según inventario real`,
          `• **3. Cotizando (Aprobada / Exportada / Comparativa):** ${c3}`,
          `• **4. Por autorizar:** ${c4}`,
          `• **5. Pago / OC:** ${c5}`,
          `• **6. Recolección / Flete (Listo en Almacén):** ${c6}`,
          `• **Carril Morado (Solo Presupuesto):** ${esperaCount}`,
          "",
          `⚠️ **Alertas:** ${vencidasCount} vencida(s) · ${sinPrdCount} con partidas sin PRD`,
        ].join("\n"),
        actions: [{ label: "Abrir Kanban de Compras", href: comprasUrl, variant: "primary" }],
        activeEntity,
        memory: makeMem(activeEntity, "solicitudes", comprasActivas.slice(0, 25).map((r) => r.folioWeb)),
        followUpPrompts: ["¿Qué solicitudes están vencidas?", "Solicitudes sin código PRD", "¿Qué tengo por aprobar hoy?"],
      };
    }

    const asksApprove = matchesAny(norm, ["aprobar", "autoriz", "pendiente"]);
    const toShow =
      asksApprove && cap.canApprovePurchases && s
        ? s.recientes.filter((r) => canUserApproveSolicitud(cap, ctx.uid, r))
        : s?.recientes || [];

    const lines = [
      `**Solicitudes de Compra (${cap.rankLabel}):**`,
      `• **Mis solicitudes:** ${s?.mias ?? 0}`,
      `• **Listas en Almacén:** ${s?.listasAlmacen ?? 0}`,
    ];
    if (cap.canApprovePurchases) {
      lines.push(`• **Por aprobar / autorizar en tu nivel:** **${s?.porAprobar ?? 0}**`);
    }
    if (toShow.length > 0) {
      lines.push("", asksApprove && cap.canApprovePurchases ? "**Pendientes de tu decisión:**" : "**Recientes:**");
      toShow.slice(0, 5).forEach((r) => {
        lines.push(`• **${r.folioWeb}** — ${r.proyecto || "General"}${r.area ? ` [${r.area}]` : ""} (${r.estatus})`);
      });
    }
    return {
      handled: true,
      reply: lines.join("\n"),
      actions: [
        {
          label: cap.canApprovePurchases && asksApprove ? "Ir a Aprobaciones" : "Abrir Compras",
          href:
            cap.canApprovePurchases && asksApprove
              ? "/admin/solicitudes-compra?tab=aprobaciones"
              : "/admin/solicitudes-compra",
          variant: "primary",
        },
      ],
      activeEntity,
      memory: makeMem(activeEntity, "solicitudes", toShow.slice(0, 25).map((r) => r.folioWeb)),
      followUpPrompts: ["Tablero Kanban de compras", "¿Qué solicitudes están vencidas?"],
    };
  }

  // ── 16. Cotizaciones con Fechas Naturales, Estatus, Rankings y Respuestas Singulares ─
  if (
    parsed.dateRange ||
    parsed.statusFilter ||
    parsed.ranking ||
    parsed.singularQuery ||
    parsed.wantsFolio2027Info ||
    fuzzyTokenMatch(tokens, ["cotizacion", "cotizaciones", "cotzacion", "cotiacion", "cptiz", "vendido", "cotice"]) ||
    matchesAny(norm, ["2027", "folio"])
  ) {
    if (!data.quotes) {
      return {
        handled: true,
        reply: `Tu perfil (**${cap.rankLabel}**) no tiene permiso para consultar **Cotizaciones**.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }

    let list = [...data.quotes.recientes];
    if (parsed.dateRange) {
      list = list.filter((q) => isInDateRange(q.date, parsed.dateRange!));
    }
    if (parsed.statusFilter) {
      list = list.filter((q) => q.status === parsed.statusFilter);
    }

    if (parsed.ranking === "top_desc") list.sort((a, b) => b.total - a.total);
    else if (parsed.ranking === "top_asc") list.sort((a, b) => a.total - b.total);
    else if (parsed.ranking === "oldest") list.sort((a, b) => -compareQuotesRecencyDesc(a, b));
    else list.sort(compareQuotesRecencyDesc);

    // Respuesta directa y singular (ej. "caul fue la ultima cotzacion", "la más grande", etc.)
    if ((parsed.singularQuery || (parsed.ranking && parsed.topLimit === 1)) && list.length > 0 && !parsed.wantsFolio2027Info) {
      const q = list[0];
      const rankKey = parsed.ranking || "newest";
      const headline =
        rankKey === "oldest"
          ? `La cotización más antigua registrada es **${q.quoteNumber}** (${cap.rankLabel}):`
          : rankKey === "top_desc"
          ? `La cotización de mayor importe es **${q.quoteNumber}** (${cap.rankLabel}):`
          : rankKey === "top_asc"
          ? `La cotización de menor importe es **${q.quoteNumber}** (${cap.rankLabel}):`
          : `La última cotización registrada fue **${q.quoteNumber}** (${cap.rankLabel}):`;

      const nextActive: MarianoActiveEntity = {
        type: "quote",
        id: q.quoteNumber,
        label: `${q.quoteNumber} · ${q.clientName}`,
      };
      return {
        handled: true,
        reply: formatQuoteSummaryCard(q, cap.rankLabel, headline),
        actions: buildSingleQuoteActions(q, cap),
        activeEntity: nextActive,
        memory: makeMem(nextActive, "quotes", list.slice(0, 25).map((x) => x.quoteNumber), parsed.dateRange?.label),
        followUpPrompts: ["Ver partidas", "WhatsApp de seguimiento", "¿Tiene OT?"],
      };
    }

    const stats = recomputeQuoteTotals(list);
    const totalQuoted = list.reduce((a, q) => a + q.total, 0);
    const code = cap.normalizedUserCode || "XX";
    const filterTitle = [
      parsed.statusFilter ? `estatus ${parsed.statusFilter}` : null,
      parsed.dateRange ? parsed.dateRange.label : null,
    ]
      .filter(Boolean)
      .join(" · ");

    const nextActive =
      list.length > 0
        ? {
            type: "quote" as const,
            id: list[0].quoteNumber,
            label: `${list[0].quoteNumber} · ${list[0].clientName}`,
          }
        : activeEntity;

    return {
      handled: true,
      reply: [
        `**Cotizaciones (${cap.rankLabel})${filterTitle ? ` — ${filterTitle}` : ""}:**`,
        `• **Total:** ${stats.total} (${stats.borradores} borrador · ${stats.enviadas} enviadas · ${stats.aceptadas} aceptadas · ${stats.pagadas} pagadas · ${stats.rechazadas} rechazadas)`,
        `• **Monto cotizado (c/IVA):** ${fmtMxn(totalQuoted)}`,
        `• **Vendido (Aceptado + Pagado):** **${fmtMxn(stats.montoAceptadoPagado)}**`,
        parsed.wantsFolio2027Info
          ? `• **Folios 2027:** Desde 01/01/2027 pasan solos a **C${code}-DDMMAA-NNNN** (corrido).`
          : null,
        ...(list.length > 0
          ? [
              "",
              parsed.ranking === "top_desc" ? "**Mayores importes:**" : "**Registros:**",
              ...list.slice(0, Math.min(8, parsed.ranking ? parsed.topLimit : 5)).map(
                (r) => `• **${r.quoteNumber}** — ${r.clientName} (${r.status}) · ${fmtMxn(r.total)}`
              ),
            ]
          : ["", "No se encontraron cotizaciones con ese filtro."]),
      ]
        .filter((x) => x !== null)
        .join("\n"),
      actions: [
        { label: "Ir a Cotizaciones", href: "/admin/quotes", variant: "primary" },
        ...(cap.hasReports || cap.quotesScope !== "none"
          ? [
              {
                label: "Descargar Excel (.xlsx)",
                actionType: "download_quotes_excel" as const,
                variant: "secondary" as const,
                payload: {
                  fromIso: parsed.dateRange?.fromIso,
                  toIso: parsed.dateRange?.toIso,
                  statusFilter: parsed.statusFilter || "ALL",
                },
              },
            ]
          : []),
      ],
      activeEntity: nextActive,
      memory: makeMem(nextActive, "quotes", list.slice(0, 25).map((q) => q.quoteNumber), parsed.dateRange?.label),
      followUpPrompts:
        list.length > 1
          ? ["¿Cuál es la más grande?", "¿De esas cuáles son enviadas?", "Cotizaciones por atender"]
          : ["Cotizaciones por atender", "Resumen de mi día"],
    };
  }

  // ── 17. Reportes y Correos SMTP ────────────────────────────────────────────
  if (matchesAny(norm, ["reporte", "correo", "programar", "excel", "pdf"])) {
    if (!cap.hasReports) {
      return {
        handled: true,
        reply: `Tu perfil (**${cap.rankLabel}**) no tiene habilitado el módulo de **Reportes**. Solicítalo al Administrador.`,
        actions: [],
        activeEntity,
        memory: makeMem(activeEntity),
        followUpPrompts: ["Resumen de mi día"],
      };
    }
    return {
      handled: true,
      reply: [
        `**Reportes y Envíos por Correo (${cap.rankLabel}):**`,
        data.quotes ? `• Cotizaciones disponibles: **${data.quotes.total}**` : null,
        "• Entra a **Reportes**, elige tu pestaña y pulsa **Enviar ahora** o **Programar envío** (semanal, quincenal, mensual o trimestral).",
      ]
        .filter(Boolean)
        .join("\n"),
      actions: [
        { label: "Ir a Reportes y Correos", href: "/admin/reports", variant: "primary" },
        {
          label: "Descargar Excel (.xlsx)",
          actionType: "download_quotes_excel",
          variant: "secondary",
        },
      ],
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: ["Cotizaciones por atender", "Resumen de mi día"],
    };
  }

  // ── 18. Resumen operativo / Mi día / OTs / Agenda ──────────────────────────
  if (
    matchesAny(norm, [
      "resumen", "mi dia", "como voy", "pendiente", "hoy", /\bot\b/, /\bots\b/,
      "orden", "proyecto", "agenda", "calendario", "chamba",
    ])
  ) {
    const lines = [`**Tu resumen operativo, ${firstName} (${cap.rankLabel}):**`];
    if (data.quotes) {
      lines.push(
        `• **Cotizaciones:** ${data.quotes.total} (${data.quotes.enviadas} enviadas · ${data.quotes.borradores} en borrador).`
      );
    }
    if (data.workOrders) {
      lines.push(
        `• **Órdenes de trabajo:** ${data.workOrders.pendientes} pendientes · ${data.workOrders.enProceso} en proceso.`
      );
    }
    if (data.solicitudes) {
      lines.push(
        `• **Compras:** ${data.solicitudes.mias} tuyas · ${data.solicitudes.listasAlmacen} listas en almacén${
          data.solicitudes.porAprobar > 0 ? ` · **${data.solicitudes.porAprobar} por aprobar**` : ""
        }.`
      );
    }
    if (data.inventory) {
      lines.push(
        `• **Inventario:** ${data.inventory.bajoMinimo} bajo mínimo de ${data.inventory.total}.`
      );
    }
    if (data.calendar && data.calendar.proximos.length > 0) {
      lines.push("", "**Próximos en agenda:**");
      data.calendar.proximos.slice(0, 3).forEach((e) => {
        lines.push(`• ${e.date}${e.time ? ` ${e.time}` : ""} — ${e.title}`);
      });
    }

    const followUps: string[] = [];
    if (data.quotes) followUps.push("Cotizaciones por atender");
    if (cap.canApprovePurchases && (data.solicitudes?.porAprobar || 0) > 0) {
      followUps.push("¿Qué tengo por aprobar hoy?");
    } else if (data.solicitudes) {
      followUps.push("Material listo en almacén");
    }
    if (data.inventory && followUps.length < 3) followUps.push("Artículos con stock bajo");
    if (cap.isAdmin && followUps.length < 3) followUps.push("Ranking de departamentos");

    return {
      handled: true,
      reply: lines.join("\n"),
      actions: [
        ...(data.quotes
          ? [{ label: "Ir a Cotizaciones", href: "/admin/quotes", variant: "primary" as const }]
          : []),
        ...(cap.canApprovePurchases && (data.solicitudes?.porAprobar || 0) > 0
          ? [{ label: "Ir a Aprobaciones", href: "/admin/solicitudes-compra?tab=aprobaciones", variant: "primary" as const }]
          : []),
        ...(data.workOrders
          ? [{ label: "Ver OTs", href: "/admin/operaciones/ordenes-de-trabajo", variant: "secondary" as const }]
          : []),
      ].slice(0, 2),
      activeEntity,
      memory: makeMem(activeEntity),
      followUpPrompts: followUps.slice(0, 3),
    };
  }

  // No resuelto por Capa 0 → puede pasar a Capa 1 Gemini (si hay API key y cuota)
  return {
    handled: false,
    reply: "",
    actions: [],
    activeEntity,
    memory: makeMem(activeEntity),
    followUpPrompts: [],
  };
}

// ─── Control de Cuota Diaria LLM ─────────────────────────────────────────────

const dailyLlmUsage = new Map<string, number>();

export function checkAndConsumeLlmQuota(uid: string, role: "admin" | "employee"): boolean {
  const day = new Date().toISOString().split("T")[0];
  const key = `${uid}:${day}`;
  const limit = role === "admin" ? 120 : 40;
  const current = dailyLlmUsage.get(key) || 0;
  if (current >= limit) return false;
  dailyLlmUsage.set(key, current + 1);
  return true;
}

export function buildFallbackGuideReply(
  ctx: MarianoUserContext,
  data: MarianoDataSnapshot,
  activeEntity: MarianoActiveEntity | null
): string {
  const cap = resolveUserCapabilityProfile(ctx);
  const w = buildRoleWelcome((ctx.name || "Ingeniero").split(" ")[0], cap, data);
  if (activeEntity) {
    return `Tengo activo el contexto de **${activeEntity.label}** (${cap.rankLabel}). Pregúntame su *total*, *partidas*, *si tiene OT* o pídeme un *WhatsApp de seguimiento*.`;
  }
  return w.reply;
}
