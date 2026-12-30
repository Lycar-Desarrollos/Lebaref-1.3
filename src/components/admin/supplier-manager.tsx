"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import * as XLSX from "xlsx";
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
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useState, useMemo, useEffect, useCallback } from "react";
import { Loader2, PlusCircle, MoreHorizontal, Edit, Trash2, Download, Building2, CreditCard, Landmark } from "lucide-react";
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
  DialogFooter,
  DialogClose,
  DialogDescription,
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
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { Switch } from "@/components/ui/switch";
import { reservarSiguienteCodigoCorporativo } from "@/lib/codificacion-corporativa";
import { Code128Barcode } from "@/components/ui/code128-barcode";

export const CATEGORIAS_PROVEEDOR = [
  "HVAC / Refrigeración",
  "Eléctrico",
  "Ferretería / Obra Civil",
  "Herramienta / EPP",
  "Automotriz / Flotilla",
  "TI / Redes / CCTV",
  "Servicios / Subcontratos",
  "Papelería / Oficina",
  "General",
];

const REGIMENES_FISCALES = [
  { codigo: "601", label: "601 - General de Ley Personas Morales" },
  { codigo: "612", label: "612 - Personas Físicas Act. Empresarial" },
  { codigo: "626", label: "626 - RESICO" },
  { codigo: "603", label: "603 - Personas Morales sin Fines de Lucro" },
];

const supplierSchema = z
  .object({
    id: z.string().optional(),
    codigoCorporativo: z.string().optional(),
    claveNumerica: z.string().optional(),
    empresa: z.enum(["LBF", "CLF", "AMBAS"]).optional(),
    name: z.string().min(2, { message: "La razón social o nombre es requerido." }),
    commercialName: z.string().optional(),
    category: z.string().optional(),
    status: z.enum(["ACTIVO", "INACTIVO", "SUSPENDIDO"]).optional(),
    contactPerson: z.string().optional(),
    phone: z.string().min(10, { message: "El teléfono debe tener al menos 10 dígitos." }),
    email: z.string().email({ message: "Correo electrónico inválido." }).optional().or(z.literal("")),
    billingEmail: z.string().email({ message: "Correo de facturación inválido." }).optional().or(z.literal("")),
    address: z.string().optional(),
    rfc: z.string().optional(),
    taxRegime: z.string().optional(),
    usoCfdi: z.string().optional(),
    givesCredit: z.boolean().default(false),
    creditTime: z.string().optional(),
    deliveryDays: z.string().optional(),
    bankName: z.string().optional(),
    bankAccount: z.string().optional(),
    clabe: z.string().optional(),
    beneficiary: z.string().optional(),
    notes: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.givesCredit && (!data.creditTime || data.creditTime.trim() === "")) {
        return false;
      }
      return true;
    },
    {
      message: "Los días de crédito son requeridos si se ofrece crédito.",
      path: ["creditTime"],
    }
  );

export type Supplier = z.infer<typeof supplierSchema> & { id: string; createdAt: any };

const ESTATUS_SUP_CLS: Record<string, string> = {
  ACTIVO: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300",
  INACTIVO: "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300",
  SUSPENDIDO: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300",
};

export function SupplierManager() {
  const { user, isLoading: authIsLoading } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [filter, setFilter] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("TODAS");
  const { toast } = useToast();

  useEffect(() => {
    if (authIsLoading) return;
    if (!user) {
      setIsLoading(false);
      setSuppliers([]);
      return;
    }

    setIsLoading(true);
    const suppliersQuery = collection(db, "suppliers");
    const unsubscribe = onSnapshot(
      suppliersQuery,
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Supplier));
        setSuppliers(data.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)));
        setIsLoading(false);
      },
      () => {
        errorEmitter.emit("permission-error", new FirestorePermissionError({ path: "suppliers", operation: "list" }));
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, authIsLoading, toast]);

  const handleSaveSupplier = useCallback(
    async (data: Omit<Supplier, "id" | "createdAt">) => {
      const cleanData: Record<string, any> = {};
      Object.entries(data).forEach(([k, v]) => {
        if (v !== undefined) cleanData[k] = v;
      });
      if (selectedSupplier?.id) {
        const supplierDoc = doc(db, "suppliers", selectedSupplier.id);
        // Preservar identidad corporativa inmutable si ya existía
        if (selectedSupplier.codigoCorporativo) cleanData.codigoCorporativo = selectedSupplier.codigoCorporativo;
        if (selectedSupplier.claveNumerica) cleanData.claveNumerica = selectedSupplier.claveNumerica;
        try {
          await updateDoc(supplierDoc, cleanData);
          toast({ title: "Proveedor Actualizado", description: "La información del proveedor ha sido actualizada." });
        } catch {
          errorEmitter.emit(
            "permission-error",
            new FirestorePermissionError({ path: supplierDoc.path, operation: "update", requestResourceData: cleanData })
          );
        }
      } else {
        const suppliersCollection = collection(db, "suppliers");
        try {
          const maxExist = suppliers.reduce((m, s) => {
            const match = /(\d+)$/.exec(s.codigoCorporativo || "");
            return match ? Math.max(m, parseInt(match[1], 10)) : m;
          }, 0);
          const reserva = await reservarSiguienteCodigoCorporativo(db, "PRV", {
            empresa: cleanData.empresa === "CLF" ? "CLF" : "LBF",
            minimoExistente: Math.max(maxExist, suppliers.length),
          });
          const supplierData = {
            ...cleanData,
            codigoCorporativo: reserva.codigoCorporativo,
            claveNumerica: reserva.claveNumerica,
            createdAt: serverTimestamp(),
          };
          await addDoc(suppliersCollection, supplierData);
          toast({
            title: "Proveedor Creado",
            description: `${reserva.codigoCorporativo} (${reserva.claveNumerica}) añadido al catálogo.`,
          });
        } catch {
          errorEmitter.emit(
            "permission-error",
            new FirestorePermissionError({ path: suppliersCollection.path, operation: "create", requestResourceData: cleanData })
          );
        }
      }
      setIsFormOpen(false);
      setSelectedSupplier(null);
    },
    [selectedSupplier, suppliers, toast]
  );

  const handleDeleteSupplier = useCallback(
    async (id: string) => {
      const supplierDoc = doc(db, "suppliers", id);
      try {
        await deleteDoc(supplierDoc);
        toast({ title: "Proveedor Eliminado", variant: "destructive" });
      } catch {
        errorEmitter.emit("permission-error", new FirestorePermissionError({ path: supplierDoc.path, operation: "delete" }));
      }
    },
    [toast]
  );

  const suppliersFiltrados = useMemo(
    () => suppliers.filter((s) => filtroCategoria === "TODAS" || (s.category || "General") === filtroCategoria),
    [suppliers, filtroCategoria]
  );

  const kpis = useMemo(() => {
    const conCredito = suppliers.filter((s) => s.creditTime && s.creditTime.toLowerCase() !== "contado").length;
    const conClabe = suppliers.filter((s) => Boolean((s.clabe || "").trim())).length;
    return { total: suppliers.length, conCredito, conClabe };
  }, [suppliers]);

  function exportarExcel() {
    const rows = suppliersFiltrados.map((s) => ({
      Codigo_Corporativo: s.codigoCorporativo || "",
      Clave_Numerica: s.claveNumerica || "",
      Empresa: s.empresa || "LBF",
      Razon_Social: s.name,
      Nombre_Comercial: s.commercialName || "",
      Giro_Categoria: s.category || "General",
      Estatus: s.status || "ACTIVO",
      RFC: s.rfc || "",
      Regimen_Fiscal: s.taxRegime || "",
      Contacto: s.contactPerson || "",
      Telefono: s.phone,
      Correo_Ventas: s.email || "",
      Correo_Facturacion: s.billingEmail || "",
      Condiciones: s.creditTime || "Contado",
      Tiempo_Entrega: s.deliveryDays || "",
      Banco: s.bankName || "",
      Cuenta: s.bankAccount || "",
      CLABE: s.clabe || "",
      Beneficiario: s.beneficiary || "",
      Direccion: s.address || "",
      Notas: s.notes || "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Proveedores");
    XLSX.writeFile(wb, `Proveedores_LEBAREF_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const columns: ColumnDef<Supplier>[] = useMemo(
    () => [
      {
        accessorKey: "name",
        header: "Proveedor",
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                {s.codigoCorporativo && (
                  <span className="font-mono text-[10.5px] font-bold text-primary">
                    {s.codigoCorporativo}
                  </span>
                )}
                <span className="font-semibold text-xs">{s.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                {s.claveNumerica && <span className="font-mono text-[10px] text-muted-foreground">{s.claveNumerica}</span>}
                {s.empresa && <Badge variant="outline" className="text-[9px] px-1 py-0">{s.empresa}</Badge>}
                {s.commercialName && <span className="text-[10.5px] text-muted-foreground">{s.commercialName}</span>}
                <Badge variant="outline" className="text-[9.5px] px-1.5 py-0">
                  {s.category || "General"}
                </Badge>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "contactPerson",
        header: "Contacto",
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="text-xs">
              <div>{s.contactPerson || "—"}</div>
              <div className="text-[10.5px] text-muted-foreground">{s.phone}</div>
            </div>
          );
        },
      },
      {
        accessorKey: "rfc",
        header: "RFC / Correo",
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="text-xs">
              <div className="font-mono text-[11px]">{s.rfc || "—"}</div>
              <div className="text-[10.5px] text-muted-foreground truncate max-w-[190px]">{s.email || s.billingEmail || "—"}</div>
            </div>
          );
        },
      },
      {
        accessorKey: "creditTime",
        header: "Crédito / Banco",
        cell: ({ row }) => {
          const s = row.original;
          const esCred = s.creditTime && s.creditTime.toLowerCase() !== "contado";
          return (
            <div className="text-xs space-y-0.5">
              <Badge variant="outline" className={esCred ? "border-sky-300 text-sky-700 dark:text-sky-300 text-[10px]" : "text-[10px]"}>
                {esCred ? `Crédito ${s.creditTime}` : "Contado"}
              </Badge>
              {s.bankName && (
                <div className="text-[10px] text-muted-foreground">
                  {s.bankName}{s.clabe ? ` · *${s.clabe.slice(-4)}` : ""}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Estatus",
        cell: ({ row }) => {
          const st = row.original.status || "ACTIVO";
          return (
            <Badge variant="outline" className={`text-[10px] ${ESTATUS_SUP_CLS[st] || ""}`}>
              {st}
            </Badge>
          );
        },
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const supplier = row.original;
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 w-8 p-0">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => { setSelectedSupplier(supplier); setIsFormOpen(true); }}>
                  <Edit className="mr-2 h-4 w-4" /> Editar expediente
                </DropdownMenuItem>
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
                      <AlertDialogDescription>Esta acción eliminará el proveedor permanentemente.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDeleteSupplier(supplier.id)} className="bg-destructive hover:bg-destructive/90">
                        Eliminar
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ],
    [handleDeleteSupplier]
  );

  const table = useReactTable({
    data: suppliersFiltrados,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
    state: { globalFilter: filter },
    onGlobalFilterChange: setFilter,
  });

  if (isLoading && authIsLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border bg-muted/40 p-3 flex items-center gap-3">
          <Building2 className="h-5 w-5 text-primary shrink-0" />
          <div>
            <div className="text-[11px] font-semibold text-muted-foreground">Total Proveedores</div>
            <div className="text-xl font-bold">{kpis.total}</div>
          </div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 dark:border-sky-900 dark:bg-sky-950/20 p-3 flex items-center gap-3">
          <CreditCard className="h-5 w-5 text-sky-700 dark:text-sky-300 shrink-0" />
          <div>
            <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">Con Crédito Activo</div>
            <div className="text-xl font-bold text-sky-900 dark:text-sky-100">{kpis.conCredito}</div>
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20 p-3 flex items-center gap-3">
          <Landmark className="h-5 w-5 text-emerald-700 dark:text-emerald-300 shrink-0" />
          <div>
            <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Con CLABE Registrada</div>
            <div className="text-xl font-bold text-emerald-900 dark:text-emerald-100">{kpis.conClabe}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <Input
            placeholder="Buscar por nombre, teléfono, RFC o banco…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full sm:max-w-sm h-9 text-xs"
          />
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            value={filtroCategoria}
            onChange={(e) => setFiltroCategoria(e.target.value)}
          >
            <option value="TODAS">Todos los giros</option>
            {CATEGORIAS_PROVEEDOR.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={!suppliersFiltrados.length} onClick={exportarExcel}>
            <Download className="h-4 w-4" /> Exportar Excel
          </Button>
          <Button size="sm" className="h-9" onClick={() => { setSelectedSupplier(null); setIsFormOpen(true); }}>
            <PlusCircle className="mr-2 h-4 w-4" /> Agregar Proveedor
          </Button>
        </div>
      </div>

      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  No hay proveedores. Empieza agregando uno.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-end space-x-2 py-2">
        <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
          Anterior
        </Button>
        <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
          Siguiente
        </Button>
      </div>

      <SupplierFormDialog
        isOpen={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSave={handleSaveSupplier}
        supplier={selectedSupplier}
      />
    </div>
  );
}

interface SupplierFormDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (data: Omit<Supplier, "id" | "createdAt">) => void;
  supplier: Supplier | null;
}

const emptyDefaults = {
  codigoCorporativo: "",
  claveNumerica: "",
  empresa: "LBF" as const,
  name: "",
  commercialName: "",
  category: "General",
  status: "ACTIVO" as const,
  contactPerson: "",
  phone: "",
  email: "",
  billingEmail: "",
  address: "",
  rfc: "",
  taxRegime: "601",
  usoCfdi: "G03",
  givesCredit: false,
  creditTime: "",
  deliveryDays: "",
  bankName: "",
  bankAccount: "",
  clabe: "",
  beneficiary: "",
  notes: "",
};

function SupplierFormDialog({ isOpen, onOpenChange, onSave, supplier }: SupplierFormDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useForm<z.infer<typeof supplierSchema>>({
    resolver: zodResolver(supplierSchema),
    defaultValues: emptyDefaults,
  });

  const givesCredit = form.watch("givesCredit");

  useEffect(() => {
    if (isOpen) {
      if (supplier) {
        const hasCredit = supplier.creditTime?.toLowerCase() !== "contado" && !!supplier.creditTime;
        form.reset({
          ...emptyDefaults,
          ...supplier,
          givesCredit: hasCredit,
          creditTime: hasCredit ? supplier.creditTime : "",
          category: supplier.category || "General",
          status: supplier.status || "ACTIVO",
        });
      } else {
        form.reset(emptyDefaults);
      }
    }
  }, [supplier, isOpen, form]);

  const handleSubmit = async (data: z.infer<typeof supplierSchema>) => {
    setIsSubmitting(true);
    const { givesCredit, ...saveData } = data;
    if (!givesCredit) {
      saveData.creditTime = "Contado";
    }
    if (saveData.rfc) saveData.rfc = saveData.rfc.toUpperCase();
    await onSave(saveData as any);
    setIsSubmitting(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl p-0">
        <DialogHeader className="p-6 pb-0">
          <DialogTitle>{supplier ? "Editar Expediente de Proveedor" : "Alta de Nuevo Proveedor"}</DialogTitle>
          <DialogDescription>
            Captura datos fiscales, contacto comercial, condiciones de crédito y cuenta bancaria para transferencias.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col">
            <div className="px-6 py-4 space-y-4 max-h-[calc(82vh-140px)] overflow-y-auto">
              {/* Sección 1: Datos Generales y Fiscales */}
              <div className="rounded-lg border p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">1. Datos Generales y Fiscales (Familia 08 · PRV)</h3>
                    <p className="text-[11px] text-muted-foreground">
                      {supplier?.codigoCorporativo
                        ? `Identidad inmutable: ${supplier.codigoCorporativo} · Clave numérica: ${supplier.claveNumerica || "—"}`
                        : "Al crear el proveedor se asignará automáticamente PRV-NNNNN y clave 08NNNNN (no reutilizable)."}
                    </p>
                  </div>
                  {supplier?.codigoCorporativo && (
                    <Code128Barcode value={supplier.codigoCorporativo} height={26} />
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField control={form.control} name="empresa" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Empresa (atributo)</FormLabel>
                      <FormControl>
                        <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" {...field} value={field.value || "LBF"}>
                          <option value="LBF">LBF — LEBAREF</option>
                          <option value="CLF">CLF</option>
                          <option value="AMBAS">Ambas (LBF / CLF)</option>
                        </select>
                      </FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="name" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="text-xs font-semibold">Razón Social / Nombre *</FormLabel>
                      <FormControl><Input placeholder="Ej. Proveedora Industrial del Sureste S.A. de C.V." {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="status" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Estatus</FormLabel>
                      <FormControl>
                        <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" {...field} value={field.value || "ACTIVO"}>
                          <option value="ACTIVO">Activo</option>
                          <option value="INACTIVO">Inactivo</option>
                          <option value="SUSPENDIDO">Suspendido</option>
                        </select>
                      </FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="commercialName" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Nombre Comercial</FormLabel>
                      <FormControl><Input placeholder="Marca o sucursal" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="category" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Giro / Categoría</FormLabel>
                      <FormControl>
                        <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" {...field} value={field.value || "General"}>
                          {CATEGORIAS_PROVEEDOR.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                      </FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="rfc" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">RFC</FormLabel>
                      <FormControl><Input className="font-mono uppercase" placeholder="XAXX010101000" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="taxRegime" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="text-xs font-semibold">Régimen Fiscal SAT</FormLabel>
                      <FormControl>
                        <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" {...field} value={field.value || "601"}>
                          {REGIMENES_FISCALES.map((r) => <option key={r.codigo} value={r.codigo}>{r.label}</option>)}
                        </select>
                      </FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="usoCfdi" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Uso CFDI Habitual</FormLabel>
                      <FormControl><Input className="font-mono uppercase" placeholder="G03" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="address" render={({ field }) => (
                    <FormItem className="sm:col-span-3">
                      <FormLabel className="text-xs font-semibold">Dirección Fiscal / Entrega</FormLabel>
                      <FormControl><Input placeholder="Calle, número, colonia, CP, ciudad" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                </div>
              </div>

              {/* Sección 2: Contacto Comercial */}
              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="text-sm font-semibold">2. Contacto Comercial y Facturación</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField control={form.control} name="contactPerson" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Persona de Contacto / Ejecutivo</FormLabel>
                      <FormControl><Input placeholder="Nombre del contacto principal" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="phone" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Teléfono / WhatsApp *</FormLabel>
                      <FormControl><Input placeholder="10 dígitos" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="email" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Correo Ventas / Cotizaciones</FormLabel>
                      <FormControl><Input type="email" placeholder="ventas@proveedor.com" {...field} value={field.value || ""} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="billingEmail" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Correo Facturación / CxP</FormLabel>
                      <FormControl><Input type="email" placeholder="facturacion@proveedor.com" {...field} value={field.value || ""} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
              </div>

              {/* Sección 3: Crédito y Datos Bancarios */}
              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="text-sm font-semibold">3. Condiciones de Crédito y Datos Bancarios</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <FormField control={form.control} name="givesCredit" render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border px-3 h-10">
                      <FormLabel className="m-0 text-xs font-semibold">¿Ofrece Crédito?</FormLabel>
                      <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                    </FormItem>
                  )} />
                  {givesCredit && (
                    <FormField control={form.control} name="creditTime" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-semibold">Días de Crédito</FormLabel>
                        <FormControl><Input placeholder="Ej: 30" {...field} value={field.value || ""} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  )}
                  <FormField control={form.control} name="deliveryDays" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Tiempo Entrega Promedio</FormLabel>
                      <FormControl><Input placeholder="Ej: 24 - 48 hrs" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <FormField control={form.control} name="bankName" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">Banco</FormLabel>
                      <FormControl><Input placeholder="Banorte / BBVA / Santander" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="bankAccount" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-semibold">No. de Cuenta</FormLabel>
                      <FormControl><Input className="font-mono" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="clabe" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="text-xs font-semibold">CLABE Interbancaria (18 dígitos)</FormLabel>
                      <FormControl><Input className="font-mono" maxLength={18} placeholder="000000000000000000" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="beneficiary" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="text-xs font-semibold">Beneficiario</FormLabel>
                      <FormControl><Input placeholder="Nombre titular de la cuenta" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="notes" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel className="text-xs font-semibold">Notas internas</FormLabel>
                      <FormControl><Textarea rows={1} placeholder="Observaciones comerciales…" {...field} value={field.value || ""} /></FormControl>
                    </FormItem>
                  )} />
                </div>
              </div>
            </div>

            <DialogFooter className="p-6 bg-muted/30 border-t flex items-center justify-end gap-2">
              <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {supplier ? "Guardar Cambios" : "Crear Proveedor"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
