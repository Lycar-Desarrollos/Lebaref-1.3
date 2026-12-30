"use client";

import { useEffect, useState } from "react";
import {
  collection,
  doc,
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  where,
  writeBatch,
  setDoc,
  type DocumentData,
  type Query,
  type Transaction,
  type WriteBatch,
} from "firebase/firestore";
import { db } from "./firebase";
import { formatearClaveNumerica, formatearFolioDocumento } from "./codificacion-corporativa";
import {
  AREAS_SEMILLA,
  ARTICULOS_SEMILLA,
  CONFIG_APROBACIONES_INICIAL,
  FAMILIAS_SEMILLA,
  NIVELES,
  nivelRequerido,
  PROYECTOS_SEMILLA,
  UNIDADES_INICIALES,
  type Area,
  type Articulo,
  type Autorizacion,
  type ConfigAprobaciones,
  type Estatus,
  type Evento,
  type Familia,
  type MotivoEscalamiento,
  type NivelAutorizacion,
  type OfertaProveedor,
  type Partida,
  type Perfil,
  type Proyecto,
  type Rol,
  type Solicitud,
} from "./solicitudes-tipos";
import {
  csvV1,
  descargar,
  hoyIso,
  nombreArchivoCsv,
  pdfSolicitudes,
  pesos,
  type DatosSolicitudForm,
  type FilaRetornoEstatus,
} from "./solicitudes-contrato";

// ---------- Permisos y Roles ----------

export const esCompras = (p: Perfil) =>
  p.rol === "compras" || p.rol === "admin" || Boolean(p.esEncargadoCompras) || Boolean(p.esAdminSistema);

export const esAprobador = (p: Perfil) =>
  p.rol === "jefe" ||
  p.rol === "compras" ||
  p.rol === "director" ||
  p.rol === "direccion" ||
  p.rol === "admin" ||
  Boolean(p.esEncargadoCompras) ||
  Boolean(p.esJefeArea) ||
  Boolean(p.esDirector) ||
  Boolean(p.esDireccion) ||
  Boolean(p.esAdminSistema);

export const esDireccion = (p: Perfil) =>
  p.rol === "director" ||
  p.rol === "direccion" ||
  p.rol === "admin" ||
  Boolean(p.esDirector) ||
  Boolean(p.esDireccion) ||
  Boolean(p.esAdminSistema);

const NIVELES_DE: Partial<Record<Rol, NivelAutorizacion[]>> = {
  compras: ["compras"],
  director: ["compras", "director"],
  direccion: ["compras", "director", "direccion"],
  admin: ["compras", "director", "direccion"],
};

export function puedeAprobar(p: Perfil, s: Solicitud) {
  if (s.estatus !== "ENVIADA") return false;
  // Admin o Encargado de Compras pueden aprobar en el embudo central, o Jefe de su área / Dirección
  if (p.esAdminSistema || p.esEncargadoCompras) return true;
  if (s.solicitanteUid === p.uid) return false;
  return ((p.rol === "jefe" || p.esJefeArea) && s.area === p.area) || esDireccion(p);
}

export function puedeAutorizar(p: Perfil, s: Solicitud) {
  if (s.estatus !== "EN_AUTORIZACION" || !s.autorizacion) return false;
  if (p.esAdminSistema) return true;
  if (s.solicitanteUid === p.uid) return false;
  const nivelesUsuario = new Set<NivelAutorizacion>(NIVELES_DE[p.rol] ?? []);
  if (p.esEncargadoCompras) nivelesUsuario.add("compras");
  if (p.esDirector) nivelesUsuario.add("director");
  if (p.esDireccion) {
    nivelesUsuario.add("director");
    nivelesUsuario.add("direccion");
  }
  return nivelesUsuario.has(s.autorizacion.nivel);
}

// ---------- Suscripciones Firestore ----------

function useColeccion<T>(
  clave: string | null,
  consulta: () => Query<DocumentData>,
  mapear: (id: string, d: DocumentData) => T
) {
  const [datos, setDatos] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (clave === null) {
      setDatos(null);
      return;
    }
    return onSnapshot(
      consulta(),
      (snap) => {
        setDatos(snap.docs.map((d) => mapear(d.id, d.data())));
        setError(null);
      },
      (e) => {
        console.warn(`Aviso de permisos/lectura en colección ${clave}:`, e.message);
        setError(e.message);
        setDatos([]);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
  return { datos, error };
}

const CODIGOS_PROYECTO_FICTICIOS = new Set(["CECYTEY-UNIF", "HVAC-PAM"]);

export function useCatalogos(activo = true) {
  const areas = useColeccion(activo ? "areas" : null, () => collection(db, "areas"), (id, d) => ({ codigo: id, ...d }) as Area);
  const proyectosCustom = useColeccion(activo ? "proyectos" : null, () => collection(db, "proyectos"), (id, d) => ({ codigo: id, ...d }) as Proyecto);
  const proyectosModulo = useColeccion(
    activo ? "projects_reales" : null,
    () => collection(db, "projects"),
    (id, d) => {
      const cliente = String(d.client || d.name || d.title || "").trim();
      const desc = String(d.description || "").trim();
      const baseCodigo = (cliente || id)
        .toUpperCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 20) || id.slice(0, 10).toUpperCase();
      const sufijo = id.slice(0, 4).toUpperCase();
      const codigo = `${baseCodigo}-${sufijo}`;
      const nombre = desc ? `${cliente || baseCodigo} (${desc.slice(0, 45)})` : cliente || codigo;
      return {
        codigo,
        nombre,
        activo: d.status !== "Cancelado" && d.status !== "Completado",
      } as Proyecto;
    }
  );
  const familias = useColeccion(activo ? "familias" : null, () => collection(db, "familias"), (id, d) => ({ codigo: id, ...d }) as Familia);
  const articulos = useColeccion(activo ? "articulos" : null, () => collection(db, "articulos"), (id, d) => ({ id, ...d }) as Articulo);
  const [unidades, setUnidades] = useState<string[]>(UNIDADES_INICIALES);

  // Limpiar automáticamente los proyectos ficticios de demostración (CECYTEY-UNIF / HVAC-PAM) si quedaron en Firestore
  useEffect(() => {
    if (!activo || !proyectosCustom.datos) return;
    for (const p of proyectosCustom.datos) {
      if (CODIGOS_PROYECTO_FICTICIOS.has(p.codigo)) {
        deleteDoc(doc(db, "proyectos", p.codigo)).catch(() => {});
      }
    }
  }, [activo, proyectosCustom.datos]);

  useEffect(() => {
    if (!activo) return;
    return onSnapshot(
      doc(db, "config", "catalogos"),
      (s) => {
        const u = s.data()?.unidades;
        if (Array.isArray(u) && u.length) setUnidades(u);
      },
      () => {}
    );
  }, [activo]);

  const porNombre = <T extends { nombre: string }>(l: T[]) =>
    l.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const areasFinal = (areas.datos && areas.datos.length > 0) ? areas.datos : AREAS_SEMILLA;

  // Combinar los proyectos reales del módulo /admin/projects + los creados manualmente en Catálogos + USO-INTERNO
  const mapaProyectos = new Map<string, Proyecto>();
  for (const p of PROYECTOS_SEMILLA) {
    mapaProyectos.set(p.codigo, p);
  }
  for (const p of proyectosModulo.datos ?? []) {
    if (!CODIGOS_PROYECTO_FICTICIOS.has(p.codigo)) {
      mapaProyectos.set(p.codigo, p);
    }
  }
  for (const p of proyectosCustom.datos ?? []) {
    if (!CODIGOS_PROYECTO_FICTICIOS.has(p.codigo)) {
      mapaProyectos.set(p.codigo, p);
    }
  }
  const proyectosFinal = Array.from(mapaProyectos.values());

  const familiasFinal = (familias.datos && familias.datos.length > 0) ? familias.datos : FAMILIAS_SEMILLA;
  const articulosFinal: Articulo[] =
    articulos.datos && articulos.datos.length > 0
      ? articulos.datos
      : ARTICULOS_SEMILLA.map((a, i) => ({
          id: `CAT-${String(i + 1).padStart(5, "0")}`,
          familia: a.familia,
          nombre: a.nombre,
          atributos: a.atributos,
          unidad: a.unidad,
          sinonimos: a.sinonimos,
          activo: a.activo,
        }));

  const usandoSemilla =
    Boolean(familias.datos && familias.datos.length === 0);

  return {
    cargando: !areas.datos || !proyectosCustom.datos || !familias.datos || !articulos.datos,
    usandoSemilla,
    areas: porNombre(areasFinal),
    proyectos: porNombre(proyectosFinal),
    familias: porNombre(familiasFinal),
    articulos: porNombre(articulosFinal),
    unidades,
  };
}

export type Catalogos = ReturnType<typeof useCatalogos>;

const aSolicitud = (_: string, d: DocumentData) => d as Solicitud;

export function useMisSolicitudes(uid: string | null) {
  return useColeccion(
    uid ? `mias:${uid}` : null,
    () => query(collection(db, "solicitudes"), where("solicitanteUid", "==", uid!)),
    aSolicitud
  );
}

export function useTodasSolicitudes(activo: boolean) {
  return useColeccion(
    activo ? "todas" : null,
    () => query(collection(db, "solicitudes"), orderBy("creadaEn", "desc")),
    aSolicitud
  );
}

export function useSolicitudesArea(area: string | null) {
  return useColeccion(
    area ? `area:${area}` : null,
    () => query(collection(db, "solicitudes"), where("area", "==", area!)),
    aSolicitud
  );
}

export function useConfigAprobaciones() {
  const [c, setC] = useState<{ config: ConfigAprobaciones; existe: boolean } | null>(null);
  useEffect(
    () =>
      onSnapshot(
        doc(db, "config", "aprobaciones"),
        (d) => setC({ config: { ...CONFIG_APROBACIONES_INICIAL, ...d.data() }, existe: d.exists() }),
        () => setC({ config: CONFIG_APROBACIONES_INICIAL, existe: false })
      ),
    []
  );
  return c;
}

export function useSolicitud(folio: string | null) {
  const [s, setS] = useState<Solicitud | null | undefined>(undefined);
  useEffect(() => {
    if (!folio) {
      setS(undefined);
      return;
    }
    return onSnapshot(
      doc(db, "solicitudes", folio),
      (d) => setS(d.exists() ? (d.data() as Solicitud) : null),
      () => setS(null)
    );
  }, [folio]);
  return s;
}

export function useEventos(folio: string | null) {
  return useColeccion(
    folio ? `eventos:${folio}` : null,
    () => query(collection(db, "solicitudes", folio!, "eventos"), orderBy("fecha", "desc")),
    (id, d) => ({ id, ...d }) as Evento
  );
}

export function useCodigosExternos(activo: boolean) {
  return useColeccion(
    activo ? "codigos" : null,
    () => collection(db, "codigosExternos"),
    (id, d) => ({ id, local: (d.LOCAL as string) ?? "" })
  );
}

// ---------- Inicializar Catálogos Semilla en Firestore ----------

export async function inicializarCatalogosEnFirestore() {
  const b = writeBatch(db);
  for (const a of AREAS_SEMILLA) {
    b.set(doc(db, "areas", a.codigo), { nombre: a.nombre, activa: a.activa });
  }
  for (const p of PROYECTOS_SEMILLA) {
    b.set(doc(db, "proyectos", p.codigo), { nombre: p.nombre, activo: p.activo });
  }
  b.set(doc(db, "config", "catalogos"), { unidades: UNIDADES_INICIALES }, { merge: true });
  b.set(doc(db, "config", "aprobaciones"), CONFIG_APROBACIONES_INICIAL, { merge: true });
  for (const f of FAMILIAS_SEMILLA) {
    const { codigo, ...resto } = f;
    b.set(doc(db, "familias", codigo), resto);
  }
  ARTICULOS_SEMILLA.forEach((a, i) => {
    const id = `CAT-${String(i + 1).padStart(5, "0")}`;
    const { prd, ...resto } = a;
    b.set(doc(db, "articulos", id), resto);
    if (prd) b.set(doc(db, "codigosExternos", id), { LOCAL: prd });
  });
  b.set(doc(db, "counters", "CAT"), { ultimo: ARTICULOS_SEMILLA.length }, { merge: true });
  await b.commit();
}

// ---------- Eventos ----------

function agregarEvento(
  w: Transaction | WriteBatch,
  folio: string,
  perfil: Perfil,
  accion: string,
  anterior: Estatus | null,
  nuevo: Estatus | null,
  comentario = ""
) {
  const evento: Omit<Evento, "id"> = {
    usuarioUid: perfil.uid,
    usuarioNombre: perfil.nombre,
    fecha: Date.now(),
    accion,
    estatusAnterior: anterior,
    estatusNuevo: nuevo,
    comentario,
  };
  (w as WriteBatch).set(doc(collection(db, "solicitudes", folio, "eventos")), evento);
}

// ---------- Operaciones sobre Solicitudes ----------

export async function crearSolicitud(perfil: Perfil, datos: DatosSolicitudForm, enviar: boolean) {
  const anio = new Date().getUTCFullYear();
  const refContador = doc(db, "counters", `WEB-${anio}`);
  return runTransaction(db, async (tx) => {
    const c = await tx.get(refContador);
    const n = (c.exists() ? ((c.data().ultimo as number) ?? 0) : 0) + 1;
    const folio = `WEB-${anio}-${String(n).padStart(5, "0")}`;
    const empresa = "LBF" as const;
    const codigoCorporativo = formatearFolioDocumento("SOL", empresa, anio, n);
    const claveNumerica = formatearClaveNumerica("SOL", n);
    const ahora = Date.now();
    const estatus: Estatus = enviar ? "ENVIADA" : "BORRADOR";
    const s: Solicitud = {
      ...datos,
      version: 1,
      folioWeb: folio,
      codigoCorporativo,
      claveNumerica,
      empresa,
      solicitanteUid: perfil.uid,
      solicitante: { nombre: perfil.nombre, correo: perfil.correo, telefono: perfil.telefono },
      estatus,
      aprobadaPor: "",
      fechaAprobacion: "",
      folioSistemaLocal: "",
      motivoCancelacion: "",
      creadaEn: ahora,
      actualizadaEn: ahora,
      enviadaEn: enviar ? ahora : null,
      exportadaEn: null,
    };
    tx.set(doc(db, "solicitudes", folio), s);
    tx.set(refContador, { ultimo: n, ultimoFolio: folio });
    agregarEvento(tx, folio, perfil, enviar ? "Creó y envió la solicitud" : "Creó el borrador", null, estatus);
    return folio;
  });
}

export async function guardarBorrador(
  perfil: Perfil,
  s: Solicitud,
  datos: DatosSolicitudForm,
  enviar: boolean
) {
  const b = writeBatch(db);
  const ahora = Date.now();
  const estatus: Estatus = enviar ? "ENVIADA" : "BORRADOR";
  b.update(doc(db, "solicitudes", s.folioWeb), {
    ...datos,
    estatus,
    actualizadaEn: ahora,
    ...(enviar && { enviadaEn: ahora }),
  });
  agregarEvento(b, s.folioWeb, perfil, enviar ? "Envió la solicitud" : "Guardó cambios al borrador", s.estatus, estatus);
  await b.commit();
}

export async function cancelarSolicitud(perfil: Perfil, s: Solicitud, motivo: string) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    estatus: "CANCELADA",
    motivoCancelacion: motivo,
    actualizadaEn: Date.now(),
  });
  agregarEvento(b, s.folioWeb, perfil, "Canceló la solicitud", s.estatus, "CANCELADA", motivo);
  await b.commit();
}

/** Elimina recursivamente cualquier propiedad `undefined` antes de escribir en Firestore. */
function limpiarUndefinedFirestore<T>(valor: T): T {
  if (Array.isArray(valor)) {
    return valor
      .filter((item) => item !== undefined)
      .map((item) => limpiarUndefinedFirestore(item)) as unknown as T;
  }
  if (valor && typeof valor === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = limpiarUndefinedFirestore(v);
      }
    }
    return out as T;
  }
  return valor;
}

export async function guardarComparativas(
  perfil: Perfil,
  s: Solicitud,
  comparativas: OfertaProveedor[],
  comentario = ""
) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    comparativas: limpiarUndefinedFirestore(comparativas),
    actualizadaEn: Date.now(),
  });
  agregarEvento(
    b,
    s.folioWeb,
    perfil,
    "Actualizó comparativa de proveedores",
    null,
    null,
    comentario || `${comparativas.length} oferta(s) registrada(s)`
  );
  await b.commit();
}

export async function guardarPartidas(
  perfil: Perfil,
  s: Solicitud,
  partidas: Partida[],
  comentario: string,
  codigosNuevos: { articulo: string; codigoLocal: string }[] = []
) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    partidas: limpiarUndefinedFirestore(partidas),
    actualizadaEn: Date.now(),
  });
  for (const c of codigosNuevos) b.set(doc(db, "codigosExternos", c.articulo), { LOCAL: c.codigoLocal });
  agregarEvento(b, s.folioWeb, perfil, "Normalizó partidas", null, null, comentario);
  await b.commit();
}

export async function marcarExportadas(perfil: Perfil, lote: Solicitud[], archivo: string) {
  for (let i = 0; i < lote.length; i += 200) {
    const b = writeBatch(db);
    const ahora = Date.now();
    for (const s of lote.slice(i, i + 200)) {
      b.update(doc(db, "solicitudes", s.folioWeb), {
        estatus: "EXPORTADA",
        exportadaEn: ahora,
        actualizadaEn: ahora,
      });
      agregarEvento(b, s.folioWeb, perfil, "Exportó a CSV", s.estatus, "EXPORTADA", archivo);
    }
    await b.commit();
  }
}

export const pendienteDeExportar = (s: Solicitud) => s.estatus === "APROBADA";

export async function exportarLote(perfil: Perfil, lote: Solicitud[], catalogos: Catalogos) {
  const ahora = new Date();
  const base = nombreArchivoCsv(ahora).replace(/\.csv$/, "");
  const csv = csvV1(lote, catalogos.familias);
  const pdf = await pdfSolicitudes(lote, catalogos.familias, catalogos.areas, catalogos.proyectos);

  descargar(`${base}.csv`, csv);
  descargar(`${base}.pdf`, pdf, "application/pdf");

  const porMarcar = lote.filter(pendienteDeExportar);
  if (porMarcar.length) await marcarExportadas(perfil, porMarcar, `${base}.csv`);
  return { archivo: `${base}.csv`, marcadas: porMarcar.length };
}

export async function devolverSolicitud(perfil: Perfil, s: Solicitud, motivo: string) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    estatus: "BORRADOR",
    motivoRechazo: motivo,
    actualizadaEn: Date.now(),
  });
  agregarEvento(b, s.folioWeb, perfil, "Devolvió la solicitud para corrección", s.estatus, "BORRADOR", motivo);
  await b.commit();
}

// ---------- Aprobación (Etapa 1) ----------

export async function aprobarSolicitud(perfil: Perfil, s: Solicitud, comentario: string) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    estatus: "APROBADA",
    aprobadaPor: perfil.nombre,
    fechaAprobacion: hoyIso(),
    actualizadaEn: Date.now(),
  });
  agregarEvento(b, s.folioWeb, perfil, "Aprobó la solicitud", s.estatus, "APROBADA", comentario);
  await b.commit();
}

export async function rechazarSolicitud(perfil: Perfil, s: Solicitud, motivo: string) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    estatus: "RECHAZADA",
    motivoRechazo: motivo,
    actualizadaEn: Date.now(),
  });
  agregarEvento(b, s.folioWeb, perfil, "Rechazó la solicitud", s.estatus, "RECHAZADA", motivo);
  await b.commit();
}

// ---------- Cotización y Autorización del Gasto (Etapa 2) ----------

export interface DatosCotizacion {
  monto: number;
  proveedor: string;
  referencia: string;
  motivos: MotivoEscalamiento[];
}

export function motivosDe(perfil: Perfil, s: Solicitud, marcados: MotivoEscalamiento[]): MotivoEscalamiento[] {
  const m = new Set(marcados);
  if (s.solicitanteUid === perfil.uid && !perfil.esAdminSistema) m.add("SOLICITA_COMPRAS");
  return [...m];
}

export async function registrarCotizacion(
  perfil: Perfil,
  s: Solicitud,
  d: DatosCotizacion,
  config: ConfigAprobaciones
) {
  const motivos = motivosDe(perfil, s, d.motivos);
  const nivel = nivelRequerido(d.monto, motivos, config);
  const ahora = Date.now();
  const sola = nivel === "compras";
  const autorizacion: Autorizacion = {
    monto: d.monto,
    proveedor: d.proveedor.trim(),
    referencia: d.referencia.trim(),
    motivos,
    nivel,
    registradaPor: perfil.nombre,
    registradaEn: ahora,
    resueltaPor: sola ? perfil.nombre : "",
    resueltaEn: sola ? ahora : null,
    comentario: "",
  };
  const estatus: Estatus = sola ? "AUTORIZADA" : "EN_AUTORIZACION";
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), { estatus, autorizacion, actualizadaEn: ahora });
  agregarEvento(
    b,
    s.folioWeb,
    perfil,
    sola
      ? "Registró la cotización y autorizó la compra"
      : `Registró la cotización y la envió a autorización (${NIVELES[nivel]})`,
    s.estatus,
    estatus,
    `${pesos(d.monto)} sin IVA · ${autorizacion.proveedor}${
      autorizacion.referencia ? ` · ${autorizacion.referencia}` : ""
    }`
  );
  await b.commit();
  return nivel;
}

export type Decision = "AUTORIZADA" | "RECHAZADA" | "EN_COMPARATIVA";

export async function resolverAutorizacion(
  perfil: Perfil,
  s: Solicitud,
  decision: Decision,
  comentario: string
) {
  if (!s.autorizacion) throw new Error("La solicitud no tiene cotización.");
  const ahora = Date.now();
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    estatus: decision,
    autorizacion: { ...s.autorizacion, resueltaPor: perfil.nombre, resueltaEn: ahora, comentario },
    ...(decision === "RECHAZADA" && { motivoRechazo: comentario }),
    actualizadaEn: ahora,
  });
  const accion = {
    AUTORIZADA: "Autorizó la compra",
    RECHAZADA: "Rechazó la compra",
    EN_COMPARATIVA: "Pidió otra cotización",
  }[decision];
  agregarEvento(b, s.folioWeb, perfil, accion, s.estatus, decision, comentario);
  await b.commit();
}

export async function cambiarAvance(
  perfil: Perfil,
  s: Solicitud,
  estatus: Estatus,
  folioSistemaLocal: string,
  comentario: string,
  accion = "Actualizó el avance"
) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    estatus,
    folioSistemaLocal: folioSistemaLocal.trim(),
    actualizadaEn: Date.now(),
  });
  agregarEvento(b, s.folioWeb, perfil, accion, s.estatus, estatus, comentario);
  await b.commit();
}

export async function cambiarUrgenciaSolicitud(
  perfil: Perfil,
  s: Solicitud,
  urgencia: "NORMAL" | "URGENTE",
  justificacion = ""
) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), {
    urgencia,
    justificacionUrgencia: urgencia === "URGENTE" ? justificacion.trim() || "Priorizada por Compras" : "",
    actualizadaEn: Date.now(),
  });
  agregarEvento(
    b,
    s.folioWeb,
    perfil,
    urgencia === "URGENTE" ? "Marcó la solicitud como URGENTE" : "Cambió urgencia a NORMAL",
    s.estatus,
    s.estatus,
    justificacion.trim()
  );
  await b.commit();
}

export async function registrarEventoSurtidoAlmacen(
  perfil: Perfil,
  s: Solicitud,
  folioVale: string,
  detalle: string
) {
  const b = writeBatch(db);
  b.update(doc(db, "solicitudes", s.folioWeb), { actualizadaEn: Date.now() });
  agregarEvento(
    b,
    s.folioWeb,
    perfil,
    `Emitió Vale de Almacén (${folioVale})`,
    s.estatus,
    s.estatus,
    detalle
  );
  await b.commit();
}

export async function importarRetornoEstatus(
  perfil: Perfil,
  filas: FilaRetornoEstatus[],
  solicitudesActuales: Solicitud[],
  config?: ConfigAprobaciones
): Promise<{ actualizadas: number; omitidas: string[] }> {
  const mapa = new Map(solicitudesActuales.map((s) => [s.folioWeb, s]));
  const omitidas: string[] = [];
  let actualizadas = 0;
  // Si el gerente tiene monto libre (o umbrales en $0), el retorno CSV del sistema local
  // fluye directo sin exigir formulario previo de autorización en el portal.
  const modoMontoLibre =
    !config || config.gerenteMontoLibre !== false || (config.umbralCompras ?? 0) <= 0;

  for (let i = 0; i < filas.length; i += 200) {
    const b = writeBatch(db);
    const ahora = Date.now();
    let enBatch = 0;

    for (const f of filas.slice(i, i + 200)) {
      const s = mapa.get(f.folioWeb);
      if (!s) {
        omitidas.push(`Línea ${f.renglonArchivo} (${f.folioWeb}): No existe la solicitud en el portal.`);
        continue;
      }
      // Regla Contrato v1: Solo exigir autorización previa si Dirección activó topes > $0 en matriz
      const requiereAutorizacionPrevia =
        !modoMontoLibre &&
        s.modalidad === "COMPRA" &&
        (f.estatus === "OC_PARCIAL" || f.estatus === "OC_GENERADA" || f.estatus === "ENTREGADA");
      const tieneAutorizacion =
        s.estatus === "AUTORIZADA" ||
        s.estatus === "OC_PARCIAL" ||
        s.estatus === "OC_GENERADA" ||
        s.estatus === "ENTREGADA" ||
        Boolean(s.autorizacion?.resueltaEn);

      if (requiereAutorizacionPrevia && !tieneAutorizacion) {
        omitidas.push(
          `Línea ${f.renglonArchivo} (${f.folioWeb}): No se puede pasar a ${f.estatus} porque la compra aún no está AUTORIZADA (tope activo en matriz).`
        );
        continue;
      }

      b.update(doc(db, "solicitudes", s.folioWeb), {
        estatus: f.estatus,
        ...(f.folioSistemaLocal && { folioSistemaLocal: f.folioSistemaLocal }),
        ...(f.estatus === "CANCELADA" && f.comentario && { motivoCancelacion: f.comentario }),
        actualizadaEn: ahora,
      });

      const detalle = [
        f.folioSistemaLocal ? `Folio local: ${f.folioSistemaLocal}` : "",
        f.fechaHora ? `Fecha local: ${f.fechaHora}` : "",
        f.comentario || "",
      ]
        .filter(Boolean)
        .join(" · ");

      agregarEvento(
        b,
        s.folioWeb,
        perfil,
        "Retorno de estatus importado (CSV v1)",
        s.estatus,
        f.estatus,
        detalle
      );
      enBatch++;
      actualizadas++;
    }

    if (enBatch > 0) {
      await b.commit();
    }
  }

  return { actualizadas, omitidas };
}

// ---------- Catálogo de Artículos ----------

export async function crearArticulo(datos: Omit<Articulo, "id">, codigoLocal: string) {
  const refContador = doc(db, "counters", "CAT");
  return runTransaction(db, async (tx) => {
    const c = await tx.get(refContador);
    const n = (c.exists() ? ((c.data().ultimo as number) ?? ARTICULOS_SEMILLA.length) : ARTICULOS_SEMILLA.length) + 1;
    const id = `CAT-${String(n).padStart(5, "0")}`;
    tx.set(doc(db, "articulos", id), datos);
    if (codigoLocal.trim()) tx.set(doc(db, "codigosExternos", id), { LOCAL: codigoLocal.trim() });
    tx.set(refContador, { ultimo: n }, { merge: true });
    return id;
  });
}

export async function actualizarArticulo(id: string, datos: Omit<Articulo, "id">, codigoLocal: string) {
  const b = writeBatch(db);
  b.set(doc(db, "articulos", id), datos);
  if (codigoLocal.trim()) b.set(doc(db, "codigosExternos", id), { LOCAL: codigoLocal.trim() });
  else b.delete(doc(db, "codigosExternos", id));
  await b.commit();
}

export async function guardarFamilia(codigo: string, datos: Omit<Familia, "codigo">) {
  await setDoc(doc(db, "familias", codigo), datos);
}

export async function eliminarArea(codigo: string) {
  await deleteDoc(doc(db, "areas", codigo));
}

export async function eliminarProyecto(codigo: string) {
  await deleteDoc(doc(db, "proyectos", codigo));
}
