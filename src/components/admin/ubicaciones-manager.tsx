"use client";

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import jsPDF from "jspdf";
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
  dibujarCode128EnPdf,
  reservarSiguienteCodigoCorporativo,
  type EmpresaCorporativa,
} from "@/lib/codificacion-corporativa";
import {
  Barcode,
  Edit,
  Loader2,
  MapPin,
  PlusCircle,
  Search,
  Trash2,
} from "lucide-react";

export interface UbicacionAlmacen {
  id: string;
  codigoCorporativo: string; // UBI-00001
  claveNumerica: string; // "1100001"
  empresa: EmpresaCorporativa; // "LBF" | "CLF"
  almacen: string;
  zona: string;
  pasillo: string;
  rack: string;
  nivel: string;
  capacidad: string;
  activo: boolean;
  notas: string;
  creadoEn: number;
}

const DOC_REF_PATH = ["config", "ubicaciones_almacen"] as const;

function generarEtiquetaRackPdf(u: UbicacionAlmacen): { doc: jsPDF; fileName: string } {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [100, 50] });
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(0.5);
  pdf.rect(2, 2, 96, 46);

  // Encabezado
  pdf.setFillColor(15, 23, 42);
  pdf.rect(2, 2, 96, 8.5, "F");
  pdf.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(255, 255, 255);
  pdf.text(`LEBAREF / ${u.empresa}  ·  UBICACIÓN DE ALMACÉN`, 5, 7.5);
  pdf.setFont("courier", "bold").setFontSize(7.5);
  pdf.text(`11 UBI`, 95, 7.5, { align: "right" });

  // Datos físicos (SIN datos personales sensibles)
  pdf.setFont("helvetica", "bold").setFontSize(12).setTextColor(15, 23, 42);
  pdf.text(u.codigoCorporativo, 5, 16.5);
  pdf.setFont("courier", "normal").setFontSize(8).setTextColor(71, 85, 105);
  pdf.text(`Clave num.: ${u.claveNumerica}`, 95, 16.5, { align: "right" });

  pdf.setFont("helvetica", "bold").setFontSize(9).setTextColor(15, 23, 42);
  const ubic = [u.zona, u.pasillo ? `Pasillo ${u.pasillo}` : "", u.rack ? `Rack ${u.rack}` : "", u.nivel ? `Nivel ${u.nivel}` : ""]
    .filter(Boolean)
    .join(" · ");
  pdf.text(u.almacen || "Almacén Central", 5, 22);
  pdf.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(51, 65, 85);
  pdf.text(ubic || "Sin coordenadas detalladas", 5, 26.2);

  // Código de barras vectorial Code 128B (solo código UBI)
  dibujarCode128EnPdf(pdf, u.codigoCorporativo, 10, 29, 80, 12.5, true);

  pdf.setFont("helvetica", "normal").setFontSize(5.5).setTextColor(100, 116, 139);
  pdf.text(
    u.capacidad ? `Capacidad: ${u.capacidad}` : "Estándar corporativo v0.1 · Code 128B",
    5,
    46
  );
  pdf.text("Sin datos personales", 95, 46, { align: "right" });

  return { doc: pdf, fileName: `Etiqueta_${u.codigoCorporativo}.pdf` };
}

export function UbicacionesManager() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<UbicacionAlmacen[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<UbicacionAlmacen | null>(null);

  // Estado formulario
  const [empresa, setEmpresa] = useState<EmpresaCorporativa>("LBF");
  const [almacen, setAlmacen] = useState("Almacén Central");
  const [zona, setZona] = useState("");
  const [pasillo, setPasillo] = useState("");
  const [rack, setRack] = useState("");
  const [nivel, setNivel] = useState("");
  const [capacidad, setCapacidad] = useState("");
  const [activo, setActivo] = useState(true);
  const [notas, setNotas] = useState("");

  // Vista previa PDF
  const [previewTarget, setPreviewTarget] = useState<UbicacionAlmacen | null>(null);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      doc(db, DOC_REF_PATH[0], DOC_REF_PATH[1]),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: UbicacionAlmacen[] };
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
  }, [user]);

  const openCreate = () => {
    setEditing(null);
    setEmpresa("LBF");
    setAlmacen("Almacén Central");
    setZona("");
    setPasillo("");
    setRack("");
    setNivel("");
    setCapacidad("");
    setActivo(true);
    setNotas("");
    setDialogOpen(true);
  };

  const openEdit = (u: UbicacionAlmacen) => {
    setEditing(u);
    setEmpresa(u.empresa || "LBF");
    setAlmacen(u.almacen || "");
    setZona(u.zona || "");
    setPasillo(u.pasillo || "");
    setRack(u.rack || "");
    setNivel(u.nivel || "");
    setCapacidad(u.capacidad || "");
    setActivo(u.activo !== false);
    setNotas(u.notas || "");
    setDialogOpen(true);
  };

  const persistir = async (next: UbicacionAlmacen[]) => {
    await setDoc(
      doc(db, DOC_REF_PATH[0], DOC_REF_PATH[1]),
      { items: next, updatedAt: Date.now() },
      { merge: true }
    );
  };

  const handleSave = async () => {
    if (!almacen.trim() || !rack.trim()) {
      toast({
        title: "Campos requeridos",
        description: "Indica al menos el Almacén y el Rack / Estante.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        // Gobernanza v0.1: la edición de atributos NO altera codigoCorporativo ni claveNumerica
        const next = items.map((x) =>
          x.id === editing.id
            ? {
                ...x,
                empresa,
                almacen: almacen.trim(),
                zona: zona.trim(),
                pasillo: pasillo.trim(),
                rack: rack.trim(),
                nivel: nivel.trim(),
                capacidad: capacidad.trim(),
                activo,
                notas: notas.trim(),
              }
            : x
        );
        await persistir(next);
        toast({ title: "Ubicación actualizada", description: `${editing.codigoCorporativo} conservó su identidad inmutable.` });
      } else {
        const res = await reservarSiguienteCodigoCorporativo(db, "UBI", {
          empresa,
          minimoExistente: items.length,
        });
        const nueva: UbicacionAlmacen = {
          id: `ubi_${Date.now()}`,
          codigoCorporativo: res.codigoCorporativo,
          claveNumerica: res.claveNumerica,
          empresa: res.empresa,
          almacen: almacen.trim(),
          zona: zona.trim(),
          pasillo: pasillo.trim(),
          rack: rack.trim(),
          nivel: nivel.trim(),
          capacidad: capacidad.trim(),
          activo,
          notas: notas.trim(),
          creadoEn: Date.now(),
        };
        await persistir([nueva, ...items]);
        toast({ title: "Ubicación registrada", description: `Asignado ${res.codigoCorporativo} (${res.claveNumerica}).` });
      }
      setDialogOpen(false);
    } catch (e: any) {
      toast({
        title: "Error al guardar",
        description: e?.message || "No se pudo guardar la ubicación.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u: UbicacionAlmacen) => {
    try {
      const next = items.filter((x) => x.id !== u.id);
      await persistir(next);
      toast({
        title: "Ubicación retirada",
        description: `${u.codigoCorporativo} no volverá a reutilizarse (gobernanza v0.1).`,
      });
    } catch (e: any) {
      toast({ title: "Error al eliminar", description: e?.message || "Intenta de nuevo.", variant: "destructive" });
    }
  };

  const abrirEtiqueta = (u: UbicacionAlmacen) => {
    setPreviewTarget(u);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((u) =>
      [u.codigoCorporativo, u.claveNumerica, u.almacen, u.zona, u.pasillo, u.rack, u.nivel, u.notas]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [items, search]);

  const kpis = useMemo(() => {
    const activas = items.filter((u) => u.activo !== false).length;
    const almacenes = new Set(items.map((u) => u.almacen)).size;
    return { total: items.length, activas, almacenes };
  }, [items]);

  return (
    <Card className="border-sky-200 dark:border-sky-900">
      <CardHeader className="pb-3 flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-base flex flex-wrap items-center gap-2">
              Ubicaciones y Racks de Almacén
              <Badge variant="outline" className="font-mono text-[10.5px] border-sky-400 text-sky-700 dark:text-sky-300">
                11 UBI · Code 128
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              Control físico de bodegas, zonas, pasillos, racks y niveles con etiquetas térmicas 100×50 mm (1 lectura Firestore).
            </CardDescription>
          </div>
        </div>
        <Button size="sm" onClick={openCreate}>
          <PlusCircle className="h-4 w-4 mr-1.5" /> Nueva Ubicación
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border bg-muted/30 px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Total Racks / UBI</div>
            <div className="text-lg font-bold tabular-nums">{kpis.total}</div>
          </div>
          <div className="rounded-lg border bg-muted/30 px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Ubicaciones Activas</div>
            <div className="text-lg font-bold tabular-nums text-emerald-600">{kpis.activas}</div>
          </div>
          <div className="rounded-lg border bg-muted/30 px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Almacenes / Bodegas</div>
            <div className="text-lg font-bold tabular-nums text-sky-600">{kpis.almacenes}</div>
          </div>
        </div>

        <div className="relative max-w-sm">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Buscar UBI, zona, rack, almacén..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>

        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código UBI</TableHead>
                <TableHead>Almacén</TableHead>
                <TableHead>Zona / Pasillo / Rack / Nivel</TableHead>
                <TableHead>Capacidad</TableHead>
                <TableHead>Estatus</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-20 text-center">
                    <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Cargando ubicaciones...
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-20 text-center text-xs text-muted-foreground">
                    Sin ubicaciones registradas. Crea el primer rack con &ldquo;Nueva Ubicación&rdquo;.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-primary">{u.codigoCorporativo}</span>
                        <Badge variant="outline" className="text-[9.5px] px-1 py-0">{u.empresa}</Badge>
                      </div>
                      <div className="font-mono text-[10px] text-muted-foreground">{u.claveNumerica}</div>
                    </TableCell>
                    <TableCell className="text-xs font-medium">{u.almacen}</TableCell>
                    <TableCell className="text-xs">
                      {[u.zona, u.pasillo ? `Pas. ${u.pasillo}` : "", u.rack ? `Rack ${u.rack}` : "", u.nivel ? `Niv. ${u.nivel}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                      {u.notas && <div className="text-[10.5px] text-muted-foreground">{u.notas}</div>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{u.capacidad || "—"}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          u.activo !== false
                            ? "text-[10px] border-emerald-400 text-emerald-700 dark:text-emerald-300"
                            : "text-[10px] text-muted-foreground"
                        }
                      >
                        {u.activo !== false ? "Activa" : "Inactiva"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap space-x-1">
                      <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => abrirEtiqueta(u)}>
                        <Barcode className="h-3.5 w-3.5 mr-1" /> Etiqueta PDF
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(u)}>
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
                            <AlertDialogTitle>¿Eliminar ubicación {u.codigoCorporativo}?</AlertDialogTitle>
                            <AlertDialogDescription>
                              El código {u.codigoCorporativo} no volverá a reutilizarse conforme a la regla de gobernanza v0.1.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDelete(u)} className="bg-destructive hover:bg-destructive/90">
                              Eliminar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? `Editar ${editing.codigoCorporativo}` : "Nueva Ubicación / Rack (11 UBI)"}</DialogTitle>
            <DialogDescription className="text-xs">
              {editing
                ? "Los cambios de atributos conservan intacto el código corporativo y la clave numérica."
                : "Se asignará un consecutivo atómico UBI-NNNNN no reutilizable y etiqueta Code 128B."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {editing && (
              <div className="rounded-lg border bg-muted/30 p-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs font-bold">{editing.codigoCorporativo}</div>
                  <div className="font-mono text-[10.5px] text-muted-foreground">Clave num.: {editing.claveNumerica}</div>
                </div>
                <Code128Barcode value={editing.codigoCorporativo} height={28} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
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
              <div className="space-y-1">
                <Label className="text-xs">Almacén / Bodega *</Label>
                <Input value={almacen} onChange={(e) => setAlmacen(e.target.value)} placeholder="Almacén Central" className="h-8 text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Zona</Label>
                <Input value={zona} onChange={(e) => setZona(e.target.value)} placeholder="Frío / TI" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Pasillo</Label>
                <Input value={pasillo} onChange={(e) => setPasillo(e.target.value)} placeholder="P1" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Rack *</Label>
                <Input value={rack} onChange={(e) => setRack(e.target.value)} placeholder="A1" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nivel</Label>
                <Input value={nivel} onChange={(e) => setNivel(e.target.value)} placeholder="N1" className="h-8 text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Capacidad / Uso</Label>
                <Input value={capacidad} onChange={(e) => setCapacidad(e.target.value)} placeholder="Ej. 500 kg · Cilindros" className="h-8 text-xs" />
              </div>
              <div className="flex items-center justify-between rounded-md border px-3 h-8">
                <Label className="text-xs cursor-pointer" htmlFor="ubi-activa">Ubicación activa</Label>
                <Switch id="ubi-activa" checked={activo} onCheckedChange={setActivo} />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Notas operativas</Label>
              <Textarea
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Materiales asignados, señalética, restricciones de acceso..."
                className="text-xs min-h-[60px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              {editing ? "Guardar Cambios" : "Crear Ubicación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PdfPreviewDialog
        isOpen={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
        title={previewTarget ? `Etiqueta Rack Code 128 — ${previewTarget.codigoCorporativo}` : "Etiqueta Rack Code 128"}
        fileName={previewTarget ? `Etiqueta_${previewTarget.codigoCorporativo}.pdf` : "Etiqueta_UBI.pdf"}
        generateDoc={() => generarEtiquetaRackPdf(previewTarget!).doc}
      />
    </Card>
  );
}
