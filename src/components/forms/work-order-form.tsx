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
import { useEffect, useState } from "react";
import { Loader2, PlusCircle, Trash2, Check, ChevronsUpDown, Sparkles, Eye } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { GeneralDocumentToolbar, getTextAlignClass, getFontStyleClass, type ActiveTextFieldTarget } from "@/components/ui/document-text-toolbar";
import { PdfPreviewDialog } from "@/components/ui/pdf-preview-dialog";
import { formatStandardDocumentText, type PdfTextAlign, type PdfFontStyle } from "@/lib/pdf-text-utils";
import { useToast } from "@/hooks/use-toast";
import type { Service } from "@/components/admin/service-manager";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SparePart } from "../admin/spare-parts-manager";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Command, CommandInput, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { Client } from "../admin/client-manager";
import { generateWorkOrderPDFDoc, type WorkOrder } from "@/components/admin/work-order-manager";

// ─── Zod Schema (sin campos financieros) ─────────────────────────────────────
const workOrderSubItemSchema = z.object({
  description: z.string(),
  quantity: z.coerce.number(),
  unidad: z.string().optional(),
  textAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  fontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
});

const workOrderItemSchema = z.object({
  description: z.string().min(1, "La descripción es requerida."),
  quantity: z.coerce.number().min(1, "La cantidad debe ser al menos 1."),
  unidad: z.string().optional(),
  textAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  fontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
  subItems: z.array(workOrderSubItemSchema).optional(),
});

const workOrderFormSchema = z.object({
  clientName: z.string().min(2, "El nombre del cliente es requerido."),
  clientPhone: z.string().optional().or(z.literal("")),
  clientAddress: z.string().min(1, "La dirección es requerida."),
  serviceAddress: z.string().optional().or(z.literal("")),
  responsable: z.string().optional().or(z.literal("")),
  date: z.string().min(1, "La fecha es requerida."),
  status: z.enum(["Pendiente", "Asignada", "En Proceso", "En Espera", "Completada", "Cancelada", "Completado", "Cancelado"]),
  technician: z.string().optional().or(z.literal("")),
  technicianId: z.string().optional().or(z.literal("")),
  tipoServicio: z.string().optional(),
  tipoTrabajo: z.string().optional(),
  equipoLugar: z.string().optional(),
  items: z.array(workOrderItemSchema).min(1, "Debe agregar al menos un ítem."),
  observations: z.string().optional(),
  observationsAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  observationsFontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
});

type WorkOrderFormValues = z.infer<typeof workOrderFormSchema>;

interface WorkOrderFormProps {
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  onSave?: (data: Omit<WorkOrder, "id" | "otNumber" | "userId" | "createdAt">) => void;
  workOrder?: Partial<WorkOrder> | null;
  userRole?: "admin" | "employee";
}

const formatDate = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().split("T")[0];
};

const defaultValues: WorkOrderFormValues = {
  clientName: "",
  clientPhone: "",
  clientAddress: "",
  serviceAddress: "",
  responsable: "",
  date: formatDate(new Date()),
  status: "Pendiente",
  technician: "",
  technicianId: "",
  tipoServicio: "Correctivo",
  tipoTrabajo: "",
  equipoLugar: "",
  items: [],
  observations: "",
  observationsAlign: "justify",
  observationsFontStyle: "normal",
};

export function WorkOrderForm({
  isOpen = true,
  onOpenChange = () => {},
  onSave = async () => {},
  workOrder = null,
  userRole,
}: WorkOrderFormProps) {
  const [services, setServices] = useState<Service[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isComboboxOpen, setIsComboboxOpen] = useState(false);
  const [isClientComboboxOpen, setIsClientComboboxOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [globalAlign, setGlobalAlign] = useState<PdfTextAlign>("justify");
  const [globalFontStyle, setGlobalFontStyle] = useState<PdfFontStyle>("normal");
  const [activeField, setActiveField] = useState<
    | { type: "item"; index: number }
    | { type: "subItem"; index: number; subIndex: number }
    | { type: "observations" }
    | null
  >(null);
  const { toast } = useToast();

  useEffect(() => {
    const unsubServices = onSnapshot(collection(db, "services"), (snap) => {
      setServices(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Service)));
    }, () => {
      errorEmitter.emit("permission-error", new FirestorePermissionError({ path: "services", operation: "list" }));
    });

    const unsubParts = onSnapshot(collection(db, "spare_parts"), (snap) => {
      setSpareParts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as SparePart)));
    }, () => {
      errorEmitter.emit("permission-error", new FirestorePermissionError({ path: "spare_parts", operation: "list" }));
    });

    let unsubClients = () => {};
    if (userRole) {
      unsubClients = onSnapshot(collection(db, "clients"), (snap) => {
        setClients(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Client)));
      }, () => {
        errorEmitter.emit("permission-error", new FirestorePermissionError({ path: "clients", operation: "list" }));
      });
    }

    return () => { unsubServices(); unsubParts(); unsubClients(); };
  }, [userRole]);

  const form = useForm<WorkOrderFormValues>({
    resolver: zodResolver(workOrderFormSchema),
    defaultValues,
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "items",
  });

  useEffect(() => {
    if (isOpen) {
      if (workOrder) {
        form.reset({
          clientName: workOrder.clientName || "",
          clientPhone: workOrder.clientPhone || "",
          clientAddress: workOrder.clientAddress || "",
          serviceAddress: workOrder.serviceAddress || "",
          responsable: workOrder.responsable || "",
          date: workOrder.date || formatDate(new Date()),
          status: workOrder.status || "Pendiente",
          technician: workOrder.technician || "",
          tipoServicio: workOrder.tipoServicio || "Correctivo",
          tipoTrabajo: workOrder.tipoTrabajo || "",
          equipoLugar: workOrder.equipoLugar || "",
          items: (workOrder.items || []).map((i) => ({
            description: i.description,
            quantity: i.quantity,
            unidad: i.unidad || "PZA",
            textAlign: i.textAlign || "justify",
            fontStyle: i.fontStyle || "normal",
            subItems: (i.subItems || []).map((s) => ({
              description: s.description || "",
              quantity: s.quantity || 1,
              unidad: s.unidad || "PZA",
              textAlign: s.textAlign || "justify",
              fontStyle: s.fontStyle || "normal",
            })),
          })),
          observations: workOrder.observations || "",
          observationsAlign: workOrder.observationsAlign || "justify",
          observationsFontStyle: workOrder.observationsFontStyle || "normal",
        });
      } else {
        form.reset(defaultValues);
      }
    }
  }, [workOrder, isOpen, form]);

  const handleItemSelect = (itemId: string, type: "service" | "part") => {
    if (type === "service") {
      const service = services.find((s) => s.id === itemId);
      if (service) append({ description: service.title, quantity: 1, unidad: "Servicio" });
    } else {
      const part = spareParts.find((p) => p.id === itemId);
      if (part) append({ description: part.name, quantity: 1, unidad: "PZA" });
    }
    setIsComboboxOpen(false);
  };

  const onSubmit = async (data: WorkOrderFormValues) => {
    setIsSubmitting(true);
    const up = (v?: string) => (v ? v.toLocaleUpperCase('es-MX') : v || '');
    const normalizedData: WorkOrderFormValues = {
      ...data,
      clientName: up(data.clientName),
      clientAddress: up(data.clientAddress),
      serviceAddress: up(data.serviceAddress),
      responsable: up(data.responsable),
      technician: up(data.technician),
      tipoServicio: up(data.tipoServicio),
      tipoTrabajo: up(data.tipoTrabajo),
      equipoLugar: up(data.equipoLugar),
      observations: data.observations ? up(formatStandardDocumentText(data.observations)) : up(data.observations),
      observationsAlign: data.observationsAlign || "justify",
      items: (data.items || []).map((it) => ({
        ...it,
        description: up(formatStandardDocumentText(it.description || "")),
        unidad: up(it.unidad || 'PZA'),
        textAlign: it.textAlign || "justify",
        fontStyle: it.fontStyle || "normal",
        subItems: (it.subItems || []).map((sub) => ({
          ...sub,
          description: up(formatStandardDocumentText(sub.description || "")),
          unidad: up(sub.unidad || 'PZA'),
          textAlign: sub.textAlign || "justify",
          fontStyle: sub.fontStyle || "normal",
        })),
      })),
    };
    await onSave(normalizedData as any);
    setIsSubmitting(false);
    onOpenChange(false);
  };

  const otLabel = workOrder?.otNumber ? workOrder.otNumber : "Nueva Orden de Trabajo";
  const watchedItems = form.watch("items");
  const watchedObservations = form.watch("observations");
  const watchedObservationsAlign = (form.watch("observationsAlign") as PdfTextAlign) || "justify";
  const watchedObservationsFontStyle = (form.watch("observationsFontStyle") as PdfFontStyle) || "normal";

  const activeTarget: ActiveTextFieldTarget | null = (() => {
    if (!activeField) return null;
    if (activeField.type === "item") {
      const idx = activeField.index;
      const it = watchedItems?.[idx];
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
    if (activeField.type === "subItem") {
      const { index: idx, subIndex: sIdx } = activeField;
      const sub = watchedItems?.[idx]?.subItems?.[sIdx];
      if (!sub) return null;
      return {
        id: `sub-${idx}-${sIdx}`,
        label: `Sub-partida ${idx + 1}.${sIdx + 1}`,
        getValue: () => sub.description || "",
        setValue: (val) => form.setValue(`items.${idx}.subItems.${sIdx}.description`, val, { shouldDirty: true }),
        getAlign: () => (sub.textAlign as PdfTextAlign) || "justify",
        setAlign: (al) => form.setValue(`items.${idx}.subItems.${sIdx}.textAlign`, al, { shouldDirty: true }),
        getFontStyle: () => (sub.fontStyle as PdfFontStyle) || "normal",
        setFontStyle: (st) => form.setValue(`items.${idx}.subItems.${sIdx}.fontStyle`, st, { shouldDirty: true }),
      };
    }
    if (activeField.type === "observations") {
      return {
        id: "observations",
        label: "Comentarios y Diagnóstico",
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
      currentItems.map((it) => ({
        ...it,
        textAlign: newAlign,
        subItems: (it.subItems || []).map((sub) => ({ ...sub, textAlign: newAlign })),
      })),
      { shouldDirty: true }
    );
    form.setValue("observationsAlign", newAlign, { shouldDirty: true });
  };

  const handleGlobalFontStyleChange = (newStyle: PdfFontStyle) => {
    setGlobalFontStyle(newStyle);
    const currentItems = form.getValues("items") || [];
    form.setValue(
      "items",
      currentItems.map((it) => ({
        ...it,
        fontStyle: newStyle,
        subItems: (it.subItems || []).map((sub) => ({ ...sub, fontStyle: newStyle })),
      })),
      { shouldDirty: true }
    );
    form.setValue("observationsFontStyle", newStyle, { shouldDirty: true });
  };

  const handleFormatAllStandard = () => {
    setGlobalAlign("justify");
    const currentItems = form.getValues("items") || [];
    const normalized = currentItems.map((it) => ({
      ...it,
      description: formatStandardDocumentText(it.description || ""),
      textAlign: "justify" as const,
      subItems: (it.subItems || []).map((sub) => ({
        ...sub,
        description: formatStandardDocumentText(sub.description || ""),
        textAlign: "justify" as const,
      })),
    }));
    form.setValue("items", normalized, { shouldDirty: true });
    const obs = form.getValues("observations");
    if (obs) form.setValue("observations", formatStandardDocumentText(obs), { shouldDirty: true });
    form.setValue("observationsAlign", "justify", { shouldDirty: true });
    toast({
      title: "Formato Estándar Aplicado",
      description: "Todas las partidas y comentarios de la OT han sido acomodados y justificados.",
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] lg:max-w-[1200px] p-0">
        <DialogHeader className="p-6 pb-0 flex flex-row items-start justify-between gap-4 pr-12">
          <div>
            <DialogTitle>{workOrder?.id ? `Editar Orden de Trabajo — ${otLabel}` : "Crear Nueva Orden de Trabajo"}</DialogTitle>
            <DialogDescription>
              Complete los detalles para generar la orden de trabajo. Los precios no se incluyen en este documento.
              {workOrder?.quoteNumber && (
                <span className="ml-2 text-muted-foreground">Generada desde la cotización <strong>{workOrder.quoteNumber}</strong>.</span>
              )}
            </DialogDescription>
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

              {/* Información General */}
              <div className="border p-4 rounded-lg">
                <h3 className="text-lg font-medium mb-4">Información General</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

                  {/* Cliente (combobox) */}
                  <FormField name="clientName" control={form.control} render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Cliente *</FormLabel>
                      <Popover open={isClientComboboxOpen} onOpenChange={setIsClientComboboxOpen}>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button variant="outline" role="combobox"
                              className={cn("w-full justify-between font-normal", !field.value && "text-muted-foreground")}>
                              <span className="truncate">{field.value || "Seleccionar o escribir un cliente"}</span>
                              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                          <Command filter={(value, search) => {
                            const name = value.split("||")[0];
                            return name.toLowerCase().includes(search.toLowerCase()) ? 1 : 0;
                          }}>
                            <CommandInput placeholder="Buscar cliente..." onValueChange={(s) => field.onChange(s)} />
                            <CommandList>
                              <CommandEmpty>No se encontró cliente.</CommandEmpty>
                              <CommandGroup>
                                {clients.map((client) => (
                                  <CommandItem key={client.id} value={`${client.name}||${client.rfc}`}
                                    onSelect={() => {
                                      form.setValue("clientName", client.name);
                                      form.setValue("clientPhone", client.phone);
                                      form.setValue("clientAddress", client.address || "");
                                      field.onChange(client.name);
                                      setIsClientComboboxOpen(false);
                                    }}>
                                    <Check className={cn("mr-2 h-4 w-4", client.name === field.value ? "opacity-100" : "opacity-0")} />
                                    <div><p>{client.name}</p><p className="text-xs text-muted-foreground">{client.rfc}</p></div>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField name="clientPhone" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Teléfono *</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                  )} />

                  <FormField name="responsable" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Responsable / Contacto</FormLabel><FormControl><Input placeholder="Nombre del responsable" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />

                  <FormField name="clientAddress" control={form.control} render={({ field }) => (
                    <FormItem className="lg:col-span-3"><FormLabel>Dirección del Cliente *</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                  )} />

                  <FormField name="serviceAddress" control={form.control} render={({ field }) => (
                    <FormItem className="lg:col-span-3"><FormLabel>Dirección del Servicio (Lugar de ejecución)</FormLabel><FormControl><Input placeholder="Dejar vacío si es la misma" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />

                  <FormField name="date" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Fecha de Emisión</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />

                  <FormField name="technician" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Técnico Asignado</FormLabel><FormControl><Input placeholder="Nombre del técnico" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />

                  <FormField name="status" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Estado de la OT</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="Pendiente">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-gray-400 inline-block"/>Pendiente</span>
                          </SelectItem>
                          <SelectItem value="Asignada">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-sky-500 inline-block"/>Asignada</span>
                          </SelectItem>
                          <SelectItem value="En Proceso">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-blue-500 inline-block"/>En Proceso</span>
                          </SelectItem>
                          <SelectItem value="En Espera">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-orange-500 inline-block"/>En Espera</span>
                          </SelectItem>
                          <SelectItem value="Completada">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-green-500 inline-block"/>Completada</span>
                          </SelectItem>
                          <SelectItem value="Cancelada">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-red-500 inline-block"/>Cancelada</span>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    <FormMessage /></FormItem>
                  )} />
                </div>
              </div>

              {/* Detalles del Servicio */}
              <div className="border p-4 rounded-lg">
                <h3 className="text-lg font-medium mb-4">Detalles del Servicio</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <FormField name="tipoServicio" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Tipo de Servicio</FormLabel><FormControl><Input {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="tipoTrabajo" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Tipo de Trabajo</FormLabel><FormControl><Input {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="equipoLugar" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Equipo / Lugar</FormLabel><FormControl><Input {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>
                  )} />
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

              {/* Items — SIN precio */}
              <div className="border p-4 rounded-lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-lg font-medium">Ítems de la Orden de Trabajo</h3>
                    <p className="text-xs text-muted-foreground">
                      Haz clic en cualquier partida y usa la <strong>Barra General de Formato</strong> superior para cambiar su alineación, viñetas o acomodo.
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {fields.map((field, index) => {
                    const watchedItem = form.watch(`items.${index}`);
                    const subs = watchedItem?.subItems || [];
                    const isFocused = activeField?.type === "item" && activeField.index === index;
                    return (
                    <div key={field.id} className="rounded-lg border bg-card p-2.5 space-y-2">
                    <div className="flex items-start gap-2">
                      <FormField name={`items.${index}.description`} control={form.control} render={({ field }) => (
                        <FormItem className="flex-grow min-w-0">
                          <FormLabel className="text-xs">Descripción de Partida #{index + 1}</FormLabel>
                          <FormControl>
                            <Textarea
                              placeholder="Descripción detallada del ítem o actividad..."
                              onFocus={() => setActiveField({ type: "item", index })}
                              className={cn(
                                "min-h-[54px] resize-y py-1.5 leading-relaxed transition-shadow",
                                isFocused && "ring-2 ring-blue-500/40 border-blue-400",
                                getTextAlignClass((watchedItem?.textAlign as PdfTextAlign) || "justify"),
                                getFontStyleClass((watchedItem?.fontStyle as PdfFontStyle) || "normal")
                              )}
                              {...field}
                            />
                          </FormControl>
                        </FormItem>
                      )} />
                      <FormField name={`items.${index}.unidad`} control={form.control} render={({ field }) => (
                        <FormItem className="w-20 shrink-0"><FormLabel className="text-xs">Unidad</FormLabel>
                          <FormControl><Input placeholder="PZA" {...field} /></FormControl>
                        </FormItem>
                      )} />
                      <FormField name={`items.${index}.quantity`} control={form.control} render={({ field }) => (
                        <FormItem className="w-24 shrink-0"><FormLabel className="text-xs">Cant.</FormLabel>
                          <FormControl><Input type="number" placeholder="1" {...field} /></FormControl>
                        </FormItem>
                      )} />
                      <Button type="button" variant="destructive" size="icon" className="mt-6 shrink-0" onClick={() => remove(index)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    {subs.length > 0 && (
                      <div className="ml-4 border-l-2 border-blue-200 pl-3 space-y-2 pt-1">
                        <p className="text-[11px] font-semibold uppercase text-blue-600">
                          Sub-partidas ({subs.length})
                        </p>
                        {subs.map((s, sIdx) => {
                          const isSubFocused = activeField?.type === "subItem" && activeField.index === index && activeField.subIndex === sIdx;
                          return (
                          <div key={sIdx} className="flex items-start gap-2 text-xs">
                            <span className="w-8 pt-2 shrink-0 font-mono font-semibold text-blue-700">{index + 1}.{sIdx + 1}</span>
                            <div className="flex-grow min-w-0">
                              <Textarea
                                value={s.description || ""}
                                onFocus={() => setActiveField({ type: "subItem", index, subIndex: sIdx })}
                                onChange={(e) =>
                                  form.setValue(`items.${index}.subItems.${sIdx}.description`, e.target.value, { shouldDirty: true })
                                }
                                className={cn(
                                  "min-h-[40px] resize-y py-1 text-xs leading-relaxed transition-shadow",
                                  isSubFocused && "ring-2 ring-blue-500/40 border-blue-400",
                                  getTextAlignClass((s.textAlign as PdfTextAlign) || "justify"),
                                  getFontStyleClass((s.fontStyle as PdfFontStyle) || "normal")
                                )}
                              />
                            </div>
                            <Input
                              value={s.unidad || "PZA"}
                              onChange={(e) =>
                                form.setValue(`items.${index}.subItems.${sIdx}.unidad`, e.target.value, { shouldDirty: true })
                              }
                              className="w-20 shrink-0 h-8 text-xs text-center mt-1"
                            />
                            <Input
                              type="number"
                              value={s.quantity ?? 1}
                              onChange={(e) =>
                                form.setValue(`items.${index}.subItems.${sIdx}.quantity`, parseFloat(e.target.value) || 1, { shouldDirty: true })
                              }
                              className="w-20 shrink-0 h-8 text-xs text-center mt-1"
                            />
                          </div>
                          );
                        })}
                      </div>
                    )}
                    </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-4 mt-4 pt-4 border-t">
                  <Popover open={isComboboxOpen} onOpenChange={setIsComboboxOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" role="combobox" className="w-[300px] justify-between">
                        Agregar ítem del catálogo...
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                      <Command>
                        <CommandInput placeholder="Buscar por nombre o SKU..." />
                        <CommandList>
                          <CommandEmpty>No se encontraron ítems.</CommandEmpty>
                          <CommandGroup heading="Servicios">
                            {services.map((s) => (
                              <CommandItem key={s.id} value={`${s.title} ${s.sku}`} onSelect={() => handleItemSelect(s.id!, "service")}>
                                <Check className={cn("mr-2 h-4 w-4", "opacity-0")} />{s.title}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                          <CommandGroup heading="Refacciones">
                            {spareParts.map((p) => (
                              <CommandItem key={p.id} value={`${p.name} ${p.brand} ${p.sku}`} onSelect={() => handleItemSelect(p.id!, "part")}>
                                <Check className={cn("mr-2 h-4 w-4", "opacity-0")} />{p.name} ({p.brand})
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>

                  <Button type="button" variant="outline" onClick={() => append({ description: "", quantity: 1, unidad: "PZA" })}>
                    <PlusCircle className="mr-2 h-4 w-4" /> Agregar Ítem Manual
                  </Button>
                </div>
                {form.formState.errors.items && (
                  <p className="text-sm font-medium text-destructive mt-2">
                    {form.formState.errors.items?.root?.message || form.formState.errors.items.message}
                  </p>
                )}
              </div>

              {/* Observaciones */}
              <div className="border p-4 rounded-lg">
                <FormField name="observations" control={form.control} render={({ field }) => {
                  const isObsFocused = activeField?.type === "observations";
                  return (
                  <FormItem>
                    <FormLabel>Comentarios y Diagnóstico</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Añadir notas, observaciones o diagnóstico..."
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
              </div>
            </div>

            <DialogFooter className="p-6 bg-muted/30 border-t mt-6 flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 mr-auto"
                onClick={() => setIsPreviewOpen(true)}
              >
                <Eye className="h-4 w-4" />
                Vista Previa del Documento (PDF)
              </Button>
              <div className="flex items-center gap-2">
                <DialogClose asChild><Button type="button" variant="ghost">Cancelar</Button></DialogClose>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Guardar Orden de Trabajo
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>

        <PdfPreviewDialog
          isOpen={isPreviewOpen}
          onOpenChange={setIsPreviewOpen}
          title={`Vista Previa — Orden de Trabajo ${otLabel}`}
          fileName={`OT-${workOrder?.otNumber || "VISTA-PREVIA"}.pdf`}
          generateDoc={() => {
            const vals = form.getValues();
            return generateWorkOrderPDFDoc({
              id: workOrder?.id || "preview",
              otNumber: workOrder?.otNumber || "OT-VISTA-PREVIA",
              userId: workOrder?.userId || "",
              quoteId: workOrder?.quoteId || "",
              quoteNumber: workOrder?.quoteNumber || "",
              clientName: vals.clientName || "CLIENTE DE EJEMPLO",
              clientPhone: vals.clientPhone || "",
              clientAddress: vals.clientAddress || "",
              serviceAddress: vals.serviceAddress || "",
              responsable: vals.responsable || "",
              date: vals.date || formatDate(new Date()),
              status: vals.status || "Pendiente",
              technician: vals.technician || "",
              technicianId: vals.technicianId || "",
              tipoServicio: vals.tipoServicio || "",
              tipoTrabajo: vals.tipoTrabajo || "",
              equipoLugar: vals.equipoLugar || "",
              items: (vals.items || []).map((it) => ({
                description: it.description || "",
                quantity: Number(it.quantity) || 1,
                unit: it.unidad || "PZA",
                unidad: it.unidad || "PZA",
                textAlign: it.textAlign || "justify",
                fontStyle: it.fontStyle || "normal",
                subItems: (it.subItems || []).map((s) => ({
                  description: s.description || "",
                  quantity: Number(s.quantity) || 1,
                  unit: s.unidad || "PZA",
                  unidad: s.unidad || "PZA",
                  textAlign: s.textAlign || "justify",
                  fontStyle: s.fontStyle || "normal",
                })),
              })),
              observations: vals.observations || "",
              observationsAlign: vals.observationsAlign || "justify",
              observationsFontStyle: vals.observationsFontStyle || "normal",
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
