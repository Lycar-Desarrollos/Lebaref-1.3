"use client";

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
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
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { PdfPreviewDialog } from "@/components/ui/pdf-preview-dialog";
import { Code128Barcode } from "@/components/ui/code128-barcode";
import {
  reservarSiguienteCodigoCorporativo,
  type EmpresaCorporativa,
} from "@/lib/codificacion-corporativa";
import {
  TIPOS_CONTRATO,
  calcularEstadoContrato,
  exportarContratosExcel,
  generarCaratulaContratoPdf,
  type ContratoCorporativo,
  type EstatusContrato,
  type TipoContrato,
} from "@/lib/contratos-utils";
import {
  AlertTriangle,
  Download,
  Edit,
  FileSignature,
  FileText,
  Loader2,
  PlusCircle,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";

const DOC_REF_PATH = ["config", "contratos_corporativos"] as const;

const fMxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const ESTATUS_META: Record<EstatusContrato, { label: string; cls: string }> = {
  VIGENTE: {
    label: "Vigente",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  POR_VENCER: {
    label: "Por vencer (≤30d)",
    cls: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  VENCIDO: {
    label: "Vencido",
    cls: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
  },
  BORRADOR: {
    label: "Borrador",
    cls: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300",
  },
  CANCELADO: {
    label: "Cancelado",
    cls: "bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400",
  },
};

export function ContratosManager() {
  const { user, isLoading: authIsLoading } = useAuth();
  const { toast } = useToast();

  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [items, setItems] = useState<ContratoCorporativo[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [filterEstatus, setFilterEstatus] = useState<string>("TODOS");
  const [filterEmpresa, setFilterEmpresa] = useState<string>("TODAS");
  const [filterTipo, setFilterTipo] = useState<string>("TODOS");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<ContratoCorporativo | null>(null);

  // Campos formulario (4 secciones)
  const [empresa, setEmpresa] = useState<EmpresaCorporativa>("LBF");
  const [tipo, setTipo] = useState<TipoContrato>("PROVEEDOR");
  const [titulo, setTitulo] = useState("");
  const [contraparte, setContraparte] = useState("");
  const [rfcContraparte, setRfcContraparte] = useState("");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState<"MXN" | "USD">("MXN");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [estatus, setEstatus] = useState<EstatusContrato>("VIGENTE");
  const [responsable, setResponsable] = useState("");
  const [renovacionAutomatica, setRenovacionAutomatica] = useState(false);
  const [notas, setNotas] = useState("");

  // Vista previa PDF
  const [previewTarget, setPreviewTarget] = useState<ContratoCorporativo | null>(null);

  useEffect(() => {
    if (authIsLoading) return;
    if (!user) {
      setHasPermission(false);
      setLoading(false);
      return;
    }
    return onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        const d = snap.data() as Record<string, any> | undefined;
        const ok =
          d?.role === "admin" ||
          Boolean(d?.permissions?.purchase_requests_encargado) ||
          Boolean(d?.permissions?.purchase_requests_all) ||
          Boolean(d?.permissions?.contratos);
        setHasPermission(ok);
        if (!ok) setLoading(false);
      },
      () => {
        setHasPermission(false);
        setLoading(false);
      }
    );
  }, [user, authIsLoading]);

  useEffect(() => {
    if (!user || !hasPermission) return;
    return onSnapshot(
      doc(db, DOC_REF_PATH[0], DOC_REF_PATH[1]),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: ContratoCorporativo[] };
          setItems(Array.isArray(data.items) ? data.items : []);
        } else {
          setItems([]);
        }
        setLoading(false);
      },
      () => {
        setItems([]);
        setLoading(false);
      }
    );
  }, [user, hasPermission]);

  const enriched = useMemo(
    () =>
      items.map((c) => {
        const est = calcularEstadoContrato(c);
        return { ...c, estatusEfectivo: est.estatusEfectivo, diasRestantes: est.diasRestantes };
      }),
    [items]
  );

  const kpis = useMemo(() => {
    const total = enriched.length;
    const vigentes = enriched.filter((c) => c.estatusEfectivo === "VIGENTE").length;
    const porVencer = enriched.filter((c) => c.estatusEfectivo === "POR_VENCER").length;
    const montoTotal = enriched
      .filter((c) => c.estatusEfectivo !== "CANCELADO")
      .reduce((s, c) => s + (Number(c.monto) || 0), 0);
    return { total, vigentes, porVencer, montoTotal };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((c) => {
      if (filterEstatus !== "TODOS" && c.estatusEfectivo !== filterEstatus) return false;
      if (filterEmpresa !== "TODAS" && c.empresa !== filterEmpresa) return false;
      if (filterTipo !== "TODOS" && c.tipo !== filterTipo) return false;
      if (!q) return true;
      return [c.codigoCorporativo, c.claveNumerica, c.titulo, c.contraparte, c.rfcContraparte, c.responsable]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [enriched, search, filterEstatus, filterEmpresa, filterTipo]);

  const openCreate = () => {
    setEditing(null);
    setEmpresa("LBF");
    setTipo("PROVEEDOR");
    setTitulo("");
    setContraparte("");
    setRfcContraparte("");
    setMonto("");
    setMoneda("MXN");
    setFechaInicio(new Date().toISOString().slice(0, 10));
    setFechaFin("");
    setEstatus("VIGENTE");
    setResponsable(user?.displayName || user?.email || "");
    setRenovacionAutomatica(false);
    setNotas("");
    setDialogOpen(true);
  };

  const openEdit = (c: ContratoCorporativo) => {
    setEditing(c);
    setEmpresa(c.empresa || "LBF");
    setTipo(c.tipo || "PROVEEDOR");
    setTitulo(c.titulo || "");
    setContraparte(c.contraparte || "");
    setRfcContraparte(c.rfcContraparte || "");
    setMonto(String(c.monto ?? ""));
    setMoneda(c.moneda || "MXN");
    setFechaInicio(c.fechaInicio || "");
    setFechaFin(c.fechaFin || "");
    setEstatus(c.estatus || "VIGENTE");
    setResponsable(c.responsable || "");
    setRenovacionAutomatica(Boolean(c.renovacionAutomatica));
    setNotas(c.notas || "");
    setDialogOpen(true);
  };

  const persistir = async (next: ContratoCorporativo[]) => {
    await setDoc(
      doc(db, DOC_REF_PATH[0], DOC_REF_PATH[1]),
      { items: next, updatedAt: Date.now() },
      { merge: true }
    );
  };

  const handleSave = async () => {
    if (!titulo.trim() || !contraparte.trim() || !fechaFin.trim()) {
      toast({
        title: "Campos requeridos",
        description: "Captura título, contraparte y fecha de vencimiento.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const next = items.map((x) =>
          x.id === editing.id
            ? {
                ...x,
                empresa,
                tipo,
                titulo: titulo.trim(),
                contraparte: contraparte.trim(),
                rfcContraparte: rfcContraparte.trim().toUpperCase(),
                monto: Number(monto) || 0,
                moneda,
                fechaInicio,
                fechaFin,
                estatus,
                responsable: responsable.trim(),
                renovacionAutomatica,
                notas: notas.trim(),
              }
            : x
        );
        await persistir(next);
        toast({ title: "Contrato actualizado", description: `${editing.codigoCorporativo} conservó su folio inmutable.` });
      } else {
        const anio = Number(String(fechaInicio || "").slice(0, 4)) || new Date().getFullYear();
        const res = await reservarSiguienteCodigoCorporativo(db, "CTR", {
          empresa,
          anio,
          minimoExistente: items.length,
        });
        const nuevo: ContratoCorporativo = {
          id: `ctr_${Date.now()}`,
          codigoCorporativo: res.codigoCorporativo,
          claveNumerica: res.claveNumerica,
          empresa: res.empresa,
          tipo,
          titulo: titulo.trim(),
          contraparte: contraparte.trim(),
          rfcContraparte: rfcContraparte.trim().toUpperCase(),
          monto: Number(monto) || 0,
          moneda,
          fechaInicio,
          fechaFin,
          estatus,
          responsable: responsable.trim(),
          renovacionAutomatica,
          notas: notas.trim(),
          creadoEn: Date.now(),
        };
        await persistir([nuevo, ...items]);
        toast({ title: "Contrato registrado", description: `Folio asignado: ${res.codigoCorporativo} (${res.claveNumerica}).` });
      }
      setDialogOpen(false);
    } catch (e: any) {
      toast({ title: "Error al guardar", description: e?.message || "Intenta nuevamente.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: ContratoCorporativo) => {
    try {
      await persistir(items.filter((x) => x.id !== c.id));
      toast({
        title: "Contrato eliminado",
        description: `El folio ${c.codigoCorporativo} no volverá a reutilizarse.`,
      });
    } catch (e: any) {
      toast({ title: "Error al eliminar", description: e?.message || "Intenta de nuevo.", variant: "destructive" });
    }
  };

  const abrirCaratula = (c: ContratoCorporativo) => {
    setPreviewTarget(c);
  };

  if (hasPermission === null || authIsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!hasPermission) {
    return (
      <Card className="border-red-200 dark:border-red-900">
        <CardContent className="py-12 text-center space-y-2">
          <ShieldAlert className="h-9 w-9 text-red-500 mx-auto" />
          <h2 className="text-lg font-semibold">Acceso restringido</h2>
          <p className="text-sm text-muted-foreground">
            El módulo de Contratos Corporativos (16 CTR) requiere perfil de Gerencia de Compras, Administrador o permiso específico.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3 flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
              <FileSignature className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Contratos Corporativos
                <Badge variant="outline" className="font-mono text-[11px] border-indigo-400 text-indigo-700 dark:text-indigo-300">
                  16 CTR · v0.1 · Code 128
                </Badge>
              </CardTitle>
              <CardDescription>
                Expediente de contratos de proveedores, clientes, arrendamientos y pólizas con alertas de vencimiento y carátula oficial PDF.
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => exportarContratosExcel(items)} disabled={!items.length}>
              <Download className="h-4 w-4 mr-1.5" /> Excel
            </Button>
            <Button size="sm" onClick={openCreate}>
              <PlusCircle className="h-4 w-4 mr-1.5" /> Nuevo Contrato
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* 4 KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border bg-muted/20 p-3">
              <div className="text-xs text-muted-foreground">Total Contratos</div>
              <div className="text-2xl font-bold tabular-nums">{kpis.total}</div>
            </div>
            <div className="rounded-xl border bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 p-3">
              <div className="text-xs text-emerald-700 dark:text-emerald-300">Vigentes</div>
              <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{kpis.vigentes}</div>
            </div>
            <div className="rounded-xl border bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900 p-3">
              <div className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" /> Por vencer (≤30 días)
              </div>
              <div className="text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">{kpis.porVencer}</div>
            </div>
            <div className="rounded-xl border bg-sky-50/60 dark:bg-sky-950/20 border-sky-200 dark:border-sky-900 p-3">
              <div className="text-xs text-sky-700 dark:text-sky-300">Monto Contratado</div>
              <div className="text-xl font-bold tabular-nums text-sky-700 dark:text-sky-300">{fMxn.format(kpis.montoTotal)}</div>
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Buscar CTR, título, contraparte, RFC..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9 text-xs"
              />
            </div>
            <Select value={filterEmpresa} onValueChange={setFilterEmpresa}>
              <SelectTrigger className="w-[120px] h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">LBF + CLF</SelectItem>
                <SelectItem value="LBF">Solo LBF</SelectItem>
                <SelectItem value="CLF">Solo CLF</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterTipo} onValueChange={setFilterTipo}>
              <SelectTrigger className="w-[170px] h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos los tipos</SelectItem>
                {TIPOS_CONTRATO.map((t) => (
                  <SelectItem key={t.valor} value={t.valor}>{t.etiqueta}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterEstatus} onValueChange={setFilterEstatus}>
              <SelectTrigger className="w-[160px] h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todos los estatus</SelectItem>
                <SelectItem value="VIGENTE">Vigente</SelectItem>
                <SelectItem value="POR_VENCER">Por vencer (≤30d)</SelectItem>
                <SelectItem value="VENCIDO">Vencido</SelectItem>
                <SelectItem value="BORRADOR">Borrador</SelectItem>
                <SelectItem value="CANCELADO">Cancelado</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Tabla */}
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Folio CTR</TableHead>
                  <TableHead>Contrato / Contraparte</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Vigencia</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center">
                      <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Cargando contratos...
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center text-sm text-muted-foreground">
                      No hay contratos que coincidan con los filtros.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((c) => {
                    const meta = ESTATUS_META[c.estatusEfectivo];
                    return (
                      <TableRow key={c.id}>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-primary">{c.codigoCorporativo}</span>
                            <Badge variant="outline" className="text-[9.5px] px-1 py-0">{c.empresa}</Badge>
                          </div>
                          <div className="font-mono text-[10px] text-muted-foreground">{c.claveNumerica}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-semibold">{c.titulo}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {c.contraparte}{c.rfcContraparte ? ` · ${c.rfcContraparte}` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {TIPOS_CONTRATO.find((t) => t.valor === c.tipo)?.etiqueta || c.tipo}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          <div>{c.fechaInicio} → {c.fechaFin}</div>
                          {c.diasRestantes !== null && (
                            <div className="text-[10.5px] text-muted-foreground">
                              {c.diasRestantes < 0 ? `Venció hace ${Math.abs(c.diasRestantes)}d` : `${c.diasRestantes} días restantes`}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold whitespace-nowrap">
                          {fMxn.format(Number(c.monto || 0))} <span className="text-[10px] text-muted-foreground">{c.moneda}</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10.5px] whitespace-nowrap ${meta.cls}`}>
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap space-x-1">
                          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => abrirCaratula(c)}>
                            <FileText className="h-3.5 w-3.5 mr-1" /> Carátula PDF
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(c)}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>¿Eliminar contrato {c.codigoCorporativo}?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Conforme a la gobernanza v0.1, el folio {c.codigoCorporativo} nunca volverá a reutilizarse.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDelete(c)} className="bg-destructive hover:bg-destructive/90">
                                  Eliminar
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Modal 4 secciones */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Editar ${editing.codigoCorporativo}` : "Nuevo Contrato Corporativo (16 CTR)"}</DialogTitle>
            <DialogDescription className="text-xs">
              {editing
                ? "El folio CTR y la clave numérica de 7 dígitos permanecen inmutables."
                : "Se asignará automáticamente un folio CTR-EMP-AAAA-NNNNN no reutilizable."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {editing && (
              <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-sm font-bold">{editing.codigoCorporativo}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">Clave numérica: {editing.claveNumerica}</div>
                </div>
                <Code128Barcode value={editing.codigoCorporativo} height={32} />
              </div>
            )}

            {/* Sección 1: Identificación */}
            <div className="space-y-2 rounded-lg border p-3">
              <div className="text-xs font-semibold text-primary">1. Identificación del Contrato</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Empresa</Label>
                  <div className="flex gap-1.5">
                    {(["LBF", "CLF"] as EmpresaCorporativa[]).map((emp) => (
                      <Button
                        key={emp}
                        type="button"
                        size="sm"
                        variant={empresa === emp ? "default" : "outline"}
                        className="flex-1 h-8 text-xs"
                        onClick={() => setEmpresa(emp)}
                      >
                        {emp}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Tipo de Contrato</Label>
                  <Select value={tipo} onValueChange={(v) => setTipo(v as TipoContrato)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TIPOS_CONTRATO.map((t) => (
                        <SelectItem key={t.valor} value={t.valor}>{t.etiqueta}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Título / Objeto del Contrato *</Label>
                <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Suministro anual de gas refrigerante R-410A" className="h-8 text-xs" />
              </div>
            </div>

            {/* Sección 2: Contraparte */}
            <div className="space-y-2 rounded-lg border p-3">
              <div className="text-xs font-semibold text-primary">2. Contraparte</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Razón Social / Proveedor / Cliente *</Label>
                  <Input value={contraparte} onChange={(e) => setContraparte(e.target.value)} placeholder="Ej. Refrigeración Industrial del Sureste SA de CV" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">RFC</Label>
                  <Input value={rfcContraparte} onChange={(e) => setRfcContraparte(e.target.value.toUpperCase())} placeholder="RIS010203AB1" className="h-8 text-xs font-mono" />
                </div>
              </div>
            </div>

            {/* Sección 3: Monto y Vigencia */}
            <div className="space-y-2 rounded-lg border p-3">
              <div className="text-xs font-semibold text-primary">3. Monto y Vigencia</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Monto</Label>
                  <Input type="number" step="0.01" min="0" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="0.00" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Moneda</Label>
                  <Select value={moneda} onValueChange={(v) => setMoneda(v as "MXN" | "USD")}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MXN">MXN</SelectItem>
                      <SelectItem value="USD">USD</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Fecha Inicio</Label>
                  <Input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Vencimiento *</Label>
                  <Input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} className="h-8 text-xs" />
                </div>
              </div>
            </div>

            {/* Sección 4: Gobernanza */}
            <div className="space-y-2 rounded-lg border p-3">
              <div className="text-xs font-semibold text-primary">4. Responsable y Control</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Responsable Interno</Label>
                  <Input value={responsable} onChange={(e) => setResponsable(e.target.value)} placeholder="Gerencia de Compras" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Estatus Base</Label>
                  <Select value={estatus} onValueChange={(v) => setEstatus(v as EstatusContrato)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="VIGENTE">Vigente</SelectItem>
                      <SelectItem value="BORRADOR">Borrador</SelectItem>
                      <SelectItem value="CANCELADO">Cancelado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 h-8">
                  <Label className="text-xs cursor-pointer" htmlFor="ctr-renov">Renovación auto.</Label>
                  <Switch id="ctr-renov" checked={renovacionAutomatica} onCheckedChange={setRenovacionAutomatica} />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Notas / Cláusulas clave</Label>
                <Textarea value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="SLA, penalizaciones, condiciones de renovación..." className="text-xs min-h-[64px]" />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              {editing ? "Guardar Cambios" : "Registrar Contrato"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PdfPreviewDialog
        isOpen={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
        title={previewTarget ? `Carátula Oficial — ${previewTarget.codigoCorporativo}` : "Carátula Oficial"}
        fileName={previewTarget ? `Caratula_${previewTarget.codigoCorporativo}.pdf` : "Caratula.pdf"}
        generateDoc={() => generarCaratulaContratoPdf(previewTarget!).doc}
      />
    </div>
  );
}
