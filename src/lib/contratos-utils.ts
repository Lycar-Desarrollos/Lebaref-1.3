/**
 * Utilidades puras del Módulo de Contratos Corporativos (Familia 16 CTR — Estándar v0.1).
 * Cero dependencias de React o Firebase (ejecutable en Node, Browser y tests).
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { LOGO_BASE64 } from "./logo-base64";
import {
  dibujarCode128EnPdf,
  type EmpresaCorporativa,
} from "./codificacion-corporativa";

export type TipoContrato =
  | "PROVEEDOR"
  | "CLIENTE"
  | "ARRENDAMIENTO"
  | "SERVICIO"
  | "MANTENIMIENTO";

export type EstatusContrato =
  | "VIGENTE"
  | "POR_VENCER"
  | "VENCIDO"
  | "BORRADOR"
  | "CANCELADO";

export interface ContratoCorporativo {
  id: string;
  codigoCorporativo: string; // CTR-LBF-2026-00001
  claveNumerica: string; // "1600001"
  empresa: EmpresaCorporativa; // "LBF" | "CLF"
  tipo: TipoContrato;
  titulo: string;
  contraparte: string;
  rfcContraparte: string;
  monto: number;
  moneda: "MXN" | "USD";
  fechaInicio: string; // YYYY-MM-DD
  fechaFin: string; // YYYY-MM-DD
  estatus: EstatusContrato;
  responsable: string;
  renovacionAutomatica: boolean;
  notas: string;
  creadoEn: number;
}

export const TIPOS_CONTRATO: { valor: TipoContrato; etiqueta: string }[] = [
  { valor: "PROVEEDOR", etiqueta: "Proveedor / Suministro" },
  { valor: "CLIENTE", etiqueta: "Cliente / Prestación" },
  { valor: "ARRENDAMIENTO", etiqueta: "Arrendamiento" },
  { valor: "SERVICIO", etiqueta: "Servicio Externo" },
  { valor: "MANTENIMIENTO", etiqueta: "Póliza de Mantenimiento" },
];

/** Calcula el estatus operativo efectivo según fechaFin (alerta POR_VENCER si faltan <= 30 días). */
export function calcularEstadoContrato(
  c: Pick<ContratoCorporativo, "estatus" | "fechaFin">,
  hoyIso?: string
): { estatusEfectivo: EstatusContrato; diasRestantes: number | null } {
  if (c.estatus === "BORRADOR" || c.estatus === "CANCELADO") {
    return { estatusEfectivo: c.estatus, diasRestantes: null };
  }
  const finStr = String(c.fechaFin || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(finStr)) {
    return { estatusEfectivo: c.estatus, diasRestantes: null };
  }
  const baseStr = hoyIso && /^\d{4}-\d{2}-\d{2}$/.test(hoyIso)
    ? hoyIso
    : new Date().toISOString().slice(0, 10);
  const finMs = Date.parse(`${finStr}T00:00:00Z`);
  const baseMs = Date.parse(`${baseStr}T00:00:00Z`);
  const dias = Math.round((finMs - baseMs) / 86_400_000);
  if (dias < 0) return { estatusEfectivo: "VENCIDO", diasRestantes: dias };
  if (dias <= 30) return { estatusEfectivo: "POR_VENCER", diasRestantes: dias };
  return { estatusEfectivo: "VIGENTE", diasRestantes: dias };
}

export function exportarContratosExcel(contratos: ContratoCorporativo[]): void {
  const rows = contratos.map((c) => {
    const est = calcularEstadoContrato(c);
    return {
      "Código CTR": c.codigoCorporativo,
      "Clave Numérica": c.claveNumerica,
      Empresa: c.empresa,
      Tipo: c.tipo,
      Título: c.titulo,
      Contraparte: c.contraparte,
      "RFC Contraparte": c.rfcContraparte || "",
      Monto: Number(c.monto || 0),
      Moneda: c.moneda,
      Inicio: c.fechaInicio,
      Vencimiento: c.fechaFin,
      "Días Restantes": est.diasRestantes ?? "",
      Estatus: est.estatusEfectivo,
      "Renovación Auto.": c.renovacionAutomatica ? "Sí" : "No",
      Responsable: c.responsable || "",
      Notas: c.notas || "",
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Contratos_16_CTR");
  const fecha = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Contratos_LEBAREF_${fecha}.xlsx`);
}

export function generarCaratulaContratoPdf(c: ContratoCorporativo): {
  doc: jsPDF;
  fileName: string;
} {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });
  const est = calcularEstadoContrato(c);
  const pageW = doc.internal.pageSize.getWidth();

  // Encabezado corporativo
  doc.setFillColor(11, 29, 53);
  doc.rect(0, 0, pageW, 28, "F");
  try {
    doc.addImage(LOGO_BASE64, "PNG", 12, 5, 34, 18);
  } catch {
    // Continuar sin logo si no está disponible
  }
  doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(255, 255, 255);
  doc.text("CARÁTULA OFICIAL DE CONTRATO", pageW - 14, 12, { align: "right" });
  doc.setFont("courier", "bold").setFontSize(10).setTextColor(125, 211, 252);
  doc.text(`${c.codigoCorporativo}  ·  ${c.empresa}`, pageW - 14, 19, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(203, 213, 225);
  doc.text(`Familia 16 CTR · Clave numérica: ${c.claveNumerica}`, pageW - 14, 24, { align: "right" });

  // Bloque de barras Code 128B (SIN datos personales sensibles)
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, 34, pageW - 28, 22, 2, 2, "S");
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(15, 23, 42);
  doc.text(c.titulo, 18, 42, { maxWidth: 108 });
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(71, 85, 105);
  doc.text(
    `Tipo: ${TIPOS_CONTRATO.find((t) => t.valor === c.tipo)?.etiqueta || c.tipo}   ·   Estatus: ${est.estatusEfectivo}${
      est.diasRestantes !== null ? ` (${est.diasRestantes} días)` : ""
    }`,
    18,
    50
  );
  dibujarCode128EnPdf(doc, c.codigoCorporativo, pageW - 86, 37.5, 68, 12, true);

  // Tabla de datos generales y vigencia
  const fmtMoney = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: c.moneda || "MXN",
  }).format(Number(c.monto || 0));

  autoTable(doc, {
    startY: 62,
    head: [["Campo", "Detalle Oficial"]],
    body: [
      ["Folio Corporativo (16 CTR)", c.codigoCorporativo],
      ["Clave Numérica (7 dígitos)", c.claveNumerica],
      ["Empresa Emisora / Adscripción", c.empresa === "CLF" ? "CLF" : "LEBAREF (LBF)"],
      ["Contraparte (Razón Social)", c.contraparte || "—"],
      ["RFC Contraparte", c.rfcContraparte || "—"],
      ["Monto Contratado", `${fmtMoney} ${c.moneda}`],
      ["Vigencia", `${c.fechaInicio || "—"} al ${c.fechaFin || "—"}`],
      ["Renovación Automática", c.renovacionAutomatica ? "Sí" : "No"],
      ["Responsable Interno", c.responsable || "—"],
      ["Notas / Alcance", c.notas || "Sin observaciones adicionales."],
    ],
    theme: "grid",
    headStyles: { fillColor: [11, 29, 53], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 66, fillColor: [248, 250, 252] } },
    margin: { left: 14, right: 14 },
  });

  // Firmas
  const ySig = Math.min(((doc as any).lastAutoTable?.finalY || 170) + 32, 240);
  doc.setDrawColor(100, 116, 139);
  doc.line(22, ySig, 92, ySig);
  doc.line(pageW - 92, ySig, pageW - 22, ySig);
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(15, 23, 42);
  doc.text("GERENCIA DE COMPRAS / DIRECCIÓN", 57, ySig + 5, { align: "center" });
  doc.text("CONTRAPARTE / PROVEEDOR", pageW - 57, ySig + 5, { align: "center" });

  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(100, 116, 139);
  doc.text(
    "Estándar Corporativo de Identificación y Codificación v0.1 · Código Code 128B sin datos personales sensibles.",
    pageW / 2,
    doc.internal.pageSize.getHeight() - 10,
    { align: "center" }
  );

  return { doc, fileName: `Caratula_${c.codigoCorporativo}.pdf` };
}
