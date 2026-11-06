import type { CellHookData } from "jspdf-autotable";

/**
 * Justificado de texto para celdas de jspdf-autotable.
 *
 * El `halign: 'justify'` nativo de autotable estira TODAS las líneas, incluidas
 * las que terminan por un salto de línea explícito (listas, viñetas, última
 * línea de cada párrafo), lo que produce espacios enormes entre palabras.
 *
 * Estos hooks reemplazan el dibujo del texto SOLO en celdas marcadas con
 * `halign: 'justify'` y justifican únicamente las líneas que fueron cortadas
 * por ajuste automático. La última línea de cada párrafo queda alineada a la
 * izquierda, igual que en un procesador de texto.
 *
 * Uso: agregar `...justifyHooks` a las opciones de `autoTable(...)` y marcar las
 * celdas de texto largo con `styles: { halign: 'justify' }`.
 */

const STASH_KEY = "__justifiedLines";
// Mismas constantes que usa jspdf-autotable al dibujar texto (alineación superior).
const PHYSICAL_LINE_HEIGHT = 1.15;

type CellWithStash = CellHookData["cell"] & { [STASH_KEY]?: string[] };

function shouldHandle(cell: CellHookData["cell"]): boolean {
  const valign = cell.styles.valign ?? "top";
  return cell.styles.halign === "justify" && valign === "top" && Array.isArray(cell.text) && cell.text.length > 0;
}

function willDrawCell(data: CellHookData) {
  const cell = data.cell as CellWithStash;
  if (!shouldHandle(cell)) return;
  // Guardamos las líneas ya calculadas por autotable (respeta cortes de página)
  // y vaciamos el texto para que autotable solo dibuje el fondo/bordes.
  cell[STASH_KEY] = cell.text;
  cell.text = [];
}

function didDrawCell(data: CellHookData) {
  const cell = data.cell as CellWithStash;
  const lines = cell[STASH_KEY];
  if (!lines) return;
  delete cell[STASH_KEY];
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

  lines.forEach((rawLine, i) => {
    const line = rawLine.replace(/\s+$/, "");
    const words = line.trim().split(/\s+/).filter(Boolean);
    const next = lines[i + 1];

    // Una línea se justifica solo si fue cortada por ajuste automático, es decir,
    // si la primera palabra de la siguiente línea NO cabía en esta.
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
      // Seguridad: si el espaciado resultante fuera menor al normal, no justificar.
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

export const justifyHooks = { willDrawCell, didDrawCell };
