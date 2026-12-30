

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFieldArray } from "react-hook-form";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useState, useMemo } from "react";
import { Loader2, PlusCircle, Trash2, Check, ChevronsUpDown, Eye } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { GeneralDocumentToolbar, getTextAlignClass, getFontStyleClass, type ActiveTextFieldTarget } from "@/components/ui/document-text-toolbar";
import { PdfPreviewDialog } from "@/components/ui/pdf-preview-dialog";
import { formatStandardDocumentText, type PdfTextAlign, type PdfFontStyle } from "@/lib/pdf-text-utils";
import { generatePurchaseOrderPDFDoc, type PurchaseOrder } from "@/components/admin/purchase-order-manager";
import { useToast } from "@/hooks/use-toast";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Command, CommandInput, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { Separator } from "../ui/separator";
import { Supplier } from "../admin/supplier-manager";
import { SparePart } from "../admin/spare-parts-manager";
import type { Quote } from "@/components/admin/quote-manager";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import type { User } from "firebase/auth";


const poItemSchema = z.object({
  description: z.string().min(1, "La descripción es requerida."),
  unit: z.string().optional(),
  quantity: z.coerce.number().min(1, "La cantidad debe ser al menos 1."),
  price: z.coerce.number().min(0, "El precio no puede ser negativo."),
  textAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  fontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
});

const poFormSchema = z.object({
  supplierId: z.string().optional(),
  supplierName: z.string().min(1, "Debe seleccionar un proveedor."),
  supplierDetails: z.string().min(1, "Los detalles del proveedor son requeridos."),
  billToDetails: z.string().min(1, "Los detalles de facturación son requeridos."),
  date: z.string().min(1, "La fecha es requerida."),
  status: z.enum(["Borrador", "Enviada", "Recibida Parcialmente", "Recibida"]), 
  items: z.array(poItemSchema).min(1, "Debe agregar al menos un ítem."),
  quoteId: z.string().optional(),
  solicitudFolio: z.string().optional(),
  projectOrCostCenter: z.string().optional(),
  deliveryLocation: z.string().optional(),
  receiverContact: z.string().optional(),
  currency: z.string().optional(),
  empresa: z.enum(["LBF", "CLF"]).optional(),
  tipoPago: z.string().optional(),
  diasCredito: z.string().optional(),
  paymentDueDate: z.string().optional(),
  observations: z.string().optional(),
  observationsAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  observationsFontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
  discountPercentage: z.coerce.number().min(0).max(100).optional(),
  iva: z.coerce.number().min(0, "El IVA no puede ser negativo.").default(16),
});

type POFormValues = z.infer<typeof poFormSchema>;

interface PurchaseOrderFormProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (po: any) => void;
  purchaseOrder: Partial<PurchaseOrder> | null;
  userRole?: 'admin' | 'employee';
  userPermissions?: Record<string, boolean>;
  user?: User | null;
  purchaseOrders: PurchaseOrder[];
}

const formatDate = (date: Date) => {
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const billToDefault = `Attn: Lebaref
LEBAREF SERVICIO DE MANTENIMIENTO GENERAL S.A. DE C.V.
Calle 33 No. 259 Num int 2 por 12 y 14 Col. Santa María Chuburna CP. 97138, Mérida, Yucatán
990 101 0387
corporativo@lebaref.com`;

const defaultValues: POFormValues = {
  supplierName: "",
  supplierDetails: "",
  billToDetails: billToDefault,
  date: formatDate(new Date()),
  paymentDueDate: formatDate(new Date()),
  status: "Borrador",
  items: [],
  iva: 16,
  quoteId: "",
  solicitudFolio: "",
  projectOrCostCenter: "",
  deliveryLocation: "Almacén Central LEBAREF",
  receiverContact: "",
  currency: "MXN",
  empresa: "LBF",
  tipoPago: "Contado",
  diasCredito: "0",
  observations: "",
  observationsAlign: "justify",
  observationsFontStyle: "normal",
  discountPercentage: 0,
};

export function PurchaseOrderForm({ isOpen, onOpenChange, onSave, purchaseOrder, userRole, userPermissions, user, purchaseOrders }: PurchaseOrderFormProps) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [solicitudesCat, setSolicitudesCat] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSupplierComboboxOpen, setIsSupplierComboboxOpen] = useState(false);
  const [isItemComboboxOpen, setIsItemComboboxOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [globalAlign, setGlobalAlign] = useState<PdfTextAlign>("justify");
  const [globalFontStyle, setGlobalFontStyle] = useState<PdfFontStyle>("normal");
  const [activeField, setActiveField] = useState<
    | { type: "item"; index: number }
    | { type: "observations" }
    | null
  >(null);
  const { toast } = useToast();
  const isAdmin = userRole === 'admin';

  useEffect(() => {
    if (!isOpen) return;
    const qSuppliers = collection(db, "suppliers");
    const unsubSuppliers = onSnapshot(qSuppliers, (snapshot) => {
        setSuppliers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Supplier)));
    }, () => {
        setSuppliers([]);
    });
    
    const qParts = collection(db, "spare_parts");
    const unsubParts = onSnapshot(qParts, (snapshot) => {
        setSpareParts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SparePart)));
    }, () => {
        setSpareParts([]);
    });

    const qQuotes = isAdmin
      ? collection(db, "quotes")
      : user?.uid
      ? query(collection(db, "quotes"), where("userId", "==", user.uid))
      : null;
    const unsubQuotes = qQuotes
      ? onSnapshot(
          qQuotes,
          (snapshot) => {
            setQuotes(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as Quote)));
          },
          () => {
            setQuotes([]);
          }
        )
      : () => {};

    const canReadSol =
      isAdmin ||
      Boolean(
        userPermissions?.purchase_requests_encargado ||
          userPermissions?.purchase_requests_all ||
          userPermissions?.purchase_requests_director ||
          userPermissions?.purchase_requests_direccion
      );
    const unsubSol = canReadSol
      ? onSnapshot(
          collection(db, "solicitudes"),
          (snap) => {
            setSolicitudesCat(
              snap.docs
                .map((d) => ({ id: d.id, ...d.data() }))
                .filter((s: any) => !["BORRADOR", "CANCELADA", "RECHAZADA"].includes(s.estatus))
                .sort((a: any, b: any) => String(b.folioWeb || "").localeCompare(String(a.folioWeb || "")))
            );
          },
          () => setSolicitudesCat([])
        )
      : () => setSolicitudesCat([]);

    return () => {
        unsubSuppliers();
        unsubParts();
        unsubQuotes();
        unsubSol();
    };
  }, [isOpen, isAdmin, user?.uid, userPermissions]);

  const form = useForm<POFormValues>({
    resolver: zodResolver(poFormSchema),
    defaultValues,
  });
  
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "items"
  });

  const issueDate = form.watch('date');
  const creditDays = form.watch('diasCredito');

  useEffect(() => {
    const days = parseInt(creditDays || '0', 10);
    if (!issueDate) return;
    
    const baseDate = new Date(issueDate.replace(/-/g, '\/'));
    
    if (!isNaN(days) && days > 0) {
        baseDate.setDate(baseDate.getDate() + days);
    }
    
    form.setValue('paymentDueDate', formatDate(baseDate));
  }, [issueDate, creditDays, form]);

  useEffect(() => {
    if (isOpen) {
      if (purchaseOrder) {
        form.reset({
          ...defaultValues,
          ...purchaseOrder,
          date: purchaseOrder.date ? purchaseOrder.date.split('T')[0] : formatDate(new Date()),
          paymentDueDate: purchaseOrder.paymentDueDate ? purchaseOrder.paymentDueDate.split('T')[0] : undefined,
          items: purchaseOrder.items || [],
          quoteId: purchaseOrder.quoteId || ""
        });
      } else {
        form.reset(defaultValues);
      }
    }
  }, [purchaseOrder, isOpen, form]);

  const items = form.watch('items');
  const ivaPercentage = form.watch('iva');
  const discountPercentage = form.watch('discountPercentage');
  
  const subtotal = (items || []).reduce((sum, item) => sum + (item.quantity || 0) * (item.price || 0), 0);
  const discountAmount = subtotal * ((discountPercentage || 0) / 100);
  const subtotalAfterDiscount = subtotal - discountAmount;
  const ivaAmount = subtotalAfterDiscount * (ivaPercentage / 100);
  const total = subtotalAfterDiscount + ivaAmount;

  const onSubmit = async (data: POFormValues) => {
    setIsSubmitting(true);
    const up = (v?: string) => (v ? v.toLocaleUpperCase('es-MX') : v || '');
    const normalizedData: POFormValues = {
      ...data,
      supplierName: up(data.supplierName),
      supplierDetails: up(data.supplierDetails),
      billToDetails: up(data.billToDetails),
      observations: data.observations ? up(formatStandardDocumentText(data.observations)) : up(data.observations),
      observationsAlign: data.observationsAlign || "justify",
      items: (data.items || []).map((it) => ({
        ...it,
        description: up(formatStandardDocumentText(it.description || "")),
        unit: up(it.unit || 'PZA'),
        textAlign: it.textAlign || "justify",
        fontStyle: it.fontStyle || "normal",
      })),
    };
    await onSave({ ...normalizedData, subtotal, total });
    setIsSubmitting(false);
    onOpenChange(false);
  };
  
  const handleItemSelect = (itemId: string) => {
    const part = spareParts.find(p => p.id === itemId);
    if (part) {
        append({ description: `${part.name} (${part.brand})`, quantity: 1, price: part.price, unit: 'PZA' });
    }
    setIsItemComboboxOpen(false);
  };

  const handleSupplierSelect = (supplier: Supplier) => {
    form.setValue("supplierId", supplier.id);
    form.setValue("supplierName", supplier.name);
    const details = `${supplier.name}\nRFC: ${supplier.rfc || ''}\n${supplier.address || ''}\nTel: ${supplier.phone || ''}\nCorreo: ${supplier.email || ''}`;
    form.setValue("supplierDetails", details);
    
    const isCredit = supplier.creditTime?.toLowerCase() !== 'contado' && !!supplier.creditTime;
    
    form.setValue("tipoPago", isCredit ? "Crédito" : "Contado");
    form.setValue("diasCredito", isCredit ? (supplier.creditTime || '0') : "0");

    setIsSupplierComboboxOpen(false);
  };

  const filteredQuotes = useMemo(() => {
    return quotes.filter(quote => {
        if (userRole === 'admin') {
            return true;
        }
        return quote.userId === user?.uid;
    });
  }, [quotes, user, userRole]);

  const watchedObservations = form.watch("observations");
  const watchedObservationsAlign = (form.watch("observationsAlign") as PdfTextAlign) || "justify";
  const watchedObservationsFontStyle = (form.watch("observationsFontStyle") as PdfFontStyle) || "normal";

  const activeTarget: ActiveTextFieldTarget | null = (() => {
    if (!activeField) return null;
    if (activeField.type === "item") {
      const idx = activeField.index;
      const it = items?.[idx];
      if (!it) return null;
      return {
        id: `item-${idx}`,
        label: `Partida #${idx + 1}`,
        getValue: () => it.description || "",
        setValue: (val) => form.setValue(`items.${idx}.description`, val, { shouldDirty: true }),
        getAlign: () => (it.textAlign as PdfTextAlign) || "justify",
        setAlign: (al) => form.setValue(`items.${idx}.textAlign`, al, { shouldDirty: true }),
        getFontStyle: () => (it.fontStyle as PdfFontStyle) || "normal",
        setFontStyle: (st) => form.setValue(`items.${idx}.fontStyle`, st, { shouldDirty: true }),
      };
    }
    if (activeField.type === "observations") {
      return {
        id: "observations",
        label: "Observaciones / Instrucciones",
        getValue: () => watchedObservations || "",
        setValue: (val) => form.setValue("observations", val, { shouldDirty: true }),
        getAlign: () => watchedObservationsAlign,
        setAlign: (al) => form.setValue("observationsAlign", al, { shouldDirty: true }),
        getFontStyle: () => watchedObservationsFontStyle,
        setFontStyle: (st) => form.setValue("observationsFontStyle", st, { shouldDirty: true }),
      };
    }
    return null;
  })();

  const handleGlobalAlignChange = (newAlign: PdfTextAlign) => {
    setGlobalAlign(newAlign);
    const currentItems = form.getValues("items") || [];
    form.setValue(
      "items",
      currentItems.map((it) => ({ ...it, textAlign: newAlign })),
      { shouldDirty: true }
    );
    form.setValue("observationsAlign", newAlign, { shouldDirty: true });
  };

  const handleGlobalFontStyleChange = (newStyle: PdfFontStyle) => {
    setGlobalFontStyle(newStyle);
    const currentItems = form.getValues("items") || [];
    form.setValue(
      "items",
      currentItems.map((it) => ({ ...it, fontStyle: newStyle })),
      { shouldDirty: true }
    );
    form.setValue("observationsFontStyle", newStyle, { shouldDirty: true });
  };

  const handleFormatAllStandard = () => {
    setGlobalAlign("justify");
    const currentItems = form.getValues("items") || [];
    form.setValue(
      "items",
      currentItems.map((it) => ({
        ...it,
        description: formatStandardDocumentText(it.description || ""),
        textAlign: "justify" as const,
      })),
      { shouldDirty: true }
    );
    const obs = form.getValues("observations");
    if (obs) form.setValue("observations", formatStandardDocumentText(obs), { shouldDirty: true });
    form.setValue("observationsAlign", "justify", { shouldDirty: true });
    toast({
      title: "Formato Estándar Aplicado",
      description: "Todas las partidas y observaciones de la OC han sido acomodadas y justificadas.",
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl p-0">
        <DialogHeader className="p-6 pb-0 flex flex-row items-start justify-between gap-4 pr-12">
          <div>
            <DialogTitle>{purchaseOrder?.id ? `Editar Orden de Compra #${purchaseOrder.purchaseOrderNumber}` : "Crear Orden de Compra"}</DialogTitle>
            <DialogDescription>Complete los detalles para generar la orden de compra.</DialogDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 shrink-0"
            onClick={() => setIsPreviewOpen(true)}
          >
            <Eye className="h-4 w-4" />
            Vista Previa del Documento (PDF)
          </Button>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col">
            <div className="space-y-6 px-6 overflow-y-auto max-h-[calc(80vh-150px)]">
            
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border p-4 rounded-lg">
                <FormField
                    name="supplierName"
                    control={form.control}
                    render={({ field }) => (
                        <FormItem className="flex flex-col">
                        <FormLabel>Proveedor</FormLabel>
                        <Popover open={isSupplierComboboxOpen} onOpenChange={setIsSupplierComboboxOpen}>
                            <PopoverTrigger asChild>
                                <FormControl>
                                    <Button variant="outline" role="combobox" className={cn("justify-between", !field.value && "text-muted-foreground")}>
                                        {field.value ? suppliers.find(s => s.name === field.value)?.name : "Seleccionar Proveedor"}
                                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                                <Command><CommandInput placeholder="Buscar proveedor..." />
                                <CommandList><CommandEmpty>No se encontró proveedor.</CommandEmpty>
                                    <CommandGroup>
                                        {suppliers.map((supplier) => (
                                        <CommandItem value={supplier.name} key={supplier.id} onSelect={() => handleSupplierSelect(supplier)}>
                                            <Check className={cn("mr-2 h-4 w-4", supplier.name === field.value ? "opacity-100" : "opacity-0")}/>
                                            {supplier.name}
                                        </CommandItem>))}
                                    </CommandGroup>
                                </CommandList></Command>
                            </PopoverContent>
                        </Popover>
                        <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField name="date" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Fecha de Emisión</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                )} />

                <FormField control={form.control} name="supplierDetails" render={({ field }) => (
                    <FormItem><FormLabel>Enviar a</FormLabel><FormControl><Textarea className="min-h-[120px] text-sm" {...field} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="billToDetails" render={({ field }) => (
                    <FormItem><FormLabel>Facturar a</FormLabel><FormControl><Textarea className="min-h-[120px] text-sm" {...field} disabled={!isAdmin} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 border p-4 rounded-lg">
                    <FormField control={form.control} name="solicitudFolio" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                            <FormLabel>Solicitud de Compra Vinculada (WEB / SOL)</FormLabel>
                            <div className="flex gap-2">
                              <select
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono"
                                value={field.value || ""}
                                onChange={(e) => field.onChange(e.target.value)}
                              >
                                <option value="">Ninguna</option>
                                {solicitudesCat.map((sol: any) => (
                                  <option key={sol.folioWeb} value={sol.folioWeb}>
                                    {sol.folioSistemaLocal ? `${sol.folioSistemaLocal} (${sol.folioWeb})` : sol.folioWeb} · {sol.proyecto}
                                  </option>
                                ))}
                              </select>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-10 shrink-0 text-xs"
                                disabled={!field.value}
                                onClick={() => {
                                  const sol = solicitudesCat.find((s: any) => s.folioWeb === field.value);
                                  if (!sol) return;
                                  form.setValue("projectOrCostCenter", sol.proyecto || "");
                                  form.setValue("deliveryLocation", sol.direccionEntrega || sol.lugarEntrega || "Almacén Central LEBAREF");
                                  form.setValue("receiverContact", sol.personaRecibe || sol.solicitante?.nombre || "");
                                  const gan = Array.isArray(sol.comparativas)
                                    ? sol.comparativas.find((o: any) => o.seleccionada) || sol.comparativas[0]
                                    : null;
                                  if (gan) {
                                    const sup = suppliers.find((sp) => sp.id === gan.supplierId || sp.name.toLowerCase() === String(gan.proveedor || "").toLowerCase());
                                    if (sup) {
                                      handleSupplierSelect(sup);
                                    } else {
                                      form.setValue("supplierName", gan.proveedor || "");
                                      form.setValue("supplierDetails", `${gan.proveedor || ""}\nRFC: ${gan.rfc || ""}\nTel: ${gan.telefono || ""}\nCorreo: ${gan.correo || ""}`);
                                    }
                                    if (gan.moneda) form.setValue("currency", gan.moneda);
                                    if (typeof gan.ivaPorcentaje === "number") form.setValue("iva", gan.ivaPorcentaje);
                                    if (Array.isArray(gan.partidasCotizadas) && gan.partidasCotizadas.length > 0) {
                                      form.setValue("items", gan.partidasCotizadas.map((pc: any) => ({
                                        description: pc.descripcion || "",
                                        unit: pc.unidad || "PZA",
                                        quantity: Number(pc.cantidad) || 1,
                                        price: Number(pc.precioUnitario) || 0,
                                      })));
                                      toast({ title: "Solicitud y comparativa cargadas", description: `${gan.proveedor} · ${gan.partidasCotizadas.length} partida(s).` });
                                      return;
                                    }
                                  }
                                  if (Array.isArray(sol.partidas) && sol.partidas.length > 0) {
                                    form.setValue("items", sol.partidas.map((pt: any) => ({
                                      description: `${pt.codigoLocal ? `[${pt.codigoLocal}] ` : ""}${pt.descripcion || ""}`,
                                      unit: pt.unidad || "PZA",
                                      quantity: Number(pt.cantidad) || 1,
                                      price: Number(pt.precioRefSinIva) || 0,
                                    })));
                                    toast({ title: "Partidas cargadas desde solicitud", description: `${sol.partidas.length} partida(s) importada(s).` });
                                  }
                                }}
                              >
                                Cargar partidas
                              </Button>
                            </div>
                        </FormItem>
                    )} />
                    <FormField control={form.control} name="quoteId" render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                            <FormLabel>Cotización de Venta Vinculada</FormLabel>
                            <Select onValueChange={(value) => field.onChange(value === 'none' ? '' : value)} value={field.value || 'none'}>
                                <FormControl><SelectTrigger><SelectValue placeholder="Seleccionar cotización..." /></SelectTrigger></FormControl>
                                <SelectContent>
                                    <SelectItem value="none">Ninguna</SelectItem>
                                    {filteredQuotes.map(q => (
                                        <SelectItem key={q.id} value={q.id}>
                                            {q.quoteNumber} ({q.clientName})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                    )} />
                    <FormField name="tipoPago" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tipo de Pago</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || "Contado"}>
                          <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="Contado">Contado</SelectItem>
                            <SelectItem value="Crédito">Crédito</SelectItem>
                            <SelectItem value="Transferencia">Transferencia</SelectItem>
                            <SelectItem value="Anticipo 50% / 50%">Anticipo 50% / 50%</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )} />
                    <FormField name="diasCredito" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Días de Crédito</FormLabel>
                        <FormControl><Input inputMode="numeric" placeholder="0" {...field} value={field.value || "0"} /></FormControl>
                      </FormItem>
                    )} />
                    <FormField
                        name="paymentDueDate"
                        control={form.control}
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Fecha de Pago / Entrega</FormLabel>
                                <FormControl>
                                    <Input type="date" {...field} value={field.value || ''} />
                                </FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField name="currency" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Moneda</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || "MXN"}>
                          <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="MXN">MXN</SelectItem>
                            <SelectItem value="USD">USD</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )} />
                    <FormField name="projectOrCostCenter" control={form.control} render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <FormLabel>Proyecto / Centro de Costos</FormLabel>
                        <FormControl><Input placeholder="Ej. Hospital Regional / USO-INTERNO" {...field} value={field.value || ""} /></FormControl>
                      </FormItem>
                    )} />
                    <FormField name="deliveryLocation" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Lugar de Entrega</FormLabel>
                        <FormControl><Input placeholder="Almacén Central / Obra" {...field} value={field.value || ""} /></FormControl>
                      </FormItem>
                    )} />
                    <FormField name="receiverContact" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Persona que Recibe</FormLabel>
                        <FormControl><Input placeholder="Nombre de contacto" {...field} value={field.value || ""} /></FormControl>
                      </FormItem>
                    )} />
                    <FormField name="empresa" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Empresa (Codificación v0.1)</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || "LBF"}>
                          <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="LBF">LBF — LEBAREF</SelectItem>
                            <SelectItem value="CLF">CLF</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )} />
                    <div className="sm:col-span-3 flex items-center text-[11px] text-muted-foreground rounded-md border bg-muted/30 px-3 py-2">
                      {purchaseOrder?.codigoCorporativo
                        ? <>Folio corporativo inmutable: <b className="font-mono ml-1 text-foreground">{purchaseOrder.codigoCorporativo}</b> ({purchaseOrder.claveNumerica || "—"})</>
                        : <>Al guardar se asignará automáticamente el folio corporativo equivalente <b className="font-mono ml-1 text-foreground">ODC-{form.watch("empresa") || "LBF"}-{(form.watch("date") || new Date().toISOString()).slice(0, 4)}-NNNNN</b> (Familia 15 · ODC).</>}
                    </div>
              </div>

              {/* Barra General de Formato y Acomodo del Documento (Fija arriba al desplazarse) */}
              <GeneralDocumentToolbar
                activeTarget={activeTarget}
                onClearActiveTarget={() => setActiveField(null)}
                globalAlign={globalAlign}
                onGlobalAlignChange={handleGlobalAlignChange}
                globalFontStyle={globalFontStyle}
                onGlobalFontStyleChange={handleGlobalFontStyleChange}
                onFormatAllStandard={handleFormatAllStandard}
              />

              <div className="border p-4 rounded-lg">
                <div className="mb-4">
                  <h3 className="text-lg font-medium">Partidas de la Orden de Compra</h3>
                  <p className="text-xs text-muted-foreground">
                    Haz clic en cualquier partida y usa la <strong>Barra General de Formato</strong> superior para cambiar su alineación, viñetas o acomodo.
                  </p>
                </div>
                <div className="space-y-3">
                    {fields.map((field, index) => {
                        const watchedItem = form.watch(`items.${index}`);
                        const isFocused = activeField?.type === "item" && activeField.index === index;
                        return (
                        <div key={field.id} className="flex items-start gap-2 rounded-lg border bg-card p-2.5">
                            <FormField name={`items.${index}.description`} control={form.control} render={({ field }) => (
                              <FormItem className="flex-grow min-w-0">
                                <FormLabel className="text-xs">Descripción #{index + 1}</FormLabel>
                                <FormControl>
                                  <Textarea
                                    placeholder="Descripción detallada del artículo o material..."
                                    onFocus={() => setActiveField({ type: "item", index })}
                                    className={cn(
                                      "min-h-[48px] resize-y py-1.5 leading-relaxed transition-shadow",
                                      isFocused && "ring-2 ring-blue-500/40 border-blue-400",
                                      getTextAlignClass((watchedItem?.textAlign as PdfTextAlign) || "justify"),
                                      getFontStyleClass((watchedItem?.fontStyle as PdfFontStyle) || "normal")
                                    )}
                                    {...field}
                                  />
                                </FormControl>
                              </FormItem>
                            )} />
                            <FormField name={`items.${index}.unit`} control={form.control} render={({ field }) => (<FormItem className="w-20 shrink-0"><FormLabel className="text-xs">Unidad</FormLabel><FormControl><Input placeholder="PZA" {...field} /></FormControl></FormItem>)} />
                            <FormField name={`items.${index}.quantity`} control={form.control} render={({ field }) => (<FormItem className="w-24 shrink-0"><FormLabel className="text-xs">Cant.</FormLabel><FormControl><Input type="number" {...field} /></FormControl></FormItem>)} />
                            <FormField name={`items.${index}.price`} control={form.control} render={({ field }) => (<FormItem className="w-32 shrink-0"><FormLabel className="text-xs">Precio</FormLabel><FormControl><Input type="number" step="0.01" {...field} /></FormControl></FormItem>)} />
                            <Button type="button" variant="destructive" size="icon" className="mt-6 shrink-0" onClick={() => remove(index)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                        );
                    })}
                </div>
                 <div className="flex items-center gap-4 mt-4 pt-4 border-t">
                    <Popover open={isItemComboboxOpen} onOpenChange={setIsItemComboboxOpen}>
                        <PopoverTrigger asChild>
                            <Button variant="outline" role="combobox" className="w-[300px] justify-between">Agregar item existente...<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandInput placeholder="Buscar por nombre o SKU..." /><CommandList><CommandEmpty>No se encontraron items.</CommandEmpty>
                            <CommandGroup heading="Refacciones">{spareParts.map((part) => (<CommandItem key={part.id} value={`${part.name} ${part.brand} ${part.sku}`} onSelect={() => handleItemSelect(part.id!)}><Check className="mr-2 h-4 w-4 opacity-0"/>{part.name} ({part.brand})</CommandItem>))}</CommandGroup>
                        </CommandList></Command></PopoverContent>
                    </Popover>

                     <Button type="button" variant="outline" onClick={() => append({ description: '', quantity: 1, price: 0, unit: 'PZA' })}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Agregar Item Manual
                    </Button>
                </div>
                {form.formState.errors.items && <p className="text-sm font-medium text-destructive mt-2">{form.formState.errors.items?.root?.message || form.formState.errors.items.message}</p>}
              </div>
            
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <FormField name="observations" control={form.control} render={({ field }) => {
                    const isObsFocused = activeField?.type === "observations";
                    return (
                    <FormItem>
                      <FormLabel>Observaciones / Instrucciones</FormLabel>
                      <FormControl>
                        <Textarea
                          onFocus={() => setActiveField({ type: "observations" })}
                          className={cn(
                            "min-h-[100px] leading-relaxed transition-shadow",
                            isObsFocused && "ring-2 ring-blue-500/40 border-blue-400",
                            getTextAlignClass(watchedObservationsAlign),
                            getFontStyleClass(watchedObservationsFontStyle)
                          )}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                    );
                }} />
                
                <div className="flex flex-col justify-between p-4 bg-muted/50 rounded-lg">
                    <div className="space-y-2">
                        <div className="flex justify-between items-center font-medium"><span>Subtotal:</span><span>${subtotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                        <FormField name="discountPercentage" control={form.control} render={({ field }) => (
                            <FormItem className="flex items-center justify-between"><FormLabel className="m-0 p-0">Descuento (%):</FormLabel><FormControl><Input type="number" className="w-20 h-8" {...field} /></FormControl></FormItem>
                        )} />
                        <div className="flex justify-between items-center font-medium text-destructive"><span></span><span>-${discountAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                        <FormField name="iva" control={form.control} render={({ field }) => (
                            <FormItem className="flex items-center justify-between"><FormLabel className="m-0 p-0">IVA (%):</FormLabel>
                                <div className="flex items-center gap-2">
                                <FormControl><Input type="number" className="w-20 h-8" {...field} /></FormControl>
                                <span>${ivaAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                </div>
                            </FormItem>
                        )} />
                    </div>
                    <div>
                        <Separator className="my-3 bg-border" />
                        <div className="flex justify-between text-xl font-bold"><span>Total:</span><span>${total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    </div>
                </div>
              </div>
            </div>

            <DialogFooter className="p-6 bg-muted/30 border-t mt-6 flex flex-wrap items-center justify-end gap-2">
              <div className="flex items-center gap-2">
                <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Guardar Orden de Compra
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>

        <PdfPreviewDialog
          isOpen={isPreviewOpen}
          onOpenChange={setIsPreviewOpen}
          title={`Vista Previa — Orden de Compra ${purchaseOrder?.purchaseOrderNumber || "Borrador"}`}
          fileName={`${purchaseOrder?.purchaseOrderNumber || "BORRADOR-OC"}.pdf`}
          generateDoc={() => {
            const vals = form.getValues();
            return generatePurchaseOrderPDFDoc(
              {
                id: purchaseOrder?.id || "preview",
                purchaseOrderNumber: purchaseOrder?.purchaseOrderNumber || "OC-VISTA-PREVIA",
                userId: purchaseOrder?.userId || user?.uid || "",
                supplierId: vals.supplierId || "",
                supplierName: vals.supplierName || "PROVEEDOR DE EJEMPLO",
                supplierDetails: vals.supplierDetails || "",
                billToDetails: vals.billToDetails || billToDefault,
                date: vals.date || formatDate(new Date()),
                paymentDueDate: vals.paymentDueDate || formatDate(new Date()),
                status: vals.status || "Borrador",
                quoteId: vals.quoteId || "",
                solicitudFolio: vals.solicitudFolio || "",
                projectOrCostCenter: vals.projectOrCostCenter || "",
                deliveryLocation: vals.deliveryLocation || "",
                receiverContact: vals.receiverContact || "",
                currency: vals.currency || "MXN",
                empresa: vals.empresa || "LBF",
                codigoCorporativo: purchaseOrder?.codigoCorporativo,
                claveNumerica: purchaseOrder?.claveNumerica,
                tipoPago: vals.tipoPago || "",
                diasCredito: vals.diasCredito || "",
                items: (vals.items || []).map((it) => ({
                  description: it.description || "",
                  unit: it.unit || "PZA",
                  quantity: Number(it.quantity) || 1,
                  price: Number(it.price) || 0,
                  textAlign: it.textAlign || "justify",
                  fontStyle: it.fontStyle || "normal",
                })),
                observations: vals.observations || "",
                observationsAlign: vals.observationsAlign || "justify",
                observationsFontStyle: vals.observationsFontStyle || "normal",
                discountPercentage: Number(vals.discountPercentage) || 0,
                iva: Number(vals.iva) ?? 16,
                subtotal,
                total,
              },
              quotes
            );
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

    
