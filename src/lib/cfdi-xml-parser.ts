// Parser puro para facturas XML CFDI 3.3 y 4.0 + validación fiscal + Contra-Recibo PDF oficial.
// Compatible con navegador y Node.js.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import { dibujarCode128EnPdf, type EmpresaCorporativa } from "@/lib/codificacion-corporativa";

export const RFC_EMPRESA_LEBAREF = "LSM150727IP0";

export type EstatusComprobante = "PENDIENTE" | "VALIDADO" | "PAGADO" | "RECHAZADO";

export interface ConceptoCfdi {
  cantidad: number;
  unidad: string;
  claveProdServ?: string;
  descripcion: string;
  valorUnitario: number;
  importe: number;
}

export interface ComprobanteXml {
  id: string;
  uuid: string;
  serie: string;
  folio: string;
  fecha: string;
  rfcEmisor: string;
  nombreEmisor: string;
  rfcReceptor: string;
  subtotal: number;
  iva: number;
  total: number;
  moneda: string;
  metodoPago: string;
  formaPago: string;
  conceptoResumen: string;
  folioSolicitud?: string;
  folioOc?: string;
  estatus: EstatusComprobante;
  notas?: string;
  archivoNombre?: string;
  creadoPor: string;
  creadoEn: number;
  actualizadoEn: number;
  // Campos enriquecidos (opcionales, 100% retrocompatibles)
  codigoCorporativo?: string; // ej. DOC-LBF-2026-00001
  claveNumerica?: string; // ej. "1200001"
  empresa?: EmpresaCorporativa;
  versionCfdi?: string;
  tipoComprobante?: "I" | "E" | "P" | "MANUAL";
  usoCfdi?: string;
  regimenFiscalEmisor?: string;
  nombreReceptor?: string;
  descuento?: number;
  retencionIsr?: number;
  retencionIva?: number;
  totalRetenciones?: number;
  tipoCambio?: number;
  conceptos?: ConceptoCfdi[];
  supplierId?: string;
  categoria?: string;
  departamento?: string;
  proyecto?: string;
  unidadFlotilla?: string;
  fechaVencimiento?: string;
  fechaPago?: string;
  referenciaPago?: string;
}

export interface ParsedCfdiResult {
  uuid: string;
  serie: string;
  folio: string;
  fecha: string;
  rfcEmisor: string;
  nombreEmisor: string;
  rfcReceptor: string;
  subtotal: number;
  iva: number;
  total: number;
  moneda: string;
  metodoPago: string;
  formaPago: string;
  conceptoResumen: string;
  archivoNombre?: string;
  versionCfdi?: string;
  tipoComprobante?: "I" | "E" | "P" | "MANUAL";
  usoCfdi?: string;
  regimenFiscalEmisor?: string;
  nombreReceptor?: string;
  descuento?: number;
  retencionIsr?: number;
  retencionIva?: number;
  totalRetenciones?: number;
  tipoCambio?: number;
  conceptos?: ConceptoCfdi[];
}

export interface AlertaFiscalComprobante {
  codigo: "RFC_MISMATCH" | "PPD_SIN_REP" | "VENCIDO" | "POR_VENCER" | "DIFERENCIA_OC";
  severidad: "error" | "alerta";
  mensaje: string;
}

export const CATEGORIAS_COMPROBANTE = [
  "Materiales / Refacciones",
  "Combustible / Flotilla",
  "Mantenimiento Vehicular",
  "Servicios / Subcontratos",
  "Herramienta / Equipo",
  "Papelería / Oficina",
  "Viáticos / Alimentos",
  "Otros",
];

export const USOS_CFDI_COMUNES: Array<{ codigo: string; label: string }> = [
  { codigo: "G03", label: "G03 - Gastos en general" },
  { codigo: "G01", label: "G01 - Adquisición de mercancías" },
  { codigo: "I04", label: "I04 - Equipo de cómputo y accesorios" },
  { codigo: "I03", label: "I03 - Equipo de transporte" },
  { codigo: "I08", label: "I08 - Otra maquinaria y equipo" },
  { codigo: "CP01", label: "CP01 - Pagos" },
  { codigo: "S01", label: "S01 - Sin efectos fiscales" },
];

export const FORMAS_PAGO_SAT: Array<{ codigo: string; label: string }> = [
  { codigo: "03", label: "03 - Transferencia electrónica" },
  { codigo: "01", label: "01 - Efectivo" },
  { codigo: "02", label: "02 - Cheque nominativo" },
  { codigo: "04", label: "04 - Tarjeta de crédito" },
  { codigo: "28", label: "28 - Tarjeta de débito" },
  { codigo: "99", label: "99 - Por definir (PPD)" },
];

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function attrFromTag(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i");
  const m = re.exec(tag);
  if (m) return decodeXmlEntities(m[1].trim());
  const reSingle = new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i");
  const m2 = reSingle.exec(tag);
  return m2 ? decodeXmlEntities(m2[1].trim()) : "";
}

function firstTag(xml: string, localName: string): string {
  const re = new RegExp(`<(?:[\\w-]+:)?${localName}\\b([^>]*)>`, "i");
  const m = re.exec(xml);
  return m ? m[0] : "";
}

function parseNum(v: string): number {
  const n = Number((v || "").replace(/[,$\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function normalizeTipoComp(raw: string): "I" | "E" | "P" | "MANUAL" {
  const u = (raw || "").trim().toUpperCase();
  if (u === "I" || u === "E" || u === "P") return u;
  return "I";
}

/**
 * Extrae campos principales y conceptos de un XML CFDI 3.3 o 4.0.
 * Lanza Error descriptivo si el archivo no parece ser un comprobante válido.
 */
export function parseCfdiXml(xmlText: string, archivoNombre?: string): ParsedCfdiResult {
  const raw = String(xmlText || "").trim();
  if (!raw || !raw.includes("<")) {
    throw new Error("El archivo no contiene XML válido.");
  }

  // Usar DOMParser si está disponible en navegador; regex segura en Node.js
  if (typeof DOMParser !== "undefined") {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, "application/xml");
    if (doc.querySelector("parsererror")) {
      throw new Error("XML mal formado o dañado.");
    }
    const byLocal = (name: string): Element[] => {
      const target = name.toLowerCase();
      return Array.from(doc.getElementsByTagName("*")).filter(
        (el) => (el.localName || el.nodeName.split(":").pop() || "").toLowerCase() === target
      );
    };
    const getAttr = (el: Element | undefined, names: string[]): string => {
      if (!el) return "";
      for (const n of names) {
        const val = el.getAttribute(n);
        if (val !== null && val !== undefined && val !== "") return val.trim();
      }
      return "";
    };

    const comp = byLocal("Comprobante")[0];
    if (!comp) {
      throw new Error("El XML no contiene un nodo <cfdi:Comprobante>.");
    }
    const emisor = byLocal("Emisor")[0];
    const receptor = byLocal("Receptor")[0];
    const timbre = byLocal("TimbreFiscalDigital")[0];
    const impuestosNodes = byLocal("Impuestos");
    const impuestosComprobante =
      impuestosNodes.find((el) => (el.parentElement?.localName || "").toLowerCase() === "comprobante") ||
      impuestosNodes[impuestosNodes.length - 1];
    const conceptoEls = byLocal("Concepto");

    const rfcEmisor = getAttr(emisor, ["Rfc", "rfc"]);
    const nombreEmisor = getAttr(emisor, ["Nombre", "nombre"]);
    const total = parseNum(getAttr(comp, ["Total", "total"]));
    if (!rfcEmisor && !nombreEmisor) {
      throw new Error("El CFDI no contiene datos de Emisor (RFC / Nombre).");
    }
    if (!(total > 0)) {
      throw new Error("El CFDI no contiene un Total numérico mayor a 0.");
    }

    const subtotal = parseNum(getAttr(comp, ["SubTotal", "subTotal", "subtotal"]));
    const descuento = parseNum(getAttr(comp, ["Descuento", "descuento"]));
    const tipoCambioRaw = parseNum(getAttr(comp, ["TipoCambio", "tipoCambio"]));

    let iva = parseNum(
      getAttr(impuestosComprobante, ["TotalImpuestosTrasladados", "totalImpuestosTrasladados"])
    );
    let totalRetenciones = parseNum(
      getAttr(impuestosComprobante, ["TotalImpuestosRetenidos", "totalImpuestosRetenidos"])
    );
    let retencionIsr = 0;
    let retencionIva = 0;

    if (impuestosComprobante) {
      const retNodes = Array.from(impuestosComprobante.getElementsByTagName("*")).filter(
        (el) => (el.localName || el.nodeName.split(":").pop() || "").toLowerCase() === "retencion"
      );
      for (const r of retNodes) {
        const impCode = getAttr(r, ["Impuesto", "impuesto"]);
        const impVal = parseNum(getAttr(r, ["Importe", "importe"]));
        if (impCode === "001" || impCode.toUpperCase() === "ISR") retencionIsr += impVal;
        if (impCode === "002" || impCode.toUpperCase() === "IVA") retencionIva += impVal;
      }
      if (!totalRetenciones && (retencionIsr > 0 || retencionIva > 0)) {
        totalRetenciones = Number((retencionIsr + retencionIva).toFixed(2));
      }
    }

    if (!iva && total > subtotal - descuento && subtotal > 0) {
      iva = Number(Math.max(0, total - (subtotal - descuento) + totalRetenciones).toFixed(2));
    }

    const conceptos: ConceptoCfdi[] = conceptoEls.map((el) => {
      const cantidad = parseNum(getAttr(el, ["Cantidad", "cantidad"])) || 1;
      const valorUnitario = parseNum(getAttr(el, ["ValorUnitario", "valorUnitario"]));
      const importe =
        parseNum(getAttr(el, ["Importe", "importe"])) || Number((cantidad * valorUnitario).toFixed(2));
      return {
        cantidad,
        unidad: getAttr(el, ["Unidad", "unidad", "ClaveUnidad"]) || "PZA",
        claveProdServ: getAttr(el, ["ClaveProdServ", "claveProdServ"]),
        descripcion: getAttr(el, ["Descripcion", "descripcion"]),
        valorUnitario,
        importe,
      };
    });

    const primerConcepto = conceptos[0]?.descripcion || "";
    const conceptoResumen =
      conceptos.length > 1 && primerConcepto
        ? `${primerConcepto} (+${conceptos.length - 1} concepto${conceptos.length - 1 === 1 ? "" : "s"})`
        : primerConcepto;

    const fechaRaw = getAttr(comp, ["Fecha", "fecha"]);

    return {
      uuid: getAttr(timbre, ["UUID", "uuid"]).toUpperCase(),
      serie: getAttr(comp, ["Serie", "serie"]),
      folio: getAttr(comp, ["Folio", "folio"]),
      fecha: fechaRaw ? fechaRaw.slice(0, 10) : new Date().toISOString().slice(0, 10),
      rfcEmisor: rfcEmisor.toUpperCase(),
      nombreEmisor: nombreEmisor || rfcEmisor.toUpperCase(),
      rfcReceptor: getAttr(receptor, ["Rfc", "rfc"]).toUpperCase(),
      nombreReceptor: getAttr(receptor, ["Nombre", "nombre"]),
      usoCfdi: getAttr(receptor, ["UsoCFDI", "usoCFDI"]).toUpperCase(),
      regimenFiscalEmisor: getAttr(emisor, ["RegimenFiscal", "regimenFiscal"]),
      versionCfdi: getAttr(comp, ["Version", "version"]) || "4.0",
      tipoComprobante: normalizeTipoComp(getAttr(comp, ["TipoDeComprobante", "tipoDeComprobante"])),
      subtotal,
      descuento,
      iva,
      retencionIsr: Number(retencionIsr.toFixed(2)),
      retencionIva: Number(retencionIva.toFixed(2)),
      totalRetenciones: Number(totalRetenciones.toFixed(2)),
      total,
      moneda: (getAttr(comp, ["Moneda", "moneda"]) || "MXN").toUpperCase(),
      tipoCambio: tipoCambioRaw > 0 ? tipoCambioRaw : 1,
      metodoPago: getAttr(comp, ["MetodoPago", "metodoDePago"]).toUpperCase(),
      formaPago: getAttr(comp, ["FormaPago", "formaDePago"]),
      conceptoResumen,
      conceptos,
      archivoNombre,
    };
  }

  // Fallback para Node.js (tests automatizados)
  const compTag = firstTag(raw, "Comprobante");
  if (!compTag) {
    throw new Error("El XML no contiene un nodo <cfdi:Comprobante>.");
  }
  const emisorTag = firstTag(raw, "Emisor");
  const receptorTag = firstTag(raw, "Receptor");
  const timbreTag = firstTag(raw, "TimbreFiscalDigital");
  const conceptoMatches = Array.from(raw.matchAll(/<(?:[\w-]+:)?Concepto\b[^>]*>/gi)).map((m) => m[0]);

  const rfcEmisor = attrFromTag(emisorTag, "Rfc");
  const nombreEmisor = attrFromTag(emisorTag, "Nombre");
  const total = parseNum(attrFromTag(compTag, "Total"));
  if (!rfcEmisor && !nombreEmisor) {
    throw new Error("El CFDI no contiene datos de Emisor (RFC / Nombre).");
  }
  if (!(total > 0)) {
    throw new Error("El CFDI no contiene un Total numérico mayor a 0.");
  }

  const subtotal = parseNum(attrFromTag(compTag, "SubTotal"));
  const descuento = parseNum(attrFromTag(compTag, "Descuento"));
  const tipoCambioRaw = parseNum(attrFromTag(compTag, "TipoCambio"));

  const impMatches = Array.from(
    raw.matchAll(/<(?:[\w-]+:)?Impuestos\b[^>]*TotalImpuestosTrasladados="([^"]+)"[^>]*>/gi)
  );
  let iva = impMatches.length > 0 ? parseNum(impMatches[impMatches.length - 1][1]) : 0;

  const retTotalMatches = Array.from(
    raw.matchAll(/<(?:[\w-]+:)?Impuestos\b[^>]*TotalImpuestosRetenidos="([^"]+)"[^>]*>/gi)
  );
  let totalRetenciones =
    retTotalMatches.length > 0 ? parseNum(retTotalMatches[retTotalMatches.length - 1][1]) : 0;

  // Extraer retenciones del bloque de Impuestos a nivel Comprobante (último bloque <cfdi:Retenciones>)
  let retencionIsr = 0;
  let retencionIva = 0;
  const retBlocks = Array.from(
    raw.matchAll(/<(?:[\w-]+:)?Retenciones\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?Retenciones>/gi)
  );
  if (retBlocks.length > 0) {
    // Usar el último bloque de retenciones (nivel Comprobante en CFDI 3.3/4.0)
    const lastRetBlock = retBlocks[retBlocks.length - 1][1];
    const retTags = Array.from(lastRetBlock.matchAll(/<(?:[\w-]+:)?Retencion\b[^>]*>/gi)).map((m) => m[0]);
    for (const tag of retTags) {
      const impCode = attrFromTag(tag, "Impuesto").toUpperCase();
      const impVal = parseNum(attrFromTag(tag, "Importe"));
      if (impCode === "001" || impCode === "ISR") retencionIsr += impVal;
      if (impCode === "002" || impCode === "IVA") retencionIva += impVal;
    }
  }
  if (!totalRetenciones && (retencionIsr > 0 || retencionIva > 0)) {
    totalRetenciones = Number((retencionIsr + retencionIva).toFixed(2));
  }

  if (!iva && total > subtotal - descuento && subtotal > 0) {
    iva = Number(Math.max(0, total - (subtotal - descuento) + totalRetenciones).toFixed(2));
  }

  const conceptos: ConceptoCfdi[] = conceptoMatches.map((tag) => {
    const cantidad = parseNum(attrFromTag(tag, "Cantidad")) || 1;
    const valorUnitario = parseNum(attrFromTag(tag, "ValorUnitario"));
    const importe = parseNum(attrFromTag(tag, "Importe")) || Number((cantidad * valorUnitario).toFixed(2));
    return {
      cantidad,
      unidad: attrFromTag(tag, "Unidad") || attrFromTag(tag, "ClaveUnidad") || "PZA",
      claveProdServ: attrFromTag(tag, "ClaveProdServ"),
      descripcion: attrFromTag(tag, "Descripcion"),
      valorUnitario,
      importe,
    };
  });

  const primerConcepto = conceptos[0]?.descripcion || "";
  const conceptoResumen =
    conceptos.length > 1 && primerConcepto
      ? `${primerConcepto} (+${conceptos.length - 1} concepto${conceptos.length - 1 === 1 ? "" : "s"})`
      : primerConcepto;
  const fechaRaw = attrFromTag(compTag, "Fecha");

  return {
    uuid: attrFromTag(timbreTag, "UUID").toUpperCase(),
    serie: attrFromTag(compTag, "Serie"),
    folio: attrFromTag(compTag, "Folio"),
    fecha: fechaRaw ? fechaRaw.slice(0, 10) : new Date().toISOString().slice(0, 10),
    rfcEmisor: rfcEmisor.toUpperCase(),
    nombreEmisor: nombreEmisor || rfcEmisor.toUpperCase(),
    rfcReceptor: attrFromTag(receptorTag, "Rfc").toUpperCase(),
    nombreReceptor: attrFromTag(receptorTag, "Nombre"),
    usoCfdi: attrFromTag(receptorTag, "UsoCFDI").toUpperCase(),
    regimenFiscalEmisor: attrFromTag(emisorTag, "RegimenFiscal"),
    versionCfdi: attrFromTag(compTag, "Version") || "4.0",
    tipoComprobante: normalizeTipoComp(attrFromTag(compTag, "TipoDeComprobante")),
    subtotal,
    descuento,
    iva,
    retencionIsr: Number(retencionIsr.toFixed(2)),
    retencionIva: Number(retencionIva.toFixed(2)),
    totalRetenciones: Number(totalRetenciones.toFixed(2)),
    total,
    moneda: (attrFromTag(compTag, "Moneda") || "MXN").toUpperCase(),
    tipoCambio: tipoCambioRaw > 0 ? tipoCambioRaw : 1,
    metodoPago: (attrFromTag(compTag, "MetodoPago") || attrFromTag(compTag, "metodoDePago")).toUpperCase(),
    formaPago: attrFromTag(compTag, "FormaPago") || attrFromTag(compTag, "formaDePago"),
    conceptoResumen,
    conceptos,
    archivoNombre,
  };
}

/** Valida reglas fiscales y operativas clave de un comprobante CFDI / manual. */
export function validarComprobanteFiscal(
  c: ComprobanteXml,
  montoOcVinculada?: number | null
): AlertaFiscalComprobante[] {
  const alertas: AlertaFiscalComprobante[] = [];
  const rfcRec = (c.rfcReceptor || "").trim().toUpperCase();
  if (rfcRec && rfcRec !== RFC_EMPRESA_LEBAREF) {
    alertas.push({
      codigo: "RFC_MISMATCH",
      severidad: "error",
      mensaje: `RFC receptor (${rfcRec}) distinto al de LEBAREF (${RFC_EMPRESA_LEBAREF}).`,
    });
  }

  if ((c.metodoPago || "").toUpperCase() === "PPD") {
    alertas.push({
      codigo: "PPD_SIN_REP",
      severidad: "alerta",
      mensaje: "Factura PPD: requerirá Complemento de Pago (REP) al liquidarse.",
    });
  }

  if (c.estatus !== "PAGADO" && c.estatus !== "RECHAZADO" && c.fechaVencimiento && /^\d{4}-\d{2}-\d{2}$/.test(c.fechaVencimiento)) {
    const [y, m, d] = c.fechaVencimiento.split("-").map(Number);
    const now = new Date();
    const hoyUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.floor((Date.UTC(y, m - 1, d) - hoyUtc) / 86_400_000);
    if (diff < 0) {
      alertas.push({
        codigo: "VENCIDO",
        severidad: "error",
        mensaje: `Pago vencido hace ${Math.abs(diff)} día(s) (${c.fechaVencimiento}).`,
      });
    } else if (diff <= 7) {
      alertas.push({
        codigo: "POR_VENCER",
        severidad: "alerta",
        mensaje: diff === 0 ? `Vence hoy (${c.fechaVencimiento}).` : `Vence en ${diff} día(s) (${c.fechaVencimiento}).`,
      });
    }
  }

  if (typeof montoOcVinculada === "number" && montoOcVinculada > 0) {
    const dif = Math.abs((Number(c.total) || 0) - montoOcVinculada);
    if (dif > 1) {
      alertas.push({
        codigo: "DIFERENCIA_OC",
        severidad: "alerta",
        mensaje: `Diferencia de $${dif.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} vs monto de OC vinculada ($${montoOcVinculada.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
      });
    }
  }

  return alertas;
}

const fMxn = (n: number, moneda = "MXN") =>
  `$${(Number(n) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${moneda}`;

/** Genera el CONTRA-RECIBO / CARÁTULA FISCAL oficial LEBAREF en PDF. */
export function generarContraReciboPDFDoc(c: ComprobanteXml): jsPDF {
  const doc = new jsPDF();
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  try {
    if (LOGO_BASE64 && LOGO_BASE64.startsWith("data:image")) {
      doc.addImage(LOGO_BASE64, "PNG", margin, 10, 26, 15, "lebaref_logo", "FAST");
    }
  } catch {
    // Entorno sin imagen
  }

  const folioDoc = [c.serie, c.folio].filter(Boolean).join("-") || "S/F";
  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(15, 23, 42);
  doc.text("CONTRA-RECIBO / CARÁTULA FISCAL", pageWidth - margin, 17, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(71, 85, 105);
  doc.text(`Comprobante: ${folioDoc}  |  Estatus: ${c.estatus}`, pageWidth - margin, 22, { align: "right" });
  doc.text(`Emisión: ${c.fecha || "—"}  |  CFDI: ${c.versionCfdi || (c.uuid ? "4.0" : "MANUAL")}`, pageWidth - margin, 26.5, { align: "right" });
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, 30, pageWidth - margin, 30);

  if (c.codigoCorporativo) {
    dibujarCode128EnPdf(doc, c.codigoCorporativo, pageWidth - margin - 54, 31.5, 54, 8, true);
  }

  autoTable(doc, {
    startY: c.codigoCorporativo ? 43.5 : 34,
    margin: { left: margin, right: margin },
    head: [[{ content: "1. DATOS FISCALES DEL COMPROBANTE", colSpan: 4 }]],
    body: [
      ...(c.codigoCorporativo
        ? [["Código Corporativo", c.codigoCorporativo, "Clave / Empresa", `${c.claveNumerica || "—"} · ${c.empresa || "LBF"}`]]
        : []),
      ["Emisor / Proveedor", c.nombreEmisor || "—", "RFC Emisor", c.rfcEmisor || "—"],
      ["UUID Fiscal", { content: c.uuid || "CAPTURA MANUAL (SIN XML)", colSpan: 3 }],
      ["RFC Receptor", c.rfcReceptor || RFC_EMPRESA_LEBAREF, "Uso CFDI", c.usoCfdi || "—"],
      ["Método de Pago", c.metodoPago || "—", "Forma de Pago", c.formaPago || "—"],
      ["Régimen Emisor", c.regimenFiscalEmisor || "—", "Moneda / T.C.", `${c.moneda || "MXN"} / ${c.tipoCambio || 1}`],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 36 },
      2: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 34 },
    },
  });

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    head: [[{ content: "2. VÍNCULO OPERATIVO Y CONTROL DE PAGO", colSpan: 4 }]],
    body: [
      ["Solicitud (WEB/SOL)", c.folioSolicitud || "Sin vincular", "Orden de Compra", c.folioOc || "—"],
      ["Categoría", c.categoria || "—", "Área / Depto.", c.departamento || "—"],
      ["Proyecto / Obra", c.proyecto || "—", "Unidad Flotilla", c.unidadFlotilla || "—"],
      ["Fecha Vencimiento", c.fechaVencimiento || "—", "Fecha / Ref. Pago", [c.fechaPago, c.referenciaPago].filter(Boolean).join(" · ") || "Pendiente"],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 36 },
      2: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 34 },
    },
  });

  const conceptos = c.conceptos && c.conceptos.length > 0
    ? c.conceptos
    : [{
        cantidad: 1,
        unidad: "SRV",
        claveProdServ: "",
        descripcion: c.conceptoResumen || "Concepto general del comprobante",
        valorUnitario: c.subtotal || c.total,
        importe: c.subtotal || c.total,
      }];

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    head: [["Cant.", "Unidad", "Clave SAT", "Descripción", "P. Unitario", "Importe"]],
    body: conceptos.map((it) => [
      it.cantidad,
      it.unidad || "PZA",
      it.claveProdServ || "—",
      it.descripcion || "—",
      fMxn(it.valorUnitario, c.moneda),
      fMxn(it.importe, c.moneda),
    ]),
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7.5, cellPadding: 2, overflow: "linebreak" },
    columnStyles: {
      0: { halign: "right", cellWidth: 16 },
      1: { halign: "center", cellWidth: 18 },
      2: { halign: "center", cellWidth: 22 },
      4: { halign: "right", cellWidth: 30 },
      5: { halign: "right", cellWidth: 30 },
    },
  });

  const totRows: string[][] = [["Subtotal", fMxn(c.subtotal, c.moneda)]];
  if ((c.descuento || 0) > 0) totRows.push(["Descuento", `-${fMxn(c.descuento || 0, c.moneda)}`]);
  totRows.push(["IVA Trasladado", fMxn(c.iva, c.moneda)]);
  if ((c.retencionIsr || 0) > 0) totRows.push(["Retención ISR", `-${fMxn(c.retencionIsr || 0, c.moneda)}`]);
  if ((c.retencionIva || 0) > 0) totRows.push(["Retención IVA", `-${fMxn(c.retencionIva || 0, c.moneda)}`]);
  if (!(c.retencionIsr || c.retencionIva) && (c.totalRetenciones || 0) > 0) {
    totRows.push(["Total Retenciones", `-${fMxn(c.totalRetenciones || 0, c.moneda)}`]);
  }
  totRows.push(["TOTAL NETO", fMxn(c.total, c.moneda)]);

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: pageWidth - margin - 82, right: margin },
    body: totRows,
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
      1: { halign: "right", fontStyle: "bold", cellWidth: 44 },
    },
  });

  let sigY = (doc as any).lastAutoTable.finalY + 12;
  if (c.notas) {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(`Notas: ${c.notas}`, pageWidth - margin * 2), margin, sigY);
    sigY += 12;
  }

  sigY = Math.min(Math.max(sigY + 16, 240), doc.internal.pageSize.getHeight() - 22);
  doc.setDrawColor(51, 65, 85);
  doc.line(margin + 6, sigY, margin + 82, sigY);
  doc.line(pageWidth - margin - 82, sigY, pageWidth - margin - 6, sigY);
  doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(15, 23, 42);
  doc.text("REVISIÓN / COMPRAS", margin + 44, sigY + 4.5, { align: "center" });
  doc.text("AUTORIZACIÓN / TESORERÍA", pageWidth - margin - 44, sigY + 4.5, { align: "center" });

  return doc;
}
