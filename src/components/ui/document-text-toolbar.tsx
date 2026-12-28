"use client";

import React from "react";
import {
  AlignJustify,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Sparkles,
  Bold,
  Italic,
  FileText,
  Layers,
  MousePointerClick,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatStandardDocumentText,
  type PdfTextAlign,
  type PdfFontStyle,
} from "@/lib/pdf-text-utils";

export interface ActiveTextFieldTarget {
  id: string;
  label: string;
  getValue: () => string;
  setValue: (val: string) => void;
  getAlign: () => PdfTextAlign;
  setAlign: (align: PdfTextAlign) => void;
  getFontStyle: () => PdfFontStyle;
  setFontStyle: (style: PdfFontStyle) => void;
}

interface GeneralDocumentToolbarProps {
  activeTarget: ActiveTextFieldTarget | null;
  onClearActiveTarget?: () => void;
  globalAlign?: PdfTextAlign;
  onGlobalAlignChange: (align: PdfTextAlign) => void;
  globalFontStyle?: PdfFontStyle;
  onGlobalFontStyleChange?: (style: PdfFontStyle) => void;
  onFormatAllStandard: () => void;
  className?: string;
}

interface DocumentTextToolbarProps {
  value: string;
  onChange: (newValue: string) => void;
  align?: PdfTextAlign;
  onAlignChange?: (newAlign: PdfTextAlign) => void;
  fontStyle?: PdfFontStyle;
  onFontStyleChange?: (newStyle: PdfFontStyle) => void;
  onStandardFormat?: () => void;
  compact?: boolean;
  className?: string;
}

export function getTextAlignClass(align?: PdfTextAlign): string {
  switch (align) {
    case "left":
      return "text-left";
    case "center":
      return "text-center";
    case "right":
      return "text-right";
    case "justify":
    default:
      return "text-justify";
  }
}

export function getFontStyleClass(style?: PdfFontStyle): string {
  switch (style) {
    case "bold":
      return "font-bold";
    case "italic":
      return "italic";
    case "bolditalic":
      return "font-bold italic";
    default:
      return "font-normal";
  }
}

export function DocumentTextToolbar({
  value,
  onChange,
  align = "justify",
  onAlignChange,
  fontStyle = "normal",
  onFontStyleChange,
  onStandardFormat,
  compact = false,
  className,
}: DocumentTextToolbarProps) {
  const currentAlign: PdfTextAlign = align || "justify";
  const currentFontStyle: PdfFontStyle = fontStyle || "normal";

  const handleAddBullet = () => {
    const cur = value || "";
    if (!cur.trim()) {
      onChange("• ");
      return;
    }
    if (cur.endsWith("• ") || cur.endsWith("\n•")) {
      return;
    }
    const endsWithNewline = cur.endsWith("\n");
    onChange(`${cur}${endsWithNewline ? "" : "\n"}• `);
  };

  const handleAddNumbered = () => {
    const cur = value || "";
    if (!cur.trim()) {
      onChange("1. ");
      return;
    }
    if (/\d+\.\s*$/.test(cur)) {
      return;
    }
    const lines = cur.split(/\r\n|\r|\n/);
    let lastNum = 0;
    for (const l of lines) {
      const m = l.trim().match(/^(\d+)[\.\)\-]\s+/);
      if (m) lastNum = Math.max(lastNum, parseInt(m[1], 10));
    }
    const nextNum = lastNum + 1;
    const endsWithNewline = cur.endsWith("\n");
    onChange(`${cur}${endsWithNewline ? "" : "\n"}${nextNum}. `);
  };

  const handleAddScopeTag = (tag: string) => {
    const cur = value || "";
    if (!cur.trim()) {
      onChange(`${tag}: `);
      return;
    }
    if (cur.endsWith(`${tag}: `)) return;
    const endsWithNewline = cur.endsWith("\n");
    onChange(`${cur}${endsWithNewline ? "" : "\n"}${tag}: `);
  };

  const handleStandardFormat = () => {
    if (onStandardFormat) {
      onStandardFormat();
      return;
    }
    const formatted = formatStandardDocumentText(value || "");
    onChange(formatted);
    if (onAlignChange) {
      onAlignChange("justify");
    }
  };

  const toggleBold = () => {
    if (!onFontStyleChange) return;
    if (currentFontStyle === "bold") onFontStyleChange("normal");
    else if (currentFontStyle === "bolditalic") onFontStyleChange("italic");
    else if (currentFontStyle === "italic") onFontStyleChange("bolditalic");
    else onFontStyleChange("bold");
  };

  const toggleItalic = () => {
    if (!onFontStyleChange) return;
    if (currentFontStyle === "italic") onFontStyleChange("normal");
    else if (currentFontStyle === "bolditalic") onFontStyleChange("bold");
    else if (currentFontStyle === "bold") onFontStyleChange("bolditalic");
    else onFontStyleChange("italic");
  };

  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-md border bg-muted/40 px-1.5 py-0.5 text-[11px]",
        className
      )}
    >
      {/* Alineación de texto en el PDF */}
      {onAlignChange && (
        <div className="flex items-center gap-0.5 pr-1 border-r border-border/60">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAlignChange("justify")}
            title="Justificado por defecto en todos los documentos oficiales"
            className={cn(
              "h-7 px-2.5 rounded flex items-center gap-1.5 transition-colors",
              currentAlign === "justify"
                ? "bg-blue-600 text-white font-semibold shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignJustify className="h-3.5 w-3.5" />
            <span>Justificar (Por defecto)</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAlignChange("left")}
            title="Alinear a la izquierda"
            className={cn(
              "h-7 w-7 rounded flex items-center justify-center transition-colors",
              currentAlign === "left"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAlignChange("center")}
            title="Centrar texto"
            className={cn(
              "h-7 w-7 rounded flex items-center justify-center transition-colors",
              currentAlign === "center"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAlignChange("right")}
            title="Alinear a la derecha"
            className={cn(
              "h-7 w-7 rounded flex items-center justify-center transition-colors",
              currentAlign === "right"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <AlignRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Estilo de fuente (Negrita / Cursiva) */}
      {onFontStyleChange && (
        <div className="flex items-center gap-0.5 pr-1 border-r border-border/60">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleBold}
            title="Texto en Negrita en el PDF"
            className={cn(
              "h-7 w-7 rounded flex items-center justify-center transition-colors",
              currentFontStyle === "bold" || currentFontStyle === "bolditalic"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleItalic}
            title="Texto en Cursiva en el PDF"
            className={cn(
              "h-7 w-7 rounded flex items-center justify-center transition-colors",
              currentFontStyle === "italic" || currentFontStyle === "bolditalic"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Estructura estándar rápida: Viñetas, Lista numerada, Alcance */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleAddBullet}
          title="Insertar viñeta estándar (• )"
          className="h-6 px-2 rounded flex items-center gap-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <List className="h-3.5 w-3.5" />
          {!compact && <span>Viñeta</span>}
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleAddNumbered}
          title="Insertar inciso numerado (1. )"
          className="h-6 px-2 rounded flex items-center gap-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <ListOrdered className="h-3.5 w-3.5" />
          <span>1.</span>
        </button>
        {!compact && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleAddScopeTag("INCLUYE")}
            title="Insertar bloque INCLUYE:"
            className="h-6 px-2 rounded flex items-center gap-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Incluye:</span>
          </button>
        )}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleStandardFormat}
          title="Auto-acomodar párrafo, limpiar espacios y justificar con el estándar LEBAREF"
          className="h-6 px-2 rounded flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 font-medium transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{compact ? "Acomodar" : "Acomodar Estándar"}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Barra General de Formato y Acomodo del Documento (ubicada en la parte superior).
 * - Si hay un cuadro de texto activo (partida, sub-partida, comentarios, garantías, etc.),
 *   aplica viñetas, numeración, alineación, negrita/cursiva y acomodo a ese campo sin perder el foco.
 * - Si está en modo "General (Todo el documento)" — o al pulsar "Acomodar Todo" —
 *   aplica la alineación y el acomodo estándar a todas las partidas, sub-partidas y textos del documento.
 */
export function GeneralDocumentToolbar({
  className,
}: GeneralDocumentToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 px-3 py-2 text-xs select-none",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <span className="h-6 px-2.5 rounded bg-blue-600 text-white font-semibold flex items-center gap-1.5 shadow-2xs">
          <AlignJustify className="h-3.5 w-3.5" />
          <span>Justificado Estándar (Por defecto)</span>
        </span>
        <span className="text-muted-foreground">
          El acomodo de párrafos, listas y justificación se aplica automáticamente a todo el documento.
        </span>
      </div>
      <div className="flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400">
        <Sparkles className="h-3.5 w-3.5" />
        <span>Formato Oficial Fijo</span>
      </div>
    </div>
  );
}
