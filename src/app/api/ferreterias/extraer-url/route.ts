import { NextRequest, NextResponse } from "next/server";
import {
  buildProductoFerreteriaId,
  inferirFamiliaYUnidad,
  type ProductoFerreteria,
} from "@/lib/ferreterias-utils";

interface CacheEntry {
  ts: number;
  item: ProductoFerreteria;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const urlCache = new Map<string, CacheEntry>();

const KNOWN_STORES: Array<{
  match: string;
  id: string;
  nombre: string;
  especialidad: string;
  shopifyJson?: boolean;
}> = [
  { match: "boxito.com", id: "boxito", nombre: "Grupo Boxito", especialidad: "Ferretería / Plomería / Obra Civil", shopifyJson: true },
  { match: "reacsa.mx", id: "reacsa", nombre: "Reacsa HVAC", especialidad: "HVAC / Refrigeración", shopifyJson: true },
  { match: "steren.com.mx", id: "steren", nombre: "Steren Mérida", especialidad: "Redes / Electrónica / Herramienta" },
  { match: "refrimartmexico.com", id: "refrimart", nombre: "Refrimart Mérida", especialidad: "HVAC / Refrigeración" },
  { match: "grupo-ame.com", id: "grupo-ame", nombre: "Grupo AME", especialidad: "Eléctrico" },
  { match: "elniplito.com.mx", id: "niplito", nombre: "El Niplito Mérida", especialidad: "Plomería / Ferretería" },
  { match: "ositodis.mx", id: "osito", nombre: "Ferretería Osito Mérida", especialidad: "Ferretería / Plomería / Eléctrico" },
  { match: "homedepot.com.mx", id: "homedepot", nombre: "The Home Depot Mérida", especialidad: "Ferretería General / Obra Civil" },
  { match: "fixferreterias.com", id: "fix-truper", nombre: "Fix Ferreterías / Truper", especialidad: "Herramienta / Tornillería / EPP" },
];

function pruneCache() {
  if (urlCache.size <= CACHE_MAX_ENTRIES) return;
  const entries = Array.from(urlCache.entries()).sort((a, b) => a[1].ts - b[1].ts);
  for (const [k] of entries.slice(0, urlCache.size - CACHE_MAX_ENTRIES)) urlCache.delete(k);
}

function isDisallowedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  // Bloquear literales IPv4 o IPv6 para evitar SSRF
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  if (h.startsWith("[") || h.includes(":")) return true;
  return false;
}

function decodeHtmlEntities(str: string): string {
  return (str || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectStore(hostname: string) {
  const h = hostname.toLowerCase().replace(/^www\./, "");
  const found = KNOWN_STORES.find((s) => h === s.match || h.endsWith(`.${s.match}`));
  if (found) return found;
  const label = h.split(".")[0] || h;
  return {
    match: h,
    id: label.replace(/[^a-z0-9]+/g, "-").slice(0, 16) || "tienda",
    nombre: label.charAt(0).toUpperCase() + label.slice(1),
    especialidad: "Ferretería General",
    shopifyJson: false,
  };
}

function toFullUrl(img: string | undefined | null, origin: string): string | undefined {
  if (!img) return undefined;
  const s = String(img).trim();
  if (!s) return undefined;
  if (s.startsWith("//")) return `https:${s}`;
  if (s.startsWith("/")) return `${origin}${s}`;
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  return undefined;
}

export async function POST(req: NextRequest) {
  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
  }

  const rawUrl = (body.url || "").trim();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ ok: false, error: "Ingresa una URL válida que empiece con https://." }, { status: 400 });
  }

  if (parsed.protocol !== "https:" || isDisallowedHostname(parsed.hostname)) {
    return NextResponse.json(
      { ok: false, error: "Solo se permiten enlaces públicos HTTPS de tiendas." },
      { status: 400 }
    );
  }

  const canonicalUrl = `${parsed.origin}${parsed.pathname}`.replace(/\/$/, "") || parsed.origin;
  const cached = urlCache.get(canonicalUrl);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return NextResponse.json({ ok: true, fromCache: true, item: cached.item });
  }

  const store = detectStore(parsed.hostname);

  // 1) Ruta rápida Shopify product .js para Boxito / Reacsa
  if (store.shopifyJson && parsed.pathname.includes("/products/")) {
    try {
      const cleanPath = parsed.pathname.replace(/\/$/, "");
      const jsUrl = `${parsed.origin}${cleanPath}.js`;
      const res = await fetch(jsUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LebarefCatalogCheck/1.0)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (res.ok) {
        const p = await res.json();
        const title = decodeHtmlEntities(String(p.title || ""));
        if (title) {
          const sku = String(p.variants?.[0]?.sku || p.id || "").trim();
          const marca = String(p.vendor || "").trim();
          const priceCents = Number(p.price ?? p.variants?.[0]?.price ?? 0);
          const precioPublicoConIva =
            Number.isFinite(priceCents) && priceCents > 0 ? Number((priceCents / 100).toFixed(2)) : null;
          const precioRefSinIva =
            precioPublicoConIva !== null ? Number((precioPublicoConIva / 1.16).toFixed(2)) : null;
          const imagenUrl = toFullUrl(
            p.featured_image || (Array.isArray(p.images) ? p.images[0] : undefined),
            parsed.origin
          );
          const disponible = typeof p.available === "boolean" ? p.available : null;
          const { familia, unidad } = inferirFamiliaYUnidad(title, store.especialidad);

          const item: ProductoFerreteria = {
            id: buildProductoFerreteriaId(store.id, sku, title),
            ferreteriaId: store.id,
            ferreteriaNombre: store.nombre,
            sku,
            nombre: title,
            marca,
            familiaSugerida: familia,
            unidadSugerida: unidad,
            especificacion: disponible === true ? "Disponible en tienda" : undefined,
            precioPublicoConIva,
            precioRefSinIva,
            disponible,
            url: canonicalUrl,
            imagenUrl,
            origen: "pegado_url",
            actualizadoEn: Date.now(),
            vecesUsado: 0,
          };

          urlCache.set(canonicalUrl, { ts: Date.now(), item });
          pruneCache();
          return NextResponse.json({ ok: true, fromCache: false, item });
        }
      }
    } catch {
      // Continuar al extractor HTML/JSON-LD si .js falla
    }
  }

  // 2) Extractor ligero HTML (JSON-LD schema.org Product + OpenGraph + <h1>)
  try {
    const res = await fetch(rawUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; LebarefCatalogCheck/1.0)",
        "Accept-Language": "es-MX,es;q=0.9",
      },
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
      cache: "no-store",
    });

    if (res.status === 403 || res.status === 429) {
      return NextResponse.json({
        ok: false,
        blocked: true,
        error:
          "Esta tienda tiene protección anti-bot y no permite lectura automática. Captura los datos manualmente o impórtalos por Excel.",
      });
    }

    const html = await res.text();
    const titleTag = (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "").trim();
    if (/just a moment|access denied|attention required|verify you are human|captcha/i.test(titleTag)) {
      return NextResponse.json({
        ok: false,
        blocked: true,
        error:
          "Esta tienda tiene protección anti-bot y no permite lectura automática. Captura los datos manualmente o impórtalos por Excel.",
      });
    }

    // Extraer JSON-LD Product
    let ldProduct: {
      name?: string;
      sku?: string;
      brand?: string;
      price?: number | null;
      available?: boolean | null;
      image?: string;
    } | null = null;

    for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const json = JSON.parse(m[1].trim());
        const list = Array.isArray(json) ? json : json?.["@graph"] ? json["@graph"] : [json];
        for (const node of list) {
          const t = node?.["@type"];
          if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) {
            const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
            const rawPrice = Number(offer?.price ?? offer?.lowPrice);
            const availStr = String(offer?.availability || "").toLowerCase();
            const rawImg = Array.isArray(node.image) ? node.image[0] : node.image;
            const imgStr = typeof rawImg === "string" ? rawImg : rawImg?.url;
            ldProduct = {
              name: node.name ? decodeHtmlEntities(String(node.name)) : undefined,
              sku: node.sku || node.mpn ? String(node.sku || node.mpn).trim() : undefined,
              brand:
                typeof node.brand === "string"
                  ? node.brand.trim()
                  : node.brand?.name
                    ? String(node.brand.name).trim()
                    : undefined,
              price: Number.isFinite(rawPrice) && rawPrice > 0 ? Number(rawPrice.toFixed(2)) : null,
              available: availStr.includes("instock")
                ? true
                : availStr.includes("outofstock")
                  ? false
                  : null,
              image: imgStr,
            };
            break;
          }
        }
        if (ldProduct) break;
      } catch {
        // Ignorar bloques JSON-LD malformados
      }
    }

    // Extraer meta OpenGraph / product:*
    const metaMap: Record<string, string> = {};
    for (const m of html.matchAll(
      /<meta[^>]+(?:property|name)=["'](og:[^"']+|product:[^"']+|description)["'][^>]+content=["']([^"']*)["']/gi
    )) {
      metaMap[m[1].toLowerCase()] = decodeHtmlEntities(m[2]);
    }
    for (const m of html.matchAll(
      /<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["'](og:[^"']+|product:[^"']+|description)["']/gi
    )) {
      const k = m[2].toLowerCase();
      if (!metaMap[k]) metaMap[k] = decodeHtmlEntities(m[1]);
    }

    const h1 = decodeHtmlEntities((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "").replace(/<[^>]+>/g, " "));
    const nombre =
      ldProduct?.name ||
      metaMap["og:title"] ||
      h1 ||
      decodeHtmlEntities(titleTag.split(/[|\-–—]/)[0] || "");

    if (!nombre || nombre.length < 3) {
      return NextResponse.json({
        ok: false,
        error: "No se pudo identificar el nombre del producto en esa página. Verifica que sea la ficha del producto.",
      });
    }

    const ogPriceNum = Number(metaMap["product:price:amount"] || metaMap["og:price:amount"]);
    const precioPublicoConIva =
      ldProduct?.price ??
      (Number.isFinite(ogPriceNum) && ogPriceNum > 0 ? Number(ogPriceNum.toFixed(2)) : null);
    const precioRefSinIva =
      precioPublicoConIva !== null ? Number((precioPublicoConIva / 1.16).toFixed(2)) : null;

    // Fallback de SKU para catálogos tipo Refrimart (/producto/65)
    let sku = ldProduct?.sku || "";
    if (!sku) {
      const refId = parsed.pathname.match(/\/producto\/(\d+)/i);
      if (refId) sku = `CAT-${refId[1]}`;
    }

    const imagenUrl = toFullUrl(ldProduct?.image || metaMap["og:image"], parsed.origin);
    const { familia, unidad } = inferirFamiliaYUnidad(nombre, store.especialidad);
    const disponible = ldProduct?.available ?? null;

    const item: ProductoFerreteria = {
      id: buildProductoFerreteriaId(store.id, sku, nombre),
      ferreteriaId: store.id,
      ferreteriaNombre: store.nombre,
      sku,
      nombre,
      marca: ldProduct?.brand || "",
      familiaSugerida: familia,
      unidadSugerida: unidad,
      especificacion:
        disponible === true
          ? "Disponible en tienda"
          : metaMap["description"]
            ? metaMap["description"].slice(0, 120)
            : undefined,
      precioPublicoConIva,
      precioRefSinIva,
      disponible,
      url: canonicalUrl,
      imagenUrl,
      origen: "pegado_url",
      actualizadoEn: Date.now(),
      vecesUsado: 0,
    };

    urlCache.set(canonicalUrl, { ts: Date.now(), item });
    pruneCache();
    return NextResponse.json({ ok: true, fromCache: false, item });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      error: `No se pudo leer el enlace (${(err as Error).message}).`,
    });
  }
}
