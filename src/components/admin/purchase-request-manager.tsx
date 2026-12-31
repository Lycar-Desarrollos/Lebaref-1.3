"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DateRange } from "react-day-picker";
import { DateRangeFilter, enRangoFecha } from "@/components/ui/date-range-filter";
import { PdfPreviewDialog } from "@/components/ui/pdf-preview-dialog";
import {
  calcularTotalesOferta,
  generarCuadroComparativoPDFDoc,
  resumenComparativa,
} from "@/lib/comparativas-pdf";
import {
  ModalCotizacionProveedor,
  guardarPrefillOrdenCompra,
  guardarPrefillOrdenCompraDesdeSolicitud,
  type ProveedorRef,
} from "@/components/admin/comparativas-modal";
import { collection, doc, onSnapshot, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ShoppingBag,
  PlusCircle,
  Search,
  Download,
  FileText,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Eye,
  EyeOff,
  Edit,
  Trash2,
  Layers,
  Package,
  Settings,
  ShieldCheck,
  Clock,
  AlertTriangle,
  Loader2,
  Sparkles,
  Tag,
  Building2,
  ArrowLeft,
  Save,
  Check,
  Link2,
  Upload,
  FileSpreadsheet,
  Camera,
  X,
  MessageCircle,
  LayoutGrid,
  List,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Scale,
  Store,
  ExternalLink,
  Eraser,
} from "lucide-react";
import {
  useConfigFerreterias,
  useBibliotecaFerreterias,
  memorizarProductoFerreteria,
  seleccionarTiendasInteligente,
  type ConfigFerreterias,
  type ProductoFerreteria,
} from "@/lib/ferreterias-catalogo";
import { PanelAdminFerreterias } from "@/components/admin/ferreterias-panel";
import {
  ESTACIONES_KANBAN,
  clasificarEstacionKanban,
  diasVencidaSolicitud,
  resumenPrdSolicitud,
  type StockAlmacenLite,
} from "@/lib/solicitudes-kanban";
import * as XLSX from "xlsx";
import { uploadCompressedPhotoToStorage } from "@/lib/image-utils";
import {
  registrarMovimientoInventario,
  generarValeMovimientoPDFDoc,
  resolveInventoryPermissions,
  type InventoryPermissions,
} from "@/lib/inventory-utils";
import {
  ESTATUS,
  LUGARES,
  MODALIDADES,
  MOTIVOS_ESCALAMIENTO,
  NIVELES,
  nivelRequerido,
  esFinDeSemana,
  URGENCIAS,
  mapearPerfilLebaref,
  type Articulo,
  type AtributoFamilia,
  type ConfigAprobaciones,
  type Estatus,
  type Familia,
  type LugarEntrega,
  type Modalidad,
  type MotivoEscalamiento,
  type OfertaProveedor,
  type Partida,
  type Perfil,
  type Solicitud,
  type TipoAtributo,
  type Urgencia,
} from "@/lib/solicitudes-tipos";
import {
  coincidencia,
  descargar,
  especificacionCompleta,
  fecha,
  fechaHora,
  fechaIso,
  hace,
  hoyIso,
  partidaVacia,
  pdfSolicitudes,
  pesos,
  validarSolicitud,
  parsearCsvRetornoEstatus,
  ejemploCsvRetornoEstatus,
  type DatosSolicitudForm,
  type Errores,
} from "@/lib/solicitudes-contrato";
import {
  actualizarArticulo,
  aprobarSolicitud,
  cambiarAvance,
  cambiarUrgenciaSolicitud,
  registrarEventoSurtidoAlmacen,
  importarRetornoEstatus,
  cancelarSolicitud,
  crearArticulo,
  crearSolicitud,
  devolverSolicitud,
  esAprobador,
  esCompras,
  esDireccion,
  exportarLote,
  guardarBorrador,
  guardarComparativas,
  guardarFamilia,
  guardarPartidas,
  eliminarArea,
  eliminarProyecto,
  inicializarCatalogosEnFirestore,
  motivosDe,
  pendienteDeExportar,
  puedeAprobar,
  puedeAutorizar,
  rechazarSolicitud,
  registrarCotizacion,
  resolverAutorizacion,
  useCatalogos,
  useCodigosExternos,
  useConfigAprobaciones,
  useEventos,
  useMisSolicitudes,
  useSolicitudesArea,
  useTodasSolicitudes,
  type Catalogos,
  type Decision,
} from "@/lib/solicitudes-datos";

// ---------- Insignia de Estatus ----------

function EstatusBadge({ estatus }: { estatus: Estatus }) {
  const cfg = ESTATUS[estatus] ?? {
    etiqueta: estatus,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
  };
  return (
    <Badge variant="outline" className={`font-medium ${cfg.badgeClass}`}>
      {cfg.etiqueta}
    </Badge>
  );
}

// ---------- Buscador de Artículos del Catálogo ----------

interface ArticuloInventarioRef {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  brand?: string;
  model?: string;
  category?: string;
  unidad?: string;
  stock: number;
  warehouse?: string;
  location?: string;
  price?: number;
  photoUrl?: string;
}

function BuscadorArticulos({
  articulos,
  familias,
  inventario = [],
  bibliotecaFerreterias = [],
  configFerreterias,
  puedeVerPrecio = true,
  alEscoger,
  alEscogerInventario,
  alEscogerFerreteria,
  alLibre,
  textoLibre = "Agregar como concepto libre",
}: {
  articulos: Articulo[];
  familias: Familia[];
  inventario?: ArticuloInventarioRef[];
  bibliotecaFerreterias?: ProductoFerreteria[];
  configFerreterias?: ConfigFerreterias;
  puedeVerPrecio?: boolean;
  alEscoger: (a: Articulo) => void;
  alEscogerInventario?: (item: ArticuloInventarioRef) => void;
  alEscogerFerreteria?: (prod: ProductoFerreteria) => void;
  alLibre?: (texto: string) => void;
  textoLibre?: string;
}) {
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Consulta en vivo bajo demanda (solo al hacer clic explícito)
  const [buscandoExt, setBuscandoExt] = useState(false);
  const [resultadosExt, setResultadosExt] = useState<ProductoFerreteria[] | null>(null);
  const [extFromCache, setExtFromCache] = useState(false);
  const [extWarning, setExtWarning] = useState<string | null>(null);

  // Auto-detección de URL HTTPS pegada en el buscador
  const [extrayendoUrl, setExtrayendoUrl] = useState(false);
  const [urlExtraido, setUrlExtraido] = useState<ProductoFerreteria | null>(null);
  const [urlCache, setUrlCache] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const ultimaUrlConsultadaRef = useRef<string>("");

  const textoTrim = texto.trim();
  const esUrl = /^https:\/\/\S+/i.test(textoTrim);
  const nombreFamilia = (c: string) => familias.find((f) => f.codigo === c)?.nombre ?? c;

  // Cerrar dropdown únicamente al hacer clic fuera del contenedor
  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      const el = containerRef.current;
      if (!el) return;
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      if (path.includes(el) || el.contains(e.target as Node)) return;
      setAbierto(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  // Limpiar resultados en vivo cuando cambia el texto
  useEffect(() => {
    setResultadosExt(null);
    setExtWarning(null);
    setExtFromCache(false);
    if (!esUrl) {
      setUrlExtraido(null);
      setUrlError(null);
      ultimaUrlConsultadaRef.current = "";
    }
  }, [texto, esUrl]);

  // Extraer automáticamente ficha si el usuario pega una URL https:// de producto
  useEffect(() => {
    if (!esUrl || !alEscogerFerreteria) return;
    if (ultimaUrlConsultadaRef.current === textoTrim) return;

    const timer = setTimeout(async () => {
      ultimaUrlConsultadaRef.current = textoTrim;
      setExtrayendoUrl(true);
      setUrlError(null);
      setUrlExtraido(null);
      setAbierto(true);
      try {
        const res = await fetch("/api/ferreterias/extraer-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: textoTrim }),
        });
        const data = await res.json();
        if (data.ok && data.item) {
          setUrlExtraido(data.item as ProductoFerreteria);
          setUrlCache(Boolean(data.fromCache));
        } else {
          setUrlError(data.error || "No se pudo leer esa página de producto.");
        }
      } catch (err) {
        setUrlError(`Error al leer enlace: ${(err as Error).message}`);
      } finally {
        setExtrayendoUrl(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [esUrl, textoTrim, alEscogerFerreteria]);

  async function consultarFerreteriasEnVivo() {
    if (!configFerreterias || !alEscogerFerreteria || textoTrim.length < 2) return;
    const activas = configFerreterias.ferreterias.filter((f) => f.activa);
    const tiendasObjetivo = seleccionarTiendasInteligente(textoTrim, activas);
    if (tiendasObjetivo.length === 0) {
      setExtWarning("No hay ferreterías en vivo activadas en Administración.");
      setResultadosExt([]);
      return;
    }

    setBuscandoExt(true);
    setExtWarning(null);
    setAbierto(true);
    try {
      const params = new URLSearchParams({ q: textoTrim, stores: tiendasObjetivo.join(",") });
      const res = await fetch(`/api/ferreterias/buscar?${params.toString()}`);
      const data = await res.json();
      setResultadosExt(Array.isArray(data.items) ? data.items : []);
      setExtFromCache(Boolean(data.fromCache));
      if (Array.isArray(data.warnings) && data.warnings.length > 0) {
        setExtWarning(data.warnings.join(" · "));
      } else if (!res.ok && data.error) {
        setExtWarning(data.error);
      }
    } catch (err) {
      setExtWarning(`Error al consultar ferreterías: ${(err as Error).message}`);
      setResultadosExt([]);
    } finally {
      setBuscandoExt(false);
    }
  }

  const resultadosInventario = useMemo(() => {
    if (!alEscogerInventario || esUrl || textoTrim.length < 2) return [];
    return inventario
      .map((item) => ({
        item,
        puntos: coincidencia(
          texto,
          [item.name, item.sku, item.barcode || "", item.brand || "", item.model || "", item.category || ""].join(" ")
        ),
      }))
      .filter((r) => r.puntos > 0)
      .sort((x, y) => y.puntos - x.puntos || x.item.name.localeCompare(y.item.name, "es"))
      .slice(0, 6)
      .map((r) => r.item);
  }, [texto, textoTrim, esUrl, inventario, alEscogerInventario]);

  const resultados = useMemo(() => {
    if (esUrl || textoTrim.length < 2) return [];
    return articulos
      .filter((a) => a.activo)
      .map((a) => ({
        a,
        puntos: coincidencia(
          texto,
          [a.nombre, a.id, ...(a.sinonimos || []), nombreFamilia(a.familia), ...Object.values(a.atributos || {})].join(" ")
        ),
      }))
      .filter((r) => r.puntos > 0)
      .sort((x, y) => y.puntos - x.puntos || x.a.nombre.localeCompare(y.a.nombre, "es"))
      .slice(0, 8)
      .map((r) => r.a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, textoTrim, esUrl, articulos, familias]);

  const resultadosFerreteria = useMemo(() => {
    if (!alEscogerFerreteria || esUrl || textoTrim.length < 2 || bibliotecaFerreterias.length === 0) return [];
    return bibliotecaFerreterias
      .map((p) => ({
        p,
        puntos: coincidencia(
          texto,
          [p.nombre, p.sku, p.marca, p.ferreteriaNombre, p.especificacion || ""].join(" ")
        ),
      }))
      .filter((r) => r.puntos > 0)
      .sort((x, y) => y.puntos - x.puntos || (y.p.actualizadoEn ?? 0) - (x.p.actualizadoEn ?? 0))
      .slice(0, 5)
      .map((r) => r.p);
  }, [texto, textoTrim, esUrl, bibliotecaFerreterias, alEscogerFerreteria]);

  const otrasTiendasActivas = useMemo(() => {
    if (!configFerreterias) return [];
    return configFerreterias.ferreterias.filter((f) => f.activa && f.tipoConsulta !== "shopify_live").slice(0, 5);
  }, [configFerreterias]);

  const puedeBuscarEnVivo = Boolean(alEscogerFerreteria && configFerreterias && !esUrl && textoTrim.length >= 2);

  const mostrarDropdown =
    abierto &&
    (esUrl ||
      resultadosInventario.length > 0 ||
      resultados.length > 0 ||
      resultadosFerreteria.length > 0 ||
      buscandoExt ||
      resultadosExt !== null ||
      puedeBuscarEnVivo ||
      (Boolean(alLibre) && textoTrim.length >= 2));

  function limpiarYCerrar() {
    setTexto("");
    setResultadosExt(null);
    setExtWarning(null);
    setUrlExtraido(null);
    setUrlError(null);
    ultimaUrlConsultadaRef.current = "";
    setAbierto(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={
            alEscogerFerreteria
              ? "Busca en Almacén, Catálogo o Ferreterías — o pega el link de un producto…"
              : "Busca en el Inventario de Almacén o Catálogo por nombre, SKU, marca, código CAT o medida…"
          }
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          className="pl-9"
        />
      </div>
      {mostrarDropdown && (
        <ul className="absolute z-30 mt-1 max-h-[420px] w-full overflow-y-auto rounded-xl border bg-popover text-popover-foreground py-1 shadow-lg">
          {/* Bloque 0: Auto-detección de enlace HTTPS de ferretería */}
          {esUrl && alEscogerFerreteria && (
            <li className="px-3.5 py-3">
              {extrayendoUrl ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Leyendo ficha del producto…
                </div>
              ) : urlError ? (
                <div className="text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{urlError}</span>
                </div>
              ) : urlExtraido ? (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    alEscogerFerreteria(urlExtraido);
                    limpiarYCerrar();
                  }}
                  className="w-full text-left flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 p-2.5 transition"
                >
                  {urlExtraido.imagenUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={urlExtraido.imagenUrl}
                      alt={urlExtraido.nombre}
                      className="h-12 w-12 rounded-md border object-contain bg-white shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-md border bg-muted flex items-center justify-center shrink-0">
                      <Store className="h-5 w-5 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        {urlExtraido.ferreteriaNombre}
                      </span>
                      {urlCache && (
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-400">· En caché</span>
                      )}
                      {urlExtraido.disponible === true && (
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-400">· En stock</span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-foreground line-clamp-2">{urlExtraido.nombre}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                      {urlExtraido.sku && <span className="font-mono">SKU: {urlExtraido.sku}</span>}
                      {urlExtraido.marca && <span>· {urlExtraido.marca}</span>}
                      {puedeVerPrecio && urlExtraido.precioRefSinIva !== null && (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          · Ref. {pesos(urlExtraido.precioRefSinIva)} s/IVA
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-primary shrink-0">Agregar →</span>
                </button>
              ) : (
                <div className="text-xs text-muted-foreground">Detectando ficha del enlace…</div>
              )}
            </li>
          )}

          {resultadosInventario.length > 0 && alEscogerInventario && (
            <>
              <li className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-primary bg-muted/50">
                Inventario de Almacén ({resultadosInventario.length})
              </li>
              {resultadosInventario.map((item) => (
                <li
                  key={`inv-${item.id}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    alEscogerInventario(item);
                    limpiarYCerrar();
                  }}
                  className="cursor-pointer px-3.5 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-3"
                >
                  {item.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.photoUrl} alt={item.name} className="h-9 w-9 rounded-md object-cover border shrink-0" />
                  ) : (
                    <div className="h-9 w-9 rounded-md border bg-muted/50 flex items-center justify-center shrink-0">
                      <Package className="h-4 w-4 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-foreground truncate">{item.name}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                      <span className="font-mono">{item.sku}</span>
                      {item.brand && <span>· {item.brand}</span>}
                      {item.unidad && <span>· {item.unidad}</span>}
                    </div>
                  </div>
                </li>
              ))}
            </>
          )}

          {resultados.length > 0 && (
            <>
              <li className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-muted/50 border-t">
                Catálogo Estandarizado ({resultados.length})
              </li>
              {resultados.map((a) => (
                <li
                  key={a.id}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    alEscoger(a);
                    limpiarYCerrar();
                  }}
                  className="cursor-pointer px-3.5 py-2 text-sm hover:bg-muted transition-colors"
                >
                  <div className="font-medium text-foreground">{a.nombre}</div>
                  <div className="text-xs text-muted-foreground">
                    {nombreFamilia(a.familia)} · {a.unidad} · <span className="font-mono">{a.id}</span>
                  </div>
                </li>
              ))}
            </>
          )}

          {/* Bloque 3: Biblioteca local auto-aprendida (0 consultas externas) */}
          {resultadosFerreteria.length > 0 && alEscogerFerreteria && (
            <>
              <li className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 bg-sky-50/70 dark:bg-sky-950/30 border-t flex items-center justify-between">
                <span>Biblioteca de Ferreterías Locales ({resultadosFerreteria.length})</span>
                <span className="font-normal normal-case tracking-normal text-sky-600/80 dark:text-sky-400">
                  Instantáneo · 0 consultas
                </span>
              </li>
              {resultadosFerreteria.map((p) => (
                <li
                  key={`bib-${p.id}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    alEscogerFerreteria(p);
                    limpiarYCerrar();
                  }}
                  className="cursor-pointer px-3.5 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-3"
                >
                  {p.imagenUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imagenUrl} alt={p.nombre} className="h-9 w-9 rounded-md object-contain bg-white border shrink-0" />
                  ) : (
                    <div className="h-9 w-9 rounded-md border bg-muted/50 flex items-center justify-center shrink-0">
                      <Store className="h-4 w-4 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-foreground line-clamp-1">{p.nombre}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sky-700 dark:text-sky-300">{p.ferreteriaNombre}</span>
                      {p.sku && <span className="font-mono">· {p.sku}</span>}
                      {p.marca && <span>· {p.marca}</span>}
                      {puedeVerPrecio && p.precioRefSinIva !== null && (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          · {pesos(p.precioRefSinIva)} s/IVA
                        </span>
                      )}
                    </div>
                  </div>
                  {p.url && /^https?:\/\//i.test(p.url) && (
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 shrink-0 transition-colors"
                      title="Abrir ficha del producto en la tienda"
                    >
                      Ver página
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </li>
              ))}
            </>
          )}

          {/* Bloque 4: Búsqueda en vivo bajo demanda (inline, sin modal) */}
          {puedeBuscarEnVivo && alEscogerFerreteria && (
            <>
              {buscandoExt ? (
                <li className="border-t px-3.5 py-3 text-sm text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Consultando ferreterías seleccionadas para «{textoTrim}»…
                </li>
              ) : resultadosExt !== null ? (
                <>
                  <li className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 border-t flex items-center justify-between">
                    <span>Resultados en Ferreterías ({resultadosExt.length})</span>
                    <span className="font-normal normal-case tracking-normal">
                      {extFromCache ? "En caché · 0 consultas externas" : "En vivo · guardado 24 h"}
                    </span>
                  </li>
                  {extWarning && (
                    <li className="px-3.5 py-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50/40">
                      {extWarning}
                    </li>
                  )}
                  {resultadosExt.length === 0 ? (
                    <li className="px-3.5 py-2.5 text-xs text-muted-foreground">
                      Sin coincidencias directas en las tiendas en vivo para «{textoTrim}».
                    </li>
                  ) : (
                    resultadosExt.map((p) => (
                      <li
                        key={`ext-${p.id}`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          alEscogerFerreteria(p);
                          limpiarYCerrar();
                        }}
                        className="cursor-pointer px-3.5 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-3"
                      >
                        {p.imagenUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imagenUrl} alt={p.nombre} className="h-10 w-10 rounded-md object-contain bg-white border shrink-0" />
                        ) : (
                          <div className="h-10 w-10 rounded-md border bg-muted/50 flex items-center justify-center shrink-0">
                            <Store className="h-4 w-4 text-muted-foreground" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-foreground line-clamp-1">{p.nombre}</div>
                          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-sky-700 dark:text-sky-300">{p.ferreteriaNombre}</span>
                            {p.sku && <span className="font-mono">· {p.sku}</span>}
                            {p.marca && <span>· {p.marca}</span>}
                            {puedeVerPrecio && p.precioRefSinIva !== null && (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                · {pesos(p.precioRefSinIva)} s/IVA
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.url && /^https?:\/\//i.test(p.url) && (
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 transition-colors"
                              title="Abrir ficha del producto en la tienda"
                            >
                              Ver página
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <span className="text-xs font-medium text-primary">Elegir</span>
                        </div>
                      </li>
                    ))
                  )}
                  {otrasTiendasActivas.length > 0 && (
                    <li className="border-t bg-muted/30 px-3.5 py-2 text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>Otras tiendas:</span>
                      {otrasTiendasActivas.map((t) => (
                        <a
                          key={t.id}
                          href={t.urlBusqueda ? t.urlBusqueda.replace("{q}", encodeURIComponent(textoTrim)) : `https://${t.dominio}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onMouseDown={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-0.5 font-medium text-foreground hover:text-primary underline-offset-2 hover:underline"
                        >
                          {t.nombre.replace(/ Mérida$/i, "")}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      ))}
                      <span className="w-full text-[10px]">
                        ¿Lo encontraste en otra tienda? Pega el link en este buscador.
                      </span>
                    </li>
                  )}
                </>
              ) : (
                <li
                  onMouseDown={(e) => {
                    e.preventDefault();
                    consultarFerreteriasEnVivo();
                  }}
                  className="cursor-pointer border-t px-3.5 py-2.5 text-sm hover:bg-muted/80 transition-colors flex items-start gap-2.5"
                >
                  <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground">
                      Buscar «{textoTrim}» en ferreterías reales
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Solo consulta al hacer clic · se guarda en tu biblioteca
                    </div>
                  </div>
                </li>
              )}
            </>
          )}

          {alLibre && !esUrl && textoTrim.length >= 2 && (
            <li
              onMouseDown={(e) => {
                e.preventDefault();
                alLibre(textoTrim);
                limpiarYCerrar();
              }}
              className="cursor-pointer border-t px-3.5 py-2.5 text-sm hover:bg-muted transition-colors"
            >
              <span className="text-primary font-semibold">+ {textoLibre}:</span>{" "}
              <span className="font-medium">«{textoTrim}»</span>
              {!resultados.length && !resultadosInventario.length && !resultadosFerreteria.length && (
                <div className="text-xs text-muted-foreground">
                  No está en el inventario ni en el catálogo; el Encargado de Compras lo normalizará.
                </div>
              )}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// ---------- Editor de Partida Individual ----------

function EditorPartida({
  partida: p,
  indice,
  familias,
  unidades,
  errores,
  puedeVerPrecioFerreteria = true,
  cambiar,
  quitar,
}: {
  partida: Partida;
  indice: number;
  familias: Familia[];
  unidades: string[];
  errores: Errores;
  puedeVerPrecioFerreteria?: boolean;
  cambiar: (p: Partida) => void;
  quitar: () => void;
}) {
  const fam = familias.find((f) => f.codigo === p.familia);
  const esDeFerreteria = Boolean(p.articuloCatalogo?.startsWith("FER-"));
  const delCatalogo = Boolean(p.articuloCatalogo) && !esDeFerreteria;
  const urlMatch = (p.notasUso || "").match(/https?:\/\/\S+/i);
  const urlProducto = urlMatch ? urlMatch[0] : "";
  const err = (c: string) => errores[`p${indice}.${c}`];
  const set = (c: Partial<Partida>) => cambiar({ ...p, ...c });

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3 shadow-2xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {indice + 1}
        </span>
        {esDeFerreteria ? (
          <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-300 dark:bg-sky-950/40 dark:text-sky-300">
            Ferretería · {p.articuloCatalogo}
          </Badge>
        ) : delCatalogo ? (
          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300">
            Del catálogo · {p.articuloCatalogo}
          </Badge>
        ) : (
          <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300">
            Concepto libre
          </Badge>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {urlProducto && (
            <a
              href={urlProducto}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-sky-50 px-2.5 h-8 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 transition-colors"
              title="Abrir ficha del producto en la tienda"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Ver en página
            </a>
          )}
          {delCatalogo && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => set({ articuloCatalogo: "" })}
              title="Editar descripción y medidas manualmente"
            >
              Cambiar especificación
            </Button>
          )}
          <Button type="button" variant="destructive" size="sm" onClick={quitar}>
            <Trash2 className="h-3.5 w-3.5 mr-1" /> Quitar
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label className="text-xs font-semibold">
            Familia <span className="text-destructive">*</span>
          </Label>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
            value={p.familia}
            disabled={delCatalogo}
            onChange={(e) => {
              const f = familias.find((x) => x.codigo === e.target.value);
              set({ familia: e.target.value, atributos: {}, unidad: p.unidad || f?.unidadSugerida || "" });
            }}
          >
            <option value="">Escoge…</option>
            {familias
              .filter((f) => f.activa || f.codigo === p.familia)
              .map((f) => (
                <option key={f.codigo} value={f.codigo}>
                  {f.nombre}
                </option>
              ))}
          </select>
          {err("familia") && <p className="text-xs text-destructive">{err("familia")}</p>}
        </div>

        <div className="space-y-1 sm:col-span-2 lg:col-span-3">
          <Label className="text-xs font-semibold">
            Descripción del material <span className="text-destructive">*</span>
          </Label>
          <Input
            value={p.descripcion}
            disabled={delCatalogo}
            placeholder="Ej. Tubo de cobre rígido"
            onChange={(e) => set({ descripcion: e.target.value })}
          />
          {err("descripcion") && <p className="text-xs text-destructive">{err("descripcion")}</p>}
        </div>

        {fam?.atributos.map((a) => (
          <div key={a.clave} className="space-y-1">
            <Label className="text-xs font-semibold">
              {a.etiqueta}
              {a.sufijo ? ` (${a.sufijo})` : ""}
              {a.obligatorio && <span className="text-destructive"> *</span>}
            </Label>
            {a.tipo === "opciones" ? (
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                value={p.atributos[a.clave] ?? ""}
                disabled={delCatalogo}
                onChange={(e) => set({ atributos: { ...p.atributos, [a.clave]: e.target.value } })}
              >
                <option value="">—</option>
                {a.opciones?.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                inputMode={a.tipo === "numero" ? "decimal" : undefined}
                value={p.atributos[a.clave] ?? ""}
                disabled={delCatalogo}
                onChange={(e) => set({ atributos: { ...p.atributos, [a.clave]: e.target.value } })}
              />
            )}
            {err(`attr.${a.clave}`) && <p className="text-xs text-destructive">{err(`attr.${a.clave}`)}</p>}
          </div>
        ))}

        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs font-semibold">Especificación adicional</Label>
          <Input
            value={p.especificacion}
            placeholder="Medidas, voltaje, color u otro detalle"
            onChange={(e) => set({ especificacion: e.target.value })}
          />
        </div>

        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs font-semibold">Marca o modelo de referencia</Label>
          <Input
            value={p.marcaModeloRef}
            placeholder="Ej. IUSA, Condumex o equivalente"
            onChange={(e) => set({ marcaModeloRef: e.target.value })}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">
            Cantidad <span className="text-destructive">*</span>
          </Label>
          <Input
            type="number"
            min="0"
            step="any"
            value={Number.isNaN(p.cantidad) ? "" : p.cantidad}
            onChange={(e) => set({ cantidad: e.target.value === "" ? NaN : Number(e.target.value) })}
          />
          {err("cantidad") && <p className="text-xs text-destructive">{err("cantidad")}</p>}
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">
            Unidad <span className="text-destructive">*</span>
          </Label>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            value={p.unidad}
            onChange={(e) => set({ unidad: e.target.value })}
          >
            <option value="">Escoge…</option>
            {unidades.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          {err("unidad") && <p className="text-xs text-destructive">{err("unidad")}</p>}
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">Precio ref. sin IVA (MXN)</Label>
          {esDeFerreteria && !puedeVerPrecioFerreteria ? (
            <Input
              disabled
              value=""
              placeholder="Reservado para Compras"
              className="text-xs italic"
            />
          ) : (
            <Input
              type="number"
              min="0"
              step="0.01"
              placeholder="Opcional"
              value={p.precioRefSinIva ?? ""}
              onChange={(e) => set({ precioRefSinIva: e.target.value === "" ? null : Number(e.target.value) })}
            />
          )}
          {err("precio") && <p className="text-xs text-destructive">{err("precio")}</p>}
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">Uso / aplicación</Label>
          <Input
            value={p.notasUso}
            style={urlProducto ? { textTransform: "none" } : undefined}
            placeholder="Dónde se instala o link de referencia"
            onChange={(e) => set({ notasUso: e.target.value })}
          />
        </div>
      </div>

      {/* Fotos de referencia por partida (máx. 3) */}
      <div className="pt-2 border-t flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-semibold text-muted-foreground">Fotos de referencia:</span>
        {(p.adjuntos || []).map((img, idx) => (
          <div key={idx} className="relative h-14 w-14 rounded-lg border overflow-hidden bg-muted group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt={`Foto ${idx + 1}`} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => set({ adjuntos: (p.adjuntos || []).filter((_, i) => i !== idx) })}
              className="absolute top-0.5 right-0.5 h-5 w-5 rounded-full bg-black/70 text-white flex items-center justify-center opacity-90 hover:bg-destructive transition"
              title="Quitar foto"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {(p.adjuntos || []).length < 3 && (
          <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-dashed bg-background px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:border-primary/50 transition">
            <Camera className="h-3.5 w-3.5 text-primary" />
            Adjuntar foto ({(p.adjuntos || []).length}/3)
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const downloadUrl = await uploadCompressedPhotoToStorage(file, "solicitudes", 1024, 0.8);
                  set({ adjuntos: [...(p.adjuntos || []), downloadUrl].slice(0, 3) });
                } catch {
                  // Ignorar si falla la subida o no es imagen válida
                }
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}

// ---------- Formulario de Solicitud (Nueva o Edición de Borrador) ----------

function FormularioSolicitudView({
  perfil,
  catalogos,
  existente,
  bloqueadoFinDeSemana = false,
  alTerminar,
  alCancelar,
}: {
  perfil: Perfil;
  catalogos: Catalogos;
  existente?: Solicitud;
  bloqueadoFinDeSemana?: boolean;
  alTerminar: (folio: string) => void;
  alCancelar: () => void;
}) {
  const { toast } = useToast();
  const [d, setD] = useState<DatosSolicitudForm>(() => {
    if (existente) {
      return {
        modalidad: existente.modalidad,
        area: existente.area,
        personaRecibe: existente.personaRecibe,
        proyecto: existente.proyecto,
        fechaRequerida: existente.fechaRequerida,
        urgencia: existente.urgencia,
        justificacionUrgencia: existente.justificacionUrgencia,
        lugarEntrega: existente.lugarEntrega,
        direccionEntrega: existente.direccionEntrega,
        observaciones: existente.observaciones,
        partidas: existente.partidas,
      };
    }
    return {
      modalidad: "COMPRA",
      area: perfil.area || "HVAC",
      personaRecibe: perfil.nombre,
      proyecto: "",
      fechaRequerida: "",
      urgencia: "NORMAL",
      justificacionUrgencia: "",
      lugarEntrega: "ALMACEN",
      direccionEntrega: "",
      observaciones: "",
      partidas: [],
    };
  });

  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState<"" | "borrador" | "enviar">("");
  const [proyectoManualActivo, setProyectoManualActivo] = useState(false);
  const [inventarioAlmacen, setInventarioAlmacen] = useState<ArticuloInventarioRef[]>([]);
  const [misCotizacionesAsignables, setMisCotizacionesAsignables] = useState<
    { codigo: string; nombre: string }[]
  >([]);
  const { familias, articulos, unidades, areas, proyectos } = catalogos;
  const { config: configFerreterias } = useConfigFerreterias();
  const { items: bibliotecaFerreterias } = useBibliotecaFerreterias();
  const puedeVerPrecioFerreteria =
    esCompras(perfil) || esDireccion(perfil) || configFerreterias.mostrarPrecioASolicitantes;

  // Cotizaciones ACEPTADAS pertenecientes al perfil del usuario actual (listas para asignar compras)
  useEffect(() => {
    if (!perfil.uid) return;
    const qQuotes = query(collection(db, "quotes"), where("userId", "==", perfil.uid));
    const unsub = onSnapshot(
      qQuotes,
      (snap) => {
        const lista = snap.docs
          .map((d): Record<string, any> => ({ id: d.id, ...d.data() }))
          .filter((q) => q.status === "Aceptada")
          .map((q) => {
            const folio = String(q.quoteNumber || q.id.slice(0, 8)).trim();
            const cliente = String(q.clientName || "Sin cliente").trim();
            const equipo = String(q.equipoLugar || q.tipoTrabajo || "").trim();
            return {
              codigo: `COT-${folio}`,
              nombre: equipo ? `${cliente} · ${equipo.slice(0, 35)}` : cliente,
            };
          })
          .sort((a, b) => b.codigo.localeCompare(a.codigo, "es"));
        setMisCotizacionesAsignables(lista);
      },
      () => setMisCotizacionesAsignables([])
    );
    return () => unsub();
  }, [perfil.uid]);

  // Conexión en tiempo real con el Inventario de Almacén (solo datos técnicos y stock, sin costos)
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, "spare_parts"),
      (snap) => {
        setInventarioAlmacen(
          snap.docs.map((docSnap) => {
            const raw = docSnap.data();
            return {
              id: docSnap.id,
              name: String(raw.name || ""),
              sku: String(raw.sku || ""),
              barcode: String(raw.barcode || ""),
              brand: String(raw.brand || ""),
              model: String(raw.model || ""),
              category: String(raw.category || ""),
              unidad: String(raw.unidad || "PZA"),
              stock: Number(raw.stock ?? 0),
              warehouse: String(raw.warehouse || "Almacén Central"),
              location: String(raw.location || ""),
              photoUrl: String(raw.photoUrl || ""),
            };
          })
        );
      },
      () => setInventarioAlmacen([])
    );
    return () => unsub();
  }, []);

  const set = (c: Partial<DatosSolicitudForm>) => setD((x) => ({ ...x, ...c }));
  const renumerar = (ps: Partida[]) => ps.map((p, i) => ({ ...p, renglon: i + 1 }));

  function agregarDelCatalogo(a: Articulo) {
    const p = partidaVacia(d.partidas.length + 1);
    set({
      partidas: [
        ...d.partidas,
        {
          ...p,
          familia: a.familia,
          articuloCatalogo: a.id,
          descripcion: a.nombre,
          atributos: { ...a.atributos },
          unidad: a.unidad,
        },
      ],
    });
  }

  function agregarDelInventario(item: ArticuloInventarioRef) {
    const p = partidaVacia(d.partidas.length + 1);
    const mapaUnidades: Record<string, string> = {
      PZA: "Pieza",
      MT: "Metro",
      KG: "Kg",
      LT: "Litro",
      JGO: "Juego",
      TRAMO: "Tramo",
      CAJA: "Caja",
      ROLLO: "Rollo",
      PAR: "Par",
      CUBETA: "Cubeta",
      SERVICIO: "Servicio",
    };
    const unidadClave = (item.unidad || "PZA").trim().toUpperCase();
    const unidadMapeada = mapaUnidades[unidadClave] || item.unidad || "Pieza";
    const unidadMatch =
      unidades.find((u) => u.toLowerCase() === unidadMapeada.toLowerCase()) ||
      unidades.find((u) => u.toLowerCase() === unidadClave.toLowerCase()) ||
      "Pieza";
    const famMatch =
      familias.find(
        (f) =>
          item.category &&
          (f.nombre.toLowerCase().includes(item.category.toLowerCase()) ||
            item.category.toLowerCase().includes(f.nombre.toLowerCase()))
      )?.codigo ||
      familias.find((f) => f.codigo === "OTR")?.codigo ||
      familias[0]?.codigo ||
      "OTR";
    const marcaMod = [item.brand, item.model].filter(Boolean).join(" / ");
    set({
      partidas: [
        ...d.partidas,
        {
          ...p,
          familia: famMatch,
          articuloCatalogo: item.sku || `INV-${item.id.slice(0, 6)}`,
          codigoLocal: item.barcode || item.sku || "",
          descripcion: item.name,
          especificacion: item.category || "",
          marcaModeloRef: marcaMod,
          unidad: unidadMatch,
          adjuntos: item.photoUrl ? [item.photoUrl] : [],
        },
      ],
    });
  }

  function agregarLibre(texto: string) {
    set({
      partidas: [...d.partidas, { ...partidaVacia(d.partidas.length + 1), descripcion: texto }],
    });
  }

  function agregarDeFerreteria(prod: ProductoFerreteria) {
    void memorizarProductoFerreteria(prod, bibliotecaFerreterias);
    const unidadMatch =
      unidades.find((u) => u.toLowerCase() === (prod.unidadSugerida || "").toLowerCase()) || "Pieza";
    const famMatch =
      familias.find((f) => f.codigo === prod.familiaSugerida)?.codigo ||
      familias.find((f) => f.codigo === "OTR")?.codigo ||
      familias[0]?.codigo ||
      "OTR";
    const ferCod = prod.ferreteriaId.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 6) || "FER";
    const skuCod = (prod.sku || "REF").replace(/\s+/g, "").slice(0, 14);
    const p = partidaVacia(d.partidas.length + 1);
    const espec = [
      `Referencia ${prod.ferreteriaNombre}`,
      prod.sku ? `SKU: ${prod.sku}` : "",
      prod.disponible === true ? "En stock" : "",
      prod.especificacion && prod.especificacion !== "Disponible en tienda" ? prod.especificacion : "",
    ]
      .filter(Boolean)
      .join(" · ");

    set({
      partidas: [
        ...d.partidas,
        {
          ...p,
          familia: famMatch,
          articuloCatalogo: `FER-${ferCod}-${skuCod}`,
          codigoLocal: prod.sku || "",
          descripcion: prod.nombre,
          especificacion: espec,
          marcaModeloRef: [prod.marca, prod.modelo || prod.sku].filter(Boolean).join(" / "),
          unidad: unidadMatch,
          precioRefSinIva: prod.precioRefSinIva,
          notasUso: prod.url || "",
          adjuntos: prod.imagenUrl ? [prod.imagenUrl] : [],
        },
      ],
    });
    toast({
      title: "Artículo agregado desde ferretería",
      description: `${prod.ferreteriaNombre}${prod.sku ? ` · ${prod.sku}` : ""} — guardado en tu biblioteca local.`,
    });
  }

  async function guardar(enviar: boolean) {
    if (bloqueadoFinDeSemana) {
      toast({
        title: "Solicitudes bloqueadas en fin de semana",
        description: "La creación y envío de solicitudes está disponible únicamente de lunes a viernes.",
        variant: "destructive",
      });
      return;
    }
    const limpio: DatosSolicitudForm = {
      ...d,
      justificacionUrgencia: d.urgencia === "URGENTE" ? d.justificacionUrgencia.trim() : "",
      direccionEntrega: d.lugarEntrega === "ALMACEN" ? "" : d.direccionEntrega.trim(),
      partidas: renumerar(d.partidas).map((p) => ({
        ...p,
        cantidad: Number.isNaN(p.cantidad) ? 0 : p.cantidad,
      })),
    };
    if (enviar) {
      const e = validarSolicitud(limpio, familias);
      setErrores(e);
      if (Object.keys(e).length) {
        const detalle = Object.values(e).slice(0, 3).join(" · ");
        toast({
          title: "Faltan datos requeridos",
          description: detalle || "Revisa los campos marcados en rojo antes de enviar la solicitud.",
          variant: "destructive",
        });
        return;
      }
    }
    setGuardando(enviar ? "enviar" : "borrador");
    try {
      const folio = existente
        ? (await guardarBorrador(perfil, existente, limpio, enviar), existente.folioWeb)
        : await crearSolicitud(perfil, limpio, enviar);
      toast({
        title: enviar ? "Solicitud Enviada" : "Borrador Guardado",
        description: `Folio ${folio} ${enviar ? "enviado a aprobación." : "guardado como borrador."}`,
      });
      alTerminar(folio);
    } catch (e) {
      toast({
        title: "Error al guardar",
        description: (e as Error).message,
        variant: "destructive",
      });
      setGuardando("");
    }
  }

  const proyectosActivos = proyectos.filter((p) => p.activo || p.codigo === d.proyecto);
  const areasActivas = areas.filter((a) => a.activa || a.codigo === d.area);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={alCancelar}>
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Volver
          </Button>
          <div>
            <h2 className="text-lg font-bold">
              {existente ? `Editar ${existente.folioWeb}` : "Nueva Solicitud de Compra / Material"}
            </h2>
            <p className="text-xs text-muted-foreground">
              Captura los datos generales y agrega las partidas desde el catálogo o como concepto libre.
            </p>
          </div>
        </div>
      </div>

      <Card id="tour-form-datos-generales">
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Datos Generales</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5 md:col-span-2 lg:col-span-3">
            <Label className="text-xs font-semibold">Modalidad *</Label>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(MODALIDADES) as Modalidad[]).map((k) => (
                <Button
                  key={k}
                  type="button"
                  variant={d.modalidad === k ? "default" : "outline"}
                  size="sm"
                  onClick={() => set({ modalidad: k })}
                >
                  {MODALIDADES[k]}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Área / Departamento *</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={d.area}
              onChange={(e) => set({ area: e.target.value })}
            >
              <option value="">Escoge…</option>
              {areasActivas.map((a) => (
                <option key={a.codigo} value={a.codigo}>
                  {a.nombre}
                </option>
              ))}
            </select>
            {errores.area && <p className="text-xs text-destructive">{errores.area}</p>}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Proyecto / Obra / COT destino *</Label>
            {(() => {
              const esValorEnLista =
                proyectosActivos.some((p) => p.codigo === d.proyecto) ||
                misCotizacionesAsignables.some((c) => c.codigo === d.proyecto);
              const mostrarManual = proyectoManualActivo || (Boolean(d.proyecto) && !esValorEnLista);
              return (
                <>
                  <select
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={mostrarManual ? "__OTRO__" : d.proyecto}
                    onChange={(e) => {
                      if (e.target.value === "__OTRO__") {
                        setProyectoManualActivo(true);
                        set({ proyecto: "" });
                      } else {
                        setProyectoManualActivo(false);
                        set({ proyecto: e.target.value });
                      }
                    }}
                  >
                    <option value="">Escoge…</option>
                    {misCotizacionesAsignables.length > 0 && (
                      <optgroup label={`Mis Cotizaciones Aceptadas (${misCotizacionesAsignables.length})`}>
                        {misCotizacionesAsignables.map((c) => (
                          <option key={c.codigo} value={c.codigo}>
                            {c.codigo} — {c.nombre}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Proyectos / Uso Interno">
                      {proyectosActivos.map((p) => (
                        <option key={p.codigo} value={p.codigo}>
                          {p.codigo} — {p.nombre}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Captura Manual">
                      <option value="__OTRO__">+ Otro proyecto / Obra / Folio OT (escribir manual)</option>
                    </optgroup>
                  </select>
                  {mostrarManual && (
                    <Input
                      className="mt-1.5"
                      placeholder="Ej. OT-0045 - Plaza Altabrisa / Mantenimiento Torre Norte"
                      value={d.proyecto}
                      onChange={(e) => set({ proyecto: e.target.value })}
                    />
                  )}
                </>
              );
            })()}
            {errores.proyecto && <p className="text-xs text-destructive">{errores.proyecto}</p>}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Persona que recibe *</Label>
            <Input
              value={d.personaRecibe}
              onChange={(e) => set({ personaRecibe: e.target.value })}
            />
            {errores.personaRecibe && <p className="text-xs text-destructive">{errores.personaRecibe}</p>}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Fecha requerida *</Label>
            <Input
              type="date"
              min={hoyIso()}
              value={d.fechaRequerida}
              onChange={(e) => set({ fechaRequerida: e.target.value })}
            />
            {errores.fechaRequerida && <p className="text-xs text-destructive">{errores.fechaRequerida}</p>}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Lugar de entrega *</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={d.lugarEntrega}
              onChange={(e) => set({ lugarEntrega: e.target.value as LugarEntrega })}
            >
              {(Object.keys(LUGARES) as LugarEntrega[]).map((k) => (
                <option key={k} value={k}>
                  {LUGARES[k]}
                </option>
              ))}
            </select>
          </div>

          {d.lugarEntrega !== "ALMACEN" && (
            <div className="space-y-1 md:col-span-2 lg:col-span-3">
              <Label className="text-xs font-semibold">Dirección de entrega *</Label>
              <Input
                value={d.direccionEntrega}
                placeholder="Calle, número, cruzamientos, colonia, ciudad"
                onChange={(e) => set({ direccionEntrega: e.target.value })}
              />
              {errores.direccionEntrega && (
                <p className="text-xs text-destructive">{errores.direccionEntrega}</p>
              )}
            </div>
          )}

          <div className="space-y-1 md:col-span-2 lg:col-span-3">
            <Label className="text-xs font-semibold">Observaciones generales</Label>
            <Textarea
              rows={2}
              value={d.observaciones}
              onChange={(e) => set({ observaciones: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card id="tour-form-partidas-catalogo">
        <CardHeader className="pb-4">
          <CardTitle className="text-base">
            Artículos Solicitados ({d.partidas.length})
          </CardTitle>
          <CardDescription>
            Busca primero en el catálogo de artículos; si no existe, agrégalo como concepto libre y llena su familia y medidas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <BuscadorArticulos
            articulos={articulos}
            familias={familias}
            inventario={inventarioAlmacen}
            bibliotecaFerreterias={bibliotecaFerreterias}
            configFerreterias={configFerreterias}
            puedeVerPrecio={puedeVerPrecioFerreteria}
            alEscoger={agregarDelCatalogo}
            alEscogerInventario={agregarDelInventario}
            alEscogerFerreteria={agregarDeFerreteria}
            alLibre={agregarLibre}
          />
          {errores.partidas && <p className="text-sm font-medium text-destructive">{errores.partidas}</p>}
          {d.partidas.map((p, i) => (
            <EditorPartida
              key={i}
              partida={p}
              indice={i}
              familias={familias}
              unidades={unidades}
              errores={errores}
              puedeVerPrecioFerreteria={puedeVerPrecioFerreteria}
              cambiar={(np) => set({ partidas: d.partidas.map((x, j) => (j === i ? np : x)) })}
              quitar={() => set({ partidas: renumerar(d.partidas.filter((_, j) => j !== i)) })}
            />
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-end gap-3 border-t pt-4">
        <Button variant="outline" onClick={alCancelar} disabled={!!guardando}>
          Cancelar
        </Button>
        <Button variant="secondary" onClick={() => guardar(false)} disabled={!!guardando || bloqueadoFinDeSemana}>
          {guardando === "borrador" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Guardar Borrador
        </Button>
        <Button onClick={() => guardar(true)} disabled={!!guardando || bloqueadoFinDeSemana}>
          {guardando === "enviar" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {bloqueadoFinDeSemana ? "Bloqueado (Fin de semana)" : "Enviar a Aprobación"}
        </Button>
      </div>
    </div>
  );
}

// ---------- Modal de Alta / Edición de Artículo en Catálogo ----------

type BorradorArticulo = Omit<Articulo, "id"> & { id?: string; codigoLocal: string };

function ModalFormularioArticulo({
  inicial,
  familias,
  unidades,
  alCerrar,
  alGuardar,
}: {
  inicial: BorradorArticulo;
  familias: Familia[];
  unidades: string[];
  alCerrar: () => void;
  alGuardar?: (id: string, codigoLocal: string) => void;
}) {
  const { toast } = useToast();
  const [a, setA] = useState(inicial);
  const [sinonimos, setSinonimos] = useState((inicial.sinonimos || []).join(", "));
  const [guardando, setGuardando] = useState(false);
  const fam = familias.find((f) => f.codigo === a.familia);
  const set = (c: Partial<BorradorArticulo>) => setA((x) => ({ ...x, ...c }));

  async function guardar() {
    if (!a.familia || !a.nombre.trim() || !a.unidad) {
      toast({
        title: "Campos obligatorios",
        description: "Familia, nombre y unidad son obligatorios.",
        variant: "destructive",
      });
      return;
    }
    const faltan = fam?.atributos.filter((x) => x.obligatorio && !a.atributos[x.clave]?.trim()) ?? [];
    if (faltan.length) {
      toast({
        title: "Atributos faltantes",
        description: `Falta especificar: ${faltan.map((x) => x.etiqueta).join(", ")}.`,
        variant: "destructive",
      });
      return;
    }
    setGuardando(true);
    const datos: Omit<Articulo, "id"> = {
      familia: a.familia,
      nombre: a.nombre.trim(),
      atributos: Object.fromEntries(Object.entries(a.atributos).filter(([, v]) => v?.trim())),
      unidad: a.unidad,
      sinonimos: sinonimos
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      activo: a.activo,
    };
    try {
      const id = a.id
        ? (await actualizarArticulo(a.id, datos, a.codigoLocal), a.id)
        : await crearArticulo(datos, a.codigoLocal);
      toast({
        title: a.id ? "Artículo actualizado" : "Artículo creado",
        description: `${id} — ${datos.nombre}`,
      });
      alGuardar?.(id, a.codigoLocal.trim());
      alCerrar();
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
      setGuardando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && alCerrar()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{a.id ? `Editar Artículo ${a.id}` : "Nuevo Artículo de Catálogo"}</DialogTitle>
          <DialogDescription>
            El código PRD se vincula automáticamente al exportar el CSV v1 para el sistema local de Compras.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2 py-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Familia *</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={a.familia}
              onChange={(e) => set({ familia: e.target.value, atributos: {} })}
            >
              <option value="">Escoge…</option>
              {familias.map((f) => (
                <option key={f.codigo} value={f.codigo}>
                  {f.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Unidad *</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={a.unidad}
              onChange={(e) => set({ unidad: e.target.value })}
            >
              <option value="">Escoge…</option>
              {unidades.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs font-semibold">Nombre del Artículo *</Label>
            <Input value={a.nombre} onChange={(e) => set({ nombre: e.target.value })} />
          </div>
          {fam?.atributos.map((x) => (
            <div key={x.clave} className="space-y-1">
              <Label className="text-xs font-semibold">
                {x.etiqueta}
                {x.sufijo ? ` (${x.sufijo})` : ""}
                {x.obligatorio ? " *" : ""}
              </Label>
              {x.tipo === "opciones" ? (
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={a.atributos[x.clave] ?? ""}
                  onChange={(e) => set({ atributos: { ...a.atributos, [x.clave]: e.target.value } })}
                >
                  <option value="">—</option>
                  {x.opciones?.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={a.atributos[x.clave] ?? ""}
                  onChange={(e) => set({ atributos: { ...a.atributos, [x.clave]: e.target.value } })}
                />
              )}
            </div>
          ))}
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs font-semibold">Sinónimos de búsqueda (separados por coma)</Label>
            <Input
              value={sinonimos}
              placeholder="Ej. cobre media, tubo L 1/2"
              onChange={(e) => setSinonimos(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Código PRD (Sistema Local Compras)</Label>
            <Input
              className="font-mono"
              placeholder="PRD-0000"
              value={a.codigoLocal}
              onChange={(e) => set({ codigoLocal: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2 pt-6">
            <Checkbox
              id="art-activo"
              checked={a.activo}
              onCheckedChange={(c) => set({ activo: Boolean(c) })}
            />
            <Label htmlFor="art-activo" className="text-sm cursor-pointer">
              Activo (visible en el buscador)
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar Artículo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Vista Detalle y Revisión de una Solicitud ----------

function DetalleYRevisionSolicitud({
  s,
  perfil,
  catalogos,
  invPerms,
  bloqueadoFinDeSemana = false,
  alVolver,
  alEditarBorrador,
}: {
  s: Solicitud;
  perfil: Perfil;
  catalogos: Catalogos;
  invPerms: InventoryPermissions;
  bloqueadoFinDeSemana?: boolean;
  alVolver: () => void;
  alEditarBorrador: () => void;
}) {
  const { toast } = useToast();
  const puedeGestionarCompras = esCompras(perfil);
  const { config: configFerreterias } = useConfigFerreterias();
  const puedeVerPrecioFerreteria =
    puedeGestionarCompras || esDireccion(perfil) || configFerreterias.mostrarPrecioASolicitantes;
  const { datos: codigos } = useCodigosExternos(puedeGestionarCompras);
  const prdDe = useMemo(() => new Map((codigos ?? []).map((c) => [c.id, c.local])), [codigos]);
  const { datos: eventos } = useEventos(s.folioWeb);
  const configAprob = useConfigAprobaciones();

  const [edicionPartidas, setEdicionPartidas] = useState<Partida[] | null>(null);
  const partidas = edicionPartidas ?? s.partidas;
  const hayCambiosPartidas = edicionPartidas !== null;
  const [vinculandoIdx, setVinculandoIdx] = useState<number | null>(null);
  const [nuevoArticulo, setNuevoArticulo] = useState<{ indice: number; borrador: BorradorArticulo } | null>(null);

  // Modales de acción (Aprobar, Rechazar, Devolver, Cancelar, Autorizar)
  const [modalAccion, setModalAccion] = useState<
    null | "aprobar" | "devolver" | "rechazar" | "cancelar" | "autorizar" | "recotizar" | "rechazarCompra"
  >(null);
  const [comentarioModal, setComentarioModal] = useState("");
  const [ocupado, setOcupado] = useState(false);

  // Estado de Cotización Compras
  const previa = s.autorizacion;
  const [montoCot, setMontoCot] = useState(previa ? String(previa.monto) : "");
  const [proveedorCot, setProveedorCot] = useState(previa?.proveedor ?? "");
  const [referenciaCot, setReferenciaCot] = useState(previa?.referencia ?? "");
  const [motivosCot, setMotivosCot] = useState<MotivoEscalamiento[]>(
    previa?.motivos.filter((m) => m !== "SOLICITA_COMPRAS") ?? []
  );

  // Orden de etapas para detectar retrocesos y exigir motivo obligatorio
  const ORDEN_ESTATUS_SEGUIMIENTO: Partial<Record<Estatus, number>> = {
    APROBADA: 1,
    EXPORTADA: 2,
    IMPORTADA: 2,
    EN_COMPARATIVA: 3,
    EN_AUTORIZACION: 4,
    AUTORIZADA: 5,
    OC_PARCIAL: 6,
    OC_GENERADA: 7,
    LISTO_ALMACEN: 8,
    ENTREGADA: 9,
  };

  // Estado de Seguimiento de Compra, Recepción y Entrega
  const sugerirSiguienteFase2 = (st: Estatus): Estatus => {
    if (st === "APROBADA") return "EN_COMPARATIVA";
    if (st === "EXPORTADA") return "IMPORTADA";
    if (st === "IMPORTADA") return "EN_COMPARATIVA";
    if (st === "LISTO_ALMACEN") return "ENTREGADA";
    if (st === "OC_GENERADA") return "LISTO_ALMACEN";
    if (st === "ENTREGADA") return "ENTREGADA";
    return "OC_GENERADA";
  };
  const [nuevoEstatusOc, setNuevoEstatusOc] = useState<Estatus>(() => sugerirSiguienteFase2(s.estatus));
  const [folioLocalOc, setFolioLocalOc] = useState(s.folioSistemaLocal || "");
  const [comentarioOc, setComentarioOc] = useState("");
  const [mostrarCotizacionOpcional, setMostrarCotizacionOpcional] = useState(false);

  useEffect(() => {
    setNuevoEstatusOc(sugerirSiguienteFase2(s.estatus));
  }, [s.estatus]);

  const esRetrocesoEstatus =
    (ORDEN_ESTATUS_SEGUIMIENTO[nuevoEstatusOc] ?? 0) <
    (ORDEN_ESTATUS_SEGUIMIENTO[s.estatus] ?? 0);

  // Estado del Cuadro Comparativo Multi-Proveedor
  const routerDetalle = useRouter();
  const [proveedoresCat, setProveedoresCat] = useState<ProveedorRef[]>([]);
  const [modalOfertaAbierto, setModalOfertaAbierto] = useState(false);
  const [ofertaEnEdicion, setOfertaEnEdicion] = useState<OfertaProveedor | null>(null);
  const [previewComparativaPdf, setPreviewComparativaPdf] = useState(false);
  const [previewComparativaSolicitantePdf, setPreviewComparativaSolicitantePdf] = useState(false);

  useEffect(() => {
    if (!puedeGestionarCompras) return;
    return onSnapshot(
      collection(db, "suppliers"),
      (snap) => {
        setProveedoresCat(
          snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                name: String(x.name || ""),
                rfc: String(x.rfc || ""),
                contactPerson: String(x.contactPerson || ""),
                phone: String(x.phone || ""),
                email: String(x.email || ""),
                creditTime: String(x.creditTime || ""),
                address: String(x.address || ""),
              };
            })
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      },
      () => setProveedoresCat([])
    );
  }, [puedeGestionarCompras]);

  const comparativas = s.comparativas ?? [];
  const comparativasVisibles = useMemo(
    () => comparativas.filter((o) => Boolean(o.visibleParaSolicitante)),
    [comparativas]
  );
  const resComp = useMemo(() => resumenComparativa(comparativas), [comparativas]);

  async function handleToggleVisibleSolicitante(oferta: OfertaProveedor) {
    setOcupado(true);
    const nuevoEstado = !oferta.visibleParaSolicitante;
    try {
      const actualizadas = comparativas.map((o) =>
        o.id === oferta.id ? { ...o, visibleParaSolicitante: nuevoEstado } : o
      );
      await guardarComparativas(
        perfil,
        s,
        actualizadas,
        nuevoEstado
          ? "Habilitó la visibilidad de una cotización para el solicitante"
          : "Ocultó una cotización para el solicitante"
      );
      toast({
        title: nuevoEstado
          ? "Cotización visible para el ingeniero"
          : "Cotización ocultada al ingeniero",
        description: nuevoEstado
          ? `${oferta.proveedor} ahora puede verse dentro de la solicitud del ingeniero.`
          : `${oferta.proveedor} solo será visible para el área de Compras.`,
      });
    } catch (e) {
      toast({
        title: "No se pudo cambiar la visibilidad",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setOcupado(false);
    }
  }

  async function handleGuardarOfertaModal(
    solTarget: Solicitud,
    oferta: OfertaProveedor,
    esEdicion: boolean
  ) {
    setOcupado(true);
    try {
      const lista = esEdicion
        ? comparativas.map((o) => (o.id === oferta.id ? oferta : o))
        : [...comparativas, oferta];
      await guardarComparativas(
        perfil,
        solTarget,
        lista,
        `${esEdicion ? "Actualizó" : "Agregó"} oferta de ${oferta.proveedor} (${pesos(oferta.montoSinIva)} sin IVA)`
      );
      toast({ title: esEdicion ? "Cotización actualizada" : "Cotización agregada a la comparativa" });
    } finally {
      setOcupado(false);
    }
  }

  async function handleEliminarOferta(id: string) {
    setOcupado(true);
    try {
      await guardarComparativas(
        perfil,
        s,
        comparativas.filter((o) => o.id !== id),
        "Retiró oferta de la comparativa"
      );
      toast({ title: "Oferta eliminada" });
    } finally {
      setOcupado(false);
    }
  }

  async function handleElegirGanadora(oferta: OfertaProveedor) {
    setOcupado(true);
    try {
      const actualizadas = comparativas.map((o) => ({
        ...o,
        seleccionada: o.id === oferta.id,
      }));
      await guardarComparativas(
        perfil,
        s,
        actualizadas,
        `Seleccionó oferta ganadora: ${oferta.proveedor} (${pesos(oferta.montoSinIva)} sin IVA)`
      );
      setMontoCot(String(oferta.montoSinIva));
      setProveedorCot(oferta.proveedor);
      setReferenciaCot(oferta.referencia || s.folioSistemaLocal || "");
      setMostrarCotizacionOpcional(true);
      toast({
        title: "Proveedor ganador seleccionado",
        description: `${oferta.proveedor} · ${pesos(oferta.montoSinIva)} cargado en Autorización.`,
      });
    } finally {
      setOcupado(false);
    }
  }

  function handleGenerarOcDesdeOferta(oferta: OfertaProveedor) {
    guardarPrefillOrdenCompra(s, oferta, proveedoresCat);
    toast({
      title: "Datos transferidos a Órdenes de Compra",
      description: `Se abrirá el borrador para ${oferta.proveedor}.`,
    });
    routerDetalle.push("/admin/purchase-orders?prefill=1");
  }

  // Sugerir automáticamente el siguiente estatus lógico al cambiar s.estatus
  useEffect(() => {
    setNuevoEstatusOc(sugerirSiguienteFase2(s.estatus));
    setFolioLocalOc(s.folioSistemaLocal || "");
  }, [s.estatus, s.folioSistemaLocal]);
  const [stockAlmacen, setStockAlmacen] = useState<
    {
      id: string;
      sku: string;
      barcode: string;
      name: string;
      stock: number;
      stockMin: number;
      unidad: string;
      warehouse: string;
      purchaseUnit: string;
      conversionFactor: number;
    }[]
  >([]);
  const [surtiendoId, setSurtiendoId] = useState<string | null>(null);

  // Solo Compras / Almacén consulta el stock real para decidir Surtido vs Compra Total OC
  useEffect(() => {
    if (!puedeGestionarCompras) return;
    const unsub = onSnapshot(
      collection(db, "spare_parts"),
      (snap) => {
        setStockAlmacen(
          snap.docs.map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              sku: String(raw.sku || ""),
              barcode: String(raw.barcode || ""),
              name: String(raw.name || ""),
              stock: Number(raw.stock ?? 0),
              stockMin: Number(raw.stockMin ?? 0),
              unidad: String(raw.unidad || "PZA"),
              warehouse: String(raw.warehouse || "Almacén Central"),
              purchaseUnit: String(raw.purchaseUnit || ""),
              conversionFactor: Math.max(1, Number(raw.conversionFactor ?? 1)),
            };
          })
        );
      },
      () => setStockAlmacen([])
    );
    return () => unsub();
  }, [puedeGestionarCompras]);

  const buscarEnAlmacen = (p: Partida) => {
    const claveCat = (p.articuloCatalogo || "").trim().toLowerCase();
    const clavePrd = (p.codigoLocal || "").trim().toLowerCase();
    const desc = (p.descripcion || "").trim().toLowerCase();
    return (
      stockAlmacen.find(
        (it) =>
          (claveCat && it.sku.toLowerCase() === claveCat) ||
          (clavePrd && (it.barcode.toLowerCase() === clavePrd || it.sku.toLowerCase() === clavePrd)) ||
          (desc && it.name.toLowerCase() === desc)
      ) || null
    );
  };

  async function handleSurtirPartidaDesdeAlmacen(
    itemAlmacen: { id: string; name: string; unidad: string; stockMin: number },
    cantidadASurtir: number,
    esComplemento: boolean
  ) {
    if (!invPerms.canMoveStock) {
      toast({
        title: "Permiso de Almacén requerido",
        description: "Solo el Coordinador/Encargado de Almacén o Admin puede emitir Vales de Salida físicos.",
        variant: "destructive",
      });
      return;
    }
    setSurtiendoId(itemAlmacen.id);
    try {
      const mov = await registrarMovimientoInventario({
        type: "SALIDA",
        userId: perfil.uid,
        userName: perfil.nombre,
        userRoleLabel: invPerms.label,
        recipientName: s.personaRecibe || s.solicitante.nombre,
        projectOrOt: s.proyecto || "USO-INTERNO",
        department: s.area || "GENERAL",
        referenceDoc: s.folioWeb,
        notes: esComplemento
          ? `Surtido parcial / complemento desde Almacén para ${s.folioWeb}`
          : `Surtido exacto desde Almacén para ${s.folioWeb}`,
        items: [{ partId: itemAlmacen.id, quantity: cantidadASurtir }],
      });
      await registrarEventoSurtidoAlmacen(
        perfil,
        s,
        mov.folio,
        `${esComplemento ? "Surtido parcial" : "Surtido exacto"}: ${cantidadASurtir} ${itemAlmacen.unidad} de ${itemAlmacen.name}`
      );
      const pdfDoc = await generarValeMovimientoPDFDoc(mov, invPerms.canViewCosts);
      pdfDoc.save(`${mov.folio}.pdf`);
      const lowAlert = mov.items.some((i) => i.lowStockAlert);
      toast({
        title: `Vale de Salida emitido — ${mov.folio}`,
        description: lowAlert
          ? `⚠️ ALERTA DE POCO STOCK: "${itemAlmacen.name}" quedó en ${mov.items[0]?.stockAfter} ${itemAlmacen.unidad} (mínimo ${itemAlmacen.stockMin}). Se recomienda reponer.`
          : `Se descontaron ${cantidadASurtir} ${itemAlmacen.unidad} de Almacén y se descargó ${mov.folio}.pdf.`,
      });
    } catch (e) {
      toast({ title: "No se pudo surtir", description: (e as Error).message, variant: "destructive" });
    } finally {
      setSurtiendoId(null);
    }
  }

  const editablePartidas = puedeGestionarCompras && ["BORRADOR", "ENVIADA", "APROBADA"].includes(s.estatus);
  const etapa1 = puedeAprobar(perfil, s);
  const etapa2 = puedeAutorizar(perfil, s);
  const propia = s.solicitanteUid === perfil.uid;

  const cambiarPartida = (i: number, c: Partial<Partida>) => {
    setEdicionPartidas((ps) => (ps ?? s.partidas).map((p, j) => (j === i ? { ...p, ...c } : p)));
  };

  function vincularPartida(i: number, id: string) {
    const a = catalogos.articulos.find((x) => x.id === id);
    if (!a) return;
    cambiarPartida(i, {
      articuloCatalogo: a.id,
      familia: a.familia,
      codigoLocal: prdDe.get(a.id) ?? "",
      descripcion: a.nombre,
      atributos: { ...a.atributos },
      especificacion: partidas[i].articuloCatalogo
        ? partidas[i].especificacion
        : [partidas[i].descripcion, especificacionCompleta(partidas[i], catalogos.familias)]
            .filter(Boolean)
            .join(" — "),
      unidad: partidas[i].unidad || a.unidad,
    });
    setVinculandoIdx(null);
  }

  async function handleGuardarNormalizacion() {
    setOcupado(true);
    try {
      const vinculadas = partidas.filter(
        (p, i) =>
          p.articuloCatalogo !== s.partidas[i]?.articuloCatalogo ||
          p.codigoLocal !== s.partidas[i]?.codigoLocal
      ).length;
      const aprendidos = partidas
        .filter((p) => p.articuloCatalogo && p.codigoLocal && prdDe.get(p.articuloCatalogo) !== p.codigoLocal)
        .map((p) => ({ articulo: p.articuloCatalogo, codigoLocal: p.codigoLocal }));
      await guardarPartidas(perfil, s, partidas, `${vinculadas} partida(s) normalizadas`, aprendidos);
      setEdicionPartidas(null);
      toast({ title: "Partidas guardadas", description: "Se guardaron los códigos PRD y vínculos al catálogo." });
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
    } finally {
      setOcupado(false);
    }
  }

  async function handleDescargarPdf() {
    setOcupado(true);
    try {
      const blob = await pdfSolicitudes([s], catalogos.familias, catalogos.areas, catalogos.proyectos);
      descargar(`Solicitud_${s.folioWeb}.pdf`, blob, "application/pdf");
    } catch (e) {
      toast({ title: "Error al generar PDF", description: (e as Error).message, variant: "destructive" });
    } finally {
      setOcupado(false);
    }
  }

  async function handleExportarContratoV1() {
    if (hayCambiosPartidas) {
      toast({
        title: "Cambios sin guardar",
        description: "Guarda primero los cambios de normalización antes de exportar.",
        variant: "destructive",
      });
      return;
    }
    setOcupado(true);
    try {
      const { archivo } = await exportarLote(perfil, [s], catalogos);
      toast({
        title: "Exportación Contrato v1 completada",
        description: `Se descargó ${archivo} y su PDF con código QR.`,
      });
    } catch (e) {
      toast({ title: "Error al exportar", description: (e as Error).message, variant: "destructive" });
    } finally {
      setOcupado(false);
    }
  }

  async function ejecutarAccionModal() {
    if (!modalAccion) return;
    const requiereMotivo = ["devolver", "rechazar", "cancelar", "recotizar", "rechazarCompra"].includes(modalAccion);
    if (requiereMotivo && comentarioModal.trim().length < 5) {
      toast({
        title: "Motivo requerido",
        description: "Escribe un motivo de al menos 5 caracteres.",
        variant: "destructive",
      });
      return;
    }
    setOcupado(true);
    try {
      const c = comentarioModal.trim();
      if (modalAccion === "aprobar") await aprobarSolicitud(perfil, s, c);
      if (modalAccion === "devolver") await devolverSolicitud(perfil, s, c);
      if (modalAccion === "rechazar") await rechazarSolicitud(perfil, s, c);
      if (modalAccion === "cancelar") await cancelarSolicitud(perfil, s, c);
      if (modalAccion === "autorizar") await resolverAutorizacion(perfil, s, "AUTORIZADA", c);
      if (modalAccion === "recotizar") await resolverAutorizacion(perfil, s, "EN_COMPARATIVA", c);
      if (modalAccion === "rechazarCompra") await resolverAutorizacion(perfil, s, "RECHAZADA", c);
      toast({ title: "Acción registrada", description: `Se actualizó el estatus de ${s.folioWeb}.` });
      setModalAccion(null);
      setComentarioModal("");
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
    } finally {
      setOcupado(false);
    }
  }

  async function handleRegistrarCotizacion() {
    const n = Number(montoCot.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(n) || n <= 0) {
      toast({ title: "Monto inválido", description: "Escribe el monto total sin IVA.", variant: "destructive" });
      return;
    }
    if (!proveedorCot.trim()) {
      toast({ title: "Proveedor requerido", description: "Escribe el nombre del proveedor.", variant: "destructive" });
      return;
    }
    setOcupado(true);
    try {
      const cfg = configAprob?.config ?? {
        gerenteMontoLibre: true,
        umbralCompras: 0,
        umbralDireccion: 0,
        horasRecordatorio: 24,
        horasRecordatorioUrgente: 4,
        recordatoriosAntesDeEscalar: 2,
        diasSinMovimiento: 3,
        correosCxp: [],
        horaInicio: 8,
        horaFin: 19,
        diasHabiles: [1, 2, 3, 4, 5, 6],
      };
      const nivel = await registrarCotizacion(
        perfil,
        s,
        { monto: Math.round(n * 100) / 100, proveedor: proveedorCot, referencia: referenciaCot, motivos: motivosCot },
        cfg
      );
      toast({
        title: nivel === "compras" ? "Compra Autorizada" : "Cotización enviada a autorización",
        description:
          nivel === "compras"
            ? "El monto está dentro del umbral de Compras y quedó autorizada."
            : `Enviada a ${NIVELES[nivel]} para autorización.`,
      });
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
    } finally {
      setOcupado(false);
    }
  }

  async function handleGuardarAvanceOc() {
    if (esRetrocesoEstatus && comentarioOc.trim().length < 5) {
      toast({
        title: "Motivo obligatorio al regresar de estatus",
        description:
          "Explica brevemente (mín. 5 caracteres) por qué regresas la solicitud para que quede registrado en el historial.",
        variant: "destructive",
      });
      return;
    }
    setOcupado(true);
    try {
      await cambiarAvance(
        perfil,
        s,
        nuevoEstatusOc,
        folioLocalOc.trim(),
        comentarioOc.trim(),
        esRetrocesoEstatus ? "Regresó estatus (retroceso)" : "Actualizó el avance"
      );
      setComentarioOc("");
      toast({
        title: esRetrocesoEstatus ? "Estatus regresado" : "Avance actualizado",
        description: esRetrocesoEstatus
          ? `Regresó de ${ESTATUS[s.estatus].etiqueta} a ${ESTATUS[nuevoEstatusOc].etiqueta} con motivo registrado.`
          : `Estatus cambiado a ${ESTATUS[nuevoEstatusOc].etiqueta}.`,
      });
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
    } finally {
      setOcupado(false);
    }
  }

  const areaNombre = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? s.area;
  const proyectoObj = catalogos.proyectos.find((p) => p.codigo === s.proyecto);
  const sinPrd = partidas.filter((p) => !p.codigoLocal).length;

  const numMontoCot = Number(montoCot.replace(/[$,\s]/g, ""));
  const montoCotValido = Number.isFinite(numMontoCot) && numMontoCot > 0;
  const motivosCalculados = motivosDe(perfil, s, motivosCot);
  const nivelCalculado =
    configAprob && montoCotValido ? nivelRequerido(numMontoCot, motivosCalculados, configAprob.config) : null;

  return (
    <div className="space-y-6">
      {/* Barra superior */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={alVolver}>
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Volver
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-lg font-bold">{s.folioWeb}</span>
              {s.codigoCorporativo && (
                <Badge variant="outline" className="font-mono text-[10.5px] border-indigo-300 text-indigo-700 dark:border-indigo-800 dark:text-indigo-300">
                  {s.codigoCorporativo}
                </Badge>
              )}
              <EstatusBadge estatus={s.estatus} />
              {s.urgencia === "URGENTE" && <Badge variant="destructive">Urgente</Badge>}
            </div>
            <p className="text-xs text-muted-foreground">
              Solicitante: {s.solicitante.nombre} · Área: {areaNombre}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {propia && s.estatus === "BORRADOR" && (
            <Button
              size="sm"
              className="h-8 text-xs"
              disabled={bloqueadoFinDeSemana}
              title={bloqueadoFinDeSemana ? "Bloqueado en fin de semana (disponible de lunes a viernes)" : "Editar y enviar"}
              onClick={alEditarBorrador}
            >
              <Edit className="h-3.5 w-3.5 mr-1.5" /> {bloqueadoFinDeSemana ? "Bloqueado (Fin de semana)" : "Editar y enviar"}
            </Button>
          )}
          <Button size="sm" className="h-8 text-xs" onClick={handleDescargarPdf} disabled={ocupado}>
            <FileText className="h-3.5 w-3.5 mr-1.5" /> Descargar PDF
          </Button>
          {puedeGestionarCompras && !["CANCELADA", "ENTREGADA", "RECHAZADA"].includes(s.estatus) && (
            <Button
              variant={s.urgencia === "URGENTE" ? "destructive" : "outline"}
              size="sm"
              className="h-8 text-xs"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                try {
                  const nueva = s.urgencia === "URGENTE" ? "NORMAL" : "URGENTE";
                  await cambiarUrgenciaSolicitud(perfil, s, nueva);
                  toast({
                    title: nueva === "URGENTE" ? "Marcada como URGENTE" : "Urgencia cambiada a Normal",
                    description: `Folio ${s.folioWeb} actualizado por Compras.`,
                  });
                } catch (e) {
                  toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
                } finally {
                  setOcupado(false);
                }
              }}
            >
              <AlertTriangle className="h-3.5 w-3.5 mr-1.5" />
              {s.urgencia === "URGENTE" ? "Quitar Urgente" : "Marcar Urgente"}
            </Button>
          )}
          {puedeGestionarCompras && s.estatus !== "BORRADOR" && s.estatus !== "CANCELADA" && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs text-muted-foreground"
              onClick={handleExportarContratoV1}
              disabled={ocupado}
              title="Exportación opcional CSV + PDF para sistema local"
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              CSV + PDF (Local)
            </Button>
          )}
          {puedeGestionarCompras && s.estatus === "APROBADA" && !etapa1 && (
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setModalAccion("devolver")}>
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Devolver
            </Button>
          )}
          {((propia && ["BORRADOR", "ENVIADA"].includes(s.estatus)) ||
            (puedeGestionarCompras && !["CANCELADA", "ENTREGADA", "RECHAZADA"].includes(s.estatus))) && (
            <>
              <span className="hidden sm:inline-block h-5 w-px bg-border mx-0.5" />
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                onClick={() => setModalAccion("cancelar")}
              >
                Cancelar
              </Button>
            </>
          )}
        </div>
      </div>

      {s.estatus === "BORRADOR" && s.motivoRechazo && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2">
          <RotateCcw className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
          <div>
            <b>Devuelta para corrección:</b> {s.motivoRechazo}{" "}
            <span className="opacity-80">— Edita lo necesario y vuelve a enviarla.</span>
          </div>
        </div>
      )}

      {/* Panel de Decisión compacto (arriba de Datos Generales) */}
      {(etapa1 || etapa2) && (
        <Card className="border-primary/30 bg-primary/5 shadow-none">
          <CardContent className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold text-sm">
              {etapa2
                ? `Pendiente de autorización · ${pesos(s.autorizacion!.monto)} sin IVA (${s.autorizacion!.proveedor})`
                : "Pendiente de aprobación"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {etapa1 ? (
                <>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => setModalAccion("aprobar")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Aprobar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs bg-background"
                    onClick={() => setModalAccion("devolver")}
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Devolver
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => setModalAccion("autorizar")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Autorizar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs bg-background"
                    onClick={() => setModalAccion("recotizar")}
                  >
                    Recotizar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs border-destructive/40 text-destructive bg-background hover:bg-destructive hover:text-destructive-foreground"
                    onClick={() => setModalAccion("rechazarCompra")}
                  >
                    Rechazar
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Datos Generales (Siempre al principio al abrir el folio) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Datos Generales de la Solicitud</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <span className="text-xs text-muted-foreground block">Modalidad</span>
            <span className="font-medium">{MODALIDADES[s.modalidad]}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Área</span>
            <span className="font-medium">{areaNombre}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Proyecto / Obra</span>
            <span className="font-medium">
              {proyectoObj ? `${proyectoObj.codigo} — ${proyectoObj.nombre}` : s.proyecto}
            </span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Persona que recibe</span>
            <span className="font-medium">{s.personaRecibe}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Fecha requerida</span>
            <span className="font-medium">{fechaIso(s.fechaRequerida)}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Lugar de entrega</span>
            <span className="font-medium">
              {LUGARES[s.lugarEntrega]}
              {s.direccionEntrega ? ` — ${s.direccionEntrega}` : ""}
            </span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Aprobada por</span>
            <span className="font-medium">{s.aprobadaPor || "—"}</span>
          </div>
          {puedeGestionarCompras && (
            <div>
              <span className="text-xs text-muted-foreground block">Folio OC / Ref. externa</span>
              <span className="font-mono font-medium">{s.folioSistemaLocal || "—"}</span>
            </div>
          )}
          {s.urgencia === "URGENTE" && (
            <div className="sm:col-span-2 lg:col-span-4">
              <span className="text-xs text-destructive font-semibold block">Justificación de urgencia</span>
              <span>{s.justificacionUrgencia || "Priorizada por Compras"}</span>
            </div>
          )}
          {s.observaciones && (
            <div className="sm:col-span-2 lg:col-span-4">
              <span className="text-xs text-muted-foreground block">Observaciones</span>
              <span>{s.observaciones}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Partidas y Normalización PRD */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">
              Partidas Solicitadas ({partidas.length})
            </CardTitle>
            {puedeGestionarCompras && (
              <CardDescription>
                Vincula conceptos al catálogo o asigna código PRD si usarás exportación al sistema local (opcional).{" "}
                {sinPrd > 0 ? (
                  <Badge variant="outline" className="ml-1 text-amber-700 border-amber-300">
                    {sinPrd} sin código PRD
                  </Badge>
                ) : (
                  <Badge variant="outline" className="ml-1 text-emerald-700 border-emerald-300">
                    Todas con PRD
                  </Badge>
                )}
              </CardDescription>
            )}
          </div>
          {editablePartidas && (
            <Button size="sm" onClick={handleGuardarNormalizacion} disabled={!hayCambiosPartidas || ocupado}>
              <Save className="h-4 w-4 mr-1.5" />
              {hayCambiosPartidas ? "Guardar Normalización" : "Sin cambios"}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Artículo y Especificación</TableHead>
                  <TableHead>Marca ref.</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">Precio ref.</TableHead>
                  {puedeGestionarCompras && <TableHead className="w-72">Código PRD / Catálogo</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {partidas.map((p, i) => (
                  <TableRow key={p.renglon} className="align-top">
                    <TableCell className="text-muted-foreground">{p.renglon}</TableCell>
                    <TableCell>
                      <div className="font-medium flex flex-wrap items-center gap-2">
                        <span>{p.descripcion}</span>
                        {p.articuloCatalogo ? (
                          <Badge variant="outline" className="text-emerald-700 border-emerald-300 font-mono text-[11px]">
                            {p.articuloCatalogo}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-amber-700 border-amber-300 text-[11px]">
                            Concepto libre
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {especificacionCompleta(p, catalogos.familias) || "Sin especificación adicional"}
                      </div>
                      {p.notasUso && (
                        <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5">
                          {/^https?:\/\/\S+$/i.test(p.notasUso.trim()) ? (
                            <a
                              href={p.notasUso.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                            >
                              Ver ficha en ferretería
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : /https?:\/\//i.test(p.notasUso) ? (
                            (() => {
                              const m = p.notasUso.match(/https?:\/\/\S+/i);
                              const url = m ? m[0] : "";
                              const rest = url ? p.notasUso.replace(url, "").trim() : p.notasUso;
                              return (
                                <>
                                  {rest && <span>Uso: {rest}</span>}
                                  {url && (
                                    <a
                                      href={url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                                    >
                                      Ver ficha en ferretería
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </>
                              );
                            })()
                          ) : (
                            <span>Uso: {p.notasUso}</span>
                          )}
                        </div>
                      )}
                      {p.adjuntos && p.adjuntos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {p.adjuntos.map((img, imgIdx) => (
                            <a
                              key={imgIdx}
                              href={img}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-11 w-11 rounded-md border overflow-hidden bg-muted hover:ring-2 hover:ring-primary/50 transition block"
                              title="Abrir foto en nueva pestaña"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={img} alt={`Foto ${imgIdx + 1}`} className="h-full w-full object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                      {vinculandoIdx === i && (
                        <div className="mt-2 max-w-md space-y-1">
                          <BuscadorArticulos
                            articulos={catalogos.articulos}
                            familias={catalogos.familias}
                            alEscoger={(a) => vincularPartida(i, a.id)}
                          />
                          <Button variant="ghost" size="sm" onClick={() => setVinculandoIdx(null)}>
                            Cancelar vínculo
                          </Button>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{p.marcaModeloRef || "—"}</TableCell>
                    <TableCell className="text-right font-medium whitespace-nowrap">
                      {p.cantidad} {p.unidad}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {p.articuloCatalogo?.startsWith("FER-") && !puedeVerPrecioFerreteria ? (
                        <span className="text-xs italic text-muted-foreground">Reservado</span>
                      ) : (
                        pesos(p.precioRefSinIva)
                      )}
                    </TableCell>
                    {puedeGestionarCompras && (
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Input
                            className="h-8 w-28 font-mono text-xs"
                            placeholder="PRD-0000"
                            value={p.codigoLocal}
                            disabled={!editablePartidas}
                            onChange={(e) => cambiarPartida(i, { codigoLocal: e.target.value.trim() })}
                          />
                          {editablePartidas && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 px-2 text-xs"
                                onClick={() => setVinculandoIdx(i)}
                              >
                                <Link2 className="h-3.5 w-3.5 mr-1" /> Vincular
                              </Button>
                              {!p.articuloCatalogo && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="h-8 px-2 text-xs"
                                  onClick={() =>
                                    setNuevoArticulo({
                                      indice: i,
                                      borrador: {
                                        familia: p.familia,
                                        nombre: p.descripcion,
                                        atributos: { ...p.atributos },
                                        unidad: p.unidad,
                                        sinonimos: [p.descripcion],
                                        activo: true,
                                        codigoLocal: p.codigoLocal,
                                      },
                                    })
                                  }
                                >
                                  + Catálogo
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Panel de Evaluación y Surtido del Pedido (Solo visible para Compras / Almacén) */}
      {puedeGestionarCompras && !["CANCELADA", "ENTREGADA", "RECHAZADA"].includes(s.estatus) && (
        <Card className="border-blue-300/80 bg-blue-50/30 dark:bg-blue-950/15 dark:border-blue-900">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4 text-blue-600" />
              Evaluación de Surtido vs. Almacén (Solo Compras / Almacén)
            </CardTitle>
            <CardDescription className="text-xs">
              Si el stock disponible es mayor o igual a lo solicitado se toma solo lo requerido (con alerta si queda poco stock). Si el stock en almacén es menor a lo pedido, corresponde <b>Compra Total por OC</b> (o complementar pedido).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {partidas.map((p, idx) => {
              const inv = buscarEnAlmacen(p);
              const req = Number(p.cantidad || 0);
              const disp = inv ? inv.stock : 0;
              const stockSuficiente = Boolean(inv && disp >= req);
              const restante = inv ? disp - req : 0;
              const quedaPocoStock = Boolean(inv && stockSuficiente && restante <= inv.stockMin);
              const necesitaCompraTotal = Boolean(!inv || disp < req);

              return (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3 text-xs"
                >
                  <div className="space-y-1 min-w-[220px] flex-1">
                    <div className="font-semibold text-sm flex flex-wrap items-center gap-2">
                      <span>
                        #{p.renglon} {p.descripcion}
                      </span>
                      <Badge variant="outline" className="text-[11px]">
                        Solicitado: {req} {p.unidad}
                      </Badge>
                    </div>
                    {inv ? (
                      <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                        <span>
                          Almacén ({inv.warehouse}): <b>{disp} {inv.unidad}</b> (mín. {inv.stockMin})
                        </span>
                        {inv.purchaseUnit && inv.conversionFactor > 1 && (
                          <span className="text-blue-700 dark:text-blue-400">
                            · Compra: 1 {inv.purchaseUnit} = {inv.conversionFactor} {inv.unidad}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="text-muted-foreground">
                        Sin registro en Almacén → <b>Realizar Compra Total por OC ({req} {p.unidad})</b>
                      </div>
                    )}
                    {quedaPocoStock && inv && (
                      <div className="inline-flex items-center gap-1 rounded-md bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Aviso de poco stock: tras surtir quedarían {restante} {inv.unidad} (mínimo {inv.stockMin}) — avisar reposición.
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {stockSuficiente && inv ? (
                      <>
                        <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white">
                          Tomar solo lo requerido ({req} {inv.unidad})
                        </Badge>
                        {invPerms.canMoveStock ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1 border-emerald-400 text-emerald-700 hover:bg-emerald-50"
                            disabled={surtiendoId === inv.id}
                            onClick={() => handleSurtirPartidaDesdeAlmacen(inv, req, false)}
                          >
                            {surtiendoId === inv.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            Surtir y emitir Vale (VAL)
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground italic">Surtido físico vía Almacén</span>
                        )}
                      </>
                    ) : (
                      <>
                        <Badge className="bg-amber-600 hover:bg-amber-600 text-white">
                          {necesitaCompraTotal && inv
                            ? `Stock menor (${disp} < ${req}) → Compra Total OC (${req})`
                            : `Compra Total OC (${req} ${p.unidad})`}
                        </Badge>
                        {inv && disp > 0 && invPerms.canMoveStock && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1"
                            disabled={surtiendoId === inv.id}
                            onClick={() => handleSurtirPartidaDesdeAlmacen(inv, disp, true)}
                            title="Surtir lo disponible en almacén y comprar solo el faltante"
                          >
                            {surtiendoId === inv.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            Complementar ({disp} disp.)
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Cuadro Comparativo Multi-Proveedor (Cotizaciones de Proveedores) */}
      {puedeGestionarCompras && !["BORRADOR", "CANCELADA", "RECHAZADA"].includes(s.estatus) && (
        <Card className="border-indigo-300/70 dark:border-indigo-900">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <CardTitle className="text-base">
                    Cuadro Comparativo de Proveedores ({comparativas.length}/3 ofertas)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Compara ofertas lado a lado, imprime el Cuadro Comparativo en PDF y genera la Orden de Compra en 1 clic.
                  </CardDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {resComp.ahorroMxn > 0 && (
                  <Badge variant="outline" className="border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10.5px]">
                    Ahorro vs mayor: {pesos(resComp.ahorroMxn)} ({resComp.ahorroPorcentaje}%)
                  </Badge>
                )}
                {comparativas.length >= 3 && (
                  <Badge className="bg-emerald-600 text-white text-[10.5px]">Comparativa completa (3+)</Badge>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400"
                  disabled={!comparativas.length}
                  onClick={() => setPreviewComparativaPdf(true)}
                >
                  <Eye className="h-3.5 w-3.5" /> Vista Previa PDF
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  disabled={ocupado}
                  onClick={() => {
                    setOfertaEnEdicion(null);
                    setModalOfertaAbierto(true);
                  }}
                >
                  <PlusCircle className="h-3.5 w-3.5" /> Registrar Cotización
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {comparativas.length === 0 ? (
              <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                Aún no hay cotizaciones de proveedores registradas para esta solicitud. Pulsa <b>+ Registrar Cotización</b> para agregar ofertas.
              </div>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Proveedor</TableHead>
                      <TableHead className="text-right">Subtotal s/IVA</TableHead>
                      <TableHead className="text-right">Total c/IVA</TableHead>
                      <TableHead>Entrega / Disp.</TableHead>
                      <TableHead>Condiciones</TableHead>
                      <TableHead>Vigencia</TableHead>
                      <TableHead className="text-center">Ing. Solicitante</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {comparativas.map((of) => {
                      const tot = calcularTotalesOferta({
                        montoSinIva: of.montoSinIva,
                        descuentoPorcentaje: of.descuentoPorcentaje,
                        flete: of.flete,
                        ivaPorcentaje: of.ivaPorcentaje,
                        moneda: of.moneda,
                        tipoCambio: of.tipoCambio,
                      });
                      const tc = of.moneda === "USD" ? Math.max(0.01, Number(of.tipoCambio) || 1) : 1;
                      const esMejor =
                        resComp.mejorMonto !== null &&
                        Math.abs(tot.subtotalNeto * tc - resComp.mejorMonto) < 0.01;
                      const mon = of.moneda || "MXN";
                      return (
                        <TableRow
                          key={of.id}
                          className={of.seleccionada ? "bg-emerald-50/70 dark:bg-emerald-950/30" : ""}
                        >
                          <TableCell>
                            <div className="font-semibold text-xs flex flex-wrap items-center gap-1.5">
                              {of.proveedor}
                              {esMejor && (
                                <Badge variant="outline" className="border-emerald-400 text-emerald-700 dark:text-emerald-300 text-[9.5px] px-1.5 py-0">
                                  Mejor precio
                                </Badge>
                              )}
                              {of.seleccionada && (
                                <Badge className="bg-emerald-600 text-white text-[9.5px] px-1.5 py-0">
                                  Ganadora
                                </Badge>
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {[of.rfc, of.referencia ? `Ref: ${of.referencia}` : ""].filter(Boolean).join(" · ") || "—"}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-semibold text-xs whitespace-nowrap">
                            {pesos(of.montoSinIva)} {mon !== "MXN" ? mon : ""}
                            {(of.flete || 0) > 0 && (
                              <div className="text-[10px] font-normal text-muted-foreground">+ flete {pesos(of.flete || 0)}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-bold text-xs whitespace-nowrap">
                            {pesos(tot.totalConIva)} {mon !== "MXN" ? mon : ""}
                            {mon === "USD" && (
                              <div className="text-[10px] font-normal text-muted-foreground">≈ {pesos(tot.totalMxn)} MXN</div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            <div>{of.tiempoEntrega || "—"}</div>
                            {of.disponibilidad && (
                              <div className="text-[10px] text-muted-foreground">{of.disponibilidad.replace("_", " ")}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            <div>{of.condicionesPago || "—"}</div>
                            {of.garantia && <div className="text-[10px] text-muted-foreground">Gar.: {of.garantia}</div>}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">{of.vigencia || "—"}</TableCell>
                          <TableCell className="text-center whitespace-nowrap">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={ocupado}
                              onClick={() => handleToggleVisibleSolicitante(of)}
                              title={
                                of.visibleParaSolicitante
                                  ? "Visible para el ingeniero solicitante. Clic para ocultar."
                                  : "Oculta para el ingeniero solicitante. Clic para mostrar."
                              }
                              className={`h-7 px-2.5 text-[11px] gap-1 font-semibold ${
                                of.visibleParaSolicitante
                                  ? "border-emerald-400 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                                  : "border-slate-300 text-muted-foreground"
                              }`}
                            >
                              {of.visibleParaSolicitante ? (
                                <>
                                  <Eye className="h-3.5 w-3.5" /> Sí
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" /> No
                                </>
                              )}
                            </Button>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap space-x-1">
                            {!of.seleccionada && (
                              <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={ocupado} onClick={() => handleElegirGanadora(of)}>
                                Elegir ganadora
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant={of.seleccionada ? "default" : "outline"}
                              className="h-7 text-[11px] gap-1"
                              onClick={() => handleGenerarOcDesdeOferta(of)}
                              title="Prellenar y abrir una nueva Orden de Compra"
                            >
                              <ArrowRight className="h-3 w-3" /> Generar OC
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              disabled={ocupado}
                              title="Editar oferta"
                              onClick={() => {
                                setOfertaEnEdicion(of);
                                setModalOfertaAbierto(true);
                              }}
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" disabled={ocupado} onClick={() => handleEliminarOferta(of.id)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>

          <ModalCotizacionProveedor
            open={modalOfertaAbierto}
            onOpenChange={setModalOfertaAbierto}
            solicitud={s}
            ofertaEditar={ofertaEnEdicion}
            proveedores={proveedoresCat}
            registradoPor={perfil.nombre}
            onSave={handleGuardarOfertaModal}
          />

          <PdfPreviewDialog
            isOpen={previewComparativaPdf}
            onOpenChange={setPreviewComparativaPdf}
            title={`Cuadro Comparativo — ${s.folioSistemaLocal || s.folioWeb}`}
            fileName={`Comparativa_${s.folioSistemaLocal || s.folioWeb}.pdf`}
            generateDoc={() =>
              generarCuadroComparativoPDFDoc(
                s,
                comparativas,
                catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? s.area
              )
            }
          />
        </Card>
      )}

      {/* Cotizaciones compartidas por Compras (solo lectura para el Ingeniero Solicitante) */}
      {!puedeGestionarCompras && comparativasVisibles.length > 0 && (
        <Card className="border-emerald-300/80 dark:border-emerald-800">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <CardTitle className="text-base">
                    Cotizaciones compartidas por Compras ({comparativasVisibles.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Cotizaciones habilitadas por el área de Compras para tu revisión.
                  </CardDescription>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5 border-emerald-400 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                onClick={() => setPreviewComparativaSolicitantePdf(true)}
              >
                <Eye className="h-3.5 w-3.5" /> Ver / Descargar PDF
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {comparativasVisibles.map((of) => {
              const tot = calcularTotalesOferta({
                montoSinIva: of.montoSinIva,
                descuentoPorcentaje: of.descuentoPorcentaje,
                flete: of.flete,
                ivaPorcentaje: of.ivaPorcentaje,
                moneda: of.moneda,
                tipoCambio: of.tipoCambio,
              });
              const mon = of.moneda || "MXN";
              return (
                <div
                  key={of.id}
                  className={`rounded-lg border p-3.5 space-y-3 ${
                    of.seleccionada
                      ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20"
                      : "bg-background"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{of.proveedor}</span>
                        {of.seleccionada && (
                          <Badge className="bg-emerald-600 text-white text-[10px] px-2 py-0">
                            Seleccionada
                          </Badge>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
                        {[of.rfc, of.referencia ? `Ref: ${of.referencia}` : ""]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-muted-foreground">Total c/IVA</div>
                      <div className="text-base font-bold text-primary whitespace-nowrap">
                        {pesos(tot.totalConIva)} {mon !== "MXN" ? mon : ""}
                      </div>
                      {mon === "USD" && (
                        <div className="text-[10px] text-muted-foreground">
                          ≈ {pesos(tot.totalMxn)} MXN
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs border-t pt-2.5">
                    <div>
                      <span className="text-muted-foreground block">Subtotal s/IVA</span>
                      <span className="font-semibold whitespace-nowrap">
                        {pesos(of.montoSinIva)} {mon !== "MXN" ? mon : ""}
                      </span>
                      {(of.flete || 0) > 0 && (
                        <span className="block text-[10px] text-muted-foreground">
                          + flete {pesos(of.flete || 0)}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Tiempo de entrega / Disp.</span>
                      <span className="font-medium">{of.tiempoEntrega || "—"}</span>
                      {of.disponibilidad && (
                        <span className="block text-[10px] text-muted-foreground">
                          {of.disponibilidad.replace("_", " ")}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Condiciones / Garantía</span>
                      <span className="font-medium">{of.condicionesPago || "—"}</span>
                      {of.garantia && (
                        <span className="block text-[10px] text-muted-foreground">
                          Gar.: {of.garantia}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Vigencia</span>
                      <span className="font-medium">{of.vigencia || "—"}</span>
                    </div>
                  </div>

                  {of.notas && (
                    <div className="rounded-md bg-muted/40 px-3 py-2 text-xs">
                      <span className="font-semibold text-muted-foreground">Notas / alcance: </span>
                      <span>{of.notas}</span>
                    </div>
                  )}

                  {of.partidasCotizadas && of.partidasCotizadas.length > 0 && (
                    <div className="rounded-md border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-xs">Descripción</TableHead>
                            <TableHead className="text-xs text-right">Cant.</TableHead>
                            <TableHead className="text-xs">Unidad</TableHead>
                            <TableHead className="text-xs text-right">P. Unit.</TableHead>
                            <TableHead className="text-xs text-right">Importe</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {of.partidasCotizadas.map((pc, idx) => (
                            <TableRow key={idx}>
                              <TableCell className="text-xs">{pc.descripcion}</TableCell>
                              <TableCell className="text-xs text-right whitespace-nowrap">
                                {pc.cantidad}
                              </TableCell>
                              <TableCell className="text-xs whitespace-nowrap">
                                {pc.unidad || "—"}
                              </TableCell>
                              <TableCell className="text-xs text-right whitespace-nowrap">
                                {pesos(pc.precioUnitario)}
                              </TableCell>
                              <TableCell className="text-xs text-right font-semibold whitespace-nowrap">
                                {pesos((Number(pc.cantidad) || 0) * (Number(pc.precioUnitario) || 0))}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>

          <PdfPreviewDialog
            isOpen={previewComparativaSolicitantePdf}
            onOpenChange={setPreviewComparativaSolicitantePdf}
            title={`Cotizaciones compartidas — ${s.folioWeb}`}
            fileName={`Cotizacion_${s.folioWeb}.pdf`}
            generateDoc={() =>
              generarCuadroComparativoPDFDoc(
                s,
                comparativasVisibles,
                catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? s.area
              )
            }
          />
        </Card>
      )}

      {/* Panel de Cotización y Matriz de Montos (colapsable cuando el gerente tiene monto libre) */}
      {puedeGestionarCompras && ["APROBADA", "EXPORTADA", "IMPORTADA", "EN_COMPARATIVA"].includes(s.estatus) && (() => {
        const modoLibre = !configAprob || configAprob.config.gerenteMontoLibre !== false || (configAprob.config.umbralCompras ?? 0) <= 0;
        const abierto = !modoLibre || mostrarCotizacionOpcional;
        return (
          <Card className="border-amber-300/80 dark:border-amber-800">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Autorización por matriz de montos {modoLibre ? "(opcional)" : ""}
                  </CardTitle>
                  <CardDescription>
                    {modoLibre
                      ? "Tu perfil tiene monto libre; registra cotización ganadora solo si deseas dejar constancia de proveedor/monto o escalar."
                      : "Registra el monto total sin IVA y el proveedor. La matriz decide automáticamente quién autoriza."}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  {modoLibre && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setMostrarCotizacionOpcional((v) => !v)}
                    >
                      {abierto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      {abierto ? "Ocultar formulario" : "Capturar cotización"}
                    </Button>
                  )}
                  {configAprob?.config.gerenteMontoLibre !== false && (
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      disabled={ocupado}
                      onClick={async () => {
                        setOcupado(true);
                        try {
                          await cambiarAvance(
                            perfil,
                            s,
                            "AUTORIZADA",
                            s.folioSistemaLocal || "",
                            "Autorizada directamente por Gerente de Compras (sin captura de cotización previa)"
                          );
                          toast({
                            title: "Solicitud Autorizada Directamente",
                            description: "Ya puedes registrar la Orden de Compra o marcarla como Entregada / Surtida desde Almacén.",
                          });
                        } catch (e) {
                          toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
                        } finally {
                          setOcupado(false);
                        }
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" /> Autorizar Directo
                    </Button>
                  )}
                  {s.modalidad === "COTIZACION" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={ocupado}
                      onClick={() =>
                        cambiarAvance(perfil, s, "ENTREGADA", s.folioSistemaLocal, "Cotización entregada al solicitante")
                      }
                    >
                      Cerrar (Cotización entregada)
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            {abierto && (
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Monto total sin IVA (MXN) *</Label>
                    <Input
                      inputMode="decimal"
                      placeholder="0.00"
                      value={montoCot}
                      onChange={(e) => setMontoCot(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Proveedor *</Label>
                    <Input
                      placeholder="Nombre del proveedor"
                      value={proveedorCot}
                      onChange={(e) => setProveedorCot(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Referencia (Comparativa / OC externa opcional)</Label>
                    <Input
                      className="font-mono"
                      placeholder="Opcional · Ej. OC01-0001"
                      value={referenciaCot}
                      onChange={(e) => setReferenciaCot(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6">
                  {(["PROVEEDOR_UNICO"] as MotivoEscalamiento[]).map((m) => (
                    <label key={m} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={motivosCot.includes(m)}
                        onCheckedChange={(checked) =>
                          setMotivosCot((prev) =>
                            checked ? [...prev, m] : prev.filter((x) => x !== m)
                          )
                        }
                      />
                      <span>{MOTIVOS_ESCALAMIENTO[m]}</span>
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-3">
                  <div className="text-sm">
                    {nivelCalculado ? (
                      <>
                        Nivel que autoriza: <b>{NIVELES[nivelCalculado]}</b>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Escribe el monto para calcular quién autoriza.</span>
                    )}
                  </div>
                  <Button onClick={handleRegistrarCotizacion} disabled={ocupado || !nivelCalculado}>
                    {nivelCalculado === "compras"
                      ? "Autorizar Compra Directamente"
                      : nivelCalculado
                      ? `Enviar a ${NIVELES[nivelCalculado]}`
                      : "Registrar Cotización"}
                  </Button>
                </div>
              </CardContent>
            )}
          </Card>
        );
      })()}

      {/* Compra Autorizada · Lista para Orden de Compra (15 ODC) */}
      {puedeGestionarCompras && ["AUTORIZADA", "OC_PARCIAL"].includes(s.estatus) && (() => {
        const ganadora = comparativas.find((o) => Boolean(o.seleccionada));
        const provMostrar = ganadora?.proveedor || s.autorizacion?.proveedor || "";
        const montoMostrar = ganadora?.montoSinIva ?? s.autorizacion?.monto ?? null;
        return (
          <Card className="border-indigo-300 bg-indigo-50/40 dark:border-indigo-800 dark:bg-indigo-950/20">
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <p className="font-semibold text-sm">
                    Compra Autorizada · Lista para Orden de Compra (15 ODC)
                  </p>
                  <Badge className="bg-indigo-600 text-white text-[10px]">
                    {s.estatus === "OC_PARCIAL" ? "OC Parcial" : "Lista para OC"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {provMostrar
                    ? `Proveedor: ${provMostrar}${montoMostrar ? ` · ${pesos(montoMostrar)} sin IVA` : ""} · ${partidas.length} partida(s).`
                    : `${partidas.length} partida(s) autorizada(s) lista(s) para emitir su Orden de Compra (puedes elegir proveedor en el formulario).`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => routerDetalle.push("/admin/purchase-orders")}
                >
                  Ver Órdenes de Compra
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                  onClick={() => {
                    guardarPrefillOrdenCompraDesdeSolicitud(s, proveedoresCat);
                    toast({
                      title: "Datos transferidos a Órdenes de Compra",
                      description: `Se abrirá el borrador de OC para ${s.folioWeb}.`,
                    });
                    routerDetalle.push("/admin/purchase-orders?prefill=1");
                  }}
                >
                  <ArrowRight className="h-4 w-4" /> Generar Orden de Compra
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Resumen de Cotización Autorizada */}
      {s.autorizacion && (puedeGestionarCompras || etapa2 || perfil.esDirector || perfil.esDireccion || comparativasVisibles.length > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Cotización y Autorización</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <div>
              <span className="text-xs text-muted-foreground block">Monto sin IVA</span>
              <span className="text-lg font-bold">{pesos(s.autorizacion.monto)}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Proveedor</span>
              <span className="font-medium">{s.autorizacion.proveedor}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Nivel de Autorización</span>
              <span className="font-medium">{NIVELES[s.autorizacion.nivel]}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Resuelta por</span>
              <span className="font-medium">
                {s.autorizacion.resueltaPor
                  ? `${s.autorizacion.resueltaPor} (${fechaHora(s.autorizacion.resueltaEn)})`
                  : "Pendiente"}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Seguimiento de Compra, Recepción y Entrega (Folio / CSV Sistema Local opcional) */}
      {puedeGestionarCompras &&
        ["APROBADA", "EXPORTADA", "IMPORTADA", "EN_COMPARATIVA", "AUTORIZADA", "OC_PARCIAL", "OC_GENERADA", "LISTO_ALMACEN", "ENTREGADA"].includes(s.estatus) && (
        <Card className={esRetrocesoEstatus ? "border-amber-400 dark:border-amber-700" : "border-sky-300/80 dark:border-sky-800"}>
          <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Seguimiento de Compra, Recepción y Entrega</CardTitle>
              <CardDescription className="text-xs">
                Actualiza el avance del pedido (OC generada, Listo en Almacén, Entregada). El folio externo o retorno CSV del sistema local es opcional.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 border-emerald-400 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
              onClick={() => {
                const tel = (s.solicitante.telefono || "").replace(/\D/g, "");
                const telConLada = tel.length === 10 ? `52${tel}` : tel;
                const listaItems = s.partidas
                  .slice(0, 3)
                  .map((p) => `${p.cantidad} ${p.unidad} de ${p.descripcion}`)
                  .join(", ");
                const msg =
                  s.estatus === "LISTO_ALMACEN"
                    ? `Hola ${s.solicitante.nombre}, tu solicitud ${s.folioWeb} (Proyecto: ${s.proyecto}) ya está LISTA EN ALMACÉN (${listaItems}). Puedes pasar a recogerla y firmar tu Vale de Salida.`
                    : `Hola ${s.solicitante.nombre}, actualización de tu solicitud ${s.folioWeb} (Proyecto: ${s.proyecto}): estatus actual "${ESTATUS[s.estatus].etiqueta}" (${listaItems}).`;
                const url = telConLada
                  ? `https://wa.me/${telConLada}?text=${encodeURIComponent(msg)}`
                  : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                window.open(url, "_blank", "noopener,noreferrer");
              }}
            >
              <MessageCircle className="h-4 w-4" /> Avisar por WhatsApp
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {esRetrocesoEstatus && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/90 dark:border-amber-800 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2">
                <RotateCcw className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
                <span>
                  <b>Retroceso de estatus:</b> Vas a regresar de{" "}
                  <b>&ldquo;{ESTATUS[s.estatus].etiqueta}&rdquo;</b> a{" "}
                  <b>&ldquo;{ESTATUS[nuevoEstatusOc].etiqueta}&rdquo;</b>. Escribe el motivo obligatorio para que el equipo y el ingeniero sepan por qué regresó.
                </span>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-4 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Nuevo Estatus</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={nuevoEstatusOc}
                  onChange={(e) => setNuevoEstatusOc(e.target.value as Estatus)}
                >
                  {(["APROBADA", "IMPORTADA", "EN_COMPARATIVA", "AUTORIZADA", "OC_PARCIAL", "OC_GENERADA", "LISTO_ALMACEN", "ENTREGADA"] as Estatus[]).map((o) => {
                    const esAtras =
                      (ORDEN_ESTATUS_SEGUIMIENTO[o] ?? 0) <
                      (ORDEN_ESTATUS_SEGUIMIENTO[s.estatus] ?? 0);
                    return (
                      <option key={o} value={o}>
                        {ESTATUS[o].etiqueta}
                        {esAtras ? " (← Retroceso)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Folio OC / Ref. sistema local (opcional)</Label>
                <Input
                  className="font-mono"
                  placeholder="Opcional · Ej. OC01-0001 o SOL-..."
                  value={folioLocalOc}
                  onChange={(e) => setFolioLocalOc(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label
                  className={`text-xs font-semibold ${
                    esRetrocesoEstatus ? "text-amber-800 dark:text-amber-300" : ""
                  }`}
                >
                  {esRetrocesoEstatus ? "Motivo del retroceso *" : "Comentario (opcional)"}
                </Label>
                <Input
                  className={
                    esRetrocesoEstatus
                      ? "border-amber-400 focus-visible:ring-amber-400"
                      : ""
                  }
                  placeholder={
                    esRetrocesoEstatus
                      ? "Ej. Proveedor sin stock, se recotiza con alterno…"
                      : "Opcional"
                  }
                  value={comentarioOc}
                  onChange={(e) => setComentarioOc(e.target.value)}
                />
              </div>
              <Button
                onClick={handleGuardarAvanceOc}
                disabled={ocupado}
                className={
                  esRetrocesoEstatus
                    ? "bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
                    : ""
                }
              >
                {esRetrocesoEstatus && <RotateCcw className="h-4 w-4" />}
                {esRetrocesoEstatus ? "Confirmar Retroceso" : "Guardar Avance"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Historial de Eventos */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Historial de Eventos</CardTitle>
        </CardHeader>
        <CardContent>
          {!eventos?.length ? (
            <p className="text-sm text-muted-foreground">Sin movimientos registrados.</p>
          ) : (
            <ol className="space-y-3">
              {eventos.map((ev) => {
                const accionLower = (ev.accion || "").toLowerCase();
                const ocultarComentarioPrivado =
                  !puedeGestionarCompras &&
                  (accionLower.includes("comparativa") || accionLower.includes("cotizaci"));
                return (
                  <li key={ev.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-primary" />
                    <div>
                      <div>
                        <span className="font-semibold">{ev.usuarioNombre}</span> · {ev.accion}
                        {ev.estatusNuevo && ev.estatusNuevo !== ev.estatusAnterior && (
                          <span className="text-muted-foreground">
                            {" "}
                            → {ESTATUS[ev.estatusNuevo]?.etiqueta ?? ev.estatusNuevo}
                          </span>
                        )}
                      </div>
                      {ev.comentario && !ocultarComentarioPrivado && (
                        <div className="text-muted-foreground">{ev.comentario}</div>
                      )}
                      <div className="text-xs text-muted-foreground">{fechaHora(ev.fecha)}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      {nuevoArticulo && (
        <ModalFormularioArticulo
          inicial={nuevoArticulo.borrador}
          familias={catalogos.familias}
          unidades={catalogos.unidades}
          alCerrar={() => setNuevoArticulo(null)}
          alGuardar={(id, prd) => {
            const idx = nuevoArticulo.indice;
            cambiarPartida(idx, {
              articuloCatalogo: id,
              codigoLocal: prd || partidas[idx].codigoLocal,
            });
          }}
        />
      )}

      {modalAccion && (
        <Dialog open onOpenChange={(o) => !o && setModalAccion(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirmar acción — {s.folioWeb}</DialogTitle>
              <DialogDescription>
                {["aprobar", "autorizar"].includes(modalAccion)
                  ? "Puedes agregar un comentario opcional."
                  : "Escribe el motivo (será visible en el historial de la solicitud)."}
              </DialogDescription>
            </DialogHeader>
            <Textarea
              rows={3}
              value={comentarioModal}
              onChange={(e) => setComentarioModal(e.target.value)}
              placeholder="Escribe aquí…"
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setModalAccion(null)}>
                Volver
              </Button>
              <Button onClick={ejecutarAccionModal} disabled={ocupado}>
                {ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirmar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ---------- Bandeja General de Compras (Todas las Solicitudes) ----------

function textoBuscableSolicitud(
  s: Solicitud,
  areaNombre: string,
  incluirProveedoresPrivados: boolean
): string {
  const partes: (string | undefined | null)[] = [
    s.folioWeb,
    s.codigoCorporativo,
    s.folioSistemaLocal,
    s.solicitante.nombre,
    s.solicitante.correo,
    s.proyecto,
    s.area,
    areaNombre,
    MODALIDADES[s.modalidad],
    ESTATUS[s.estatus]?.etiqueta,
    s.observaciones,
    ...s.partidas.flatMap((p) => [p.descripcion, p.marcaModeloRef, p.codigoLocal]),
  ];
  if (incluirProveedoresPrivados) {
    partes.push(s.autorizacion?.proveedor, s.autorizacion?.referencia);
    (s.comparativas ?? []).forEach((o) => {
      partes.push(o.proveedor, o.referencia, o.rfc);
    });
  } else {
    (s.comparativas ?? [])
      .filter((o) => Boolean(o.visibleParaSolicitante))
      .forEach((o) => {
        partes.push(o.proveedor, o.referencia, o.rfc);
      });
  }
  return partes.filter(Boolean).join(" ");
}

type FiltroBandeja = "porAprobar" | "pendientes" | "cotizar" | "autorizacion" | "autorizadas" | "cerradas" | "borradores" | "todas";

const FILTROS_BANDEJA: { valor: FiltroBandeja; texto: string; incluye: (s: Solicitud) => boolean }[] = [
  { valor: "todas", texto: "Todas (Embudo)", incluye: () => true },
  { valor: "porAprobar", texto: "1. Por aprobar", incluye: (s) => s.estatus === "ENVIADA" },
  { valor: "pendientes", texto: "2. Por exportar", incluye: pendienteDeExportar },
  { valor: "cotizar", texto: "3. En cotización", incluye: (s) => ["EXPORTADA", "IMPORTADA", "EN_COMPARATIVA"].includes(s.estatus) },
  { valor: "autorizacion", texto: "4. En autorización", incluye: (s) => s.estatus === "EN_AUTORIZACION" },
  { valor: "autorizadas", texto: "5. Autorizadas / OC / Listo", incluye: (s) => ["AUTORIZADA", "OC_PARCIAL", "OC_GENERADA", "LISTO_ALMACEN"].includes(s.estatus) },
  { valor: "cerradas", texto: "6. Cerradas", incluye: (s) => ["ENTREGADA", "CANCELADA", "RECHAZADA"].includes(s.estatus) },
  { valor: "borradores", texto: "Borradores", incluye: (s) => s.estatus === "BORRADOR" },
];

function BandejaComprasSection({
  perfil,
  catalogos,
  solicitudes,
  configAprob,
  stockAlmacen = [],
  alAbrirSolicitud,
}: {
  perfil: Perfil;
  catalogos: Catalogos;
  solicitudes: Solicitud[];
  configAprob?: ConfigAprobaciones;
  stockAlmacen?: StockAlmacenLite[];
  alAbrirSolicitud: (folio: string) => void;
}) {
  const { toast } = useToast();
  const [modoVista, setModoVista] = useState<"kanban" | "lista">("kanban");
  const [mostrarEspera, setMostrarEspera] = useState(false);
  const [mostrarPuenteLocal, setMostrarPuenteLocal] = useState(false);
  const [filtro, setFiltro] = useState<FiltroBandeja>("todas");
  const [busqueda, setBusqueda] = useState("");
  const [area, setArea] = useState("");
  const [proyectoFiltro, setProyectoFiltro] = useState("");
  const [soloUrgentes, setSoloUrgentes] = useState(false);
  const [soloVencidas, setSoloVencidas] = useState(false);
  const [fechaRango, setFechaRango] = useState<DateRange | undefined>(undefined);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [exportando, setExportando] = useState(false);
  const [importandoRetorno, setImportandoRetorno] = useState(false);

  async function handleImportarRetornoCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportandoRetorno(true);
    try {
      const contenido = await file.text();
      const { filas, errores } = parsearCsvRetornoEstatus(contenido);
      if (errores.length && !filas.length) {
        toast({
          title: "Error en CSV de retorno de estatus",
          description: errores.slice(0, 3).join(" "),
          variant: "destructive",
        });
        return;
      }
      const { actualizadas, omitidas } = await importarRetornoEstatus(
        perfil,
        filas,
        solicitudes,
        configAprob
      );
      const avisos = [...errores, ...omitidas];
      toast({
        title: `Retorno de estatus importado (${actualizadas} actualizada(s))`,
        description: avisos.length
          ? `Se omitieron ${avisos.length} fila(s): ${avisos.slice(0, 2).join(" ")}`
          : "Todas las solicitudes del archivo fueron actualizadas correctamente.",
      });
    } catch (err) {
      toast({
        title: "Error al importar CSV de retorno",
        description: (err as Error).message,
        variant: "destructive",
      });
    } finally {
      setImportandoRetorno(false);
    }
  }

  const proyectosUnicos = useMemo(() => {
    const set = new Set<string>();
    solicitudes.forEach((s) => {
      if (s.proyecto?.trim()) set.add(s.proyecto.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
  }, [solicitudes]);

  const solicitudesFiltradasBase = useMemo(() => {
    return solicitudes
      .filter((s) => !area || s.area === area)
      .filter((s) => !proyectoFiltro || s.proyecto === proyectoFiltro)
      .filter((s) => !soloUrgentes || s.urgencia === "URGENTE")
      .filter((s) => !soloVencidas || diasVencidaSolicitud(s) > 0)
      .filter((s) => enRangoFecha(s.creadaEn, fechaRango))
      .filter((s) => {
        if (!busqueda.trim()) return true;
        const areaNom = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? "";
        return coincidencia(busqueda, textoBuscableSolicitud(s, areaNom, true)) > 0;
      });
  }, [solicitudes, area, proyectoFiltro, soloUrgentes, soloVencidas, fechaRango, busqueda, catalogos.areas]);

  const kanbanData = useMemo(() => {
    const porEstacion: Record<string, Solicitud[]> = {
      solicitud: [],
      stock: [],
      cotizando: [],
      autorizar: [],
      pago_oc: [],
      recoleccion: [],
    };
    const espera: Solicitud[] = [];
    const cerradas: Solicitud[] = [];

    for (const s of solicitudesFiltradasBase) {
      const cat = clasificarEstacionKanban(s, stockAlmacen);
      if (cat === "espera") espera.push(s);
      else if (cat === "cerrada") cerradas.push(s);
      else porEstacion[cat].push(s);
    }

    const ordenar = (arr: Solicitud[]) =>
      arr.sort(
        (a, b) =>
          Number(b.urgencia === "URGENTE") - Number(a.urgencia === "URGENTE") ||
          (diasVencidaSolicitud(b) > 0 ? 1 : 0) - (diasVencidaSolicitud(a) > 0 ? 1 : 0) ||
          (a.fechaRequerida || "").localeCompare(b.fechaRequerida || "") ||
          b.creadaEn - a.creadaEn
      );

    Object.keys(porEstacion).forEach((k) => ordenar(porEstacion[k]));
    ordenar(espera);
    cerradas.sort((a, b) => b.actualizadaEn - a.actualizadaEn);

    return { porEstacion, espera, cerradas };
  }, [solicitudesFiltradasBase, stockAlmacen]);

  const lista = useMemo(() => {
    const f = FILTROS_BANDEJA.find((x) => x.valor === filtro)!;
    return solicitudesFiltradasBase
      .filter(f.incluye)
      .sort((a, b) =>
        filtro === "pendientes"
          ? Number(b.urgencia === "URGENTE") - Number(a.urgencia === "URGENTE") ||
            a.fechaRequerida.localeCompare(b.fechaRequerida)
          : b.creadaEn - a.creadaEn
      );
  }, [solicitudesFiltradasBase, filtro]);

  const conteo = (f: FiltroBandeja) =>
    solicitudes.filter(FILTROS_BANDEJA.find((x) => x.valor === f)!.incluye).length;

  const totalVencidas = useMemo(
    () => solicitudes.filter((s) => diasVencidaSolicitud(s) > 0).length,
    [solicitudes]
  );

  const elegidas = lista.filter((s) => seleccion.has(s.folioWeb));
  const todasMarcadas = lista.length > 0 && elegidas.length === lista.length;

  function alternar(folio: string) {
    const n = new Set(seleccion);
    if (n.has(folio)) n.delete(folio);
    else n.add(folio);
    setSeleccion(n);
  }

  async function handleExportarSeleccion() {
    setExportando(true);
    try {
      const { archivo, marcadas } = await exportarLote(perfil, elegidas, catalogos);
      setSeleccion(new Set());
      toast({
        title: "Lote exportado (Contrato v1)",
        description: `Se descargó ${archivo} y su PDF con ${elegidas.length} solicitud(es).${
          marcadas ? ` ${marcadas} pasaron a Exportada.` : ""
        }`,
      });
    } catch (e) {
      toast({ title: "Error al exportar", description: (e as Error).message, variant: "destructive" });
    } finally {
      setExportando(false);
    }
  }

  const libres = (s: Solicitud) => s.partidas.filter((p) => !p.codigoLocal).length;

  const renderTarjetaKanban = (s: Solicitud, varianteMorada = false) => {
    const prd = resumenPrdSolicitud(s);
    const vencidaDias = diasVencidaSolicitud(s);
    const areaNombre = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? s.area;
    return (
      <button
        key={s.folioWeb}
        type="button"
        onClick={() => alAbrirSolicitud(s.folioWeb)}
        className={`w-full text-left rounded-xl border bg-card p-3 shadow-xs hover:shadow-md transition-all space-y-2 ${
          varianteMorada
            ? "border-purple-200 hover:border-purple-400 dark:border-purple-900"
            : "border-border hover:border-primary/50"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] font-bold text-primary">
                {s.folioSistemaLocal || s.folioWeb}
              </span>
              {s.folioSistemaLocal && (
                <span className="font-mono text-[9.5px] text-muted-foreground">
                  {s.folioWeb}
                </span>
              )}
              {s.codigoCorporativo && (
                <span className="font-mono text-[9.5px] px-1 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  {s.codigoCorporativo}
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-foreground leading-snug mt-0.5 line-clamp-2">
              {s.proyecto || "Sin proyecto"}
            </p>
          </div>
          {s.urgencia === "URGENTE" && (
            <Badge variant="destructive" className="text-[9.5px] px-1.5 py-0 shrink-0">
              Urgente
            </Badge>
          )}
        </div>

        <div className="text-[11px] text-muted-foreground leading-tight space-y-0.5">
          <div className="truncate">
            <span className="font-medium text-foreground/80">Solicita:</span> {s.solicitante.nombre}
          </div>
          <div className="truncate">{areaNombre}</div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span
            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
              prd.sinPrd > 0
                ? "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                : "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
            }`}
          >
            {prd.conPrd}/{prd.total} PRD{prd.sinPrd > 0 ? ` · ${prd.sinPrd} sin PRD` : ""}
          </span>

          {s.estatus === "AUTORIZADA" && (
            <span className="inline-flex items-center rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800 px-1.5 py-0.5 text-[10px] font-semibold">
              Lista para OC
            </span>
          )}

          {s.autorizacion && (
            <span className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
              {pesos(s.autorizacion.monto)}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60 text-[10px]">
          <span className="truncate text-muted-foreground">{ESTATUS[s.estatus].etiqueta}</span>
          {vencidaDias > 0 ? (
            <span className="shrink-0 rounded-md bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 px-1.5 py-0.5 font-bold">
              Vencida ({vencidaDias}d)
            </span>
          ) : (
            <span className="shrink-0 text-muted-foreground">
              Req: {s.fechaRequerida || "—"}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra superior de control: Filtros + Vista Kanban/Lista + Acciones CSV */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[190px] max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="h-9 pl-8 text-xs"
              placeholder="Buscar folio, nombre, proyecto…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <select
            className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
            value={proyectoFiltro}
            onChange={(e) => setProyectoFiltro(e.target.value)}
          >
            <option value="">Todas las obras</option>
            {proyectosUnicos.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value="">Todos los deptos.</option>
            {catalogos.areas.map((a) => (
              <option key={a.codigo} value={a.codigo}>
                {a.nombre}
              </option>
            ))}
          </select>
          <DateRangeFilter
            date={fechaRango}
            onChange={setFechaRango}
            className="h-9 text-xs sm:w-[215px]"
          />
          <label className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border bg-background text-xs cursor-pointer select-none">
            <Checkbox
              checked={soloVencidas}
              onCheckedChange={(v) => setSoloVencidas(Boolean(v))}
            />
            <span className={totalVencidas > 0 ? "text-red-700 dark:text-red-400 font-semibold" : ""}>
              Solo vencidas ({totalVencidas})
            </span>
          </label>
          <Button
            type="button"
            variant={soloUrgentes ? "destructive" : "outline"}
            size="sm"
            className="h-9 gap-1 text-xs"
            onClick={() => setSoloUrgentes((v) => !v)}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Urgentes ({solicitudes.filter((s) => s.urgencia === "URGENTE").length})
          </Button>
          {(Boolean(busqueda) || Boolean(area) || Boolean(proyectoFiltro) || soloUrgentes || soloVencidas || Boolean(fechaRango?.from)) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              title="Limpiar filtros"
              onClick={() => {
                setBusqueda("");
                setArea("");
                setProyectoFiltro("");
                setSoloUrgentes(false);
                setSoloVencidas(false);
                setFechaRango(undefined);
              }}
            >
              <Eraser className="h-4 w-4" />
              <span className="sr-only">Limpiar filtros</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border bg-muted/60 p-0.5">
            <button
              type="button"
              onClick={() => setModoVista("kanban")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                modoVista === "kanban"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Kanban
            </button>
            <button
              type="button"
              onClick={() => setModoVista("lista")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                modoVista === "lista"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" /> Lista
            </button>
          </div>
          {modoVista === "kanban" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                setFiltro("cerradas");
                setModoVista("lista");
              }}
            >
              Cerradas ({kanbanData.cerradas.length})
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 gap-1 text-xs text-muted-foreground border border-dashed"
            onClick={() => setMostrarPuenteLocal((v) => !v)}
            title="Mostrar u ocultar herramientas opcionales de exportación/retorno CSV para sistema local"
          >
            Sistema Local (CSV)
            {mostrarPuenteLocal ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* Acciones opcionales de Puente CSV v1 <-> Retorno Sistema Local (colapsado por defecto) */}
      {mostrarPuenteLocal && (
      <div id="tour-acciones-csv-lote" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2">
        <div className="text-[11px] text-muted-foreground">
          <b>Puente opcional con sistema local:</b> exporta el lote <code>CSV v1</code> + PDF o importa el retorno de estatus (<code>SOL-...</code>).
          {modoVista === "kanban" && (
            <span className="ml-1">Cambia a <b>Lista</b> para marcar varias solicitudes y exportar en lote.</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() =>
              descargar(
                "Plantilla_Retorno_Estatus.csv",
                ejemploCsvRetornoEstatus(solicitudes)
              )
            }
            title="Descargar plantilla CSV de 6 columnas para retorno de estatus del sistema local"
          >
            <FileText className="h-3.5 w-3.5 mr-1.5" />
            Plantilla Retorno CSV
          </Button>

          <label className="inline-flex items-center">
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              disabled={importandoRetorno}
              onChange={handleImportarRetornoCsv}
            />
            <span className="inline-flex items-center justify-center rounded-md text-xs font-medium ring-offset-background transition-colors border border-input bg-background hover:bg-accent hover:text-accent-foreground h-8 px-2.5 cursor-pointer">
              {importandoRetorno ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5 mr-1.5" />
              )}
              Importar Retorno CSV
            </span>
          </label>

          {modoVista === "lista" && (
            <Button
              onClick={handleExportarSeleccion}
              disabled={!elegidas.length || exportando}
              size="sm"
              className="h-8 text-xs"
            >
              {exportando ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />}
              Exportar CSV + PDF {elegidas.length ? `(${elegidas.length})` : ""}
            </Button>
          )}
        </div>
      </div>
      )}

      {/* VISTA KANBAN DE 6 ESTACIONES + CARRIL MORADO (SOLO PRESUPUESTO) */}
      {modoVista === "kanban" ? (
        <div className="space-y-3">
          {/* Carril Morado Separado: En Espera / Solo Presupuesto */}
          <div className="rounded-xl border border-purple-300/90 bg-purple-50/70 dark:border-purple-900 dark:bg-purple-950/25 overflow-hidden">
            <button
              type="button"
              onClick={() => setMostrarEspera((v) => !v)}
              className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-left text-xs hover:bg-purple-100/60 dark:hover:bg-purple-950/40 transition-colors"
            >
              <span className="text-purple-900 dark:text-purple-200">
                <b>Carril Morado Separado · En Espera / Solo Presupuesto ({kanbanData.espera.length})</b>
                <span className="ml-1.5 opacity-80 hidden sm:inline">
                  — No ensucian las 6 estaciones operativas de compra real.
                </span>
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-purple-800 dark:text-purple-300">
                {mostrarEspera ? "Ocultar" : "Mostrar"}
                {mostrarEspera ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {mostrarEspera && (
              <div className="p-3 pt-1 border-t border-purple-200 dark:border-purple-900/60">
                {!kanbanData.espera.length ? (
                  <p className="text-xs text-purple-800/70 dark:text-purple-300/70 py-2">
                    No hay solicitudes de solo presupuesto en espera.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {kanbanData.espera.map((s) => renderTarjetaKanban(s, true))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6 Estaciones Operativas Kanban */}
          <div className="overflow-x-auto pb-2">
            <div className="grid grid-cols-6 gap-2.5 min-w-[1040px]">
              {ESTACIONES_KANBAN.map((est) => {
                const items = kanbanData.porEstacion[est.id] ?? [];
                const esAutoSaltoStock = est.id === "stock" && items.length === 0;
                return (
                  <div
                    key={est.id}
                    className={`flex flex-col rounded-xl border border-t-4 ${est.topBorderClass} bg-muted/40 dark:bg-muted/20 min-h-[340px] max-h-[640px]`}
                  >
                    <div className="flex items-start justify-between gap-2 px-3 py-2.5 border-b border-border/60 bg-background/70 rounded-t-lg">
                      <div className="min-w-0">
                        <div className={`text-xs font-bold leading-tight truncate ${est.headerClass}`}>
                          {est.titulo}
                        </div>
                        <div className="text-[10px] text-muted-foreground truncate">
                          {est.subtitulo}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-bold ${est.countBadgeClass}`}
                      >
                        {items.length}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-2 space-y-2">
                      {items.length > 0 ? (
                        items.map((s) => renderTarjetaKanban(s))
                      ) : esAutoSaltoStock ? (
                        <div className="h-32 rounded-lg border border-dashed border-cyan-300/80 bg-cyan-50/30 dark:bg-cyan-950/15 flex flex-col items-center justify-center px-3 text-center">
                          <span className="text-[11px] font-semibold text-cyan-800 dark:text-cyan-300">
                            Auto-salto activo
                          </span>
                          <span className="text-[10px] text-muted-foreground mt-0.5">
                            (stock = 0)
                          </span>
                        </div>
                      ) : (
                        <div className="h-24 rounded-lg border border-dashed border-border flex items-center justify-center px-3 text-center text-[11px] text-muted-foreground">
                          Sin solicitudes en esta estación
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* VISTA LISTA (CON SELECCIÓN MÚLTIPLE PARA EXPORTAR EN LOTE) */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTROS_BANDEJA.map((f) => (
              <Button
                key={f.valor}
                variant={filtro === f.valor ? "default" : "outline"}
                size="sm"
                className="rounded-full h-8 text-xs"
                onClick={() => {
                  setFiltro(f.valor);
                  setSeleccion(new Set());
                }}
              >
                {f.texto}
                <span className="ml-1.5 opacity-75">({conteo(f.valor)})</span>
              </Button>
            ))}
          </div>

          <div id="tour-tabla-bandeja-compras" className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={todasMarcadas}
                      onCheckedChange={() =>
                        setSeleccion(todasMarcadas ? new Set() : new Set(lista.map((s) => s.folioWeb)))
                      }
                    />
                  </TableHead>
                  <TableHead>Folio</TableHead>
                  <TableHead>Solicitante / Área</TableHead>
                  <TableHead>Proyecto</TableHead>
                  <TableHead>Artículos</TableHead>
                  <TableHead>Se requiere</TableHead>
                  <TableHead>Enviada</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Monto Cotizado</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!lista.length ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                      No hay solicitudes en esta vista.
                    </TableCell>
                  </TableRow>
                ) : (
                  lista.map((s) => {
                    const vencidaDias = diasVencidaSolicitud(s);
                    return (
                      <TableRow key={s.folioWeb}>
                        <TableCell>
                          <Checkbox
                            checked={seleccion.has(s.folioWeb)}
                            onCheckedChange={() => alternar(s.folioWeb)}
                          />
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => alAbrirSolicitud(s.folioWeb)}
                            className="font-mono text-xs font-semibold text-primary hover:underline whitespace-nowrap"
                          >
                            {s.folioWeb}
                          </button>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            {s.folioSistemaLocal || (s.modalidad === "COTIZACION" ? "Solo presupuesto" : "Compra")}
                          </div>
                          {s.codigoCorporativo && (
                            <div className="font-mono text-[10px] text-indigo-700 dark:text-indigo-300 mt-0.5">
                              {s.codigoCorporativo}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{s.solicitante.nombre}</div>
                          <div className="text-xs text-muted-foreground">
                            {catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? s.area}
                          </div>
                        </TableCell>
                        <TableCell>{s.proyecto}</TableCell>
                        <TableCell>
                          {s.partidas.length}
                          {libres(s) > 0 && (
                            <Badge variant="outline" className="ml-2 text-amber-700 border-amber-300 text-[10px]">
                              {libres(s)} sin PRD
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {fechaIso(s.fechaRequerida)}{" "}
                          {s.urgencia === "URGENTE" && (
                            <Badge variant="destructive" className="ml-1 text-[10px]">
                              Urgente
                            </Badge>
                          )}
                          {vencidaDias > 0 && (
                            <Badge variant="outline" className="ml-1 text-[10px] border-red-300 text-red-700 dark:text-red-400">
                              Vencida ({vencidaDias}d)
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {fecha(s.enviadaEn || s.creadaEn)}
                        </TableCell>
                        <TableCell>
                          <EstatusBadge estatus={s.estatus} />
                        </TableCell>
                        <TableCell className="text-right font-medium whitespace-nowrap">
                          {s.autorizacion ? pesos(s.autorizacion.monto) : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => alAbrirSolicitud(s.folioWeb)}>
                            <Eye className="h-4 w-4 mr-1" /> Revisar
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Administración de Catálogos y Matriz (Para Encargado / Admin) ----------

export function AdministracionSolicitudesPanel({ catalogos }: { catalogos: Catalogos }) {
  const { toast } = useToast();
  const { datos: codigos } = useCodigosExternos(true);
  const prdDe = useMemo(() => new Map((codigos ?? []).map((c) => [c.id, c.local])), [codigos]);
  const configAprob = useConfigAprobaciones();

  const [subTab, setSubTab] = useState<"catalogo" | "familias" | "areas_proyectos" | "matriz" | "ferreterias">("catalogo");
  const [busquedaArt, setBusquedaArt] = useState("");
  const [filtroFam, setFiltroFam] = useState("");
  const [editandoArt, setEditandoArt] = useState<BorradorArticulo | null>(null);
  const [editandoFam, setEditandoFam] = useState<{ f: Familia; nueva: boolean } | null>(null);
  const [inicializando, setInicializando] = useState(false);
  const [importandoCatalogo, setImportandoCatalogo] = useState(false);

  function handleExportarCatalogoExcel(formato: "xlsx" | "csv") {
    const filas = [
      ["CodigoCAT", "CodigoPRD", "Familia", "NombreArticulo", "Unidad", "Sinonimos", "Atributos", "Activo"],
      ...catalogos.articulos.map((a) => [
        a.id,
        prdDe.get(a.id) ?? "",
        a.familia,
        a.nombre,
        a.unidad,
        (a.sinonimos || []).join(", "),
        Object.entries(a.atributos || {})
          .map(([k, v]) => `${k}:${v}`)
          .join("; "),
        a.activo ? "SI" : "NO",
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws["!cols"] = [{ wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 45 }, { wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 8 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventario_Catalogo");
    const nombre = `Catalogo_Inventario_LEBAREF.${formato}`;
    XLSX.writeFile(wb, nombre, { bookType: formato === "csv" ? "csv" : "xlsx" });
    toast({
      title: `Inventario exportado (${formato.toUpperCase()})`,
      description: `Se descargó ${nombre} con ${catalogos.articulos.length} artículo(s).`,
    });
  }

  function handleDescargarPlantillaCatalogo() {
    const headers = ["ID_CAT", "Codigo_PRD", "Familia", "Nombre", "Unidad", "Sinonimos"];
    const ejemplos = [
      ["", "PRD-1001", "HVAC-COB", "Tubo de cobre rígido tipo L 1/2\" x 6.10 m", "Tramo", "cobre media, tubo L 1/2"],
      ["", "PRD-2045", "ELE-CAB", "Cable THW-LS calibre 12 AWG negro (rollo 100 m)", "Rollo", "cable 12, thw 12"],
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...ejemplos]);
    ws["!cols"] = [{ wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 44 }, { wch: 12 }, { wch: 30 }];
    const inst = [
      ["Columna", "Descripción"],
      ["ID_CAT", "Déjalo vacío para artículos nuevos (el sistema genera CAT-xxxxx automáticamente) o pon el CAT existente para actualizarlo."],
      ["Codigo_PRD", "Clave interna de tu sistema local de Compras (opcional)."],
      ["Familia", "Código o nombre de familia (ej. HVAC-COB, ELE-CAB, HER, EPP, OTR)."],
      ["Nombre", "Obligatorio. Nombre oficial del artículo."],
      ["Unidad", "Ej: Pieza, Tramo, Metro, Rollo, Caja, Kg, Litro, Juego, Par."],
      ["Sinonimos", "Palabras clave separadas por coma para encontrarlo más rápido en el buscador."],
    ];
    const wsInst = XLSX.utils.aoa_to_sheet(inst);
    wsInst["!cols"] = [{ wch: 16 }, { wch: 85 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Catalogo_LEBAREF");
    XLSX.utils.book_append_sheet(wb, wsInst, "Instrucciones");
    XLSX.writeFile(wb, "Plantilla_Catalogo_Compras_LEBAREF.xlsx");
    toast({
      title: "Plantilla de Catálogo descargada",
      description: "Llena tus artículos en Catalogo_LEBAREF (borra los ejemplos) y súbela con Importar Inventario.",
    });
  }

  async function handleImportarCatalogoArchivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportandoCatalogo(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows: (string | number)[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
      if (rows.length < 2) {
        toast({ title: "Archivo vacío", description: "El archivo no contiene filas de artículos.", variant: "destructive" });
        return;
      }
      const headers = rows[0].map((h) => String(h).trim().toLowerCase());
      const idxCat = headers.findIndex((h) => h.includes("cat"));
      const idxPrd = headers.findIndex((h) => h.includes("prd") || h.includes("codigo") || h.includes("código") || h.includes("local"));
      const idxFam = headers.findIndex((h) => h.includes("fam"));
      const idxNom = headers.findIndex((h) => h.includes("nom") || h.includes("desc") || h.includes("art"));
      const idxUni = headers.findIndex((h) => h.includes("uni"));
      const idxSin = headers.findIndex((h) => h.includes("sin"));

      let importados = 0;
      const defaultFam = catalogos.familias[0]?.codigo || "GEN";
      for (const r of rows.slice(1)) {
        const nombre = String(r[idxNom >= 0 ? idxNom : 3] ?? r[1] ?? r[0] ?? "").trim();
        if (!nombre) continue;
        const catId = idxCat >= 0 ? String(r[idxCat] ?? "").trim() : "";
        const prd = idxPrd >= 0 ? String(r[idxPrd] ?? "").trim() : "";
        const famRaw = idxFam >= 0 ? String(r[idxFam] ?? "").trim().toUpperCase() : "";
        const familia = catalogos.familias.some((f) => f.codigo === famRaw) ? famRaw : defaultFam;
        const unidad = (idxUni >= 0 ? String(r[idxUni] ?? "").trim() : "") || "Pieza";
        const sinonimos = idxSin >= 0
          ? String(r[idxSin] ?? "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [nombre];

        const datosArt: Omit<Articulo, "id"> = {
          familia,
          nombre,
          atributos: {},
          unidad,
          sinonimos: sinonimos.length ? sinonimos : [nombre],
          activo: true,
        };

        if (catId && /^CAT-\d{5}$/.test(catId) && catalogos.articulos.some((a) => a.id === catId)) {
          await actualizarArticulo(catId, datosArt, prd);
        } else {
          await crearArticulo(datosArt, prd);
        }
        importados++;
      }
      toast({
        title: `Inventario importado (${importados} artículo(s))`,
        description: "Los artículos del archivo Excel/CSV ya están disponibles en el catálogo.",
      });
    } catch (err) {
      toast({
        title: "Error al importar inventario",
        description: (err as Error).message,
        variant: "destructive",
      });
    } finally {
      setImportandoCatalogo(false);
    }
  }

  // Áreas y proyectos
  const [nuevoCodArea, setNuevoCodArea] = useState("");
  const [nuevoNomArea, setNuevoNomArea] = useState("");
  const [nuevoCodProy, setNuevoCodProy] = useState("");
  const [nuevoNomProy, setNuevoNomProy] = useState("");

  // Matriz
  const [matrizForm, setMatrizForm] = useState<ConfigAprobaciones | null>(null);
  const [cxpInput, setCxpInput] = useState("");

  useEffect(() => {
    if (configAprob && !matrizForm) {
      setMatrizForm(configAprob.config);
      setCxpInput((configAprob.config.correosCxp || []).join(", "));
    }
  }, [configAprob, matrizForm]);

  const articulosFiltrados = useMemo(
    () =>
      catalogos.articulos
        .filter((a) => !filtroFam || a.familia === filtroFam)
        .filter(
          (a) =>
            !busquedaArt.trim() ||
            coincidencia(
              busquedaArt,
              [a.id, a.nombre, ...(a.sinonimos || []), prdDe.get(a.id) ?? ""].join(" ")
            ) > 0
        )
        .sort((a, b) => a.id.localeCompare(b.id)),
    [catalogos.articulos, filtroFam, busquedaArt, prdDe]
  );

  async function handleInicializarSemilla() {
    setInicializando(true);
    try {
      await inicializarCatalogosEnFirestore();
      toast({
        title: "Catálogos inicializados en Firestore",
        description: "Se cargaron las 17 familias, artículos base, áreas, proyectos, unidades y matriz por defecto.",
      });
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
    } finally {
      setInicializando(false);
    }
  }

  async function handleAgregarArea() {
    const c = nuevoCodArea.trim().toUpperCase();
    if (!c || !nuevoNomArea.trim()) return;
    await setDoc(doc(db, "areas", c), { nombre: nuevoNomArea.trim(), activa: true });
    setNuevoCodArea("");
    setNuevoNomArea("");
    toast({ title: "Área guardada", description: `${c} — ${nuevoNomArea}` });
  }

  async function handleAgregarProyecto() {
    const c = nuevoCodProy.trim().toUpperCase();
    if (!c || !nuevoNomProy.trim()) return;
    await setDoc(doc(db, "proyectos", c), { nombre: nuevoNomProy.trim(), activo: true });
    setNuevoCodProy("");
    setNuevoNomProy("");
    toast({ title: "Proyecto guardado", description: `${c} — ${nuevoNomProy}` });
  }

  async function handleGuardarMatriz() {
    if (!matrizForm) return;
    const correos = cxpInput
      .split(/[,;\s]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    try {
      await setDoc(doc(db, "config", "aprobaciones"), { ...matrizForm, correosCxp: correos });
      toast({
        title: "Matriz de Autorización Guardada",
        description: "Los nuevos umbrales de monto y plazos de recordatorio se han actualizado.",
      });
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
    }
  }

  return (
    <div id="tour-panel-catalogos-matriz" className="space-y-4">
      {catalogos.usandoSemilla && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-sm">
          <div>
            <span className="font-semibold">Catálogos base en modo vista previa:</span> Guarda los catálogos iniciales
            (17 familias, áreas, unidades y artículos de ejemplo) en Firestore con un clic para poder editarlos.
          </div>
          <Button size="sm" onClick={handleInicializarSemilla} disabled={inicializando}>
            {inicializando ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1.5" />}
            Guardar Catálogos Base en Firestore
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant={subTab === "catalogo" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("catalogo")}
        >
          <Package className="h-4 w-4 mr-1.5" /> Catálogo de Solicitudes (PRD) ({catalogos.articulos.length})
        </Button>
        <Button
          variant={subTab === "familias" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("familias")}
        >
          <Layers className="h-4 w-4 mr-1.5" /> Familias de Pedidos ({catalogos.familias.length})
        </Button>
        <Button
          variant={subTab === "areas_proyectos" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("areas_proyectos")}
        >
          <Building2 className="h-4 w-4 mr-1.5" /> Áreas y Proyectos
        </Button>
        <Button
          variant={subTab === "matriz" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("matriz")}
        >
          <ShieldCheck className="h-4 w-4 mr-1.5" /> Matriz de Montos y Aprobación
        </Button>
        <Button
          variant={subTab === "ferreterias" ? "default" : "outline"}
          size="sm"
          onClick={() => setSubTab("ferreterias")}
        >
          <Store className="h-4 w-4 mr-1.5" /> Ferreterías
        </Button>
      </div>

      {subTab === "ferreterias" && <PanelAdminFerreterias />}

      {subTab === "catalogo" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2 flex-1">
              <select
                className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={filtroFam}
                onChange={(e) => setFiltroFam(e.target.value)}
              >
                <option value="">Todas las familias</option>
                {catalogos.familias.map((f) => (
                  <option key={f.codigo} value={f.codigo}>
                    {f.nombre}
                  </option>
                ))}
              </select>
              <Input
                className="h-9 max-w-xs"
                placeholder="Buscar CAT, PRD, nombre o sinónimo…"
                value={busquedaArt}
                onChange={(e) => setBusquedaArt(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportarCatalogoExcel("xlsx")}
                title="Exportar el catálogo/inventario actual a Excel (.xlsx)"
              >
                <FileSpreadsheet className="h-4 w-4 mr-1.5 text-emerald-600" />
                Exportar Excel
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportarCatalogoExcel("csv")}
                title="Exportar el catálogo/inventario actual a CSV (.csv)"
              >
                <Download className="h-4 w-4 mr-1.5" />
                Exportar CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDescargarPlantillaCatalogo}
                title="Descargar plantilla Excel con columnas de ejemplo e instrucciones"
              >
                <FileSpreadsheet className="h-4 w-4 mr-1.5 text-emerald-600" />
                Plantilla Excel
              </Button>
              <label className="inline-flex items-center">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,text/csv"
                  className="hidden"
                  disabled={importandoCatalogo}
                  onChange={handleImportarCatalogoArchivo}
                />
                <span className="inline-flex items-center justify-center rounded-md text-xs font-medium ring-offset-background transition-colors border border-input bg-background hover:bg-accent hover:text-accent-foreground h-9 px-3 cursor-pointer">
                  {importandoCatalogo ? (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 mr-1.5 text-blue-600" />
                  )}
                  Importar Inventario (Excel / CSV)
                </span>
              </label>
              <Button
                size="sm"
                onClick={() =>
                  setEditandoArt({
                    familia: "",
                    nombre: "",
                    atributos: {},
                    unidad: "",
                    sinonimos: [],
                    activo: true,
                    codigoLocal: "",
                  })
                }
              >
                <PlusCircle className="h-4 w-4 mr-1.5" /> Nuevo Artículo
              </Button>
            </div>
          </div>

          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Artículo</TableHead>
                  <TableHead>Familia</TableHead>
                  <TableHead>Unidad</TableHead>
                  <TableHead>Código PRD (Local)</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {articulosFiltrados.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs">{a.id}</TableCell>
                    <TableCell>
                      <div className="font-medium">{a.nombre}</div>
                      {a.sinonimos?.length > 0 && (
                        <div className="text-xs text-muted-foreground">Sinónimos: {a.sinonimos.join(", ")}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {catalogos.familias.find((f) => f.codigo === a.familia)?.nombre ?? a.familia}
                    </TableCell>
                    <TableCell>{a.unidad}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {prdDe.get(a.id) || <span className="text-amber-600">Sin PRD</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditandoArt({ ...a, codigoLocal: prdDe.get(a.id) ?? "" })}
                      >
                        <Edit className="h-4 w-4 mr-1" /> Editar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {subTab === "familias" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() =>
                setEditandoFam({
                  nueva: true,
                  f: { codigo: "", nombre: "", unidadSugerida: "Pieza", atributos: [], activa: true },
                })
              }
            >
              <PlusCircle className="h-4 w-4 mr-1.5" /> Nueva Familia
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalogos.familias.map((f) => (
              <Card
                key={f.codigo}
                className="cursor-pointer hover:border-primary transition-colors"
                onClick={() => setEditandoFam({ nueva: false, f })}
              >
                <CardContent className="p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-muted-foreground">{f.codigo}</span>
                    {!f.activa && <Badge variant="secondary">Inactiva</Badge>}
                  </div>
                  <div className="font-semibold">{f.nombre}</div>
                  <div className="text-xs text-muted-foreground">
                    {f.atributos.length
                      ? f.atributos.map((a) => a.etiqueta).join(" · ")
                      : "Sin atributos (texto libre)"}
                  </div>
                  <div className="text-xs text-primary pt-1">
                    Unidad sugerida: {f.unidadSugerida}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {subTab === "areas_proyectos" && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Áreas / Departamentos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  className="w-32 font-mono uppercase"
                  placeholder="CÓDIGO"
                  value={nuevoCodArea}
                  onChange={(e) => setNuevoCodArea(e.target.value)}
                />
                <Input
                  className="flex-1"
                  placeholder="Nombre del área"
                  value={nuevoNomArea}
                  onChange={(e) => setNuevoNomArea(e.target.value)}
                />
                <Button size="sm" onClick={handleAgregarArea}>
                  Agregar
                </Button>
              </div>
              <ul className="divide-y text-sm">
                {catalogos.areas.map((a) => (
                  <li key={a.codigo} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs mr-2 text-muted-foreground">{a.codigo}</span>
                      <span className={a.activa ? "font-medium" : "line-through text-muted-foreground"}>
                        {a.nombre}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDoc(doc(db, "areas", a.codigo), { nombre: a.nombre, activa: !a.activa })}
                      >
                        {a.activa ? "Desactivar" : "Activar"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        title="Eliminar departamento/área"
                        onClick={async () => {
                          await eliminarArea(a.codigo);
                          toast({ title: "Área eliminada", description: a.nombre });
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Proyectos / Obras de Solicitud</CardTitle>
              <CardDescription className="text-xs">
                Se sincronizan automáticamente con los proyectos creados en el módulo Proyectos, más los que agregues aquí.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  className="w-36 font-mono uppercase"
                  placeholder="CÓDIGO"
                  value={nuevoCodProy}
                  onChange={(e) => setNuevoCodProy(e.target.value)}
                />
                <Input
                  className="flex-1"
                  placeholder="Nombre del proyecto"
                  value={nuevoNomProy}
                  onChange={(e) => setNuevoNomProy(e.target.value)}
                />
                <Button size="sm" onClick={handleAgregarProyecto}>
                  Agregar
                </Button>
              </div>
              <ul className="divide-y text-sm">
                {catalogos.proyectos.map((p) => (
                  <li key={p.codigo} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs mr-2 text-muted-foreground">{p.codigo}</span>
                      <span className={p.activo ? "font-medium" : "line-through text-muted-foreground"}>
                        {p.nombre}
                      </span>
                    </div>
                    {p.codigo !== "USO-INTERNO" && (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDoc(doc(db, "proyectos", p.codigo), { nombre: p.nombre, activo: !p.activo })}
                        >
                          {p.activo ? "Desactivar" : "Activar"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          title="Eliminar proyecto"
                          onClick={async () => {
                            await eliminarProyecto(p.codigo);
                            toast({ title: "Proyecto eliminado", description: p.nombre });
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      {subTab === "matriz" && matrizForm && (
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Matriz de Autorización por Monto (sin IVA) y Plazos</CardTitle>
              <CardDescription>
                Define hasta qué monto autoriza el Encargado de Compras, el Director Operativo y Dirección General.
              </CardDescription>
            </div>
            <Button size="sm" onClick={handleGuardarMatriz}>
              <Save className="h-4 w-4 mr-1.5" /> Guardar Matriz
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start gap-3 rounded-xl border bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 p-3.5 cursor-pointer">
              <Checkbox
                checked={matrizForm.gerenteMontoLibre !== false}
                onCheckedChange={(v) =>
                  setMatrizForm({ ...matrizForm, gerenteMontoLibre: Boolean(v) })
                }
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <span className="text-sm font-semibold text-emerald-900 dark:text-emerald-200 block">
                  Gerente de Compras con monto libre (sin depender de Dirección / Dueño)
                </span>
                <span className="text-xs text-muted-foreground block">
                  Cuando está activo, el Gerente de Compras puede autorizar cualquier compra sin tope de monto y pasar directo a Orden de Compra.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-xl border bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900 p-3.5 cursor-pointer">
              <Checkbox
                checked={matrizForm.bloquearFinDeSemana !== false}
                onCheckedChange={(v) =>
                  setMatrizForm({ ...matrizForm, bloquearFinDeSemana: Boolean(v) })
                }
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <span className="text-sm font-semibold text-amber-900 dark:text-amber-200 block">
                  Bloquear nuevas solicitudes en fin de semana (Sábado y Domingo)
                </span>
                <span className="text-xs text-muted-foreground block">
                  Impide que los usuarios generen o envíen solicitudes de compra durante sábado y domingo. Disponible de lunes a viernes.
                </span>
              </div>
            </label>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Compras autoriza hasta (MXN sin IVA)</Label>
                <Input
                  type="number"
                  min={0}
                  step={1000}
                  disabled={matrizForm.gerenteMontoLibre !== false}
                  value={matrizForm.umbralCompras}
                  onChange={(e) => setMatrizForm({ ...matrizForm, umbralCompras: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Dirección General arriba de (MXN)</Label>
                <Input
                  type="number"
                  min={0}
                  step={1000}
                  disabled={matrizForm.gerenteMontoLibre !== false}
                  value={matrizForm.umbralDireccion}
                  onChange={(e) => setMatrizForm({ ...matrizForm, umbralDireccion: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Recordatorio Normal (horas)</Label>
                <Input
                  type="number"
                  min={1}
                  value={matrizForm.horasRecordatorio}
                  onChange={(e) => setMatrizForm({ ...matrizForm, horasRecordatorio: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Recordatorio Urgente (horas)</Label>
                <Input
                  type="number"
                  min={1}
                  value={matrizForm.horasRecordatorioUrgente}
                  onChange={(e) => setMatrizForm({ ...matrizForm, horasRecordatorioUrgente: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                <Label className="text-xs font-semibold">Correos de Cuentas por Pagar (separados por coma)</Label>
                <Input
                  placeholder="cxp@lebaref.com"
                  value={cxpInput}
                  onChange={(e) => setCxpInput(e.target.value)}
                />
              </div>
            </div>
            <div className="rounded-xl bg-muted p-3 text-xs space-y-1">
              {matrizForm.gerenteMontoLibre !== false ? (
                <div className="font-medium text-emerald-700 dark:text-emerald-400">
                  • <b>Monto Libre Activo:</b> El Encargado / Gerente de Compras autoriza cualquier monto directamente sin depender de Dirección General.
                </div>
              ) : (
                <>
                  <div>• Hasta <b>{pesos(matrizForm.umbralCompras)}</b> → Autoriza Encargado / Gerente de Compras</div>
                  <div>
                    • Más de <b>{pesos(matrizForm.umbralCompras)}</b>{" "}
                    {matrizForm.umbralDireccion > 0 ? `hasta ${pesos(matrizForm.umbralDireccion)}` : ""} → Autoriza Director Operativo
                  </div>
                  {matrizForm.umbralDireccion > 0 && (
                    <div>• Más de <b>{pesos(matrizForm.umbralDireccion)}</b> → Autoriza Dirección General</div>
                  )}
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {editandoArt && (
        <ModalFormularioArticulo
          inicial={editandoArt}
          familias={catalogos.familias}
          unidades={catalogos.unidades}
          alCerrar={() => setEditandoArt(null)}
        />
      )}

      {editandoFam && (
        <ModalEditorFamilia
          inicial={editandoFam.f}
          nueva={editandoFam.nueva}
          unidades={catalogos.unidades}
          alCerrar={() => setEditandoFam(null)}
        />
      )}
    </div>
  );
}

function ModalEditorFamilia({
  inicial,
  nueva,
  unidades,
  alCerrar,
}: {
  inicial: Familia;
  nueva: boolean;
  unidades: string[];
  alCerrar: () => void;
}) {
  const { toast } = useToast();
  const [f, setF] = useState<Familia>(inicial);
  const [guardando, setGuardando] = useState(false);

  const claveDe = (t: string) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");

  async function guardar() {
    const codigo = f.codigo.trim().toUpperCase();
    if (!codigo || !f.nombre.trim()) {
      toast({ title: "Datos requeridos", description: "Código y nombre son obligatorios.", variant: "destructive" });
      return;
    }
    setGuardando(true);
    try {
      const atributos: AtributoFamilia[] = f.atributos
        .filter((a) => a.etiqueta.trim())
        .map((a) => ({
          clave: a.clave || claveDe(a.etiqueta),
          etiqueta: a.etiqueta.trim(),
          tipo: a.tipo,
          obligatorio: a.obligatorio,
          ...(a.tipo === "opciones"
            ? { opciones: (a.opciones ?? []).map((o) => o.trim()).filter(Boolean) }
            : {}),
          ...(a.sufijo?.trim() ? { sufijo: a.sufijo.trim() } : {}),
        }));
      await guardarFamilia(codigo, {
        nombre: f.nombre.trim(),
        unidadSugerida: f.unidadSugerida,
        atributos,
        activa: f.activa,
      });
      toast({ title: "Familia guardada", description: `${codigo} — ${f.nombre}` });
      alCerrar();
    } catch (e) {
      toast({ title: "Error", description: (e as Error).message, variant: "destructive" });
      setGuardando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && alCerrar()}>
      <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{nueva ? "Nueva Familia de Material" : `Familia ${f.codigo}`}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Código *</Label>
            <Input
              className="font-mono uppercase"
              value={f.codigo}
              disabled={!nueva}
              onChange={(e) => setF({ ...f, codigo: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Nombre *</Label>
            <Input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Unidad sugerida</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={f.unidadSugerida}
              onChange={(e) => setF({ ...f, unidadSugerida: e.target.value })}
            >
              {unidades.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-semibold">Atributos que se piden al solicitante</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setF({
                  ...f,
                  atributos: [...f.atributos, { clave: "", etiqueta: "", tipo: "texto", obligatorio: false }],
                })
              }
            >
              + Agregar Atributo
            </Button>
          </div>
          {f.atributos.map((a, i) => (
            <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-5 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Etiqueta</Label>
                <Input
                  value={a.etiqueta}
                  placeholder="Ej. Calibre"
                  onChange={(e) =>
                    setF({
                      ...f,
                      atributos: f.atributos.map((x, j) => (j === i ? { ...x, etiqueta: e.target.value } : x)),
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tipo</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={a.tipo}
                  onChange={(e) =>
                    setF({
                      ...f,
                      atributos: f.atributos.map((x, j) =>
                        j === i ? { ...x, tipo: e.target.value as TipoAtributo } : x
                      ),
                    })
                  }
                >
                  <option value="texto">Texto</option>
                  <option value="numero">Número</option>
                  <option value="opciones">Lista de opciones</option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">
                  {a.tipo === "opciones" ? "Opciones (separadas por coma)" : "Sufijo (ej. AWG, mm)"}
                </Label>
                {a.tipo === "opciones" ? (
                  <Input
                    value={(a.opciones ?? []).join(", ")}
                    onChange={(e) =>
                      setF({
                        ...f,
                        atributos: f.atributos.map((x, j) =>
                          j === i ? { ...x, opciones: e.target.value.split(",").map((o) => o.trimStart()) } : x
                        ),
                      })
                    }
                  />
                ) : (
                  <Input
                    value={a.sufijo ?? ""}
                    onChange={(e) =>
                      setF({
                        ...f,
                        atributos: f.atributos.map((x, j) => (j === i ? { ...x, sufijo: e.target.value } : x)),
                      })
                    }
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-2 pb-1">
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <Checkbox
                    checked={a.obligatorio}
                    onCheckedChange={(c) =>
                      setF({
                        ...f,
                        atributos: f.atributos.map((x, j) =>
                          j === i ? { ...x, obligatorio: Boolean(c) } : x
                        ),
                      })
                    }
                  />
                  Oblig.
                </label>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setF({ ...f, atributos: f.atributos.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={guardando}>
            Guardar Familia
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Componente Principal PurchaseRequestManager ----------

export function PurchaseRequestManager({ mode = "module" }: { mode?: "module" | "config" }) {
  const { user, isLoading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const urlTab = searchParams?.get("tab");
  const [userData, setUserData] = useState<Record<string, any> | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const { toast } = useToast();
  const [vistaActual, setVistaActual] = useState<"bandejas" | "nueva" | "editar" | "detalle">("bandejas");
  const [folioSeleccionado, setFolioSeleccionado] = useState<string | null>(null);
  const configAprobGlobal = useConfigAprobaciones();
  const bloqueadoFinDeSemana =
    (configAprobGlobal?.config.bloquearFinDeSemana !== false) && esFinDeSemana();
  const [tabActiva, setTabActiva] = useState<string>(
    mode === "config" ? "todas" : urlTab || "mias"
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoadingProfile(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        setUserData(snap.exists() ? snap.data() : {});
        setLoadingProfile(false);
      },
      () => {
        setUserData({});
        setLoadingProfile(false);
      }
    );
    return () => unsub();
  }, [user, authLoading]);

  const perfil = useMemo(
    () => mapearPerfilLebaref(user?.uid || "", userData, user),
    [user, userData]
  );

  const invPerms = useMemo(
    () => resolveInventoryPermissions(userData),
    [userData]
  );

  const esEncargado = esCompras(perfil);
  const tieneAprobaciones = esAprobador(perfil);
  const hasPrAccess =
    userData?.role === "admin" ||
    Boolean(userData?.permissions?.purchase_requests) ||
    Boolean(userData?.permissions?.purchase_requests_own) ||
    esEncargado ||
    tieneAprobaciones;
  const usuarioListo = Boolean(user?.uid) && !authLoading && !loadingProfile;

  useEffect(() => {
    if (mode === "module") {
      let targetTab = urlTab || "mias";
      if (targetTab === "catalogos") {
        targetTab = esEncargado ? "todas" : "mias";
      }
      if (!loadingProfile) {
        if ((targetTab === "todas" || targetTab === "comparativas") && !esEncargado) {
          targetTab = "mias";
        } else if (targetTab === "aprobaciones" && !tieneAprobaciones) {
          targetTab = "mias";
        }
      }
      setTabActiva(targetTab);
      setVistaActual("bandejas");
      setFolioSeleccionado(null);
    }
  }, [urlTab, mode, esEncargado, tieneAprobaciones, loadingProfile]);

  const catalogos = useCatalogos(usuarioListo);
  const misSolicitudes = useMisSolicitudes(usuarioListo ? user!.uid : null);
  const todasSolicitudes = useTodasSolicitudes(usuarioListo && (esEncargado || esDireccion(perfil)));
  const areaSolicitudes = useSolicitudesArea(
    usuarioListo && tieneAprobaciones && !esEncargado && !esDireccion(perfil) ? perfil.area : null
  );
  const [stockAlmacenBandeja, setStockAlmacenBandeja] = useState<StockAlmacenLite[]>([]);
  const [proveedoresLista, setProveedoresLista] = useState<ProveedorRef[]>([]);
  const [modalOfertaTab, setModalOfertaTab] = useState(false);
  const [folioOfertaTab, setFolioOfertaTab] = useState<string>("");

  // Filtros de "Mis Solicitudes" (tab=mias)
  const [busquedaMias, setBusquedaMias] = useState("");
  const [fechaMias, setFechaMias] = useState<DateRange | undefined>(undefined);
  const [estatusMias, setEstatusMias] = useState<string>("TODOS");
  const [modalidadMias, setModalidadMias] = useState<string>("TODAS");
  const [soloUrgentesMias, setSoloUrgentesMias] = useState(false);

  // Filtros de "Por Aprobar / Autorizar" (tab=aprobaciones)
  const [busquedaAprob, setBusquedaAprob] = useState("");
  const [fechaAprob, setFechaAprob] = useState<DateRange | undefined>(undefined);
  const [filtroEstadoAprob, setFiltroEstadoAprob] = useState<
    "PENDIENTES" | "POR_APROBAR" | "POR_AUTORIZAR" | "APROBADAS" | "RECHAZADAS" | "TODAS"
  >("PENDIENTES");
  const [areaAprob, setAreaAprob] = useState("");
  const [soloUrgentesAprob, setSoloUrgentesAprob] = useState(false);

  // Filtros de "Cotizaciones de proveedores" (tab=comparativas)
  const [busquedaComp, setBusquedaComp] = useState("");
  const [fechaComp, setFechaComp] = useState<DateRange | undefined>(undefined);
  const [estatusComp, setEstatusComp] = useState<string>("EN_PROCESO");
  const [ofertasComp, setOfertasComp] = useState<
    "TODAS" | "SIN_OFERTAS" | "EN_PROCESO" | "COMPLETAS" | "CON_GANADORA"
  >("TODAS");
  const [areaComp, setAreaComp] = useState("");

  useEffect(() => {
    if (!usuarioListo || !esEncargado) {
      setProveedoresLista([]);
      return;
    }
    return onSnapshot(
      collection(db, "suppliers"),
      (snap) => {
        setProveedoresLista(
          snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                name: String(x.name || ""),
                rfc: String(x.rfc || ""),
                contactPerson: String(x.contactPerson || ""),
                phone: String(x.phone || ""),
                email: String(x.email || ""),
                creditTime: String(x.creditTime || ""),
                address: String(x.address || ""),
              };
            })
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      },
      () => setProveedoresLista([])
    );
  }, [usuarioListo, esEncargado]);

  useEffect(() => {
    if (!usuarioListo || !esEncargado) {
      setStockAlmacenBandeja([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, "spare_parts"),
      (snap) => {
        setStockAlmacenBandeja(
          snap.docs.map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              sku: String(raw.sku || ""),
              barcode: String(raw.barcode || ""),
              name: String(raw.name || ""),
              stock: Number(raw.stock ?? 0),
            };
          })
        );
      },
      () => setStockAlmacenBandeja([])
    );
    return () => unsub();
  }, [usuarioListo, esEncargado]);

  const listaMisSolicitudes = useMemo(
    () => (misSolicitudes.datos ?? []).slice().sort((a, b) => b.creadaEn - a.creadaEn),
    [misSolicitudes.datos]
  );

  const misSolicitudesFiltradas = useMemo(() => {
    return listaMisSolicitudes
      .filter((s) => estatusMias === "TODOS" || s.estatus === estatusMias)
      .filter((s) => modalidadMias === "TODAS" || s.modalidad === modalidadMias)
      .filter((s) => !soloUrgentesMias || s.urgencia === "URGENTE")
      .filter((s) => enRangoFecha(s.creadaEn, fechaMias))
      .filter((s) => {
        if (!busquedaMias.trim()) return true;
        const areaNom = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? "";
        return coincidencia(busquedaMias, textoBuscableSolicitud(s, areaNom, esEncargado)) > 0;
      });
  }, [
    listaMisSolicitudes,
    estatusMias,
    modalidadMias,
    soloUrgentesMias,
    fechaMias,
    busquedaMias,
    catalogos.areas,
    esEncargado,
  ]);

  const fuenteAprobaciones = useMemo(() => {
    if (esEncargado || esDireccion(perfil)) return todasSolicitudes.datos ?? [];
    return areaSolicitudes.datos ?? [];
  }, [esEncargado, perfil, todasSolicitudes.datos, areaSolicitudes.datos]);

  const pendientesPorAprobar = useMemo(
    () =>
      fuenteAprobaciones.filter(
        (s) => puedeAprobar(perfil, s) || puedeAutorizar(perfil, s)
      ),
    [fuenteAprobaciones, perfil]
  );

  const aprobacionesFiltradas = useMemo(() => {
    return fuenteAprobaciones
      .filter((s) => {
        if (filtroEstadoAprob === "PENDIENTES") return puedeAprobar(perfil, s) || puedeAutorizar(perfil, s);
        if (filtroEstadoAprob === "POR_APROBAR") return puedeAprobar(perfil, s);
        if (filtroEstadoAprob === "POR_AUTORIZAR") return puedeAutorizar(perfil, s);
        if (filtroEstadoAprob === "APROBADAS") {
          return [
            "APROBADA",
            "EXPORTADA",
            "IMPORTADA",
            "EN_COMPARATIVA",
            "AUTORIZADA",
            "OC_PARCIAL",
            "OC_GENERADA",
            "LISTO_ALMACEN",
            "ENTREGADA",
          ].includes(s.estatus);
        }
        if (filtroEstadoAprob === "RECHAZADAS") return ["RECHAZADA", "CANCELADA"].includes(s.estatus);
        return s.estatus !== "BORRADOR";
      })
      .filter((s) => !areaAprob || s.area === areaAprob)
      .filter((s) => !soloUrgentesAprob || s.urgencia === "URGENTE")
      .filter((s) => enRangoFecha(s.creadaEn, fechaAprob))
      .filter((s) => {
        if (!busquedaAprob.trim()) return true;
        const areaNom = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? "";
        return coincidencia(busquedaAprob, textoBuscableSolicitud(s, areaNom, true)) > 0;
      })
      .slice()
      .sort((a, b) => b.creadaEn - a.creadaEn);
  }, [
    fuenteAprobaciones,
    filtroEstadoAprob,
    perfil,
    areaAprob,
    soloUrgentesAprob,
    fechaAprob,
    busquedaAprob,
    catalogos.areas,
  ]);

  const solicitudActiva = useMemo(() => {
    if (!folioSeleccionado) return null;
    return (
      (todasSolicitudes.datos ?? []).find((s) => s.folioWeb === folioSeleccionado) ||
      (misSolicitudes.datos ?? []).find((s) => s.folioWeb === folioSeleccionado) ||
      (areaSolicitudes.datos ?? []).find((s) => s.folioWeb === folioSeleccionado) ||
      null
    );
  }, [folioSeleccionado, todasSolicitudes.datos, misSolicitudes.datos, areaSolicitudes.datos]);

  if (authLoading || loadingProfile) {
    return (
      <div className="flex h-64 w-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!hasPrAccess) {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-2">
          <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground" />
          <h2 className="text-lg font-semibold">Acceso restringido</h2>
          <p className="text-sm text-muted-foreground">
            Tu cuenta no tiene asignado el módulo de Solicitudes de Compra. Solicita acceso a un Administrador en Control de Usuarios.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (vistaActual === "nueva") {
    return (
      <FormularioSolicitudView
        perfil={perfil}
        catalogos={catalogos}
        bloqueadoFinDeSemana={bloqueadoFinDeSemana}
        alTerminar={(folio) => {
          setFolioSeleccionado(folio);
          setVistaActual("detalle");
        }}
        alCancelar={() => setVistaActual("bandejas")}
      />
    );
  }

  if (vistaActual === "editar" && solicitudActiva) {
    return (
      <FormularioSolicitudView
        perfil={perfil}
        catalogos={catalogos}
        existente={solicitudActiva}
        bloqueadoFinDeSemana={bloqueadoFinDeSemana}
        alTerminar={(folio) => {
          setFolioSeleccionado(folio);
          setVistaActual("detalle");
        }}
        alCancelar={() => setVistaActual("detalle")}
      />
    );
  }

  if (vistaActual === "detalle" && solicitudActiva) {
    return (
      <DetalleYRevisionSolicitud
        s={solicitudActiva}
        perfil={perfil}
        catalogos={catalogos}
        invPerms={invPerms}
        bloqueadoFinDeSemana={bloqueadoFinDeSemana}
        alVolver={() => {
          setVistaActual("bandejas");
          setFolioSeleccionado(null);
        }}
        alEditarBorrador={() => setVistaActual("editar")}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div id="tour-solicitudes-header" className="flex items-center gap-3">
          <div className="p-2.5 bg-primary/10 text-primary rounded-xl">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              {mode === "config"
                ? "Control Central de Solicitudes de Compra (Encargado)"
                : "Solicitudes de Compra e Insumos"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "config"
                ? "Visualiza todas las solicitudes de la empresa, normaliza códigos PRD, exporta en lote (CSV y PDF) y controla comparativas y entregas."
                : `Solicita materiales o presupuestos para tus proyectos y consulta su estatus en tiempo real. (${perfil.nombre} · Área: ${perfil.area})`}
            </p>
          </div>
        </div>

        {(tabActiva === "mias" || tabActiva === "todas") && (
          <div id="tour-acciones-guia" className="flex flex-wrap items-center gap-2">
            <Button
              id="tour-btn-nueva-solicitud"
              disabled={bloqueadoFinDeSemana}
              onClick={() => {
                if (bloqueadoFinDeSemana) {
                  toast({
                    title: "Solicitudes bloqueadas en fin de semana",
                    description: "La creación de solicitudes está disponible únicamente de lunes a viernes.",
                    variant: "destructive",
                  });
                  return;
                }
                setVistaActual("nueva");
              }}
              className="gap-2"
              title={
                bloqueadoFinDeSemana
                  ? "Bloqueado en fin de semana (disponible de lunes a viernes)"
                  : "Crear una nueva solicitud de compra"
              }
            >
              <PlusCircle className="h-4 w-4" />
              {bloqueadoFinDeSemana ? "Bloqueado (Fin de semana)" : "Nueva Solicitud de Compra"}
            </Button>
          </div>
        )}
      </div>

      {bloqueadoFinDeSemana && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            <b>Fin de semana:</b> El envío y generación de nuevas solicitudes de compra está bloqueado en sábado y domingo. Disponible de lunes a viernes.
          </span>
        </div>
      )}

      <Tabs value={tabActiva} onValueChange={setTabActiva} className="space-y-4">
        {mode === "config" && (
          <TabsList className="flex flex-wrap h-auto gap-1 bg-muted p-1 rounded-xl">
            {tieneAprobaciones && (
              <TabsTrigger value="aprobaciones" className="gap-2 py-2">
                <CheckCircle2 className="h-4 w-4" />
                Por Aprobar / Autorizar
                {pendientesPorAprobar.length > 0 && (
                  <Badge variant="destructive" className="ml-1 px-1.5 py-0 text-[10px]">
                    {pendientesPorAprobar.length}
                  </Badge>
                )}
              </TabsTrigger>
            )}

            {esEncargado && (
              <TabsTrigger value="todas" className="gap-2 py-2">
                <ShoppingBag className="h-4 w-4" />
                Todas las Solicitudes / Bandeja Compras ({(todasSolicitudes.datos ?? []).filter((s) => s.estatus !== "BORRADOR").length})
              </TabsTrigger>
            )}
          </TabsList>
        )}

        {/* PESTAÑA 1: MIS SOLICITUDES (Para todos los usuarios) */}
        <TabsContent value="mias">
          <Card id="tour-tabla-mis-solicitudes">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Mis Solicitudes Creadas</CardTitle>
              <CardDescription>
                Haz clic en el folio para ver el detalle, descargar el PDF con QR o editar si sigue en Borrador.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Barra de búsqueda y filtros */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="h-9 pl-8 text-xs"
                      placeholder="Buscar por folio, proyecto, artículo, estatus…"
                      value={busquedaMias}
                      onChange={(e) => setBusquedaMias(e.target.value)}
                    />
                  </div>
                  <DateRangeFilter
                    date={fechaMias}
                    onChange={setFechaMias}
                    className="h-9 text-xs sm:w-[215px]"
                  />
                  <select
                    className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                    value={estatusMias}
                    onChange={(e) => setEstatusMias(e.target.value)}
                  >
                    <option value="TODOS">Todos los estatus</option>
                    {Object.entries(ESTATUS).map(([clave, meta]) => (
                      <option key={clave} value={clave}>
                        {meta.etiqueta}
                      </option>
                    ))}
                  </select>
                  <select
                    className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                    value={modalidadMias}
                    onChange={(e) => setModalidadMias(e.target.value)}
                  >
                    <option value="TODAS">Todas las modalidades</option>
                    {Object.entries(MODALIDADES).map(([clave, label]) => (
                      <option key={clave} value={clave}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant={soloUrgentesMias ? "destructive" : "outline"}
                    size="sm"
                    className="h-9 gap-1 text-xs"
                    onClick={() => setSoloUrgentesMias((v) => !v)}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" /> Urgentes
                  </Button>
                  {(Boolean(busquedaMias) || Boolean(fechaMias?.from) || estatusMias !== "TODOS" || modalidadMias !== "TODAS" || soloUrgentesMias) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9"
                      title="Limpiar filtros"
                      onClick={() => {
                        setBusquedaMias("");
                        setFechaMias(undefined);
                        setEstatusMias("TODOS");
                        setModalidadMias("TODAS");
                        setSoloUrgentesMias(false);
                      }}
                    >
                      <Eraser className="h-4 w-4" />
                      <span className="sr-only">Limpiar filtros</span>
                    </Button>
                  )}
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  Mostrando {misSolicitudesFiltradas.length} de {listaMisSolicitudes.length}
                </span>
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Folio</TableHead>
                      <TableHead>Modalidad</TableHead>
                      <TableHead>Proyecto</TableHead>
                      <TableHead>Artículos</TableHead>
                      <TableHead>Se requiere</TableHead>
                      <TableHead>Creada</TableHead>
                      <TableHead>Estatus</TableHead>
                      <TableHead className="text-right">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {!listaMisSolicitudes.length ? (
                      <TableRow>
                        <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                          Aún no has creado solicitudes. Usa el botón «Nueva Solicitud de Compra».
                        </TableCell>
                      </TableRow>
                    ) : !misSolicitudesFiltradas.length ? (
                      <TableRow>
                        <TableCell colSpan={8} className="h-24 text-center text-muted-foreground space-y-2">
                          <div>No se encontraron solicitudes con esos filtros.</div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1"
                            onClick={() => {
                              setBusquedaMias("");
                              setFechaMias(undefined);
                              setEstatusMias("TODOS");
                              setModalidadMias("TODAS");
                              setSoloUrgentesMias(false);
                            }}
                          >
                            <Eraser className="h-3.5 w-3.5" /> Limpiar filtros
                          </Button>
                        </TableCell>
                      </TableRow>
                    ) : (
                      misSolicitudesFiltradas.map((s) => (
                        <TableRow key={s.folioWeb}>
                          <TableCell className="whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setFolioSeleccionado(s.folioWeb);
                                setVistaActual("detalle");
                              }}
                              className="font-mono text-xs font-semibold text-primary hover:underline whitespace-nowrap"
                            >
                              {s.folioWeb}
                            </button>
                          </TableCell>
                          <TableCell>{MODALIDADES[s.modalidad]}</TableCell>
                          <TableCell>{s.proyecto || "—"}</TableCell>
                          <TableCell>{s.partidas.length}</TableCell>
                          <TableCell>
                            {fechaIso(s.fechaRequerida)}{" "}
                            {s.urgencia === "URGENTE" && (
                              <Badge variant="destructive" className="ml-1 text-[10px]">
                                Urgente
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-muted-foreground">{fecha(s.creadaEn)}</TableCell>
                          <TableCell>
                            <EstatusBadge estatus={s.estatus} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setFolioSeleccionado(s.folioWeb);
                                setVistaActual("detalle");
                              }}
                            >
                              <Eye className="h-4 w-4 mr-1" /> Ver
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* PESTAÑA 2: APROBACIONES (Jefe de área / Director / Dirección / Admin) */}
        {tieneAprobaciones && (
          <TabsContent value="aprobaciones">
            <Card id="tour-seccion-aprobaciones">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Solicitudes Pendientes de Aprobar o Autorizar</CardTitle>
                <CardDescription>
                  Solicitudes de tu área que esperan visto bueno o compras cotizadas que requieren tu autorización por monto.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Barra de búsqueda y filtros (siempre visible, incluso sin pendientes) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                    <div className="relative flex-1 min-w-[210px] max-w-xs">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        className="h-9 pl-8 text-xs"
                        placeholder="Buscar por folio, solicitante, proyecto, artículo, proveedor…"
                        value={busquedaAprob}
                        onChange={(e) => setBusquedaAprob(e.target.value)}
                      />
                    </div>
                    <DateRangeFilter
                      date={fechaAprob}
                      onChange={setFechaAprob}
                      className="h-9 text-xs sm:w-[215px]"
                    />
                    <select
                      className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                      value={filtroEstadoAprob}
                      onChange={(e) =>
                        setFiltroEstadoAprob(
                          e.target.value as
                            | "PENDIENTES"
                            | "POR_APROBAR"
                            | "POR_AUTORIZAR"
                            | "APROBADAS"
                            | "RECHAZADAS"
                            | "TODAS"
                        )
                      }
                    >
                      <option value="PENDIENTES">Pendientes por aprobar / autorizar</option>
                      <option value="POR_APROBAR">Solo por aprobar</option>
                      <option value="POR_AUTORIZAR">Solo por autorizar</option>
                      <option value="APROBADAS">Ya aprobadas / en proceso</option>
                      <option value="RECHAZADAS">Rechazadas / canceladas</option>
                      <option value="TODAS">Todas las solicitudes</option>
                    </select>
                    <select
                      className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                      value={areaAprob}
                      onChange={(e) => setAreaAprob(e.target.value)}
                    >
                      <option value="">Todas las áreas</option>
                      {catalogos.areas.map((a) => (
                        <option key={a.codigo} value={a.codigo}>
                          {a.nombre}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant={soloUrgentesAprob ? "destructive" : "outline"}
                      size="sm"
                      className="h-9 gap-1 text-xs"
                      onClick={() => setSoloUrgentesAprob((v) => !v)}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" /> Urgentes
                    </Button>
                    {(Boolean(busquedaAprob) || Boolean(fechaAprob?.from) || filtroEstadoAprob !== "PENDIENTES" || Boolean(areaAprob) || soloUrgentesAprob) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9"
                        title="Limpiar filtros"
                        onClick={() => {
                          setBusquedaAprob("");
                          setFechaAprob(undefined);
                          setFiltroEstadoAprob("PENDIENTES");
                          setAreaAprob("");
                          setSoloUrgentesAprob(false);
                        }}
                      >
                        <Eraser className="h-4 w-4" />
                        <span className="sr-only">Limpiar filtros</span>
                      </Button>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    Mostrando {aprobacionesFiltradas.length} de {fuenteAprobaciones.filter((x) => x.estatus !== "BORRADOR").length}
                  </span>
                </div>

                {!aprobacionesFiltradas.length ? (
                  <div className="py-10 text-center text-sm text-muted-foreground space-y-3">
                    <p>
                      {filtroEstadoAprob === "PENDIENTES" && !busquedaAprob.trim() && !fechaAprob?.from && !areaAprob && !soloUrgentesAprob
                        ? "No tienes solicitudes pendientes de aprobar o autorizar en este momento."
                        : "No se encontraron solicitudes con esos filtros."}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {filtroEstadoAprob === "PENDIENTES" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => setFiltroEstadoAprob("APROBADAS")}
                        >
                          Ver ya aprobadas / todas
                        </Button>
                      )}
                      {(Boolean(busquedaAprob) || Boolean(fechaAprob?.from) || filtroEstadoAprob !== "PENDIENTES" || Boolean(areaAprob) || soloUrgentesAprob) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs gap-1"
                          onClick={() => {
                            setBusquedaAprob("");
                            setFechaAprob(undefined);
                            setFiltroEstadoAprob("PENDIENTES");
                            setAreaAprob("");
                            setSoloUrgentesAprob(false);
                          }}
                        >
                          <Eraser className="h-3.5 w-3.5" /> Limpiar filtros
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {aprobacionesFiltradas.map((s) => (
                      <Card
                        key={s.folioWeb}
                        className="cursor-pointer hover:border-primary transition-colors"
                        onClick={() => {
                          setFolioSeleccionado(s.folioWeb);
                          setVistaActual("detalle");
                        }}
                      >
                        <CardContent className="p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-primary">{s.folioWeb}</span>
                            <EstatusBadge estatus={s.estatus} />
                          </div>
                          <div className="font-semibold text-sm">{s.solicitante.nombre}</div>
                          <div className="text-xs text-muted-foreground">
                            Área: {s.area} · Proyecto: {s.proyecto}
                          </div>
                          {s.autorizacion && s.estatus === "EN_AUTORIZACION" && (
                            <div className="rounded-lg bg-muted p-2 text-xs">
                              <div className="text-base font-bold">{pesos(s.autorizacion.monto)} sin IVA</div>
                              <div>Proveedor: {s.autorizacion.proveedor}</div>
                            </div>
                          )}
                          <div className="text-xs text-muted-foreground">
                            {s.partidas.length} partida(s) · Se requiere: {fechaIso(s.fechaRequerida)}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* PESTAÑA 3: BANDEJA GENERAL DE COMPRAS (Encargado de Compras / Admin) */}
        {esEncargado && (
          <TabsContent value="todas">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Bandeja General de Solicitudes de Compra</CardTitle>
                <CardDescription>
                  Revisa todas las solicitudes de la empresa, normaliza códigos PRD, exporta en lote el CSV + PDF y registra cotizaciones.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                <BandejaComprasSection
                  perfil={perfil}
                  catalogos={catalogos}
                  solicitudes={todasSolicitudes.datos ?? []}
                  configAprob={configAprobGlobal?.config}
                  stockAlmacen={stockAlmacenBandeja}
                  alAbrirSolicitud={(folio) => {
                    setFolioSeleccionado(folio);
                    setVistaActual("detalle");
                  }}
                />
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* PESTAÑA 4: COTIZACIONES DE PROVEEDORES (Cuadro Comparativo Multi-Proveedor) */}
        {esEncargado && (
          <TabsContent value="comparativas">
            {(() => {
              const baseComp = (todasSolicitudes.datos ?? []).filter((s) => s.estatus !== "BORRADOR");
              const enProceso = baseComp.filter((s) =>
                ["APROBADA", "EXPORTADA", "IMPORTADA", "EN_COMPARATIVA", "EN_AUTORIZACION"].includes(s.estatus)
              );
              const compFiltradas = baseComp
                .filter((s) => {
                  if (estatusComp === "EN_PROCESO") {
                    return ["APROBADA", "EXPORTADA", "IMPORTADA", "EN_COMPARATIVA", "EN_AUTORIZACION"].includes(s.estatus);
                  }
                  if (estatusComp === "TODAS") return true;
                  return s.estatus === estatusComp;
                })
                .filter((s) => {
                  const ofs = s.comparativas ?? [];
                  if (ofertasComp === "SIN_OFERTAS") return ofs.length === 0;
                  if (ofertasComp === "EN_PROCESO") return ofs.length > 0 && ofs.length < 3;
                  if (ofertasComp === "COMPLETAS") return ofs.length >= 3;
                  if (ofertasComp === "CON_GANADORA") return ofs.some((o) => Boolean(o.seleccionada));
                  return true;
                })
                .filter((s) => !areaComp || s.area === areaComp)
                .filter((s) => enRangoFecha(s.creadaEn, fechaComp))
                .filter((s) => {
                  if (!busquedaComp.trim()) return true;
                  const areaNom = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? "";
                  return coincidencia(busquedaComp, textoBuscableSolicitud(s, areaNom, true)) > 0;
                })
                .slice()
                .sort((a, b) => b.creadaEn - a.creadaEn);
              const solTargetModal =
                enProceso.find((s) => s.folioWeb === folioOfertaTab) ||
                compFiltradas.find((s) => s.folioWeb === folioOfertaTab) ||
                enProceso[0] ||
                baseComp[0] ||
                null;
              const hayFiltrosComp =
                Boolean(busquedaComp) ||
                Boolean(fechaComp?.from) ||
                estatusComp !== "EN_PROCESO" ||
                ofertasComp !== "TODAS" ||
                Boolean(areaComp);
              return (
                <Card>
                  <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        <Scale className="h-5 w-5" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Cotizaciones de Proveedores (Comparativas)</CardTitle>
                        <CardDescription>
                          Registra ofertas estructuradas (meta: 3 proveedores por solicitud), compara ahorros y genera la Orden de Compra.
                        </CardDescription>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      className="h-9 text-xs gap-1.5"
                      disabled={!enProceso.length}
                      onClick={() => {
                        setFolioOfertaTab(enProceso[0]?.folioWeb || "");
                        setModalOfertaTab(true);
                      }}
                    >
                      <PlusCircle className="h-4 w-4" /> Registrar Cotización
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {/* Barra de búsqueda y filtros */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                        <div className="relative flex-1 min-w-[200px] max-w-xs">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            className="h-9 pl-8 text-xs"
                            placeholder="Buscar por folio, proyecto, proveedor, artículo…"
                            value={busquedaComp}
                            onChange={(e) => setBusquedaComp(e.target.value)}
                          />
                        </div>
                        <DateRangeFilter
                          date={fechaComp}
                          onChange={setFechaComp}
                          className="h-9 text-xs sm:w-[215px]"
                        />
                        <select
                          className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                          value={estatusComp}
                          onChange={(e) => setEstatusComp(e.target.value)}
                        >
                          <option value="EN_PROCESO">En cotización / autorización</option>
                          <option value="TODAS">Todos los estatus</option>
                          {(
                            [
                              "APROBADA",
                              "EXPORTADA",
                              "IMPORTADA",
                              "EN_COMPARATIVA",
                              "EN_AUTORIZACION",
                              "AUTORIZADA",
                              "OC_GENERADA",
                              "ENTREGADA",
                            ] as Estatus[]
                          ).map((st) => (
                            <option key={st} value={st}>
                              {ESTATUS[st].etiqueta}
                            </option>
                          ))}
                        </select>
                        <select
                          className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                          value={ofertasComp}
                          onChange={(e) =>
                            setOfertasComp(
                              e.target.value as
                                | "TODAS"
                                | "SIN_OFERTAS"
                                | "EN_PROCESO"
                                | "COMPLETAS"
                                | "CON_GANADORA"
                            )
                          }
                        >
                          <option value="TODAS">Todas las ofertas</option>
                          <option value="SIN_OFERTAS">Sin ofertas (0)</option>
                          <option value="EN_PROCESO">Incompletas (1-2)</option>
                          <option value="COMPLETAS">Completas (3+)</option>
                          <option value="CON_GANADORA">Con ganadora</option>
                        </select>
                        <select
                          className="flex h-9 rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                          value={areaComp}
                          onChange={(e) => setAreaComp(e.target.value)}
                        >
                          <option value="">Todas las áreas</option>
                          {catalogos.areas.map((a) => (
                            <option key={a.codigo} value={a.codigo}>
                              {a.nombre}
                            </option>
                          ))}
                        </select>
                        {hayFiltrosComp && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9"
                            title="Limpiar filtros"
                            onClick={() => {
                              setBusquedaComp("");
                              setFechaComp(undefined);
                              setEstatusComp("EN_PROCESO");
                              setOfertasComp("TODAS");
                              setAreaComp("");
                            }}
                          >
                            <Eraser className="h-4 w-4" />
                            <span className="sr-only">Limpiar filtros</span>
                          </Button>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap">
                        Mostrando {compFiltradas.length} de {baseComp.length}
                      </span>
                    </div>

                    {!compFiltradas.length ? (
                      <div className="py-12 text-center text-sm text-muted-foreground space-y-2">
                        <div>
                          {hayFiltrosComp
                            ? "No se encontraron solicitudes con esos filtros."
                            : "No hay solicitudes en etapa de cotización en este momento."}
                        </div>
                        {hayFiltrosComp && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs gap-1"
                            onClick={() => {
                              setBusquedaComp("");
                              setFechaComp(undefined);
                              setEstatusComp("EN_PROCESO");
                              setOfertasComp("TODAS");
                              setAreaComp("");
                            }}
                          >
                            <Eraser className="h-3.5 w-3.5" /> Limpiar filtros
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-md border overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Folio</TableHead>
                              <TableHead>Proyecto / Área</TableHead>
                              <TableHead>Estatus</TableHead>
                              <TableHead>Ofertas</TableHead>
                              <TableHead>Mejor oferta s/IVA</TableHead>
                              <TableHead>Ganadora</TableHead>
                              <TableHead className="text-right">Acciones</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {compFiltradas.map((s) => {
                              const ofs = s.comparativas ?? [];
                              const res = resumenComparativa(ofs);
                              const areaNom = catalogos.areas.find((a) => a.codigo === s.area)?.nombre ?? s.area;
                              return (
                                <TableRow key={s.folioWeb}>
                                  <TableCell className="whitespace-nowrap">
                                    <div className="font-mono text-xs font-bold text-primary">
                                      {s.folioSistemaLocal || s.folioWeb}
                                    </div>
                                    {s.folioSistemaLocal && (
                                      <div className="font-mono text-[10px] text-muted-foreground">{s.folioWeb}</div>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <div className="font-medium text-xs">{s.proyecto}</div>
                                    <div className="text-[11px] text-muted-foreground">{areaNom} · {s.partidas.length} partida(s)</div>
                                  </TableCell>
                                  <TableCell>
                                    <EstatusBadge estatus={s.estatus} />
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      variant="outline"
                                      className={
                                        ofs.length >= 3
                                          ? "border-emerald-400 text-emerald-700 dark:text-emerald-300"
                                          : ofs.length > 0
                                          ? "border-amber-400 text-amber-700 dark:text-amber-300"
                                          : "border-slate-300 text-muted-foreground"
                                      }
                                    >
                                      {ofs.length}/3 ofertas
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="font-bold text-xs whitespace-nowrap">
                                    <div>{res.mejorMonto !== null ? pesos(res.mejorMonto) : "—"}</div>
                                    {res.ahorroMxn > 0 && (
                                      <div className="text-[10px] font-normal text-emerald-700 dark:text-emerald-400">
                                        Ahorro: {res.ahorroPorcentaje}%
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs max-w-[180px] truncate">
                                    {res.ganadora ? res.ganadora.proveedor : s.autorizacion?.proveedor || "Pendiente"}
                                  </TableCell>
                                  <TableCell className="text-right whitespace-nowrap space-x-1">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-8 text-xs gap-1"
                                      onClick={() => {
                                        setFolioOfertaTab(s.folioWeb);
                                        setModalOfertaTab(true);
                                      }}
                                    >
                                      <PlusCircle className="h-3.5 w-3.5" /> Oferta
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-8 text-xs gap-1.5"
                                      onClick={() => {
                                        setFolioSeleccionado(s.folioWeb);
                                        setVistaActual("detalle");
                                      }}
                                    >
                                      <Scale className="h-3.5 w-3.5" /> Comparar
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>

                  <ModalCotizacionProveedor
                    open={modalOfertaTab}
                    onOpenChange={setModalOfertaTab}
                    solicitud={solTargetModal}
                    solicitudesDisponibles={enProceso}
                    onChangeSolicitud={setFolioOfertaTab}
                    proveedores={proveedoresLista}
                    registradoPor={perfil.nombre}
                    onSave={async (sol, oferta) => {
                      const prev = sol.comparativas ?? [];
                      await guardarComparativas(
                        perfil,
                        sol,
                        [...prev, oferta],
                        `Agregó oferta de ${oferta.proveedor} (${pesos(oferta.montoSinIva)} sin IVA)`
                      );
                      toast({
                        title: "Cotización registrada",
                        description: `${oferta.proveedor} añadida a ${sol.folioSistemaLocal || sol.folioWeb}.`,
                      });
                    }}
                  />
                </Card>
              );
            })()}
          </TabsContent>
        )}

      </Tabs>
    </div>
  );
}

/**
 * Panel unificado de Catálogos y Matriz de Montos para montarse exclusivamente
 * dentro del módulo de Almacén e Inventario (/admin/spare-parts?tab=catalogos),
 * respetando los permisos de Encargado de Almacén / Encargado de Compras / Admin.
 */
export function CatalogosYMatrizIntegrado() {
  const catalogos = useCatalogos(true);
  if (catalogos.cargando) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Cargando catálogos y matriz de montos...
      </div>
    );
  }
  return <AdministracionSolicitudesPanel catalogos={catalogos} />;
}
