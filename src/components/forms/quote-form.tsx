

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
import { Loader2, PlusCircle, Trash2, Check, ChevronsUpDown, History, FileSpreadsheet, Upload, ChevronRight, ChevronDown, Sparkles, Eye } from "lucide-react";
import * as XLSX from "xlsx";
import { buildTemplateRows, parseQuoteItemsRows } from "@/lib/quote-excel";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import type { Quote } from "@/components/admin/quote-manager";
import { getValidQuoteTransitions, generateQuotePDFDoc } from "@/components/admin/quote-manager";
import { DocumentTextToolbar, GeneralDocumentToolbar, getTextAlignClass, getFontStyleClass, type ActiveTextFieldTarget } from "@/components/ui/document-text-toolbar";
import { PdfPreviewDialog } from "@/components/ui/pdf-preview-dialog";
import { formatStandardDocumentText, type PdfTextAlign, type PdfFontStyle } from "@/lib/pdf-text-utils";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import type { Service } from "@/components/admin/service-manager";
import { collection, onSnapshot, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { SparePart } from "../admin/spare-parts-manager";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Command, CommandInput, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { Separator } from "../ui/separator";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { Client } from "../admin/client-manager";



const quoteSubItemSchema = z.object({
  description: z.string().min(1, "Descripción requerida."),
  quantity: z.coerce.number().min(0.01, "Cantidad requerida."),
  price: z.coerce.number().min(0, "Precio no puede ser negativo."),
  unidad: z.string().optional(),
  textAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  fontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
});

const quoteItemSchema = z.object({
  description: z.string().min(1, "La descripción es requerida."),
  quantity: z.coerce.number().min(0, ""),
  price: z.coerce.number().min(0, "El precio no puede ser negativo."),
  unidad: z.string().optional(),
  textAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  fontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
  subItems: z.array(quoteSubItemSchema).optional(),
});

const quoteFormSchema = z.object({
  clientName: z.string().min(2, "El nombre del cliente es requerido."),
  clientPhone: z.string().min(10, "El teléfono debe tener al menos 10 dígitos."),
  clientEmail: z.string().email({ message: "Correo inválido." }).optional().or(z.literal('')),
  clientAddress: z.string().min(1, "La dirección es requerida."),
  serviceAddress: z.string().optional().or(z.literal('')),
  responsable: z.string().optional().or(z.literal('')),
  hideClientPhone: z.boolean().default(false),
  date: z.string().min(1, "La fecha es requerida."),
  status: z.enum(["Borrador", "Enviada", "Aceptada", "Rechazada", "Pagada"]),
  tipoServicio: z.string().optional(),
  tipoTrabajo: z.string().optional(),
  equipoLugar: z.string().optional(),
  shortDescription: z.string().optional().or(z.literal('')),
  items: z.array(quoteItemSchema).min(1, "Debe agregar al menos un ítem."),
  expirationDate: z.string().optional(),
  rfc: z.string().optional(),
  observations: z.string().optional(),
  observationsAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  observationsFontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
  policies: z.string().optional(),
  policiesAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  policiesFontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
  paymentTerms: z.string().optional(),
  paymentTermsAlign: z.enum(["justify", "left", "center", "right"]).optional(),
  paymentTermsFontStyle: z.enum(["normal", "bold", "italic", "bolditalic"]).optional(),
  iva: z.coerce.number().min(0, "El IVA no puede ser negativo.").default(16),
});

type QuoteFormValues = z.infer<typeof quoteFormSchema>;

interface QuoteFormProps {
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  onSave?: (quote: Omit<Quote, 'id' | 'quoteNumber' | 'userId' | 'subtotal' | 'total' | 'history'> & { subtotal: number, total: number }) => void;
  quote?: Partial<Quote> | null;
  userRole?: 'admin' | 'employee';
}

const formatDate = (date: Date) => {
    const userTimezoneOffset = date.getTimezoneOffset() * 60000;
    const localDate = new Date(date.getTime() - userTimezoneOffset);
    return localDate.toISOString().split('T')[0];
};

const today = new Date();
const expiration = new Date();
expiration.setDate(today.getDate() + 15);

const defaultPolicies = `1- EQUIPO NUEVO: La garantía para equipos de refrigeración suministrados por nosotros cubre defectos de fabricación por un período de 1 año a partir de la fecha de instalación. Para componentes específicos como compresores, la garantía puede extenderse hasta 5 años para uso residencial y 3 años para uso comercial o público. Es obligatorio realizar un mínimo de 2 mantenimientos preventivos anuales para mantener la validez de esta garantía. Aplican restricciones según los términos y condiciones del fabricante. Para otros equipos suministrados por nosotros, la garantía será la que brinde el fabricante, y los alcances de la misma estarán sujetos a lo determinado por dicho fabricante.
2- INSTALACIÓN DE EQUIPOS: Ofrecemos una garantía de 90 días por la mano de obra en la instalación de equipos, siempre que haya sido realizada por nuestros técnicos especializados. Esta garantía cubre cualquier defecto o falla derivada directamente de la instalación. Sin embargo, no se cubren daños resultantes del uso indebido, modificaciones no autorizadas, o condiciones ambientales adversas no reportadas previamente.
3- MANTENIMIENTO PREVENTIVO Y/O CORRECTIVO: Nuestros servicios de mantenimiento preventivo y/o correctivo están respaldados por una garantía de 60 días sobre la mano de obra efectuada. Esta garantía se limita a los trabajos específicos realizados y no cubre componentes que no hayan sido objeto de mantenimiento o revisión. Adicionalmente, no se garantiza contra fallos originados por un uso inadecuado, negligencia o falta de mantenimiento regular.
4- REFACCIONES Y PIEZAS DE REEMPLAZO: La garantía sobre refacciones y piezas de reemplazo será la que determine el fabricante correspondiente. Las piezas electrónicas, como tarjetas de control y circuitos, no cuentan con garantía, a menos que se especifique explícitamente. Es responsabilidad del cliente asegurarse de que el equipo esté correctamente instalado y mantenido para evitar daños que invaliden la garantía.
5- SISTEMAS ELÉCTRICOS Y ELECTRÓNICOS: Ofrecemos 60 días de garantía limitada sobre instalaciones eléctricas y electrónicas, bajo la condición de que el sistema cuente con una correcta tierra física y cumpla con todas las normativas de seguridad aplicables. Cualquier alteración o instalación incorrecta que no haya sido realizada por nuestros especialistas anulará esta garantía.
6- INSTALACIONES GENERALES Y SISTEMAS DEFECTUOSOS: Proporcionamos una garantía de 60 días para cualquier trabajo de instalación o reparación realizado por nuestro equipo, siempre y cuando los defectos sean atribuibles a una ejecución incorrecta. Esta garantía no cubre daños posteriores ocasionados por factores externos, negligencia del usuario o intervenciones de terceros.
7- CONDICIONES GENERALES: Las garantías mencionadas no aplican en situaciones de mal uso, desgaste natural, accidentes, daños por condiciones ambientales extremas, o intervenciones no autorizadas. Todas las garantías están sujetas a los términos y condiciones establecidos en el contrato de servicio, así como a la normativa vigente en la materia. Es responsabilidad del cliente seguir las recomendaciones de mantenimiento proporcionadas por nosotros para garantizar la durabilidad y correcto funcionamiento de los equipos e instalaciones.`;

const defaultPaymentTerms = `Formas de Pago: Transferencia Bancaria / Depósitos
Banco: Banco Mercantil del Norte, BANORTE
Cuenta: 1053332481
Clabe Interbancaria: 072 910 01053332481 1
Beneficiario: LEBAREF SERVICIO DE MANTENIMIENTO GENERAL
RFC: LSM150727IP0`;

const defaultValues: QuoteFormValues = {
  clientName: "",
  clientPhone: "",
  clientEmail: "",
  clientAddress: "",
  serviceAddress: "",
  responsable: "",
  hideClientPhone: false,
  date: formatDate(new Date()),
  status: "Borrador",
  tipoServicio: "Correctivo",
  tipoTrabajo: "",
  equipoLugar: "",
  shortDescription: "",
  items: [],
  expirationDate: formatDate(expiration),
  rfc: "",
  observations: "",
  observationsAlign: "justify",
  observationsFontStyle: "normal",
  policies: defaultPolicies,
  policiesAlign: "justify",
  policiesFontStyle: "normal",
  paymentTerms: defaultPaymentTerms,
  paymentTermsAlign: "justify",
  paymentTermsFontStyle: "normal",
  iva: 16,
};

export function QuoteForm({ 
  isOpen = true, 
  onOpenChange = () => {}, 
  onSave = async () => {}, 
  quote = null, 
  userRole 
}: QuoteFormProps) {
  const { user } = useAuth();
  const [userCustomPolicies, setUserCustomPolicies] = useState<string | null>(null);
  const [userProfileName, setUserProfileName] = useState<string>("");
  const [isSavingPolicies, setIsSavingPolicies] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isComboboxOpen, setIsComboboxOpen] = useState(false);
  const [isClientComboboxOpen, setIsClientComboboxOpen] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Record<number, boolean>>({});
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [globalAlign, setGlobalAlign] = useState<PdfTextAlign>("justify");
  const [globalFontStyle, setGlobalFontStyle] = useState<PdfFontStyle>("normal");
  const [activeField, setActiveField] = useState<
    | { type: "item"; index: number }
    | { type: "subItem"; index: number; subIndex: number }
    | { type: "observations" }
    | { type: "policies" }
    | { type: "paymentTerms" }
    | null
  >(null);
  const isAdmin = userRole === 'admin';
  const { toast } = useToast();

  // Cargar las garantías y el nombre de perfil del usuario autenticado
  useEffect(() => {
    if (!user?.uid) return;
    const userDocRef = doc(db, "users", user.uid);
    getDoc(userDocRef)
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const name = data.displayName || data.name || user.displayName || "";
          if (name) {
            setUserProfileName(name);
          }
          const savedPolicies = data.customPolicies || data.preferences?.customPolicies;
          if (savedPolicies && typeof savedPolicies === "string") {
            setUserCustomPolicies(savedPolicies);
          }
        }
      })
      .catch((err) => {
        console.warn("No se pudieron cargar los datos del usuario:", err);
      });
  }, [user?.uid, user?.displayName]);

  const toggleExpand = (index: number) => {
    setExpandedItems(prev => ({ ...prev, [index]: !prev[index] }));
  };

  // ─── Excel helpers ────────────────────────────────────────────────────────
  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet(buildTemplateRows());
    // Ajustar anchos de columna
    ws['!cols'] = [{ wch: 8 }, { wch: 55 }, { wch: 12 }, { wch: 12 }, { wch: 18 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Partidas");
    XLSX.writeFile(wb, "plantilla_cotizacion.xlsx");
    toast({ title: "Plantilla descargada", description: "Usa la columna \"No.\" como 1, 2, 3… para partidas y 2.1, 2.2… para sub-partidas. Luego impórtalo con \"Importar Excel\"." });
  };

  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows: (string | number)[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        const result = parseQuoteItemsRows(rows);
        if (result.items.length === 0) {
          toast({ title: "Sin datos", description: "El archivo no contiene partidas válidas. Verifica que exista la columna \"Descripción\" en el encabezado.", variant: "destructive" });
          return;
        }
        result.items.forEach(item => append(item));
        const subText = result.subPartidas > 0 ? ` y ${result.subPartidas} sub-partida(s)` : "";
        const warn = result.orphanSubs > 0 ? ` ${result.orphanSubs} sub-partida(s) sin partida principal se agregaron como partidas.` : "";
        toast({ title: `✅ ${result.partidas} partida(s)${subText} importada(s)`, description: `Las partidas del Excel han sido agregadas a la cotización.${warn}` });
      } catch (err) {
        console.error("Error al importar Excel:", err);
        toast({ title: "Error al leer el archivo", description: "Verifica que sea un archivo .xlsx o .xls válido.", variant: "destructive" });
      }
    };
    reader.readAsArrayBuffer(file);
    // Limpiar el input para permitir reimportar el mismo archivo
    e.target.value = "";
  };


  useEffect(() => {
      const qServices = collection(db, "services");
      const unsubscribeServices = onSnapshot(qServices, (snapshot) => {
          setServices(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Service)));
      }, (error) => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({
                path: 'services',
                operation: 'list',
            }));
      });

      const qParts = collection(db, "spare_parts");
      const unsubscribeParts = onSnapshot(qParts, (snapshot) => {
        setSpareParts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SparePart)));
    }, (error) => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({
            path: 'spare_parts',
            operation: 'list',
        }));
    });
      
    let unsubscribeClients = () => {};
    if (userRole) {
      const qClients = collection(db, "clients");
      unsubscribeClients = onSnapshot(qClients, (snapshot) => {
        const clientsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Client));
        setClients(clientsData);
      }, (error) => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({
            path: 'clients',
            operation: 'list',
        }));
      });
    }

      return () => {
        unsubscribeServices();
        unsubscribeParts();
        unsubscribeClients();
      }
  }, [userRole]);

  const form = useForm<QuoteFormValues>({
    resolver: zodResolver(quoteFormSchema),
    defaultValues: defaultValues,
  });
  
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "items"
  });

  useEffect(() => {
    if (isOpen) {
      if (quote) {
        // When editing, explicitly set form values from the quote prop to avoid issues.
        form.reset({
          clientName: quote.clientName || "",
          clientPhone: quote.clientPhone || "",
          clientEmail: quote.clientEmail || "",
          clientAddress: quote.clientAddress || "",
          serviceAddress: quote.serviceAddress || "",
          responsable: quote.responsable || "",
          hideClientPhone: quote.hideClientPhone || false,
          date: quote.date ? new Date(quote.date).toISOString().split('T')[0] : formatDate(new Date()),
          status: quote.status || "Borrador",
          tipoServicio: quote.tipoServicio || "Correctivo",
          tipoTrabajo: quote.tipoTrabajo || "",
          equipoLugar: quote.equipoLugar || "",
          shortDescription: quote.shortDescription || "",
          items: quote.items || [],
          expirationDate: quote.expirationDate ? new Date(quote.expirationDate).toISOString().split('T')[0] : formatDate(expiration),
          rfc: quote.rfc || "",
          observations: quote.observations || "",
          observationsAlign: quote.observationsAlign || "justify",
          observationsFontStyle: quote.observationsFontStyle || "normal",
          policies: quote.policies || userCustomPolicies || defaultPolicies,
          policiesAlign: quote.policiesAlign || "justify",
          policiesFontStyle: quote.policiesFontStyle || "normal",
          paymentTerms: quote.paymentTerms || defaultPaymentTerms,
          paymentTermsAlign: quote.paymentTermsAlign || "justify",
          paymentTermsFontStyle: quote.paymentTermsFontStyle || "normal",
          iva: quote.iva ?? 16,
        });
      } else {
        // When creating a new quote, use the default values with the user's custom policies and profile name.
        form.reset({
          ...defaultValues,
          responsable: userProfileName || user?.displayName || "",
          policies: userCustomPolicies || defaultPolicies,
        });
      }
    }
  }, [quote, isOpen, form, userCustomPolicies, userProfileName, user?.displayName]);

  // Si las garantías del usuario se cargan después de abrir una nueva cotización, sincronizarlas
  useEffect(() => {
    if (isOpen && !quote && userCustomPolicies) {
      const currentVal = form.getValues("policies");
      if (!currentVal || currentVal === defaultPolicies) {
        form.setValue("policies", userCustomPolicies);
      }
    }
  }, [userCustomPolicies, isOpen, quote, form]);

  // Sincronizar el nombre del responsable cuando cargue el perfil en una nueva cotización
  useEffect(() => {
    if (isOpen && !quote && userProfileName) {
      const currentVal = form.getValues("responsable");
      if (!currentVal) {
        form.setValue("responsable", userProfileName);
      }
    }
  }, [userProfileName, isOpen, quote, form]);

  const items = form.watch('items');
  const ivaPercentage = form.watch('iva');
  
  const subtotal = (items || []).reduce((sum, item) => {
    const hasSubItems = item.subItems && item.subItems.length > 0;
    if (hasSubItems) {
      return sum + (item.subItems || []).reduce((s, si) => s + (si.quantity || 0) * (si.price || 0), 0);
    }
    return sum + (item.quantity || 0) * (item.price || 0);
  }, 0);
  const ivaAmount = subtotal * (ivaPercentage / 100);
  const total = subtotal + ivaAmount;

  const onSubmit = async (data: QuoteFormValues) => {
    setIsSubmitting(true);
    const up = (v?: string) => (v ? v.toLocaleUpperCase('es-MX') : v || '');
    const normalizedData: QuoteFormValues = {
      ...data,
      clientName: up(data.clientName),
      clientAddress: up(data.clientAddress),
      serviceAddress: up(data.serviceAddress),
      responsable: up(data.responsable),
      rfc: up(data.rfc),
      tipoServicio: up(data.tipoServicio),
      tipoTrabajo: up(data.tipoTrabajo),
      equipoLugar: up(data.equipoLugar),
      shortDescription: up(data.shortDescription),
      observations: data.observations ? up(formatStandardDocumentText(data.observations)) : up(data.observations),
      policies: up(data.policies),
      paymentTerms: up(data.paymentTerms),
      observationsAlign: data.observationsAlign || "justify",
      policiesAlign: data.policiesAlign || "justify",
      paymentTermsAlign: data.paymentTermsAlign || "justify",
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
    await onSave({ ...normalizedData, subtotal, total });
    setIsSubmitting(false);
    onOpenChange(false);
  };
  
  const handleItemSelect = (itemId: string, type: 'service' | 'part') => {
    if (type === 'service') {
        const service = services.find(s => s.id === itemId);
        if (service) {
          append({ description: service.title, quantity: 1, price: service.price, unidad: 'Servicio' });
        }
    } else {
        const part = spareParts.find(p => p.id === itemId);
        if (part) {
            append({ description: part.name, quantity: 1, price: part.price, unidad: 'PZA' });
        }
    }
    setIsComboboxOpen(false);
  };

  const quoteIdDisplay = quote?.quoteNumber
    ? /^\d+$/.test(String(quote.quoteNumber))
      ? `C01-${String(quote.quoteNumber).padStart(4, "0")}`
      : String(quote.quoteNumber)
    : "Nueva Cotización";

  const watchedObservations = form.watch("observations");
  const watchedObservationsAlign = (form.watch("observationsAlign") as PdfTextAlign) || "justify";
  const watchedObservationsFontStyle = (form.watch("observationsFontStyle") as PdfFontStyle) || "normal";
  const watchedPolicies = form.watch("policies");
  const watchedPoliciesAlign = (form.watch("policiesAlign") as PdfTextAlign) || "justify";
  const watchedPoliciesFontStyle = (form.watch("policiesFontStyle") as PdfFontStyle) || "normal";
  const watchedPaymentTerms = form.watch("paymentTerms");
  const watchedPaymentTermsAlign = (form.watch("paymentTermsAlign") as PdfTextAlign) || "justify";
  const watchedPaymentTermsFontStyle = (form.watch("paymentTermsFontStyle") as PdfFontStyle) || "normal";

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
    if (activeField.type === "subItem") {
      const { index: idx, subIndex: sIdx } = activeField;
      const sub = items?.[idx]?.subItems?.[sIdx];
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
    if (activeField.type === "policies") {
      return {
        id: "policies",
        label: "Garantías",
        getValue: () => watchedPolicies || "",
        setValue: (val) => form.setValue("policies", val, { shouldDirty: true }),
        getAlign: () => watchedPoliciesAlign,
        setAlign: (al) => form.setValue("policiesAlign", al, { shouldDirty: true }),
        getFontStyle: () => watchedPoliciesFontStyle,
        setFontStyle: (st) => form.setValue("policiesFontStyle", st, { shouldDirty: true }),
      };
    }
    if (activeField.type === "paymentTerms") {
      return {
        id: "paymentTerms",
        label: "Condiciones de Pago",
        getValue: () => watchedPaymentTerms || "",
        setValue: (val) => form.setValue("paymentTerms", val, { shouldDirty: true }),
        getAlign: () => watchedPaymentTermsAlign,
        setAlign: (al) => form.setValue("paymentTermsAlign", al, { shouldDirty: true }),
        getFontStyle: () => watchedPaymentTermsFontStyle,
        setFontStyle: (st) => form.setValue("paymentTermsFontStyle", st, { shouldDirty: true }),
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
    form.setValue("policiesAlign", newAlign, { shouldDirty: true });
    form.setValue("paymentTermsAlign", newAlign, { shouldDirty: true });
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
    form.setValue("policiesAlign", "justify", { shouldDirty: true });
    form.setValue("paymentTermsAlign", "justify", { shouldDirty: true });
    toast({
      title: "Formato Estándar Aplicado a Todo el Documento",
      description: "Todas las partidas, sub-partidas y textos han sido acomodados y justificados bajo el estándar LEBAREF.",
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] lg:max-w-[1200px] p-0">
        <DialogHeader className="p-6 pb-0 flex flex-row items-start justify-between gap-4 pr-12">
          <div>
            <DialogTitle>{quote?.id ? `Editar Cotización #${quoteIdDisplay}` : "Crear Nueva Cotización"}</DialogTitle>
            <DialogDescription>Complete los detalles para generar el documento de cotización.</DialogDescription>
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
            
              {/* Client and Date Info */}
              <div className="border p-4 rounded-lg">
                <h3 className="text-lg font-medium mb-4">Información General</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                 <FormField
                    name="clientName"
                    control={form.control}
                    render={({ field }) => (
                        <FormItem className="flex flex-col">
                        <FormLabel>Cliente</FormLabel>
                        <Popover open={isClientComboboxOpen} onOpenChange={setIsClientComboboxOpen}>
                            <PopoverTrigger asChild>
                            <FormControl>
                                <Button
                                variant="outline"
                                role="combobox"
                                className={cn(
                                    "w-full justify-between font-normal",
                                    !field.value && "text-muted-foreground"
                                )}
                                >
                                <span className="truncate">{field.value || "Seleccionar o escribir un cliente"}</span>
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                </Button>
                            </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                            <Command filter={(value, search) => {
                                const clientName = value.split('||')[0];
                                if (clientName.toLowerCase().includes(search.toLowerCase())) return 1;
                                return 0;
                            }}>
                                <CommandInput
                                placeholder="Buscar cliente por nombre o RFC..."
                                onValueChange={(search) => {
                                    field.onChange(search);
                                }}
                                />
                                <CommandList>
                                <CommandEmpty>No se encontró cliente. Puede crear uno nuevo al terminar de escribir.</CommandEmpty>
                                <CommandGroup>
                                    {clients.map((client) => (
                                    <CommandItem
                                        value={`${client.name}||${client.rfc}`}
                                        key={client.id}
                                        onSelect={() => {
                                            form.setValue("clientName", client.name);
                                            form.setValue("clientPhone", client.phone);
                                            form.setValue("clientAddress", client.address || "");
                                            form.setValue("clientEmail", client.email || "");
                                            form.setValue("rfc", client.rfc || "");
                                            field.onChange(client.name);
                                            setIsClientComboboxOpen(false);
                                        }}
                                    >
                                        <Check
                                        className={cn(
                                            "mr-2 h-4 w-4",
                                            client.name === field.value ? "opacity-100" : "opacity-0"
                                        )}
                                        />
                                        <div>
                                            <p>{client.name}</p>
                                            <p className="text-xs text-muted-foreground">{client.rfc}</p>
                                        </div>
                                    </CommandItem>
                                    ))}
                                </CommandGroup>
                                </CommandList>
                            </Command>
                            </PopoverContent>
                        </Popover>
                         <FormMessage />
                         </FormItem>
                      )}
                      />
                      <div className="flex flex-col gap-2">
                    <FormField name="clientPhone" control={form.control} render={({ field }) => (
                        <FormItem>
                          <FormLabel>Teléfono del Cliente (Opcional)</FormLabel>
                          <FormControl><Input {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                    )} />
                    <FormField name="hideClientPhone" control={form.control} render={({ field }) => (
                        <FormItem className="flex items-center space-x-2 space-y-0 mt-2">
                          <FormControl>
                            <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                          </FormControl>
                          <FormLabel className="text-xs cursor-pointer">Ocultar teléfono en PDF</FormLabel>
                        </FormItem>
                    )} />
                  </div>
                  <FormField name="responsable" control={form.control} render={({ field }) => (
                      <FormItem>
                        <FormLabel>Responsable (Contacto/Atención)</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="Nombre del responsable" 
                            {...field} 
                            readOnly 
                            className="bg-muted/50 cursor-not-allowed font-medium text-foreground select-none" 
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                   )} />
                   <FormField name="clientEmail" control={form.control} render={({ field }) => (
                     <FormItem><FormLabel>Email (Opcional)</FormLabel><FormControl><Input type="email" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="rfc" control={form.control} render={({ field }) => (
                     <FormItem><FormLabel>RFC (Opcional)</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="status" control={form.control} render={({ field }) => {
                    const currentStatus = quote?.status || "Borrador";
                    const options = quote 
                      ? Array.from(new Set([field.value, ...getValidQuoteTransitions(currentStatus)]))
                      : ["Borrador", "Enviada"];

                    return (
                      <FormItem><FormLabel>Estado</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                          <SelectContent>
                            {options.map((opt) => (
                              <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      <FormMessage /></FormItem>
                    );
                  }} />
                   <FormField name="clientAddress" control={form.control} render={({ field }) => (
                      <FormItem className="lg:col-span-3"><FormLabel>Dirección Fiscal del Cliente</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                   <FormField name="serviceAddress" control={form.control} render={({ field }) => (
                      <FormItem className="lg:col-span-3"><FormLabel>Dirección del Servicio (Lugar de ejecución)</FormLabel><FormControl><Input placeholder="Dejar vacío si es la misma que la fiscal" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="date" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Fecha de Emisión</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="expirationDate" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Fecha de Vencimiento</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField name="shortDescription" control={form.control} render={({ field }) => (
                    <FormItem><FormLabel>Breve descripción de la cotización</FormLabel><FormControl><Input placeholder="Ej. Mantenimiento Chiller Edificio B" {...field} value={field.value || ''} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
              </div>
              
              <div className="border p-4 rounded-lg">
                <h3 className="text-lg font-medium mb-4">Detalles del Servicio</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormField name="tipoServicio" control={form.control} render={({ field }) => (
                        <FormItem><FormLabel>Tipo de Servicio</FormLabel><FormControl><Input {...field} value={field.value || ''} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField name="tipoTrabajo" control={form.control} render={({ field }) => (
                        <FormItem><FormLabel>Tipo de Trabajo</FormLabel><FormControl><Input {...field} value={field.value || ''} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField name="equipoLugar" control={form.control} render={({ field }) => (
                        <FormItem><FormLabel>Equipo/Lugar</FormLabel><FormControl><Input {...field} value={field.value || ''} /></FormControl><FormMessage /></FormItem>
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

              {/* Items Section */}
              <div className="border p-4 rounded-lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-lg font-medium">Partidas de la Cotización</h3>
                    <p className="text-xs text-muted-foreground">
                      Haz clic en cualquier partida o sub-partida y usa la <strong>Barra General de Formato</strong> superior para cambiar su alineación, viñetas o acomodo.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">{fields.length} partida(s)</span>
                  </div>
                </div>

                {/* Column headers */}
                {fields.length > 0 && (
                  <div className="hidden md:grid grid-cols-[auto_1fr_80px_90px_110px_36px] gap-2 mb-1 px-1">
                    <div className="w-8" />
                    <span className="text-xs font-medium text-muted-foreground">Descripción</span>
                    <span className="text-xs font-medium text-muted-foreground">Unidad</span>
                    <span className="text-xs font-medium text-muted-foreground">Cant.</span>
                    <span className="text-xs font-medium text-muted-foreground">Precio Unit.</span>
                    <div />
                  </div>
                )}

                <div className="space-y-2">
                  {fields.map((field, index) => {
                    const watchedItem = form.watch(`items.${index}`);
                    const hasSubItems = (watchedItem?.subItems?.length ?? 0) > 0;
                    const isExpanded = !!expandedItems[index];
                    const itemSubtotal = hasSubItems
                      ? (watchedItem?.subItems || []).reduce((s, si) => s + (si.quantity || 0) * (si.price || 0), 0)
                      : (watchedItem?.quantity || 0) * (watchedItem?.price || 0);

                    return (
                      <div key={field.id} className="rounded-lg border bg-card overflow-hidden">
                        {/* ── Fila principal de la partida ── */}
                        <div className="flex items-start gap-2 p-2">
                          {/* Botón expandir sub-partidas */}
                          <button
                            type="button"
                            onClick={() => toggleExpand(index)}
                            title={isExpanded ? "Colapsar sub-partidas" : "Expandir sub-partidas"}
                            className={cn(
                              "flex-shrink-0 mt-6 h-7 w-7 rounded flex items-center justify-center transition-colors",
                              hasSubItems
                                ? "bg-blue-100 text-blue-600 hover:bg-blue-200"
                                : "text-muted-foreground hover:bg-muted"
                            )}
                          >
                            {isExpanded
                              ? <ChevronDown className="h-4 w-4" />
                              : <ChevronRight className="h-4 w-4" />}
                          </button>

                          {/* Descripción */}
                          <FormField name={`items.${index}.description`} control={form.control} render={({ field }) => {
                            const isFocused = activeField?.type === "item" && activeField.index === index;
                            return (
                            <FormItem className="flex-grow min-w-0">
                              <FormLabel className="text-xs">Descripción de Partida #{index + 1}</FormLabel>
                              <FormControl>
                                <Textarea
                                  placeholder="Descripción detallada de la partida (usa Enter para párrafos o viñetas)..."
                                  onFocus={() => setActiveField({ type: "item", index })}
                                  className={cn(
                                    "min-h-[56px] resize-y py-2 leading-relaxed transition-shadow text-justify",
                                    isFocused && "ring-2 ring-blue-500/40 border-blue-400"
                                  )}
                                  {...field}
                                  onBlur={(e) => {
                                    field.onBlur();
                                    const formatted = formatStandardDocumentText(e.target.value || "");
                                    if (formatted !== e.target.value) {
                                      field.onChange(formatted);
                                    }
                                  }}
                                />
                              </FormControl>
                            </FormItem>
                            );
                          }} />

                          {/* Unidad - solo si no tiene sub-partidas */}
                          <FormField name={`items.${index}.unidad`} control={form.control} render={({ field }) => (
                            <FormItem className="w-20 flex-shrink-0">
                              <FormLabel className="text-xs">Unidad</FormLabel>
                              <FormControl>
                                <Input placeholder="PZA" disabled={hasSubItems} className={hasSubItems ? "opacity-40" : ""} {...field} />
                              </FormControl>
                            </FormItem>
                          )} />

                          {/* Cantidad */}
                          <FormField name={`items.${index}.quantity`} control={form.control} render={({ field }) => (
                            <FormItem className="w-[90px] flex-shrink-0">
                              <FormLabel className="text-xs">Cant.</FormLabel>
                              <FormControl>
                                <Input type="number" placeholder="1" disabled={hasSubItems} className={hasSubItems ? "opacity-40" : ""} {...field} />
                              </FormControl>
                            </FormItem>
                          )} />

                          {/* Precio o subtotal si tiene sub-items */}
                          <FormField name={`items.${index}.price`} control={form.control} render={({ field }) => (
                            <FormItem className="w-[110px] flex-shrink-0">
                              <FormLabel className="text-xs">{hasSubItems ? "Subtotal" : "Precio Unit."}</FormLabel>
                              <FormControl>
                                {hasSubItems ? (
                                  <div className="h-9 flex items-center px-3 rounded-md border bg-muted text-sm font-semibold text-green-700">
                                    ${itemSubtotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                                  </div>
                                ) : (
                                  <Input type="number" step="0.01" placeholder="0.00" {...field} />
                                )}
                              </FormControl>
                            </FormItem>
                          )} />

                          {/* Eliminar partida */}
                          <Button
                            type="button"
                            variant="destructive"
                            size="icon"
                            className="flex-shrink-0 mt-6"
                            onClick={() => {
                              remove(index);
                              setExpandedItems(prev => {
                                const next: Record<number, boolean> = {};
                                Object.keys(prev).forEach(k => {
                                  const ki = parseInt(k);
                                  if (ki < index) next[ki] = prev[ki];
                                  else if (ki > index) next[ki - 1] = prev[ki];
                                });
                                return next;
                              });
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>

                        {/* ── Barra de sub-partidas expandible ── */}
                        {isExpanded && (
                          <div className="border-t bg-blue-50/40 px-4 py-3">
                            <div className="flex items-center gap-2 mb-3">
                              <div className="w-1 h-4 rounded-full bg-blue-400" />
                              <span className="text-xs font-semibold text-blue-700 uppercase tracking-wide">
                                Sub-partidas de: {watchedItem?.description || `Partida ${index + 1}`}
                              </span>
                              <span className="text-xs text-blue-500 ml-1">
                                ({watchedItem?.subItems?.length ?? 0})
                              </span>
                            </div>

                            {/* Headers sub-partidas */}
                            {(watchedItem?.subItems?.length ?? 0) > 0 && (
                              <div className="hidden md:grid grid-cols-[1fr_72px_80px_100px_32px] gap-2 mb-1 px-1">
                                <span className="text-xs text-blue-600 font-medium">Descripción</span>
                                <span className="text-xs text-blue-600 font-medium">Unidad</span>
                                <span className="text-xs text-blue-600 font-medium">Cant.</span>
                                <span className="text-xs text-blue-600 font-medium">Precio Unit.</span>
                                <div />
                              </div>
                            )}

                            <div className="space-y-2">
                              {(watchedItem?.subItems || []).map((watchedSub, sIdx) => {
                                const isSubFocused = activeField?.type === "subItem" && activeField.index === index && activeField.subIndex === sIdx;
                                return (
                                <div key={sIdx} className="flex items-start gap-2 pl-2 border-l-2 border-blue-300">
                                  <span className="text-[11px] font-mono font-semibold text-blue-700 pt-2.5 w-7 shrink-0">
                                    {index + 1}.{sIdx + 1}
                                  </span>
                                  <FormField
                                    name={`items.${index}.subItems.${sIdx}.description`}
                                    control={form.control}
                                    render={({ field }) => (
                                      <FormItem className="flex-grow min-w-0">
                                        <FormControl>
                                          <Textarea
                                            placeholder="Descripción de la sub-partida"
                                            onFocus={() => setActiveField({ type: "subItem", index, subIndex: sIdx })}
                                            className={cn(
                                              "min-h-[42px] resize-y py-1.5 text-sm leading-relaxed transition-shadow text-justify",
                                              isSubFocused && "ring-2 ring-blue-500/40 border-blue-400"
                                            )}
                                            {...field}
                                            onBlur={(e) => {
                                              field.onBlur();
                                              const formatted = formatStandardDocumentText(e.target.value || "");
                                              if (formatted !== e.target.value) {
                                                field.onChange(formatted);
                                              }
                                            }}
                                          />
                                        </FormControl>
                                      </FormItem>
                                    )}
                                  />
                                  <FormField
                                    name={`items.${index}.subItems.${sIdx}.unidad`}
                                    control={form.control}
                                    render={({ field }) => (
                                      <FormItem className="w-[72px] flex-shrink-0">
                                        <FormControl><Input placeholder="PZA" className="text-sm" {...field} /></FormControl>
                                      </FormItem>
                                    )}
                                  />
                                  <FormField
                                    name={`items.${index}.subItems.${sIdx}.quantity`}
                                    control={form.control}
                                    render={({ field }) => (
                                      <FormItem className="w-20 flex-shrink-0">
                                        <FormControl><Input type="number" placeholder="1" className="text-sm" {...field} /></FormControl>
                                      </FormItem>
                                    )}
                                  />
                                  <FormField
                                    name={`items.${index}.subItems.${sIdx}.price`}
                                    control={form.control}
                                    render={({ field }) => (
                                      <FormItem className="w-[100px] flex-shrink-0">
                                        <FormControl><Input type="number" step="0.01" placeholder="0.00" className="text-sm" {...field} /></FormControl>
                                      </FormItem>
                                    )}
                                  />
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="flex-shrink-0 text-destructive hover:bg-destructive/10"
                                    onClick={() => {
                                      const current = form.getValues(`items.${index}.subItems`) || [];
                                      form.setValue(`items.${index}.subItems`, current.filter((_, i) => i !== sIdx), { shouldDirty: true });
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                                );
                              })}
                            </div>


                            {/* Botón agregar sub-partida */}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="mt-3 text-blue-600 hover:text-blue-800 hover:bg-blue-100 gap-1.5"
                              onClick={() => {
                                const current = form.getValues(`items.${index}.subItems`) || [];
                                form.setValue(`items.${index}.subItems`, [...current, { description: '', quantity: 1, price: 0, unidad: 'PZA' }], { shouldDirty: true });
                              }}
                            >
                              <PlusCircle className="h-3.5 w-3.5" />
                              Agregar Sub-partida
                            </Button>
                          </div>
                        )}

                        {/* Botón rápido para agregar sub-partida (visible siempre, sin expandir) */}
                        {!isExpanded && (
                          <div className="px-4 py-1.5 bg-muted/30 flex items-center gap-2">
                            <button
                              type="button"
                              className="text-xs text-muted-foreground hover:text-blue-600 flex items-center gap-1 transition-colors"
                              onClick={() => {
                                const current = form.getValues(`items.${index}.subItems`) || [];
                                form.setValue(`items.${index}.subItems`, [...current, { description: '', quantity: 1, price: 0, unidad: 'PZA' }], { shouldDirty: true });
                                setExpandedItems(prev => ({ ...prev, [index]: true }));
                              }}
                            >
                              <PlusCircle className="h-3 w-3" />
                              Agregar sub-partida
                            </button>
                            {hasSubItems && (
                              <span className="text-xs text-blue-600 ml-auto">
                                ▼ {watchedItem.subItems!.length} sub-partida(s) · ${itemSubtotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                 <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t">
                    <Popover open={isComboboxOpen} onOpenChange={setIsComboboxOpen}>
                        <PopoverTrigger asChild>
                            <Button variant="outline" role="combobox" aria-expanded={isComboboxOpen} className="w-[280px] justify-between">
                                Agregar item existente...
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                            <Command>
                                <CommandInput placeholder="Buscar por nombre o SKU..." />
                                <CommandList>
                                    <CommandEmpty>No se encontraron items.</CommandEmpty>
                                    <CommandGroup heading="Servicios">
                                        {services.map((service) => (
                                            <CommandItem
                                                key={service.id}
                                                value={`${service.title} ${service.sku}`}
                                                onSelect={() => handleItemSelect(service.id!, 'service')}
                                            >
                                                <Check className={cn("mr-2 h-4 w-4", "opacity-0")} />
                                                {service.title}
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                    <CommandGroup heading="Refacciones">
                                        {spareParts.map((part) => (
                                            <CommandItem
                                                key={part.id}
                                                value={`${part.name} ${part.brand} ${part.sku}`}
                                                onSelect={() => handleItemSelect(part.id!, 'part')}
                                            >
                                                <Check className={cn("mr-2 h-4 w-4", "opacity-0")} />
                                                {part.name} ({part.brand})
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                </CommandList>
                            </Command>
                        </PopoverContent>
                    </Popover>

                    <Button type="button" variant="outline" onClick={() => append({ description: '', quantity: 1, price: 0, unidad: 'PZA', subItems: [] })}>
                        <PlusCircle className="mr-2 h-4 w-4" /> Agregar Partida
                    </Button>

                    {/* ── Importar / Descargar Excel ── */}
                    <div className="flex items-center gap-2 ml-auto">
                      <Button
                        type="button"
                        variant="outline"
                        className="border-green-500 text-green-700 hover:bg-green-50 gap-2"
                        onClick={downloadTemplate}
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        Descargar Plantilla
                      </Button>

                      <label
                        htmlFor="excel-import-input"
                        className="inline-flex items-center gap-2 cursor-pointer px-4 py-2 rounded-md border border-blue-400 text-blue-700 bg-white hover:bg-blue-50 text-sm font-medium transition-colors"
                      >
                        <Upload className="h-4 w-4" />
                        Importar Excel
                        <input
                          id="excel-import-input"
                          type="file"
                          accept=".xlsx,.xls"
                          className="hidden"
                          onChange={handleImportExcel}
                        />
                      </label>
                    </div>
                </div>
                {form.formState.errors.items && <p className="text-sm font-medium text-destructive mt-2">{form.formState.errors.items?.root?.message || form.formState.errors.items.message}</p>}
              </div>
            
              {/* Notes and Totals */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <FormField name="observations" control={form.control} render={({ field }) => {
                    const isObsFocused = activeField?.type === "observations";
                    return (
                    <FormItem>
                        <FormLabel>Comentarios y Diagnóstico</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Añadir notas u observaciones específicas para esta cotización..."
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
                  <FormField name="policies" control={form.control} render={({ field }) => {
                    const isPolFocused = activeField?.type === "policies";
                    return (
                    <FormItem>
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <FormLabel className="m-0">Garantías</FormLabel>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 text-[11px] px-2 text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                              disabled={isSavingPolicies}
                              onClick={async () => {
                                if (!user?.uid) return;
                                const currentPolicies = form.getValues("policies") || "";
                                try {
                                  setIsSavingPolicies(true);
                                  const userDocRef = doc(db, "users", user.uid);
                                  await setDoc(userDocRef, { customPolicies: currentPolicies }, { merge: true });
                                  setUserCustomPolicies(currentPolicies);
                                  toast({
                                    title: "Garantías Guardadas",
                                    description: "Estas garantías se usarán como tu plantilla predeterminada en tus próximas cotizaciones.",
                                  });
                                } catch (error) {
                                  console.error("Error al guardar garantías:", error);
                                  toast({
                                    title: "Error al guardar",
                                    description: "No se pudieron guardar tus garantías personales.",
                                    variant: "destructive",
                                  });
                                } finally {
                                  setIsSavingPolicies(false);
                                }
                              }}
                              title="Guardar este texto como tu plantilla por defecto para tus futuras cotizaciones"
                            >
                              {isSavingPolicies ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                              Guardar como mi plantilla
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 text-[11px] px-2 text-muted-foreground hover:text-foreground"
                              onClick={() => {
                                form.setValue("policies", defaultPolicies, { shouldDirty: true });
                                toast({
                                  title: "Plantilla Oficial Cargada",
                                  description: "Se cargó el texto estándar oficial de garantías Lebaref.",
                                });
                              }}
                              title="Cargar texto estándar oficial de Lebaref"
                            >
                              Restablecer oficial
                            </Button>
                          </div>
                        </div>
                        <FormControl>
                          <Textarea
                            placeholder="Describa las garantías del servicio o producto..."
                            onFocus={() => setActiveField({ type: "policies" })}
                            className={cn(
                              "min-h-[100px] leading-relaxed transition-shadow",
                              isPolFocused && "ring-2 ring-blue-500/40 border-blue-400",
                              getTextAlignClass(watchedPoliciesAlign),
                              getFontStyleClass(watchedPoliciesFontStyle)
                            )}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                    );
                  }} />
                  <FormField name="paymentTerms" control={form.control} render={({ field }) => {
                    const isPayFocused = activeField?.type === "paymentTerms";
                    return (
                    <FormItem>
                        <FormLabel>Condiciones de Pago</FormLabel>
                        <FormControl>
                          <Textarea
                            onFocus={() => setActiveField({ type: "paymentTerms" })}
                            className={cn(
                              "min-h-[100px] leading-relaxed transition-shadow",
                              isPayFocused && "ring-2 ring-blue-500/40 border-blue-400",
                              getTextAlignClass(watchedPaymentTermsAlign),
                              getFontStyleClass(watchedPaymentTermsFontStyle)
                            )}
                            {...field}
                            disabled={!isAdmin}
                          />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                    );
                  }} />
                </div>
                
                <div className="flex flex-col justify-between p-4 bg-muted/50 rounded-lg">
                    <div className="space-y-2">
                        <div className="flex justify-between items-center font-medium">
                            <span>Subtotal:</span>
                            <span>${subtotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <FormField name="iva" control={form.control} render={({ field }) => (
                                <FormItem className="flex items-center gap-2">
                                    <FormLabel className="m-0 p-0">IVA (%):</FormLabel>
                                    <FormControl><Input type="number" className="w-20 h-8" {...field} /></FormControl>
                                </FormItem>
                            )} />
                            <span>${ivaAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                    </div>
                    <div>
                        <Separator className="my-3 bg-border" />
                        <div className="flex justify-between text-xl font-bold">
                            <span>Total:</span>
                            <span>${total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                    </div>
                </div>
              </div>
              {/* Historial de Cambios */}
              {quote?.history && quote.history.length > 0 && (
                <div className="border p-4 rounded-lg bg-muted/30 mt-6">
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-foreground">
                    <History className="h-4 w-4 text-muted-foreground" /> Historial de Modificaciones
                  </h3>
                  <div className="space-y-3 max-h-48 overflow-y-auto pr-2">
                    {quote.history.map((entry, index) => (
                      <div key={index} className="flex justify-between items-center text-xs border-b pb-2 last:border-0 last:pb-0">
                        <div>
                          <p className="font-medium text-foreground">
                            Modificado por <span className="font-semibold">{entry.userName}</span>
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(entry.updatedAt).toLocaleString('es-MX')}
                          </p>
                        </div>
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          className="h-7 text-[10px] py-1"
                          onClick={() => {
                            form.reset({
                              clientName: entry.snapshot.clientName || "",
                              clientPhone: entry.snapshot.clientPhone || "",
                              clientEmail: entry.snapshot.clientEmail || "",
                              clientAddress: entry.snapshot.clientAddress || "",
                              serviceAddress: entry.snapshot.serviceAddress || "",
                              responsable: entry.snapshot.responsable || "",
                              hideClientPhone: entry.snapshot.hideClientPhone || false,
                              date: entry.snapshot.date || formatDate(new Date()),
                              status: entry.snapshot.status || "Borrador",
                              tipoServicio: entry.snapshot.tipoServicio || "Correctivo",
                              tipoTrabajo: entry.snapshot.tipoTrabajo || "",
                              equipoLugar: entry.snapshot.equipoLugar || "",
                              items: entry.snapshot.items || [],
                              expirationDate: entry.snapshot.expirationDate || formatDate(expiration),
                              rfc: entry.snapshot.rfc || "",
                              observations: entry.snapshot.observations || "",
                              policies: entry.snapshot.policies || defaultPolicies,
                              paymentTerms: entry.snapshot.paymentTerms || defaultPaymentTerms,
                              iva: entry.snapshot.iva ?? 16,
                            });
                            toast({
                              title: "Versión Restaurada",
                              description: "Se han cargado los valores de esta versión en el formulario. Guarda la cotización para confirmar la restauración.",
                            });
                          }}
                        >
                          Restaurar
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
                  Guardar Cotización
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>

        <PdfPreviewDialog
          isOpen={isPreviewOpen}
          onOpenChange={setIsPreviewOpen}
          title={`Vista Previa — Cotización ${quoteIdDisplay}`}
          fileName={`${quote?.quoteNumber || "BORRADOR-COT"}.pdf`}
          generateDoc={() => {
            const vals = form.getValues();
            return generateQuotePDFDoc({
              id: quote?.id || "preview",
              quoteNumber: quote?.quoteNumber || "COT-VISTA-PREVIA",
              userId: quote?.userId || user?.uid || "",
              clientName: vals.clientName || "CLIENTE DE EJEMPLO",
              clientPhone: vals.clientPhone || "",
              clientEmail: vals.clientEmail || "",
              clientAddress: vals.clientAddress || "",
              serviceAddress: vals.serviceAddress || "",
              responsable: vals.responsable || "",
              hideClientPhone: vals.hideClientPhone || false,
              date: vals.date || formatDate(new Date()),
              expirationDate: vals.expirationDate || formatDate(expiration),
              status: vals.status || "Borrador",
              tipoServicio: vals.tipoServicio || "",
              tipoTrabajo: vals.tipoTrabajo || "",
              equipoLugar: vals.equipoLugar || "",
              shortDescription: vals.shortDescription || "",
              rfc: vals.rfc || "",
              items: (vals.items || []).map((it) => ({
                description: formatStandardDocumentText(it.description || ""),
                quantity: Number(it.quantity) || 0,
                price: Number(it.price) || 0,
                unidad: it.unidad || "PZA",
                textAlign: "justify",
                fontStyle: "normal",
                subItems: (it.subItems || []).map((s) => ({
                  description: formatStandardDocumentText(s.description || ""),
                  quantity: Number(s.quantity) || 0,
                  price: Number(s.price) || 0,
                  unidad: s.unidad || "PZA",
                  textAlign: "justify",
                  fontStyle: "normal",
                })),
              })),
              observations: formatStandardDocumentText(vals.observations || ""),
              observationsAlign: "justify",
              observationsFontStyle: "normal",
              policies: vals.policies || "",
              policiesAlign: "justify",
              policiesFontStyle: "normal",
              paymentTerms: vals.paymentTerms || "",
              paymentTermsAlign: "justify",
              paymentTermsFontStyle: "normal",
              iva: Number(vals.iva) ?? 16,
              subtotal,
              total,
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

