/**
 * Módulo puro de Comprensión de Lenguaje Natural en Español (NLU) y resolución
 * estricta de Perfiles/Rangos/Sub-permisos granulares para Mariano IA v2.
 *
 * Cero dependencias de React o Firebase (ejecutable en Node, Browser y tests).
 */

export type QuotesScope = "none" | "own" | "admin";
export type CxcScope = "none" | "own" | "all";
export type WorkOrdersScope = "none" | "assigned" | "own" | "all";
export type PurchasesScope =
  | "own"
  | "jefe_area"
  | "encargado"
  | "director"
  | "direccion"
  | "admin";
export type InventoryScope = "none" | "viewer" | "coordinator" | "manager";

export type QuoteStatusLabel =
  | "Borrador"
  | "Enviada"
  | "Aceptada"
  | "Pagada"
  | "Rechazada";

export type MarianoSpecialty =
  | "hvac"
  | "electricidad"
  | "obra_civil"
  | "refrigeracion"
  | "ti_oe";

export interface UserCapabilityProfile {
  isAdmin: boolean;
  quotesScope: QuotesScope;
  cxcScope: CxcScope;
  workOrdersScope: WorkOrdersScope;
  purchasesScope: PurchasesScope;
  inventoryScope: InventoryScope;
  canSeeInventoryCosts: boolean;
  canApprovePurchases: boolean;
  hasProjects: boolean;
  hasCalendar: boolean;
  hasClients: boolean;
  hasSuppliers: boolean;
  hasReports: boolean;
  hasFlotilla: boolean;
  hasComprobantes: boolean;
  hasContratos: boolean;
  normalizedArea: string;
  normalizedUserCode: string;
  rankLabel: string;
}

export interface NaturalDateRange {
  fromIso: string; // YYYY-MM-DD
  toIso: string;   // YYYY-MM-DD
  label: string;
}

export type MarianoDataDomain =
  | "quotes"
  | "workOrders"
  | "solicitudes"
  | "inventory"
  | "projects"
  | "calendar"
  | "clients"
  | "suppliers"
  | "usersDirectory"
  | "flotilla"
  | "comprobantes"
  | "contratos";

export interface NaturalIntentParse {
  norm: string;
  tokens: string[];
  dateRange: NaturalDateRange | null;
  statusFilter: QuoteStatusLabel | null;
  ranking: "top_desc" | "top_asc" | "newest" | "oldest" | null;
  topLimit: number;
  singularQuery: boolean;
  anaphoricRef: boolean;
  mentionedDeptCodes: string[];
  wantsFollowUpMessage: "whatsapp" | "email" | null;
  wantsExcelDownload: boolean;
  downloadFormat: "pdf" | "excel" | "both" | null;
  downloadScope: "quote" | "quotes_report" | "sales_report" | null;
  wantsFolio2027Info: boolean;
  wantsPorAtender: boolean;
  wantsDeptBreakdown: boolean;
  wantsSumOnly: boolean;
  specialty: MarianoSpecialty | null;
}

// ─── Normalización y Similitud Fuzzy ─────────────────────────────────────────

export function normalizeSpanish(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUserCode(code?: string | null): string {
  return String(code || "")
    .toUpperCase()
    .replace(/^C/, "")
    .trim();
}

/** Distancia de Levenshtein acotada para tolerar errores de dedo y dictado por voz. */
export function boundedLevenshtein(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const prev = new Array<number>(lb + 1);
  const curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  return prev[lb];
}

export function fuzzyTokenMatch(
  tokens: string[],
  targets: string[],
  maxDist = 1
): boolean {
  for (const tok of tokens) {
    if (tok.length < 3) continue;
    for (const target of targets) {
      if (tok === target) return true;
      if (tok.length >= 5 && target.length >= 5 && boundedLevenshtein(tok, target, maxDist) <= maxDist) {
        return true;
      }
      if (target.length >= 5 && tok.startsWith(target)) return true;
    }
  }
  return false;
}

// ─── Resolución de Perfil, Rango y Sub-Permisos Granulares ───────────────────

export function resolveUserCapabilityProfile(ctx: {
  role: "admin" | "employee";
  permissions?: Record<string, boolean>;
  userCode?: string;
  department?: string;
  jobTitle?: string;
  name?: string;
}): UserCapabilityProfile {
  const isAdmin = ctx.role === "admin";
  const perms = ctx.permissions || {};
  const has = (k: string) => isAdmin || Boolean(perms[k]);

  const hasReports = has("reports");
  const quotesScope: QuotesScope = isAdmin
    ? "admin"
    : perms.quotes || perms.reports
    ? "own"
    : "none";

  // CxC: diferenciar estrictamente accounts_receivable_own vs accounts_receivable_all
  const hasAnyCxcFlag = Boolean(
    perms.accounts_receivable ||
      perms.accounts_receivable_all ||
      perms.accounts_receivable_own ||
      perms.cuentas_por_cobrar
  );
  const cxcScope: CxcScope = isAdmin
    ? "all"
    : perms.accounts_receivable_own
    ? "own"
    : perms.accounts_receivable_all || (hasAnyCxcFlag && !perms.accounts_receivable_own)
    ? "all"
    : "none";

  // Órdenes de Trabajo: diferenciar all vs own vs assigned
  const workOrdersScope: WorkOrdersScope = isAdmin || perms.work_orders_all
    ? "all"
    : perms.work_orders_own
    ? "own"
    : perms.work_orders_assigned
    ? "assigned"
    : perms.work_orders || perms.quotes
    ? "own"
    : "none";

  // Jerarquía de Compras / Solicitudes
  const purchasesScope: PurchasesScope = isAdmin
    ? "admin"
    : perms.purchase_requests_direccion
    ? "direccion"
    : perms.purchase_requests_director
    ? "director"
    : perms.purchase_requests_encargado || perms.purchase_requests_all
    ? "encargado"
    : perms.purchase_requests_jefe
    ? "jefe_area"
    : "own";

  const canApprovePurchases = purchasesScope !== "own";

  // Inventario / Almacén (3 niveles estrictos)
  const inventoryScope: InventoryScope = isAdmin || perms.spare_parts_manager
    ? "manager"
    : perms.spare_parts_coordinator
    ? "coordinator"
    : perms.spare_parts_viewer || perms.spare_parts
    ? "viewer"
    : "none";

  const canSeeInventoryCosts = isAdmin || inventoryScope === "manager";

  const normalizedArea = normalizeSpanish(ctx.department || "");
  const normalizedUserCode = normalizeUserCode(ctx.userCode);
  const deptPretty = (ctx.department || "").trim();
  const firstName = (ctx.name || "Usuario").trim().split(/\s+/)[0];

  let rankLabel: string;
  if (isAdmin) {
    rankLabel = "Global · Admin";
  } else if (purchasesScope === "direccion") {
    rankLabel = "Dirección General";
  } else if (purchasesScope === "director") {
    rankLabel = "Director Operativo";
  } else if (purchasesScope === "encargado") {
    rankLabel = "Encargado de Compras";
  } else if (purchasesScope === "jefe_area") {
    rankLabel = deptPretty ? `Jefe de Área · ${deptPretty}` : "Jefe de Área";
  } else if (cxcScope === "all") {
    rankLabel = "Cobranza";
  } else if (inventoryScope === "manager") {
    rankLabel = "Encargado de Almacén";
  } else if (inventoryScope === "coordinator") {
    rankLabel = "Coordinador de Almacén";
  } else if (cxcScope === "own" && quotesScope === "none") {
    rankLabel = "Cobranza · Propia";
  } else if (workOrdersScope === "assigned" && quotesScope === "none") {
    rankLabel = deptPretty ? `Técnico · ${deptPretty}` : "Técnico · Asignadas";
  } else if (inventoryScope === "viewer" && quotesScope === "none") {
    rankLabel = "Auxiliar de Almacén";
  } else if (normalizedUserCode) {
    rankLabel = `Ingeniero · C${normalizedUserCode}`;
  } else {
    rankLabel = `Aislado · ${firstName}`;
  }

  return {
    isAdmin,
    quotesScope,
    cxcScope,
    workOrdersScope,
    purchasesScope,
    inventoryScope,
    canSeeInventoryCosts,
    canApprovePurchases,
    hasProjects: has("projects"),
    hasCalendar: has("calendar"),
    hasClients: has("clients"),
    hasSuppliers: has("suppliers"),
    hasReports,
    hasFlotilla:
      isAdmin ||
      Boolean(
        perms.flotilla ||
          perms.purchase_requests_encargado ||
          perms.purchase_requests_all
      ),
    hasComprobantes:
      isAdmin ||
      Boolean(
        perms.comprobantes ||
          perms.purchase_requests_encargado ||
          perms.purchase_requests_all
      ),
    hasContratos:
      isAdmin ||
      purchasesScope === "encargado" ||
      purchasesScope === "director" ||
      purchasesScope === "direccion" ||
      Boolean(perms.contratos),
    normalizedArea,
    normalizedUserCode,
    rankLabel,
  };
}

// ─── Extractor de Fechas Naturales en Español ────────────────────────────────

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const MONTH_MAP: Record<string, { index: number; label: string }> = {
  enero: { index: 0, label: "Enero" },
  ene: { index: 0, label: "Enero" },
  febrero: { index: 1, label: "Febrero" },
  feb: { index: 1, label: "Febrero" },
  marzo: { index: 2, label: "Marzo" },
  mar: { index: 2, label: "Marzo" },
  abril: { index: 3, label: "Abril" },
  abr: { index: 3, label: "Abril" },
  mayo: { index: 4, label: "Mayo" },
  junio: { index: 5, label: "Junio" },
  jun: { index: 5, label: "Junio" },
  julio: { index: 6, label: "Julio" },
  jul: { index: 6, label: "Julio" },
  agosto: { index: 7, label: "Agosto" },
  ago: { index: 7, label: "Agosto" },
  septiembre: { index: 8, label: "Septiembre" },
  setiembre: { index: 8, label: "Septiembre" },
  sep: { index: 8, label: "Septiembre" },
  octubre: { index: 9, label: "Octubre" },
  oct: { index: 9, label: "Octubre" },
  noviembre: { index: 10, label: "Noviembre" },
  nov: { index: 10, label: "Noviembre" },
  diciembre: { index: 11, label: "Diciembre" },
  dic: { index: 11, label: "Diciembre" },
};

export function extractDateRangeFromSpanish(
  norm: string,
  nowInput?: Date
): NaturalDateRange | null {
  const ref = nowInput
    ? new Date(nowInput.getFullYear(), nowInput.getMonth(), nowInput.getDate())
    : (() => {
        const d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
      })();

  if (/\bhoy\b/.test(norm)) {
    const iso = toIsoDate(ref);
    return { fromIso: iso, toIso: iso, label: "hoy" };
  }

  if (/\bayer\b/.test(norm)) {
    const yest = new Date(ref);
    yest.setDate(yest.getDate() - 1);
    const iso = toIsoDate(yest);
    return { fromIso: iso, toIso: iso, label: "ayer" };
  }

  const lastDaysMatch = /\bultim[oa]s?\s+(\d{1,3})\s+dias?\b/.exec(norm);
  if (lastDaysMatch) {
    const n = Math.max(1, Math.min(365, Number(lastDaysMatch[1])));
    const from = new Date(ref);
    from.setDate(from.getDate() - (n - 1));
    return {
      fromIso: toIsoDate(from),
      toIso: toIsoDate(ref),
      label: `últimos ${n} días`,
    };
  }

  if (/\besta\s+semana\b/.test(norm)) {
    const day = ref.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(ref);
    mon.setDate(ref.getDate() + diffToMon);
    return { fromIso: toIsoDate(mon), toIso: toIsoDate(ref), label: "esta semana" };
  }

  if (/\bsemana\s+pasada\b/.test(norm)) {
    const day = ref.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const prevMon = new Date(ref);
    prevMon.setDate(ref.getDate() + diffToMon - 7);
    const prevSun = new Date(prevMon);
    prevSun.setDate(prevMon.getDate() + 6);
    return {
      fromIso: toIsoDate(prevMon),
      toIso: toIsoDate(prevSun),
      label: "la semana pasada",
    };
  }

  if (/\beste\s+mes\b|\bmes\s+actual\b/.test(norm)) {
    const from = new Date(ref.getFullYear(), ref.getMonth(), 1);
    const to = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    return { fromIso: toIsoDate(from), toIso: toIsoDate(to), label: "este mes" };
  }

  if (/\bmes\s+pasado\b|\bmes\s+anterior\b/.test(norm)) {
    const from = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
    const to = new Date(ref.getFullYear(), ref.getMonth(), 0);
    return { fromIso: toIsoDate(from), toIso: toIsoDate(to), label: "el mes pasado" };
  }

  if (/\beste\s+ano\b|\bano\s+actual\b/.test(norm)) {
    const from = new Date(ref.getFullYear(), 0, 1);
    const to = new Date(ref.getFullYear(), 11, 31);
    return { fromIso: toIsoDate(from), toIso: toIsoDate(to), label: `el año ${ref.getFullYear()}` };
  }

  if (/\bano\s+pasado\b|\bano\s+anterior\b/.test(norm)) {
    const y = ref.getFullYear() - 1;
    return { fromIso: `${y}-01-01`, toIso: `${y}-12-31`, label: `el año ${y}` };
  }

  // Nombre de mes específico (ej. "en noviembre", "de diciembre 2026", "enero 2027")
  const monthNamesRegex = new RegExp(
    `\\b(${Object.keys(MONTH_MAP).join("|")})(?:\\s+(20\\d{2}))?\\b`
  );
  const mMatch = monthNamesRegex.exec(norm);
  if (mMatch) {
    const mInfo = MONTH_MAP[mMatch[1]];
    const explicitYear = mMatch[2] ? Number(mMatch[2]) : null;
    // Evitar confundir la palabra "mar" con otros contextos cortos sin preposición
    if (mMatch[1].length <= 3 && !explicitYear && !/\b(en|de|del|mes)\s+$/.test(norm.slice(0, mMatch.index))) {
      return null;
    }
    let year = explicitYear ?? ref.getFullYear();
    if (!explicitYear && mInfo.index > ref.getMonth() + 1) {
      year = ref.getFullYear() - 1;
    }
    const from = new Date(year, mInfo.index, 1);
    const to = new Date(year, mInfo.index + 1, 0);
    return {
      fromIso: toIsoDate(from),
      toIso: toIsoDate(to),
      label: `${mInfo.label} ${year}`,
    };
  }

  return null;
}

// ─── Parser Principal de Intenciones en Lenguaje Natural ─────────────────────

export function detectSpecialty(norm: string): MarianoSpecialty | null {
  if (/\b(hvac|chiller|minisplit|mini split|clima|aire acondicionado|vrf|fan coil|uma|refrigerante)\b/.test(norm)) {
    return "hvac";
  }
  if (/\b(electric|subestacion|tablero|transformador|planta de emergencia|alumbrado|interruptor|cableado|voltaje)\b/.test(norm)) {
    return "electricidad";
  }
  if (/\b(obra civil|impermeabiliz|pintura|plafon|tablaroca|albaniler|piso|sellado|ventana|muro)\b/.test(norm)) {
    return "obra_civil";
  }
  if (/\b(refrigeracion|cuarto frio|camara fria|condensadora|evaporador industrial|compresor industrial)\b/.test(norm)) {
    return "refrigeracion";
  }
  if (/\b(ti\s*&?\s*oe|redes|cctv|camara|servidor|access point|cableado estructurado|fibra|site|sistemas)\b/.test(norm)) {
    return "ti_oe";
  }
  return null;
}

export function parseNaturalIntent(
  message: string,
  now?: Date
): NaturalIntentParse {
  const norm = normalizeSpanish(message);
  const tokens = norm.split(" ").filter(Boolean);
  const dateRange = extractDateRangeFromSpanish(norm, now);

  // Estatus de cotización
  let statusFilter: QuoteStatusLabel | null = null;
  if (fuzzyTokenMatch(tokens, ["borrador", "borradores", "borador"])) {
    statusFilter = "Borrador";
  } else if (fuzzyTokenMatch(tokens, ["enviada", "enviadas", "enbiada", "mandada", "mandadas"])) {
    statusFilter = "Enviada";
  } else if (fuzzyTokenMatch(tokens, ["aceptada", "aceptadas", "aprobada", "aprobadas", "ganada", "ganadas"])) {
    statusFilter = "Aceptada";
  } else if (fuzzyTokenMatch(tokens, ["pagada", "pagadas", "cobrada", "cobradas"])) {
    statusFilter = "Pagada";
  } else if (fuzzyTokenMatch(tokens, ["rechazada", "rechazadas", "perdida", "perdidas", "cancelada"])) {
    statusFilter = "Rechazada";
  }

  // Ranking / orden (con tolerancia a typos: ulima, ultmo, caul, cotzacion)
  let ranking: NaturalIntentParse["ranking"] = null;
  if (/\b(mas\s+grande|mas\s+cara|mas\s+alta|mayor|mayores|top\s*\d*|principales|mejores)\b/.test(norm)) {
    ranking = "top_desc";
  } else if (/\b(mas\s+chica|mas\s+pequena|mas\s+barata|menor|menores|mas\s+baja)\b/.test(norm)) {
    ranking = "top_asc";
  } else if (/\b(mas\s+vieja|mas\s+antigua|lleva\s+mas\s+tiempo|primera|primer\s+folio)\b/.test(norm)) {
    ranking = "oldest";
  } else if (/\b(mas\s+reciente|ultim[ao]s?|ulim[ao]|ultm[ao]|mas\s+nueva|mas\s+nuevas)\b/.test(norm)) {
    ranking = "newest";
  }

  // Pregunta singular exacta (ej. "caul fue la ultima cotzacion", "la mas grande", "el ultimo folio")
  const explicitPlural = /\b(ultim[ao]s\s+\d+|las\s+ultimas|los\s+ultimos|top\s*[2-9]|top\s*1\d|\b[2-9]\s+mas|todas|todos|lista\s+de|dame\s+las|dame\s+los)\b/.test(norm);
  const singularQuery =
    !explicitPlural &&
    (/\b(cual|caul|q)\s+(fue|es)\s+(la|el)\s+(ultim[ao]|ulim[ao]|ultm[ao]|primer[ao]|mas\s+(grande|cara|alta|chica|barata|baja|vieja|antigua|reciente|nueva))\b/.test(norm) ||
      /\b(la\s+(ultima|ulima|primera)|el\s+(ultimo|ultmo|primer))\s+(cotiz\w*|cotz\w*|coti\w*|folio|orden|ot|solicitud)\b/.test(norm) ||
      /\b(la\s+mas\s+(grande|cara|alta|chica|barata|baja|vieja|antigua|reciente|nueva))\b/.test(norm));

  const topNumMatch = /\btop\s*(\d{1,2})\b|\b(\d{1,2})\s+mas\s+(grandes?|caras?|altas?|recientes?|viejas?)\b|\bultim[ao]s?\s+(\d{1,2})\b/.exec(norm);
  const topLimit = singularQuery
    ? 1
    : topNumMatch
    ? Math.max(1, Math.min(20, Number(topNumMatch[1] || topNumMatch[2] || topNumMatch[4] || 5)))
    : /\b(cual\s+es\s+la|caul\s+es\s+la|la\s+mas|el\s+mas)\b/.test(norm)
    ? 1
    : 5;

  // Referencia anafórica a la lista/entidad anterior
  const anaphoricRef = /\b(de\s+esas?|de\s+est[ao]s?|de\s+ellas?|de\s+ahi|de\s+la\s+lista|esas?\s+mismas?|esta\s+misma|ese\s+folio|esa\s+coti|esta\s+coti|cuanto\s+suman|suma\s+de\s+esas?|cual\s+es\s+la\s+mas|cual\s+es\s+el\s+mas)\b/.test(
    norm
  );

  // Códigos de cartera mencionados (ej. C01, C04, C12) — evita confundir con folios completos en regex de guard
  const deptMatches = message.toUpperCase().match(/\bC\d{2}\b/g) || [];
  const mentionedDeptCodes = Array.from(new Set(deptMatches));

  // Mensaje de seguimiento (WhatsApp o correo)
  let wantsFollowUpMessage: "whatsapp" | "email" | null = null;
  if (/\b(whatsapp|whats|wapp|wa|mensaje\s+de\s+seguimiento|mensajito|recordatorio\s+al\s+cliente|dar\s+seguimiento|cobrarle|escribirle\s+al\s+cliente)\b/.test(norm)) {
    wantsFollowUpMessage = "whatsapp";
  } else if (/\b(redact\w*\s+(un\s+)?correo|correo\s+de\s+seguimiento|email\s+al\s+cliente|mail\s+de\s+seguimiento)\b/.test(norm)) {
    wantsFollowUpMessage = "email";
  }

  // Descargas directas de PDF / Excel (individual de cotización o reportes)
  const hasDownloadVerb = /\b(descarg\w*|bajame|bajar|baja|export\w*|genera\w*|dame|sacame|pasame)\b/.test(norm);
  const mentionsPdf = /\bpdf\b/.test(norm);
  const mentionsExcel = /\b(excel|exel|xlsx|sabana|hoja\s+de\s+calculo)\b/.test(norm);
  let downloadFormat: NaturalIntentParse["downloadFormat"] = null;
  let downloadScope: NaturalIntentParse["downloadScope"] = null;

  if (hasDownloadVerb && (mentionsPdf || mentionsExcel)) {
    downloadFormat =
      mentionsPdf && mentionsExcel ? "both" : mentionsPdf ? "pdf" : "excel";

    const hasExplicitQuoteFolio = /\bC\d{2}-(?:\d{6}-)?\d+\b/i.test(message);
    const refersSingleQuote = /\b(de\s+esta|de\s+esa|esta\s+cotiz\w*|esa\s+cotiz\w*|esta\s+coti|esa\s+coti|de\s+la\s+ultima|de\s+la\s+ulima|del\s+ultimo\s+folio|la\s+cotizacion|el\s+folio)\b/.test(
      norm
    );
    const isSalesReport = /\b(ventas?|ingresos?|cobrado)\b/.test(norm);

    if (isSalesReport) {
      downloadScope = "sales_report";
    } else if (hasExplicitQuoteFolio || (refersSingleQuote && !/\breporte\b/.test(norm))) {
      downloadScope = "quote";
    } else {
      downloadScope = "quotes_report";
    }
  }

  const wantsExcelDownload =
    downloadFormat === "excel" ||
    downloadFormat === "both" ||
    (hasDownloadVerb && /\b(mi\s+reporte|reporte\s+en\s+excel|archivo\s+excel)\b/.test(norm));

  const wantsFolio2027Info =
    /\b(2027|formato\s+de\s+folio|nuevo\s+folio|como\s+salen\s+los\s+folios|folios?\s+ddmmaa|cambio\s+de\s+folio)\b/.test(
      norm
    );

  // Cotizaciones Por Atender / Viejas / Atoradas
  const wantsPorAtender = /\b(por\s+atender|sin\s+respuesta|viejas?|atoradas?|estancadas?|vencidas?|pendientes?\s+de\s+respuesta|rezagadas?|seguimiento\s+de\s+cotiz)\b/.test(
    norm
  );

  // Desglose o ranking por departamento/clave
  const wantsDeptBreakdown =
    /\b(departamento|departamentos|area|areas|clave|claves|vendedor|vendedores|cartera|carteras|equipo)\b/.test(
      norm
    ) &&
    /\b(mas|mejor|ranking|compara|comparativo|como\s+va|cuanto|vendio|cotizo|resumen|desglose|lider)\b/.test(
      norm
    );

  // Solo suma
  const wantsSumOnly = /\b(cuanto\s+suman|suma\s+total|total\s+de\s+esas?|cuanto\s+es\s+en\s+total|en\s+total\s+cuanto)\b/.test(
    norm
  );

  return {
    norm,
    tokens,
    dateRange,
    statusFilter,
    ranking,
    topLimit,
    singularQuery,
    anaphoricRef,
    mentionedDeptCodes,
    wantsFollowUpMessage,
    wantsExcelDownload,
    downloadFormat,
    downloadScope,
    wantsFolio2027Info,
    wantsPorAtender,
    wantsDeptBreakdown,
    wantsSumOnly,
    specialty: detectSpecialty(norm),
  };
}

// ─── Enrutador de Dominios Perezosos (Ultra-Ahorro de Lecturas Firebase) ──────

export function getRequiredDomainsForMessage(
  message: string,
  activeEntityType?: string | null,
  isAdmin = false
): MarianoDataDomain[] {
  const parsed = parseNaturalIntent(message);
  const { norm, tokens } = parsed;

  // Saludos / ayuda pura -> 0 lecturas de Firestore
  if (
    /^(hola|buen[oa]s?\s+(dias|tardes|noches)|hey|que\s+tal|saludos|ayuda|que\s+puedes\s+hacer|como\s+me\s+ayudas|menu)\b/.test(
      norm
    ) &&
    tokens.length <= 6 &&
    !/\b(?:C|OT|OC)\d{2}-|\bWEB-\d{4}-|\bLEV-/i.test(message)
  ) {
    return [];
  }

  // Plantilla técnica pura -> 0 lecturas
  if (
    /\b(redact\w*|estructura|plantilla|partida\s+tecnica)\b/.test(norm) &&
    !parsed.wantsFollowUpMessage
  ) {
    return [];
  }

  const domains = new Set<MarianoDataDomain>();

  // Folios explícitos
  if (/\bC\d{2}-(?:\d{6}-)?\d+\b/i.test(message)) {
    domains.add("quotes");
    if (/\b(ot|ots|orden\s+de\s+trabajo)\b/.test(norm)) domains.add("workOrders");
    return Array.from(domains);
  }
  if (/\bOT\d{2}-(?:\d{6}-)?\d+\b/i.test(message)) {
    return ["workOrders"];
  }
  if (/\b(?:WEB|SOL)-\d{4}-\d+\b/i.test(message)) {
    return ["solicitudes"];
  }

  // Flotilla vehicular -> 1 lectura de doc (config/flotilla_vehiculos)
  if (
    /\b(flotilla|vehicul\w*|camioneta\w*|placas?|eco-\d+|veh-\d+|poliza\w*|seguro\s+vehicular|verificacion\w*|kilometraje|bitacora\s+vehicular|02\d{5})\b/.test(norm)
  ) {
    return ["flotilla"];
  }

  // Contratos corporativos (16 CTR) -> 1 lectura de doc (config/contratos_corporativos)
  if (
    /\b(contrato\w*|ctr-(?:lbf|clf)-|ctr-\d+|convenio\w*|arrendamiento\w*|vigencia\s+de\s+contrato\w*|16\d{5})\b/.test(norm)
  ) {
    return ["contratos"];
  }

  // Comprobantes XML / CFDI -> 1 lectura de doc (config/comprobantes_xml)
  if (
    /\b(comprobante\w*|bandeja\s+xml|cfdi|facturas?\s+xml|facturas?\s+de\s+proveedores?|contra\s*-?\s*recibo|ppd|doc-(?:lbf|clf)-|12\d{5})\b/.test(norm)
  ) {
    return ["comprobantes"];
  }

  // Resumen general / mi día -> requiere vista multi-dominio
  if (/\b(resumen|mi\s+dia|como\s+voy|pendientes?\s+de\s+hoy|que\s+tengo\s+hoy|todo\s+lo\s+mio)\b/.test(norm)) {
    return [
      "quotes",
      "workOrders",
      "solicitudes",
      "inventory",
      "projects",
      "calendar",
    ];
  }

  // Preguntas de almacén / inventario / refacciones
  if (
    fuzzyTokenMatch(tokens, ["stock", "inventario", "almacen", "almasen", "refaccion", "refaxion", "bodega", "existencia"]) ||
    /\b(hay\s+\w+|tenemos\s+\w+|quedan?\s+\w+|donde\s+esta)\b/.test(norm)
  ) {
    domains.add("inventory");
    return Array.from(domains);
  }

  // Estándar corporativo de codificación v0.1 -> 0 lecturas de Firestore
  if (/\b(estandar|codificacion|code\s*128|16\s+familias|clave\s+numerica|nomenclatura)\b/.test(norm)) {
    return [];
  }

  // Proveedores
  if (/\b(proveedor|proveedores)\b/.test(norm)) {
    return ["suppliers"];
  }

  // Datos de contacto de clientes (RFC, teléfono, correo)
  if (/\b(telefono|rfc|contacto\s+de|datos\s+de|correo\s+de|email\s+de)\b/.test(norm)) {
    return ["clients", "quotes"];
  }

  // Compras / solicitudes / Kanban / vencidas / PRD / carril morado
  if (/\b(compra|compras|solicitu\w*|soli|aprobar|autoriz\w*|material\s+listo|kanban|tablero|estacion\w*|embudo|vencid\w*|atrasad\w*|retrasad\w*|prd|presupuesto|carril\s+morado|en\s+espera)\b/.test(norm)) {
    return ["solicitudes"];
  }

  // Órdenes de trabajo solas
  if (/\b(ot|ots|orden\s+de\s+trabajo|ordenes\s+de\s+trabajo)\b/.test(norm) && activeEntityType !== "quote") {
    return ["workOrders"];
  }

  // Calendario / agenda
  if (/\b(agenda|calendario|citas?|reunion)\b/.test(norm)) {
    return ["calendar"];
  }

  // Proyectos
  if (/\b(proyecto|proyectos)\b/.test(norm)) {
    return ["projects"];
  }

  // Cotizaciones, cobranza, ventas, descargas PDF/Excel, seguimiento, por atender
  if (
    parsed.downloadFormat ||
    parsed.wantsPorAtender ||
    parsed.wantsDeptBreakdown ||
    parsed.wantsFollowUpMessage ||
    parsed.dateRange ||
    parsed.statusFilter ||
    parsed.ranking ||
    parsed.wantsSumOnly ||
    parsed.wantsFolio2027Info ||
    parsed.mentionedDeptCodes.length > 0 ||
    fuzzyTokenMatch(tokens, ["cotizacion", "cotizaciones", "cotzacion", "cotiacion", "coti", "vendido", "cotice", "cobranza", "partida", "partidas", "subtotal", "total", "importe"]) ||
    /\b(cxc|por\s+cobrar|saldos?|reporte|ventas?|iva|folio)\b/.test(norm)
  ) {
    domains.add("quotes");
    if (/\b(ot|ots|orden\s+de\s+trabajo)\b/.test(norm)) {
      domains.add("workOrders");
    }
    if (
      isAdmin &&
      (parsed.wantsDeptBreakdown ||
        parsed.mentionedDeptCodes.length > 0 ||
        parsed.downloadScope === "quotes_report")
    ) {
      domains.add("usersDirectory");
    }
    return Array.from(domains);
  }

  // Si hay entidad activa en memoria (ej. seguimientos cortos)
  if (activeEntityType === "quote") return ["quotes"];
  if (activeEntityType === "ot") return ["workOrders"];
  if (activeEntityType === "solicitud") return ["solicitudes"];

  return ["quotes", "workOrders", "solicitudes"];
}
