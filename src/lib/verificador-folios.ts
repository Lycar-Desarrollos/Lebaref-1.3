// Motor compartido de detección, normalización y verificación de folios QR / Code 128B para LEBAREF.
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  type Firestore,
} from "firebase/firestore";

export type EstadoSelloVerificacion =
  | "VALIDO"
  | "CANCELADO"
  | "VENCIDO"
  | "NO_ENCONTRADO";

export type FamiliaVerificacionCodigo =
  | "SOL"
  | "ODC"
  | "DOC"
  | "CTR"
  | "UBI"
  | "VEH"
  | "VAL"
  | "INV"
  | "PRV"
  | "CLI"
  | "SRV"
  | "PRY"
  | "PER"
  | "COT"
  | "DESCONOCIDO";

export interface ResultadoVerificacionPublica {
  encontrado: boolean;
  estadoSello: EstadoSelloVerificacion;
  folio: string;
  codigoCorporativo?: string;
  familiaCodigo: FamiliaVerificacionCodigo;
  tipoDocumento: string;
  estatus: string;
  fecha?: string;
  empresa?: string;
  verificadoEn: number;
}

export interface CampoDetalleVerificacion {
  etiqueta: string;
  valor: string;
}

export interface ResultadoVerificacionInterna extends ResultadoVerificacionPublica {
  accesoPermitido: boolean;
  motivoRestriccion?: string;
  titulo?: string;
  subtitulo?: string;
  campos?: CampoDetalleVerificacion[];
  rutaModulo?: string;
}

export interface ResultadoBusquedaFirestore {
  encontrado: boolean;
  familia: FamiliaVerificacionCodigo;
  rawDoc: Record<string, any> | null;
  docId?: string;
  publico: ResultadoVerificacionPublica;
}

export function extraerFolioDeEscaneo(raw: string): string {
  const limpio = String(raw || "").trim();
  if (!limpio) return "";

  // 1. Si viene como URL (ej. https://.../verificar?folio=WEB-2026-00023)
  if (/^https?:\/\//i.test(limpio) || limpio.includes("?folio=") || limpio.includes("?f=")) {
    try {
      const url = new URL(limpio, "http://localhost");
      const param = url.searchParams.get("folio") || url.searchParams.get("f");
      if (param) return param.trim().toUpperCase();
    } catch {
      const match = /[?&](?:folio|f)=([^&#]+)/i.exec(limpio);
      if (match?.[1]) return decodeURIComponent(match[1]).trim().toUpperCase();
    }
  }

  // 2. Si viene en formato legado con pipes (ej. VAL-2026-0001|SALIDA|OBRA)
  if (limpio.includes("|")) {
    return limpio.split("|")[0].trim().toUpperCase();
  }

  // 3. Folio plano / código de barras Code 128B
  return limpio.replace(/\s+/g, " ").trim().toUpperCase();
}

export function construirUrlVerificacionFolio(folio: string): string {
  const limpio = extraerFolioDeEscaneo(folio);
  if (!limpio) return "";
  const envBase = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  const clientBase =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin.replace(/\/$/, "")
      : "";
  const base = envBase || clientBase;
  if (!base) return limpio;
  return `${base}/verificar?folio=${encodeURIComponent(limpio)}`;
}

export function detectarFamiliaFolio(folioRaw: string): FamiliaVerificacionCodigo {
  const f = extraerFolioDeEscaneo(folioRaw);
  if (!f) return "DESCONOCIDO";
  if (/^(WEB|SOL)-/i.test(f)) return "SOL";
  if (/^(ODC-|OC\d)/i.test(f)) return "ODC";
  if (/^DOC-/i.test(f)) return "DOC";
  if (/^CTR-/i.test(f)) return "CTR";
  if (/^UBI-/i.test(f)) return "UBI";
  if (/^(VEH|ECO)-/i.test(f)) return "VEH";
  if (/^(VAL|ENT|DEV|AJU)-/i.test(f)) return "VAL";
  if (/^(MAT|HER|EQP|ACT|CAT)-/i.test(f)) return "INV";
  if (/^PRV-/i.test(f)) return "PRV";
  if (/^CLI-/i.test(f)) return "CLI";
  if (/^SRV-/i.test(f)) return "SRV";
  if (/^PRY-/i.test(f)) return "PRY";
  if (/^PER-/i.test(f)) return "PER";
  if (/^(COT-|C\d{2}-)/i.test(f)) return "COT";
  return "DESCONOCIDO";
}

const ETIQUETA_SOLICITUD: Record<string, string> = {
  BORRADOR: "Borrador",
  ENVIADA: "Enviada / Por aprobar",
  APROBADA: "Aprobada",
  EXPORTADA: "En cotización",
  IMPORTADA: "En cotización",
  EN_COMPARATIVA: "En comparativa",
  EN_AUTORIZACION: "En autorización",
  AUTORIZADA: "Autorizada",
  OC_PARCIAL: "OC parcial",
  OC_GENERADA: "OC generada",
  LISTO_ALMACEN: "Listo en almacén",
  ENTREGADA: "Entregada",
  RECHAZADA: "Rechazada",
  CANCELADA: "Cancelada",
};

const ETIQUETA_TIPO_DOC: Record<FamiliaVerificacionCodigo, string> = {
  SOL: "Solicitud de Compra",
  ODC: "Orden de Compra",
  DOC: "Comprobante Fiscal (CFDI)",
  CTR: "Contrato Corporativo",
  UBI: "Ubicación / Rack de Almacén",
  VEH: "Unidad de Flotilla",
  VAL: "Vale / Movimiento de Almacén",
  INV: "Artículo / Equipo de Inventario",
  PRV: "Proveedor Registrado",
  CLI: "Cliente Registrado",
  SRV: "Servicio Registrado",
  PRY: "Proyecto / Obra",
  PER: "Personal Registrado",
  COT: "Cotización de Venta",
  DESCONOCIDO: "Documento LEBAREF",
};

function formatearFechaSegura(val: any): string | undefined {
  if (!val) return undefined;
  if (typeof val === "number") {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  if (typeof val === "string") {
    const m = val.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    return val.slice(0, 16);
  }
  if (typeof val === "object" && typeof val.seconds === "number") {
    return new Date(val.seconds * 1000).toISOString().slice(0, 10);
  }
  return undefined;
}

function inferirEstadoSello(estatusRaw: string, fechaVencimiento?: string): EstadoSelloVerificacion {
  const st = String(estatusRaw || "").toUpperCase();
  if (st.includes("CANCEL") || st.includes("RECHAZ") || st === "INACTIVO" || st === "BAJA") {
    return "CANCELADO";
  }
  if (st.includes("VENCID")) return "VENCIDO";
  if (fechaVencimiento && /^\d{4}-\d{2}-\d{2}$/.test(fechaVencimiento)) {
    const hoy = new Date().toISOString().slice(0, 10);
    if (fechaVencimiento < hoy && (st.includes("VIGENTE") || st.includes("POR_VENCER"))) {
      return "VENCIDO";
    }
  }
  return "VALIDO";
}

function noEncontrado(folio: string, familia: FamiliaVerificacionCodigo): ResultadoBusquedaFirestore {
  return {
    encontrado: false,
    familia,
    rawDoc: null,
    publico: {
      encontrado: false,
      estadoSello: "NO_ENCONTRADO",
      folio,
      familiaCodigo: familia,
      tipoDocumento: ETIQUETA_TIPO_DOC[familia],
      estatus: "No registrado",
      verificadoEn: Date.now(),
    },
  };
}

/**
 * Consulta puntual y dirigida en Firestore (1 lectura por colección/doc según prefijo).
 * Devuelve tanto el `rawDoc` (para capa interna Zero-Trust) como el objeto `publico`
 * libre de precios, RFCs, teléfonos o datos confidenciales.
 */
export async function buscarFolioEnFirestore(
  dbInstance: Firestore,
  folioRaw: string
): Promise<ResultadoBusquedaFirestore> {
  const folio = extraerFolioDeEscaneo(folioRaw);
  const familia = detectarFamiliaFolio(folio);
  const ahora = Date.now();
  if (!folio) return noEncontrado("", "DESCONOCIDO");

  // 1. SOL / WEB (Solicitudes de Compra)
  if (familia === "SOL" || familia === "DESCONOCIDO") {
    const direct = await getDoc(doc(dbInstance, "solicitudes", folio));
    let data: Record<string, any> | null = direct.exists()
      ? { folioWeb: direct.id, ...direct.data() }
      : null;
    let docId = direct.exists() ? direct.id : undefined;

    if (!data && folio.startsWith("SOL-")) {
      const qCorp = await getDocs(
        query(collection(dbInstance, "solicitudes"), where("codigoCorporativo", "==", folio), limit(1))
      );
      if (!qCorp.empty) {
        data = { folioWeb: qCorp.docs[0].id, ...qCorp.docs[0].data() };
        docId = qCorp.docs[0].id;
      } else {
        const qLoc = await getDocs(
          query(collection(dbInstance, "solicitudes"), where("folioSistemaLocal", "==", folio), limit(1))
        );
        if (!qLoc.empty) {
          data = { folioWeb: qLoc.docs[0].id, ...qLoc.docs[0].data() };
          docId = qLoc.docs[0].id;
        }
      }
    }

    if (data) {
      const est = String(data.estatus || "");
      return {
        encontrado: true,
        familia: "SOL",
        docId,
        rawDoc: data,
        publico: {
          encontrado: true,
          estadoSello: inferirEstadoSello(est),
          folio: String(data.folioWeb || folio),
          ...(data.codigoCorporativo ? { codigoCorporativo: String(data.codigoCorporativo) } : {}),
          familiaCodigo: "SOL",
          tipoDocumento: ETIQUETA_TIPO_DOC.SOL,
          estatus: ETIQUETA_SOLICITUD[est] || est || "Registrada",
          fecha: formatearFechaSegura(data.creadaEn || data.fechaRequerida),
          empresa: data.empresa ? String(data.empresa) : "LBF",
          verificadoEn: ahora,
        },
      };
    }
    if (familia === "SOL") return noEncontrado(folio, familia);
  }

  // 2. ODC / OC (Órdenes de Compra)
  if (familia === "ODC") {
    const campo = folio.startsWith("ODC-") ? "codigoCorporativo" : "purchaseOrderNumber";
    const snap = await getDocs(
      query(collection(dbInstance, "purchase_orders"), where(campo, "==", folio), limit(1))
    );
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = { id: d.id, ...d.data() } as Record<string, any>;
      const est = String(data.status || "Registrada");
      return {
        encontrado: true,
        familia: "ODC",
        docId: d.id,
        rawDoc: data,
        publico: {
          encontrado: true,
          estadoSello: inferirEstadoSello(est),
          folio: String(data.purchaseOrderNumber || folio),
          ...(data.codigoCorporativo ? { codigoCorporativo: String(data.codigoCorporativo) } : {}),
          familiaCodigo: "ODC",
          tipoDocumento: ETIQUETA_TIPO_DOC.ODC,
          estatus: est,
          fecha: formatearFechaSegura(data.date),
          empresa: data.empresa ? String(data.empresa) : "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 3. DOC (Comprobantes XML CFDI · 1 doc config/comprobantes_xml)
  if (familia === "DOC") {
    const snap = await getDoc(doc(dbInstance, "config", "comprobantes_xml"));
    const items = snap.exists() ? ((snap.data()?.items as any[]) || []) : [];
    const hit = items.find(
      (x) =>
        String(x.codigoCorporativo || "").toUpperCase() === folio ||
        String(x.uuid || "").toUpperCase() === folio ||
        String(x.folio || "").toUpperCase() === folio
    );
    if (hit) {
      const est = String(hit.estatus || "Registrado");
      return {
        encontrado: true,
        familia: "DOC",
        docId: String(hit.id || ""),
        rawDoc: hit,
        publico: {
          encontrado: true,
          estadoSello: inferirEstadoSello(est),
          folio: String(hit.codigoCorporativo || folio),
          codigoCorporativo: hit.codigoCorporativo ? String(hit.codigoCorporativo) : undefined,
          familiaCodigo: "DOC",
          tipoDocumento: ETIQUETA_TIPO_DOC.DOC,
          estatus: est,
          fecha: formatearFechaSegura(hit.fecha || hit.creadoEn),
          empresa: hit.empresa ? String(hit.empresa) : "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 4. CTR (Contratos Corporativos · 1 doc config/contratos_corporativos)
  if (familia === "CTR") {
    const snap = await getDoc(doc(dbInstance, "config", "contratos_corporativos"));
    const items = snap.exists() ? ((snap.data()?.items as any[]) || []) : [];
    const hit = items.find((x) => String(x.codigoCorporativo || "").toUpperCase() === folio);
    if (hit) {
      const est = String(hit.estatus || "VIGENTE");
      return {
        encontrado: true,
        familia: "CTR",
        docId: String(hit.id || ""),
        rawDoc: hit,
        publico: {
          encontrado: true,
          estadoSello: inferirEstadoSello(est, hit.fechaFin),
          folio: String(hit.codigoCorporativo || folio),
          codigoCorporativo: String(hit.codigoCorporativo || folio),
          familiaCodigo: "CTR",
          tipoDocumento: ETIQUETA_TIPO_DOC.CTR,
          estatus: est,
          fecha: formatearFechaSegura(hit.fechaInicio),
          empresa: hit.empresa ? String(hit.empresa) : "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 5. UBI (Ubicaciones / Racks · 1 doc config/ubicaciones_almacen)
  if (familia === "UBI") {
    const snap = await getDoc(doc(dbInstance, "config", "ubicaciones_almacen"));
    const items = snap.exists() ? ((snap.data()?.items as any[]) || []) : [];
    const hit = items.find((x) => String(x.codigoCorporativo || "").toUpperCase() === folio);
    if (hit) {
      const activo = hit.activo !== false;
      return {
        encontrado: true,
        familia: "UBI",
        docId: String(hit.id || ""),
        rawDoc: hit,
        publico: {
          encontrado: true,
          estadoSello: activo ? "VALIDO" : "CANCELADO",
          folio: String(hit.codigoCorporativo || folio),
          codigoCorporativo: String(hit.codigoCorporativo || folio),
          familiaCodigo: "UBI",
          tipoDocumento: ETIQUETA_TIPO_DOC.UBI,
          estatus: activo ? "Activa" : "Inactiva",
          fecha: formatearFechaSegura(hit.createdAt || hit.updatedAt),
          empresa: "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 6. VEH / ECO (Flotilla Vehicular · 1 doc config/flotilla_vehiculos)
  if (familia === "VEH") {
    const snap = await getDoc(doc(dbInstance, "config", "flotilla_vehiculos"));
    const vehs = snap.exists() ? ((snap.data()?.vehiculos as any[]) || []) : [];
    const hit = vehs.find(
      (x) =>
        String(x.codigoCorporativo || "").toUpperCase() === folio ||
        String(x.economico || "").toUpperCase() === folio
    );
    if (hit) {
      const est = String(hit.estatus || "ACTIVA");
      return {
        encontrado: true,
        familia: "VEH",
        docId: String(hit.id || ""),
        rawDoc: hit,
        publico: {
          encontrado: true,
          estadoSello: inferirEstadoSello(est),
          folio: String(hit.codigoCorporativo || hit.economico || folio),
          codigoCorporativo: hit.codigoCorporativo ? String(hit.codigoCorporativo) : undefined,
          familiaCodigo: "VEH",
          tipoDocumento: ETIQUETA_TIPO_DOC.VEH,
          estatus: est,
          fecha: formatearFechaSegura(hit.updatedAt || hit.createdAt),
          empresa: "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 7. VAL / ENT / DEV / AJU (Vales y movimientos de almacén)
  if (familia === "VAL") {
    const snap = await getDocs(
      query(collection(dbInstance, "inventory_movements"), where("folio", "==", folio), limit(1))
    );
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = { id: d.id, ...d.data() } as Record<string, any>;
      return {
        encontrado: true,
        familia: "VAL",
        docId: d.id,
        rawDoc: data,
        publico: {
          encontrado: true,
          estadoSello: "VALIDO",
          folio: String(data.folio || folio),
          familiaCodigo: "VAL",
          tipoDocumento: ETIQUETA_TIPO_DOC.VAL,
          estatus: String(data.type || "REGISTRADO"),
          fecha: formatearFechaSegura(data.createdAt),
          empresa: "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 8. INV (MAT / HER / EQP / ACT / CAT en spare_parts)
  if (familia === "INV") {
    let snap = await getDocs(
      query(collection(dbInstance, "spare_parts"), where("codigoCorporativo", "==", folio), limit(1))
    );
    if (snap.empty) {
      snap = await getDocs(
        query(collection(dbInstance, "spare_parts"), where("sku", "==", folio), limit(1))
      );
    }
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = { id: d.id, ...d.data() } as Record<string, any>;
      return {
        encontrado: true,
        familia: "INV",
        docId: d.id,
        rawDoc: data,
        publico: {
          encontrado: true,
          estadoSello: "VALIDO",
          folio: String(data.codigoCorporativo || data.sku || folio),
          codigoCorporativo: data.codigoCorporativo ? String(data.codigoCorporativo) : undefined,
          familiaCodigo: "INV",
          tipoDocumento: ETIQUETA_TIPO_DOC.INV,
          estatus: Number(data.stock ?? 0) > 0 ? "En inventario" : "Sin existencia",
          empresa: "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 9. COT / C\d{2}- (Cotizaciones de venta)
  if (familia === "COT") {
    const campo = folio.startsWith("COT-") ? "codigoCorporativo" : "quoteNumber";
    const snap = await getDocs(
      query(collection(dbInstance, "quotes"), where(campo, "==", folio), limit(1))
    );
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = { id: d.id, ...d.data() } as Record<string, any>;
      const est = String(data.status || "Registrada");
      return {
        encontrado: true,
        familia: "COT",
        docId: d.id,
        rawDoc: data,
        publico: {
          encontrado: true,
          estadoSello: inferirEstadoSello(est),
          folio: String(data.quoteNumber || folio),
          ...(data.codigoCorporativo ? { codigoCorporativo: String(data.codigoCorporativo) } : {}),
          familiaCodigo: "COT",
          tipoDocumento: ETIQUETA_TIPO_DOC.COT,
          estatus: est,
          fecha: formatearFechaSegura(data.date),
          empresa: data.empresa ? String(data.empresa) : "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  // 10. PRV / CLI / SRV / PRY / PER (catálogos por codigoCorporativo)
  const mapCol: Partial<Record<FamiliaVerificacionCodigo, string>> = {
    PRV: "suppliers",
    CLI: "clients",
    SRV: "services",
    PRY: "projects",
    PER: "users",
  };
  const colName = mapCol[familia];
  if (colName) {
    const snap = await getDocs(
      query(collection(dbInstance, colName), where("codigoCorporativo", "==", folio), limit(1))
    );
    if (!snap.empty) {
      const d = snap.docs[0];
      const data = { id: d.id, ...d.data() } as Record<string, any>;
      const activo = data.status !== "inactivo" && data.active !== false;
      return {
        encontrado: true,
        familia,
        docId: d.id,
        rawDoc: data,
        publico: {
          encontrado: true,
          estadoSello: activo ? "VALIDO" : "CANCELADO",
          folio: String(data.codigoCorporativo || folio),
          codigoCorporativo: String(data.codigoCorporativo || folio),
          familiaCodigo: familia,
          tipoDocumento: ETIQUETA_TIPO_DOC[familia],
          estatus: activo ? "Activo / Vigente" : "Inactivo",
          empresa: "LBF",
          verificadoEn: ahora,
        },
      };
    }
    return noEncontrado(folio, familia);
  }

  return noEncontrado(folio, familia);
}
