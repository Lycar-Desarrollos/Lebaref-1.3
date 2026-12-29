import * as XLSX from "xlsx";
import { strToU8, zipSync } from "fflate";
import { format, subDays } from "date-fns";
import type { Quote, QuoteItem } from "@/components/admin/quote-manager";
import { computeItemsSubtotal } from "@/lib/quote-excel";
import { compareLebarefFolios, parseLebarefFolio } from "@/lib/folio-utils";

export type QuotesReportRange = { from?: Date; to?: Date };

export type ReportUserDirectoryEntry = {
  uid: string;
  userCode?: string;
  displayName?: string;
  name?: string;
  department?: string;
  role?: "admin" | "employee";
};

export type QuoteSnapshotItem = {
  id: string;
  quoteNumber: string;
  prefix: string;
  department: string;
  responsable: string;
  clientName: string;
  status: string;
  subtotal: number;
  total: number;
  itemsHash: string;
};

export type QuotesReportSnapshot = {
  dateIso: string; // YYYY-MM-DD
  savedAt: number;
  quotes: QuoteSnapshotItem[];
};

export type QuotesReportOptions = {
  isAdmin: boolean;
  range?: QuotesReportRange;
  selectedClient?: string | null;
  statusFilter?: string | null;
  currentUserUid?: string;
  currentUserProfile?: ReportUserDirectoryEntry | null;
  usersDirectory?: ReportUserDirectoryEntry[];
  previousSnapshot?: QuotesReportSnapshot | null;
  asOfDate?: Date;
  prevCutoffDays?: number;
};

const EXCEL_CELL_MAX_SAFE = 32000;
const EXCEL_TRUNCATE_SUFFIX = "… (TEXTO RECORTADO POR LÍMITE DE EXCEL; VER CRM)";
const POR_ATENDER_SUMMARY_LIMIT = 96;
const MAX_MISSING_FOLIOS_LIST = 25;
const MAX_FOLIO_SPAN_FOR_GAPS = 5000;

const money = (n: number) => Math.round(((Number.isFinite(n) ? n : 0) + Number.EPSILON) * 100) / 100;

// ─── Fechas y Parsing ─────────────────────────────────────────────────────────

export function parseQuoteDate(d?: string): Date | null {
  if (!d) return null;
  const clean = d.trim();
  if (!clean) return null;
  const parsed = clean.includes("T") ? new Date(clean) : new Date(clean.replace(/-/g, "/"));
  return isNaN(parsed.getTime()) ? null : parsed;
}

/** Cotizaciones cuya fecha cae dentro del rango (inclusive). Sin rango => todas. */
export function filterQuotesByRange(quotes: Quote[], range?: QuotesReportRange): Quote[] {
  if (!range?.from) return quotes;
  const from = new Date(range.from);
  from.setHours(0, 0, 0, 0);
  const to = new Date(range.to ?? range.from);
  to.setHours(23, 59, 59, 999);
  return quotes.filter((q) => {
    const d = parseQuoteDate(q.date);
    return d !== null && d >= from && d <= to;
  });
}

function toMidnight(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatDateDMY(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateISO(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

function formatQuoteDateYMD(dateStr?: string): string {
  const parsed = parseQuoteDate(dateStr);
  return parsed ? formatDateISO(parsed) : "";
}

function formatDMYFromISO(iso?: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) {
    const p = parseQuoteDate(iso);
    return p ? formatDateDMY(p) : iso;
  }
  return `${m[3]}/${m[2]}/${m[1]}`;
}

// ─── Sanitización XML y Texto ─────────────────────────────────────────────────

function stripInvalidXmlChars(input: string): string {
  return String(input ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, "");
}

function escXml(input: string): string {
  return stripInvalidXmlChars(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  let clean = stripInvalidXmlChars(raw)
    .replace(/[:\\/?*\[\]']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) clean = "HOJA";
  if (clean.length > 31) clean = clean.slice(0, 31).trim();
  let candidate = clean;
  let counter = 2;
  while (usedNames.has(candidate.toUpperCase())) {
    const suffix = ` ${counter}`;
    candidate = `${clean.slice(0, 31 - suffix.length).trim()}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toUpperCase());
  return candidate;
}

function quoteSheetRef(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function colLetter(colIndex0: number): string {
  let n = colIndex0 + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function cellRef(colIndex0: number, row1: number): string {
  return `${colLetter(colIndex0)}${row1}`;
}

function cleanInlineText(text?: string | null): string {
  if (!text) return "";
  return stripInvalidXmlChars(String(text))
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ─── Reglas de Negocio y Formateo de Cotizaciones ─────────────────────────────

type UpperStatus = "BORRADOR" | "ENVIADA" | "ACEPTADA" | "PAGADA" | "RECHAZADA";

function normalizeStatusUpper(status?: string | null): UpperStatus {
  const s = String(status || "")
    .trim()
    .toUpperCase();
  if (s.startsWith("ACEPTAD")) return "ACEPTADA";
  if (s.startsWith("PAGAD")) return "PAGADA";
  if (s.startsWith("ENVIAD")) return "ENVIADA";
  if (s.startsWith("RECHAZAD")) return "RECHAZADA";
  return "BORRADOR";
}

function isSoldStatus(status: UpperStatus): boolean {
  return status === "ACEPTADA" || status === "PAGADA";
}

function normalizeUserCodePrefix(userCode?: string | null): string {
  const raw = String(userCode || "")
    .trim()
    .toUpperCase();
  if (!raw) return "";
  if (/^C\d+/.test(raw)) return raw;
  if (/^\d+$/.test(raw)) return `C${raw.padStart(2, "0")}`;
  return raw;
}

function resolveQuotePrefix(
  quoteNumber?: string | null,
  ownerUserCode?: string | null
): string {
  const parsed = parseLebarefFolio(quoteNumber);
  if (parsed.matched && parsed.prefix) {
    return parsed.prefix.toUpperCase();
  }
  const fromCode = normalizeUserCodePrefix(ownerUserCode);
  if (fromCode) return fromCode;
  return "OTRAS";
}

function countSubItems(items: QuoteItem[]): number {
  let count = 0;
  for (const item of items) {
    if (Array.isArray(item.subItems)) count += item.subItems.length;
  }
  return count;
}

function formatPartidasCount(items: QuoteItem[]): string {
  const mainCount = items.length;
  const subCount = countSubItems(items);
  return subCount > 0 ? `${mainCount} (${subCount} sub)` : `${mainCount}`;
}

function formatPartidasDescription(
  items: QuoteItem[],
  shortDescription?: string | null
): string {
  const parts: string[] = [];
  items.forEach((item, idx) => {
    const num = idx + 1;
    const desc = cleanInlineText(item.description);
    const subs = Array.isArray(item.subItems) ? item.subItems : [];
    if (subs.length > 0) {
      const subText = subs
        .map((sub, j) => `${num}.${j + 1} ${cleanInlineText(sub.description)}`)
        .join("; ");
      parts.push(`[${num}] ${desc}: ${subText}`);
    } else {
      parts.push(`[${num}] ${desc}`);
    }
  });

  const joined = parts.join(" | ");
  const shortClean = cleanInlineText(shortDescription);
  const full = shortClean ? (joined ? `${shortClean} — ${joined}` : shortClean) : joined;

  if (full.length > EXCEL_CELL_MAX_SAFE) {
    return full.slice(0, EXCEL_CELL_MAX_SAFE) + EXCEL_TRUNCATE_SUFFIX;
  }
  return full;
}

function formatPorAtenderSummary(
  items: QuoteItem[],
  shortDescription?: string | null
): string {
  const full = formatPartidasDescription(items, shortDescription);
  if (full.length > POR_ATENDER_SUMMARY_LIMIT) {
    return full.slice(0, POR_ATENDER_SUMMARY_LIMIT).trimEnd() + "…";
  }
  return full;
}

function computeQuoteAmounts(q: {
  subtotal?: number;
  total?: number;
  iva?: number;
  items?: QuoteItem[];
}): { subtotal: number; total: number } {
  const items = Array.isArray(q.items) ? q.items : [];
  const rawSub = Number.isFinite(q.subtotal) ? Number(q.subtotal) : computeItemsSubtotal(items);
  const ivaPct = Number.isFinite(q.iva) ? Number(q.iva) : 16;
  const rawTot = Number.isFinite(q.total) ? Number(q.total) : rawSub * (1 + ivaPct / 100);
  return {
    subtotal: money(rawSub),
    total: money(rawTot),
  };
}

/** Hash ligero y determinista para detectar cambios en partidas/sub-partidas sin almacenar todo el texto. */
function hashItemsFingerprint(items: QuoteItem[], shortDescription?: string | null): string {
  const payload = JSON.stringify({
    s: cleanInlineText(shortDescription),
    i: (items || []).map((it) => ({
      d: cleanInlineText(it.description),
      q: Number(it.quantity) || 0,
      p: money(Number(it.price) || 0),
      u: cleanInlineText(it.unidad),
      sub: (it.subItems || []).map((sb) => ({
        d: cleanInlineText(sb.description),
        q: Number(sb.quantity) || 0,
        p: money(Number(sb.price) || 0),
        u: cleanInlineText(sb.unidad),
      })),
    })),
  });

  // FNV-1a 32-bit x 2 (compacto y 100% síncrono en browser + Node)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}_${payload.length}`;
}

function detectMissingFoliosNote(prefix: string, sortedQuotes: Quote[]): string {
  const seqSet = new Set<number>();
  let minSeq = Infinity;
  let maxSeq = -Infinity;
  let padLen = 4;

  for (const q of sortedQuotes) {
    const parsed = parseLebarefFolio(q.quoteNumber);
    if (!parsed.matched || parsed.prefix.toUpperCase() !== prefix.toUpperCase()) continue;
    if (parsed.sequence <= 0) continue;
    seqSet.add(parsed.sequence);
    if (parsed.sequence < minSeq) minSeq = parsed.sequence;
    if (parsed.sequence > maxSeq) maxSeq = parsed.sequence;
    const parts = String(q.quoteNumber || "").split("-");
    const lastPart = parts[parts.length - 1];
    if (/^\d+$/.test(lastPart) && lastPart.length > padLen) {
      padLen = lastPart.length;
    }
  }

  if (!Number.isFinite(minSeq) || !Number.isFinite(maxSeq) || minSeq >= maxSeq) return "";
  if (maxSeq - minSeq > MAX_FOLIO_SPAN_FOR_GAPS) return "";

  const missing: string[] = [];
  for (let n = minSeq; n <= maxSeq; n++) {
    if (!seqSet.has(n)) {
      missing.push(`${prefix}-${String(n).padStart(padLen, "0")}`);
    }
  }
  if (missing.length === 0) return "";
  const shown = missing.slice(0, MAX_MISSING_FOLIOS_LIST).join(", ");
  const extra =
    missing.length > MAX_MISSING_FOLIOS_LIST
      ? ` … y ${missing.length - MAX_MISSING_FOLIOS_LIST} más`
      : "";
  const noun = missing.length === 1 ? "folio no existe" : "folios no existen";
  return ` (${missing.length} ${noun} en el CRM: ${shown}${extra})`;
}

// ─── Tipos Internos de Agregación ─────────────────────────────────────────────

type StatusCounts = {
  BORRADOR: number;
  ENVIADA: number;
  ACEPTADA: number;
  PAGADA: number;
  RECHAZADA: number;
};

type GroupMetrics = {
  count: number;
  byStatus: StatusCounts;
  subtotal: number;
  total: number;
  soldTotal: number;
};

type PreparedGroup = {
  prefix: string;
  sheetName: string;
  department: string;
  responsable: string;
  quotes: Quote[];
  current: GroupMetrics;
  previous: GroupMetrics;
  acumuladoRowA: number;
};

type ChangeRow = {
  quoteNumber: string;
  department: string;
  clientName: string;
  changeLabel: string;
  prevStatus: string;
  currStatus: string;
  prevTotal: number | null;
  currTotal: number | null;
  diff: number;
};

type PorAtenderRow = {
  quoteNumber: string;
  department: string;
  responsable: string;
  clientName: string;
  status: UpperStatus;
  dateYMD: string;
  days: number;
  total: number;
  summary: string;
};

function emptyStatusCounts(): StatusCounts {
  return { BORRADOR: 0, ENVIADA: 0, ACEPTADA: 0, PAGADA: 0, RECHAZADA: 0 };
}

function emptyGroupMetrics(): GroupMetrics {
  return {
    count: 0,
    byStatus: emptyStatusCounts(),
    subtotal: 0,
    total: 0,
    soldTotal: 0,
  };
}

function addToMetrics(m: GroupMetrics, status: UpperStatus, subtotal: number, total: number) {
  m.count += 1;
  m.byStatus[status] += 1;
  m.subtotal = money(m.subtotal + subtotal);
  m.total = money(m.total + total);
  if (isSoldStatus(status)) {
    m.soldTotal = money(m.soldTotal + total);
  }
}

function mostFrequentNonEmpty(values: (string | undefined | null)[]): string {
  const counts = new Map<string, number>();
  for (const v of values) {
    const clean = cleanInlineText(v).toUpperCase();
    if (!clean) continue;
    counts.set(clean, (counts.get(clean) || 0) + 1);
  }
  let best = "";
  let bestCount = 0;
  counts.forEach((c, k) => {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  });
  return best;
}

function buildChangeLabel(
  statusChanged: boolean,
  amountChanged: boolean,
  itemsChanged: boolean
): string {
  const tags: string[] = [];
  if (statusChanged) tags.push("ESTATUS");
  if (amountChanged) tags.push("IMPORTE");
  if (itemsChanged) tags.push("PARTIDAS");
  return tags.join(" + ");
}

// ─── Primitivas XML de Celdas OOXML ──────────────────────────────────────────

function cellStr(ref: string, style: number, value: string): string {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t>${escXml(value)}</t></is></c>`;
}

function cellNum(ref: string, style: number, value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `<c r="${ref}" s="${style}" t="n"><v>${safe}</v></c>`;
}

function cellEmptyNum(ref: string, style: number): string {
  return `<c r="${ref}" s="${style}" t="n"></c>`;
}

function cellFormula(ref: string, style: number, formula: string, cachedValue: number): string {
  const safe = Number.isFinite(cachedValue) ? cachedValue : 0;
  return `<c r="${ref}" s="${style}"><f>${escXml(formula)}</f><v>${safe}</v></c>`;
}

function buildColsXml(widths: number[]): string {
  const items = widths.map(
    (w, idx) => `<col width="${w}" customWidth="1" min="${idx + 1}" max="${idx + 1}"/>`
  );
  return `<cols>${items.join("")}</cols>`;
}

function buildMergesXml(ranges: string[]): string {
  if (ranges.length === 0) return "";
  return `<mergeCells count="${ranges.length}">${ranges
    .map((r) => `<mergeCell ref="${r}"/>`)
    .join("")}</mergeCells>`;
}

function buildWorksheetXml(params: {
  tabColorRgb: string;
  dimensionRef: string;
  colsWidths: number[];
  rowsXml: string[];
  merges: string[];
  autoFilterRef?: string;
  drawingRelId?: string;
  freezeRow?: number;
}): string {
  const freeze = params.freezeRow ?? 5;
  const autoFilter = params.autoFilterRef
    ? `<autoFilter ref="${params.autoFilterRef}"/>`
    : "";
  const drawing = params.drawingRelId
    ? `<drawing xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${params.drawingRelId}"/>`
    : "";

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetPr><tabColor rgb="${params.tabColorRgb}"/><outlinePr summaryBelow="1" summaryRight="1"/><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<dimension ref="${params.dimensionRef}"/>` +
    `<sheetViews><sheetView workbookViewId="0">` +
    `<pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/>` +
    `<selection pane="bottomLeft" activeCell="A1" sqref="A1"/>` +
    `</sheetView></sheetViews>` +
    `<sheetFormatPr baseColWidth="8" defaultRowHeight="15"/>` +
    buildColsXml(params.colsWidths) +
    `<sheetData>${params.rowsXml.join("")}</sheetData>` +
    autoFilter +
    buildMergesXml(params.merges) +
    `<pageMargins left="0.75" right="0.75" top="1" bottom="1" header="0.5" footer="0.5"/>` +
    `<pageSetup orientation="landscape" fitToHeight="0"/>` +
    drawing +
    `</worksheet>`
  );
}

// ─── Recursos Estáticos OOXML (Estilos y Tema Corporativo LEBAREF) ────────────

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="3">` +
  `<numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/>` +
  `<numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00;[Red]-&quot;$&quot;#,##0.00"/>` +
  `<numFmt numFmtId="166" formatCode="+0;[Red]-0;0"/>` +
  `</numFmts>` +
  `<fonts count="11">` +
  `<font><name val="Calibri"/><family val="2"/><color theme="1"/><sz val="11"/><scheme val="minor"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="001E3E62"/><sz val="15"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="0024292F"/><sz val="11"/></font>` +
  `<font><name val="Calibri"/><i val="1"/><color rgb="0057606A"/><sz val="9.5"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="00FFFFFF"/><sz val="10"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="001E3E62"/><sz val="9.5"/></font>` +
  `<font><name val="Calibri"/><color rgb="0024292F"/><sz val="9.5"/></font>` +
  `<font><name val="Calibri"/><color rgb="0057606A"/><sz val="9.5"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="001E3E62"/><sz val="10.5"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="000969DA"/><sz val="10.5"/></font>` +
  `<font><name val="Calibri"/><b val="1"/><color rgb="001E3E62"/><sz val="11"/></font>` +
  `</fonts>` +
  `<fills count="5">` +
  `<fill><patternFill/></fill>` +
  `<fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="001E3E62"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="00F4F7FB"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="00EAEEF2"/></patternFill></fill>` +
  `</fills>` +
  `<borders count="7">` +
  `<border><left/><right/><top/><bottom/><diagonal/></border>` +
  `<border><left style="thin"><color rgb="00D0D7DE"/></left><right style="thin"><color rgb="00D0D7DE"/></right><top style="thin"><color rgb="00D0D7DE"/></top><bottom style="thin"><color rgb="00D0D7DE"/></bottom></border>` +
  `<border><left style="thin"><color rgb="00D0D7DE"/></left><right style="thin"><color rgb="00D0D7DE"/></right><top style="thin"><color rgb="00D0D7DE"/></top><bottom style="double"><color rgb="001E3E62"/></bottom></border>` +
  `<border><left/><right/><top style="thin"><color rgb="00D0D7DE"/></top><bottom/><diagonal/></border>` +
  `<border><left/><right style="thin"><color rgb="00D0D7DE"/></right><top style="thin"><color rgb="00D0D7DE"/></top><bottom/><diagonal/></border>` +
  `<border><left/><right/><top style="thin"><color rgb="00D0D7DE"/></top><bottom style="double"><color rgb="001E3E62"/></bottom><diagonal/></border>` +
  `<border><left/><right style="thin"><color rgb="00D0D7DE"/></right><top style="thin"><color rgb="00D0D7DE"/></top><bottom style="double"><color rgb="001E3E62"/></bottom><diagonal/></border>` +
  `</borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="28">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" pivotButton="0" quotePrefix="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="4" fillId="2" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` +
  `<xf numFmtId="0" fontId="5" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="6" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="6" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="7" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="164" fontId="6" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="5" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="6" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="6" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="7" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="164" fontId="6" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="8" fillId="4" borderId="2" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="5" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="6" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"/>` +
  `<xf numFmtId="164" fontId="9" fillId="4" borderId="2" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="165" fontId="6" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="165" fontId="6" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="8" fillId="4" borderId="2" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="165" fontId="9" fillId="4" borderId="2" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="10" fillId="0" borderId="0" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="166" fontId="6" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="166" fontId="6" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="center" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="5" fillId="0" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="5" fillId="3" borderId="1" applyAlignment="1" pivotButton="0" quotePrefix="0" xfId="0"><alignment horizontal="left" vertical="center"/></xf>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0" hidden="0"/></cellStyles>` +
  `<tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleLight16"/>` +
  `</styleSheet>`;

const THEME_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme">` +
  `<a:themeElements>` +
  `<a:clrScheme name="Office">` +
  `<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>` +
  `<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>` +
  `<a:dk2><a:srgbClr val="1E3E62"/></a:dk2>` +
  `<a:lt2><a:srgbClr val="F4F7FB"/></a:lt2>` +
  `<a:accent1><a:srgbClr val="1E3E62"/></a:accent1>` +
  `<a:accent2><a:srgbClr val="0969DA"/></a:accent2>` +
  `<a:accent3><a:srgbClr val="2DA44E"/></a:accent3>` +
  `<a:accent4><a:srgbClr val="BF8700"/></a:accent4>` +
  `<a:accent5><a:srgbClr val="CF222E"/></a:accent5>` +
  `<a:accent6><a:srgbClr val="57606A"/></a:accent6>` +
  `<a:hlink><a:srgbClr val="0969DA"/></a:hlink>` +
  `<a:folHlink><a:srgbClr val="8250DF"/></a:folHlink>` +
  `</a:clrScheme>` +
  `<a:fontScheme name="Office">` +
  `<a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
  `<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>` +
  `</a:fontScheme>` +
  `<a:fmtScheme name="Office">` +
  `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
  `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
  `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
  `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
  `</a:fmtScheme>` +
  `</a:themeElements>` +
  `</a:theme>`;

// ─── Constructor de Gráficas Nativas OOXML ────────────────────────────────────

function getChartScale(values: number[]): { unitLabel: string; numFmt: string; axisMax: number } {
  const maxVal = values.reduce((acc, v) => (Number.isFinite(v) && v > acc ? v : acc), 0);
  if (maxVal >= 1_000_000) {
    return {
      unitLabel: "millones",
      numFmt: `"$"#,##0.0,,"M"`,
      axisMax: money(maxVal * 1.2),
    };
  }
  if (maxVal >= 1_000) {
    return {
      unitLabel: "miles",
      numFmt: `"$"#,##0,"K"`,
      axisMax: money(maxVal * 1.2),
    };
  }
  return {
    unitLabel: "MXN",
    numFmt: `"$"#,##0`,
    axisMax: maxVal <= 0 ? 1000 : money(maxVal * 1.2),
  };
}

function buildBarChartXml(params: {
  titleBase: string;
  barDir: "bar" | "col";
  gapWidth: number;
  catFormula: string;
  valFormula: string;
  categories: string[];
  values: number[];
}): string {
  const scale = getChartScale(params.values);
  const fullTitle = `${params.titleBase} (${scale.unitLabel})`;
  const catPts = params.categories
    .map((c, idx) => `<pt idx="${idx}"><v>${escXml(c)}</v></pt>`)
    .join("");
  const valPts = params.values
    .map((v, idx) => `<pt idx="${idx}"><v>${Number.isFinite(v) ? v : 0}</v></pt>`)
    .join("");
  const catOrientation = params.barDir === "bar" ? "maxMin" : "minMax";

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<chartSpace xmlns="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
    `<roundedCorners val="0"/>` +
    `<chart>` +
    `<title><tx><rich><a:bodyPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>` +
    `<a:p xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:pPr><a:defRPr/></a:pPr>` +
    `<a:r><a:t>${escXml(fullTitle)}</a:t></a:r></a:p></rich></tx><overlay val="0"/></title>` +
    `<plotArea>` +
    `<barChart>` +
    `<barDir val="${params.barDir}"/><grouping val="clustered"/>` +
    `<ser><idx val="0"/><order val="0"/>` +
    `<spPr><a:solidFill xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:srgbClr val="1E3E62"/></a:solidFill>` +
    `<a:ln xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:prstDash val="solid"/></a:ln></spPr>` +
    `<dLbls><numFmt formatCode="${escXml(scale.numFmt)}" sourceLinked="0"/><dLblPos val="outEnd"/>` +
    `<showLegendKey val="0"/><showVal val="1"/><showCatName val="0"/><showSerName val="0"/><showPercent val="0"/></dLbls>` +
    `<cat><strRef><f>${escXml(params.catFormula)}</f><strCache><ptCount val="${params.categories.length}"/>${catPts}</strCache></strRef></cat>` +
    `<val><numRef><f>${escXml(params.valFormula)}</f><numCache><formatCode>General</formatCode><ptCount val="${params.values.length}"/>${valPts}</numCache></numRef></val>` +
    `</ser>` +
    `<gapWidth val="${params.gapWidth}"/><axId val="10"/><axId val="100"/>` +
    `</barChart>` +
    `<catAx><axId val="10"/><scaling><orientation val="${catOrientation}"/></scaling><delete val="0"/><axPos val="l"/>` +
    `<majorTickMark val="none"/><minorTickMark val="none"/><crossAx val="100"/><lblOffset val="100"/></catAx>` +
    `<valAx><axId val="100"/><scaling><orientation val="minMax"/><max val="${scale.axisMax}"/><min val="0"/></scaling><delete val="1"/><axPos val="l"/>` +
    `<majorTickMark val="none"/><minorTickMark val="none"/><crossAx val="10"/></valAx>` +
    `</plotArea>` +
    `<plotVisOnly val="1"/><dispBlanksAs val="gap"/>` +
    `</chart></chartSpace>`
  );
}

const DRAWING_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<wsDr xmlns="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing">` +
  [
    { id: 1, col: 4, row: 4, rId: "rId1" },
    { id: 2, col: 14, row: 4, rId: "rId2" },
    { id: 3, col: 4, row: 20, rId: "rId3" },
    { id: 4, col: 14, row: 20, rId: "rId4" },
  ]
    .map(
      (c) =>
        `<oneCellAnchor><from><col>${c.col}</col><colOff>0</colOff><row>${c.row}</row><rowOff>0</rowOff></from>` +
        `<ext cx="5580000" cy="3240000"/>` +
        `<graphicFrame><nvGraphicFramePr><cNvPr id="${c.id}" name="Chart ${c.id}"/><cNvGraphicFramePr/></nvGraphicFramePr><xfrm/>` +
        `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
        `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
        `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${c.rId}"/>` +
        `</a:graphicData></a:graphic></graphicFrame><clientData/></oneCellAnchor>`
    )
    .join("") +
  `</wsDr>`;

// ─── Snapshot Local (comparativo real en descargas del navegador) ────────────

function getSnapshotStorageKey(isAdmin: boolean, currentUserUid?: string): string {
  return `lebaref_quotes_report_snap_v1_${isAdmin ? "admin" : currentUserUid || "user"}`;
}

type StoredSnapshotPair = {
  prev: QuotesReportSnapshot | null;
  latest: QuotesReportSnapshot | null;
};

function readLocalSnapshotForComparison(
  storageKey: string,
  todayIso: string
): QuotesReportSnapshot | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSnapshotPair | QuotesReportSnapshot;
    if ("latest" in parsed) {
      if (parsed.latest && parsed.latest.dateIso !== todayIso) return parsed.latest;
      if (parsed.prev && parsed.prev.dateIso !== todayIso) return parsed.prev;
      return null;
    }
    if (parsed && parsed.dateIso && parsed.dateIso !== todayIso) return parsed;
    return null;
  } catch {
    return null;
  }
}

function saveLocalSnapshot(storageKey: string, current: QuotesReportSnapshot): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    let prev: QuotesReportSnapshot | null = null;
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredSnapshotPair | QuotesReportSnapshot;
      if ("latest" in parsed) {
        if (parsed.latest && parsed.latest.dateIso !== current.dateIso) {
          prev = parsed.latest;
        } else {
          prev = parsed.prev ?? null;
        }
      } else if (parsed && parsed.dateIso !== current.dateIso) {
        prev = parsed;
      }
    }
    const nextPair: StoredSnapshotPair = { prev, latest: current };
    window.localStorage.setItem(storageKey, JSON.stringify(nextPair));
  } catch {
    // Si localStorage está lleno o bloqueado, el reporte sigue funcionando con fallback por historial/fecha.
  }
}

function buildFileName(
  isAdmin: boolean,
  range?: QuotesReportRange,
  selectedClient?: string | null,
  asOfDate?: Date
): string {
  const prefix = isAdmin ? "Reporte_Cotizaciones_LEBAREF" : "Mis_Cotizaciones_LEBAREF";
  const clientPart = selectedClient
    ? `_${selectedClient.replace(/[^\w\-]+/g, "_").replace(/^_+|_+$/g, "")}`
    : "";
  const refDate = asOfDate ?? new Date();
  const rangePart = range?.from
    ? `_${format(range.from, "yyyy-MM-dd")}_a_${format(range.to ?? range.from, "yyyy-MM-dd")}`
    : `_Acumulado_${format(refDate, "yyyy-MM-dd")}`;
  return `${prefix}${clientPart}${rangePart}.xlsx`;
}

// ─── Constructor Principal OOXML del Reporte Corporativo ──────────────────────

export function buildQuotesReportXlsxBytes(
  quotes: Quote[],
  options: QuotesReportOptions
): {
  bytes: Uint8Array;
  fileName: string;
  sheetNames: string[];
  snapshot: QuotesReportSnapshot;
} {
  const isAdmin = Boolean(options.isAdmin);
  const asOfDate = toMidnight(
    options.asOfDate ?? (options.range?.to ? new Date(options.range.to) : new Date())
  );
  const asOfDMY = formatDateDMY(asOfDate);
  const asOfISO = formatDateISO(asOfDate);

  // 1. Defensa en profundidad: aislar cotizaciones y directorio de usuarios según permisos
  const permittedQuotes = isAdmin
    ? quotes
    : options.currentUserUid
    ? quotes.filter((q) => q.userId === options.currentUserUid)
    : quotes;

  const allowedDirectory: ReportUserDirectoryEntry[] = isAdmin
    ? [
        ...(Array.isArray(options.usersDirectory) ? options.usersDirectory : []),
        ...(options.currentUserProfile ? [options.currentUserProfile] : []),
      ]
    : options.currentUserProfile
    ? [options.currentUserProfile]
    : [];

  const userByUid = new Map<string, ReportUserDirectoryEntry>();
  const userByPrefix = new Map<string, ReportUserDirectoryEntry>();
  for (const u of allowedDirectory) {
    if (u.uid && !userByUid.has(u.uid)) userByUid.set(u.uid, u);
    const pref = normalizeUserCodePrefix(u.userCode);
    if (pref && !userByPrefix.has(pref)) userByPrefix.set(pref, u);
  }

  // Aplicar filtros de rango, cliente y estado
  let scopedQuotes = filterQuotesByRange(permittedQuotes, options.range);
  if (options.selectedClient) {
    scopedQuotes = scopedQuotes.filter((q) => q.clientName === options.selectedClient);
  }
  const activeStatusFilter =
    options.statusFilter && options.statusFilter !== "ALL"
      ? normalizeStatusUpper(options.statusFilter)
      : null;
  if (activeStatusFilter) {
    scopedQuotes = scopedQuotes.filter(
      (q) => normalizeStatusUpper(q.status) === activeStatusFilter
    );
  }

  // 2. Agrupar cotizaciones por clave/prefijo (C01, C02, C04, ...)
  const quotesByPrefix = new Map<string, Quote[]>();
  for (const q of scopedQuotes) {
    const owner = q.userId ? userByUid.get(q.userId) : undefined;
    const prefix = resolveQuotePrefix(q.quoteNumber, owner?.userCode);
    const arr = quotesByPrefix.get(prefix);
    if (arr) arr.push(q);
    else quotesByPrefix.set(prefix, [q]);
  }

  // Si un usuario no-admin no tiene cotizaciones, igualmente mostrar su propia pestaña con 0
  if (quotesByPrefix.size === 0) {
    const ownPrefix =
      normalizeUserCodePrefix(options.currentUserProfile?.userCode) ||
      (isAdmin ? "COTIZACIONES" : "MIS");
    quotesByPrefix.set(ownPrefix, []);
  }

  const sortedPrefixes = Array.from(quotesByPrefix.keys()).sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true, sensitivity: "base" })
  );

  // Resolver metadatos de cada clave (sin hardcodear nombres personales)
  const usedSheetNames = new Set<string>(["ACUMULADO", "GRÁFICAS", "CAMBIOS", "POR ATENDER"]);
  const groupMap = new Map<string, PreparedGroup>();
  const resolveGroupMeta = (prefix: string, groupQuotes: Quote[]) => {
    const matchedByPrefix = userByPrefix.get(prefix);
    const uidCounts = new Map<string, number>();
    for (const q of groupQuotes) {
      if (q.userId) uidCounts.set(q.userId, (uidCounts.get(q.userId) || 0) + 1);
    }
    let majorityUid = "";
    let majorityCount = 0;
    uidCounts.forEach((c, uid) => {
      if (c > majorityCount) {
        majorityUid = uid;
        majorityCount = c;
      }
    });
    const matchedUser =
      matchedByPrefix || (majorityUid ? userByUid.get(majorityUid) : undefined);

    const responsable =
      cleanInlineText(matchedUser?.displayName || matchedUser?.name).toUpperCase() ||
      mostFrequentNonEmpty(groupQuotes.map((q) => q.responsable)) ||
      "SIN ASIGNAR";
    const department =
      cleanInlineText(matchedUser?.department).toUpperCase() || "GENERAL";
    return { department, responsable };
  };

  sortedPrefixes.forEach((prefix, idx) => {
    const groupQuotes = [...(quotesByPrefix.get(prefix) || [])].sort((a, b) =>
      compareLebarefFolios(a.quoteNumber, b.quoteNumber)
    );
    const meta = resolveGroupMeta(prefix, groupQuotes);
    const current = emptyGroupMetrics();
    for (const q of groupQuotes) {
      const { subtotal, total } = computeQuoteAmounts(q);
      addToMetrics(current, normalizeStatusUpper(q.status), subtotal, total);
    }
    const sheetName = sanitizeSheetName(prefix, usedSheetNames);
    groupMap.set(prefix, {
      prefix,
      sheetName,
      department: meta.department,
      responsable: meta.responsable,
      quotes: groupQuotes,
      current,
      previous: emptyGroupMetrics(),
      acumuladoRowA: 6 + idx,
    });
  });

  // 3. Construir snapshot actual + calcular Corte Anterior y CAMBIOS
  const currentSnapshotItems: QuoteSnapshotItem[] = [];
  const currentItemById = new Map<string, QuoteSnapshotItem>();

  for (const prefix of sortedPrefixes) {
    const grp = groupMap.get(prefix)!;
    for (const q of grp.quotes) {
      const { subtotal, total } = computeQuoteAmounts(q);
      const item: QuoteSnapshotItem = {
        id: q.id || q.quoteNumber,
        quoteNumber: q.quoteNumber || "",
        prefix,
        department: grp.department,
        responsable: cleanInlineText(q.responsable).toUpperCase() || grp.responsable,
        clientName: cleanInlineText(q.clientName).toUpperCase(),
        status: normalizeStatusUpper(q.status),
        subtotal,
        total,
        itemsHash: hashItemsFingerprint(q.items || [], q.shortDescription),
      };
      currentSnapshotItems.push(item);
      currentItemById.set(item.id, item);
    }
  }

  const currentSnapshot: QuotesReportSnapshot = {
    dateIso: asOfISO,
    savedAt: Date.now(),
    quotes: currentSnapshotItems,
  };

  const changes: ChangeRow[] = [];
  let prevDateDMY = "";

  const usablePrevSnapshot =
    options.previousSnapshot && Array.isArray(options.previousSnapshot.quotes)
      ? options.previousSnapshot
      : null;

  if (usablePrevSnapshot) {
    prevDateDMY = formatDMYFromISO(usablePrevSnapshot.dateIso) || asOfDMY;

    // Aislamiento estricto: para no-admin, solo considerar claves propias
    const prevQuotesScoped = isAdmin
      ? usablePrevSnapshot.quotes
      : usablePrevSnapshot.quotes.filter((p) => groupMap.has(p.prefix));

    const prevItemById = new Map<string, QuoteSnapshotItem>();
    for (const p of prevQuotesScoped) {
      prevItemById.set(p.id || p.quoteNumber, p);
      let grp = groupMap.get(p.prefix);
      if (!grp && isAdmin) {
        // Si se eliminó por completo la última cotización de una clave en admin, conservarla en métricas previas
        const sheetName = sanitizeSheetName(p.prefix, usedSheetNames);
        grp = {
          prefix: p.prefix,
          sheetName,
          department: p.department || "GENERAL",
          responsable: p.responsable || "SIN ASIGNAR",
          quotes: [],
          current: emptyGroupMetrics(),
          previous: emptyGroupMetrics(),
          acumuladoRowA: 6 + groupMap.size,
        };
        groupMap.set(p.prefix, grp);
        sortedPrefixes.push(p.prefix);
      }
      if (grp) {
        addToMetrics(
          grp.previous,
          normalizeStatusUpper(p.status),
          money(p.subtotal),
          money(p.total)
        );
      }
    }

    // Re-ordenar y re-indexar filas de ACUMULADO si se añadió una clave eliminada
    sortedPrefixes.sort((a, b) =>
      a.localeCompare(b, "es", { numeric: true, sensitivity: "base" })
    );
    sortedPrefixes.forEach((p, idx) => {
      groupMap.get(p)!.acumuladoRowA = 6 + idx;
    });

    // Detectar NUEVA y MODIFICADA
    for (const curr of currentSnapshotItems) {
      const prev = prevItemById.get(curr.id);
      if (!prev) {
        changes.push({
          quoteNumber: curr.quoteNumber,
          department: curr.department,
          clientName: curr.clientName,
          changeLabel: "NUEVA",
          prevStatus: "—",
          currStatus: curr.status,
          prevTotal: null,
          currTotal: curr.total,
          diff: curr.total,
        });
      } else {
        const statusChanged = curr.status !== normalizeStatusUpper(prev.status);
        const amountChanged = Math.abs(curr.total - money(prev.total)) >= 0.005;
        const itemsChanged = Boolean(curr.itemsHash && prev.itemsHash && curr.itemsHash !== prev.itemsHash);
        const label = buildChangeLabel(statusChanged, amountChanged, itemsChanged);
        if (label) {
          changes.push({
            quoteNumber: curr.quoteNumber,
            department: curr.department,
            clientName: curr.clientName,
            changeLabel: label,
            prevStatus: normalizeStatusUpper(prev.status),
            currStatus: curr.status,
            prevTotal: money(prev.total),
            currTotal: curr.total,
            diff: money(curr.total - money(prev.total)),
          });
        }
      }
    }

    // Detectar ELIMINADA
    for (const prev of prevQuotesScoped) {
      const key = prev.id || prev.quoteNumber;
      if (!currentItemById.has(key)) {
        changes.push({
          quoteNumber: prev.quoteNumber,
          department: prev.department || "GENERAL",
          clientName: cleanInlineText(prev.clientName).toUpperCase(),
          changeLabel: "ELIMINADA",
          prevStatus: normalizeStatusUpper(prev.status),
          currStatus: "—",
          prevTotal: money(prev.total),
          currTotal: null,
          diff: money(-money(prev.total)),
        });
      }
    }
  } else {
    // Fallback determinista: corte hace N días (default 7) reconstruido con fecha de cotización + quote.history
    const prevCutoffDays = Math.max(1, options.prevCutoffDays ?? 7);
    const prevCutoffDate = subDays(asOfDate, prevCutoffDays);
    prevCutoffDate.setHours(23, 59, 59, 999);
    prevDateDMY = formatDateDMY(prevCutoffDate);

    for (const prefix of sortedPrefixes) {
      const grp = groupMap.get(prefix)!;
      for (const q of grp.quotes) {
        const qDate = parseQuoteDate(q.date);
        const currAmounts = computeQuoteAmounts(q);
        const currStatus = normalizeStatusUpper(q.status);
        const currHash = hashItemsFingerprint(q.items || [], q.shortDescription);

        // Si se creó después del corte anterior -> NUEVA
        if (qDate && qDate > prevCutoffDate) {
          changes.push({
            quoteNumber: q.quoteNumber,
            department: grp.department,
            clientName: cleanInlineText(q.clientName).toUpperCase(),
            changeLabel: "NUEVA",
            prevStatus: "—",
            currStatus,
            prevTotal: null,
            currTotal: currAmounts.total,
            diff: currAmounts.total,
          });
          continue;
        }

        // Existía antes del corte: verificar si hubo modificaciones posteriores al corte en history
        const histAfterCutoff = (Array.isArray(q.history) ? q.history : [])
          .filter((h) => {
            const hd = h?.updatedAt ? new Date(h.updatedAt) : null;
            return hd && !isNaN(hd.getTime()) && hd > prevCutoffDate && h.snapshot;
          })
          .sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());

        if (histAfterCutoff.length > 0) {
          const snap = histAfterCutoff[0].snapshot;
          const prevAmounts = computeQuoteAmounts(snap);
          const prevStatus = normalizeStatusUpper(snap.status);
          const prevHash = hashItemsFingerprint(snap.items || [], snap.shortDescription);

          addToMetrics(grp.previous, prevStatus, prevAmounts.subtotal, prevAmounts.total);

          const statusChanged = currStatus !== prevStatus;
          const amountChanged = Math.abs(currAmounts.total - prevAmounts.total) >= 0.005;
          const itemsChanged = currHash !== prevHash;
          const label = buildChangeLabel(statusChanged, amountChanged, itemsChanged);
          if (label) {
            changes.push({
              quoteNumber: q.quoteNumber,
              department: grp.department,
              clientName: cleanInlineText(q.clientName).toUpperCase(),
              changeLabel: label,
              prevStatus,
              currStatus,
              prevTotal: prevAmounts.total,
              currTotal: currAmounts.total,
              diff: money(currAmounts.total - prevAmounts.total),
            });
          }
        } else {
          // Sin cambios posteriores al corte: su estado anterior coincide con el actual
          addToMetrics(grp.previous, currStatus, currAmounts.subtotal, currAmounts.total);
        }
      }
    }
  }

  changes.sort((a, b) => compareLebarefFolios(a.quoteNumber, b.quoteNumber));

  // 4. Construir filas de POR ATENDER (ENVIADA >= 15 días, BORRADOR >= 30 días)
  const porAtender: PorAtenderRow[] = [];
  const asOfMs = asOfDate.getTime();
  for (const prefix of sortedPrefixes) {
    const grp = groupMap.get(prefix)!;
    for (const q of grp.quotes) {
      const status = normalizeStatusUpper(q.status);
      if (status !== "ENVIADA" && status !== "BORRADOR") continue;
      const qDate = parseQuoteDate(q.date);
      if (!qDate) continue;
      const days = Math.floor((asOfMs - toMidnight(qDate).getTime()) / 86_400_000);
      if ((status === "ENVIADA" && days >= 15) || (status === "BORRADOR" && days >= 30)) {
        const { total } = computeQuoteAmounts(q);
        porAtender.push({
          quoteNumber: q.quoteNumber,
          department: grp.department,
          responsable: cleanInlineText(q.responsable).toUpperCase() || grp.responsable,
          clientName: cleanInlineText(q.clientName).toUpperCase(),
          status,
          dateYMD: formatDateISO(toMidnight(qDate)),
          days,
          total,
          summary: formatPorAtenderSummary(q.items || [], q.shortDescription),
        });
      }
    }
  }

  porAtender.sort((a, b) => {
    if (a.status !== b.status) return a.status === "ENVIADA" ? -1 : 1;
    if (b.total !== a.total) return b.total - a.total;
    return compareLebarefFolios(a.quoteNumber, b.quoteNumber);
  });

  // 5. Generar XML de cada hoja
  const sheetEntries: { name: string; xml: string }[] = [];
  const rangeNote = options.range?.from
    ? ` | Periodo: ${formatDateDMY(options.range.from)} al ${formatDateDMY(
        options.range.to ?? options.range.from
      )}`
    : "";
  const clientNote = options.selectedClient
    ? ` | Cliente: ${cleanInlineText(options.selectedClient).toUpperCase()}`
    : "";
  const statusNote = activeStatusFilter ? ` | Estatus: ${activeStatusFilter}` : "";

  // ── SECCIÓN 1: Una hoja por clave/departamento ──
  const SEC1_COLS = [16, 14, 44, 28, 14, 16, 105, 14, 20, 22];
  const SEC1_HEADERS = [
    "NO. COTIZACIÓN",
    "FECHA COT.",
    "CLIENTE",
    "RESPONSABLE",
    "ESTATUS",
    "NO. PARTIDAS",
    "PARTIDAS / DESCRIPCIÓN DE LOS TRABAJOS",
    "C.D",
    "C.V (VENTA SIN IVA)",
    "C.V + IVA (VENTA TOTAL)",
  ];

  for (const prefix of sortedPrefixes) {
    const grp = groupMap.get(prefix)!;
    const n = grp.quotes.length;
    const firstFolio = n > 0 ? grp.quotes[0].quoteNumber : "—";
    const lastFolio = n > 0 ? grp.quotes[n - 1].quoteNumber : "—";
    const huecosNote = n > 0 ? detectMissingFoliosNote(prefix, grp.quotes) : "";
    const folioInfo = n > 0 ? ` | Folios ${firstFolio} al ${lastFolio}${huecosNote}` : "";

    const rowsXml: string[] = [
      `<row r="1" ht="24" customHeight="1">${cellStr("A1", 1, "LEBAREF SERVICIO DE MANTENIMIENTO GENERAL")}</row>`,
      `<row r="2" ht="19" customHeight="1">${cellStr(
        "A2",
        2,
        `SECCIÓN 1 · ${
          isAdmin ? "TODAS LAS COTIZACIONES" : "MIS COTIZACIONES"
        } — DEPARTAMENTO ${grp.prefix} (${grp.department}): ${grp.responsable} (${n} COTIZACIONES EN CRM)`
      )}</row>`,
      `<row r="3" ht="16" customHeight="1">${cellStr(
        "A3",
        3,
        `Fuente: CRM LEBAREF, consulta del ${asOfDMY}${rangeNote}${clientNote}${statusNote}${folioInfo} | Moneda: MXN`
      )}</row>`,
      `<row r="4" ht="8" customHeight="1"></row>`,
      `<row r="5" ht="28" customHeight="1">${SEC1_HEADERS.map((h, i) =>
        cellStr(cellRef(i, 5), 4, h)
      ).join("")}</row>`,
    ];

    if (n === 0) {
      rowsXml.push(
        `<row r="6" ht="21" customHeight="1">` +
          cellStr("A6", 5, "—") +
          cellStr("B6", 6, "") +
          cellStr("C6", 7, "SIN COTIZACIONES REGISTRADAS") +
          cellStr("D6", 7, grp.responsable) +
          cellStr("E6", 8, "") +
          cellStr("F6", 6, "0") +
          cellStr("G6", 7, "") +
          cellEmptyNum("H6", 9) +
          cellNum("I6", 9, 0) +
          cellNum("J6", 9, 0) +
          `</row>`
      );
      rowsXml.push(
        `<row r="7" ht="25" customHeight="1">` +
          cellStr("A7", 15, `TOTAL GENERAL CARTERA ${grp.prefix} (0 COTIZACIONES):`) +
          cellEmptyNum("B7", 16) +
          cellEmptyNum("C7", 16) +
          cellEmptyNum("D7", 16) +
          cellEmptyNum("E7", 16) +
          cellEmptyNum("F7", 16) +
          cellEmptyNum("G7", 16) +
          cellEmptyNum("H7", 17) +
          cellNum("I7", 18, 0) +
          cellNum("J7", 18, 0) +
          `</row>`
      );
      sheetEntries.push({
        name: grp.sheetName,
        xml: buildWorksheetXml({
          tabColorRgb: "001E3E62",
          dimensionRef: "A1:J7",
          colsWidths: SEC1_COLS,
          rowsXml,
          merges: ["A1:J1", "A2:J2", "A3:J3", "A7:H7"],
        }),
      });
    } else {
      grp.quotes.forEach((q, idx) => {
        const r = 6 + idx;
        const isZebra = idx % 2 === 1;
        const { subtotal, total } = computeQuoteAmounts(q);
        const items = Array.isArray(q.items) ? q.items : [];
        const resp = cleanInlineText(q.responsable).toUpperCase() || grp.responsable;
        rowsXml.push(
          `<row r="${r}" ht="21" customHeight="1">` +
            cellStr(`A${r}`, isZebra ? 10 : 5, q.quoteNumber || "") +
            cellStr(`B${r}`, isZebra ? 11 : 6, formatQuoteDateYMD(q.date)) +
            cellStr(`C${r}`, isZebra ? 12 : 7, cleanInlineText(q.clientName).toUpperCase()) +
            cellStr(`D${r}`, isZebra ? 12 : 7, resp) +
            cellStr(`E${r}`, isZebra ? 13 : 8, normalizeStatusUpper(q.status)) +
            cellStr(`F${r}`, isZebra ? 11 : 6, formatPartidasCount(items)) +
            cellStr(
              `G${r}`,
              isZebra ? 12 : 7,
              formatPartidasDescription(items, q.shortDescription)
            ) +
            cellEmptyNum(`H${r}`, isZebra ? 14 : 9) +
            cellNum(`I${r}`, isZebra ? 14 : 9, subtotal) +
            cellNum(`J${r}`, isZebra ? 14 : 9, total) +
            `</row>`
        );
      });

      const lastDataRow = 5 + n;
      const totRow = lastDataRow + 1;
      rowsXml.push(
        `<row r="${totRow}" ht="25" customHeight="1">` +
          cellStr(`A${totRow}`, 15, `TOTAL GENERAL CARTERA ${grp.prefix} (${n} COTIZACIONES):`) +
          cellEmptyNum(`B${totRow}`, 16) +
          cellEmptyNum(`C${totRow}`, 16) +
          cellEmptyNum(`D${totRow}`, 16) +
          cellEmptyNum(`E${totRow}`, 16) +
          cellEmptyNum(`F${totRow}`, 16) +
          cellEmptyNum(`G${totRow}`, 16) +
          cellEmptyNum(`H${totRow}`, 17) +
          cellFormula(`I${totRow}`, 18, `SUBTOTAL(9,I6:I${lastDataRow})`, grp.current.subtotal) +
          cellFormula(`J${totRow}`, 18, `SUBTOTAL(9,J6:J${lastDataRow})`, grp.current.total) +
          `</row>`
      );

      sheetEntries.push({
        name: grp.sheetName,
        xml: buildWorksheetXml({
          tabColorRgb: "001E3E62",
          dimensionRef: `A1:J${totRow}`,
          colsWidths: SEC1_COLS,
          rowsXml,
          merges: ["A1:J1", "A2:J2", "A3:J3", `A${totRow}:H${totRow}`],
          autoFilterRef: `A5:J${lastDataRow}`,
        }),
      });
    }
  }

  // ── SECCIÓN 2 · ACUMULADO ──
  const groups = sortedPrefixes.map((p) => groupMap.get(p)!);
  const gCount = groups.length;
  const totalRowA = 6 + gCount;
  const rowTitleB = totalRowA + 2;
  const rowHeadB = rowTitleB + 1;
  const firstRowB = rowHeadB + 1;
  const totalRowB = firstRowB + gCount;
  const rowTitleC = totalRowB + 2;
  const rowHeadC = rowTitleC + 1;
  const prevEvoRow = rowHeadC + 1;
  const currEvoRow = rowHeadC + 2;

  const currTotals = emptyGroupMetrics();
  const prevTotals = emptyGroupMetrics();
  for (const grp of groups) {
    currTotals.count += grp.current.count;
    currTotals.byStatus.BORRADOR += grp.current.byStatus.BORRADOR;
    currTotals.byStatus.ENVIADA += grp.current.byStatus.ENVIADA;
    currTotals.byStatus.ACEPTADA += grp.current.byStatus.ACEPTADA;
    currTotals.byStatus.PAGADA += grp.current.byStatus.PAGADA;
    currTotals.byStatus.RECHAZADA += grp.current.byStatus.RECHAZADA;
    currTotals.subtotal = money(currTotals.subtotal + grp.current.subtotal);
    currTotals.total = money(currTotals.total + grp.current.total);
    currTotals.soldTotal = money(currTotals.soldTotal + grp.current.soldTotal);

    prevTotals.count += grp.previous.count;
    prevTotals.byStatus.BORRADOR += grp.previous.byStatus.BORRADOR;
    prevTotals.byStatus.ENVIADA += grp.previous.byStatus.ENVIADA;
    prevTotals.byStatus.ACEPTADA += grp.previous.byStatus.ACEPTADA;
    prevTotals.byStatus.PAGADA += grp.previous.byStatus.PAGADA;
    prevTotals.byStatus.RECHAZADA += grp.previous.byStatus.RECHAZADA;
    prevTotals.subtotal = money(prevTotals.subtotal + grp.previous.subtotal);
    prevTotals.total = money(prevTotals.total + grp.previous.total);
    prevTotals.soldTotal = money(prevTotals.soldTotal + grp.previous.soldTotal);
  }

  const ACUM_COLS = [13, 18, 40, 16, 16, 16, 18, 18, 18, 22, 22, 22];
  const ACUM_HEAD_A = [
    "CLAVE",
    "DEPARTAMENTO",
    "RESPONSABLE",
    "COTIZACIONES",
    "BORRADOR",
    "ENVIADA",
    "ACEPTADA",
    "PAGADA",
    "RECHAZADA",
    "C.V (VENTA SIN IVA)",
    "C.V + IVA (VENTA TOTAL)",
    "VENDIDO (CON IVA)",
  ];
  const ACUM_HEAD_B = [
    "CLAVE",
    "DEPARTAMENTO",
    "RESPONSABLE",
    "COTIZ. ANTERIOR",
    "COTIZ. ACTUAL",
    "DIFERENCIA",
    "TOTAL ANTERIOR",
    "TOTAL ACTUAL",
    "DIFERENCIA",
    "VENDIDO ANTERIOR",
    "VENDIDO ACTUAL",
    "DIFERENCIA",
  ];
  const ACUM_HEAD_C = [
    "CORTE",
    "COTIZACIONES",
    "VENDIDO (CON IVA)",
    "BORRADOR",
    "ENVIADA",
    "ACEPTADA",
    "PAGADA",
    "RECHAZADA",
    "VARIACIÓN TOTAL",
    "C.V (VENTA SIN IVA)",
    "C.V + IVA (VENTA TOTAL)",
  ];

  const acumRows: string[] = [
    `<row r="1" ht="24" customHeight="1">${cellStr("A1", 1, "LEBAREF SERVICIO DE MANTENIMIENTO GENERAL")}</row>`,
    `<row r="2" ht="19" customHeight="1">${cellStr(
      "A2",
      2,
      `SECCIÓN 2 · ${isAdmin ? "ACUMULADO" : "MI ACUMULADO"} AL ${asOfDMY}`
    )}</row>`,
    `<row r="3" ht="16" customHeight="1">${cellStr(
      "A3",
      3,
      `Fuente: CRM LEBAREF, consulta del ${asOfDMY}${rangeNote}${clientNote}${statusNote} | ${
        options.range?.from
          ? "Cotizaciones dentro del periodo seleccionado"
          : "Todas las cotizaciones desde el inicio, en todos los estatus"
      } | Vendido = aceptadas + pagadas | Moneda: MXN`
    )}</row>`,
    `<row r="4" ht="8" customHeight="1"></row>`,
    `<row r="5" ht="28" customHeight="1">${ACUM_HEAD_A.map((h, i) =>
      cellStr(cellRef(i, 5), 4, h)
    ).join("")}</row>`,
  ];

  // Bloque A
  groups.forEach((grp, idx) => {
    const r = grp.acumuladoRowA;
    const isZebra = idx % 2 === 1;
    const qName = quoteSheetRef(grp.sheetName);
    const n = grp.quotes.length;
    const sKey = isZebra ? 10 : 5;
    const sTxt = isZebra ? 12 : 7;
    const sCnt = isZebra ? 11 : 6;
    const sCur = isZebra ? 20 : 19;

    if (n > 0) {
      const lastR = 5 + n;
      acumRows.push(
        `<row r="${r}" ht="21" customHeight="1">` +
          cellStr(`A${r}`, sKey, grp.prefix) +
          cellStr(`B${r}`, sTxt, grp.department) +
          cellStr(`C${r}`, sTxt, grp.responsable) +
          cellFormula(`D${r}`, sCnt, `COUNTA(${qName}!A6:A${lastR})`, grp.current.count) +
          cellFormula(`E${r}`, sCnt, `COUNTIF(${qName}!E6:E${lastR},"BORRADOR")`, grp.current.byStatus.BORRADOR) +
          cellFormula(`F${r}`, sCnt, `COUNTIF(${qName}!E6:E${lastR},"ENVIADA")`, grp.current.byStatus.ENVIADA) +
          cellFormula(`G${r}`, sCnt, `COUNTIF(${qName}!E6:E${lastR},"ACEPTADA*")`, grp.current.byStatus.ACEPTADA) +
          cellFormula(`H${r}`, sCnt, `COUNTIF(${qName}!E6:E${lastR},"PAGADA")`, grp.current.byStatus.PAGADA) +
          cellFormula(`I${r}`, sCnt, `COUNTIF(${qName}!E6:E${lastR},"RECHAZADA")`, grp.current.byStatus.RECHAZADA) +
          cellFormula(`J${r}`, sCur, `SUM(${qName}!I6:I${lastR})`, grp.current.subtotal) +
          cellFormula(`K${r}`, sCur, `SUM(${qName}!J6:J${lastR})`, grp.current.total) +
          cellFormula(
            `L${r}`,
            sCur,
            `SUMIF(${qName}!E6:E${lastR},"ACEPTADA*",${qName}!J6:J${lastR})+SUMIF(${qName}!E6:E${lastR},"PAGADA",${qName}!J6:J${lastR})`,
            grp.current.soldTotal
          ) +
          `</row>`
      );
    } else {
      acumRows.push(
        `<row r="${r}" ht="21" customHeight="1">` +
          cellStr(`A${r}`, sKey, grp.prefix) +
          cellStr(`B${r}`, sTxt, grp.department) +
          cellStr(`C${r}`, sTxt, grp.responsable) +
          cellNum(`D${r}`, sCnt, 0) +
          cellNum(`E${r}`, sCnt, 0) +
          cellNum(`F${r}`, sCnt, 0) +
          cellNum(`G${r}`, sCnt, 0) +
          cellNum(`H${r}`, sCnt, 0) +
          cellNum(`I${r}`, sCnt, 0) +
          cellNum(`J${r}`, sCur, 0) +
          cellNum(`K${r}`, sCur, 0) +
          cellNum(`L${r}`, sCur, 0) +
          `</row>`
      );
    }
  });

  const lastRowA = 5 + gCount;
  acumRows.push(
    `<row r="${totalRowA}" ht="25" customHeight="1">` +
      cellStr(`A${totalRowA}`, 15, "TOTAL") +
      cellEmptyNum(`B${totalRowA}`, 16) +
      cellEmptyNum(`C${totalRowA}`, 17) +
      cellFormula(`D${totalRowA}`, 21, `SUM(D6:D${lastRowA})`, currTotals.count) +
      cellFormula(`E${totalRowA}`, 21, `SUM(E6:E${lastRowA})`, currTotals.byStatus.BORRADOR) +
      cellFormula(`F${totalRowA}`, 21, `SUM(F6:F${lastRowA})`, currTotals.byStatus.ENVIADA) +
      cellFormula(`G${totalRowA}`, 21, `SUM(G6:G${lastRowA})`, currTotals.byStatus.ACEPTADA) +
      cellFormula(`H${totalRowA}`, 21, `SUM(H6:H${lastRowA})`, currTotals.byStatus.PAGADA) +
      cellFormula(`I${totalRowA}`, 21, `SUM(I6:I${lastRowA})`, currTotals.byStatus.RECHAZADA) +
      cellFormula(`J${totalRowA}`, 22, `SUM(J6:J${lastRowA})`, currTotals.subtotal) +
      cellFormula(`K${totalRowA}`, 22, `SUM(K6:K${lastRowA})`, currTotals.total) +
      cellFormula(`L${totalRowA}`, 22, `SUM(L6:L${lastRowA})`, currTotals.soldTotal) +
      `</row>`
  );

  // Bloque B
  acumRows.push(
    `<row r="${rowTitleB}">${cellStr(
      `A${rowTitleB}`,
      23,
      `COMPARATIVO CONTRA EL CORTE ANTERIOR (${prevDateDMY})`
    )}</row>`
  );
  acumRows.push(
    `<row r="${rowHeadB}" ht="28" customHeight="1">${ACUM_HEAD_B.map((h, i) =>
      cellStr(cellRef(i, rowHeadB), 4, h)
    ).join("")}</row>`
  );

  groups.forEach((grp, idx) => {
    const r = firstRowB + idx;
    const rA = grp.acumuladoRowA;
    const isZebra = idx % 2 === 1;
    const sKey = isZebra ? 10 : 5;
    const sTxt = isZebra ? 12 : 7;
    const sCnt = isZebra ? 11 : 6;
    const sDiff = isZebra ? 25 : 24;
    const sCur = isZebra ? 20 : 19;

    acumRows.push(
      `<row r="${r}" ht="21" customHeight="1">` +
        cellStr(`A${r}`, sKey, grp.prefix) +
        cellStr(`B${r}`, sTxt, grp.department) +
        cellStr(`C${r}`, sTxt, grp.responsable) +
        cellNum(`D${r}`, sCnt, grp.previous.count) +
        cellFormula(`E${r}`, sCnt, `D${rA}`, grp.current.count) +
        cellFormula(`F${r}`, sDiff, `E${r}-D${r}`, grp.current.count - grp.previous.count) +
        cellNum(`G${r}`, sCur, grp.previous.total) +
        cellFormula(`H${r}`, sCur, `K${rA}`, grp.current.total) +
        cellFormula(`I${r}`, sCur, `H${r}-G${r}`, money(grp.current.total - grp.previous.total)) +
        cellNum(`J${r}`, sCur, grp.previous.soldTotal) +
        cellFormula(`K${r}`, sCur, `L${rA}`, grp.current.soldTotal) +
        cellFormula(
          `L${r}`,
          sCur,
          `K${r}-J${r}`,
          money(grp.current.soldTotal - grp.previous.soldTotal)
        ) +
        `</row>`
    );
  });

  const lastRowB = firstRowB + gCount - 1;
  acumRows.push(
    `<row r="${totalRowB}" ht="25" customHeight="1">` +
      cellStr(`A${totalRowB}`, 15, "TOTAL") +
      cellEmptyNum(`B${totalRowB}`, 16) +
      cellEmptyNum(`C${totalRowB}`, 17) +
      cellFormula(`D${totalRowB}`, 21, `SUM(D${firstRowB}:D${lastRowB})`, prevTotals.count) +
      cellFormula(`E${totalRowB}`, 21, `SUM(E${firstRowB}:E${lastRowB})`, currTotals.count) +
      cellFormula(
        `F${totalRowB}`,
        21,
        `SUM(F${firstRowB}:F${lastRowB})`,
        currTotals.count - prevTotals.count
      ) +
      cellFormula(`G${totalRowB}`, 22, `SUM(G${firstRowB}:G${lastRowB})`, prevTotals.total) +
      cellFormula(`H${totalRowB}`, 22, `SUM(H${firstRowB}:H${lastRowB})`, currTotals.total) +
      cellFormula(
        `I${totalRowB}`,
        22,
        `SUM(I${firstRowB}:I${lastRowB})`,
        money(currTotals.total - prevTotals.total)
      ) +
      cellFormula(`J${totalRowB}`, 22, `SUM(J${firstRowB}:J${lastRowB})`, prevTotals.soldTotal) +
      cellFormula(`K${totalRowB}`, 22, `SUM(K${firstRowB}:K${lastRowB})`, currTotals.soldTotal) +
      cellFormula(
        `L${totalRowB}`,
        22,
        `SUM(L${firstRowB}:L${lastRowB})`,
        money(currTotals.soldTotal - prevTotals.soldTotal)
      ) +
      `</row>`
  );

  // Bloque C
  acumRows.push(
    `<row r="${rowTitleC}">${cellStr(`A${rowTitleC}`, 23, "EVOLUCIÓN DEL ACUMULADO POR CORTE")}</row>`
  );
  acumRows.push(
    `<row r="${rowHeadC}" ht="28" customHeight="1">${ACUM_HEAD_C.map((h, i) =>
      cellStr(cellRef(i, rowHeadC), 4, h)
    ).join("")}</row>`
  );
  acumRows.push(
    `<row r="${prevEvoRow}" ht="21" customHeight="1">` +
      cellStr(`A${prevEvoRow}`, 5, prevDateDMY) +
      cellNum(`B${prevEvoRow}`, 6, prevTotals.count) +
      cellNum(`C${prevEvoRow}`, 19, prevTotals.soldTotal) +
      cellNum(`D${prevEvoRow}`, 6, prevTotals.byStatus.BORRADOR) +
      cellNum(`E${prevEvoRow}`, 6, prevTotals.byStatus.ENVIADA) +
      cellNum(`F${prevEvoRow}`, 6, prevTotals.byStatus.ACEPTADA) +
      cellNum(`G${prevEvoRow}`, 6, prevTotals.byStatus.PAGADA) +
      cellNum(`H${prevEvoRow}`, 6, prevTotals.byStatus.RECHAZADA) +
      cellEmptyNum(`I${prevEvoRow}`, 19) +
      cellNum(`J${prevEvoRow}`, 19, prevTotals.subtotal) +
      cellNum(`K${prevEvoRow}`, 19, prevTotals.total) +
      `</row>`
  );
  acumRows.push(
    `<row r="${currEvoRow}" ht="21" customHeight="1">` +
      cellStr(`A${currEvoRow}`, 10, asOfDMY) +
      cellNum(`B${currEvoRow}`, 11, currTotals.count) +
      cellNum(`C${currEvoRow}`, 20, currTotals.soldTotal) +
      cellNum(`D${currEvoRow}`, 11, currTotals.byStatus.BORRADOR) +
      cellNum(`E${currEvoRow}`, 11, currTotals.byStatus.ENVIADA) +
      cellNum(`F${currEvoRow}`, 11, currTotals.byStatus.ACEPTADA) +
      cellNum(`G${currEvoRow}`, 11, currTotals.byStatus.PAGADA) +
      cellNum(`H${currEvoRow}`, 11, currTotals.byStatus.RECHAZADA) +
      cellFormula(
        `I${currEvoRow}`,
        20,
        `K${currEvoRow}-K${prevEvoRow}`,
        money(currTotals.total - prevTotals.total)
      ) +
      cellNum(`J${currEvoRow}`, 20, currTotals.subtotal) +
      cellNum(`K${currEvoRow}`, 20, currTotals.total) +
      `</row>`
  );

  sheetEntries.push({
    name: "ACUMULADO",
    xml: buildWorksheetXml({
      tabColorRgb: "000969DA",
      dimensionRef: `A1:L${currEvoRow}`,
      colsWidths: ACUM_COLS,
      rowsXml: acumRows,
      merges: [
        "A1:L1",
        "A2:L2",
        "A3:L3",
        `A${totalRowA}:C${totalRowA}`,
        `A${totalRowB}:C${totalRowB}`,
      ],
    }),
  });

  // ── SECCIÓN 2 · GRÁFICAS (con 4 gráficas nativas OOXML) ──
  const sortedForChart = [...groups].sort((a, b) => b.current.total - a.current.total);
  const lastDeptRow = 5 + sortedForChart.length;
  const rowHeadEvo = lastDeptRow + 3;
  const evoPrevRow = rowHeadEvo + 1;
  const evoCurrRow = rowHeadEvo + 2;

  const grafRows: string[] = [
    `<row r="1" ht="24" customHeight="1">${cellStr("A1", 1, "LEBAREF SERVICIO DE MANTENIMIENTO GENERAL")}</row>`,
    `<row r="2" ht="19" customHeight="1">${cellStr(
      "A2",
      2,
      `SECCIÓN 2 · GRÁFICAS AL ${asOfDMY}`
    )}</row>`,
    `<row r="3" ht="16" customHeight="1">${cellStr(
      "A3",
      3,
      "Cotizado incluye todos los estatus, también borradores y rechazadas | Vendido = aceptadas + pagadas | Importes con IVA, MXN"
    )}</row>`,
    `<row r="4" ht="8" customHeight="1"></row>`,
    `<row r="5" ht="28" customHeight="1">${cellStr("A5", 4, "DEPARTAMENTO")}${cellStr(
      "B5",
      4,
      "COTIZADO"
    )}${cellStr("C5", 4, "VENDIDO")}</row>`,
  ];

  const chartDeptLabels: string[] = [];
  const chartDeptQuoted: number[] = [];
  const chartDeptSold: number[] = [];

  sortedForChart.forEach((grp, idx) => {
    const r = 6 + idx;
    const isZebra = idx % 2 === 1;
    const label = `${grp.prefix} ${grp.department}`;
    chartDeptLabels.push(label);
    chartDeptQuoted.push(grp.current.total);
    chartDeptSold.push(grp.current.soldTotal);
    grafRows.push(
      `<row r="${r}" ht="21" customHeight="1">` +
        cellStr(`A${r}`, isZebra ? 27 : 26, label) +
        cellFormula(`B${r}`, isZebra ? 20 : 19, `ACUMULADO!K${grp.acumuladoRowA}`, grp.current.total) +
        cellFormula(
          `C${r}`,
          isZebra ? 20 : 19,
          `ACUMULADO!L${grp.acumuladoRowA}`,
          grp.current.soldTotal
        ) +
        `</row>`
    );
  });

  grafRows.push(
    `<row r="${rowHeadEvo}" ht="28" customHeight="1">${cellStr(
      `A${rowHeadEvo}`,
      4,
      "CORTE"
    )}${cellStr(`B${rowHeadEvo}`, 4, "COTIZADO ACUMULADO")}${cellStr(
      `C${rowHeadEvo}`,
      4,
      "VENDIDO ACUMULADO"
    )}</row>`
  );
  grafRows.push(
    `<row r="${evoPrevRow}" ht="21" customHeight="1">` +
      cellStr(`A${evoPrevRow}`, 26, prevDateDMY) +
      cellFormula(`B${evoPrevRow}`, 19, `ACUMULADO!K${prevEvoRow}`, prevTotals.total) +
      cellFormula(`C${evoPrevRow}`, 19, `ACUMULADO!C${prevEvoRow}`, prevTotals.soldTotal) +
      `</row>`
  );
  grafRows.push(
    `<row r="${evoCurrRow}" ht="21" customHeight="1">` +
      cellStr(`A${evoCurrRow}`, 27, asOfDMY) +
      cellFormula(`B${evoCurrRow}`, 20, `ACUMULADO!K${currEvoRow}`, currTotals.total) +
      cellFormula(`C${evoCurrRow}`, 20, `ACUMULADO!C${currEvoRow}`, currTotals.soldTotal) +
      `</row>`
  );

  const graficasSheetIndex1 = sheetEntries.length + 1;
  sheetEntries.push({
    name: "GRÁFICAS",
    xml: buildWorksheetXml({
      tabColorRgb: "000969DA",
      dimensionRef: `A1:V${evoCurrRow}`,
      colsWidths: [24, 22, 22],
      rowsXml: grafRows,
      merges: ["A1:V1", "A2:V2", "A3:V3"],
      drawingRelId: "rId1",
    }),
  });

  const chart1Xml = buildBarChartXml({
    titleBase: "Cotizado por departamento",
    barDir: "bar",
    gapWidth: 60,
    catFormula: `'GRÁFICAS'!$A$6:$A$${lastDeptRow}`,
    valFormula: `'GRÁFICAS'!$B$6:$B$${lastDeptRow}`,
    categories: chartDeptLabels,
    values: chartDeptQuoted,
  });
  const chart2Xml = buildBarChartXml({
    titleBase: "Vendido por departamento",
    barDir: "bar",
    gapWidth: 60,
    catFormula: `'GRÁFICAS'!$A$6:$A$${lastDeptRow}`,
    valFormula: `'GRÁFICAS'!$C$6:$C$${lastDeptRow}`,
    categories: chartDeptLabels,
    values: chartDeptSold,
  });
  const chart3Xml = buildBarChartXml({
    titleBase: "Cotizado acumulado por corte",
    barDir: "col",
    gapWidth: 220,
    catFormula: `'GRÁFICAS'!$A$${evoPrevRow}:$A$${evoCurrRow}`,
    valFormula: `'GRÁFICAS'!$B$${evoPrevRow}:$B$${evoCurrRow}`,
    categories: [prevDateDMY, asOfDMY],
    values: [prevTotals.total, currTotals.total],
  });
  const chart4Xml = buildBarChartXml({
    titleBase: "Vendido acumulado por corte",
    barDir: "col",
    gapWidth: 220,
    catFormula: `'GRÁFICAS'!$A$${evoPrevRow}:$A$${evoCurrRow}`,
    valFormula: `'GRÁFICAS'!$C$${evoPrevRow}:$C$${evoCurrRow}`,
    categories: [prevDateDMY, asOfDMY],
    values: [prevTotals.soldTotal, currTotals.soldTotal],
  });

  // ── SECCIÓN 2 · CAMBIOS ──
  const CAMBIOS_COLS = [16, 18, 52, 28, 20, 20, 20, 20, 20];
  const CAMBIOS_HEAD = [
    "NO. COTIZACIÓN",
    "DEPARTAMENTO",
    "CLIENTE",
    "QUÉ CAMBIÓ",
    "ESTATUS ANTERIOR",
    "ESTATUS ACTUAL",
    "TOTAL ANTERIOR",
    "TOTAL ACTUAL",
    "DIFERENCIA",
  ];
  const cambiosRows: string[] = [
    `<row r="1" ht="24" customHeight="1">${cellStr("A1", 1, "LEBAREF SERVICIO DE MANTENIMIENTO GENERAL")}</row>`,
    `<row r="2" ht="19" customHeight="1">${cellStr(
      "A2",
      2,
      `SECCIÓN 2 · CAMBIOS DEL ${prevDateDMY} AL ${asOfDMY} (${changes.length})`
    )}</row>`,
    `<row r="3" ht="16" customHeight="1">${cellStr(
      "A3",
      3,
      "Cotizaciones nuevas, modificadas o que ya no están en el CRM, de cualquier fecha | Moneda: MXN"
    )}</row>`,
    `<row r="4" ht="8" customHeight="1"></row>`,
    `<row r="5" ht="28" customHeight="1">${CAMBIOS_HEAD.map((h, i) =>
      cellStr(cellRef(i, 5), 4, h)
    ).join("")}</row>`,
  ];

  if (changes.length === 0) {
    cambiosRows.push(
      `<row r="6" ht="21" customHeight="1">` +
        cellStr("A6", 5, "—") +
        cellStr("B6", 7, "") +
        cellStr("C6", 7, "SIN CAMBIOS REGISTRADOS CONTRA EL CORTE ANTERIOR") +
        cellStr("D6", 7, "") +
        cellStr("E6", 6, "—") +
        cellStr("F6", 6, "—") +
        cellEmptyNum("G6", 19) +
        cellEmptyNum("H6", 19) +
        cellNum("I6", 19, 0) +
        `</row>`
    );
    cambiosRows.push(
      `<row r="7" ht="25" customHeight="1">` +
        cellStr("A7", 15, "TOTAL") +
        cellEmptyNum("B7", 16) +
        cellEmptyNum("C7", 16) +
        cellEmptyNum("D7", 16) +
        cellEmptyNum("E7", 16) +
        cellEmptyNum("F7", 17) +
        cellNum("G7", 22, 0) +
        cellNum("H7", 22, 0) +
        cellNum("I7", 22, 0) +
        `</row>`
    );
    sheetEntries.push({
      name: "CAMBIOS",
      xml: buildWorksheetXml({
        tabColorRgb: "000969DA",
        dimensionRef: "A1:I7",
        colsWidths: CAMBIOS_COLS,
        rowsXml: cambiosRows,
        merges: ["A1:I1", "A2:I2", "A3:I3", "A7:F7"],
      }),
    });
  } else {
    let sumPrev = 0;
    let sumCurr = 0;
    let sumDiff = 0;
    changes.forEach((ch, idx) => {
      const r = 6 + idx;
      const isZebra = idx % 2 === 1;
      const sKey = isZebra ? 10 : 5;
      const sTxt = isZebra ? 12 : 7;
      const sCnt = isZebra ? 11 : 6;
      const sCur = isZebra ? 20 : 19;
      if (ch.prevTotal !== null) sumPrev = money(sumPrev + ch.prevTotal);
      if (ch.currTotal !== null) sumCurr = money(sumCurr + ch.currTotal);
      sumDiff = money(sumDiff + ch.diff);
      cambiosRows.push(
        `<row r="${r}" ht="21" customHeight="1">` +
          cellStr(`A${r}`, sKey, ch.quoteNumber) +
          cellStr(`B${r}`, sTxt, ch.department) +
          cellStr(`C${r}`, sTxt, ch.clientName) +
          cellStr(`D${r}`, sTxt, ch.changeLabel) +
          cellStr(`E${r}`, sCnt, ch.prevStatus) +
          cellStr(`F${r}`, sCnt, ch.currStatus) +
          (ch.prevTotal === null ? cellEmptyNum(`G${r}`, sCur) : cellNum(`G${r}`, sCur, ch.prevTotal)) +
          (ch.currTotal === null ? cellEmptyNum(`H${r}`, sCur) : cellNum(`H${r}`, sCur, ch.currTotal)) +
          cellFormula(`I${r}`, sCur, `H${r}-G${r}`, ch.diff) +
          `</row>`
      );
    });
    const lastChRow = 5 + changes.length;
    const totChRow = lastChRow + 1;
    cambiosRows.push(
      `<row r="${totChRow}" ht="25" customHeight="1">` +
        cellStr(`A${totChRow}`, 15, "TOTAL") +
        cellEmptyNum(`B${totChRow}`, 16) +
        cellEmptyNum(`C${totChRow}`, 16) +
        cellEmptyNum(`D${totChRow}`, 16) +
        cellEmptyNum(`E${totChRow}`, 16) +
        cellEmptyNum(`F${totChRow}`, 17) +
        cellFormula(`G${totChRow}`, 22, `SUM(G6:G${lastChRow})`, sumPrev) +
        cellFormula(`H${totChRow}`, 22, `SUM(H6:H${lastChRow})`, sumCurr) +
        cellFormula(`I${totChRow}`, 22, `SUM(I6:I${lastChRow})`, sumDiff) +
        `</row>`
    );
    sheetEntries.push({
      name: "CAMBIOS",
      xml: buildWorksheetXml({
        tabColorRgb: "000969DA",
        dimensionRef: `A1:I${totChRow}`,
        colsWidths: CAMBIOS_COLS,
        rowsXml: cambiosRows,
        merges: ["A1:I1", "A2:I2", "A3:I3", `A${totChRow}:F${totChRow}`],
        autoFilterRef: `A5:I${lastChRow}`,
      }),
    });
  }

  // ── SECCIÓN 2 · POR ATENDER ──
  const PA_COLS = [16, 18, 36, 48, 14, 14, 10, 20, 90];
  const PA_HEAD = [
    "NO. COTIZACIÓN",
    "DEPARTAMENTO",
    "RESPONSABLE",
    "CLIENTE",
    "ESTATUS",
    "FECHA COT.",
    "DÍAS",
    "TOTAL CON IVA",
    "TRABAJOS",
  ];
  const paRows: string[] = [
    `<row r="1" ht="24" customHeight="1">${cellStr("A1", 1, "LEBAREF SERVICIO DE MANTENIMIENTO GENERAL")}</row>`,
    `<row r="2" ht="19" customHeight="1">${cellStr(
      "A2",
      2,
      `SECCIÓN 2 · COTIZACIONES POR ATENDER AL ${asOfDMY} (${porAtender.length})`
    )}</row>`,
    `<row r="3" ht="16" customHeight="1">${cellStr(
      "A3",
      3,
      "Enviadas con 15 días o más sin respuesta registrada y borradores con 30 días o más | Días desde la fecha de la cotización | De mayor a menor importe | MXN"
    )}</row>`,
    `<row r="4" ht="8" customHeight="1"></row>`,
    `<row r="5" ht="28" customHeight="1">${PA_HEAD.map((h, i) =>
      cellStr(cellRef(i, 5), 4, h)
    ).join("")}</row>`,
  ];

  if (porAtender.length === 0) {
    paRows.push(
      `<row r="6" ht="21" customHeight="1">` +
        cellStr("A6", 5, "—") +
        cellStr("B6", 7, "") +
        cellStr("C6", 7, "") +
        cellStr("D6", 7, "SIN COTIZACIONES PENDIENTES POR ATENDER") +
        cellStr("E6", 6, "—") +
        cellStr("F6", 6, "") +
        cellNum("G6", 6, 0) +
        cellNum("H6", 19, 0) +
        cellStr("I6", 7, "") +
        `</row>`
    );
    paRows.push(
      `<row r="7" ht="25" customHeight="1">` +
        cellStr("A7", 15, "TOTAL") +
        cellEmptyNum("B7", 16) +
        cellEmptyNum("C7", 16) +
        cellEmptyNum("D7", 16) +
        cellEmptyNum("E7", 16) +
        cellEmptyNum("F7", 16) +
        cellEmptyNum("G7", 17) +
        cellNum("H7", 22, 0) +
        cellEmptyNum("I7", 21) +
        `</row>`
    );
    sheetEntries.push({
      name: "POR ATENDER",
      xml: buildWorksheetXml({
        tabColorRgb: "000969DA",
        dimensionRef: "A1:I7",
        colsWidths: PA_COLS,
        rowsXml: paRows,
        merges: ["A1:I1", "A2:I2", "A3:I3", "A7:G7"],
      }),
    });
  } else {
    let sumPA = 0;
    porAtender.forEach((pa, idx) => {
      const r = 6 + idx;
      const isZebra = idx % 2 === 1;
      const sKey = isZebra ? 10 : 5;
      const sTxt = isZebra ? 12 : 7;
      const sCnt = isZebra ? 11 : 6;
      const sCur = isZebra ? 20 : 19;
      sumPA = money(sumPA + pa.total);
      paRows.push(
        `<row r="${r}" ht="21" customHeight="1">` +
          cellStr(`A${r}`, sKey, pa.quoteNumber) +
          cellStr(`B${r}`, sTxt, pa.department) +
          cellStr(`C${r}`, sTxt, pa.responsable) +
          cellStr(`D${r}`, sTxt, pa.clientName) +
          cellStr(`E${r}`, sCnt, pa.status) +
          cellStr(`F${r}`, sCnt, pa.dateYMD) +
          cellNum(`G${r}`, sCnt, pa.days) +
          cellNum(`H${r}`, sCur, pa.total) +
          cellStr(`I${r}`, sTxt, pa.summary) +
          `</row>`
      );
    });
    const lastPaRow = 5 + porAtender.length;
    const totPaRow = lastPaRow + 1;
    paRows.push(
      `<row r="${totPaRow}" ht="25" customHeight="1">` +
        cellStr(`A${totPaRow}`, 15, "TOTAL") +
        cellEmptyNum(`B${totPaRow}`, 16) +
        cellEmptyNum(`C${totPaRow}`, 16) +
        cellEmptyNum(`D${totPaRow}`, 16) +
        cellEmptyNum(`E${totPaRow}`, 16) +
        cellEmptyNum(`F${totPaRow}`, 16) +
        cellEmptyNum(`G${totPaRow}`, 17) +
        cellFormula(`H${totPaRow}`, 22, `SUBTOTAL(9,H6:H${lastPaRow})`, sumPA) +
        cellEmptyNum(`I${totPaRow}`, 21) +
        `</row>`
    );
    sheetEntries.push({
      name: "POR ATENDER",
      xml: buildWorksheetXml({
        tabColorRgb: "000969DA",
        dimensionRef: `A1:I${totPaRow}`,
        colsWidths: PA_COLS,
        rowsXml: paRows,
        merges: ["A1:I1", "A2:I2", "A3:I3", `A${totPaRow}:G${totPaRow}`],
        autoFilterRef: `A5:I${lastPaRow}`,
      }),
    });
  }

  // 6. Ensamblar paquete OOXML (.xlsx) con fflate
  const nowIsoUtc = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const stylesRelId = `rId${sheetEntries.length + 1}`;
  const themeRelId = `rId${sheetEntries.length + 2}`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    sheetEntries
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join("") +
    `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` +
    `<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>` +
    `<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>` +
    `<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>` +
    `<Override PartName="/xl/charts/chart4.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml" Id="rId1"/>` +
    `<Relationship Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml" Id="rId2"/>` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml" Id="rId3"/>` +
    `</Relationships>`;

  const coreXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties">` +
    `<dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">CRM LEBAREF</dc:creator>` +
    `<dcterms:created xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="dcterms:W3CDTF">${nowIsoUtc}</dcterms:created>` +
    `<dcterms:modified xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="dcterms:W3CDTF">${nowIsoUtc}</dcterms:modified>` +
    `</cp:coreProperties>`;

  const appXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
    `<Application>Microsoft Excel Compatible / LEBAREF CRM</Application><AppVersion>16.0</AppVersion>` +
    `</Properties>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<workbookPr/><workbookProtection/>` +
    `<bookViews><workbookView visibility="visible" minimized="0" showHorizontalScroll="1" showVerticalScroll="1" showSheetTabs="1" tabRatio="600" firstSheet="0" activeTab="0" autoFilterDateGrouping="1"/></bookViews>` +
    `<sheets>` +
    sheetEntries
      .map(
        (s, i) =>
          `<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="${escXml(
            s.name
          )}" sheetId="${i + 1}" state="visible" r:id="rId${i + 1}"/>`
      )
      .join("") +
    `</sheets>` +
    `<calcPr calcId="124519" fullCalcOnLoad="1"/>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    sheetEntries
      .map(
        (_, i) =>
          `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet${
            i + 1
          }.xml" Id="rId${i + 1}"/>`
      )
      .join("") +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml" Id="${stylesRelId}"/>` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml" Id="${themeRelId}"/>` +
    `</Relationships>`;

  const graficasSheetRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="/xl/drawings/drawing1.xml" Id="rId1"/>` +
    `</Relationships>`;

  const drawingRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="/xl/charts/chart1.xml" Id="rId1"/>` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="/xl/charts/chart2.xml" Id="rId2"/>` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="/xl/charts/chart3.xml" Id="rId3"/>` +
    `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="/xl/charts/chart4.xml" Id="rId4"/>` +
    `</Relationships>`;

  const zipFiles: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypesXml),
    "_rels/.rels": strToU8(rootRelsXml),
    "docProps/core.xml": strToU8(coreXml),
    "docProps/app.xml": strToU8(appXml),
    "xl/workbook.xml": strToU8(workbookXml),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
    "xl/styles.xml": strToU8(STYLES_XML),
    "xl/theme/theme1.xml": strToU8(THEME_XML),
    [`xl/worksheets/_rels/sheet${graficasSheetIndex1}.xml.rels`]: strToU8(graficasSheetRelsXml),
    "xl/drawings/drawing1.xml": strToU8(DRAWING_XML),
    "xl/drawings/_rels/drawing1.xml.rels": strToU8(drawingRelsXml),
    "xl/charts/chart1.xml": strToU8(chart1Xml),
    "xl/charts/chart2.xml": strToU8(chart2Xml),
    "xl/charts/chart3.xml": strToU8(chart3Xml),
    "xl/charts/chart4.xml": strToU8(chart4Xml),
  };

  sheetEntries.forEach((s, i) => {
    zipFiles[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(s.xml);
  });

  const bytes = zipSync(zipFiles, { level: 6 });
  const fileName = buildFileName(isAdmin, options.range, options.selectedClient, asOfDate);

  return {
    bytes,
    fileName,
    sheetNames: sheetEntries.map((s) => s.name),
    snapshot: currentSnapshot,
  };
}

// ─── Compatibilidad con llamadas existentes ──────────────────────────────────

export function buildQuotesReportWorkbook(
  quotes: Quote[],
  isAdmin: boolean,
  range?: QuotesReportRange,
  selectedClient?: string | null,
  extraOptions?: Omit<QuotesReportOptions, "isAdmin" | "range" | "selectedClient">
) {
  const { bytes, fileName } = buildQuotesReportXlsxBytes(quotes, {
    ...extraOptions,
    isAdmin,
    range,
    selectedClient,
  });
  const workbook = XLSX.read(bytes, { type: "array", cellFormula: true });
  return { workbook, fileName };
}

export function triggerXlsxBytesDownload(bytes: Uint8Array, fileName: string): void {
  if (typeof window === "undefined") return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Descarga el reporte corporativo de cotizaciones en formato OOXML (.xlsx) con
 * pestañas por departamento, ACUMULADO, GRÁFICAS nativas, CAMBIOS y POR ATENDER.
 * Aplica aislamiento estricto por permisos (admin: consolidado; usuario: solo lo suyo).
 */
export function downloadQuotesReportExcel(
  quotes: Quote[],
  isAdmin: boolean,
  range?: QuotesReportRange,
  selectedClient?: string | null,
  extraOptions?: Omit<QuotesReportOptions, "isAdmin" | "range" | "selectedClient">
) {
  const asOfDate = toMidnight(
    extraOptions?.asOfDate ?? (range?.to ? new Date(range.to) : new Date())
  );
  const todayIso = formatDateISO(asOfDate);
  const isUnfilteredPortfolio =
    !range?.from &&
    !selectedClient &&
    (!extraOptions?.statusFilter || extraOptions.statusFilter === "ALL");

  const storageKey = getSnapshotStorageKey(isAdmin, extraOptions?.currentUserUid);
  const storedPrev =
    extraOptions?.previousSnapshot !== undefined
      ? extraOptions.previousSnapshot
      : isUnfilteredPortfolio
      ? readLocalSnapshotForComparison(storageKey, todayIso)
      : null;

  const { bytes, fileName, snapshot } = buildQuotesReportXlsxBytes(quotes, {
    ...extraOptions,
    isAdmin,
    range,
    selectedClient,
    previousSnapshot: storedPrev,
  });

  if (isUnfilteredPortfolio) {
    saveLocalSnapshot(storageKey, snapshot);
  }

  triggerXlsxBytesDownload(bytes, fileName);
}
