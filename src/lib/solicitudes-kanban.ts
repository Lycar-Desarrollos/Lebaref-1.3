import { hoyIso } from "./solicitudes-contrato";
import type { Partida, Solicitud } from "./solicitudes-tipos";

export type EstacionKanbanId =
  | "solicitud"
  | "stock"
  | "cotizando"
  | "autorizar"
  | "pago_oc"
  | "recoleccion";

export type CategoriaTablero = EstacionKanbanId | "espera" | "cerrada";

export interface StockAlmacenLite {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  stock: number;
}

export interface DefinicionEstacionKanban {
  id: EstacionKanbanId;
  numero: number;
  titulo: string;
  subtitulo: string;
  headerClass: string;
  topBorderClass: string;
  countBadgeClass: string;
}

export const ESTACIONES_KANBAN: DefinicionEstacionKanban[] = [
  {
    id: "solicitud",
    numero: 1,
    titulo: "1. Solicitud",
    subtitulo: "En armado / Por aprobar",
    headerClass: "text-slate-800 dark:text-slate-100",
    topBorderClass: "border-t-slate-400",
    countBadgeClass: "bg-slate-200/80 text-slate-800 dark:bg-slate-700 dark:text-slate-100",
  },
  {
    id: "stock",
    numero: 2,
    titulo: "2. Revisión Stock",
    subtitulo: "Con existencia detectada",
    headerClass: "text-cyan-800 dark:text-cyan-200",
    topBorderClass: "border-t-cyan-500",
    countBadgeClass: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-200",
  },
  {
    id: "cotizando",
    numero: 3,
    titulo: "3. Cotizando",
    subtitulo: "Ofertas y catálogo PRD",
    headerClass: "text-amber-800 dark:text-amber-200",
    topBorderClass: "border-t-amber-500",
    countBadgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200",
  },
  {
    id: "autorizar",
    numero: 4,
    titulo: "4. Por autorizar",
    subtitulo: "Comparativa lista Vo.Bo.",
    headerClass: "text-orange-800 dark:text-orange-200",
    topBorderClass: "border-t-orange-500",
    countBadgeClass: "bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-200",
  },
  {
    id: "pago_oc",
    numero: 5,
    titulo: "5. Pago / OC",
    subtitulo: "Autorizada / Expediente",
    headerClass: "text-indigo-800 dark:text-indigo-200",
    topBorderClass: "border-t-indigo-500",
    countBadgeClass: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200",
  },
  {
    id: "recoleccion",
    numero: 6,
    titulo: "6. Recolección / Flete",
    subtitulo: "Listo en Almacén / Entrega",
    headerClass: "text-emerald-800 dark:text-emerald-200",
    topBorderClass: "border-t-emerald-500",
    countBadgeClass: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200",
  },
];

export const ESTATUS_CERRADOS = new Set<Solicitud["estatus"]>([
  "ENTREGADA",
  "CANCELADA",
  "RECHAZADA",
]);

/** Cuenta cuántas partidas ya tienen código local (PRD) y cuántas faltan. */
export function resumenPrdSolicitud(s: Solicitud): {
  total: number;
  conPrd: number;
  sinPrd: number;
} {
  const partidas = s.partidas ?? [];
  const total = partidas.length;
  const conPrd = partidas.filter((p) => Boolean(p.codigoLocal?.trim())).length;
  return { total, conPrd, sinPrd: Math.max(0, total - conPrd) };
}

/** Devuelve los días de vencimiento (> 0) si la solicitud sigue abierta y fechaRequerida < hoy. */
export function diasVencidaSolicitud(s: Solicitud, refHoyIso = hoyIso()): number {
  if (ESTATUS_CERRADOS.has(s.estatus)) return 0;
  const req = (s.fechaRequerida || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req) || !/^\d{4}-\d{2}-\d{2}$/.test(refHoyIso)) return 0;
  if (req >= refHoyIso) return 0;
  const [ry, rm, rd] = req.split("-").map(Number);
  const [hy, hm, hd] = refHoyIso.split("-").map(Number);
  const msReq = Date.UTC(ry, rm - 1, rd);
  const msHoy = Date.UTC(hy, hm - 1, hd);
  return Math.max(1, Math.floor((msHoy - msReq) / 86_400_000));
}

/** Comprueba si una partida coincide con un artículo con existencia > 0 en almacén. */
export function partidaConStockDisponible(p: Partida, stockAlmacen: StockAlmacenLite[]): boolean {
  if (!stockAlmacen.length) return false;
  const claveCat = (p.articuloCatalogo || "").trim().toLowerCase();
  const clavePrd = (p.codigoLocal || "").trim().toLowerCase();
  const desc = (p.descripcion || "").trim().toLowerCase();
  return stockAlmacen.some((it) => {
    if (!(Number(it.stock) > 0)) return false;
    const sku = (it.sku || "").trim().toLowerCase();
    const barcode = (it.barcode || "").trim().toLowerCase();
    const name = (it.name || "").trim().toLowerCase();
    return (
      (Boolean(claveCat) && sku === claveCat) ||
      (Boolean(clavePrd) && (barcode === clavePrd || sku === clavePrd)) ||
      (Boolean(desc) && name === desc)
    );
  });
}

/** Devuelve true si al menos una partida de la solicitud tiene stock > 0 en almacén. */
export function solicitudConStockDisponible(s: Solicitud, stockAlmacen: StockAlmacenLite[]): boolean {
  if (!stockAlmacen.length) return false;
  return (s.partidas ?? []).some((p) => partidaConStockDisponible(p, stockAlmacen));
}

/**
 * Clasifica cada solicitud en el tablero operativo de 6 estaciones:
 * - Cerradas (ENTREGADA / CANCELADA / RECHAZADA) -> "cerrada"
 * - Solo Presupuesto (modalidad === "COTIZACION") -> "espera" (Carril Morado separado)
 * - Compras activas -> estaciones 1..6 con auto-salto en "2. Revisión Stock" si stock = 0.
 */
export function clasificarEstacionKanban(
  s: Solicitud,
  stockAlmacen: StockAlmacenLite[] = []
): CategoriaTablero {
  if (ESTATUS_CERRADOS.has(s.estatus)) return "cerrada";
  if (s.modalidad === "COTIZACION") return "espera";

  switch (s.estatus) {
    case "BORRADOR":
    case "ENVIADA":
      return "solicitud";
    case "APROBADA":
      // Auto-salto: si hay existencia real en almacén -> 2. Revisión Stock; si stock = 0 -> 3. Cotizando
      return solicitudConStockDisponible(s, stockAlmacen) ? "stock" : "cotizando";
    case "EXPORTADA":
    case "IMPORTADA":
    case "EN_COMPARATIVA":
      return "cotizando";
    case "EN_AUTORIZACION":
      return "autorizar";
    case "AUTORIZADA":
    case "OC_PARCIAL":
    case "OC_GENERADA":
      return "pago_oc";
    case "LISTO_ALMACEN":
      return "recoleccion";
    default:
      return "solicitud";
  }
}
