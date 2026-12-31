// Contrato de intercambio v1 con el sistema local de Compras, validación y generador PDF/CSV.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import QRCode from "qrcode";
import { LOGO_BASE64 } from "./logo-base64";
import { getAutoTableJustifyHooks } from "./pdf-text-utils";
import { construirUrlVerificacionFolio } from "./verificador-folios";
import type { Area, Familia, Partida, Proyecto, Solicitud } from "./solicitudes-tipos";
import { ESTATUS, LUGARES, MODALIDADES, NIVELES } from "./solicitudes-tipos";

// ---------- Formato y búsqueda ----------

const fPesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const fFecha = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric" });
const fFechaHora = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function pesos(v: number | null | undefined) {
  return v === null || v === undefined || Number.isNaN(v) ? "—" : fPesos.format(v);
}

export function fecha(ms: number | null | undefined) {
  return ms ? fFecha.format(ms) : "—";
}

export function fechaHora(ms: number | null | undefined) {
  return ms ? fFechaHora.format(ms) : "—";
}

export function fechaIso(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "—";
  const [a, m, d] = iso.split("-").map(Number);
  return fFecha.format(new Date(a, m - 1, d));
}

export function hoyIso() {
  const h = new Date();
  const d = (n: number) => String(n).padStart(2, "0");
  return `${h.getFullYear()}-${d(h.getMonth() + 1)}-${d(h.getDate())}`;
}

export function hace(desde: number | null | undefined, ahora = Date.now()) {
  if (!desde) return "—";
  const min = Math.max(0, Math.floor((ahora - desde) / 60_000));
  if (min < 60) return `hace ${min || 1} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `hace ${h} h` : `hace ${Math.floor(h / 24)} d`;
}

export const normalizar = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function coincidencia(consulta: string, texto: string): number {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return 0;
  const base = normalizar(texto);
  let puntos = 0;
  for (const p of palabras) {
    if (!base.includes(p)) return 0;
    puntos += base.startsWith(p) ? 3 : 1;
  }
  return puntos;
}

// ---------- Validación ----------

export type Errores = Record<string, string>;

export interface DatosSolicitudForm {
  modalidad: Solicitud["modalidad"];
  area: string;
  personaRecibe: string;
  proyecto: string;
  fechaRequerida: string;
  urgencia: Solicitud["urgencia"];
  justificacionUrgencia: string;
  lugarEntrega: Solicitud["lugarEntrega"];
  direccionEntrega: string;
  observaciones: string;
  partidas: Partida[];
}

export function validarSolicitud(d: DatosSolicitudForm, familias: Familia[]): Errores {
  const e: Errores = {};
  if (!d.area) e.area = "Escoge el área.";
  if (!d.proyecto) e.proyecto = "Escoge el proyecto o Uso interno.";
  if (!d.personaRecibe.trim()) e.personaRecibe = "Escribe quién recibe el material.";
  if (!d.fechaRequerida) e.fechaRequerida = "Indica cuándo se necesita.";
  else if (d.fechaRequerida < hoyIso()) e.fechaRequerida = "La fecha no puede ser anterior a hoy.";
  if (d.urgencia === "URGENTE" && d.justificacionUrgencia.trim().length < 20)
    e.justificacionUrgencia = "Explica por qué es urgente (mínimo 20 caracteres).";
  if (d.lugarEntrega !== "ALMACEN" && !d.direccionEntrega.trim())
    e.direccionEntrega = "Escribe la dirección de entrega.";
  if (!d.partidas.length) e.partidas = "Agrega al menos un artículo.";

  d.partidas.forEach((p, i) => {
    const pref = `p${i}`;
    if (!p.familia) e[`${pref}.familia`] = "Escoge una familia.";
    if (!p.descripcion.trim()) e[`${pref}.descripcion`] = "Escribe qué material necesitas.";
    if (!(p.cantidad > 0)) e[`${pref}.cantidad`] = "Cantidad mayor a 0.";
    if (!p.unidad) e[`${pref}.unidad`] = "Escoge la unidad.";
    if (p.precioRefSinIva !== null && p.precioRefSinIva < 0) e[`${pref}.precio`] = "No puede ser negativo.";

    // Solo exigir atributos obligatorios de familia en conceptos libres (los de Inventario/Catálogo ya están definidos)
    if (!p.articuloCatalogo) {
      const fam = familias.find((f) => f.codigo === p.familia);
      for (const a of fam?.atributos ?? []) {
        const v = p.atributos?.[a.clave]?.trim() ?? "";
        if (a.obligatorio && !v) e[`${pref}.attr.${a.clave}`] = `Falta ${a.etiqueta.toLowerCase()}.`;
        if (v && a.tipo === "numero" && Number.isNaN(Number(v)))
          e[`${pref}.attr.${a.clave}`] = "Debe ser un número.";
      }
    }
  });
  return e;
}

export function partidaVacia(renglon: number): Partida {
  return {
    renglon,
    familia: "",
    articuloCatalogo: "",
    descripcion: "",
    atributos: {},
    especificacion: "",
    marcaModeloRef: "",
    cantidad: 1,
    unidad: "",
    precioRefSinIva: null,
    notasUso: "",
    adjuntos: [],
    codigoLocal: "",
  };
}

// ---------- Contrato de intercambio v1 (CSV + JSON) ----------

export const VERSION_CONTRATO = 1;

export const COLUMNAS_CSV_V1 = [
  "VersionFormato", "FolioWeb", "Modalidad", "Area", "Solicitante", "TelefonoSolicitante",
  "PersonaRecibe", "Proyecto", "FechaRequerida", "Urgencia", "LugarEntrega", "DireccionEntrega",
  "Observaciones", "AprobadaPor", "Renglon", "Familia", "CodigoLocal", "DescripcionArticulo",
  "EspecificacionMedida", "MarcaModeloRef", "Cantidad", "UnidadMedida", "PrecioRefSinIva",
  "NotasUso", "LinkAdjuntos",
] as const;

export function especificacionCompleta(p: Partida, familias: Familia[]): string {
  const fam = familias.find((f) => f.codigo === p.familia);
  const partes: string[] = [];
  for (const a of fam?.atributos ?? []) {
    const v = p.atributos?.[a.clave]?.trim();
    if (v) partes.push(`${a.etiqueta}: ${v}${a.sufijo ? ` ${a.sufijo}` : ""}`);
  }
  for (const [k, v] of Object.entries(p.atributos ?? {})) {
    if (v?.trim() && !fam?.atributos.some((a) => a.clave === k)) partes.push(`${k}: ${v.trim()}`);
  }
  if (p.especificacion.trim()) partes.push(p.especificacion.trim());
  return partes.join("; ");
}

const textoCsv = (v: string | null | undefined) =>
  `"${(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
const numeroCsv = (v: number | null | undefined, decimales?: number) =>
  v === null || v === undefined || Number.isNaN(v) ? "" : decimales !== undefined ? v.toFixed(decimales) : String(v);

export function filasCsvV1(s: Solicitud, familias: Familia[]): string[] {
  return s.partidas.map((p) =>
    [
      String(VERSION_CONTRATO),
      textoCsv(s.folioWeb),
      textoCsv(s.modalidad),
      textoCsv(s.area),
      textoCsv(s.solicitante.nombre),
      textoCsv(s.solicitante.telefono),
      textoCsv(s.personaRecibe),
      textoCsv(s.proyecto),
      s.fechaRequerida,
      textoCsv(s.urgencia === "URGENTE" ? "URGENTE" : "NORMAL"),
      textoCsv(s.lugarEntrega),
      textoCsv(s.direccionEntrega),
      textoCsv(
        s.urgencia === "URGENTE" && s.justificacionUrgencia
          ? `${s.observaciones}${s.observaciones ? " | " : ""}Urgente: ${s.justificacionUrgencia}`
          : s.observaciones
      ),
      textoCsv(s.aprobadaPor),
      String(p.renglon),
      textoCsv(p.familia),
      textoCsv(p.codigoLocal),
      textoCsv(p.descripcion),
      textoCsv(especificacionCompleta(p, familias)),
      textoCsv(p.marcaModeloRef),
      numeroCsv(p.cantidad),
      textoCsv(p.unidad),
      numeroCsv(p.precioRefSinIva, 2),
      textoCsv(p.notasUso),
      textoCsv((p.adjuntos || []).join(" ")),
    ].join(",")
  );
}

export function csvV1(solicitudes: Solicitud[], familias: Familia[]): string {
  const lineas = [COLUMNAS_CSV_V1.join(","), ...solicitudes.flatMap((s) => filasCsvV1(s, familias))];
  return "\uFEFF" + lineas.join("\r\n") + "\r\n";
}

export function nombreArchivoCsv(fechaRef = new Date()) {
  const d = (n: number) => String(n).padStart(2, "0");
  return `Solicitudes_v1_${fechaRef.getFullYear()}${d(fechaRef.getMonth() + 1)}${d(fechaRef.getDate())}-${d(fechaRef.getHours())}${d(fechaRef.getMinutes())}.csv`;
}

export function jsonV1(s: Solicitud, familias: Familia[]) {
  return {
    version: VERSION_CONTRATO,
    folioWeb: s.folioWeb,
    modalidad: s.modalidad,
    area: s.area,
    solicitante: s.solicitante,
    personaRecibe: s.personaRecibe,
    proyecto: s.proyecto,
    fechaRequerida: s.fechaRequerida,
    urgencia: s.urgencia,
    justificacionUrgencia: s.justificacionUrgencia,
    lugarEntrega: s.lugarEntrega,
    direccionEntrega: s.direccionEntrega,
    observaciones: s.observaciones,
    aprobadaPor: s.aprobadaPor,
    fechaAprobacion: s.fechaAprobacion,
    partidas: s.partidas.map((p) => ({
      renglon: p.renglon,
      familia: p.familia,
      articuloCatalogo: p.articuloCatalogo,
      codigoLocal: p.codigoLocal,
      descripcion: p.descripcion,
      especificacion: especificacionCompleta(p, familias),
      marcaModeloRef: p.marcaModeloRef,
      cantidad: p.cantidad,
      unidad: p.unidad,
      precioRefSinIva: p.precioRefSinIva,
      notasUso: p.notasUso,
      adjuntos: p.adjuntos,
    })),
  };
}

export function descargar(nombre: string, contenido: string | Blob, tipo = "text/csv;charset=utf-8") {
  const blob = typeof contenido === "string" ? new Blob([contenido], { type: tipo }) : contenido;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- PDF con QR e imagen oficial LEBAREF ----------

const MARINO: [number, number, number] = [30, 62, 98];
const GRIS: [number, number, number] = [107, 114, 128];

async function paginaPdf(
  doc: jsPDF,
  s: Solicitud,
  familias: Familia[],
  areas: Area[],
  proyectos: Proyecto[]
) {
  const ancho = doc.internal.pageSize.getWidth();
  const m = 14;

  try {
    if (LOGO_BASE64) {
      doc.addImage(LOGO_BASE64, "PNG", m, 9, 26, 15);
    }
  } catch {
    // Continuar sin logo si falla la carga
  }

  doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(...MARINO);
  doc.text("Solicitud de Material e Insumos", m + 30, 16.5);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...GRIS);
  doc.text(`${MODALIDADES[s.modalidad]} · Estatus: ${ESTATUS[s.estatus]?.etiqueta ?? s.estatus}`, m + 30, 22);

  try {
    const qr = await QRCode.toDataURL(construirUrlVerificacionFolio(s.folioWeb), { margin: 0, width: 160 });
    doc.addImage(qr, "PNG", ancho - m - 20, 8, 20, 20);
  } catch {
    // Continuar si el QR no se pudo generar
  }
  doc.setFont("courier", "bold").setFontSize(11).setTextColor(0);
  doc.text(s.folioWeb, ancho - m - 23, 17, { align: "right" });

  const area = areas.find((a) => a.codigo === s.area)?.nombre ?? s.area;
  const proyecto = proyectos.find((p) => p.codigo === s.proyecto);
  const filas: [string, string, string, string][] = [
    ["Área", area, "Proyecto / obra", proyecto ? `${proyecto.codigo} — ${proyecto.nombre}` : s.proyecto],
    [
      "Solicitante",
      `${s.solicitante.nombre}${s.solicitante.telefono ? ` · ${s.solicitante.telefono}` : ""}`,
      "Persona que recibe",
      s.personaRecibe,
    ],
    [
      "Fecha requerida",
      `${fechaIso(s.fechaRequerida)}${s.urgencia === "URGENTE" ? "  (URGENTE)" : ""}`,
      "Entrega",
      `${LUGARES[s.lugarEntrega]}${s.direccionEntrega ? ` — ${s.direccionEntrega}` : ""}`,
    ],
    ["Enviada", fechaHora(s.enviadaEn), "Aprobada por", s.aprobadaPor || "—"],
  ];

  const a = s.autorizacion;
  if (a?.resueltaPor && a.resueltaEn) {
    filas.push([
      "Compra autorizada",
      `${pesos(a.monto)} sin IVA · ${a.proveedor}`,
      "Autorizó",
      `${a.resueltaPor} (${NIVELES[a.nivel]})`,
    ]);
  }
  if (s.urgencia === "URGENTE") filas.push(["Justificación", s.justificacionUrgencia, "", ""]);
  if (s.observaciones) filas.push(["Observaciones", s.observaciones, "", ""]);

  const justifyHooks = getAutoTableJustifyHooks(doc);

  autoTable(doc, {
    startY: 32,
    ...justifyHooks,
    margin: { left: m, right: m },
    theme: "plain",
    styles: { fontSize: 8.5, cellPadding: 1.4 },
    columnStyles: {
      0: { fontStyle: "bold", textColor: GRIS, cellWidth: 30 },
      2: { fontStyle: "bold", textColor: GRIS, cellWidth: 32 },
    },
    body: filas.map((f) => (f[2] ? f : [f[0], { content: f[1], colSpan: 3, styles: { halign: "justify" } }])) as any,
  });

  autoTable(doc, {
    startY: ((doc as any).lastAutoTable?.finalY ?? 60) + 4,
    ...justifyHooks,
    margin: { left: m, right: m },
    headStyles: { fillColor: MARINO, fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 1.6, valign: "top" },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { halign: "justify" },
      3: { halign: "right", cellWidth: 22 },
      4: { halign: "right", cellWidth: 24 },
    },
    head: [["#", "Artículo y especificación", "Marca ref.", "Cantidad", "Precio ref."]],
    body: s.partidas.map((p) => [
      String(p.renglon),
      {
        content: `${p.descripcion}${especificacionCompleta(p, familias) ? `\n${especificacionCompleta(p, familias)}` : ""}${
          p.notasUso ? `\nUso: ${p.notasUso}` : ""
        }${p.articuloCatalogo ? `\n${p.articuloCatalogo}${p.codigoLocal ? ` · ${p.codigoLocal}` : ""}` : ""}`,
        styles: { halign: "justify" },
      },
      p.marcaModeloRef || "—",
      `${p.cantidad} ${p.unidad}`,
      pesos(p.precioRefSinIva),
    ]),
  });

  const alto = doc.internal.pageSize.getHeight();
  const finTabla = (doc as any).lastAutoTable?.finalY ?? 120;
  let yFirma = Math.max(finTabla + 28, alto - 40);
  if (yFirma > alto - 20) {
    doc.addPage();
    yFirma = 40;
  }
  const anchoFirma = (ancho - 2 * m - 20) / 3;
  ["Solicita", "Aprueba (jefe de área)", "Recibe Compras"].forEach((t, i) => {
    const x = m + i * (anchoFirma + 10);
    doc.setDrawColor(...GRIS).line(x, yFirma, x + anchoFirma, yFirma);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...GRIS);
    doc.text(t, x + anchoFirma / 2, yFirma + 4, { align: "center" });
  });

  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...GRIS);
  doc.text(`Generado ${fechaHora(Date.now())} · Portal de Solicitudes de Compra LEBAREF`, m, alto - 8);
}

export async function pdfSolicitudes(
  lista: Solicitud[],
  familias: Familia[],
  areas: Area[],
  proyectos: Proyecto[]
) {
  const doc = new jsPDF({ unit: "mm", format: "letter", compress: true });
  for (let i = 0; i < lista.length; i++) {
    if (i) doc.addPage();
    await paginaPdf(doc, lista[i], familias, areas, proyectos);
  }
  return doc.output("blob");
}

// ---------- Retorno de estatus (CSV del sistema local al portal · Pág. 11 Contrato v1) ----------

export const COLUMNAS_RETORNO_V1 = [
  "VersionFormato",
  "FolioWeb",
  "FolioSistemaLocal",
  "Estatus",
  "FechaHora",
  "Comentario",
] as const;

export const ESTATUS_RETORNO_VALIDOS = [
  "IMPORTADA",
  "EN_COMPARATIVA",
  "OC_PARCIAL",
  "OC_GENERADA",
  "ENTREGADA",
  "CANCELADA",
] as const;

export type EstatusRetorno = (typeof ESTATUS_RETORNO_VALIDOS)[number];

export interface FilaRetornoEstatus {
  renglonArchivo: number;
  versionFormato: number;
  folioWeb: string;
  folioSistemaLocal: string;
  estatus: EstatusRetorno;
  fechaHora: string;
  comentario: string;
}

function parsearLineaCsv(linea: string): string[] {
  const resultado: string[] = [];
  let actual = "";
  let enComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (enComillas) {
      if (ch === '"') {
        if (linea[i + 1] === '"') {
          actual += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        actual += ch;
      }
    } else if (ch === '"') {
      enComillas = true;
    } else if (ch === ",") {
      resultado.push(actual.trim());
      actual = "";
    } else {
      actual += ch;
    }
  }
  resultado.push(actual.trim());
  return resultado;
}

export function parsearCsvRetornoEstatus(contenido: string): {
  filas: FilaRetornoEstatus[];
  errores: string[];
} {
  const limpio = contenido.replace(/^\uFEFF/, "");
  const lineas = limpio
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lineas.length < 2) {
    return { filas: [], errores: ["El archivo CSV está vacío o no contiene filas de datos."] };
  }

  const encabezado = parsearLineaCsv(lineas[0]);
  const encabezadoEsperado = COLUMNAS_RETORNO_V1.join(",");
  if (encabezado.join(",") !== encabezadoEsperado) {
    return {
      filas: [],
      errores: [
        `Encabezado inválido. Se esperaba: ${encabezadoEsperado} y se recibió: ${encabezado.join(",")}`,
      ],
    };
  }

  const filas: FilaRetornoEstatus[] = [];
  const errores: string[] = [];

  for (let idx = 1; idx < lineas.length; idx++) {
    const numRenglon = idx + 1;
    const cols = parsearLineaCsv(lineas[idx]);
    if (cols.length < 6) {
      errores.push(`Línea ${numRenglon}: Faltan columnas (se requieren 6).`);
      continue;
    }
    const [verStr, folioWeb, folioSistemaLocal, estatusRaw, fechaHora, comentario] = cols;
    const versionFormato = Number(verStr);
    if (versionFormato !== VERSION_CONTRATO) {
      return {
        filas: [],
        errores: [
          `Línea ${numRenglon}: VersionFormato es "${verStr}" (se requiere 1). Se rechaza el archivo completo según el Contrato v1.`,
        ],
      };
    }
    if (!/^WEB-\d{4}-\d{5}$/.test(folioWeb)) {
      errores.push(`Línea ${numRenglon}: FolioWeb inválido ("${folioWeb}").`);
      continue;
    }
    if (!ESTATUS_RETORNO_VALIDOS.includes(estatusRaw as EstatusRetorno)) {
      errores.push(
        `Línea ${numRenglon} (${folioWeb}): Estatus "${estatusRaw}" no válido. Valores permitidos: ${ESTATUS_RETORNO_VALIDOS.join(", ")}.`
      );
      continue;
    }
    filas.push({
      renglonArchivo: numRenglon,
      versionFormato,
      folioWeb,
      folioSistemaLocal,
      estatus: estatusRaw as EstatusRetorno,
      fechaHora,
      comentario,
    });
  }

  return { filas, errores };
}

export function ejemploCsvRetornoEstatus(solicitudes: Solicitud[]): string {
  const activas = solicitudes.filter((s) =>
    ["EXPORTADA", "APROBADA", "IMPORTADA", "EN_COMPARATIVA", "OC_GENERADA"].includes(s.estatus)
  );
  const muestra = (activas.length > 0 ? activas : solicitudes).slice(0, 4);
  const secuencia: Array<{ estatus: string; nota: string }> = [
    { estatus: "IMPORTADA", nota: "Importada en sistema local con folio SOL" },
    { estatus: "EN_COMPARATIVA", nota: "Se cotiza con 3 proveedores" },
    { estatus: "OC_GENERADA", nota: "Orden de compra emitida al proveedor ganador" },
    { estatus: "ENTREGADA", nota: "Material entregado en obra / almacén" },
  ];
  const fechaAhora = new Date().toISOString().slice(0, 16).replace("T", " ");
  const anio = new Date().getFullYear();
  const filas =
    muestra.length > 0
      ? muestra.map((s, i) => {
          const paso = secuencia[i % secuencia.length];
          return [
            "1",
            textoCsv(s.folioWeb),
            textoCsv(s.folioSistemaLocal || `SOL-${anio}-${String(i + 1).padStart(4, "0")}`),
            textoCsv(paso.estatus),
            textoCsv(fechaAhora),
            textoCsv(paso.nota),
          ].join(",");
        })
      : [
          `1,"WEB-${anio}-00001","SOL-${anio}-0001","IMPORTADA","${fechaAhora}","Importada en sistema local con folio SOL"`,
          `1,"WEB-${anio}-00002","SOL-${anio}-0002","EN_COMPARATIVA","${fechaAhora}","Se cotiza con 3 proveedores"`,
          `1,"WEB-${anio}-00003","SOL-${anio}-0003","OC_GENERADA","${fechaAhora}","Orden de compra emitida"`,
          `1,"WEB-${anio}-00004","SOL-${anio}-0004","ENTREGADA","${fechaAhora}","Material entregado"`,
        ];
  return "\uFEFF" + [COLUMNAS_RETORNO_V1.join(","), ...filas].join("\r\n") + "\r\n";
}

// ---------- PDF Ejecutivo e Ingeniería: Línea de Tiempo y Capacidades del Módulo ----------

export function generarPdfResumenFlujoComprasDoc(): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "letter", compress: true });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const m = 14;
  const justifyHooks = getAutoTableJustifyHooks(doc);

  const dibujarEncabezado = (subtituloPagina: string) => {
    try {
      if (LOGO_BASE64) {
        doc.addImage(LOGO_BASE64, "PNG", m, 8, 28, 16);
      }
    } catch {
      // Continuar sin logo si falla
    }
    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...MARINO);
    doc.text("MÓDULO DE SOLICITUDES DE COMPRA E INSUMOS", m + 32, 14);
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...GRIS);
    doc.text("LEBAREF SERVICIO DE MANTENIMIENTO GENERAL S.A. DE C.V.", m + 32, 19);
    doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(37, 99, 235);
    doc.text(subtituloPagina, m + 32, 23.5);
    doc.setDrawColor(...MARINO).setLineWidth(0.6).line(m, 26.5, ancho - m, 26.5);
  };

  dibujarEncabezado("Resumen Ejecutivo de Operación · Línea de Tiempo y Arquitectura de Ingeniería");

  // ── 1. DIAGRAMA VISUAL HORIZONTAL (5 ETAPAS DEL EMBUDO) ──
  doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...MARINO);
  doc.text("1. Línea de Tiempo del Proceso (De dónde parte y dónde termina)", m, 33);

  const pasosDiagrama = [
    { num: "1. NACE LA SOLICITUD", sub: "(Ingeniero / Gerente de Obra)" },
    { num: "2. CAE AL EMBUDO Y SE APRUEBA", sub: "(Jefe de Área o Gerente Compras)" },
    { num: "3. VINCULACIÓN EXCEL / CSV", sub: "(Gerente de Compras · PRD)" },
    { num: "4. COTIZACIÓN Y AUTORIZACIÓN", sub: "(Compras o Dirección por monto)" },
    { num: "5. ORDEN DE COMPRA Y ENTREGA", sub: "(OC Generada · Termina el ciclo)" },
  ];

  const yBox = 36.5;
  const hBox = 16;
  const gap = 3.5;
  const wBox = (ancho - 2 * m - gap * 4) / 5;

  pasosDiagrama.forEach((p, i) => {
    const x = m + i * (wBox + gap);
    doc.setFillColor(248, 250, 252).setDrawColor(148, 163, 184).setLineWidth(0.35);
    doc.roundedRect(x, yBox, wBox, hBox, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold").setFontSize(6.2).setTextColor(...MARINO);
    const lineasTitulo = doc.splitTextToSize(p.num, wBox - 3);
    doc.text(lineasTitulo, x + wBox / 2, yBox + 5.5, { align: "center" });

    doc.setFont("helvetica", "normal").setFontSize(5.7).setTextColor(71, 85, 105);
    const lineasSub = doc.splitTextToSize(p.sub, wBox - 3);
    doc.text(lineasSub, x + wBox / 2, yBox + 11.5, { align: "center" });

    if (i < pasosDiagrama.length - 1) {
      const xStart = x + wBox + 0.4;
      const xEnd = x + wBox + gap - 0.4;
      const yMid = yBox + hBox / 2;
      doc.setDrawColor(...MARINO).setLineWidth(0.45).line(xStart, yMid, xEnd, yMid);
      doc.setFillColor(...MARINO);
      doc.triangle(xEnd, yMid, xEnd - 1.3, yMid - 0.9, xEnd - 1.3, yMid + 0.9, "F");
    }
  });

  // ── Tabla explicativa sencilla de los 5 pasos ──
  autoTable(doc, {
    startY: yBox + hBox + 4,
    ...justifyHooks,
    margin: { left: m, right: m },
    headStyles: { fillColor: MARINO, fontSize: 8, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2, valign: "top" },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: "bold", textColor: MARINO },
      1: { halign: "justify" },
    },
    head: [["Etapa de la Línea de Tiempo", "Explicación Sencilla del Flujo Operativo"]],
    body: [
      [
        "Paso 1: ¿De dónde parte?\n(El Solicitante pide material)",
        "Cualquier ingeniero o Gerente de Obra con el módulo asignado entra a Compras -> Solicitar Compra, elige el material del catálogo inteligente (o lo captura como concepto libre), indica proyecto, fecha requerida y quién recibe, y pulsa Enviar a Aprobación. El servidor genera un folio único (WEB-AAAA-NNNNN) y el solicitante solo ve sus propias solicitudes en estatus Por aprobar.",
      ],
      [
        "Paso 2: ¿A dónde cae?\n(Embudo y Aprobación Técnica)",
        "La solicitud cae de inmediato al embudo central de Compras. El Jefe de Área o el Gerente de Compras valida que el material realmente se requiera en la obra y pulsa Aprobar Solicitud (o la devuelve a Borrador si requiere corrección). La solicitud cambia a estatus Aprobada.",
      ],
      [
        "Paso 3: Conexión Excel / CSV\n(Inventario y Sistema Local)",
        "En Catálogos y Matriz, el Gerente de Compras puede Importar o Exportar su inventario en Excel (.xlsx) o CSV (.csv) desde su sistema local en cualquier momento. En la solicitud aprobada vincula el código local PRD y descarga en lote el archivo CSV + PDF con código QR para importarlo en su sistema sin recapturar a mano.",
      ],
      [
        "Paso 4: ¿Quién autoriza el gasto?\n(Cotización y Matriz de Montos)",
        "El Gerente de Compras captura el Monto sin IVA y el Proveedor ganador. La matriz de montos decide automáticamente quién autoriza: si está dentro del umbral de Compras, se autoriza con un clic ahí mismo; si rebasa el monto o es proveedor único/fuera de presupuesto, se escala automáticamente al Director Operativo o Dirección General.",
      ],
      [
        "Paso 5: ¿Dónde termina?\n(Orden de Compra y Entrega)",
        "Una vez en estatus Compra autorizada, el Gerente de Compras registra el folio de la Orden de Compra (ej. OC-2026-0088) pasando a OC generada y finalmente a Entregada cuando el material llega a almacén u obra (o actualiza masivamente subiendo el CSV de Retorno de Estatus). El solicitante ve en tiempo real que su material ya fue comprado y entregado.",
      ],
    ],
  });

  // ── 2. MATRIZ DE ROLES Y PERMISOS ──
  const yRoles = ((doc as any).lastAutoTable?.finalY ?? 140) + 6;
  doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...MARINO);
  doc.text("2. Control de Usuarios y Privacidad (Qué ve y qué hace cada Rol)", m, yRoles);

  autoTable(doc, {
    startY: yRoles + 2.5,
    ...justifyHooks,
    margin: { left: m, right: m },
    headStyles: { fillColor: MARINO, fontSize: 7.8, fontStyle: "bold" },
    styles: { fontSize: 7.5, cellPadding: 1.8, valign: "top" },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: "bold" },
      1: { cellWidth: 52, halign: "justify" },
      2: { halign: "justify" },
    },
    head: [["Rol en Control de Usuarios", "¿Qué ve en pantalla?", "¿Qué acciones puede realizar?"]],
    body: [
      [
        "Sin casilla asignada",
        "No ve el módulo de Solicitar Compra en su menú lateral.",
        "Ninguna dentro del portal de solicitudes de compra.",
      ],
      [
        "Solicitante\n(Ingeniero / Gerente Obra)",
        "Solo ve el botón Solicitar Compra y únicamente sus propias solicitudes. No ve las de otros ni códigos PRD.",
        "Crear solicitudes o cotizaciones, guardar borradores, enviar a aprobación, cancelar antes de ser procesada y descargar su PDF con QR.",
      ],
      [
        "Jefe de Área",
        "Sus solicitudes + bandeja Por Aprobar / Autorizar filtrada exclusivamente a su departamento.",
        "Validar la necesidad técnica (Etapa 1): Aprobar, Devolver para corrección o Rechazar con motivo. No puede auto-aprobar solicitudes propias.",
      ],
      [
        "Encargado / Gerente de Compras",
        "Embudo completo de TODAS las solicitudes de la empresa (desde menú Compras y desde Configuración), códigos PRD y catálogos.",
        "Aprobar solicitudes, normalizar códigos CAT/PRD, importar/exportar inventario Excel y CSV, exportar lote CSV v1 + PDF, importar retorno de estatus CSV, registrar cotizaciones y actualizar avance de OC.",
      ],
      [
        "Director Operativo /\nDirección General",
        "Sus solicitudes + bandeja Por Aprobar / Autorizar de toda la empresa.",
        "Aprobar solicitudes de cualquier área y autorizar, rechazar o pedir recotización de compras que superen el umbral de Compras o tengan motivos de escalamiento.",
      ],
    ],
  });

  // ── PÁGINA 2: ARQUITECTURA A NIVEL INGENIERÍA Y CAPACIDADES COMPLETAS ──
  doc.addPage();
  dibujarEncabezado("Especificación Técnica a Nivel Ingeniería y Capacidades Completas de la Aplicación");

  doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(...MARINO);
  doc.text("3. Arquitectura a Nivel Ingeniería y Capacidades Técnicas del Sistema", m, 33);

  autoTable(doc, {
    startY: 36,
    ...justifyHooks,
    margin: { left: m, right: m },
    headStyles: { fillColor: MARINO, fontSize: 8, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2, valign: "top" },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: "bold", textColor: MARINO },
      1: { halign: "justify" },
    },
    head: [["Pilar de Ingeniería", "Especificación Técnica y Capacidades Implementadas en Lebaref 1.1"]],
    body: [
      [
        "1. Catálogo Paramétrico Dinámico por Familias (17 Familias Base)",
        "Cada familia de ingeniería (Cables eléctricos ELE-CAB, Tubería de cobre HVAC-COB, Gases refrigerantes HVAC-REF, Equipos HVAC-EQP, EPP, Herramientas, etc.) define una plantilla de atributos tipados (texto, número validado o lista cerrada de opciones con sufijos técnicos como AWG, pulg, TR, V). El formulario exige dinámicamente los parámetros obligatorios de cada especialidad para eliminar descripciones ambiguas o incompletas desde el origen.",
      ],
      [
        "2. Desacoplamiento de Códigos Web vs. ERP Local (CAT <-> PRD)",
        "Los artículos del portal utilizan identificadores inmutables autogenerados mediante transacciones atómicas (CAT-00001), mientras que la equivalencia con el inventario local del Gerente de Compras (PRD-0123) vive en una colección desacoplada (codigosExternos). Si el sistema local cambia su codificación, el catálogo histórico del portal no se rompe y los solicitantes nunca ven códigos internos de almacén.",
      ],
      [
        "3. Interoperabilidad Excel (.xlsx) y Exportación CSV Estandarizada (25 Columnas)",
        "• Motor de Inventario Excel/CSV: Permite al Gerente de Compras exportar todo el catálogo a Excel (.xlsx) o CSV (.csv) e importar masivamente archivos Excel/CSV de su inventario local.\n• Exportación en Lote (CSV + PDF): Genera en un solo flujo el archivo plano Solicitudes_AAAAMMDD-HHMM.csv (codificación UTF-8 con BOM, salto de línea CRLF, 25 columnas estrictas con encabezado repetido por partida) junto con el PDF oficial multipágina.\n• Importación de Retorno de Estatus (6 Columnas): Procesa en lote el archivo CSV devuelto por el sistema local (VersionFormato, FolioWeb, FolioSistemaLocal, Estatus, FechaHora, Comentario), actualizando estatus automáticamente.",
      ],
      [
        "4. Gobernanza Financiera y Matriz Determinista de Escalamiento",
        "La función determinista nivelRequerido() evalúa en tiempo real el monto cotizado sin IVA contra los umbrales configurables (Umbral Compras y Umbral Dirección General) y aplica reglas de escalamiento automático ante banderas de riesgo operativo: Proveedor Único, Compra Fuera de Presupuesto o Solicitud originada por el propio departamento de Compras. Bloquea a nivel de datos y de reglas cualquier transición a Orden de Compra (OC_PARCIAL / OC_GENERADA) si la solicitud de compra no cuenta con autorización firmada.",
      ],
      [
        "5. Seguridad RBAC en Firestore Rules v2 y Bitácora Inmutable",
        "• Aislamiento en Base de Datos: Las reglas de seguridad en Cloud Firestore validan a nivel servidor que un usuario con perfil Solicitante solo pueda leer documentos donde resource.data.solicitanteUid == request.auth.uid.\n• Trazabilidad Forense Inmutable: Cada creación, envío, aprobación, devolución, normalización PRD, exportación CSV, cotización y cambio de OC inserta un registro en la subcolección solicitudes/{folio}/eventos con reglas allow update, delete: if false, garantizando una pista de auditoría inalterable con usuario, timestamp exacto y transición de estado.",
      ],
      [
        "6. Motor Tipográfico PDF con QR y Justificación Inteligente",
        "Todos los documentos emitidos por la plataforma (Solicitudes WEB con código QR del folio, Cotizaciones COT, Órdenes de Trabajo OT y Reportes) integran un motor de justificación palabra por palabra en jsPDF + AutoTable que calcula el ajuste exacto de línea sin estirar artificialmente los cierres de párrafo ni las listas con viñetas, e incluye vista previa PDF en vivo.",
      ],
    ],
  });

  // Pie de página en todas las hojas
  const totalPaginas = doc.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...GRIS);
    doc.text(
      `LEBAREF 1.1 · Arquitectura de Ingeniería y Flujo Operativo de Compras · Emitido: ${fechaHora(Date.now())}`,
      m,
      alto - 8
    );
    doc.text(`Página ${p} de ${totalPaginas}`, ancho - m, alto - 8, { align: "right" });
  }

  return doc;
}
