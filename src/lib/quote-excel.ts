/**
 * Importación / exportación de partidas de cotización en Excel, con soporte de
 * sub-partidas y protocolo todo en MAYÚSCULAS.
 *
 * Formato (hoja 1):
 *   NO. | DESCRIPCIÓN | UNIDAD | CANTIDAD | PRECIO UNITARIO | IMPORTE
 *   1   | PARTIDA SIMPLE            | PZA | 2 | 100 | 200
 *   2   | PARTIDA CON SUB-PARTIDAS  |     |   |     | 700
 *   2.1 | SUB-PARTIDA A             | KG  | 2 | 350 | 700
 *
 * - Las filas cuyo "No." tiene la forma `N.M` (1.1, 2.3, …) se agregan como
 *   sub-partidas de la última partida principal.
 * - La columna "Importe" y las filas de totales se ignoran al importar.
 * - Compatibilidad: la plantilla anterior (Descripción | Unidad | Cantidad |
 *   Precio Unitario, sin columna "No.") se sigue importando igual que antes.
 */
import type { QuoteItem, QuoteSubItem } from "@/components/admin/quote-manager";

export const EXCEL_HEADERS = ["NO.", "DESCRIPCIÓN", "UNIDAD", "CANTIDAD", "PRECIO UNITARIO", "IMPORTE"];

type Cell = string | number | boolean | null | undefined;

const toUpper = (v: unknown): string => String(v ?? "").toLocaleUpperCase("es-MX");

const normalize = (v: Cell) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.:#°º]/g, "")
    .trim();

/** Convierte "$1,500.50", "1500.5", 1500.5 → 1500.5. Devuelve NaN si no es número. */
export function parseExcelNumber(value: Cell): number {
  if (typeof value === "number") return value;
  if (value === null || value === undefined) return NaN;
  const cleaned = String(value).replace(/[$\s,]/g, "").trim();
  if (cleaned === "") return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;

const itemTotal = (item: QuoteItem) =>
  item.subItems && item.subItems.length > 0
    ? item.subItems.reduce((s, si) => s + (si.quantity || 0) * (si.price || 0), 0)
    : (item.quantity || 0) * (item.price || 0);

/** Filas (array de arrays) para exportar las partidas de una cotización. */
export function buildQuoteItemsRows(items: QuoteItem[]): Cell[][] {
  const rows: Cell[][] = [EXCEL_HEADERS];
  (items || []).forEach((item, index) => {
    const num = String(index + 1);
    const subs = item.subItems || [];
    if (subs.length > 0) {
      rows.push([num, toUpper(item.description || ""), "", "", "", roundMoney(itemTotal(item))]);
      subs.forEach((sub, sIdx) => {
        rows.push([
          `${num}.${sIdx + 1}`,
          toUpper(sub.description || ""),
          toUpper(sub.unidad || "PZA"),
          sub.quantity || 0,
          sub.price || 0,
          roundMoney((sub.quantity || 0) * (sub.price || 0)),
        ]);
      });
    } else {
      rows.push([
        num,
        toUpper(item.description || ""),
        toUpper(item.unidad || "PZA"),
        item.quantity || 0,
        item.price || 0,
        roundMoney(itemTotal(item)),
      ]);
    }
  });
  return rows;
}

export function computeItemsSubtotal(items: QuoteItem[]): number {
  return (items || []).reduce((sum, item) => sum + itemTotal(item), 0);
}

/** Plantilla de ejemplo para importar. */
export function buildTemplateRows(): Cell[][] {
  return [
    ["NO.", "DESCRIPCIÓN", "UNIDAD", "CANTIDAD", "PRECIO UNITARIO"],
    ["1", "EJEMPLO: MANTENIMIENTO DE AIRE ACONDICIONADO SPLIT", "SERVICIO", 1, 1500],
    ["2", "EJEMPLO: INSTALACIÓN DE EQUIPO (PARTIDA CON SUB-PARTIDAS)", "", "", ""],
    ["2.1", "EJEMPLO: REFRIGERANTE R-410A", "KG", 2, 350],
    ["2.2", "EJEMPLO: FILTRO DE AIRE", "PZA", 4, 120],
  ];
}

export type ImportResult = {
  items: QuoteItem[];
  partidas: number;
  subPartidas: number;
  /** Sub-partidas que no tenían partida principal antes y se importaron como partidas. */
  orphanSubs: number;
  skippedRows: number;
};

const isSubNumber = (v: Cell): boolean => {
  if (typeof v === "number") return !Number.isInteger(v);
  return /^\s*\d+\s*[.\-]\s*\d+/.test(String(v ?? ""));
};

/** Interpreta las filas leídas con `sheet_to_json(sheet, { header: 1 })`. */
export function parseQuoteItemsRows(rows: Cell[][]): ImportResult {
  // 1. Localizar encabezado (primeras 10 filas) buscando "Descripción".
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if ((rows[i] || []).some((c) => normalize(c) === "descripcion")) { headerIdx = i; break; }
  }

  let col = { num: -1, desc: 0, unidad: 1, qty: 2, price: 3 }; // formato anterior por defecto
  let dataStart = 1; // formato anterior: primera fila es encabezado
  if (headerIdx >= 0) {
    const header = (rows[headerIdx] || []).map(normalize);
    const find = (...names: string[]) => header.findIndex((h) => names.includes(h));
    col = {
      num: find("no", "num", "numero", "partida", "articulo", "articulo no", "item"),
      desc: find("descripcion"),
      unidad: find("unidad", "unidad de medida", "um"),
      qty: find("cantidad", "cant"),
      price: find("precio unitario", "precio por unidad", "precio", "p unitario", "pu"),
    };
    dataStart = headerIdx + 1;
  }

  const get = (row: Cell[], idx: number): Cell => (idx >= 0 ? row[idx] : undefined);
  const items: QuoteItem[] = [];
  let partidas = 0, subPartidas = 0, orphanSubs = 0, skippedRows = 0;

  rows.slice(dataStart).forEach((row) => {
    row = row || [];
    const description = toUpper(String(get(row, col.desc) ?? "").trim());
    if (!description) {
      // Filas vacías o de totales (Subtotal / IVA / Total) se ignoran.
      if (row.some((c) => String(c ?? "").trim() !== "")) skippedRows++;
      return;
    }
    const unidadRaw = toUpper(String(get(row, col.unidad) ?? "").trim());
    const qty = parseExcelNumber(get(row, col.qty));
    const price = parseExcelNumber(get(row, col.price));

    const isSub = col.num >= 0 && isSubNumber(get(row, col.num));
    if (isSub && items.length > 0) {
      const parent = items[items.length - 1];
      const sub: QuoteSubItem = {
        description,
        unidad: unidadRaw || "PZA",
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        price: Number.isFinite(price) ? price : 0,
      };
      parent.subItems = [...(parent.subItems || []), sub];
      // Una partida con sub-partidas toma su total de ellas.
      parent.quantity = 1;
      parent.price = 0;
      subPartidas++;
      return;
    }
    if (isSub) orphanSubs++;

    items.push({
      description,
      unidad: unidadRaw || "PZA",
      quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
      price: Number.isFinite(price) ? price : 0,
      subItems: [],
    });
    partidas++;
  });

  return { items, partidas, subPartidas, orphanSubs, skippedRows };
}
