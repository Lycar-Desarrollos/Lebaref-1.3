import type { CellHookData } from "jspdf-autotable";

/**
 * Protocolo de documentos PDF Lebaref:
 * 1. Convierte TODO el contenido de las celdas a MAYÚSCULAS (`didParseCell`),
 *    antes de que autotable calcule anchos y cortes de línea, para que el ajuste
 *    automático sea exacto aunque el usuario haya escrito en minúsculas.
 * 2. En los cuadros de encabezado/datos (Datos del Cliente, Datos de la Cotización,
 *    Contacto Lebaref, Orden de Trabajo, Orden de Compra, Tickets), dibuja las
 *    etiquetas (ej. EMPRESA:, FECHA:, CIUDAD:, TELÉFONO:, etc.) en NEGRITAS y su
 *    valor en texto normal.
 * 3. Justifica las celdas marcadas con `halign: 'justify'` estirando únicamente
 *    las líneas cortadas por ajuste automático (la última línea de cada párrafo
 *    queda alineada a la izquierda).
 */

const STASH_KEY = "__justifiedLines";
const MODE_KEY = "__drawMode";
const PHYSICAL_LINE_HEIGHT = 1.15;

const BOLD_LABEL_REGEX =
  /^(EMPRESA:|TELÉFONO:|DIRECCIÓN FISCAL:|DIRECCIÓN:|LUGAR DE OBRA:|RFC:|FECHA DE EMISIÓN:|FECHA APROX ENTREGA:|FECHA:|CIUDAD:|TIPO DE SERVICIO:|TIPO DE TRABAJO:|TIPO DE PAGO:|EQUIPO\/LUGAR:|EQUIPO \/ ÁREA:|LUGAR DE EJECUCIÓN:|COTIZACIÓN ORIGEN:|COTIZACIÓN:|DÍAS DE CRÉDITO:|OFICINAS:|CORREO:|RESPONSABLE LEBAREF:|RESPONSABLE:|TÉCNICO ASIGNADO:|NOMBRE:|TIPO:|EQUIPO:|URGENCIA:)(\s*.*)$/;

type DrawMode = "justify" | "labels";
type CellWithStash = CellHookData["cell"] & {
  [STASH_KEY]?: string[];
  [MODE_KEY]?: DrawMode;
};

export function toUpperText(val: unknown): string {
  return String(val ?? "").toLocaleUpperCase("es-MX");
}

function didParseCell(data: CellHookData) {
  const cell = data.cell;
  if (Array.isArray(cell.text)) {
    cell.text = cell.text.map((line) => String(line ?? "").toLocaleUpperCase("es-MX"));
  }
}

function shouldJustify(cell: CellHookData["cell"]): boolean {
  const valign = cell.styles.valign ?? "top";
  return cell.styles.halign === "justify" && valign === "top" && Array.isArray(cell.text) && cell.text.length > 0;
}

function hasBoldLabels(cell: CellHookData["cell"]): boolean {
  if (cell.section !== "body" || cell.styles.fontStyle === "bold") return false;
  return Array.isArray(cell.text) && cell.text.some((line) => BOLD_LABEL_REGEX.test(String(line ?? "")));
}

function willDrawCell(data: CellHookData) {
  const cell = data.cell as CellWithStash;
  if (shouldJustify(cell)) {
    cell[STASH_KEY] = cell.text;
    cell[MODE_KEY] = "justify";
    cell.text = [];
  } else if (hasBoldLabels(cell)) {
    cell[STASH_KEY] = cell.text;
    cell[MODE_KEY] = "labels";
    cell.text = [];
  }
}

function didDrawCell(data: CellHookData) {
  const cell = data.cell as CellWithStash;
  const lines = cell[STASH_KEY];
  const mode = cell[MODE_KEY];
  if (!lines || !mode) return;
  delete cell[STASH_KEY];
  delete cell[MODE_KEY];
  cell.text = lines;

  const doc = data.doc;
  const k = doc.internal.scaleFactor;
  const fontSize = doc.internal.getFontSize() / k;
  const lineHeightFactor = typeof doc.getLineHeightFactor === "function" ? doc.getLineHeightFactor() : PHYSICAL_LINE_HEIGHT;
  const lineHeight = fontSize * lineHeightFactor;
  const maxWidth = cell.width - cell.padding("left") - cell.padding("right");
  const spaceWidth = doc.getTextWidth(" ");

  const x = cell.x + cell.padding("left");
  let y = cell.y + cell.padding("top") + fontSize * (2 - PHYSICAL_LINE_HEIGHT);

  if (mode === "labels") {
    const fontName = cell.styles.font || "helvetica";
    const baseFontStyle = cell.styles.fontStyle || "normal";

    lines.forEach((rawLine) => {
      const line = rawLine.replace(/\s+$/, "");
      if (line) {
        const match = line.match(BOLD_LABEL_REGEX);
        if (match) {
          const label = match[1];
          const rest = match[2] || "";
          if (cell.styles.halign === "center") {
            doc.setFont(fontName, "bold");
            const labelW = doc.getTextWidth(label);
            doc.setFont(fontName, baseFontStyle);
            const restW = rest ? doc.getTextWidth(rest) : 0;
            const startX = cell.x + (cell.width - (labelW + restW)) / 2;
            doc.setFont(fontName, "bold");
            doc.text(label, startX, y);
            if (rest) {
              doc.setFont(fontName, baseFontStyle);
              doc.text(rest, startX + labelW, y);
            }
          } else {
            doc.setFont(fontName, "bold");
            doc.text(label, x, y);
            const labelW = doc.getTextWidth(label);
            doc.setFont(fontName, baseFontStyle);
            if (rest) {
              doc.text(rest, x + labelW, y);
            }
          }
        } else {
          doc.setFont(fontName, baseFontStyle);
          if (cell.styles.halign === "center") {
            const lineW = doc.getTextWidth(line);
            const startX = cell.x + (cell.width - lineW) / 2;
            doc.text(line, startX, y);
          } else {
            doc.text(line, x, y);
          }
        }
      }
      y += lineHeight;
    });

    doc.setFont(fontName, baseFontStyle);
    return;
  }

  lines.forEach((rawLine, i) => {
    const line = rawLine.replace(/\s+$/, "");
    const words = line.trim().split(/\s+/).filter(Boolean);
    const next = lines[i + 1];

    let wrapped = false;
    if (next !== undefined && next.trim() !== "" && words.length > 1) {
      const nextFirstWord = next.trim().split(/\s+/)[0];
      wrapped = doc.getTextWidth(line) + spaceWidth + doc.getTextWidth(nextFirstWord) > maxWidth;
    }

    if (!wrapped) {
      if (line) doc.text(line, x, y);
    } else {
      const leading = line.match(/^\s*/)?.[0] ?? "";
      const startX = x + (leading ? doc.getTextWidth(leading) : 0);
      const available = maxWidth - (startX - x);
      const wordsWidth = words.reduce((sum, w) => sum + doc.getTextWidth(w), 0);
      const gap = (available - wordsWidth) / (words.length - 1);
      if (gap < spaceWidth) {
        doc.text(line, x, y);
      } else {
        let cursorX = startX;
        words.forEach((w) => {
          doc.text(w, cursorX, y);
          cursorX += doc.getTextWidth(w) + gap;
        });
      }
    }
    y += lineHeight;
  });
}

export const justifyHooks = { didParseCell, willDrawCell, didDrawCell };
