"use client";

import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  FileSpreadsheet,
  Loader2,
  Package,
  PlusCircle,
  Store,
  Trash2,
  Upload,
} from "lucide-react";
import {
  buildProductoFerreteriaId,
  eliminarProductoBiblioteca,
  guardarConfigFerreterias,
  importarProductosFerreteriaLote,
  inferirFamiliaYUnidad,
  useBibliotecaFerreterias,
  useConfigFerreterias,
  type ConfigFerreterias,
  type FerreteriaConfig,
  type ProductoFerreteria,
  type TipoConsultaFerreteria,
} from "@/lib/ferreterias-catalogo";
import { pesos } from "@/lib/solicitudes-contrato";

const TIPO_BADGE: Record<TipoConsultaFerreteria, { etiqueta: string; cls: string }> = {
  shopify_live: {
    etiqueta: "Búsqueda en vivo (caché 24 h)",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  url_paste: {
    etiqueta: "Pegado de URL",
    cls: "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300",
  },
  catalogo_local: {
    etiqueta: "Catálogo local (Excel/CFDI)",
    cls: "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300",
  },
};

// ---------- Panel de Administración (Compras / Admin) ----------

export function PanelAdminFerreterias() {
  const { toast } = useToast();
  const { config } = useConfigFerreterias();
  const { items: biblioteca } = useBibliotecaFerreterias();

  const [guardandoCfg, setGuardandoCfg] = useState(false);
  const [importando, setImportando] = useState(false);
  const [filtroBib, setFiltroBib] = useState("");

  // Form para agregar proveedor local adicional
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoEspecialidad, setNuevoEspecialidad] = useState("Ferretería General");
  const [nuevoDominio, setNuevoDominio] = useState("");
  const [nuevoTel, setNuevoTel] = useState("");

  const bibliotecaFiltrada = useMemo(() => {
    const q = filtroBib.trim().toLowerCase();
    if (!q) return biblioteca;
    return biblioteca.filter((p) =>
      `${p.nombre} ${p.sku} ${p.marca} ${p.ferreteriaNombre} ${p.familiaSugerida}`.toLowerCase().includes(q)
    );
  }, [biblioteca, filtroBib]);

  async function actualizarConfig(nueva: ConfigFerreterias, msgOk?: string) {
    setGuardandoCfg(true);
    try {
      await guardarConfigFerreterias(nueva);
      if (msgOk) toast({ title: "Configuración guardada", description: msgOk });
    } catch (e) {
      toast({ title: "Error al guardar", description: (e as Error).message, variant: "destructive" });
    } finally {
      setGuardandoCfg(false);
    }
  }

  async function handleAgregarFerreteria() {
    const nombre = nuevoNombre.trim();
    if (!nombre) return;
    const dominioLimpio = nuevoDominio
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0];
    const id = nombre
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 20);
    const nueva: FerreteriaConfig = {
      id: id || `fer-${Date.now()}`,
      nombre,
      especialidad: nuevoEspecialidad.trim() || "Ferretería General",
      ciudad: "Mérida, Yuc.",
      dominio: dominioLimpio || "mostrador-local",
      tipoConsulta: dominioLimpio ? "url_paste" : "catalogo_local",
      urlBusqueda: dominioLimpio ? `https://${dominioLimpio}` : undefined,
      activa: true,
      telefono: nuevoTel.trim() || undefined,
    };
    const nextList = [...config.ferreterias.filter((f) => f.id !== nueva.id), nueva];
    await actualizarConfig({ ...config, ferreterias: nextList }, `Se agregó ${nombre}.`);
    setNuevoNombre("");
    setNuevoDominio("");
    setNuevoTel("");
  }

  function handleDescargarPlantillaExcel() {
    const rows = [
      ["Ferreteria", "SKU", "Nombre", "Marca", "Familia", "Unidad", "PrecioConIva", "PrecioSinIva", "URL"],
      [
        "Fix Ferreterías / Truper",
        "11402",
        "Disco de corte fino para metal 4-1/2\" Truper",
        "TRUPER",
        "CON",
        "Pieza",
        19.0,
        "",
        "https://www.fixferreterias.com",
      ],
      [
        "Grupo Boxito",
        "EV1595",
        "Tubo de Cobre Flexible de 1/4 Rollo de 5 Metros",
        "CLUXER",
        "HVAC-COB",
        "Rollo",
        359.4,
        "",
        "https://boxito.com/products/tubo-de-cobre-flexible-de-1-4-rollo-de-5-metros",
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [
      { wch: 24 },
      { wch: 14 },
      { wch: 44 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 46 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Biblioteca_Ferreterias");
    XLSX.writeFile(wb, "Plantilla_Biblioteca_Ferreterias_LEBAREF.xlsx");
    toast({
      title: "Plantilla Excel descargada",
      description: "Llena los productos de tus ferreterías locales y súbela con Importar Excel/CSV.",
    });
  }

  async function handleImportarExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportando(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows: (string | number)[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
      if (rows.length < 2) {
        toast({ title: "Archivo vacío", description: "No hay filas de productos.", variant: "destructive" });
        return;
      }
      const headers = rows[0].map((h) => String(h).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
      const col = (keys: string[]) => headers.findIndex((h) => keys.some((k) => h.includes(k)));
      const iFer = col(["ferreter", "proveedor", "tienda"]);
      const iSku = col(["sku", "codigo", "clave"]);
      const iNom = col(["nombre", "desc", "articulo", "producto"]);
      const iMar = col(["marca", "vendor"]);
      const iFam = col(["fam"]);
      const iUni = col(["uni"]);
      const iConIva = col(["coniva", "con_iva", "publico"]);
      const iSinIva = col(["siniva", "sin_iva", "neto"]);
      const iUrl = col(["url", "link", "enlace"]);

      const ahora = Date.now();
      const nuevos: ProductoFerreteria[] = [];
      for (const r of rows.slice(1)) {
        const nombre = String(iNom >= 0 ? r[iNom] : "").trim();
        if (!nombre) continue;
        const ferreteriaNombre = String(iFer >= 0 ? r[iFer] : "").trim() || "Ferretería Local";
        const ferreteriaId = ferreteriaNombre
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 18) || "local";
        const sku = String(iSku >= 0 ? r[iSku] : "").trim();
        const marca = String(iMar >= 0 ? r[iMar] : "").trim();
        const { familia, unidad } = inferirFamiliaYUnidad(nombre);
        const famRaw = String(iFam >= 0 ? r[iFam] : "").trim().toUpperCase();
        const uniRaw = String(iUni >= 0 ? r[iUni] : "").trim();
        const cIvaNum = iConIva >= 0 ? Number(r[iConIva]) : NaN;
        const sIvaNum = iSinIva >= 0 ? Number(r[iSinIva]) : NaN;
        const precioPublicoConIva =
          Number.isFinite(cIvaNum) && cIvaNum > 0
            ? Number(cIvaNum.toFixed(2))
            : Number.isFinite(sIvaNum) && sIvaNum > 0
              ? Number((sIvaNum * 1.16).toFixed(2))
              : null;
        const precioRefSinIva =
          Number.isFinite(sIvaNum) && sIvaNum > 0
            ? Number(sIvaNum.toFixed(2))
            : precioPublicoConIva !== null
              ? Number((precioPublicoConIva / 1.16).toFixed(2))
              : null;

        nuevos.push({
          id: buildProductoFerreteriaId(ferreteriaId, sku, nombre),
          ferreteriaId,
          ferreteriaNombre,
          sku,
          nombre,
          marca,
          familiaSugerida: famRaw || familia,
          unidadSugerida: uniRaw || unidad,
          precioPublicoConIva,
          precioRefSinIva,
          disponible: null,
          url: String(iUrl >= 0 ? r[iUrl] : "").trim(),
          origen: "excel",
          actualizadoEn: ahora,
          vecesUsado: 0,
        });
      }

      if (nuevos.length === 0) {
        toast({ title: "Sin productos válidos", description: "Verifica que exista la columna Nombre.", variant: "destructive" });
        return;
      }

      await importarProductosFerreteriaLote(nuevos, biblioteca);
      toast({
        title: "Biblioteca actualizada",
        description: `Se importaron ${nuevos.length} producto(s) al índice compacto.`,
      });
    } catch (err) {
      toast({ title: "Error al importar", description: (err as Error).message, variant: "destructive" });
    } finally {
      setImportando(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Store className="h-4 w-4 text-primary" />
                Ferreterías Seleccionadas (Mérida, Yuc.)
              </CardTitle>
              <CardDescription>
                Controla qué proveedores reales consulta el buscador inteligente al levantar solicitudes.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2">
              <div className="text-right">
                <div className="text-xs font-semibold">Mostrar precio referencial a solicitantes</div>
                <div className="text-[11px] text-muted-foreground">
                  Compras y Dirección siempre ven el precio referencial.
                </div>
              </div>
              <Switch
                checked={config.mostrarPrecioASolicitantes}
                disabled={guardandoCfg}
                onCheckedChange={(checked) =>
                  actualizarConfig(
                    { ...config, mostrarPrecioASolicitantes: checked },
                    checked
                      ? "Los ingenieros solicitantes ahora pueden ver precios referenciales."
                      : "Los precios referenciales quedan reservados para Compras y Dirección."
                  )
                }
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Activa</TableHead>
                  <TableHead>Ferretería / Proveedor</TableHead>
                  <TableHead>Especialidad</TableHead>
                  <TableHead>Dominio</TableHead>
                  <TableHead>Modalidad</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {config.ferreterias.map((f) => {
                  const tb = TIPO_BADGE[f.tipoConsulta];
                  return (
                    <TableRow key={f.id}>
                      <TableCell>
                        <Switch
                          checked={f.activa}
                          disabled={guardandoCfg}
                          onCheckedChange={(checked) => {
                            const next = config.ferreterias.map((item) =>
                              item.id === f.id ? { ...item, activa: checked } : item
                            );
                            actualizarConfig({ ...config, ferreterias: next });
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{f.nombre}</div>
                        {(f.sucursales || f.telefono) && (
                          <div className="text-[11px] text-muted-foreground">
                            {[f.sucursales, f.telefono].filter(Boolean).join(" · ")}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{f.especialidad}</TableCell>
                      <TableCell className="font-mono text-xs">{f.dominio}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[11px] ${tb.cls}`}>
                          {tb.etiqueta}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="rounded-xl border bg-muted/30 p-3 space-y-2">
            <div className="text-xs font-semibold">Agregar otra ferretería local (incluso sin sitio web)</div>
            <div className="grid gap-2 sm:grid-cols-4">
              <Input
                placeholder="Nombre (ej. Ferretería Yucatán)"
                value={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value)}
              />
              <Input
                placeholder="Especialidad"
                value={nuevoEspecialidad}
                onChange={(e) => setNuevoEspecialidad(e.target.value)}
              />
              <Input
                placeholder="Dominio web (opcional)"
                value={nuevoDominio}
                onChange={(e) => setNuevoDominio(e.target.value)}
              />
              <div className="flex gap-2">
                <Input
                  placeholder="Teléfono (opcional)"
                  value={nuevoTel}
                  onChange={(e) => setNuevoTel(e.target.value)}
                />
                <Button type="button" size="sm" onClick={handleAgregarFerreteria} disabled={!nuevoNombre.trim() || guardandoCfg}>
                  <PlusCircle className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                Biblioteca Compacta de Ferreterías
                <Badge variant="secondary" className="text-xs">
                  {biblioteca.length} productos en 1 solo índice compacto
                </Badge>
              </CardTitle>
              <CardDescription>
                Se alimenta automáticamente cada vez que alguien elige un producto o mediante Excel/CSV de listas de convenio.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleDescargarPlantillaExcel}>
                <FileSpreadsheet className="h-4 w-4 mr-1.5 text-emerald-600" />
                Descargar plantilla Excel
              </Button>
              <label className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 h-9 text-sm font-medium hover:bg-accent cursor-pointer">
                {importando ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Upload className="h-4 w-4 mr-1.5" />}
                Importar Excel/CSV
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportarExcel} />
              </label>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            className="max-w-sm"
            placeholder="Filtrar por nombre, SKU, marca o ferretería…"
            value={filtroBib}
            onChange={(e) => setFiltroBib(e.target.value)}
          />
          <div className="rounded-xl border overflow-x-auto max-h-[380px] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead>Ferretería</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Familia / Unidad</TableHead>
                  <TableHead className="text-right">Ref. sin IVA</TableHead>
                  <TableHead className="text-right">Origen</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bibliotecaFiltrada.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-sm text-muted-foreground">
                      Aún no hay productos memorizados. Se irán guardando solos cuando los ingenieros consulten o importes un Excel.
                    </TableCell>
                  </TableRow>
                ) : (
                  bibliotecaFiltrada.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5 min-w-[200px]">
                          {p.imagenUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.imagenUrl} alt={p.nombre} className="h-9 w-9 rounded border object-contain bg-white shrink-0" />
                          ) : (
                            <div className="h-9 w-9 rounded border bg-muted flex items-center justify-center shrink-0">
                              <Package className="h-4 w-4 text-muted-foreground" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium line-clamp-2">{p.nombre}</div>
                            {p.marca && <div className="text-[11px] text-muted-foreground">{p.marca}</div>}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{p.ferreteriaNombre}</TableCell>
                      <TableCell className="font-mono text-xs">{p.sku || "—"}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {p.familiaSugerida} · {p.unidadSugerida}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {pesos(p.precioRefSinIva)}
                      </TableCell>
                      <TableCell className="text-right text-[11px] text-muted-foreground whitespace-nowrap">
                        {p.origen === "consulta_vivo"
                          ? "En vivo"
                          : p.origen === "pegado_url"
                            ? "Link"
                            : p.origen === "excel"
                              ? "Excel"
                              : "CFDI"}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive"
                          title="Eliminar de biblioteca"
                          onClick={async () => {
                            try {
                              await eliminarProductoBiblioteca(p.id, biblioteca);
                              toast({ title: "Eliminado de la biblioteca" });
                            } catch (err) {
                              toast({ title: "Error", description: (err as Error).message, variant: "destructive" });
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
    </div>
  );
}
