// Utilidades isomórficas (cliente + servidor) para el Catálogo de Ferreterías Locales (Mérida, Yuc.).

export type TipoConsultaFerreteria = "shopify_live" | "url_paste" | "catalogo_local";

export interface FerreteriaConfig {
  id: string;
  nombre: string;
  especialidad: string;
  ciudad: string;
  dominio: string;
  tipoConsulta: TipoConsultaFerreteria;
  urlBusqueda?: string;
  activa: boolean;
  telefono?: string;
  sucursales?: string;
}

export interface ProductoFerreteria {
  id: string;
  ferreteriaId: string;
  ferreteriaNombre: string;
  sku: string;
  nombre: string;
  marca: string;
  modelo?: string;
  familiaSugerida: string;
  unidadSugerida: string;
  especificacion?: string;
  precioPublicoConIva: number | null;
  precioRefSinIva: number | null;
  disponible?: boolean | null;
  url: string;
  imagenUrl?: string;
  origen: "consulta_vivo" | "pegado_url" | "excel" | "cfdi";
  actualizadoEn: number;
  vecesUsado: number;
}

export interface ConfigFerreterias {
  ferreterias: FerreteriaConfig[];
  mostrarPrecioASolicitantes: boolean;
  actualizadaEn?: number;
}

function norm(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Clasifica un texto técnico de ferretería en Familia y Unidad de Lebaref. */
export function inferirFamiliaYUnidad(
  texto: string,
  especialidad?: string
): { familia: string; unidad: string } {
  const t = norm(`${texto} ${especialidad || ""}`);
  const desc = norm(texto);

  // Unidad sugerida
  let unidad = "Pieza";
  if (/\brollo\b/.test(desc)) unidad = "Rollo";
  else if (/\btramo\b/.test(desc)) unidad = "Tramo";
  else if (/\b(por metro|metro lineal|x metro|\bmt\b|\bmts\b)\b/.test(desc)) unidad = "Metro";
  else if (/\b(guante|bota|calzado|zapato)\b/.test(desc)) unidad = "Par";
  else if (/\bcubeta\b/.test(desc)) unidad = "Cubeta";
  else if (/\blitro\b|\blt\b/.test(desc)) unidad = "Litro";
  else if (/\bgalon\b/.test(desc)) unidad = "Galón";
  else if (/\bbulto\b|\bsaco\b/.test(desc)) unidad = "Bulto";
  else if (/\bcaja\b/.test(desc)) unidad = "Caja";
  else if (/\bjuego\b|\bkit\b|\bset\b/.test(desc)) unidad = "Juego";
  else if (/\bbolsa\b|\bpaquete\b/.test(desc)) unidad = "Paquete";
  else if (/\bcartucho\b/.test(desc)) unidad = "Cartucho";
  else if (/\bbote\b|\baerosol\b/.test(desc)) unidad = "Bote";

  // Familia sugerida (orden de mayor especificidad a menor)
  if (/\b(refrigerante|r-?410a?|r-?32|r-?22|r-?134a?|r-?404a?|r-?407c?|boya|gas refrigerante)\b/.test(desc)) {
    return { familia: "HVAC-REF", unidad: "Pieza" };
  }
  if (/\b(tubo|tuberia)\b.*\bcobre\b|\bcobre\b.*\b(tubo|tuberia|flexible|rigido)\b/.test(desc)) {
    return { familia: "HVAC-COB", unidad: /rollo/.test(desc) ? "Rollo" : "Tramo" };
  }
  if (/\b(aislamiento|armaflex|rubatex|fibra de vidrio termic|cinta aluminio)\b/.test(desc)) {
    return { familia: "HVAC-AIS", unidad: /rollo/.test(desc) ? "Rollo" : "Tramo" };
  }
  if (/\b(ducto|ducteria|lamina galvaniz|rejilla|difusor)\b/.test(desc)) {
    return { familia: "HVAC-DUC", unidad };
  }
  if (/\b(cat\s?5e?|cat\s?6a?|utp|coaxial|fibra optica|patch cord|rj45|cctv|camara)\b/.test(desc)) {
    return { familia: "RED-CAB", unidad: /rollo/.test(desc) ? "Rollo" : unidad };
  }
  if (/\b(contacto|apagador|placa|clavija|soquet|luminaria|lampara|foco|reflector|led|cinta aislar|cinta electrica)\b/.test(desc)) {
    return { familia: "ELE-ACC", unidad };
  }
  if (/\b(cable|alambre|thw|thhw|uso rudo|duplex|conductor)\b/.test(desc)) {
    return { familia: "ELE-CAB", unidad: /rollo/.test(desc) ? "Rollo" : "Metro" };
  }
  if (/\b(conduit|canaleta|charola|poliducto|tubo pvc electrico|pared delgada|pared gruesa)\b/.test(desc)) {
    return { familia: "ELE-CAN", unidad: /rollo/.test(desc) ? "Rollo" : "Tramo" };
  }
  if (/\b(pastilla|termomagnetico|breaker|interruptor de seguridad|centro de carga|contactor|fusible|qod?)\b/.test(desc)) {
    return { familia: "ELE-PRO", unidad };
  }
  if (/\b(disco|lija|segueta|broca|cinta|soldadura|silicon|pegamento|sellador|estopa|teflon|wd-?40|limpiador|espuma|desengrasante)\b/.test(desc)) {
    return { familia: "CON", unidad };
  }
  if (/\b(guante|casco|lente|goggle|chaleco|arnes|tapones?|careta|bota|respirador|mascarilla|epp)\b/.test(desc)) {
    return { familia: "EPP", unidad: /\b(guante|bota|zapato|calzado)\b/.test(desc) ? "Par" : unidad };
  }
  if (/\b(tornillo|pija|tuerca|arandela|rondana|taquete|clavo|varilla roscada|anclaje|abrazadera|cincho|remache)\b/.test(desc)) {
    return { familia: "TOR", unidad };
  }
  if (/\b(pintura|impermeabilizante|esmalte|vinilica|primer|solvente|thinner|brocha|rodillo|sellador acrilico)\b/.test(desc)) {
    return { familia: "PIN", unidad: /cubeta/.test(desc) ? "Cubeta" : unidad };
  }
  if (/\b(cemento|mortero|yeso|pegazulejo|cal|arena|grava|block|tabique|varilla|alambre recocido)\b/.test(desc)) {
    return { familia: "OBC", unidad: /bulto|saco/.test(desc) ? "Bulto" : unidad };
  }
  if (/\b(pvc|cpvc|ppr|tuboplus|valvula|llave angular|mezcladora|cespol|tinaco|bomba|codo|tee|copla|niple|reduccion|regadera|wc|sanitario|mingitorio|lavabo)\b/.test(desc)) {
    return { familia: "PLO", unidad };
  }
  if (/\b(multimetro|amperimetro|pinza|taladro|rotomartillo|esmeril|esmeriladora|desarmador|martillo|llave stilson|llave inglesa|perico|flexometro|nivel|sierra|caladora|manometro|bomba de vacio|cortatubo|dobladora|pistola de calor|cautin)\b/.test(desc)) {
    return { familia: "HER", unidad };
  }
  if (/hvac|refriger/.test(t) && /minisplit|aire acondicionado|compresor|condensador|evaporador|kit de instalacion/.test(desc)) {
    return { familia: "HVAC-COB", unidad };
  }
  return { familia: "OTR", unidad };
}

export function buildProductoFerreteriaId(ferreteriaId: string, sku: string, nombre: string): string {
  const f = (ferreteriaId || "gen").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 16);
  const raw = (sku || nombre || "item")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${f}__${raw || "ref"}`;
}

/**
 * Enrutamiento inteligente para ahorrar consultas externas:
 * - Términos HVAC / refrigeración especializados consultan Reacsa + Boxito.
 * - Ferretería general (discos, cobre, cable, plomería, herramienta) consulta solo Boxito (1 petición).
 */
export function seleccionarTiendasInteligente(
  query: string,
  ferreteriasActivas: FerreteriaConfig[]
): string[] {
  const liveIds = ferreteriasActivas
    .filter((f) => f.activa && f.tipoConsulta === "shopify_live")
    .map((f) => f.id);
  if (liveIds.length === 0) return [];

  const q = norm(query);
  const esHvacEspecializado =
    /\b(minisplit|aire acondicionado|r-?410|r-?32|r-?22|r-?134|refrigerante|compresor|condensador|evaporador|boya|chiller|termostato|manometro|vacio|kit de instalacion)\b/.test(
      q
    );

  if (esHvacEspecializado) {
    const preferidas = ["reacsa", "boxito"].filter((id) => liveIds.includes(id));
    return preferidas.length > 0 ? preferidas : liveIds;
  }

  if (liveIds.includes("boxito")) return ["boxito"];
  return [liveIds[0]];
}
