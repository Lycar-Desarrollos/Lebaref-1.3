// Hooks y persistencia compacta (Firestore 1 doc + localStorage) de la Biblioteca de Ferreterías Locales.
"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import type { ConfigFerreterias, FerreteriaConfig, ProductoFerreteria } from "./ferreterias-utils";

export {
  buildProductoFerreteriaId,
  inferirFamiliaYUnidad,
  seleccionarTiendasInteligente,
  type ConfigFerreterias,
  type FerreteriaConfig,
  type ProductoFerreteria,
  type TipoConsultaFerreteria,
} from "./ferreterias-utils";

export const FERRETERIAS_MERIDA_DEFAULT: FerreteriaConfig[] = [
  {
    id: "boxito",
    nombre: "Grupo Boxito",
    especialidad: "Ferretería / Plomería / Obra Civil",
    ciudad: "Mérida, Yuc.",
    dominio: "boxito.com",
    tipoConsulta: "shopify_live",
    urlBusqueda: "https://boxito.com/search?q={q}",
    activa: true,
    sucursales: "Centro, Macroplaza, Montecristo, Caucel",
  },
  {
    id: "reacsa",
    nombre: "Reacsa HVAC",
    especialidad: "HVAC / Refrigeración",
    ciudad: "Mérida / Nacional",
    dominio: "reacsa.mx",
    tipoConsulta: "shopify_live",
    urlBusqueda: "https://reacsa.mx/search?q={q}",
    activa: true,
  },
  {
    id: "steren",
    nombre: "Steren Mérida",
    especialidad: "Redes / Electrónica / Herramienta",
    ciudad: "Mérida, Yuc.",
    dominio: "steren.com.mx",
    tipoConsulta: "url_paste",
    urlBusqueda: "https://www.steren.com.mx/catalogsearch/result/?q={q}",
    activa: true,
    sucursales: "Centro, Macroplaza, Galerías, Altabrisa",
  },
  {
    id: "refrimart",
    nombre: "Refrimart Mérida",
    especialidad: "HVAC / Refrigeración",
    ciudad: "Mérida, Yuc.",
    dominio: "refrimartmexico.com",
    tipoConsulta: "url_paste",
    urlBusqueda: "https://refrimartmexico.com/?s={q}",
    activa: true,
    telefono: "(999) 923 61 62",
    sucursales: "Altabrisa Plaza Hacienda, Jacinto Canek, Circuito Colonias",
  },
  {
    id: "grupo-ame",
    nombre: "Grupo AME",
    especialidad: "Eléctrico",
    ciudad: "Mérida, Yuc.",
    dominio: "grupo-ame.com",
    tipoConsulta: "url_paste",
    urlBusqueda: "https://grupo-ame.com/?s={q}",
    activa: true,
  },
  {
    id: "niplito",
    nombre: "El Niplito Mérida",
    especialidad: "Plomería / Ferretería",
    ciudad: "Mérida, Yuc.",
    dominio: "elniplito.com.mx",
    tipoConsulta: "url_paste",
    urlBusqueda: "https://elniplito.com.mx/?s={q}",
    activa: true,
    sucursales: "Norte, Sur, Oriente, Periférico, Gran Montejo",
  },
  {
    id: "homedepot",
    nombre: "The Home Depot Mérida",
    especialidad: "Ferretería General / Obra Civil",
    ciudad: "Mérida, Yuc.",
    dominio: "homedepot.com.mx",
    tipoConsulta: "url_paste",
    urlBusqueda: "https://www.homedepot.com.mx/s/{q}",
    activa: true,
  },
  {
    id: "fix-truper",
    nombre: "Fix Ferreterías / Truper Mérida",
    especialidad: "Herramienta / Tornillería / EPP",
    ciudad: "Mérida, Yuc.",
    dominio: "fixferreterias.com",
    tipoConsulta: "catalogo_local",
    urlBusqueda: "https://www.fixferreterias.com/catalogsearch/result/?q={q}",
    activa: true,
  },
  {
    id: "osito",
    nombre: "Ferretería Osito Mérida",
    especialidad: "Ferretería / Plomería / Eléctrico",
    ciudad: "Mérida, Yuc.",
    dominio: "ositodis.mx",
    tipoConsulta: "url_paste",
    urlBusqueda: "https://ositodis.mx/?s={q}",
    activa: false,
  },
];

export const CONFIG_FERRETERIAS_DEFAULT: ConfigFerreterias = {
  ferreterias: FERRETERIAS_MERIDA_DEFAULT,
  mostrarPrecioASolicitantes: false,
};

export const LOCAL_STORAGE_KEY = "lebaref_biblioteca_ferreterias_v1";
export const MAX_BIBLIOTECA_ITEMS = 700;

function leerLocalStorage(): ProductoFerreteria[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProductoFerreteria[]) : [];
  } catch {
    return [];
  }
}

function escribirLocalStorage(items: ProductoFerreteria[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_BIBLIOTECA_ITEMS)));
  } catch {
    // Ignorar si la cuota de localStorage está llena
  }
}

function fusionarListas(remoto: ProductoFerreteria[], local: ProductoFerreteria[]): ProductoFerreteria[] {
  const map = new Map<string, ProductoFerreteria>();
  for (const it of [...local, ...remoto]) {
    if (!it || !it.id) continue;
    const prev = map.get(it.id);
    if (!prev || (it.actualizadoEn ?? 0) >= (prev.actualizadoEn ?? 0)) {
      map.set(it.id, it);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => (b.actualizadoEn ?? 0) - (a.actualizadoEn ?? 0))
    .slice(0, MAX_BIBLIOTECA_ITEMS);
}

function limpiarUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((v) => limpiarUndefined(v)) as unknown as T;
  }
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) out[k] = limpiarUndefined(v);
    }
    return out as T;
  }
  return obj;
}

export function useConfigFerreterias(): { config: ConfigFerreterias; cargando: boolean } {
  const [config, setConfig] = useState<ConfigFerreterias>(CONFIG_FERRETERIAS_DEFAULT);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const ref = doc(db, "config", "ferreterias");
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Partial<ConfigFerreterias>;
          const lista = Array.isArray(d.ferreterias) && d.ferreterias.length > 0
            ? d.ferreterias
            : FERRETERIAS_MERIDA_DEFAULT;
          setConfig({
            ferreterias: lista,
            mostrarPrecioASolicitantes: Boolean(d.mostrarPrecioASolicitantes),
            actualizadaEn: d.actualizadaEn,
          });
        } else {
          setConfig(CONFIG_FERRETERIAS_DEFAULT);
        }
        setCargando(false);
      },
      () => {
        setConfig(CONFIG_FERRETERIAS_DEFAULT);
        setCargando(false);
      }
    );
  }, []);

  return { config, cargando };
}

export function useBibliotecaFerreterias(): { items: ProductoFerreteria[]; cargando: boolean } {
  const [remoto, setRemoto] = useState<ProductoFerreteria[]>([]);
  const [local, setLocal] = useState<ProductoFerreteria[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    setLocal(leerLocalStorage());
    const ref = doc(db, "config", "biblioteca_ferreterias");
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setRemoto(Array.isArray(d?.items) ? (d.items as ProductoFerreteria[]) : []);
        } else {
          setRemoto([]);
        }
        setCargando(false);
      },
      () => {
        setCargando(false);
      }
    );
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onUpdate = () => setLocal(leerLocalStorage());
    window.addEventListener("lebaref-biblioteca-updated", onUpdate);
    window.addEventListener("storage", onUpdate);
    return () => {
      window.removeEventListener("lebaref-biblioteca-updated", onUpdate);
      window.removeEventListener("storage", onUpdate);
    };
  }, []);

  return { items: fusionarListas(remoto, local), cargando };
}

export async function guardarConfigFerreterias(config: ConfigFerreterias): Promise<void> {
  const payload = limpiarUndefined({
    ferreterias: config.ferreterias,
    mostrarPrecioASolicitantes: Boolean(config.mostrarPrecioASolicitantes),
    actualizadaEn: Date.now(),
  });
  await setDoc(doc(db, "config", "ferreterias"), payload);
}

export async function memorizarProductoFerreteria(
  prod: ProductoFerreteria,
  itemsActuales: ProductoFerreteria[]
): Promise<ProductoFerreteria[]> {
  const ahora = Date.now();
  const base = fusionarListas(itemsActuales, leerLocalStorage());
  const existente = base.find((it) => it.id === prod.id);
  const actualizado: ProductoFerreteria = {
    ...prod,
    actualizadoEn: ahora,
    vecesUsado: (existente?.vecesUsado ?? 0) + 1,
  };
  const merged = [actualizado, ...base.filter((it) => it.id !== prod.id)].slice(0, MAX_BIBLIOTECA_ITEMS);

  escribirLocalStorage(merged);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("lebaref-biblioteca-updated"));
  }

  try {
    await setDoc(
      doc(db, "config", "biblioteca_ferreterias"),
      limpiarUndefined({ version: ahora, actualizadaEn: ahora, items: merged })
    );
  } catch {
    // Silencioso para roles solicitante sin permiso de escritura en config/*
  }

  return merged;
}

export async function importarProductosFerreteriaLote(
  nuevos: ProductoFerreteria[],
  itemsActuales: ProductoFerreteria[]
): Promise<ProductoFerreteria[]> {
  const ahora = Date.now();
  const merged = fusionarListas(
    nuevos.map((n) => ({ ...n, actualizadoEn: ahora })),
    fusionarListas(itemsActuales, leerLocalStorage())
  );
  escribirLocalStorage(merged);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("lebaref-biblioteca-updated"));
  }
  await setDoc(
    doc(db, "config", "biblioteca_ferreterias"),
    limpiarUndefined({ version: ahora, actualizadaEn: ahora, items: merged })
  );
  return merged;
}

export async function eliminarProductoBiblioteca(
  id: string,
  itemsActuales: ProductoFerreteria[]
): Promise<ProductoFerreteria[]> {
  const ahora = Date.now();
  const filtrados = fusionarListas(itemsActuales, leerLocalStorage()).filter((it) => it.id !== id);
  escribirLocalStorage(filtrados);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("lebaref-biblioteca-updated"));
  }
  await setDoc(
    doc(db, "config", "biblioteca_ferreterias"),
    limpiarUndefined({ version: ahora, actualizadaEn: ahora, items: filtrados })
  );
  return filtrados;
}
