/**
 * Utilidades centralizadas de análisis, ordenamiento cronológico y generación
 * de folios corporativos LEBAREF (compatibilidad total 2026 <-> 2027+).
 *
 * Formatos soportados simultáneamente:
 *  1) Histórico 2 bloques (hasta 2026):       C03-0035, OT03-0018, OC01-0012, ORD-005
 *  2) Nuevo con fecha DDMMAA (2027+):         C03-100127-0036, OT03-230227-0041, OC01-050327-0015
 *  3) Anual 4 dígitos (Compras / Almacenes):  WEB-2026-00013, WEB-2027-00001, VAL-2027-0001
 */

export interface ParsedLebarefFolio {
  raw: string;
  prefix: string;
  year: number;
  month: number;
  day: number;
  sequence: number;
  matched: boolean;
}

const RE_DDMMYY_FOLIO = /^([A-Z]+[A-Z0-9]*)-(\d{2})(\d{2})(\d{2})-(\d+)$/i;
const RE_YYYY_FOLIO = /^([A-Z]+[A-Z0-9]*)-((?:19|20)\d{2})-(\d+)$/i;
const RE_LEGACY_2PART = /^([A-Z]+[A-Z0-9]*)-(\d+)$/i;

export function parseLebarefFolio(folio?: string | null): ParsedLebarefFolio {
  const raw = String(folio || "").trim();
  if (!raw) {
    return {
      raw: "",
      prefix: "",
      year: 0,
      month: 0,
      day: 0,
      sequence: 0,
      matched: false,
    };
  }

  // 1. Formato 2027+ con fecha DDMMAA: ej. C03-100127-0036 -> 10/01/2027, seq 36
  const mDdmmyy = RE_DDMMYY_FOLIO.exec(raw);
  if (mDdmmyy) {
    const dd = Number(mDdmmyy[2]);
    const mm = Number(mDdmmyy[3]);
    const yy = Number(mDdmmyy[4]);
    const seq = Number(mDdmmyy[5]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return {
        raw,
        prefix: mDdmmyy[1].toUpperCase(),
        year: 2000 + yy,
        month: mm,
        day: dd,
        sequence: seq,
        matched: true,
      };
    }
  }

  // 2. Formato con año de 4 dígitos: ej. WEB-2027-00001 o VAL-2026-0004
  const mYyyy = RE_YYYY_FOLIO.exec(raw);
  if (mYyyy) {
    return {
      raw,
      prefix: mYyyy[1].toUpperCase(),
      year: Number(mYyyy[2]),
      month: 0,
      day: 0,
      sequence: Number(mYyyy[3]),
      matched: true,
    };
  }

  // 3. Formato histórico de 2 bloques (hasta dic 2026): ej. C03-0035, OT03-0018
  const mLegacy = RE_LEGACY_2PART.exec(raw);
  if (mLegacy) {
    return {
      raw,
      prefix: mLegacy[1].toUpperCase(),
      // Los folios de 2 bloques corresponden a la etapa previa a 2027 (<= 2026),
      // garantizando que C03-0035 siempre anteceda a C03-010127-0001 o C03-100127-0036.
      year: 2026,
      month: 0,
      day: 0,
      sequence: Number(mLegacy[2]),
      matched: true,
    };
  }

  return {
    raw,
    prefix: raw.toUpperCase(),
    year: 0,
    month: 0,
    day: 0,
    sequence: 0,
    matched: false,
  };
}

/**
 * Compara dos folios corporativos respetando:
 *  1. Prefijo de documento/usuario (ej. C01 < C03 < C04)
 *  2. Orden cronológico real (2026 < ene 2027 < feb 2027 < mar 2027, evitando que
 *     "050327" [5 mar] quede antes de "230227" [23 feb] por orden alfabético)
 *  3. Consecutivo numérico final (funciona tanto con consecutivo corrido como con reinicio anual)
 */
export function compareLebarefFolios(
  folioA?: string | null,
  folioB?: string | null
): number {
  const a = parseLebarefFolio(folioA);
  const b = parseLebarefFolio(folioB);

  if (!a.raw && !b.raw) return 0;
  if (!a.raw) return -1;
  if (!b.raw) return 1;

  if (a.matched && b.matched) {
    const prefixCmp = a.prefix.localeCompare(b.prefix, "es", {
      numeric: true,
      sensitivity: "base",
    });
    if (prefixCmp !== 0) return prefixCmp;

    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    if (a.day !== b.day) return a.day - b.day;
    if (a.sequence !== b.sequence) return a.sequence - b.sequence;
  }

  return a.raw.localeCompare(b.raw, "es", {
    numeric: true,
    sensitivity: "base",
  });
}

/** Convierte una fecha ("YYYY-MM-DD", ISO o Date) a cadena "DDMMAA" (ej. "100127"). */
export function formatDateDDMMYY(dateInput?: string | Date | null): string {
  let d: Date;
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    d = dateInput;
  } else if (typeof dateInput === "string" && dateInput.trim()) {
    const clean = dateInput.includes("T") ? dateInput.split("T")[0] : dateInput.trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
    if (m) {
      return `${m[3]}${m[2]}${m[1].slice(-2)}`;
    }
    const parsed = new Date(dateInput);
    d = isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    d = new Date();
  }

  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}${mm}${yy}`;
}

export const FOLIO_DDMMYY_START_YEAR = 2027;

function resolveFolioDateParts(dateInput?: string | Date | null): {
  year: number;
  dd: string;
  mm: string;
  yy: string;
} {
  let d: Date;
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    d = dateInput;
  } else if (typeof dateInput === "string" && dateInput.trim()) {
    const clean = dateInput.includes("T") ? dateInput.split("T")[0].trim() : dateInput.trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
    if (m) {
      const year = Number(m[1]);
      return {
        year,
        dd: m[3],
        mm: m[2],
        yy: m[1].slice(-2),
      };
    }
    const parsed = new Date(dateInput);
    d = isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    d = new Date();
  }

  const year = d.getFullYear();
  return {
    year,
    dd: String(d.getDate()).padStart(2, "0"),
    mm: String(d.getMonth() + 1).padStart(2, "0"),
    yy: String(year).slice(-2),
  };
}

export interface GenerateVersionedFolioOptions {
  prefix: string;
  userCode?: string | null;
  sequence: number;
  date?: string | Date | null;
  padLength?: number;
  ddmmyyStartYear?: number;
}

export function generateVersionedFolio({
  prefix,
  userCode,
  sequence,
  date,
  padLength = 4,
  ddmmyyStartYear = FOLIO_DDMMYY_START_YEAR,
}: GenerateVersionedFolioOptions): string {
  const cleanUserCode = String(userCode || "00").trim() || "00";
  const paddedSeq = String(sequence).padStart(padLength, "0");
  const { year, dd, mm, yy } = resolveFolioDateParts(date);

  if (year >= ddmmyyStartYear) {
    return `${prefix}${cleanUserCode}-${dd}${mm}${yy}-${paddedSeq}`;
  }
  return `${prefix}${cleanUserCode}-${paddedSeq}`;
}
