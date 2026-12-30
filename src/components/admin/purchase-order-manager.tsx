

"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
  getPaginationRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  SortingState,
  ColumnFiltersState,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, Download, Trash2, Edit, Loader2, FileSpreadsheet, ArrowUpDown, Calendar as CalendarIcon, Eraser, ChevronDown, ChevronUp, ArrowRight, CheckCircle2 } from "lucide-react";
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
import { useToast } from "@/hooks/use-toast";
import { PurchaseOrderForm } from "@/components/forms/purchase-order-form";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getAutoTableJustifyHooks, type PdfTextAlign, type PdfFontStyle } from "@/lib/pdf-text-utils";
import { compareLebarefFolios } from "@/lib/folio-utils";
import * as XLSX from "xlsx";
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, runTransaction, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import {
  dibujarCode128EnPdf,
  reservarSiguienteCodigoCorporativo,
  type EmpresaCorporativa,
} from "@/lib/codificacion-corporativa";
import { Badge } from "../ui/badge";
import { useAuth } from "@/hooks/use-auth";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import {
  construirPrefillOrdenCompraDesdeSolicitud,
  type ProveedorRef,
  type PurchaseOrderPrefillPayload,
} from "@/components/admin/comparativas-modal";
import type { Solicitud } from "@/lib/solicitudes-tipos";
import type { Quote } from "./quote-manager";
import { DateRange } from "react-day-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";

export type PurchaseOrderItem = {
  description: string;
  unit: string;
  quantity: number;
  price: number;
};

export type PurchaseOrder = {
  id: string;
  purchaseOrderNumber: string;
  date: string;
  supplierId?: string;
  supplierName: string;
  supplierDetails: string;
  billToDetails: string;
  quoteId?: string;
  tipoPago?: string;
  diasCredito?: string;
  paymentDueDate?: string;
  status: "Borrador" | "Enviada" | "Recibida Parcialmente" | "Recibida";
  items: PurchaseOrderItem[];
  observations?: string;
  observationsAlign?: PdfTextAlign;
  observationsFontStyle?: PdfFontStyle;
  discountPercentage?: number;
  subtotal: number;
  iva: number;
  total: number;
  userId: string;
  // Campos enriquecidos (opcionales, 100% retrocompatibles)
  codigoCorporativo?: string; // ej. ODC-LBF-2026-00001
  claveNumerica?: string; // ej. "1500001"
  empresa?: EmpresaCorporativa;
  solicitudFolio?: string;
  projectOrCostCenter?: string;
  deliveryLocation?: string;
  receiverContact?: string;
  currency?: string;
};

type UserProfile = {
  role: 'admin' | 'employee';
  userCode: string;
  purchaseOrderCounter: number;
  permissions?: Record<string, boolean>;
};

export const generatePurchaseOrderPDFDoc = (po: Partial<PurchaseOrder> & { items: PurchaseOrderItem[] }, quotes: Quote[] = []): jsPDF => {
    const doc = new jsPDF();
    const justifyHooks = getAutoTableJustifyHooks(doc);
    const pageHeight = doc.internal.pageSize.height;
    const pageWidth = doc.internal.pageSize.width;
    const pageMargin = 14;
    const poNumber = po.purchaseOrderNumber || "OC-BORRADOR";

    // Header
    doc.addImage(LOGO_BASE64, 'PNG', pageMargin, 12, 26.6, 15, 'lebaref_logo', 'FAST');
    
    doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(0, 0, 0);
    doc.text("ORDEN DE COMPRA", pageWidth - pageMargin, 20, { align: 'right' });

    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(0, 0, 0);
    const poDate = po.date ? new Date(po.date.replace(/-/g, '\/')).toLocaleDateString('es-MX', {timeZone: 'UTC'}) : 'N/A';
    doc.text(`FECHA: ${poDate}`, pageWidth - pageMargin, 28, { align: 'right' });
    doc.text(`ORDEN DE COMPRA NO.: ${poNumber}`, pageWidth - pageMargin, 32, { align: 'right' });
    if (po.codigoCorporativo) {
      doc.text(`FOLIO CORPORATIVO: ${po.codigoCorporativo}${po.claveNumerica ? ` (${po.claveNumerica})` : ''}`, pageWidth - pageMargin, 36, { align: 'right' });
    }
    dibujarCode128EnPdf(doc, po.codigoCorporativo || poNumber, pageMargin, 28.5, 50, 7.5, true);

    // Addresses
    autoTable(doc, {
        ...justifyHooks,
        body: [
            [
                { content: 'FACTURAR A:', styles: { fontStyle: 'bold', textColor: [0,0,0], fontSize: 8 } },
                { content: 'ENVIAR A:', styles: { fontStyle: 'bold', textColor: [0,0,0], fontSize: 8 } }
            ],
            [
                { content: po.billToDetails, styles: { fontSize: 8, overflow: 'linebreak' } },
                { content: po.supplierDetails, styles: { fontSize: 8, overflow: 'linebreak' } }
            ]
        ],
        theme: 'plain',
        startY: 42,
        tableWidth: 'auto',
        margin: { left: pageMargin, right: pageMargin }
    });
    
    const linkedQuote = quotes.find(q => q.id === po.quoteId);
    const quoteDisplay = linkedQuote ? linkedQuote.quoteNumber : 'N/A';
    
    const paymentDueDate = po.paymentDueDate
        ? new Date(po.paymentDueDate.replace(/-/g, '\/')).toLocaleDateString('es-MX', {timeZone: 'UTC'})
        : 'N/A';

    // Details Bar
    autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 5,
        ...justifyHooks,
        body: [
          [
            { content: `COTIZACIÓN:\n${quoteDisplay}`},
            { content: `TIPO DE PAGO:\n${po.tipoPago || 'N/A'}`},
            { content: `DÍAS DE CRÉDITO:\n${po.diasCredito || '0'}`},
            { content: `FECHA APROX ENTREGA:\n${paymentDueDate}`},
          ],
          ...(po.solicitudFolio || po.projectOrCostCenter || po.deliveryLocation || po.receiverContact || po.currency
            ? [[
                { content: `SOLICITUD:\n${po.solicitudFolio || 'N/A'}` },
                { content: `PROYECTO / OBRA:\n${po.projectOrCostCenter || 'N/A'}` },
                { content: `LUGAR ENTREGA:\n${po.deliveryLocation || 'N/A'}` },
                { content: `RECIBE / MONEDA:\n${[po.receiverContact, po.currency || 'MXN'].filter(Boolean).join(' · ')}` },
              ]]
            : []),
        ],
        theme: 'grid',
        styles: { fontSize: 7, cellPadding: 2, halign: 'center' },
        margin: { left: pageMargin, right: pageMargin },
    });

    // Items Table
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 5,
      ...justifyHooks,
      head: [[
            { content: 'ARTÍCULO NO.', styles: { halign: 'center' } },
            { content: 'DESCRIPCIÓN', styles: { halign: 'left' } },
            { content: 'UNIDAD', styles: { halign: 'center' } },
            { content: 'CANTIDAD', styles: { halign: 'right' } },
            { content: 'PRECIO POR UNIDAD', styles: { halign: 'right' } },
            { content: 'TOTAL', styles: { halign: 'right' } }
      ]],
      body: po.items.map((item, index) => [
        { content: index + 1, styles: { halign: 'center' } },
        { content: item.description, styles: { halign: (item as any).textAlign || 'justify', fontStyle: (item as any).fontStyle || 'normal' } }, 
        { content: item.unit || 'PZA', styles: { halign: 'center' } },
        { content: (item.quantity || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), styles: { halign: 'right' } },
        { content: `$${(item.price || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, styles: { halign: 'right' } },
        { content: `$${((item.quantity || 0) * (item.price || 0)).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, styles: { halign: 'right' } }
      ]),
      theme: 'grid',
      headStyles: { fillColor: [220, 220, 220], textColor: [0,0,0], fontStyle: 'bold', fontSize: 7 },
      bodyStyles: { fontSize: 7, overflow: 'linebreak' },
      columnStyles: {
            0: { cellWidth: 20, halign: 'center' },
            1: { cellWidth: 'auto', halign: 'justify' },
            2: { cellWidth: 20, halign: 'center' },
            3: { cellWidth: 25, halign: 'right' },
            4: { cellWidth: 30, halign: 'right' },
            5: { cellWidth: 30, halign: 'right' },
      },
      margin: { left: pageMargin, right: pageMargin },
    });

    let finalY = (doc as any).lastAutoTable.finalY;

    // Observations
    if (po.observations) {
      autoTable(doc, {
        startY: finalY + 5,
        ...justifyHooks,
        body: [
          [{ content: 'Observaciones / Instrucciones:', styles: { fontStyle: 'bold', fontSize: 8 } }],
          [{ content: po.observations, styles: { halign: po.observationsAlign || 'justify', fontStyle: po.observationsFontStyle || 'normal' } }]
        ],
        theme: 'plain',
        styles: { fontSize: 8, overflow: 'linebreak' },
        margin: { left: pageMargin, right: pageMargin }
      });
      finalY = (doc as any).lastAutoTable.finalY;
    }
    
    // Totals
    const subtotal = po.items.reduce((sum, item) => sum + (item.quantity || 0) * (item.price || 0), 0);
    const discountAmount = subtotal * ((po.discountPercentage || 0) / 100);
    const subTotalAfterDiscount = subtotal - discountAmount;
    const ivaAmount = subTotalAfterDiscount * ((po.iva ?? 16) / 100);
    const total = subTotalAfterDiscount + ivaAmount;

    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(0,0,0);
    const labelsX = pageWidth - pageMargin - 80;
    const valuesX = pageWidth - pageMargin;
    const totalsY = finalY + 10;
    
    doc.text("SUBTOTAL", labelsX, totalsY, { align: 'left'});
    doc.text(`$${subTotalAfterDiscount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, valuesX, totalsY, { align: 'right'});

    doc.text("IVA", labelsX, totalsY + 5, { align: 'left'});
    doc.text(`$${ivaAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, valuesX, totalsY + 5, { align: 'right'});
    
    doc.setFont("helvetica", "bold");
    doc.text("TOTAL", labelsX, totalsY + 10, { align: 'left'});
    doc.text(`$${total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, valuesX, totalsY + 10, { align: 'right'});

    finalY = totalsY + 10;

    // Signature
    let signatureY = finalY + 30;
    if (signatureY > pageHeight - 30) {
        doc.addPage();
        signatureY = pageMargin + 20;
    }
    doc.setDrawColor(0,0,0);
    doc.line(pageMargin, signatureY, pageMargin + 80, signatureY); 
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(0,0,0);
    doc.text('FIRMA AUTORIZADA', pageMargin + 40, signatureY + 5, { align: 'center' });
    
    return doc;
};

const downloadPDF = async (po: PurchaseOrder, quotes: Quote[]) => {
    const doc = generatePurchaseOrderPDFDoc(po, quotes);
    doc.save(`${po.purchaseOrderNumber}.pdf`);
};

const downloadExcel = (po: PurchaseOrder) => {
    const poId = po.purchaseOrderNumber;
    
    const paymentDueDate = po.paymentDueDate
        ? new Date(po.paymentDueDate.replace(/-/g, '\/')).toLocaleDateString('es-MX', {timeZone: 'UTC'})
        : 'N/A';

    const poData = [
      ["Orden de Compra:", poId],
      ["Código Corporativo (v0.1):", po.codigoCorporativo || ''],
      ["Clave Numérica:", po.claveNumerica || ''],
      ["Empresa:", po.empresa || 'LBF'],
      ["Proveedor:", po.supplierName],
      ["Fecha:", po.date ? new Date(po.date.replace(/-/g, '\/')).toLocaleDateString('es-MX', {timeZone: 'UTC'}) : ''],
      ["Fecha de Pago:", paymentDueDate],
      ["Estado:", po.status],
      ["Tipo de Pago:", po.tipoPago || ''],
      ["Días de Crédito:", po.diasCredito || '0'],
      ["Solicitud Vinculada:", po.solicitudFolio || ''],
      ["Proyecto / Obra:", po.projectOrCostCenter || ''],
      ["Lugar de Entrega:", po.deliveryLocation || ''],
      ["Persona que Recibe:", po.receiverContact || ''],
      ["Moneda:", po.currency || 'MXN'],
    ];

    const ws = XLSX.utils.aoa_to_sheet(poData);

    XLSX.utils.sheet_add_aoa(ws, [[]], {origin: -1}); 

    const addresses = [
        ["FACTURAR A:", "ENVIAR A:"],
        [po.billToDetails, po.supplierDetails]
    ];
    XLSX.utils.sheet_add_aoa(ws, addresses, {origin: -1});

    XLSX.utils.sheet_add_aoa(ws, [[]], {origin: -1}); 
    
    const itemsHeader = ["Descripción", "Unidad", "Cantidad", "Precio Unitario", "Total"];
    const itemsData = po.items.map(item => [
      item.description,
      item.unit || 'PZA',
      item.quantity,
      item.price,
      (item.quantity || 0) * (item.price || 0)
    ]);

    XLSX.utils.sheet_add_aoa(ws, [itemsHeader], {origin: -1});
    XLSX.utils.sheet_add_json(ws, itemsData, {origin: -1, skipHeader: true});

    const subtotal = po.items.reduce((sum, item) => sum + (item.quantity || 0) * (item.price || 0), 0);
    const discountAmount = subtotal * ((po.discountPercentage || 0) / 100);
    const subTotalAfterDiscount = subtotal - discountAmount;
    const ivaAmount = subTotalAfterDiscount * (po.iva / 100);
    const total = subTotalAfterDiscount + ivaAmount;

    const totalsData = [
        [],
        ["", "", "", "Subtotal", subtotal],
        ["", "", "", `Descuento (${po.discountPercentage || 0}%)`, -discountAmount],
        ["", "", "", `IVA (${po.iva}%)`, ivaAmount],
        ["", "", "", "Total", total],
    ];

    XLSX.utils.sheet_add_aoa(ws, totalsData, {origin: -1});

     XLSX.utils.sheet_add_aoa(ws, [[]], {origin: -1});
     XLSX.utils.sheet_add_aoa(ws, [["Observaciones:", po.observations || '']], {origin: -1});

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Orden de Compra");
    XLSX.writeFile(wb, `${poId}.xlsx`);
};

export function PurchaseOrderManager() {
  const { user, isLoading: authIsLoading } = useAuth();
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const { toast } = useToast();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedPO, setSelectedPO] = useState<Partial<PurchaseOrder> | null>(null);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'date', desc: true }]);
  const [date, setDate] = useState<DateRange | undefined>(undefined);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [solicitudesAutorizadas, setSolicitudesAutorizadas] = useState<Solicitud[]>([]);
  const [proveedoresCat, setProveedoresCat] = useState<ProveedorRef[]>([]);
  const [mostrarAutorizadas, setMostrarAutorizadas] = useState(true);

  const aplicarPrefillEnFormulario = useCallback((p: PurchaseOrderPrefillPayload) => {
    const isCredit = p.condicionesPago && !String(p.condicionesPago).toLowerCase().includes("contado");
    const diasMatch = /\d+/.exec(String(p.condicionesPago || ""));
    const details = [
      p.supplierName,
      p.rfc ? `RFC: ${p.rfc}` : "",
      p.address || "",
      p.telefono ? `Tel: ${p.telefono}` : "",
      p.correo ? `Correo: ${p.correo}` : "",
    ].filter(Boolean).join("\n");
    setSelectedPO({
      supplierId: p.supplierId || "",
      supplierName: p.supplierName || "",
      supplierDetails: details,
      solicitudFolio: p.solicitudFolio || "",
      projectOrCostCenter: p.proyecto || "",
      deliveryLocation: p.deliveryLocation || "",
      receiverContact: p.receiverContact || "",
      currency: p.moneda || "MXN",
      tipoPago: isCredit ? "Crédito" : "Contado",
      diasCredito: isCredit && diasMatch ? diasMatch[0] : "0",
      iva: typeof p.ivaPorcentaje === "number" ? p.ivaPorcentaje : 16,
      discountPercentage: Number(p.discountPercentage) || 0,
      items: Array.isArray(p.items) ? p.items : [],
      observations: p.observations || "",
      status: "Borrador",
    });
    setIsFormOpen(true);
  }, []);

  // Detectar ?prefill=1 desde Cuadro Comparativo / Solicitud Autorizada sin usar useSearchParams() (evita fallos de prerender)
  useEffect(() => {
    if (typeof window === "undefined" || !userProfile) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("prefill") !== "1") return;
    try {
      const raw = sessionStorage.getItem("lebaref_po_prefill");
      if (!raw) return;
      sessionStorage.removeItem("lebaref_po_prefill");
      const p = JSON.parse(raw) as PurchaseOrderPrefillPayload;
      aplicarPrefillEnFormulario(p);
      window.history.replaceState({}, "", window.location.pathname);
    } catch {
      // Ignorar payload inválido
    }
  }, [userProfile, aplicarPrefillEnFormulario]);

  useEffect(() => {
    if (authIsLoading) return;
    if (!user) {
      setIsProfileLoading(false);
      setIsLoading(false);
      setPurchaseOrders([]);
      return;
    }
    const profileUnsub = onSnapshot(doc(db, "users", user.uid), (doc) => {
        if (doc.exists()) {
            setUserProfile(doc.data() as UserProfile);
        }
        setIsProfileLoading(false);
    });
    return () => profileUnsub();
  }, [user, authIsLoading]);


  useEffect(() => {
    if (!user || !userProfile) {
        if (!isProfileLoading) setIsLoading(false);
        return;
    };

    setIsLoading(true);
    const is_admin = userProfile.role === 'admin';
    const basePoQuery = collection(db, "purchase_orders");
    const q = is_admin ? query(basePoQuery) : query(basePoQuery, where("userId", "==", user.uid));

    const unsubscribe = onSnapshot(q, (snapshot) => {
        const poData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PurchaseOrder));
        setPurchaseOrders(poData);
        setIsLoading(false);
    }, (error) => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({
            path: 'purchase_orders',
            operation: 'list',
        }));
        toast({ title: "Error al cargar", description: "No se pudieron cargar las órdenes de compra.", variant: "destructive"});
        setIsLoading(false);
    });

    const perms = (userProfile as any).permissions || {};
    const canReadQuotes =
      userProfile.role === "admin" ||
      Boolean(perms.quotes || perms.projects || perms.reports || perms.accounts_receivable);
    let unsubscribeQuotes: (() => void) | null = null;
    if (canReadQuotes) {
      const qQuotes = collection(db, "quotes");
      unsubscribeQuotes = onSnapshot(
        qQuotes,
        (snapshot) => {
          const quotesData = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as Quote));
          setQuotes(quotesData);
        },
        () => {
          setQuotes([]);
        }
      );
    } else {
      setQuotes([]);
    }

    const canReadSolicitudesAut =
      userProfile.role === "admin" ||
      Boolean(perms.purchase_requests_encargado || perms.purchase_requests_all);
    let unsubscribeAutorizadas: (() => void) | null = null;
    let unsubscribeSuppliers: (() => void) | null = null;
    if (canReadSolicitudesAut) {
      const qAut = query(
        collection(db, "solicitudes"),
        where("estatus", "in", ["AUTORIZADA", "OC_PARCIAL"])
      );
      unsubscribeAutorizadas = onSnapshot(
        qAut,
        (snapshot) => {
          const lista = snapshot.docs
            .map((d) => ({ folioWeb: d.id, ...d.data() } as Solicitud))
            .sort((a, b) => (Number(b.actualizadaEn) || 0) - (Number(a.actualizadaEn) || 0));
          setSolicitudesAutorizadas(lista);
        },
        () => setSolicitudesAutorizadas([])
      );
      unsubscribeSuppliers = onSnapshot(
        collection(db, "suppliers"),
        (snapshot) => {
          setProveedoresCat(
            snapshot.docs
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
    } else {
      setSolicitudesAutorizadas([]);
      setProveedoresCat([]);
    }

    return () => {
      unsubscribe();
      if (unsubscribeQuotes) unsubscribeQuotes();
      if (unsubscribeAutorizadas) unsubscribeAutorizadas();
      if (unsubscribeSuppliers) unsubscribeSuppliers();
    };
  }, [user, userProfile, isProfileLoading, toast]);

    const filteredPOs = useMemo(() => {
        if (!date?.from) return purchaseOrders;
        
        const fromDate = new Date(date.from);
        fromDate.setHours(0, 0, 0, 0);

        const toDate = date.to ? new Date(date.to) : new Date(date.from);
        toDate.setHours(23, 59, 59, 999);

        return purchaseOrders.filter(po => {
            if (!po.date) return false;
            const poDate = new Date(po.date.replace(/-/g, '\/'));
            return poDate >= fromDate && poDate <= toDate;
        });
    }, [purchaseOrders, date]);


  const handleSave = useCallback(async (poData: any) => {
    if (!user) return;
    try {
        if (selectedPO?.id) { 
            const poRef = doc(db, "purchase_orders", selectedPO.id);
            const payloadUpd = {
              ...poData,
              ...(selectedPO.codigoCorporativo ? { codigoCorporativo: selectedPO.codigoCorporativo } : {}),
              ...(selectedPO.claveNumerica ? { claveNumerica: selectedPO.claveNumerica } : {}),
            };
            await updateDoc(poRef, payloadUpd);
            toast({ title: "Orden de Compra Actualizada", description: `La orden para ${poData.supplierName} ha sido actualizada.` });
        } else {
            const empresa: EmpresaCorporativa = poData.empresa === "CLF" ? "CLF" : "LBF";
            const anio = Number((poData.date || "").slice(0, 4)) || new Date().getFullYear();
            const reserva = await reservarSiguienteCodigoCorporativo(db, "ODC", { empresa, anio });
            let createdPoNum = "";
            await runTransaction(db, async (transaction) => {
                if (!user) throw new Error("User not authenticated");
                const userDocRef = doc(db, "users", user.uid);
                const userDoc = await transaction.get(userDocRef);

                if (!userDoc.exists()) {
                    throw new Error("User profile does not exist.");
                }
                const userData = userDoc.data();
                const newPoCounter = (userData.purchaseOrderCounter || 0) + 1;
                const userCode = userData.userCode || "00";
        
                createdPoNum = `OC${userCode}-${String(newPoCounter).padStart(4, '0')}`;
                
                transaction.update(userDocRef, { purchaseOrderCounter: newPoCounter });
            
                const newPoRef = doc(collection(db, "purchase_orders"));
                transaction.set(newPoRef, {
                  ...poData,
                  empresa,
                  codigoCorporativo: reserva.codigoCorporativo,
                  claveNumerica: reserva.claveNumerica,
                  purchaseOrderNumber: createdPoNum,
                  userId: user.uid,
                });
            });
            const folioVinculado = String(poData.solicitudFolio || "").trim();
            if (folioVinculado) {
              try {
                const ahora = Date.now();
                await updateDoc(doc(db, "solicitudes", folioVinculado), {
                  estatus: "OC_GENERADA",
                  actualizadaEn: ahora,
                });
                await addDoc(collection(db, "solicitudes", folioVinculado, "eventos"), {
                  fecha: ahora,
                  usuarioUid: user.uid,
                  usuarioNombre:
                    (userProfile as any)?.name ||
                    (userProfile as any)?.displayName ||
                    user.displayName ||
                    user.email ||
                    "Compras",
                  accion: "Generó Orden de Compra",
                  estatusAnterior: "AUTORIZADA",
                  estatusNuevo: "OC_GENERADA",
                  comentario: `${createdPoNum} · ${reserva.codigoCorporativo} · ${poData.supplierName}`,
                });
              } catch {
                // Best-effort: no interrumpe el guardado de la Orden de Compra
              }
            }
            toast({
              title: "Orden de Compra Creada",
              description: folioVinculado
                ? `${createdPoNum} · ${reserva.codigoCorporativo} vinculada a ${folioVinculado}.`
                : `${createdPoNum} · ${reserva.codigoCorporativo} (${reserva.claveNumerica}).`,
            });
        }
        setIsFormOpen(false);
        setSelectedPO(null);
    } catch (error) {
        console.error("Error saving purchase order:", error);
        toast({ title: "Error al guardar", description: "No se pudo guardar la orden.", variant: "destructive"});
    }
  }, [selectedPO, toast, user, userProfile]);
  
  const handleDelete = useCallback(async (id: string) => {
    try {
        await deleteDoc(doc(db, "purchase_orders", id));
        toast({ title: "Orden Eliminada", description: `La orden ha sido eliminada.` });
    } catch (error) {
        console.error("Error deleting purchase order:", error);
        toast({ title: "Error al eliminar", description: "No se pudo eliminar la orden.", variant: "destructive" });
    }
  }, [toast]);

  const handleStatusChange = useCallback(async (po: PurchaseOrder, newStatus: PurchaseOrder['status']) => {
    try {
        const poRef = doc(db, "purchase_orders", po.id);
        await updateDoc(poRef, { status: newStatus });
        toast({ title: "Estado Actualizado", description: `La orden para ${po.supplierName} ahora está ${newStatus}.` });
    } catch (error) {
        console.error("Error updating status:", error);
        toast({ title: "Error al actualizar", description: "No se pudo cambiar el estado.", variant: "destructive"});
    }
  }, [toast]);

  const columns: ColumnDef<PurchaseOrder>[] = useMemo(
    () => [
      { 
        accessorKey: "purchaseOrderNumber", 
        header: ({ column }) => (
            <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
                ID <ArrowUpDown className="ml-2 h-4 w-4" />
            </Button>
        ),
        sortingFn: (rowA, rowB) =>
          compareLebarefFolios(
            rowA.original.purchaseOrderNumber,
            rowB.original.purchaseOrderNumber
          ),
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <span className="font-mono text-xs font-semibold text-foreground block">
              {row.original.purchaseOrderNumber || 'N/A'}
            </span>
            {row.original.codigoCorporativo && (
              <span className="font-mono text-[10px] font-medium text-primary block">
                {row.original.codigoCorporativo}
              </span>
            )}
          </div>
        ),
      },
      { accessorKey: "supplierName", header: "Proveedor" },
      { 
        accessorKey: "date", 
        header: ({ column }) => (
            <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
                Fecha <ArrowUpDown className="ml-2 h-4 w-4" />
            </Button>
        ),
        sortingFn: (rowA, rowB) => {
            const ta = rowA.original.date ? new Date(rowA.original.date.replace(/-/g, '/')).getTime() : 0;
            const tb = rowB.original.date ? new Date(rowB.original.date.replace(/-/g, '/')).getTime() : 0;
            return ta - tb;
        },
        cell: ({ row }) => {
            const date = row.original.date;
            if (!date) return 'N/A';
            const localDate = new Date(date.replace(/-/g, '\/'));
            return (
              <span className="whitespace-nowrap text-xs">
                {localDate.toLocaleDateString('es-MX', {timeZone: 'UTC'})}
              </span>
            );
        } 
      },
      {
        accessorKey: "total",
        header: ({ column }) => (
            <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
                Total <ArrowUpDown className="ml-2 h-4 w-4" />
            </Button>
        ),
        cell: ({ row }) => (
          <span className="font-semibold whitespace-nowrap tabular-nums">
            ${(row.original.total || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        ),
      },
      { accessorKey: "status", header: "Estado", cell: ({row}) => <Badge>{row.original.status}</Badge> },
      {
        id: "actions",
        cell: ({ row }) => {
           const po = row.original;
           return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 w-8 p-0">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => { setSelectedPO(po); setIsFormOpen(true); }}>
                  <Edit className="mr-2 h-4 w-4" /> Editar
                </DropdownMenuItem>
                <DropdownMenuItem onClick={async () => await downloadPDF(po, quotes)}>
                  <Download className="mr-2 h-4 w-4" /> Descargar PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadExcel(po)}>
                  <FileSpreadsheet className="mr-2 h-4 w-4" /> Descargar Excel
                </DropdownMenuItem>
                <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Cambiar Estado</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                        <DropdownMenuRadioGroup 
                            value={po.status} 
                            onValueChange={(newStatus) => handleStatusChange(po, newStatus as PurchaseOrder['status'])}
                         >
                             <DropdownMenuRadioItem value="Borrador">Borrador</DropdownMenuRadioItem>
                             <DropdownMenuRadioItem value="Enviada">Enviada</DropdownMenuRadioItem>
                             <DropdownMenuRadioItem value="Recibida Parcialmente">Recibida Parcialmente</DropdownMenuRadioItem>
                             <DropdownMenuRadioItem value="Recibida">Recibida</DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-red-500">
                      <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                    </DropdownMenuItem>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Esta acción eliminará permanentemente la orden de compra.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDelete(po.id)} className="bg-destructive hover:bg-destructive/90">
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
    [handleDelete, handleStatusChange, quotes]
  );

  const table = useReactTable({
    data: filteredPOs,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    initialState: {
        pagination: {
            pageSize: 10,
        }
    },
    state: {
      globalFilter: filter,
      sorting,
      columnFilters,
    },
    onGlobalFilterChange: setFilter,
  });

  const poKpis = useMemo(() => {
    const borrador = purchaseOrders.filter((p) => p.status === "Borrador").length;
    const enCurso = purchaseOrders.filter((p) => p.status === "Enviada" || p.status === "Recibida Parcialmente").length;
    const recibidas = purchaseOrders.filter((p) => p.status === "Recibida").length;
    const montoTotal = purchaseOrders.reduce((s, p) => s + (Number(p.total) || 0), 0);
    return { total: purchaseOrders.length, borrador, enCurso, recibidas, montoTotal };
  }, [purchaseOrders]);

  if (isLoading || authIsLoading || isProfileLoading) {
    return <div className="flex justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border bg-muted/40 p-3">
          <div className="text-[11px] font-semibold text-muted-foreground">Total OCs</div>
          <div className="text-2xl font-bold">{poKpis.total}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/40 p-3">
          <div className="text-[11px] font-semibold text-muted-foreground">Borradores</div>
          <div className="text-2xl font-bold">{poKpis.borrador}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20 p-3">
          <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Enviadas / Parciales</div>
          <div className="text-2xl font-bold text-amber-900 dark:text-amber-100">{poKpis.enCurso}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20 p-3">
          <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Recibidas</div>
          <div className="text-2xl font-bold text-emerald-900 dark:text-emerald-100">{poKpis.recibidas}</div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 dark:border-sky-900 dark:bg-sky-950/20 p-3">
          <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">Monto Comprometido</div>
          <div className="text-base font-bold text-sky-900 dark:text-sky-100 truncate">
            ${poKpis.montoTotal.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Solicitudes Autorizadas listas para emitir Orden de Compra (15 ODC) */}
      {solicitudesAutorizadas.length > 0 && (
        <div className="rounded-xl border border-indigo-300/80 bg-indigo-50/40 dark:border-indigo-800 dark:bg-indigo-950/20 overflow-hidden">
          <button
            type="button"
            onClick={() => setMostrarAutorizadas((v) => !v)}
            className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-indigo-100/50 dark:hover:bg-indigo-950/40 transition-colors"
          >
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-indigo-950 dark:text-indigo-100">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                Solicitudes Autorizadas listas para Orden de Compra ({solicitudesAutorizadas.length})
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-indigo-300">
              {mostrarAutorizadas ? "Ocultar" : "Mostrar"}
              {mostrarAutorizadas ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </span>
          </button>
          {mostrarAutorizadas && (
            <div className="px-4 pb-3 pt-1 grid gap-2.5 md:grid-cols-2 lg:grid-cols-3 border-t border-indigo-200/70 dark:border-indigo-900/60">
              {solicitudesAutorizadas.map((sol) => {
                const ganadora = (sol.comparativas ?? []).find((o) => Boolean(o.seleccionada));
                const prov = ganadora?.proveedor || sol.autorizacion?.proveedor || "";
                const monto = ganadora?.montoSinIva ?? sol.autorizacion?.monto ?? null;
                return (
                  <div
                    key={sol.folioWeb}
                    className="rounded-lg border bg-background p-3 flex flex-col justify-between gap-2.5 shadow-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono text-xs font-bold text-primary">
                          {sol.folioWeb}
                        </span>
                        <div className="flex items-center gap-1">
                          {sol.urgencia === "URGENTE" && (
                            <Badge variant="destructive" className="text-[9.5px] px-1.5 py-0">
                              Urgente
                            </Badge>
                          )}
                          <Badge className="bg-indigo-600 text-white text-[9.5px] px-1.5 py-0">
                            {sol.estatus === "OC_PARCIAL" ? "OC Parcial" : "Lista para OC"}
                          </Badge>
                        </div>
                      </div>
                      {sol.codigoCorporativo && (
                        <div className="font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                          {sol.codigoCorporativo}
                        </div>
                      )}
                      <div className="text-xs font-semibold truncate">{sol.proyecto || "Sin proyecto"}</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        Solicita: {sol.solicitante?.nombre || "—"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {prov ? (
                          <>
                            <span className="font-medium text-foreground">{prov}</span>
                            {monto ? ` · $${Number(monto).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""}
                          </>
                        ) : (
                          <span>Proveedor por definir · {sol.partidas?.length ?? 0} partida(s)</span>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 w-full text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                      onClick={() => {
                        const payload = construirPrefillOrdenCompraDesdeSolicitud(sol, proveedoresCat);
                        aplicarPrefillEnFormulario(payload);
                      }}
                    >
                      <ArrowRight className="h-3.5 w-3.5" /> Crear OC
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <Input
              placeholder="Buscar por ID o proveedor..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full sm:max-w-sm"
            />
            <Popover>
                <PopoverTrigger asChild>
                    <Button
                        id="date"
                        variant={"outline"}
                        className={cn(
                            "w-full sm:w-[240px] justify-start text-left font-normal",
                            !date && "text-muted-foreground"
                        )}
                    >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {date?.from ? (
                            date.to ? (
                                <>
                                    {format(date.from, "d 'de' LLL, y", { locale: es })} -{" "}
                                    {format(date.to, "d 'de' LLL, y", { locale: es })}
                                </>
                            ) : (
                                format(date.from, "d 'de' LLL, y", { locale: es })
                            )
                        ) : (
                            <span>Filtrar por fecha...</span>
                        )}
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                        initialFocus
                        mode="range"
                        defaultMonth={date?.from}
                        selected={date}
                        onSelect={setDate}
                        numberOfMonths={1}
                        locale={es}
                    />
                </PopoverContent>
            </Popover>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="capitalize">
                    {(table.getColumn("status")?.getFilterValue() as string) ?? "Estado"}
                    <ChevronDown className="ml-2 h-4 w-4" />
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                  <DropdownMenuRadioGroup
                    value={
                      (table.getColumn("status")?.getFilterValue() as string) ?? "all"
                    }
                    onValueChange={(value) => {
                      table.getColumn("status")?.setFilterValue(
                        value === "all" ? undefined : value
                      );
                    }}
                  >
                    <DropdownMenuRadioItem value="all">Todos</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="Borrador">Borrador</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="Enviada">Enviada</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="Recibida Parcialmente">Recibida Parcialmente</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="Recibida">Recibida</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {(Boolean(filter) || Boolean(date) || Boolean(table.getColumn('status')?.getFilterValue())) && (
                <TooltipProvider>
                    <Tooltip>
                       
                       
                        <TooltipTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                    setFilter("");
                                    setDate(undefined);
                                    table.getColumn('status')?.setFilterValue(undefined);
                                }}
                                className="h-9 w-9"
                            >
                                <Eraser className="h-4 w-4" />
                                <span className="sr-only">Limpiar filtros</span>
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                            <p>Limpiar filtros</p>
                        </TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            )}
        </div>
        <Button onClick={() => { setSelectedPO(null); setIsFormOpen(true); }}>
          <PlusCircle className="mr-2 h-4 w-4" /> Crear Orden de Compra
        </Button>
      </div>
      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext()
                    )}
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
                        No hay órdenes de compra. Empieza creando una.
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-end space-x-2 py-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
        >
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
        >
          Siguiente
        </Button>
      </div>
      <PurchaseOrderForm 
        isOpen={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSave={handleSave}
        purchaseOrder={selectedPO}
        userRole={userProfile?.role}
        userPermissions={userProfile?.permissions}
        user={user}
        purchaseOrders={purchaseOrders}
      />
    </div>
  );
}

    
