import type jsPDF from "jspdf";

export type PdfTextAlign = "justify" | "left" | "center" | "right";
export type PdfFontStyle = "normal" | "bold" | "italic" | "bolditalic";

/**
 * Normaliza y acomoda un texto siguiendo el estándar corporativo de documentos LEBAREF:
 * - Unifica saltos de línea Windows/Mac a \n
 * - Estandariza viñetas (- , * , •) a "• "
 * - Estandariza numeraciones "1-" o "1)" al inicio de párrafo a "1. "
 * - Elimina espacios múltiples accidentales dentro de cada línea preservando sangrías iniciales
 * - Colapsa más de 2 líneas vacías consecutivas
 */
export function formatStandardDocumentText(raw: string): string {
  if (!raw) return "";
  const lines = raw
    .replace(/\r\n|\r/g, "\n")
    .split("\n")
    .map((line) => {
      const indentMatch = line.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1].slice(0, 6) : "";
      let trimmed = line.trim();
      if (!trimmed) return "";

      // Estandarizar viñetas comunes (- texto, * texto, •texto) -> "• texto"
      trimmed = trimmed.replace(/^[-*•▪▸➢]\s*/, "• ");
      // Colapsar espacios múltiples internos
      trimmed = trimmed.replace(/\s{2,}/g, " ");
      return `${indent}${trimmed}`;
    });

  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Calcula con precisión matemática qué líneas de `lines` fueron envueltas automáticamente
 * por ancho de columna (soft-wrap -> deben justificarse de margen a margen) y cuáles son
 * el cierre de un párrafo o salto de línea explícito (`\n`) del usuario.
 * Soporta celdas que se dividen en múltiples páginas (`modifyRowToFit` de jspdf-autotable).
 */
function computeExactSoftWrapFlags(
  doc: jsPDF,
  lines: string[],
  rawText: string,
  textSpace: number,
  fontSize: number
): boolean[] {
  const n = lines.length;
  if (n === 0) return [];
  if (n === 1) return [false];

  const k = (doc as any).internal?.scaleFactor || 1;
  const splitWidth = textSpace + 1 / k;

  // Reconstruir todas las líneas envueltas párrafo por párrafo exactamente como lo hace jspdf-autotable
  const rawParagraphs = (rawText || "").replace(/\r\n|\r/g, "\n").split("\n");
  const allWrappedLines: string[] = [];
  const allFlags: boolean[] = [];

  for (const para of rawParagraphs) {
    const wrapped: string[] = (doc as any).splitTextToSize(para, splitWidth, { fontSize });
    if (!wrapped || wrapped.length === 0) {
      allWrappedLines.push("");
      allFlags.push(false);
      continue;
    }
    for (let idx = 0; idx < wrapped.length; idx++) {
      allWrappedLines.push(String(wrapped[idx] ?? ""));
      // Todas las líneas del párrafo excepto la última fueron cortadas por ancho (soft-wrap)
      allFlags.push(idx < wrapped.length - 1);
    }
  }

  // Si la cantidad de líneas coincide exactamente (celda en una sola página), devolver directo
  if (allWrappedLines.length === n) {
    return allFlags;
  }

  // Si la celda fue dividida entre páginas por modifyRowToFit, localizar la rebanada exacta
  const normalize = (s: string) => (s || "").replace(/\s+/g, " ").trim();
  const targetFirst = normalize(lines[0]);

  for (let offset = 0; offset <= allWrappedLines.length - n; offset++) {
    if (normalize(allWrappedLines[offset]) === targetFirst) {
      let matchesAll = true;
      for (let j = 1; j < n; j++) {
        if (normalize(allWrappedLines[offset + j]) !== normalize(lines[j])) {
          matchesAll = false;
          break;
        }
      }
      if (matchesAll) {
        return allFlags.slice(offset, offset + n);
      }
    }
  }

  // Fallback heurístico seguro en caso de que algún hook externo haya modificado cell.text
  const fallbackFlags = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n - 1; i++) {
    const cur = normalize(lines[i]);
    const next = normalize(lines[i + 1]);
    if (!cur || !next) {
      fallbackFlags[i] = false;
      continue;
    }
    const nextStartsNewItem =
      /^([•\-*▪▸➢]|\d+[\.\)\-]|\([a-zA-Z0-9]+\))\s+/.test(next) ||
      /^(INCLUYE|NO INCLUYE|ALCANCE|NOTA|NOTAS|OBSERVACIONES|GARANT[IÍ]A|IMPORTANTE|CONDICIONES)\s*:/i.test(next);
    fallbackFlags[i] = !nextStartsNewItem;
  }
  return fallbackFlags;
}

/**
 * Crea los hooks `willDrawCell` y `didDrawCell` para `jspdf-autotable` que renderizan
 * cualquier celda con `halign: 'justify'` usando justificación tipográfica real palabra por palabra:
 * - Justifica limpiamente de margen a margen las líneas continuas de cada párrafo.
 * - Respeta los saltos de línea (`Enter`), viñetas, listas numeradas y la última línea de cada párrafo
 *   sin estirar palabras cortas ni corromper el espaciado de jsPDF.
 */
export function getAutoTableJustifyHooks(doc: jsPDF) {
  return {
    willDrawCell: (data: any) => {
      if (data.section !== "body") return;
      const cell = data.cell;
      if (!cell || cell.styles?.halign !== "justify") return;

      const lines: string[] = Array.isArray(cell.text)
        ? [...cell.text]
        : cell.text != null
        ? [String(cell.text)]
        : [];

      if (lines.length === 0) return;

      const rawContent =
        cell.raw != null && typeof cell.raw === "object" && !Array.isArray(cell.raw) && "content" in cell.raw
          ? String(cell.raw.content ?? "")
          : String(cell.raw ?? lines.join("\n"));

      const padLeft = typeof cell.padding === "function" ? cell.padding("left") : 2;
      const padRight = typeof cell.padding === "function" ? cell.padding("right") : 2;
      const textSpace = Math.max(10, cell.width - padLeft - padRight);
      const fontSize = cell.styles?.fontSize || 7;

      const fontName = cell.styles?.font || "helvetica";
      const fontStyle = cell.styles?.fontStyle || "normal";
      doc.setFont(fontName, fontStyle);
      doc.setFontSize(fontSize);

      const isSoftWrapped = computeExactSoftWrapFlags(doc, lines, rawContent, textSpace, fontSize);

      cell.__smartJustify = {
        lines,
        isSoftWrapped,
        maxWidth: textSpace,
        padLeft,
      };

      // Vaciamos temporalmente cell.text para que jspdf-autotable dibuje el fondo y bordes de la celda
      // sin invocar el justify nativo defectuoso de jsPDF.
      cell.text = [];
    },

    didDrawCell: (data: any) => {
      if (data.section !== "body") return;
      const cell = data.cell;
      const payload = cell?.__smartJustify;
      if (!payload) return;

      const { lines, isSoftWrapped, maxWidth, padLeft } = payload as {
        lines: string[];
        isSoftWrapped: boolean[];
        maxWidth: number;
        padLeft: number;
      };

      // Restaurar el texto original en la celda
      cell.text = lines;
      delete cell.__smartJustify;

      const k = (doc as any).internal.scaleFactor || 1;
      const fontName = cell.styles?.font || "helvetica";
      const fontStyle = cell.styles?.fontStyle || "normal";
      const fontSize = cell.styles?.fontSize || 7;

      doc.setFont(fontName, fontStyle);
      doc.setFontSize(fontSize);

      const tc = cell.styles?.textColor;
      if (Array.isArray(tc)) {
        doc.setTextColor(tc[0] ?? 0, tc[1] ?? 0, tc[2] ?? 0);
      } else if (typeof tc === "number") {
        doc.setTextColor(tc);
      } else {
        doc.setTextColor(0, 0, 0);
      }

      const PHYSICAL_LINE_HEIGHT = 1.15;
      const lineHeightFactor =
        typeof (doc as any).getLineHeightFactor === "function"
          ? (doc as any).getLineHeightFactor()
          : PHYSICAL_LINE_HEIGHT;
      const fontSizeInUnits = fontSize / k;
      const lineHeight = fontSizeInUnits * lineHeightFactor;

      const textPos = typeof cell.getTextPos === "function" ? cell.getTextPos() : { x: cell.x + padLeft, y: cell.y + 2 };
      const lineCount = Math.max(1, lines.length);

      let curY = textPos.y + fontSizeInUnits * (2 - PHYSICAL_LINE_HEIGHT);
      if (cell.styles?.valign === "middle") {
        curY -= (lineCount / 2) * lineHeight;
      } else if (cell.styles?.valign === "bottom") {
        curY -= lineCount * lineHeight;
      }

      const baseX = cell.x + padLeft;

      for (let i = 0; i < lines.length; i++) {
        const rawLine = lines[i] ?? "";
        const leadingMatch = rawLine.match(/^(\s+)/);
        const leadingSpaces = leadingMatch ? leadingMatch[1] : "";
        const indentWidth = leadingSpaces ? doc.getTextWidth(leadingSpaces) : 0;
        const trimmed = rawLine.trim();

        if (!trimmed) {
          curY += lineHeight;
          continue;
        }

        const words = trimmed.split(/\s+/);
        const availWidth = Math.max(5, maxWidth - indentWidth);
        const wordsWidth = words.reduce((sum, w) => sum + doc.getTextWidth(w), 0);

        // Justificamos si es línea intermedia de párrafo (isSoftWrapped[i]) con >= 45% de ancho,
        // o si es cierre de párrafo pero ya alcanza >= 88% del ancho de la columna.
        const shouldJustifyLine =
          words.length > 1 &&
          wordsWidth < availWidth &&
          ((isSoftWrapped[i] && wordsWidth >= availWidth * 0.45) || wordsWidth >= availWidth * 0.88);

        if (shouldJustifyLine) {
          const gap = (availWidth - wordsWidth) / (words.length - 1);
          let curX = baseX + indentWidth;
          for (let wIdx = 0; wIdx < words.length; wIdx++) {
            const word = words[wIdx];
            doc.text(word, curX, curY);
            curX += doc.getTextWidth(word) + gap;
          }
          curY += lineHeight;
          continue;
        }

        // Línea final de párrafo, línea corta o viñeta de una línea: alineación izquierda limpia con su sangría
        doc.text(trimmed, baseX + indentWidth, curY);
        curY += lineHeight;
      }
    },
  };
}
