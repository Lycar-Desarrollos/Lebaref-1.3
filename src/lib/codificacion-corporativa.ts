/**
 * Estandarización corporativa de identificación y codificación — LEBAREF / CLF (Versión 0.1)
 * Propuesta de Oscar Gómez | Gerencia de Compras y Proveedores | 28 de diciembre de 2026.
 *
 * - 16 familias oficiales (01 PER .. 16 CTR)
 * - Arquitectura de 3 elementos:
 *   1) Clave técnica inmutable en BD (Firestore doc ID)
 *   2) Código visible administrativo (ENTIDAD/ACTIVO: PREFIJO-00001 | DOCUMENTO: PREFIJO-EMP-AAAA-00001 | Clave numérica 7 dígitos como texto)
 *   3) Representación escaneable Code 128B (sin datos personales sensibles)
 * - Consecutivos atómicos transaccionales: un identificador NUNCA se reutiliza, incluso tras una baja.
 */
import { doc, runTransaction, type Firestore } from "firebase/firestore";
import type jsPDF from "jspdf";

export const VERSION_ESTANDAR_CODIFICACION = "0.1" as const;

export type EmpresaCorporativa = "LBF" | "CLF";

export type TipoFamiliaCorporativa = "ENTIDAD" | "ACTIVO" | "DOCUMENTO";

export type PrefijoCorporativo =
  | "PER"
  | "VEH"
  | "HER"
  | "EQP"
  | "MAT"
  | "ACT"
  | "CLI"
  | "PRV"
  | "SRV"
  | "PRY"
  | "UBI"
  | "DOC"
  | "SOL"
  | "COT"
  | "ODC"
  | "CTR";

export interface DefinicionFamiliaCorporativa {
  clave: string; // "01" .. "16" (texto para conservar cero inicial)
  prefijo: PrefijoCorporativo;
  nombre: string;
  tipo: TipoFamiliaCorporativa;
  ejemplo: string;
  ejemploNumerico: string;
  regla: string;
  modulo: string;
}

export const CATALOGO_ESTANDAR_V01: DefinicionFamiliaCorporativa[] = [
  { clave: "01", prefijo: "PER", nombre: "Personal", tipo: "ENTIDAD", ejemplo: "PER-00001", ejemploNumerico: "0100001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Usuarios / RRHH" },
  { clave: "02", prefijo: "VEH", nombre: "Vehículos", tipo: "ACTIVO", ejemplo: "VEH-00001", ejemploNumerico: "0200001", regla: "Identidad independiente de ubicación", modulo: "Flotilla Vehicular" },
  { clave: "03", prefijo: "HER", nombre: "Herramientas", tipo: "ACTIVO", ejemplo: "HER-00001", ejemploNumerico: "0300001", regla: "Identidad independiente de ubicación", modulo: "Almacén / Inventario" },
  { clave: "04", prefijo: "EQP", nombre: "Equipos informáticos y técnicos", tipo: "ACTIVO", ejemplo: "EQP-00001", ejemploNumerico: "0400001", regla: "Identidad independiente de ubicación", modulo: "Almacén / TI" },
  { clave: "05", prefijo: "MAT", nombre: "Materiales y artículos", tipo: "ENTIDAD", ejemplo: "MAT-00001", ejemploNumerico: "0500001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Almacén / Inventario" },
  { clave: "06", prefijo: "ACT", nombre: "Otros activos fijos", tipo: "ACTIVO", ejemplo: "ACT-00001", ejemploNumerico: "0600001", regla: "Identidad independiente de ubicación", modulo: "Almacén / Activos" },
  { clave: "07", prefijo: "CLI", nombre: "Clientes", tipo: "ENTIDAD", ejemplo: "CLI-00001", ejemploNumerico: "0700001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Clientes" },
  { clave: "08", prefijo: "PRV", nombre: "Proveedores", tipo: "ENTIDAD", ejemplo: "PRV-00001", ejemploNumerico: "0800001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Proveedores" },
  { clave: "09", prefijo: "SRV", nombre: "Servicios", tipo: "ENTIDAD", ejemplo: "SRV-00001", ejemploNumerico: "0900001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Catálogo Servicios" },
  { clave: "10", prefijo: "PRY", nombre: "Proyectos", tipo: "ENTIDAD", ejemplo: "PRY-00001", ejemploNumerico: "1000001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Proyectos / Obras" },
  { clave: "11", prefijo: "UBI", nombre: "Ubicaciones", tipo: "ENTIDAD", ejemplo: "UBI-00001", ejemploNumerico: "1100001", regla: "Prefijo + consecutivo estable (5 dígitos)", modulo: "Racks / Bodegas" },
  { clave: "12", prefijo: "DOC", nombre: "Documentos generales", tipo: "DOCUMENTO", ejemplo: "DOC-LBF-2026-00001", ejemploNumerico: "1200001", regla: "Tipo + empresa + ejercicio + consecutivo", modulo: "Comprobantes XML" },
  { clave: "13", prefijo: "SOL", nombre: "Solicitudes", tipo: "DOCUMENTO", ejemplo: "SOL-LBF-2026-00001", ejemploNumerico: "1300001", regla: "Tipo + empresa + ejercicio + consecutivo", modulo: "Solicitudes de Compra" },
  { clave: "14", prefijo: "COT", nombre: "Cotizaciones", tipo: "DOCUMENTO", ejemplo: "COT-LBF-2026-00001", ejemploNumerico: "1400001", regla: "Tipo + empresa + ejercicio + consecutivo", modulo: "Cotizaciones" },
  { clave: "15", prefijo: "ODC", nombre: "Órdenes de compra", tipo: "DOCUMENTO", ejemplo: "ODC-LBF-2026-00001", ejemploNumerico: "1500001", regla: "Tipo + empresa + ejercicio + consecutivo", modulo: "Órdenes de Compra" },
  { clave: "16", prefijo: "CTR", nombre: "Contratos", tipo: "DOCUMENTO", ejemplo: "CTR-LBF-2026-00001", ejemploNumerico: "1600001", regla: "Tipo + empresa + ejercicio + consecutivo", modulo: "Contratos" },
];

export const REGLAS_GOBERNANZA_V01: string[] = [
  "Un identificador no se reutiliza jamás, incluso después de una baja o eliminación.",
  "Los cambios de atributos (empresa LBF/CLF, ubicación, responsable) no alteran la identidad permanente.",
  "Los identificadores numéricos (7 dígitos, ej. 0200001) se almacenan como texto para conservar ceros iniciales.",
  "No se renumeran documentos históricos emitidos sin justificación y autorización; se conservan equivalencias.",
  "Los consecutivos se generan mediante transacciones atómicas para evitar colisiones.",
  "Las etiquetas Code 128 no incluyen datos personales sensibles (RFC personal, teléfono, licencia, domicilio).",
];

const MAPA_FAMILIAS = new Map<PrefijoCorporativo, DefinicionFamiliaCorporativa>(
  CATALOGO_ESTANDAR_V01.map((f) => [f.prefijo, f])
);

const MAPA_CLAVE_A_PREFIJO = new Map<string, DefinicionFamiliaCorporativa>(
  CATALOGO_ESTANDAR_V01.map((f) => [f.clave, f])
);

export function obtenerFamiliaCorporativa(prefijo: PrefijoCorporativo): DefinicionFamiliaCorporativa {
  return MAPA_FAMILIAS.get(prefijo)!;
}

/** Formatea código visible para ENTIDAD o ACTIVO: ej. VEH-00001 */
export function formatearCodigoEntidad(prefijo: PrefijoCorporativo, consecutivo: number): string {
  const n = Math.max(1, Math.floor(Number(consecutivo) || 1));
  return `${prefijo}-${String(n).padStart(5, "0")}`;
}

/** Formatea clave numérica visible de 7 dígitos como texto: ej. "0200001" */
export function formatearClaveNumerica(prefijo: PrefijoCorporativo, consecutivo: number): string {
  const fam = MAPA_FAMILIAS.get(prefijo);
  const clave2 = fam?.clave || "00";
  const n = Math.max(1, Math.floor(Number(consecutivo) || 1));
  return `${clave2}${String(n).padStart(5, "0")}`;
}

/** Formatea folio documental corporativo: ej. ODC-LBF-2026-00001 */
export function formatearFolioDocumento(
  prefijo: PrefijoCorporativo,
  empresa: EmpresaCorporativa,
  anio: number,
  consecutivo: number
): string {
  const emp: EmpresaCorporativa = empresa === "CLF" ? "CLF" : "LBF";
  const yr = Math.floor(Number(anio) || new Date().getFullYear());
  const n = Math.max(1, Math.floor(Number(consecutivo) || 1));
  return `${prefijo}-${emp}-${yr}-${String(n).padStart(5, "0")}`;
}

export interface ResultadoValidacionCodigo {
  valido: boolean;
  formato?: "ENTIDAD_ACTIVO" | "DOCUMENTO" | "CLAVE_NUMERICA";
  prefijo?: PrefijoCorporativo;
  claveCategoria?: string;
  empresa?: EmpresaCorporativa;
  anio?: number;
  consecutivo?: number;
  motivo?: string;
}

/** Valida un código corporativo v0.1 contra las 16 familias oficiales. */
export function validarCodigoCorporativo(valor: string): ResultadoValidacionCodigo {
  const raw = String(valor || "").trim().toUpperCase();
  if (!raw) return { valido: false, motivo: "Código vacío." };

  const mEnt = /^([A-Z]{3})-(\d{5})$/.exec(raw);
  if (mEnt) {
    const pref = mEnt[1] as PrefijoCorporativo;
    const fam = MAPA_FAMILIAS.get(pref);
    if (!fam) return { valido: false, motivo: `Prefijo no catalogado: ${pref}.` };
    if (fam.tipo === "DOCUMENTO") {
      return { valido: false, motivo: `${pref} es documental; requiere formato ${pref}-LBF-AAAA-00001.` };
    }
    const consecutivo = parseInt(mEnt[2], 10);
    if (!(consecutivo >= 1)) return { valido: false, motivo: "Consecutivo debe ser mayor a 0." };
    return { valido: true, formato: "ENTIDAD_ACTIVO", prefijo: pref, claveCategoria: fam.clave, consecutivo };
  }

  const mDoc = /^([A-Z]{3})-(LBF|CLF)-(\d{4})-(\d{5})$/.exec(raw);
  if (mDoc) {
    const pref = mDoc[1] as PrefijoCorporativo;
    const fam = MAPA_FAMILIAS.get(pref);
    if (!fam) return { valido: false, motivo: `Prefijo no catalogado: ${pref}.` };
    if (fam.tipo !== "DOCUMENTO") {
      return { valido: false, motivo: `${pref} es ${fam.tipo}; requiere formato ${pref}-00001.` };
    }
    const consecutivo = parseInt(mDoc[4], 10);
    if (!(consecutivo >= 1)) return { valido: false, motivo: "Consecutivo debe ser mayor a 0." };
    return {
      valido: true,
      formato: "DOCUMENTO",
      prefijo: pref,
      claveCategoria: fam.clave,
      empresa: mDoc[2] as EmpresaCorporativa,
      anio: parseInt(mDoc[3], 10),
      consecutivo,
    };
  }

  const mNum = /^(0[1-9]|1[0-6])(\d{5})$/.exec(raw);
  if (mNum) {
    const fam = MAPA_CLAVE_A_PREFIJO.get(mNum[1]);
    if (!fam) return { valido: false, motivo: `Clave de categoría no válida: ${mNum[1]}.` };
    const consecutivo = parseInt(mNum[2], 10);
    if (!(consecutivo >= 1)) return { valido: false, motivo: "Consecutivo debe ser mayor a 0." };
    return {
      valido: true,
      formato: "CLAVE_NUMERICA",
      prefijo: fam.prefijo,
      claveCategoria: fam.clave,
      consecutivo,
    };
  }

  return { valido: false, motivo: "Formato no coincide con el estándar corporativo v0.1." };
}

/** Infiere la familia corporativa (MAT / HER / EQP / ACT) según el tipo de artículo de Almacén. */
export function inferirPrefijoAlmacen(itemType?: string): "MAT" | "HER" | "EQP" | "ACT" {
  const norm = String(itemType || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (norm.includes("herramienta") || norm.includes("retornable")) return "HER";
  if (norm.includes("informatic") || norm.includes("computo") || norm.includes("tecnico")) return "EQP";
  if (norm.includes("activo fijo") || norm.includes("otro activo")) return "ACT";
  return "MAT";
}

export interface ReservaCodigoResultado {
  prefijo: PrefijoCorporativo;
  claveCategoria: string;
  consecutivo: number;
  codigoCorporativo: string;
  claveNumerica: string;
  empresa: EmpresaCorporativa;
  versionEstandar: typeof VERSION_ESTANDAR_CODIFICACION;
}

/**
 * Reserva de forma atómica el siguiente identificador corporativo en `config/estandar_codificacion`.
 * Garantiza no reutilización incluso después de bajas o eliminaciones.
 */
export async function reservarSiguienteCodigoCorporativo(
  db: Firestore,
  prefijo: PrefijoCorporativo,
  opciones?: {
    empresa?: EmpresaCorporativa;
    anio?: number;
    minimoExistente?: number;
  }
): Promise<ReservaCodigoResultado> {
  const fam = obtenerFamiliaCorporativa(prefijo);
  const empresa: EmpresaCorporativa = opciones?.empresa === "CLF" ? "CLF" : "LBF";
  const anio = Math.floor(Number(opciones?.anio) || new Date().getFullYear());
  const minExt = Math.max(0, Math.floor(Number(opciones?.minimoExistente) || 0));
  const ref = doc(db, "config", "estandar_codificacion");

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists() ? (snap.data() as Record<string, any>) : {};
    const contadores: Record<string, number> = { ...(data.contadores || {}) };
    const contadoresDoc: Record<string, number> = { ...(data.contadoresDoc || {}) };

    let next: number;
    let codigoCorporativo: string;
    if (fam.tipo === "DOCUMENTO") {
      const docKey = `${prefijo}-${empresa}-${anio}`;
      const actualDoc = Number(contadoresDoc[docKey] || 0);
      next = Math.max(actualDoc, minExt) + 1;
      contadoresDoc[docKey] = next;
      // También avanzar el contador numérico global de la familia (clave 7 dígitos)
      const actualFam = Number(contadores[prefijo] || 0);
      const nextNum = Math.max(actualFam, next);
      contadores[prefijo] = nextNum;
      codigoCorporativo = formatearFolioDocumento(prefijo, empresa, anio, next);
    } else {
      const actual = Number(contadores[prefijo] || 0);
      next = Math.max(actual, minExt) + 1;
      contadores[prefijo] = next;
      codigoCorporativo = formatearCodigoEntidad(prefijo, next);
    }

    const claveNumerica = formatearClaveNumerica(prefijo, contadores[prefijo]);

    tx.set(
      ref,
      {
        version: VERSION_ESTANDAR_CODIFICACION,
        contadores,
        contadoresDoc,
        actualizadoEn: Date.now(),
      },
      { merge: true }
    );

    return {
      prefijo,
      claveCategoria: fam.clave,
      consecutivo: next,
      codigoCorporativo,
      claveNumerica,
      empresa,
      versionEstandar: VERSION_ESTANDAR_CODIFICACION,
    };
  });
}

/**
 * Versión tolerante a permisos de `reservarSiguienteCodigoCorporativo`.
 * Útil en módulos usados por perfiles que no tienen escritura en `config/*`
 * (ej. vendedores creando cotizaciones `14 COT` o usuarios estándar):
 * nunca aborta el alta principal ni dispara errores globales de permisos.
 */
export async function intentarReservarCodigoCorporativo(
  db: Firestore,
  prefijo: PrefijoCorporativo,
  opciones?: {
    empresa?: EmpresaCorporativa;
    anio?: number;
    minimoExistente?: number;
  }
): Promise<ReservaCodigoResultado | null> {
  try {
    return await reservarSiguienteCodigoCorporativo(db, prefijo, opciones);
  } catch {
    return null;
  }
}

// ─── Motor Puro Code 128B (ISO/IEC 15417 — 0 dependencias externas) ────────────

// Patrones de anchos (barra, espacio, barra, espacio, barra, espacio) para valores 0..106.
// El Stop (106) tiene 7 elementos (termina en barra de 2 módulos).
const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

/**
 * Codifica texto ASCII imprimible (32..126) como arreglo binario de módulos Code 128B
 * (1 = barra negra, 0 = espacio blanco), incluyendo quiet zones mínimas de 4 módulos.
 */
export function encodeCode128B(text: string): number[] {
  const clean = String(text || "")
    .split("")
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? ch : "-";
    })
    .join("");
  if (!clean) return [];

  const START_B = 104;
  const STOP = 106;
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP);

  const quiet = 6;
  const bits: number[] = new Array(quiet).fill(0);
  for (const c of codes) {
    const pat = CODE128_PATTERNS[c];
    for (let i = 0; i < pat.length; i++) {
      const width = Number(pat[i]);
      const isBar = i % 2 === 0 ? 1 : 0;
      for (let w = 0; w < width; w++) bits.push(isBar);
    }
  }
  for (let q = 0; q < quiet; q++) bits.push(0);
  return bits;
}

/** Genera SVG nítido de código de barras Code 128B (para previsualización web o impresión). */
export function generarCode128Svg(text: string, height = 44): string {
  const bits = encodeCode128B(text);
  if (!bits.length) return "";
  const rects: string[] = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === 1) {
      let j = i;
      while (j < bits.length && bits[j] === 1) j++;
      rects.push(`<rect x="${i}" y="0" width="${j - i}" height="${height}" fill="#0f172a" />`);
      i = j;
    } else {
      i++;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bits.length} ${height}" width="100%" height="${height}" preserveAspectRatio="none" role="img" aria-label="Code 128 ${text}"><rect width="${bits.length}" height="${height}" fill="#ffffff" />${rects.join("")}</svg>`;
}

/** Dibuja un código de barras vectorial Code 128B directamente dentro de un documento jsPDF. */
export function dibujarCode128EnPdf(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  mostrarTexto = true
): void {
  const clean = String(text || "").trim();
  const bits = encodeCode128B(clean);
  if (!bits.length) return;
  const modW = width / bits.length;
  doc.setFillColor(15, 23, 42);
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === 1) {
      let j = i;
      while (j < bits.length && bits[j] === 1) j++;
      doc.rect(x + i * modW, y, (j - i) * modW, height, "F");
      i = j;
    } else {
      i++;
    }
  }
  if (mostrarTexto) {
    doc.setFont("courier", "bold").setFontSize(6.5).setTextColor(15, 23, 42);
    doc.text(clean, x + width / 2, y + height + 2.8, { align: "center" });
  }
}
