// Utilidades puras y generadores PDF oficiales para el módulo de Flotilla Vehicular LEBAREF.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import { dibujarCode128EnPdf, type EmpresaCorporativa } from "@/lib/codificacion-corporativa";

export type EstatusVehiculo = "ACTIVA" | "TALLER" | "EN_TRAMITE" | "BAJA";

export type TipoMovimientoFlotilla =
  | "SERVICIO"
  | "COMBUSTIBLE"
  | "REPARACION"
  | "VERIFICACION"
  | "SEGURO"
  | "LLANTAS"
  | "TENENCIA_MULTA"
  | "INCIDENTE";

export type PropiedadVehiculo = "PROPIA" | "ARRENDAMIENTO" | "COMODATO";

export interface ChecklistFlotilla {
  llantaRefaccion: boolean;
  gatoCruceta: boolean;
  extintor: boolean;
  botiquin: boolean;
  triangulos: boolean;
  polizaEnGuantera: boolean;
  tarjetaCirculacion: boolean;
  gpsActivo: boolean;
  rackEscalera: boolean;
}

export const CHECKLIST_INICIAL: ChecklistFlotilla = {
  llantaRefaccion: true,
  gatoCruceta: true,
  extintor: false,
  botiquin: false,
  triangulos: true,
  polizaEnGuantera: true,
  tarjetaCirculacion: true,
  gpsActivo: false,
  rackEscalera: false,
};

export const CHECKLIST_LABELS: Array<{ key: keyof ChecklistFlotilla; label: string }> = [
  { key: "llantaRefaccion", label: "Llanta de refacción" },
  { key: "gatoCruceta", label: "Gato y cruceta" },
  { key: "extintor", label: "Extintor vigente" },
  { key: "botiquin", label: "Botiquín" },
  { key: "triangulos", label: "Triángulos reflejantes" },
  { key: "polizaEnGuantera", label: "Póliza en guantera" },
  { key: "tarjetaCirculacion", label: "Tarjeta de circulación" },
  { key: "gpsActivo", label: "GPS activo" },
  { key: "rackEscalera", label: "Rack / escalera" },
];

export const TIPOS_MOVIMIENTO_META: Record<
  TipoMovimientoFlotilla,
  { label: string; colorClass: string }
> = {
  SERVICIO: {
    label: "Servicio preventivo",
    colorClass: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300",
  },
  COMBUSTIBLE: {
    label: "Combustible",
    colorClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  REPARACION: {
    label: "Reparación / Taller",
    colorClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300",
  },
  VERIFICACION: {
    label: "Verificación",
    colorClass: "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  SEGURO: {
    label: "Seguro / Póliza",
    colorClass: "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300",
  },
  LLANTAS: {
    label: "Llantas / Alineación",
    colorClass: "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200",
  },
  TENENCIA_MULTA: {
    label: "Tenencia / Multa",
    colorClass: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300",
  },
  INCIDENTE: {
    label: "Incidente / Siniestro",
    colorClass: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300",
  },
};

export interface MovimientoFlotilla {
  id: string;
  fecha: string;
  tipo: TipoMovimientoFlotilla;
  descripcion: string;
  costo: number;
  km: number;
  registradoPor: string;
  proveedor?: string;
  folioComprobante?: string;
  litros?: number;
  precioLitro?: number;
}

export interface VehiculoFlotilla {
  id: string;
  economico: string;
  placas: string;
  marca: string;
  modelo: string;
  anio: string;
  tipo: string;
  responsable: string;
  kilometraje: number;
  estatus: EstatusVehiculo;
  vigenciaSeguro: string;
  proximaVerificacion: string;
  proximoMantenimiento: string;
  notas: string;
  bitacora: MovimientoFlotilla[];
  actualizadoEn: number;
  // Campos enriquecidos (opcionales, 100% retrocompatibles con ECO-01 / ECO-02)
  codigoCorporativo?: string; // ej. VEH-00001 (inmutable, no reutilizable)
  claveNumerica?: string; // ej. "0200001" (texto para conservar cero inicial)
  empresa?: EmpresaCorporativa; // "LBF" | "CLF" (atributo independiente)
  vin?: string;
  numeroMotor?: string;
  color?: string;
  tipoCombustible?: string;
  capacidadTanqueLitros?: number;
  rendimientoEsperadoKmL?: number;
  propiedad?: PropiedadVehiculo;
  area?: string;
  licenciaNumero?: string;
  licenciaVigencia?: string;
  tarjetaCombustible?: string;
  tagCaseta?: string;
  intervaloServicioKm?: number;
  proximoServicioKm?: number;
  aseguradora?: string;
  numeroPoliza?: string;
  telefonoSiniestros?: string;
  tarjetaCirculacionFolio?: string;
  tarjetaCirculacionVigencia?: string;
  tenenciaAnio?: string;
  checklist?: ChecklistFlotilla;
  observacionesFisicas?: string;
}

export interface AlertaVehiculo {
  tipo: "seguro" | "verificacion" | "mantenimiento_fecha" | "servicio_km" | "tarjeta_circulacion" | "licencia";
  label: string;
  severidad: "critica" | "proxima";
  detalle: string;
}

export interface EstadisticasUnidad {
  gastoTotal: number;
  gastoCombustible: number;
  gastoMantto: number;
  litrosTotales: number;
  rendimientoRealKmL: number | null;
  costoPorKm: number | null;
}

export function diasHastaFecha(iso?: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const now = new Date();
  const hoyUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((Date.UTC(y, m - 1, d) - hoyUtc) / 86_400_000);
}

/** Sugiere el siguiente número económico secuencial (ej. ECO-01, ECO-02 -> ECO-03). */
export function siguienteEconomico(vehiculos: Pick<VehiculoFlotilla, "economico">[]): string {
  let maxNum = 0;
  for (const v of vehiculos) {
    const match = /(\d+)$/.exec((v.economico || "").trim());
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return `ECO-${String(next).padStart(2, "0")}`;
}

/** Evalúa alertas activas (documentos ≤ 30d o vencidos, licencia y servicio por km ≤ 1000 km). */
export function evaluarAlertasVehiculo(v: VehiculoFlotilla): AlertaVehiculo[] {
  if (v.estatus === "BAJA") return [];
  const alertas: AlertaVehiculo[] = [];

  const checkFecha = (
    iso: string | undefined,
    tipo: AlertaVehiculo["tipo"],
    label: string
  ) => {
    const d = diasHastaFecha(iso);
    if (d === null) return;
    if (d < 0) {
      alertas.push({
        tipo,
        label,
        severidad: "critica",
        detalle: `Venció hace ${Math.abs(d)}d (${iso})`,
      });
    } else if (d <= 30) {
      alertas.push({
        tipo,
        label,
        severidad: "proxima",
        detalle: d === 0 ? `Vence hoy (${iso})` : `En ${d}d (${iso})`,
      });
    }
  };

  checkFecha(v.vigenciaSeguro, "seguro", "Seguro");
  checkFecha(v.proximaVerificacion, "verificacion", "Verif.");
  checkFecha(v.proximoMantenimiento, "mantenimiento_fecha", "Mantto");
  checkFecha(v.tarjetaCirculacionVigencia, "tarjeta_circulacion", "T. Circulación");
  checkFecha(v.licenciaVigencia, "licencia", "Licencia");

  if (typeof v.proximoServicioKm === "number" && v.proximoServicioKm > 0) {
    const restante = v.proximoServicioKm - (v.kilometraje || 0);
    if (restante <= 0) {
      alertas.push({
        tipo: "servicio_km",
        label: "Servicio km",
        severidad: "critica",
        detalle: `Excedido por ${Math.abs(restante).toLocaleString("es-MX")} km`,
      });
    } else if (restante <= 1000) {
      alertas.push({
        tipo: "servicio_km",
        label: "Servicio km",
        severidad: "proxima",
        detalle: `Faltan ${restante.toLocaleString("es-MX")} km`,
      });
    }
  }

  return alertas;
}

/** Calcula gastos acumulados, litros, rendimiento real km/L y costo/km desde la bitácora. */
export function calcularEstadisticasUnidad(v: VehiculoFlotilla): EstadisticasUnidad {
  const movs = Array.isArray(v.bitacora) ? v.bitacora : [];
  let gastoTotal = 0;
  let gastoCombustible = 0;
  let gastoMantto = 0;
  let litrosTotales = 0;

  const kmsValidos: number[] = [];
  const combMovs: Array<{ km: number; litros: number }> = [];

  for (const m of movs) {
    const costo = Number(m.costo) || 0;
    gastoTotal += costo;
    if (m.km > 0) kmsValidos.push(m.km);
    if (m.tipo === "COMBUSTIBLE") {
      gastoCombustible += costo;
      const lt = Number(m.litros) || 0;
      if (lt > 0) {
        litrosTotales += lt;
        if (m.km > 0) combMovs.push({ km: m.km, litros: lt });
      }
    } else if (m.tipo === "SERVICIO" || m.tipo === "REPARACION" || m.tipo === "LLANTAS") {
      gastoMantto += costo;
    }
  }

  let rendimientoRealKmL: number | null = null;
  if (combMovs.length >= 2) {
    const ordenados = [...combMovs].sort((a, b) => a.km - b.km);
    const deltaKm = ordenados[ordenados.length - 1].km - ordenados[0].km;
    const litrosConsumo = ordenados.slice(1).reduce((s, c) => s + c.litros, 0);
    if (deltaKm > 0 && litrosConsumo > 0) {
      rendimientoRealKmL = Number((deltaKm / litrosConsumo).toFixed(2));
    }
  }

  let costoPorKm: number | null = null;
  if (kmsValidos.length >= 2 && gastoTotal > 0) {
    const delta = Math.max(...kmsValidos) - Math.min(...kmsValidos);
    if (delta > 0) {
      costoPorKm = Number((gastoTotal / delta).toFixed(2));
    }
  }

  return {
    gastoTotal: Number(gastoTotal.toFixed(2)),
    gastoCombustible: Number(gastoCombustible.toFixed(2)),
    gastoMantto: Number(gastoMantto.toFixed(2)),
    litrosTotales: Number(litrosTotales.toFixed(2)),
    rendimientoRealKmL,
    costoPorKm,
  };
}

const fMxn = (n: number) =>
  `$${(Number(n) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function addHeaderPdf(doc: jsPDF, titulo: string, subtitulo: string) {
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  try {
    if (LOGO_BASE64 && LOGO_BASE64.startsWith("data:image")) {
      doc.addImage(LOGO_BASE64, "PNG", margin, 10, 26, 15, "lebaref_logo", "FAST");
    }
  } catch {
    // Entorno sin canvas/soporte de imagen
  }
  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(15, 23, 42);
  doc.text(titulo, pageWidth - margin, 17, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(71, 85, 105);
  doc.text(subtitulo, pageWidth - margin, 22, { align: "right" });
  doc.text(`Fecha de emisión: ${new Date().toLocaleDateString("es-MX")}`, pageWidth - margin, 26.5, {
    align: "right",
  });
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, 30, pageWidth - margin, 30);
}

/** Genera la FICHA TÉCNICA Y CARTA RESGUARDO VEHICULAR oficial LEBAREF en PDF. */
export function generarFichaResguardoPDFDoc(v: VehiculoFlotilla): jsPDF {
  const doc = new jsPDF();
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  addHeaderPdf(
    doc,
    "FICHA TÉCNICA Y CARTA RESGUARDO VEHICULAR",
    `${v.codigoCorporativo ? `${v.codigoCorporativo} · ` : ""}${v.economico || "SIN FOLIO"}  |  Placas: ${v.placas || "—"}  |  ${v.empresa || "LBF"}`
  );

  // Código de barras Code 128B (sin datos personales sensibles)
  const codigoBarra = v.codigoCorporativo || v.economico || v.placas || "VEH";
  dibujarCode128EnPdf(doc, codigoBarra, pageWidth - margin - 52, 31.5, 52, 8.5, true);

  let y = 44;

  // 1. Identificación
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[{ content: "1. IDENTIFICACIÓN DE LA UNIDAD", colSpan: 4 }]],
    body: [
      ["Código Corporativo", v.codigoCorporativo || "Por asignar (v0.1)", "Clave Numérica", v.claveNumerica || "—"],
      ["Empresa / Alias", `${v.empresa || "LBF"} · ${v.economico || "—"}`, "Placas", v.placas || "—"],
      ["Marca / Modelo / Año", `${v.marca} ${v.modelo} ${v.anio}`.trim() || "—", "Tipo", v.tipo || "—"],
      ["VIN / No. Serie", v.vin || "—", "No. Motor", v.numeroMotor || "—"],
      ["Color", v.color || "—", "Propiedad", v.propiedad || "PROPIA"],
      ["Combustible", v.tipoCombustible || "—", "Tanque / Rend. esp.", `${v.capacidadTanqueLitros || "—"} L  |  ${v.rendimientoEsperadoKmL || "—"} km/L`],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
      2: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // 2. Asignación y Operación
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[{ content: "2. ASIGNACIÓN Y OPERACIÓN", colSpan: 4 }]],
    body: [
      ["Responsable / Conductor", v.responsable || "Sin asignar", "Área / Depto.", v.area || "—"],
      ["Licencia No.", v.licenciaNumero || "—", "Vigencia Licencia", v.licenciaVigencia || "—"],
      ["Tarjeta Combustible", v.tarjetaCombustible || "—", "TAG Caseta", v.tagCaseta || "—"],
      ["Kilometraje Actual", `${(v.kilometraje || 0).toLocaleString("es-MX")} km`, "Próx. Servicio (km)", v.proximoServicioKm ? `${v.proximoServicioKm.toLocaleString("es-MX")} km` : "—"],
      ["Estatus Operativo", v.estatus, "Intervalo Servicio", v.intervaloServicioKm ? `${v.intervaloServicioKm.toLocaleString("es-MX")} km` : "10,000 km"],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
      2: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // 3. Seguro y Documentación Legal
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[{ content: "3. PÓLIZA DE SEGURO Y DOCUMENTACIÓN LEGAL", colSpan: 4 }]],
    body: [
      ["Aseguradora", v.aseguradora || "—", "No. Póliza", v.numeroPoliza || "—"],
      ["Tel. Siniestros", v.telefonoSiniestros || "—", "Vigencia Seguro", v.vigenciaSeguro || "—"],
      ["Folio T. Circulación", v.tarjetaCirculacionFolio || "—", "Vig. T. Circulación", v.tarjetaCirculacionVigencia || "—"],
      ["Próx. Verificación", v.proximaVerificacion || "—", "Próx. Mantto (Fecha)", v.proximoMantenimiento || "—"],
      ["Tenencia / Refrendo", v.tenenciaAnio || "—", "Alertas Activas", String(evaluarAlertasVehiculo(v).length)],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
      2: { fontStyle: "bold", fillColor: [241, 245, 249], cellWidth: 38 },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // 4. Checklist de Equipamiento
  const chk = { ...CHECKLIST_INICIAL, ...(v.checklist || {}) };
  const chkRows: string[][] = [];
  for (let i = 0; i < CHECKLIST_LABELS.length; i += 3) {
    const a = CHECKLIST_LABELS[i];
    const b = CHECKLIST_LABELS[i + 1];
    const c = CHECKLIST_LABELS[i + 2];
    chkRows.push([
      a ? `${chk[a.key] ? "[X]" : "[ ]"} ${a.label}` : "",
      b ? `${chk[b.key] ? "[X]" : "[ ]"} ${b.label}` : "",
      c ? `${chk[c.key] ? "[X]" : "[ ]"} ${c.label}` : "",
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[{ content: "4. CHECKLIST DE ENTREGA Y EQUIPAMIENTO", colSpan: 3 }]],
    body: chkRows,
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.4 },
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // 5. Observaciones
  const obsText = [v.observacionesFisicas, v.notas].filter(Boolean).join("\n") || "Sin observaciones adicionales.";
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["5. OBSERVACIONES FÍSICAS Y NOTAS"]],
    body: [[obsText]],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 3 },
  });

  y = (doc as any).lastAutoTable.finalY + 6;

  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(71, 85, 105);
  const textoLegal =
    "Por medio de la presente, el conductor responsable recibe la unidad arriba descrita en las condiciones físicas y con el equipamiento indicado, comprometiéndose a su buen uso, cuidado, cumplimiento de servicios preventivos y reporte inmediato de cualquier incidente o falla.";
  doc.text(doc.splitTextToSize(textoLegal, pageWidth - margin * 2), margin, y);

  // Firmas dobles
  const sigY = Math.min(Math.max(y + 28, 250), doc.internal.pageSize.getHeight() - 22);
  doc.setDrawColor(51, 65, 85);
  doc.line(margin + 6, sigY, margin + 82, sigY);
  doc.line(pageWidth - margin - 82, sigY, pageWidth - margin - 6, sigY);
  doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(15, 23, 42);
  doc.text("CONDUCTOR RESPONSABLE", margin + 44, sigY + 4.5, { align: "center" });
  doc.text("COMPRAS Y ADMINISTRACIÓN", pageWidth - margin - 44, sigY + 4.5, { align: "center" });
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(100, 116, 139);
  doc.text(v.responsable || "Nombre y firma", margin + 44, sigY + 8.5, { align: "center" });
  doc.text("LEBAREF S.M.G.", pageWidth - margin - 44, sigY + 8.5, { align: "center" });

  return doc;
}

/** Genera el EXPEDIENTE Y BITÁCORA VEHICULAR oficial LEBAREF en PDF. */
export function generarBitacoraFlotillaPDFDoc(v: VehiculoFlotilla): jsPDF {
  const doc = new jsPDF();
  const margin = 14;
  const stats = calcularEstadisticasUnidad(v);
  addHeaderPdf(
    doc,
    "EXPEDIENTE Y BITÁCORA VEHICULAR",
    `${v.economico} · ${v.placas} · ${v.marca} ${v.modelo} ${v.anio}`.trim()
  );

  autoTable(doc, {
    startY: 34,
    margin: { left: margin, right: margin },
    head: [["Gasto Total", "Combustible", "Mantto / Taller / Llantas", "Litros", "Rend. Real"]],
    body: [
      [
        fMxn(stats.gastoTotal),
        fMxn(stats.gastoCombustible),
        fMxn(stats.gastoMantto),
        `${stats.litrosTotales.toLocaleString("es-MX")} L`,
        stats.rendimientoRealKmL !== null ? `${stats.rendimientoRealKmL} km/L` : "—",
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 8, halign: "center" },
    styles: { fontSize: 9, fontStyle: "bold", halign: "center", cellPadding: 3 },
  });

  const movs = Array.isArray(v.bitacora) ? v.bitacora : [];
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 6,
    margin: { left: margin, right: margin },
    head: [["Fecha", "Tipo", "Proveedor / Ref.", "Descripción", "Km", "Litros", "Costo"]],
    body:
      movs.length > 0
        ? movs.map((m) => [
            m.fecha || "—",
            TIPOS_MOVIMIENTO_META[m.tipo]?.label || m.tipo,
            [m.proveedor, m.folioComprobante].filter(Boolean).join(" / ") || "—",
            m.descripcion || "—",
            (m.km || 0).toLocaleString("es-MX"),
            m.litros ? `${m.litros} L` : "—",
            fMxn(m.costo),
          ])
        : [["—", "Sin registros", "—", "Aún no se registran movimientos en la bitácora.", "—", "—", "$0.00"]],
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.5 },
    styles: { fontSize: 7.5, cellPadding: 2, overflow: "linebreak" },
    columnStyles: {
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right", fontStyle: "bold" },
    },
  });

  return doc;
}
