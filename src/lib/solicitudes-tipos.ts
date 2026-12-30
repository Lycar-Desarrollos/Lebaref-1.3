// Modelo de datos del Módulo de Solicitudes de Material e Insumos (Contrato v1).
// Integrado con la estructura de usuarios de Lebaref 1.1.

export type Rol = "solicitante" | "jefe" | "compras" | "director" | "direccion" | "admin";

export const ROLES: { valor: Rol; etiqueta: string; ayuda: string }[] = [
  { valor: "solicitante", etiqueta: "Solicitante", ayuda: "Crea y da seguimiento a sus propias solicitudes." },
  { valor: "jefe", etiqueta: "Jefe de Área", ayuda: "Aprueba las solicitudes de su área/departamento." },
  { valor: "compras", etiqueta: "Encargado de Compras", ayuda: "Ve todas las solicitudes, revisa, normaliza PRD, exporta CSV/PDF, cotiza y autoriza hasta su monto." },
  { valor: "director", etiqueta: "Director Operativo", ayuda: "Autoriza compras arriba del monto de Compras y excepciones; puede aprobar por cualquier área." },
  { valor: "direccion", etiqueta: "Dirección General", ayuda: "Autoriza las compras del nivel más alto (y también las del Director)." },
  { valor: "admin", etiqueta: "Administrador", ayuda: "Acceso completo a todas las solicitudes, catálogos y configuración." },
];

export const ROLES_APROBADORES: Rol[] = ["jefe", "director", "direccion", "admin"];

export interface Perfil {
  uid: string;
  nombre: string;
  correo: string;
  telefono: string;
  rol: Rol;
  area: string;
  activo: boolean;
  esAdminSistema?: boolean;
  esEncargadoCompras?: boolean;
  esJefeArea?: boolean;
  esDirector?: boolean;
  esDireccion?: boolean;
}

export interface Area {
  codigo: string;
  nombre: string;
  activa: boolean;
}

export interface Proyecto {
  codigo: string;
  nombre: string;
  activo: boolean;
}

export type TipoAtributo = "texto" | "numero" | "opciones";

export interface AtributoFamilia {
  clave: string;
  etiqueta: string;
  tipo: TipoAtributo;
  opciones?: string[];
  obligatorio: boolean;
  sufijo?: string;
}

export interface Familia {
  codigo: string;
  nombre: string;
  unidadSugerida: string;
  atributos: AtributoFamilia[];
  activa: boolean;
}

export interface Articulo {
  id: string;
  familia: string;
  nombre: string;
  atributos: Record<string, string>;
  unidad: string;
  sinonimos: string[];
  activo: boolean;
}

export type Modalidad = "COMPRA" | "COTIZACION";
export type Urgencia = "NORMAL" | "URGENTE";
export type LugarEntrega = "ALMACEN" | "OBRA" | "FORANEO";

export type Estatus =
  | "BORRADOR"
  | "ENVIADA"
  | "RECHAZADA"
  | "APROBADA"
  | "EXPORTADA"
  | "IMPORTADA"
  | "EN_COMPARATIVA"
  | "EN_AUTORIZACION"
  | "AUTORIZADA"
  | "OC_PARCIAL"
  | "OC_GENERADA"
  | "LISTO_ALMACEN"
  | "ENTREGADA"
  | "CANCELADA";

export type Tono = "gris" | "azul" | "verde" | "ambar" | "rojo" | "morado";

export const ESTATUS: Record<Estatus, { etiqueta: string; tono: Tono; badgeClass: string }> = {
  BORRADOR: {
    etiqueta: "Borrador",
    tono: "gris",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
  ENVIADA: {
    etiqueta: "Por aprobar",
    tono: "azul",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  },
  RECHAZADA: {
    etiqueta: "Rechazada",
    tono: "rojo",
    badgeClass: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
  },
  APROBADA: {
    etiqueta: "Aprobada",
    tono: "azul",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  },
  EXPORTADA: {
    etiqueta: "Exportada",
    tono: "morado",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800",
  },
  IMPORTADA: {
    etiqueta: "Importada",
    tono: "morado",
    badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800",
  },
  EN_COMPARATIVA: {
    etiqueta: "En comparativa",
    tono: "ambar",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  EN_AUTORIZACION: {
    etiqueta: "Por autorizar compra",
    tono: "ambar",
    badgeClass: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800",
  },
  AUTORIZADA: {
    etiqueta: "Compra autorizada",
    tono: "verde",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  OC_PARCIAL: {
    etiqueta: "OC parcial",
    tono: "ambar",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  OC_GENERADA: {
    etiqueta: "OC generada",
    tono: "verde",
    badgeClass: "bg-green-100 text-green-800 border-green-300 dark:bg-green-950/60 dark:text-green-300 dark:border-green-800",
  },
  LISTO_ALMACEN: {
    etiqueta: "Listo en Almacén",
    tono: "azul",
    badgeClass: "bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800",
  },
  ENTREGADA: {
    etiqueta: "Entregada",
    tono: "verde",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800",
  },
  CANCELADA: {
    etiqueta: "Cancelada",
    tono: "rojo",
    badgeClass: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
  },
};

export const QUE_SIGUE: Partial<Record<Estatus, string>> = {
  BORRADOR: "Aún no se envía. Complétala y envíala a aprobación.",
  ENVIADA: "Esperando la aprobación del jefe de área.",
  APROBADA: "Aprobada. El Encargado de Compras la va a procesar.",
  EXPORTADA: "Compras la está cotizando.",
  IMPORTADA: "Compras la está cotizando.",
  EN_COMPARATIVA: "Compras está comparando proveedores.",
  EN_AUTORIZACION: "Cotizada. Esperando autorización del gasto por Dirección.",
  AUTORIZADA: "Compra autorizada (aún no pasar a almacén; pendiente de compra o surtido).",
  OC_PARCIAL: "Orden de compra parcial generada. En espera de llegada a almacén.",
  OC_GENERADA: "Orden de compra generada. En espera de llegada del proveedor.",
  LISTO_ALMACEN: "¡Tu material ya está listo en Almacén! Puedes pasar a recogerlo y firmar tu Vale de Salida.",
};

export const MODALIDADES: Record<Modalidad, string> = {
  COMPRA: "Requerimiento de compra",
  COTIZACION: "Solo cotización / presupuesto",
};

export const URGENCIAS: Record<Urgencia, string> = {
  NORMAL: "Normal",
  URGENTE: "Urgente",
};

export const LUGARES: Record<LugarEntrega, string> = {
  ALMACEN: "Recoger en almacén",
  OBRA: "Entrega en obra",
  FORANEO: "Envío foráneo",
};

export type NivelAutorizacion = "compras" | "director" | "direccion";

export const NIVELES: Record<NivelAutorizacion, string> = {
  compras: "Gerente / Encargado de Compras",
  director: "Director Operativo",
  direccion: "Dirección General",
};

export type MotivoEscalamiento = "PROVEEDOR_UNICO" | "FUERA_PRESUPUESTO" | "SOLICITA_COMPRAS";

export const MOTIVOS_ESCALAMIENTO: Record<MotivoEscalamiento, string> = {
  PROVEEDOR_UNICO: "Proveedor único / sin 3 cotizaciones",
  FUERA_PRESUPUESTO: "Fuera del presupuesto del proyecto",
  SOLICITA_COMPRAS: "La solicitud es del propio Compras",
};

export interface Autorizacion {
  monto: number;
  proveedor: string;
  referencia: string;
  motivos: MotivoEscalamiento[];
  nivel: NivelAutorizacion;
  registradaPor: string;
  registradaEn: number;
  resueltaPor: string;
  resueltaEn: number | null;
  comentario: string;
}

export interface ConfigAprobaciones {
  gerenteMontoLibre?: boolean;
  bloquearFinDeSemana?: boolean;
  umbralCompras: number;
  umbralDireccion: number;
  horasRecordatorio: number;
  horasRecordatorioUrgente: number;
  recordatoriosAntesDeEscalar: number;
  diasSinMovimiento: number;
  correosCxp: string[];
  horaInicio: number;
  horaFin: number;
  diasHabiles: number[];
}

export const CONFIG_APROBACIONES_INICIAL: ConfigAprobaciones = {
  gerenteMontoLibre: true,
  bloquearFinDeSemana: true,
  umbralCompras: 0,
  umbralDireccion: 0,
  horasRecordatorio: 24,
  horasRecordatorioUrgente: 4,
  recordatoriosAntesDeEscalar: 2,
  diasSinMovimiento: 3,
  correosCxp: [],
  horaInicio: 8,
  horaFin: 19,
  diasHabiles: [1, 2, 3, 4, 5],
};

/** Devuelve true si la fecha cae en Sábado (6) o Domingo (0) en hora local. */
export function esFinDeSemana(fecha: Date = new Date()): boolean {
  const dia = fecha.getDay();
  return dia === 0 || dia === 6;
}

export function nivelRequerido(
  monto: number,
  motivos: MotivoEscalamiento[],
  c: Pick<ConfigAprobaciones, "gerenteMontoLibre" | "umbralCompras" | "umbralDireccion">
): NivelAutorizacion {
  // Si el Gerente de Compras tiene monto libre (por defecto activo, o umbralCompras === 0),
  // autoriza directamente sin depender de Dirección General.
  if (c.gerenteMontoLibre !== false || c.umbralCompras <= 0) return "compras";
  if (c.umbralDireccion > 0 && monto > c.umbralDireccion) return "direccion";
  if (monto > c.umbralCompras || motivos.length > 0) return "director";
  return "compras";
}

export interface Partida {
  renglon: number;
  familia: string;
  articuloCatalogo: string;
  descripcion: string;
  atributos: Record<string, string>;
  especificacion: string;
  marcaModeloRef: string;
  cantidad: number;
  unidad: string;
  precioRefSinIva: number | null;
  notasUso: string;
  adjuntos: string[];
  codigoLocal: string;
}

export interface PartidaCotizadaOferta {
  descripcion: string;
  cantidad: number;
  unidad: string;
  precioUnitario: number;
}

export interface OfertaProveedor {
  id: string;
  proveedor: string;
  rfc?: string;
  montoSinIva: number;
  tiempoEntrega: string;
  condicionesPago: string;
  garantia: string;
  referencia: string;
  notas: string;
  seleccionada?: boolean;
  registradaPor: string;
  registradaEn: number;
  // Campos enriquecidos (opcionales, 100% retrocompatibles)
  supplierId?: string;
  contacto?: string;
  telefono?: string;
  correo?: string;
  moneda?: "MXN" | "USD";
  tipoCambio?: number;
  ivaPorcentaje?: number;
  flete?: number;
  descuentoPorcentaje?: number;
  montoTotalConIva?: number;
  vigencia?: string;
  disponibilidad?: "EN_STOCK" | "SOBRE_PEDIDO" | "IMPORTACION";
  partidasCotizadas?: PartidaCotizadaOferta[];
  visibleParaSolicitante?: boolean;
}

export interface Solicitud {
  version: 1;
  folioWeb: string;
  codigoCorporativo?: string;
  claveNumerica?: string;
  empresa?: "LBF" | "CLF";
  modalidad: Modalidad;
  area: string;
  solicitanteUid: string;
  solicitante: { nombre: string; correo: string; telefono: string };
  personaRecibe: string;
  proyecto: string;
  fechaRequerida: string;
  urgencia: Urgencia;
  justificacionUrgencia: string;
  lugarEntrega: LugarEntrega;
  direccionEntrega: string;
  observaciones: string;
  aprobadaPor: string;
  fechaAprobacion: string;
  estatus: Estatus;
  folioSistemaLocal: string;
  motivoCancelacion: string;
  motivoRechazo?: string;
  autorizacion?: Autorizacion | null;
  comparativas?: OfertaProveedor[];
  partidas: Partida[];
  creadaEn: number;
  actualizadaEn: number;
  enviadaEn: number | null;
  exportadaEn: number | null;
}

export interface Evento {
  id: string;
  usuarioUid: string;
  usuarioNombre: string;
  fecha: number;
  accion: string;
  estatusAnterior: Estatus | null;
  estatusNuevo: Estatus | null;
  comentario: string;
}

export const UNIDADES_INICIALES = [
  "Pieza", "Metro", "Kilogramo", "Gramo", "Litro", "Mililitro", "Galón",
  "Cubeta", "Bote", "Cartucho", "Paquete", "Caja", "Rollo", "Bolsa", "Bulto",
  "Juego", "Par", "Barra", "Tramo", "Hoja", "Metro cuadrado", "Metro cúbico",
  "Servicio",
];

// ---------- Semilla inicial de Áreas, Proyectos, Familias y Artículos ----------

export const AREAS_SEMILLA: Area[] = [
  { codigo: "HVAC", nombre: "HVAC", activa: true },
  { codigo: "ELECTRICO", nombre: "Eléctrico", activa: true },
  { codigo: "OBRA-CIVIL", nombre: "Obra Civil", activa: true },
  { codigo: "MANTENIMIENTO", nombre: "Mantenimiento", activa: true },
  { codigo: "ADMINISTRACION", nombre: "Administración", activa: true },
];

export const PROYECTOS_SEMILLA: Proyecto[] = [
  { codigo: "USO-INTERNO", nombre: "Uso interno", activo: true },
];

const op = (clave: string, etiqueta: string, opciones: string[], obligatorio = true, sufijo = ""): AtributoFamilia =>
  ({ clave, etiqueta, tipo: "opciones", opciones, obligatorio, ...(sufijo ? { sufijo } : {}) });
const tx = (clave: string, etiqueta: string, obligatorio = false, sufijo = ""): AtributoFamilia =>
  ({ clave, etiqueta, tipo: "texto", obligatorio, ...(sufijo ? { sufijo } : {}) });

export const FAMILIAS_SEMILLA: Familia[] = [
  {
    codigo: "HVAC-COB",
    nombre: "Tubería de cobre",
    unidadSugerida: "Tramo",
    activa: true,
    atributos: [
      op("tipo", "Tipo", ["L", "M", "K", "Flexible"]),
      op("diametro", "Diámetro", ['1/4"', '3/8"', '1/2"', '5/8"', '3/4"', '7/8"', '1 1/8"', '1 3/8"']),
      tx("largo", "Largo / presentación"),
    ],
  },
  {
    codigo: "HVAC-REF",
    nombre: "Refrigerantes",
    unidadSugerida: "Pieza",
    activa: true,
    atributos: [
      op("gas", "Gas", ["R-410A", "R-32", "R-22", "R-134a", "R-404A", "R-407C"]),
      tx("presentacion", "Presentación", true),
    ],
  },
  {
    codigo: "HVAC-AIS",
    nombre: "Aislamiento térmico",
    unidadSugerida: "Tramo",
    activa: true,
    atributos: [
      tx("diametro", "Diámetro interior", true),
      tx("espesor", "Espesor"),
    ],
  },
  {
    codigo: "HVAC-DUC",
    nombre: "Ductería y lámina",
    unidadSugerida: "Pieza",
    activa: true,
    atributos: [
      tx("calibre", "Calibre"),
      tx("medida", "Medida", true),
    ],
  },
  {
    codigo: "ELE-CAB",
    nombre: "Cables y conductores",
    unidadSugerida: "Metro",
    activa: true,
    atributos: [
      op("calibre", "Calibre", ["18", "16", "14", "12", "10", "8", "6", "4", "2", "1/0", "2/0"], true, "AWG"),
      op("tipo", "Tipo", ["THW", "THHW", "Uso rudo", "Desnudo", "Dúplex", "Control"]),
      tx("hilos", "Número de hilos"),
      tx("color", "Color"),
    ],
  },
  {
    codigo: "ELE-CAN",
    nombre: "Canalización eléctrica",
    unidadSugerida: "Tramo",
    activa: true,
    atributos: [
      op("tipo", "Tipo", ["PVC", "Pared delgada", "Pared gruesa", "Flexible", "Charola"]),
      tx("diametro", "Diámetro / medida", true),
    ],
  },
  {
    codigo: "ELE-PRO",
    nombre: "Protecciones eléctricas",
    unidadSugerida: "Pieza",
    activa: true,
    atributos: [
      op("polos", "Polos", ["1", "2", "3"]),
      tx("amperes", "Capacidad", true, "A"),
    ],
  },
  { codigo: "ELE-ACC", nombre: "Accesorios eléctricos", unidadSugerida: "Pieza", activa: true, atributos: [] },
  {
    codigo: "RED-CAB",
    nombre: "Cableado de red y CCTV",
    unidadSugerida: "Rollo",
    activa: true,
    atributos: [
      op("categoria", "Categoría", ["Cat 5e", "Cat 6", "Cat 6A", "Coaxial", "Fibra óptica"]),
      op("uso", "Uso", ["Interior", "Exterior"], false),
    ],
  },
  {
    codigo: "PLO",
    nombre: "Plomería e hidráulica",
    unidadSugerida: "Pieza",
    activa: true,
    atributos: [
      op("material", "Material", ["PVC", "CPVC", "Cobre", "Galvanizado", "PPR", "Polietileno"]),
      tx("diametro", "Diámetro", true),
    ],
  },
  { codigo: "OBC", nombre: "Materiales de obra civil", unidadSugerida: "Bulto", activa: true, atributos: [] },
  {
    codigo: "TOR",
    nombre: "Tornillería y fijación",
    unidadSugerida: "Pieza",
    activa: true,
    atributos: [
      tx("medida", "Medida", true),
      tx("material", "Material / acabado"),
    ],
  },
  {
    codigo: "EPP",
    nombre: "Equipo de protección personal",
    unidadSugerida: "Pieza",
    activa: true,
    atributos: [
      op("talla", "Talla", ["CH", "M", "G", "XG", "Unitalla", "No aplica"], false),
      tx("norma", "Nivel / norma"),
    ],
  },
  {
    codigo: "PIN",
    nombre: "Pinturas e impermeabilizantes",
    unidadSugerida: "Cubeta",
    activa: true,
    atributos: [
      tx("color", "Color"),
      tx("acabado", "Acabado"),
    ],
  },
  { codigo: "CON", nombre: "Consumibles de instalación", unidadSugerida: "Pieza", activa: true, atributos: [] },
  { codigo: "HER", nombre: "Herramienta (compra)", unidadSugerida: "Pieza", activa: true, atributos: [] },
  { codigo: "OTR", nombre: "Otros", unidadSugerida: "Pieza", activa: true, atributos: [] },
];

export const ARTICULOS_SEMILLA: (Omit<Articulo, "id"> & { prd?: string })[] = [
  {
    familia: "HVAC-COB",
    nombre: 'Tubo de cobre rígido tipo L 1/2" x 6.10 m',
    unidad: "Tramo",
    atributos: { tipo: "L", diametro: '1/2"', largo: "6.10 m" },
    sinonimos: ["cobre 1/2", "tubo L media"],
    activo: true,
  },
  {
    familia: "HVAC-COB",
    nombre: 'Tubo de cobre rígido tipo L 3/4" x 6.10 m',
    unidad: "Tramo",
    atributos: { tipo: "L", diametro: '3/4"', largo: "6.10 m" },
    sinonimos: ["cobre 3/4"],
    activo: true,
  },
  {
    familia: "ELE-CAB",
    nombre: "Cable de uso rudo 3x12 AWG 600V",
    unidad: "Rollo",
    atributos: { calibre: "12", tipo: "Uso rudo", hilos: "3" },
    sinonimos: ["cable 3x12", "uso rudo 12"],
    activo: true,
  },
  {
    familia: "ELE-CAB",
    nombre: "Cable THW calibre 12 AWG",
    unidad: "Metro",
    atributos: { calibre: "12", tipo: "THW" },
    sinonimos: ["thw 12"],
    activo: true,
  },
  {
    familia: "EPP",
    nombre: "Guante de nitrilo anticorte nivel 5",
    unidad: "Par",
    atributos: { talla: "G", norma: "Nivel 5" },
    sinonimos: ["guante anticorte"],
    activo: true,
  },
  {
    familia: "HVAC-REF",
    nombre: "Refrigerante R-410A",
    unidad: "Pieza",
    atributos: { gas: "R-410A", presentacion: "Boya 11.3 kg" },
    sinonimos: ["gas 410", "freon 410"],
    activo: true,
  },
];

// ---------- Mapeo de perfil desde users/{uid} de Lebaref 1.1 ----------

export function normalizarCodigoArea(dep?: string): string {
  if (!dep) return "HVAC";
  const u = dep.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (u.includes("HVAC") || u.includes("AIRE") || u.includes("REFRIG")) return "HVAC";
  if (u.includes("ELEC")) return "ELECTRICO";
  if (u.includes("CIVIL") || u.includes("OBRA")) return "OBRA-CIVIL";
  if (u.includes("MANT")) return "MANTENIMIENTO";
  if (u.includes("ADMIN") || u.includes("COMPRA") || u.includes("DIREC")) return "ADMINISTRACION";
  return u.replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "HVAC";
}

export function mapearPerfilLebaref(
  uid: string,
  userData: Record<string, any> | null | undefined,
  authUser?: { displayName?: string | null; email?: string | null } | null
): Perfil {
  const perms: Record<string, boolean> = userData?.permissions || {};
  const isAdmin = userData?.role === "admin";
  const esEncargadoCompras =
    isAdmin ||
    Boolean(
      perms.purchase_requests_encargado ||
      perms.purchase_requests_all
    );
  const esDireccion = isAdmin || Boolean(perms.purchase_requests_direccion);
  const esDirector = isAdmin || Boolean(perms.purchase_requests_director);
  const esJefeArea = Boolean(perms.purchase_requests_jefe);

  let rol: Rol = "solicitante";
  if (isAdmin) {
    rol = "admin";
  } else if (esEncargadoCompras) {
    rol = "compras";
  } else if (esDireccion) {
    rol = "direccion";
  } else if (esDirector) {
    rol = "director";
  } else if (esJefeArea) {
    rol = "jefe";
  }

  const nombre =
    userData?.displayName ||
    userData?.name ||
    authUser?.displayName ||
    authUser?.email?.split("@")[0] ||
    "Usuario";
  const correo = userData?.email || authUser?.email || "";
  const telefono = userData?.phone || userData?.telefono || "";
  const area = userData?.solicitudesArea || normalizarCodigoArea(userData?.department);

  return {
    uid,
    nombre,
    correo,
    telefono,
    rol,
    area,
    activo: true,
    esAdminSistema: isAdmin,
    esEncargadoCompras,
    esJefeArea,
    esDirector,
    esDireccion,
  };
}
