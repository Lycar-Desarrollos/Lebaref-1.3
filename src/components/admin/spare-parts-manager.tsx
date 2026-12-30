"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useState, useMemo, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Loader2,
  PlusCircle,
  MoreHorizontal,
  Edit,
  Trash2,
  Package,
  AlertTriangle,
  DollarSign,
  Search,
  MapPin,
  Tag,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  SlidersHorizontal,
  FileText,
  FileSpreadsheet,
  Upload,
  ShieldCheck,
  History,
  Building2,
  CheckCircle2,
  X,
  Camera,
  Image as ImageIcon,
  ZoomIn,
  Settings,
} from "lucide-react";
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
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
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
  getFilteredRowModel,
  getPaginationRowModel,
} from "@tanstack/react-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Textarea } from "../ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import * as XLSX from "xlsx";
import {
  resolveInventoryPermissions,
  registrarMovimientoInventario,
  generarValeMovimientoPDFDoc,
  generarReporteInventarioPDFDoc,
  MOVEMENT_META,
  type InventoryMovement,
  type InventoryPermissions,
  type MovementType,
} from "@/lib/inventory-utils";
import { uploadCompressedPhotoToStorage } from "@/lib/image-utils";
import { UbicacionesManager } from "@/components/admin/ubicaciones-manager";
import { Code128Barcode } from "@/components/ui/code128-barcode";
import {
  dibujarCode128EnPdf,
  inferirPrefijoAlmacen,
  reservarSiguienteCodigoCorporativo,
  type EmpresaCorporativa,
} from "@/lib/codificacion-corporativa";
import jsPDF from "jspdf";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import { Barcode } from "lucide-react";

// ─── Schema (100% compatible con documentos spare_parts existentes) ──────────
const sparePartSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(3, { message: "El nombre debe tener al menos 3 caracteres." }),
  brand: z.string().min(2, { message: "La marca es requerida." }),
  model: z.string().optional().default(""),
  sku: z.string().min(3, { message: "El SKU es requerido." }),
  barcode: z.string().optional().default(""),
  itemType: z.string().optional().default("Consumible / Refacción"),
  serialOrLot: z.string().optional().default(""),
  expirationDate: z.string().optional().default(""),
  condition: z.enum(["Nuevo", "Usado - Buen Estado", "En Mantenimiento"]).optional().default("Nuevo"),
  price: z.coerce.number().min(0, { message: "El precio no puede ser negativo." }),
  description: z.string().min(5, { message: "La descripción debe tener al menos 5 caracteres." }),
  stock: z.coerce.number().min(0).default(0),
  stockMin: z.coerce.number().min(0).default(0),
  stockMax: z.coerce.number().min(0).optional().default(0),
  unidad: z.string().optional().default("PZA"),
  purchaseUnit: z.string().optional().default(""),
  conversionFactor: z.coerce.number().min(1).optional().default(1),
  warehouse: z.string().optional().default("Almacén Central"),
  location: z.string().optional().default(""),
  category: z.string().optional().default(""),
  supplierName: z.string().optional().default(""),
  status: z.enum(["Activo", "Bajo Pedido", "Descontinuado"]).optional().default("Activo"),
  photoUrl: z.string().optional().default(""),
  codigoCorporativo: z.string().optional().default(""),
  claveNumerica: z.string().optional().default(""),
  prefijoCorporativo: z.enum(["MAT", "HER", "EQP", "ACT"]).optional().default("MAT"),
  empresa: z.enum(["LBF", "CLF"]).optional().default("LBF"),
});

export type SparePart = z.infer<typeof sparePartSchema>;

const ITEM_TYPES = [
  "Consumible / Refacción",
  "Herramienta / Equipo (Retornable)",
  "Equipo Informático / Técnico",
  "Otro Activo Fijo",
  "EPP / Seguridad",
  "Material de Obra",
  "Insumo / Papelería",
  "Químico / Refrigerante",
  "Activo Fijo / Cómputo",
];

const CATEGORIES = [
  "Refrigeración / HVAC",
  "Eléctrico",
  "Electrónico",
  "Mecánico",
  "Hidráulico / Plomería",
  "Obra Civil",
  "Filtros",
  "Lubricantes / Químicos",
  "Herramientas",
  "EPP / Seguridad",
  "Ferretería / Tornillería",
  "Papelería / Oficina",
  "Cómputo / TI",
  "Limpieza / Generales",
  "Otro",
];

const WAREHOUSES = [
  "Almacén Central",
  "Bodega Obra",
  "Camioneta Servicio 1",
  "Camioneta Servicio 2",
  "Taller Técnico",
];

const UNIDADES = ["PZA", "KG", "LT", "MT", "ROLLO", "CAJA", "JGO", "PAR", "TRAMO", "CUBETA", "SERVICIO"];

const fFechaHora = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

// ─── Badge de stock ──────────────────────────────────────────────────────────
function StockBadge({ stock, stockMin }: { stock: number; stockMin: number }) {
  if (stock === 0) {
    return (
      <Badge variant="destructive" className="gap-1 text-xs whitespace-nowrap">
        <AlertTriangle className="h-3 w-3" /> Sin stock
      </Badge>
    );
  }
  if (stock <= stockMin) {
    return (
      <Badge className="gap-1 text-xs whitespace-nowrap bg-amber-500 hover:bg-amber-600 text-white">
        <AlertTriangle className="h-3 w-3" /> Stock bajo
      </Badge>
    );
  }
  return (
    <Badge className="gap-1 text-xs whitespace-nowrap bg-emerald-600 hover:bg-emerald-700 text-white">
      <CheckCircle2 className="h-3 w-3" /> En stock
    </Badge>
  );
}

// ─── Tarjetas KPI de Resumen ─────────────────────────────────────────────────
function SummaryCards({
  parts,
  movementsCount,
  canViewCosts,
  canReadKardex = true,
}: {
  parts: SparePart[];
  movementsCount: number;
  canViewCosts: boolean;
  canReadKardex?: boolean;
}) {
  const totalPiezas = parts.reduce((s, p) => s + (p.stock ?? 0), 0);
  const valorInventario = parts.reduce((s, p) => s + (p.stock ?? 0) * (p.price ?? 0), 0);
  const agotados = parts.filter((p) => (p.stock ?? 0) === 0).length;
  const stockBajo = parts.filter((p) => (p.stock ?? 0) > 0 && (p.stock ?? 0) <= (p.stockMin ?? 0)).length;
  const totalCols = 2 + (canReadKardex ? 1 : 0) + (canViewCosts ? 1 : 0);

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 ${totalCols >= 4 ? "lg:grid-cols-4" : totalCols === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2"} gap-4`}>
      <div className="rounded-xl border bg-card p-4 flex items-center gap-3.5">
        <div className="p-2.5 rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
          <Layers className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Existencias Totales</p>
          <p className="text-2xl font-bold">{totalPiezas.toLocaleString("es-MX")}</p>
          <p className="text-[11px] text-muted-foreground">{parts.length} SKUs registrados</p>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 flex items-center gap-3.5">
        <div
          className={`p-2.5 rounded-lg ${
            agotados + stockBajo > 0
              ? "bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400"
              : "bg-slate-100 text-slate-500 dark:bg-slate-800"
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Alertas de Reposición</p>
          <p className={`text-2xl font-bold ${agotados + stockBajo > 0 ? "text-red-600 dark:text-red-400" : ""}`}>
            {agotados + stockBajo}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {agotados} agotados · {stockBajo} bajo mínimo
          </p>
        </div>
      </div>

      {canReadKardex && (
        <div className="rounded-xl border bg-card p-4 flex items-center gap-3.5">
          <div className="p-2.5 rounded-lg bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <History className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Vales y Movimientos</p>
            <p className="text-2xl font-bold">{movementsCount}</p>
            <p className="text-[11px] text-muted-foreground">registros en Kardex</p>
          </div>
        </div>
      )}

      {canViewCosts && (
        <div className="rounded-xl border bg-card p-4 flex items-center gap-3.5">
          <div className="p-2.5 rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <DollarSign className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Valuación de Almacén</p>
            <p className="text-2xl font-bold">
              ${valorInventario.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-muted-foreground">costo total en existencia</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Manager Principal ───────────────────────────────────────────────────────
export function SparePartsManager() {
  const { user, isLoading: authIsLoading } = useAuth();
  const [userData, setUserData] = useState<Record<string, any> | null>(null);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modales y pestañas
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<"inventario" | "kardex" | "ubicaciones">("inventario");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedPart, setSelectedPart] = useState<SparePart | null>(null);
  const [movementModalType, setMovementModalType] = useState<MovementType | null>(null);
  const [preselectedPartId, setPreselectedPartId] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [previewPhotoPart, setPreviewPhotoPart] = useState<SparePart | null>(null);

  // Filtros
  const [filter, setFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [warehouseFilter, setWarehouseFilter] = useState("ALL");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [kardexSearch, setKardexSearch] = useState("");
  const [kardexTypeFilter, setKardexTypeFilter] = useState<string>("ALL");

  const { toast } = useToast();

  // Perfil y permisos granulares en vivo
  useEffect(() => {
    if (authIsLoading || !user) return;
    const unsub = onSnapshot(
      doc(db, "users", user.uid),
      (snap) => setUserData(snap.exists() ? snap.data() : {}),
      () => setUserData({})
    );
    return () => unsub();
  }, [user, authIsLoading]);

  const perms: InventoryPermissions = useMemo(
    () => resolveInventoryPermissions(userData),
    [userData]
  );

  const canManageCatalogsAndMatrix = useMemo(() => {
    if (!userData) return false;
    return (
      userData.role === "admin" ||
      perms.role === "manager" ||
      Boolean(userData.permissions?.purchase_requests_encargado) ||
      Boolean(userData.permissions?.purchase_requests_all)
    );
  }, [userData, perms.role]);

  const canReadKardex = Boolean(
    userData &&
      (userData.role === "admin" ||
        userData.permissions?.spare_parts ||
        userData.permissions?.spare_parts_viewer ||
        userData.permissions?.spare_parts_coordinator ||
        userData.permissions?.spare_parts_manager)
  );

  const hasModuleAccess = Boolean(canReadKardex || canManageCatalogsAndMatrix);

  const canManageUbicaciones = Boolean(
    userData &&
      (perms.canEditOperational ||
        userData.role === "admin" ||
        perms.role === "manager" ||
        Boolean(userData.permissions?.purchase_requests_encargado) ||
        Boolean(userData.permissions?.purchase_requests_all))
  );

  useEffect(() => {
    const tabParam = searchParams?.get("tab");
    if (tabParam === "catalogos") {
      if (canManageCatalogsAndMatrix) {
        window.location.replace("/admin/catalogos");
      } else {
        setActiveTab("inventario");
      }
    } else if (tabParam === "ubicaciones" && canManageUbicaciones) {
      setActiveTab("ubicaciones");
    } else if (tabParam === "kardex" && canReadKardex) {
      setActiveTab("kardex");
    } else if (tabParam === "inventario") {
      setActiveTab("inventario");
    } else if (activeTab === "ubicaciones" && userData && !canManageUbicaciones) {
      setActiveTab("inventario");
    } else if (activeTab === "kardex" && userData && !canReadKardex) {
      setActiveTab("inventario");
    }
  }, [searchParams, canManageCatalogsAndMatrix, canManageUbicaciones, canReadKardex, userData, activeTab]);

  // Cargar refacciones
  useEffect(() => {
    if (authIsLoading) {
      setIsLoading(true);
      return;
    }
    if (!user) {
      setIsLoading(false);
      setSpareParts([]);
      return;
    }
    const q = collection(db, "spare_parts");
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const partsData = snapshot.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            name: raw.name ?? "",
            brand: raw.brand ?? "",
            model: raw.model ?? "",
            sku: raw.sku ?? "",
            barcode: raw.barcode ?? "",
            itemType: raw.itemType ?? "Consumible / Refacción",
            serialOrLot: raw.serialOrLot ?? "",
            expirationDate: raw.expirationDate ?? "",
            condition: raw.condition ?? "Nuevo",
            price: Number(raw.price ?? 0),
            description: raw.description ?? "",
            stock: Number(raw.stock ?? 0),
            stockMin: Number(raw.stockMin ?? 0),
            stockMax: Number(raw.stockMax ?? 0),
            unidad: raw.unidad ?? "PZA",
            purchaseUnit: raw.purchaseUnit ?? "",
            conversionFactor: Math.max(1, Number(raw.conversionFactor ?? 1)),
            warehouse: raw.warehouse ?? "Almacén Central",
            location: raw.location ?? "",
            category: raw.category ?? "",
            supplierName: raw.supplierName ?? "",
            status: raw.status ?? "Activo",
            photoUrl: raw.photoUrl ?? "",
          } as SparePart;
        });
        setSpareParts(partsData);
        setIsLoading(false);
      },
      () => {
        errorEmitter.emit("permission-error", new FirestorePermissionError({ path: "spare_parts", operation: "list" }));
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user, authIsLoading]);

  // Cargar Kardex (inventory_movements) — esperar a que userData y permisos estén listos y re-suscribir si cambian
  useEffect(() => {
    if (authIsLoading || !user || !canReadKardex) {
      setMovements([]);
      return;
    }
    const qMov = query(collection(db, "inventory_movements"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      qMov,
      (snap) => {
        setMovements(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InventoryMovement)));
      },
      (err) => {
        console.warn("Aviso al leer Kardex:", err.message);
        setMovements([]);
      }
    );
    return () => unsub();
  }, [user, authIsLoading, canReadKardex]);

  const handleSavePart = useCallback(
    async (data: Omit<SparePart, "id">) => {
      const normalizedData: Omit<SparePart, "id"> = {
        ...data,
        purchaseUnit: (data.purchaseUnit || "").trim(),
        conversionFactor: (data.purchaseUnit || "").trim() ? Math.max(1, Number(data.conversionFactor ?? 1)) : 1,
      };
      try {
        if (selectedPart?.id) {
          // Si es Coordinador (no Manager), proteger costo/precio para que nunca se sobreescriba
          const payload = perms.canCreateOrEditAll
            ? {
                ...normalizedData,
                ...(selectedPart.codigoCorporativo ? { codigoCorporativo: selectedPart.codigoCorporativo } : {}),
                ...(selectedPart.claveNumerica ? { claveNumerica: selectedPart.claveNumerica } : {}),
              }
            : {
                location: normalizedData.location,
                warehouse: normalizedData.warehouse,
                stockMin: normalizedData.stockMin,
                stockMax: normalizedData.stockMax,
                supplierName: normalizedData.supplierName,
                barcode: normalizedData.barcode,
                model: normalizedData.model,
                itemType: normalizedData.itemType,
                serialOrLot: normalizedData.serialOrLot,
                expirationDate: normalizedData.expirationDate,
                condition: normalizedData.condition,
                description: normalizedData.description,
                photoUrl: normalizedData.photoUrl ?? "",
              };
          await updateDoc(doc(db, "spare_parts", selectedPart.id), payload);
          toast({ title: "Artículo actualizado", description: `"${normalizedData.name}" fue actualizado correctamente.` });
        } else {
          if (!perms.canCreateOrEditAll) {
            toast({ title: "Sin permiso", description: "Solo el Encargado o Admin puede crear artículos nuevos.", variant: "destructive" });
            return;
          }
          const prefijo =
            normalizedData.prefijoCorporativo || inferirPrefijoAlmacen(normalizedData.itemType);
          const empresa: EmpresaCorporativa = normalizedData.empresa === "CLF" ? "CLF" : "LBF";
          const maxExist = spareParts.reduce((m, p) => {
            if ((p.codigoCorporativo || "").startsWith(`${prefijo}-`)) {
              const match = /(\d+)$/.exec(p.codigoCorporativo || "");
              if (match) return Math.max(m, parseInt(match[1], 10));
            }
            return m;
          }, 0);
          const reserva = await reservarSiguienteCodigoCorporativo(db, prefijo, {
            empresa,
            minimoExistente: maxExist,
          });
          await addDoc(collection(db, "spare_parts"), {
            ...normalizedData,
            prefijoCorporativo: prefijo,
            empresa,
            codigoCorporativo: reserva.codigoCorporativo,
            claveNumerica: reserva.claveNumerica,
            barcode: normalizedData.barcode || reserva.codigoCorporativo,
          });
          toast({
            title: "Artículo registrado",
            description: `${reserva.codigoCorporativo} (${reserva.claveNumerica}) · "${normalizedData.name}" añadido al almacén.`,
          });
        }
        setIsFormOpen(false);
        setSelectedPart(null);
      } catch {
        const op = selectedPart?.id ? "update" : "create";
        errorEmitter.emit(
          "permission-error",
          new FirestorePermissionError({
            path: selectedPart?.id ? `spare_parts/${selectedPart.id}` : "spare_parts",
            operation: op,
            requestResourceData: data,
          })
        );
      }
    },
    [selectedPart, spareParts, toast, perms.canCreateOrEditAll]
  );

  const handleDownloadEtiquetaCode128 = useCallback((p: SparePart) => {
    const code = p.codigoCorporativo || p.barcode || p.sku;
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [100, 50] });
    try {
      if (LOGO_BASE64 && LOGO_BASE64.startsWith("data:image")) {
        pdf.addImage(LOGO_BASE64, "PNG", 4, 3.5, 16, 9, "lebaref_lbl", "FAST");
      }
    } catch {
      // Sin imagen
    }
    pdf.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(30, 58, 95);
    pdf.text(`${p.empresa || "LBF"} · ${p.prefijoCorporativo || inferirPrefijoAlmacen(p.itemType)}`, 96, 6.5, { align: "right" });
    if (p.claveNumerica) {
      pdf.setFont("courier", "normal").setFontSize(6.5).setTextColor(71, 85, 105);
      pdf.text(`CLAVE: ${p.claveNumerica}`, 96, 10.5, { align: "right" });
    }
    pdf.setDrawColor(203, 213, 225);
    pdf.line(4, 13.5, 96, 13.5);
    pdf.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(15, 23, 42);
    const titleLines = pdf.splitTextToSize(`${p.name} (${p.brand || ""})`.trim(), 92).slice(0, 2);
    pdf.text(titleLines, 4, 17.8);
    pdf.setFont("helvetica", "normal").setFontSize(6.5).setTextColor(71, 85, 105);
    pdf.text(`Ubicación: ${p.warehouse || "Almacén Central"}${p.location ? ` · ${p.location}` : ""}`, 4, 24.5);
    dibujarCode128EnPdf(pdf, code, 8, 27, 84, 16, true);
    pdf.save(`Etiqueta_${code}.pdf`);
  }, []);

  const handleDeletePart = useCallback(
    async (id?: string) => {
      if (!id || !perms.canDelete) return;
      try {
        await deleteDoc(doc(db, "spare_parts", id));
        toast({ title: "Artículo eliminado", variant: "destructive" });
      } catch {
        errorEmitter.emit("permission-error", new FirestorePermissionError({ path: `spare_parts/${id}`, operation: "delete" }));
      }
    },
    [toast, perms.canDelete]
  );

  const filteredParts = useMemo(() => {
    return spareParts.filter((p) => {
      if (categoryFilter !== "ALL" && (p.category || "") !== categoryFilter) return false;
      if (warehouseFilter !== "ALL" && (p.warehouse || "Almacén Central") !== warehouseFilter) return false;
      if (onlyAlerts && (p.stock ?? 0) > (p.stockMin ?? 0)) return false;
      return true;
    });
  }, [spareParts, categoryFilter, warehouseFilter, onlyAlerts]);

  // Exportar Excel / CSV
  const handleExportExcel = (format: "xlsx" | "csv") => {
    const headers = perms.canViewCosts
      ? ["SKU", "CodigoBarras_PRD", "Nombre", "Marca", "Modelo", "Categoria", "Almacen", "Ubicacion", "Unidad", "Existencia", "StockMin", "StockMax", "CostoUnitario", "ValorTotal", "Proveedor", "Estado"]
      : ["SKU", "CodigoBarras_PRD", "Nombre", "Marca", "Modelo", "Categoria", "Almacen", "Ubicacion", "Unidad", "Existencia", "StockMin", "StockMax", "Proveedor", "Estado"];

    const rows = filteredParts.map((p) =>
      perms.canViewCosts
        ? [
            p.sku,
            p.barcode || "",
            p.name,
            p.brand,
            p.model || "",
            p.category || "",
            p.warehouse || "Almacén Central",
            p.location || "",
            p.unidad || "PZA",
            p.stock ?? 0,
            p.stockMin ?? 0,
            p.stockMax ?? 0,
            p.price ?? 0,
            (p.stock ?? 0) * (p.price ?? 0),
            p.supplierName || "",
            p.status || "Activo",
          ]
        : [
            p.sku,
            p.barcode || "",
            p.name,
            p.brand,
            p.model || "",
            p.category || "",
            p.warehouse || "Almacén Central",
            p.location || "",
            p.unidad || "PZA",
            p.stock ?? 0,
            p.stockMin ?? 0,
            p.stockMax ?? 0,
            p.supplierName || "",
            p.status || "Activo",
          ]
    );

    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventario_LEBAREF");
    const fileName = `Inventario_Almacen_LEBAREF.${format}`;
    XLSX.writeFile(wb, fileName, { bookType: format === "csv" ? "csv" : "xlsx" });
    toast({ title: `Inventario exportado (${format.toUpperCase()})`, description: `${filteredParts.length} artículo(s) en ${fileName}.` });
  };

  // Descargar Plantilla Excel con ejemplo e instrucciones para importación masiva
  const handleDownloadInventoryTemplate = () => {
    const headers = [
      "SKU",
      "CodigoBarras_PRD",
      "Nombre",
      "Marca",
      "Modelo",
      "Categoria",
      "Almacen",
      "Ubicacion",
      "Unidad",
      "UnidadCompra",
      "FactorConversion",
      "Existencia",
      "StockMin",
      "StockMax",
      "CostoUnitario",
      "Proveedor",
    ];
    const ejemplos = [
      [
        "COMP-COP-5TR",
        "PRD-1001",
        "Compresor Scroll 5 TR R-410A 220V",
        "Copeland",
        "ZP61K5E-TF5",
        "Refrigeración / HVAC",
        "Almacén Central",
        "Pasillo A · Rack 1 · Nivel 2",
        "PZA",
        "",
        1,
        3,
        1,
        5,
        14500,
        "Refrigeración del Sureste",
      ],
      [
        "TORN-HEX-38",
        "PRD-2045",
        "Tornillo Hexagonal Galvanizado 3/8 x 2\"",
        "Truper",
        "TH-382",
        "Ferretería / Tornillería",
        "Almacén Central",
        "Pasillo B · Estante 2",
        "PZA",
        "CAJA",
        25,
        50,
        20,
        100,
        4.5,
        "Ferretería Industrial",
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...ejemplos]);
    ws["!cols"] = [
      { wch: 16 }, { wch: 18 }, { wch: 36 }, { wch: 14 }, { wch: 16 },
      { wch: 22 }, { wch: 18 }, { wch: 26 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 12 },
      { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 24 },
    ];
    const instrucciones = [
      ["Columna", "Obligatoria", "Descripción / Ejemplo"],
      ["SKU", "Sí", "Clave única del artículo en almacén (si ya existe el SKU, actualiza ese artículo)."],
      ["CodigoBarras_PRD", "Opcional", "Código de barras o clave PRD de tu sistema local de Compras."],
      ["Nombre", "Sí", "Nombre completo y claro del artículo o refacción."],
      ["Marca", "Recomendada", "Marca fabricante (si se deja vacío se guarda 'Genérico')."],
      ["Modelo", "Opcional", "Número de parte o modelo."],
      ["Categoria", "Opcional", "Ej: Refrigeración / HVAC, Eléctrico, Herramientas, EPP / Seguridad, Obra Civil, etc."],
      ["Almacen", "Opcional", "Ej: Almacén Central, Bodega Obra, Taller Técnico (por defecto Almacén Central)."],
      ["Ubicacion", "Opcional", "Pasillo, estante o anaquel físico."],
      ["Unidad", "Opcional", "Unidad de salida/almacén: PZA, MT, KG, LT, ROLLO, CAJA, JGO, PAR, TRAMO, CUBETA (por defecto PZA)."],
      ["UnidadCompra", "Opcional", "Si se compra en empaque distinto al de salida (ej. CAJA, ROLLO, PAQUETE). Déjalo vacío si no aplica."],
      ["FactorConversion", "Opcional", "Cuántas unidades de salida trae 1 UnidadCompra (ej. 25 si 1 CAJA = 25 PZA). Por defecto 1."],
      ["Existencia", "Sí (número)", "Cantidad física actual en bodega en unidad de salida (0 o mayor)."],
      ["StockMin", "Opcional", "Cantidad mínima para disparar alerta de reposición."],
      ["StockMax", "Opcional", "Cantidad máxima recomendada en bodega."],
      ["CostoUnitario", "Opcional", "Costo unitario en MXN sin signo de pesos (solo números)."],
      ["Proveedor", "Opcional", "Nombre del proveedor habitual."],
    ];
    const wsInst = XLSX.utils.aoa_to_sheet(instrucciones);
    wsInst["!cols"] = [{ wch: 20 }, { wch: 14 }, { wch: 80 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventario_LEBAREF");
    XLSX.utils.book_append_sheet(wb, wsInst, "Instrucciones");
    XLSX.writeFile(wb, "Plantilla_Inventario_Almacen_LEBAREF.xlsx");
    toast({
      title: "Plantilla descargada",
      description: "Llena tus artículos en la hoja Inventario_LEBAREF (borra los 2 ejemplos) y súbela con Importar Excel.",
    });
  };

  // Importar Excel / CSV (solo Encargado / Admin)
  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !perms.canImportExcel) return;
    setIsImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows: (string | number)[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
      if (rows.length < 2) {
        toast({ title: "Archivo vacío", variant: "destructive" });
        return;
      }
      const headers = rows[0].map((h) => String(h).trim().toLowerCase());
      const findCol = (...keys: string[]) => headers.findIndex((h) => keys.some((k) => h.includes(k)));
      const iSku = findCol("sku");
      const iBar = findCol("barra", "prd", "codigo");
      const iNom = findCol("nombre", "desc", "art");
      const iMar = findCol("marca");
      const iMod = findCol("modelo");
      const iCat = findCol("cat");
      const iAlm = findCol("alma", "bodega");
      const iUbi = findCol("ubic");
      const iUniCompra = findCol("unidadcompra", "compra");
      const iFactor = findCol("factor", "conversion", "conversión");
      const iUni = headers.findIndex((h) => h === "unidad" || (h.includes("uni") && !h.includes("compra")));
      const iStk = findCol("exist", "stock");
      const iMin = findCol("min");
      const iMax = findCol("max");
      const iPre = findCol("costo", "precio");
      const iPro = findCol("prov");

      let count = 0;
      for (const r of rows.slice(1)) {
        const name = String(r[iNom >= 0 ? iNom : 2] ?? "").trim();
        if (!name) continue;
        const sku = String(r[iSku >= 0 ? iSku : 0] ?? "").trim() || `SKU-${Date.now().toString().slice(-5)}-${count}`;
        const existing = spareParts.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
        const payload = {
          sku,
          barcode: iBar >= 0 ? String(r[iBar] ?? "").trim() : existing?.barcode ?? "",
          name,
          brand: (iMar >= 0 ? String(r[iMar] ?? "").trim() : "") || existing?.brand || "Genérico",
          model: iMod >= 0 ? String(r[iMod] ?? "").trim() : existing?.model ?? "",
          category: iCat >= 0 ? String(r[iCat] ?? "").trim() : existing?.category ?? "Otro",
          warehouse: (iAlm >= 0 ? String(r[iAlm] ?? "").trim() : "") || existing?.warehouse || "Almacén Central",
          location: iUbi >= 0 ? String(r[iUbi] ?? "").trim() : existing?.location ?? "",
          unidad: (iUni >= 0 ? String(r[iUni] ?? "").trim() : "") || existing?.unidad || "PZA",
          purchaseUnit: iUniCompra >= 0 ? String(r[iUniCompra] ?? "").trim() : existing?.purchaseUnit ?? "",
          conversionFactor: iFactor >= 0 ? Math.max(1, Number(r[iFactor]) || 1) : existing?.conversionFactor ?? 1,
          stock: iStk >= 0 ? Math.max(0, Number(r[iStk]) || 0) : existing?.stock ?? 0,
          stockMin: iMin >= 0 ? Math.max(0, Number(r[iMin]) || 0) : existing?.stockMin ?? 0,
          stockMax: iMax >= 0 ? Math.max(0, Number(r[iMax]) || 0) : existing?.stockMax ?? 0,
          price: iPre >= 0 ? Math.max(0, Number(r[iPre]) || 0) : existing?.price ?? 0,
          supplierName: iPro >= 0 ? String(r[iPro] ?? "").trim() : existing?.supplierName ?? "",
          description: existing?.description || `${name} — Importado desde Excel`,
          status: "Activo" as const,
        };
        if (existing?.id) {
          await updateDoc(doc(db, "spare_parts", existing.id), payload);
        } else {
          await addDoc(collection(db, "spare_parts"), payload);
        }
        count++;
      }
      toast({
        title: `Inventario importado (${count} artículos)`,
        description: "Las existencias y artículos se actualizaron en Firestore.",
      });
    } catch (err) {
      toast({ title: "Error al importar", description: (err as Error).message, variant: "destructive" });
    } finally {
      setIsImporting(false);
    }
  };

  // Reporte PDF General
  const handleDownloadInventoryPDF = () => {
    const label = [
      categoryFilter !== "ALL" ? `Categoría: ${categoryFilter}` : "",
      warehouseFilter !== "ALL" ? `Almacén: ${warehouseFilter}` : "",
      onlyAlerts ? "Solo Alertas" : "",
    ]
      .filter(Boolean)
      .join(" · ") || "Inventario General";
    const generatedBy = userData?.displayName || userData?.name || user?.displayName || user?.email || "Usuario";
    const docPdf = generarReporteInventarioPDFDoc(filteredParts, perms.canViewCosts, label, generatedBy, perms.label);
    docPdf.save(`Reporte_Inventario_LEBAREF.pdf`);
  };

  // Descargar Vale PDF individual
  const handleDownloadValePDF = async (mov: InventoryMovement) => {
    const docPdf = await generarValeMovimientoPDFDoc(mov, perms.canViewCosts);
    docPdf.save(`${mov.folio}.pdf`);
  };

  const columns: ColumnDef<SparePart>[] = useMemo(() => {
    const cols: ColumnDef<SparePart>[] = [
      {
        accessorKey: "name",
        header: "Artículo / Marca / Modelo",
        cell: ({ row }) => {
          const photo = row.original.photoUrl;
          return (
            <div className="flex items-center gap-3">
              {photo ? (
                <button
                  type="button"
                  onClick={() => setPreviewPhotoPart(row.original)}
                  className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border bg-muted hover:ring-2 hover:ring-primary/50 transition"
                  title="Ver fotografía ampliada"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo} alt={row.original.name} className="h-full w-full object-cover" />
                  <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <ZoomIn className="h-4 w-4 text-white" />
                  </span>
                </button>
              ) : (
                <div
                  className="h-11 w-11 shrink-0 rounded-lg border border-dashed bg-muted/40 flex items-center justify-center text-muted-foreground/50"
                  title="Sin fotografía"
                >
                  <ImageIcon className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="font-semibold leading-tight">{row.original.name}</p>
                <p className="text-xs text-muted-foreground">
                  {row.original.brand}
                  {row.original.model ? ` · Mod. ${row.original.model}` : ""}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "sku",
        header: "SKU / Código",
        cell: ({ row }) => (
          <div className="space-y-0.5">
            {row.original.codigoCorporativo && (
              <div className="flex items-center gap-1">
                <span className="font-mono text-[11px] font-bold text-primary whitespace-nowrap">
                  {row.original.codigoCorporativo}
                </span>
                <Badge variant="outline" className="text-[9px] px-1 py-0">
                  {row.original.empresa || "LBF"}
                </Badge>
              </div>
            )}
            <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded block w-fit whitespace-nowrap">
              {row.original.sku}
            </span>
            {(row.original.claveNumerica || row.original.barcode) && (
              <span className="font-mono text-[10px] text-muted-foreground block whitespace-nowrap">
                {[row.original.claveNumerica, row.original.barcode !== row.original.codigoCorporativo ? row.original.barcode : ""].filter(Boolean).join(" · ")}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "category",
        header: "Tipo / Categoría",
        cell: ({ row }) => (
          <div className="space-y-1">
            {row.original.itemType && (
              <span className="text-[11px] font-medium text-foreground block">{row.original.itemType}</span>
            )}
            {row.original.category ? (
              <Badge variant="outline" className="text-[10px] gap-1">
                <Tag className="h-2.5 w-2.5" />
                {row.original.category}
              </Badge>
            ) : (
              <span className="text-muted-foreground text-xs">—</span>
            )}
            {row.original.serialOrLot && (
              <span className="font-mono text-[10px] text-muted-foreground block">
                S/L: {row.original.serialOrLot}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "stock",
        header: "Existencia",
        cell: ({ row }) => (
          <div className="flex flex-col gap-1">
            <StockBadge stock={row.original.stock ?? 0} stockMin={row.original.stockMin ?? 0} />
            <span className="text-xs text-muted-foreground tabular-nums">
              <b>{row.original.stock ?? 0}</b> {row.original.unidad ?? "PZA"} · mín {row.original.stockMin ?? 0}
              {row.original.stockMax ? ` / máx ${row.original.stockMax}` : ""}
            </span>
            {Number(row.original.conversionFactor ?? 1) > 1 && row.original.purchaseUnit && (
              <span className="text-[10px] font-medium text-blue-700 dark:text-blue-400">
                1 {row.original.purchaseUnit} = {row.original.conversionFactor} {row.original.unidad ?? "PZA"}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "location",
        header: "Almacén / Ubicación",
        cell: ({ row }) => (
          <div className="text-xs space-y-0.5">
            <span className="font-medium flex items-center gap-1">
              <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
              {row.original.warehouse || "Almacén Central"}
            </span>
            {row.original.location && (
              <span className="flex items-center gap-1 text-muted-foreground">
                <MapPin className="h-3 w-3 shrink-0" />
                {row.original.location}
              </span>
            )}
          </div>
        ),
      },
    ];

    if (perms.canViewCosts) {
      cols.push({
        accessorKey: "price",
        header: "Costo Unit. / Valor",
        cell: ({ row }) => {
          const val = (row.original.stock ?? 0) * (row.original.price ?? 0);
          return (
            <div className="text-right tabular-nums">
              <p className="font-semibold text-sm">
                ${row.original.price.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Total: ${val.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          );
        },
      });
    }

    if (perms.canMoveStock || perms.canEditOperational || perms.canDelete) {
      cols.push({
        id: "actions",
        header: "Acciones",
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            {perms.canMoveStock && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs gap-1 text-orange-700 border-orange-300 hover:bg-orange-50 dark:text-orange-400 dark:border-orange-800"
                disabled={(row.original.stock ?? 0) === 0}
                onClick={() => {
                  setPreselectedPartId(row.original.id || null);
                  setMovementModalType("SALIDA");
                }}
                title="Emitir Vale de Salida para este artículo"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Salida
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-7 w-7 p-0">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Operaciones</DropdownMenuLabel>
                {perms.canMoveStock && (
                  <>
                    <DropdownMenuItem
                      onClick={() => {
                        setPreselectedPartId(row.original.id || null);
                        setMovementModalType("ENTRADA");
                      }}
                    >
                      <ArrowDownLeft className="mr-2 h-4 w-4 text-emerald-600" /> Registrar Entrada
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setPreselectedPartId(row.original.id || null);
                        setMovementModalType("DEVOLUCION");
                      }}
                    >
                      <RotateCcw className="mr-2 h-4 w-4 text-blue-600" /> Registrar Devolución
                    </DropdownMenuItem>
                  </>
                )}
                {perms.canAdjustPhysical && (
                  <DropdownMenuItem
                    onClick={() => {
                      setPreselectedPartId(row.original.id || null);
                      setMovementModalType("AJUSTE");
                    }}
                  >
                    <SlidersHorizontal className="mr-2 h-4 w-4 text-purple-600" /> Ajuste de Conteo Físico
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => handleDownloadEtiquetaCode128(row.original)}>
                  <Barcode className="mr-2 h-4 w-4 text-indigo-600" /> Etiqueta Code 128 (PDF)
                </DropdownMenuItem>
                {perms.canEditOperational && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => {
                        setSelectedPart(row.original);
                        setIsFormOpen(true);
                      }}
                    >
                      <Edit className="mr-2 h-4 w-4" />
                      {perms.canCreateOrEditAll ? "Editar Artículo" : "Editar Ubicación / Mínimos"}
                    </DropdownMenuItem>
                  </>
                )}
                {perms.canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-red-500">
                          <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                        </DropdownMenuItem>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>¿Confirmar eliminación?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Esta acción no se puede deshacer. <strong>{row.original.name}</strong> será eliminado del almacén.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDeletePart(row.original.id)}
                            className="bg-destructive hover:bg-destructive/90"
                          >
                            Eliminar
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      });
    }

    return cols;
  }, [perms, handleDeletePart]);

  const table = useReactTable({
    data: filteredParts,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 15 } },
    state: { globalFilter: filter },
    onGlobalFilterChange: setFilter,
    globalFilterFn: (row, _, value) => {
      const q = value.toLowerCase();
      return (
        row.original.name?.toLowerCase().includes(q) ||
        row.original.brand?.toLowerCase().includes(q) ||
        (row.original.model ?? "").toLowerCase().includes(q) ||
        row.original.sku?.toLowerCase().includes(q) ||
        (row.original.barcode ?? "").toLowerCase().includes(q) ||
        (row.original.category ?? "").toLowerCase().includes(q) ||
        (row.original.location ?? "").toLowerCase().includes(q)
      );
    },
  });

  const filteredMovements = useMemo(() => {
    const q = kardexSearch.trim().toLowerCase();
    return movements.filter((m) => {
      if (kardexTypeFilter !== "ALL" && m.type !== kardexTypeFilter) return false;
      if (!q) return true;
      return (
        m.folio.toLowerCase().includes(q) ||
        m.recipientName.toLowerCase().includes(q) ||
        m.projectOrOt.toLowerCase().includes(q) ||
        m.userName.toLowerCase().includes(q) ||
        m.items.some((it) => it.name.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q))
      );
    });
  }, [movements, kardexSearch, kardexTypeFilter]);

  if (isLoading && authIsLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (userData && !hasModuleAccess) {
    return (
      <div className="py-12 text-center space-y-2 rounded-xl border bg-muted/20">
        <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground" />
        <h3 className="text-base font-semibold">Acceso restringido</h3>
        <p className="text-sm text-muted-foreground">
          Tu cuenta no tiene asignado acceso a Almacén e Inventario. Solicita permisos a un Administrador en Control de Usuarios.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra compacta de perfil + acciones de movimiento (solo en Existencias y Kardex) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Badge
          variant="outline"
          title={perms.description}
          className="h-7 px-2.5 gap-1.5 text-[11px] font-medium bg-muted/40"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
          Perfil: {perms.label}
        </Badge>
        {activeTab !== "ubicaciones" && (
          <div className="flex flex-wrap items-center gap-2">
            {perms.canMoveStock && (
              <>
                <Button
                  size="sm"
                  className="h-8 text-xs gap-1.5 bg-orange-600 hover:bg-orange-700 text-white"
                  onClick={() => {
                    setPreselectedPartId(null);
                    setMovementModalType("SALIDA");
                  }}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" /> Emitir Vale de Salida
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5 border-emerald-400 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                  onClick={() => {
                    setPreselectedPartId(null);
                    setMovementModalType("ENTRADA");
                  }}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" /> Entrada
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => {
                    setPreselectedPartId(null);
                    setMovementModalType("DEVOLUCION");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Devolución
                </Button>
              </>
            )}
            {perms.canAdjustPhysical && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5 border-purple-300 text-purple-700 hover:bg-purple-50 dark:text-purple-400"
                onClick={() => {
                  setPreselectedPartId(null);
                  setMovementModalType("AJUSTE");
                }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Ajuste Físico
              </Button>
            )}
          </div>
        )}
      </div>

      {/* KPIs de existencias (ocultos en Ubicaciones / Racks para no duplicar KPIs) */}
      {activeTab !== "ubicaciones" && (
        <SummaryCards
          parts={spareParts}
          movementsCount={movements.length}
          canViewCosts={perms.canViewCosts}
          canReadKardex={canReadKardex}
        />
      )}

      {/* Pestañas 100% Almacén: Existencias / Kardex / Ubicaciones (11 UBI) */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="inventario" className="gap-1.5">
              <Package className="h-4 w-4" /> Existencias ({filteredParts.length})
            </TabsTrigger>
            {canReadKardex && (
              <TabsTrigger value="kardex" className="gap-1.5">
                <History className="h-4 w-4" /> Kardex y Vales de Salida ({movements.length})
              </TabsTrigger>
            )}
            {canManageUbicaciones && (
              <TabsTrigger value="ubicaciones" className="gap-1.5">
                <MapPin className="h-4 w-4" /> Ubicaciones / Racks (11 UBI)
              </TabsTrigger>
            )}
          </TabsList>

          {activeTab === "inventario" && (
            <div className="flex flex-wrap items-center gap-2">
              {perms.canImportExcel && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    onClick={handleDownloadInventoryTemplate}
                    title="Descargar archivo Excel de muestra con las columnas correctas"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Plantilla Excel
                  </Button>
                  <label className="inline-flex items-center">
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      disabled={isImporting}
                      onChange={handleImportExcel}
                    />
                    <span className="inline-flex items-center justify-center rounded-md text-xs font-medium border border-input bg-background hover:bg-accent h-8 px-2.5 cursor-pointer gap-1.5">
                      {isImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-blue-600" />}
                      Importar Excel
                    </span>
                  </label>
                </>
              )}
              {perms.canCreateOrEditAll && (
                <Button
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => {
                    setSelectedPart(null);
                    setIsFormOpen(true);
                  }}
                >
                  <PlusCircle className="h-3.5 w-3.5" /> Nuevo Artículo
                </Button>
              )}
            </div>
          )}
        </div>

        {/* ── TAB 1: EXISTENCIAS ───────────────────────────────────────────── */}
        <TabsContent value="inventario" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar SKU, código barras, nombre, marca..."
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="pl-9 h-9"
              />
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[170px] h-9 text-xs">
                <SelectValue placeholder="Categoría" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas las categorías</SelectItem>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
              <SelectTrigger className="w-[180px] h-9 text-xs">
                <SelectValue placeholder="Almacén" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los almacenes</SelectItem>
                {WAREHOUSES.map((w) => (
                  <SelectItem key={w} value={w}>
                    {w}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant={onlyAlerts ? "destructive" : "outline"}
              size="sm"
              className="h-9 text-xs gap-1.5"
              onClick={() => setOnlyAlerts((v) => !v)}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {onlyAlerts ? "Mostrando Solo Alertas" : "Filtrar Stock Bajo / Agotado"}
            </Button>
          </div>

          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((h) => (
                      <TableHead key={h.id}>
                        {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="h-24 text-center">
                      <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : table.getRowModel().rows?.length ? (
                  table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                      No se encontraron artículos en el inventario con estos filtros.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Mostrando {table.getRowModel().rows.length} de {filteredParts.length} artículo(s)
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
                Anterior
              </Button>
              <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
                Siguiente
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* ── TAB 2: KARDEX Y VALES DE SALIDA ──────────────────────────────── */}
        {canReadKardex && (
        <TabsContent value="kardex" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar folio (VAL-...), técnico, proyecto, SKU..."
                value={kardexSearch}
                onChange={(e) => setKardexSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <Select value={kardexTypeFilter} onValueChange={setKardexTypeFilter}>
              <SelectTrigger className="w-[200px] h-9 text-xs">
                <SelectValue placeholder="Tipo de movimiento" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los movimientos</SelectItem>
                <SelectItem value="SALIDA">Salidas (Vales)</SelectItem>
                <SelectItem value="ENTRADA">Entradas</SelectItem>
                <SelectItem value="DEVOLUCION">Devoluciones</SelectItem>
                <SelectItem value="AJUSTE">Ajustes Físicos</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Folio / Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Recibe / Proyecto</TableHead>
                  <TableHead>Artículos</TableHead>
                  {perms.canViewCosts && <TableHead className="text-right">Valor</TableHead>}
                  <TableHead className="text-right">Vale PDF</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!filteredMovements.length ? (
                  <TableRow>
                    <TableCell colSpan={perms.canViewCosts ? 6 : 5} className="h-24 text-center text-muted-foreground">
                      Aún no hay movimientos en el Kardex. Emite una Salida, Entrada o Devolución para generar su Vale PDF con QR.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredMovements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">
                        <div className="font-mono font-bold text-primary text-xs">{m.folio}</div>
                        <div className="text-[10px] text-muted-foreground">{fFechaHora.format(m.createdAt)}</div>
                        <div className="text-[10px] text-muted-foreground">Por: {m.userName}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[11px] whitespace-nowrap ${MOVEMENT_META[m.type].badgeClass}`}>
                          {MOVEMENT_META[m.type].label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium">{m.recipientName || "—"}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {m.projectOrOt || "Almacén General"}
                          {m.referenceDoc ? ` · Ref: ${m.referenceDoc}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs max-w-[280px]">
                        {m.items.map((it, idx) => (
                          <div key={idx} className="leading-snug">
                            <b>
                              {m.type === "SALIDA" ? "-" : m.type === "AJUSTE" ? (it.quantity >= 0 ? "+" : "") : "+"}
                              {it.quantity} {it.unidad}
                            </b>{" "}
                            {it.name}{" "}
                            <span className="text-muted-foreground whitespace-nowrap">
                              ({it.stockBefore}→{it.stockAfter})
                            </span>
                            {it.conversionNote && (
                              <span className="block text-[10px] text-blue-600 dark:text-blue-400">
                                Conversión: {it.conversionNote}
                              </span>
                            )}
                          </div>
                        ))}
                      </TableCell>
                      {perms.canViewCosts && (
                        <TableCell className="text-right font-semibold text-xs whitespace-nowrap">
                          ${(m.totalCost ?? 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                        </TableCell>
                      )}
                      <TableCell className="text-right whitespace-nowrap">
                        <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => handleDownloadValePDF(m)}>
                          <FileText className="h-3.5 w-3.5 text-blue-600" /> Vale PDF (QR)
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        )}

        {/* TAB 3: UBICACIONES / RACKS (11 UBI — 100% Almacén Físico) */}
        {canManageUbicaciones && (
          <TabsContent value="ubicaciones" className="space-y-4">
            <UbicacionesManager />
          </TabsContent>
        )}
      </Tabs>

      {/* Modal Alta / Edición de Artículo */}
      <SparePartForm
        isOpen={isFormOpen}
        onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) setSelectedPart(null);
        }}
        onSave={handleSavePart}
        part={selectedPart}
        perms={perms}
      />

      {/* Modal Visor de Fotografía Ampliada */}
      <Dialog open={Boolean(previewPhotoPart)} onOpenChange={(open) => !open && setPreviewPhotoPart(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">{previewPhotoPart?.name}</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              SKU: {previewPhotoPart?.sku}
              {previewPhotoPart?.brand ? ` · ${previewPhotoPart.brand}` : ""}
              {previewPhotoPart?.warehouse ? ` · ${previewPhotoPart.warehouse}` : ""}
              {previewPhotoPart?.location ? ` (${previewPhotoPart.location})` : ""}
            </DialogDescription>
          </DialogHeader>
          {previewPhotoPart?.photoUrl && (
            <div className="rounded-xl overflow-hidden border bg-muted/30 flex items-center justify-center max-h-[65vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhotoPart.photoUrl}
                alt={previewPhotoPart.name}
                className="max-h-[62vh] w-auto object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Movimiento de Inventario (Vale de Salida / Entrada / Devolución / Ajuste) */}
      {movementModalType && (
        <RegistrarMovimientoDialog
          type={movementModalType}
          parts={spareParts}
          preselectedPartId={preselectedPartId}
          userId={user?.uid || ""}
          userName={userData?.displayName || userData?.name || user?.displayName || user?.email || "Usuario"}
          userRoleLabel={perms.label}
          showCosts={perms.canViewCosts}
          onClose={() => {
            setMovementModalType(null);
            setPreselectedPartId(null);
          }}
        />
      )}
    </div>
  );
}

// ─── Modal: Registrar Movimiento y Emitir Vale Oficial PDF ───────────────────
function RegistrarMovimientoDialog({
  type,
  parts,
  preselectedPartId,
  userId,
  userName,
  userRoleLabel,
  showCosts,
  onClose,
}: {
  type: MovementType;
  parts: SparePart[];
  preselectedPartId: string | null;
  userId: string;
  userName: string;
  userRoleLabel: string;
  showCosts: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const meta = MOVEMENT_META[type];

  const [recipientName, setRecipientName] = useState("");
  const [projectOrOt, setProjectOrOt] = useState("");
  const [department, setDepartment] = useState("HVAC");
  const [referenceDoc, setReferenceDoc] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<{ partId: string; quantity: number; inputUnitMode?: "base" | "purchase" }[]>(() => {
    if (!preselectedPartId) return [{ partId: "", quantity: 1, inputUnitMode: "base" }];
    const prePart = parts.find((p) => p.id === preselectedPartId);
    const autoPurchase =
      type === "ENTRADA" &&
      prePart &&
      Number(prePart.conversionFactor ?? 1) > 1 &&
      Boolean(prePart.purchaseUnit);
    return [{ partId: preselectedPartId, quantity: 1, inputUnitMode: autoPurchase ? "purchase" : "base" }];
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const validLines = lines.filter((l) => l.partId);
    if (!validLines.length) {
      toast({ title: "Falta artículo", description: "Selecciona al menos una refacción.", variant: "destructive" });
      return;
    }
    if (type === "SALIDA" && !recipientName.trim()) {
      toast({
        title: "Falta quien recibe",
        description: "Para emitir un Vale de Salida debes indicar el Técnico o Ingeniero que recibe el material.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const mov = await registrarMovimientoInventario({
        type,
        userId,
        userName,
        userRoleLabel,
        recipientName,
        projectOrOt,
        department,
        referenceDoc,
        notes,
        items: validLines,
      });

      const docPdf = await generarValeMovimientoPDFDoc(mov, showCosts);
      docPdf.save(`${mov.folio}.pdf`);

      const lowStockItems = mov.items.filter((it) => it.lowStockAlert);
      toast({
        title: `${meta.label} registrado — ${mov.folio}`,
        description: lowStockItems.length
          ? `⚠️ ALERTA DE POCO STOCK: ${lowStockItems.map((i) => `${i.name} (quedaron ${i.stockAfter} ${i.unidad})`).join(", ")}. Se recomienda reponer.`
          : "Existencias actualizadas en Kardex y Vale oficial PDF con código QR descargado.",
      });
      onClose();
    } catch (err) {
      toast({
        title: "No se pudo registrar el movimiento",
        description: (err as Error).message,
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{meta.docTitle}</DialogTitle>
          <DialogDescription>
            Al guardar, las existencias se actualizan automáticamente en Firestore, se registra en el Kardex y se descarga el Vale PDF oficial con código QR y firmas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">
                {type === "ENTRADA" ? "Proveedor / Quien entrega" : "Técnico / Ingeniero que recibe *"}
              </Label>
              <Input
                placeholder={type === "ENTRADA" ? "Ej. Proveedor o Compras" : "Ej. Ing. Carlos Mendoza"}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Proyecto / Obra / Folio OT</Label>
              <Input
                placeholder="Ej. OT-0045 o Uso Interno"
                value={projectOrOt}
                onChange={(e) => setProjectOrOt(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Área / Departamento</Label>
              <Input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="HVAC / Eléctrico / Obra" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Documento Referencia (OC / Factura / Solicitud WEB)</Label>
              <Input
                className="font-mono"
                placeholder="Ej. WEB-2026-00005 / OC-2026-0199"
                value={referenceDoc}
                onChange={(e) => setReferenceDoc(e.target.value)}
              />
            </div>
          </div>

          {/* Partidas del Vale */}
          <div className="space-y-2 border rounded-lg p-3 bg-muted/20">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold uppercase tracking-wide">Artículos del Movimiento</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs gap-1"
                onClick={() => setLines((prev) => [...prev, { partId: "", quantity: 1, inputUnitMode: "base" }])}
              >
                <PlusCircle className="h-3.5 w-3.5" /> Agregar línea
              </Button>
            </div>

            {lines.map((line, idx) => {
              const part = parts.find((p) => p.id === line.partId);
              const hasConversion =
                type === "ENTRADA" &&
                part &&
                Number(part.conversionFactor ?? 1) > 1 &&
                Boolean(part.purchaseUnit);
              const factor = Math.max(1, Number(part?.conversionFactor ?? 1));
              const isPurchaseMode = hasConversion && line.inputUnitMode === "purchase";
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[200px] space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Refacción / Artículo</Label>
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                        value={line.partId}
                        onChange={(e) => {
                          const nextPart = parts.find((p) => p.id === e.target.value);
                          const autoPurchase =
                            type === "ENTRADA" &&
                            nextPart &&
                            Number(nextPart.conversionFactor ?? 1) > 1 &&
                            Boolean(nextPart.purchaseUnit);
                          setLines((prev) =>
                            prev.map((x, j) =>
                              j === idx
                                ? { ...x, partId: e.target.value, inputUnitMode: autoPurchase ? "purchase" : "base" }
                                : x
                            )
                          );
                        }}
                      >
                        <option value="">Seleccionar artículo…</option>
                        {parts.map((p) => (
                          <option key={p.id} value={p.id}>
                            [{p.sku}] {p.name} ({p.brand}) — Disp: {p.stock} {p.unidad}
                          </option>
                        ))}
                      </select>
                    </div>
                    {hasConversion && part && (
                      <div className="w-36 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Ingresar por</Label>
                        <select
                          className="flex h-9 w-full rounded-md border border-blue-300 bg-blue-50/40 dark:bg-blue-950/30 px-2 text-xs font-medium"
                          value={line.inputUnitMode || "base"}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((x, j) =>
                                j === idx ? { ...x, inputUnitMode: e.target.value as "base" | "purchase" } : x
                              )
                            )
                          }
                        >
                          <option value="purchase">
                            {part.purchaseUnit} (×{factor} {part.unidad})
                          </option>
                          <option value="base">{part.unidad} (directo)</option>
                        </select>
                      </div>
                    )}
                    <div className="w-24 space-y-1">
                      <Label className="text-[11px] text-muted-foreground">
                        {type === "AJUSTE" ? "Conteo Real" : "Cantidad"}
                      </Label>
                      <Input
                        type="number"
                        min={type === "AJUSTE" ? 0 : 1}
                        max={type === "SALIDA" && part ? part.stock : undefined}
                        className="h-9 text-xs"
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x, j) => (j === idx ? { ...x, quantity: Number(e.target.value) } : x))
                          )
                        }
                      />
                    </div>
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-destructive"
                        onClick={() => setLines((prev) => prev.filter((_, j) => j !== idx))}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  {isPurchaseMode && part && (
                    <p className="text-[11px] text-blue-700 dark:text-blue-400 pl-1">
                      Conversión automática: <b>{line.quantity} {part.purchaseUnit}</b> × {factor} ={" "}
                      <b>{line.quantity * factor} {part.unidad}</b> entrarán al almacén.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Observaciones / Motivo</Label>
            <Textarea
              rows={2}
              placeholder="Ej. Material entregado para mantenimiento de equipo Chiller en sitio..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={submitting} className="gap-1.5">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            Guardar y Descargar Vale PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Formulario de Alta / Edición de Refacción ───────────────────────────────
function SparePartForm({
  isOpen,
  onOpenChange,
  onSave,
  part,
  perms,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (data: Omit<SparePart, "id">) => Promise<void>;
  part: SparePart | null;
  perms: InventoryPermissions;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const { toast } = useToast();
  const form = useForm<SparePart>({
    resolver: zodResolver(sparePartSchema),
    defaultValues: {
      name: "",
      brand: "",
      model: "",
      sku: "",
      barcode: "",
      itemType: "Consumible / Refacción",
      serialOrLot: "",
      expirationDate: "",
      condition: "Nuevo",
      price: 0,
      description: "",
      stock: 0,
      stockMin: 0,
      stockMax: 0,
      unidad: "PZA",
      purchaseUnit: "",
      conversionFactor: 1,
      warehouse: "Almacén Central",
      location: "",
      category: "",
      supplierName: "",
      status: "Activo",
      photoUrl: "",
    },
  });

  useEffect(() => {
    if (isOpen) {
      form.reset(
        part
          ? {
              ...part,
              model: part.model ?? "",
              barcode: part.barcode ?? "",
              itemType: part.itemType ?? "Consumible / Refacción",
              serialOrLot: part.serialOrLot ?? "",
              expirationDate: part.expirationDate ?? "",
              condition: part.condition ?? "Nuevo",
              stockMax: part.stockMax ?? 0,
              unidad: part.unidad ?? "PZA",
              purchaseUnit: part.purchaseUnit ?? "",
              conversionFactor: Math.max(1, Number(part.conversionFactor ?? 1)),
              warehouse: part.warehouse ?? "Almacén Central",
              location: part.location ?? "",
              category: part.category ?? "",
              supplierName: part.supplierName ?? "",
              status: part.status ?? "Activo",
              photoUrl: part.photoUrl ?? "",
              codigoCorporativo: part.codigoCorporativo ?? "",
              claveNumerica: part.claveNumerica ?? "",
              prefijoCorporativo: part.prefijoCorporativo ?? inferirPrefijoAlmacen(part.itemType),
              empresa: part.empresa ?? "LBF",
            }
          : {
              name: "",
              brand: "",
              model: "",
              sku: "",
              barcode: "",
              itemType: "Consumible / Refacción",
              serialOrLot: "",
              expirationDate: "",
              condition: "Nuevo",
              price: 0,
              description: "",
              stock: 0,
              stockMin: 0,
              stockMax: 0,
              unidad: "PZA",
              purchaseUnit: "",
              conversionFactor: 1,
              warehouse: "Almacén Central",
              location: "",
              category: "",
              supplierName: "",
              status: "Activo",
              photoUrl: "",
              codigoCorporativo: "",
              claveNumerica: "",
              prefijoCorporativo: "MAT",
              empresa: "LBF",
            }
      );
    }
  }, [part, isOpen, form]);

  const currentPhoto = form.watch("photoUrl");

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsProcessingPhoto(true);
    try {
      const downloadUrl = await uploadCompressedPhotoToStorage(file, "inventario", 1024, 0.82);
      form.setValue("photoUrl", downloadUrl, { shouldDirty: true });
      toast({ title: "Fotografía subida a Storage", description: "La imagen fue optimizada y guardada en Firebase Storage." });
    } catch (err) {
      toast({ title: "Error al subir foto", description: (err as Error).message, variant: "destructive" });
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const onSubmit = async (data: SparePart) => {
    setIsSubmitting(true);
    const { id, ...partData } = data;
    await onSave(partData);
    setIsSubmitting(false);
  };

  const lockFullFields = !perms.canCreateOrEditAll;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {part
              ? lockFullFields
                ? "Editar Datos Operativos (Coordinador)"
                : "Editar Artículo del Almacén"
              : "Registrar Nuevo Artículo"}
          </DialogTitle>
          <DialogDescription>
            {lockFullFields
              ? "Como Coordinador puedes actualizar almacén, ubicación, stock mínimo/máximo, proveedor y notas. Los costos están restringidos al Encargado."
              : "Completa los datos técnicos, de ubicación, control de stock y costo unitario."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {/* Fotografía del Artículo */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border bg-muted/25 p-3.5">
              <div className="h-24 w-24 shrink-0 rounded-xl border bg-background overflow-hidden flex items-center justify-center">
                {currentPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={currentPhoto} alt="Vista previa" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-muted-foreground/60">
                    <ImageIcon className="h-7 w-7" />
                    <span className="text-[10px]">Sin foto</span>
                  </div>
                )}
              </div>
              <div className="space-y-1.5 flex-1">
                <p className="text-sm font-semibold">Fotografía del Artículo</p>
                <p className="text-xs text-muted-foreground">
                  Sube una foto o tómala desde el celular para identificar el artículo en almacén (se comprime automáticamente).
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted transition">
                    {isProcessingPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-primary" />
                    )}
                    {currentPhoto ? "Cambiar Foto" : "Subir / Tomar Foto"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handlePhotoChange}
                      disabled={isProcessingPhoto}
                    />
                  </label>
                  {currentPhoto && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-destructive hover:text-destructive gap-1"
                      onClick={() => form.setValue("photoUrl", "", { shouldDirty: true })}
                    >
                      <X className="h-3.5 w-3.5" /> Quitar foto
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Estándar Corporativo de Identificación (v0.1 · Gerencia de Compras) */}
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                    Codificación Corporativa v0.1 (MAT / HER / EQP / ACT)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {form.watch("codigoCorporativo")
                      ? `Identidad inmutable: ${form.watch("codigoCorporativo")} · Clave numérica: ${form.watch("claveNumerica") || "—"}`
                      : "Al guardar se asignará un código corporativo único no reutilizable y su clave numérica de 7 dígitos."}
                  </p>
                </div>
                {(form.watch("codigoCorporativo") || form.watch("sku")) && (
                  <Code128Barcode value={form.watch("codigoCorporativo") || form.watch("sku") || "MAT-00001"} height={28} />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="empresa"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Empresa (atributo independiente)</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value || "LBF"} disabled={lockFullFields}>
                        <FormControl>
                          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="LBF">LBF — LEBAREF</SelectItem>
                          <SelectItem value="CLF">CLF</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="prefijoCorporativo"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Familia Corporativa</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value || "MAT"} disabled={lockFullFields || Boolean(part?.codigoCorporativo)}>
                        <FormControl>
                          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="MAT">05 · MAT — Materiales y artículos</SelectItem>
                          <SelectItem value="HER">03 · HER — Herramientas</SelectItem>
                          <SelectItem value="EQP">04 · EQP — Equipos informáticos y técnicos</SelectItem>
                          <SelectItem value="ACT">06 · ACT — Otros activos fijos</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>Nombre del Artículo *</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. Compresor Scroll 5 TR R-410A" disabled={lockFullFields} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="brand"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Marca *</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. Copeland" disabled={lockFullFields} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="model"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Modelo / No. Parte</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. ZP61K5E-TF5" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sku"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>SKU *</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. COMP-COP-5TR" className="font-mono" disabled={lockFullFields} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="barcode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Código de Barras / PRD Local</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. PRD-0123 o EAN" className="font-mono" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="itemType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tipo de Inventario / Control</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || "Consumible / Refacción"}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {ITEM_TYPES.map((t) => (
                          <SelectItem key={t} value={t}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="condition"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Condición Física</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || "Nuevo"}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="Nuevo">Nuevo</SelectItem>
                        <SelectItem value="Usado - Buen Estado">Usado - Buen Estado</SelectItem>
                        <SelectItem value="En Mantenimiento">En Mantenimiento</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="serialOrLot"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Número de Serie o Lote (Opcional)</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. SN-88412 o LOTE-2026A" className="font-mono" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="expirationDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Fecha de Caducidad / Garantía (Opcional)</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Categoría</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || ""} disabled={lockFullFields}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccionar..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CATEGORIES.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="unidad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Unidad de Salida / Almacén</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || "PZA"} disabled={lockFullFields}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {UNIDADES.map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Conversión de Unidades (Ej. Compra en CAJA → Sale en PZA) */}
            <div className="rounded-xl border border-blue-200/80 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-3 space-y-2">
              <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                Conversión de Compra a Salida (Opcional — ej. se compra por CAJA, sale por PZA)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="purchaseUnit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">Unidad de Compra</FormLabel>
                      <Select
                        onValueChange={(v) => field.onChange(v === "__NONE__" ? "" : v)}
                        value={field.value || "__NONE__"}
                        disabled={lockFullFields}
                      >
                        <FormControl>
                          <SelectTrigger className="h-9 bg-background">
                            <SelectValue placeholder="Misma unidad (sin conversión)" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__NONE__">Misma unidad (sin conversión)</SelectItem>
                          {UNIDADES.map((u) => (
                            <SelectItem key={u} value={u}>
                              {u}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="conversionFactor"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">
                        Cantidad de {form.watch("unidad") || "PZA"} por cada {form.watch("purchaseUnit") || "unidad de compra"}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min="1"
                          className="h-9 bg-background"
                          disabled={lockFullFields || !form.watch("purchaseUnit")}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              {form.watch("purchaseUnit") && Number(form.watch("conversionFactor") || 1) > 1 && (
                <p className="text-[11px] text-blue-700 dark:text-blue-300">
                  Equivalencia activa: al registrar una Entrada de <b>1 {form.watch("purchaseUnit")}</b>, el almacén sumará automáticamente{" "}
                  <b>{form.watch("conversionFactor")} {form.watch("unidad") || "PZA"}</b> y saldrá por <b>{form.watch("unidad") || "PZA"}</b>.
                </p>
              )}
            </div>

            {/* Ubicación y Stock */}
            <div className="border-t pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="warehouse"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Almacén / Bodega</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || "Almacén Central"}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {WAREHOUSES.map((w) => (
                          <SelectItem key={w} value={w}>
                            {w}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ubicación exacta (Pasillo / Anaquel)</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. Pasillo A · Estante 3 · Nivel 2" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <FormField
                control={form.control}
                name="stock"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Existencia Inicial</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" disabled={Boolean(part) || lockFullFields} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="stockMin"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Stock Mínimo (Alerta)</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="stockMax"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Stock Máximo</FormLabel>
                    <FormControl>
                      <Input type="number" min="0" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t pt-3">
              {perms.canViewCosts && (
                <FormField
                  control={form.control}
                  name="price"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Costo / Precio Unitario (MXN)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.01" min="0" disabled={lockFullFields} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              <FormField
                control={form.control}
                name="supplierName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Proveedor Habitual</FormLabel>
                    <FormControl>
                      <Input placeholder="Ej. Refrigeración Industrial del Sureste" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Especificaciones / Descripción *</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Detalles técnicos, compatibilidad, observaciones..." {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="pt-2">
              <DialogClose asChild>
                <Button type="button" variant="ghost">
                  Cancelar
                </Button>
              </DialogClose>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar Artículo
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
