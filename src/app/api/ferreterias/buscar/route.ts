import { NextRequest, NextResponse } from "next/server";
import {
  buildProductoFerreteriaId,
  inferirFamiliaYUnidad,
  type ProductoFerreteria,
} from "@/lib/ferreterias-utils";

interface CacheEntry {
  ts: number;
  items: ProductoFerreteria[];
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const CACHE_MAX_ENTRIES = 300;
const searchCache = new Map<string, CacheEntry>();

const SHOPIFY_STORES: Record<string, { nombre: string; domain: string; especialidad: string }> = {
  boxito: {
    nombre: "Grupo Boxito",
    domain: "boxito.com",
    especialidad: "Ferretería / Plomería / Obra Civil",
  },
  reacsa: {
    nombre: "Reacsa HVAC",
    domain: "reacsa.mx",
    especialidad: "HVAC / Refrigeración",
  },
};

function pruneCache() {
  if (searchCache.size <= CACHE_MAX_ENTRIES) return;
  const entries = Array.from(searchCache.entries()).sort((a, b) => a[1].ts - b[1].ts);
  const toDelete = entries.slice(0, searchCache.size - CACHE_MAX_ENTRIES);
  for (const [k] of toDelete) searchCache.delete(k);
}

function extractSkuFromTitleOrId(title: string, rawSku?: string | null, fallbackId?: string | number): string {
  if (rawSku && String(rawSku).trim().length > 0 && !/^\d{10,}$/.test(String(rawSku).trim())) {
    return String(rawSku).trim();
  }
  const cleanTitle = (title || "").trim();
  // Patrón común en Boxito/ferreterías: "... , EV1595" o "... PF5566" o "... 781"
  const commaMatch = cleanTitle.match(/,\s*([A-Z0-9][A-Z0-9\-/]{2,18})\s*$/i);
  if (commaMatch) return commaMatch[1].trim();
  const tailCodeMatch = cleanTitle.match(/\b([A-Z]{1,4}\-?\d{2,6}|\d{3,6})\s*$/i);
  if (tailCodeMatch) return tailCodeMatch[1].trim();
  return fallbackId !== undefined ? String(fallbackId) : "";
}

function normalizeImageUrl(img: string | undefined | null, domain: string): string | undefined {
  if (!img) return undefined;
  const trimmed = String(img).trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("/")) return `https://${domain}${trimmed}`;
  return trimmed;
}

async function queryShopifyStore(
  storeId: string,
  q: string
): Promise<{ items: ProductoFerreteria[]; warning?: string }> {
  const store = SHOPIFY_STORES[storeId];
  if (!store) return { items: [], warning: `Tienda no compatible para búsqueda en vivo: ${storeId}` };

  const endpoint = `https://${store.domain}/search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=8`;
  try {
    const res = await fetch(endpoint, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; LebarefCatalogCheck/1.0)",
        "Accept-Language": "es-MX,es;q=0.9",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(7500),
      cache: "no-store",
    });

    if (res.status === 403 || res.status === 429) {
      return {
        items: [],
        warning: `${store.nombre} limitó temporalmente la consulta (${res.status}).`,
      };
    }
    if (!res.ok) {
      return {
        items: [],
        warning: `${store.nombre} respondió con estado ${res.status}.`,
      };
    }

    const data = await res.json();
    const rawProducts: any[] = data?.resources?.results?.products ?? [];
    const ahora = Date.now();

    const items: ProductoFerreteria[] = rawProducts
      .filter((p) => p && p.title)
      .map((p) => {
        const title = String(p.title).trim();
        const vendor = String(p.vendor || "").trim();
        const variantSku = p.variants?.[0]?.sku ?? p.sku ?? null;
        const sku = extractSkuFromTitleOrId(title, variantSku, p.id);
        const priceNum = Number(p.price);
        const precioPublicoConIva =
          Number.isFinite(priceNum) && priceNum > 0 ? Number(priceNum.toFixed(2)) : null;
        const precioRefSinIva =
          precioPublicoConIva !== null ? Number((precioPublicoConIva / 1.16).toFixed(2)) : null;
        const rawPath = String(p.url || "").split("?")[0];
        const url = rawPath.startsWith("http")
          ? rawPath
          : `https://${store.domain}${rawPath.startsWith("/") ? "" : "/"}${rawPath}`;
        const imagenUrl = normalizeImageUrl(
          p.image || p.featured_image?.url || (typeof p.featured_image === "string" ? p.featured_image : undefined),
          store.domain
        );
        const { familia, unidad } = inferirFamiliaYUnidad(title, store.especialidad);
        const disponible = typeof p.available === "boolean" ? p.available : null;

        return {
          id: buildProductoFerreteriaId(storeId, sku, title),
          ferreteriaId: storeId,
          ferreteriaNombre: store.nombre,
          sku,
          nombre: title,
          marca: vendor,
          familiaSugerida: familia,
          unidadSugerida: unidad,
          especificacion: disponible === true ? "Disponible en tienda" : undefined,
          precioPublicoConIva,
          precioRefSinIva,
          disponible,
          url,
          imagenUrl,
          origen: "consulta_vivo",
          actualizadoEn: ahora,
          vecesUsado: 0,
        };
      });

    return { items };
  } catch (err) {
    return {
      items: [],
      warning: `No se pudo consultar ${store.nombre}: ${(err as Error).message}`,
    };
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const storesParam = (searchParams.get("stores") || "boxito,reacsa").trim();

  if (q.length < 2 || q.length > 100) {
    return NextResponse.json(
      { error: "La búsqueda debe tener entre 2 y 100 caracteres.", items: [], fromCache: false, queriedStores: [], warnings: [] },
      { status: 400 }
    );
  }

  const queriedStores = Array.from(
    new Set(
      storesParam
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => Boolean(SHOPIFY_STORES[s]))
    )
  );

  if (queriedStores.length === 0) {
    return NextResponse.json({
      items: [],
      fromCache: false,
      queriedStores: [],
      warnings: ["No hay ferreterías seleccionadas compatibles con búsqueda en vivo."],
    });
  }

  const normalizedQ = q.toLowerCase().replace(/\s+/g, " ");
  const cacheKey = `${queriedStores.slice().sort().join(",")}|${normalizedQ}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return NextResponse.json({
      items: cached.items,
      fromCache: true,
      queriedStores,
      warnings: [],
    });
  }

  const results = await Promise.all(queriedStores.map((id) => queryShopifyStore(id, q)));
  const items = results.flatMap((r) => r.items);
  const warnings = results.map((r) => r.warning).filter((w): w is string => Boolean(w));

  if (items.length > 0) {
    searchCache.set(cacheKey, { ts: Date.now(), items });
    pruneCache();
  }

  return NextResponse.json({
    items,
    fromCache: false,
    queriedStores,
    warnings,
  });
}
