"use client";

import { useEffect, useMemo, useState } from "react";
import { DateRange } from "react-day-picker";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { DateRangeFilter, enRangoFecha } from "@/components/ui/date-range-filter";
import * as XLSX from "xlsx";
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
import {
  FileCode2,
  Upload,
  PlusCircle,
  Search,
  CheckCircle2,
  Trash2,
  Download,
  Loader2,
  ShieldCheck,
  ReceiptText,
  Eraser,
  Edit,
  Eye,
  AlertTriangle,
  FileText,
  Calculator,
} from "lucide-react";
import {
  reservarSiguienteCodigoCorporativo,
  type EmpresaCorporativa,
} from "@/lib/codificacion-corporativa";
import { Code128Barcode } from "@/components/ui/code128-barcode";
import {
  CATEGORIAS_COMPROBANTE,
  FORMAS_PAGO_SAT,
  RFC_EMPRESA_LEBAREF,
  USOS_CFDI_COMUNES,
  generarContraReciboPDFDoc,
  parseCfdiXml,
  validarComprobanteFiscal,
  type ComprobanteXml,
  type ConceptoCfdi,
  type EstatusComprobante,
} from "@/lib/cfdi-xml-parser";

const fMxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const ESTATUS_META: Record<EstatusComprobante, { label: string; cls: string }> = {
  PENDIENTE: {
    label: "Pendiente",
    cls: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  VALIDADO: {
    label: "Validado",
    cls: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  },
  PAGADO: {
    label: "Pagado",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  RECHAZADO: {
    label: "Rechazado",
    cls: "bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
  },
};

const AREAS_OPCIONES = [
  "HVAC",
  "Eléctrico",
  "Obra Civil",
  "Mantenimiento",
  "Almacén / Logística",
  "Compras",
  "Administración",
  "Dirección",
];

interface SupplierRef {
  id: string;
  name: string;
  rfc?: string;
  creditTime?: string;
}

interface PoRef {
  id: string;
  purchaseOrderNumber: string;
  supplierName: string;
  total: number;
}

interface FormComprobante {
  codigoCorporativo: string;
  claveNumerica: string;
  empresa: EmpresaCorporativa;
  tipoComprobante: "I" | "E" | "P" | "MANUAL";
  versionCfdi: string;
  supplierId: string;
  nombreEmisor: string;
  rfcEmisor: string;
  rfcReceptor: string;
  serie: string;
  folio: string;
  uuid: string;
  fecha: string;
  moneda: string;
  tipoCambio: string;
  usoCfdi: string;
  metodoPago: string;
  formaPago: string;
  regimenFiscalEmisor: string;
  folioSolicitud: string;
  folioOc: string;
  categoria: string;
  departamento: string;
  proyecto: string;
  unidadFlotilla: string;
  subtotal: string;
  descuento: string;
  tasaIva: string;
  iva: string;
  retencionIsr: string;
  retencionIva: string;
  total: string;
  fechaVencimiento: string;
  estatus: EstatusComprobante;
  fechaPago: string;
  referenciaPago: string;
  conceptos: ConceptoCfdi[];
  conceptoResumen: string;
  notas: string;
  archivoNombre: string;
}

const formInicial = (): FormComprobante => ({
  codigoCorporativo: "",
  claveNumerica: "",
  empresa: "LBF",
  tipoComprobante: "I",
  versionCfdi: "4.0",
  supplierId: "",
  nombreEmisor: "",
  rfcEmisor: "",
  rfcReceptor: RFC_EMPRESA_LEBAREF,
  serie: "",
  folio: "",
  uuid: "",
  fecha: new Date().toISOString().slice(0, 10),
  moneda: "MXN",
  tipoCambio: "1",
  usoCfdi: "G03",
  metodoPago: "PUE",
  formaPago: "03",
  regimenFiscalEmisor: "",
  folioSolicitud: "",
  folioOc: "",
  categoria: "Materiales / Refacciones",
  departamento: "Compras",
  proyecto: "",
  unidadFlotilla: "",
  subtotal: "",
  descuento: "0",
  tasaIva: "16",
  iva: "",
  retencionIsr: "0",
  retencionIva: "0",
  total: "",
  fechaVencimiento: "",
  estatus: "PENDIENTE",
  fechaPago: "",
  referenciaPago: "",
  conceptos: [],
  conceptoResumen: "",
  notas: "",
  archivoNombre: "",
});

const parseNum = (v: string) => {
  const n = Number(String(v || "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

function sumarDiasIso(iso: string, dias: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !dias) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

export function ComprobantesXmlManager() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const [userData, setUserData] = useState<Record<string, any> | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [items, setItems] = useState<ComprobanteXml[]>([]);
  const [foliosActivos, setFoliosActivos] = useState<Array<{ folioWeb: string; folioLocal: string; proyecto: string; area: string }>>([]);
  const [suppliers, setSuppliers] = useState<SupplierRef[]>([]);
  const [unidadesFlotilla, setUnidadesFlotilla] = useState<Array<{ economico: string; placas: string }>>([]);
  const [ordenesCompra, setOrdenesCompra] = useState<PoRef[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [procesandoXml, setProcesandoXml] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [filtroEstatus, setFiltroEstatus] = useState<"TODOS" | EstatusComprobante>("TODOS");
  const [filtroCategoria, setFiltroCategoria] = useState("TODAS");
  const [soloSinVincular, setSoloSinVincular] = useState(false);
  const [soloPpd, setSoloPpd] = useState(false);
  const [fechaRango, setFechaRango] = useState<DateRange | undefined>(undefined);
  const [busqueda, setBusqueda] = useState("");

  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<ComprobanteXml | null>(null);
  const [form, setForm] = useState<FormComprobante>(() => formInicial());
  const [previewPdf, setPreviewPdf] = useState<ComprobanteXml | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoadingProfile(false);
      return;
    }
    return onSnapshot(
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
  }, [user, authLoading]);

  const tieneAcceso =
    userData?.role === "admin" ||
    Boolean(userData?.permissions?.purchase_requests_encargado) ||
    Boolean(userData?.permissions?.purchase_requests_all) ||
    Boolean(userData?.permissions?.comprobantes);

  const puedeLeerPOs =
    userData?.role === "admin" || Boolean(userData?.permissions?.purchase_orders);

  useEffect(() => {
    if (!tieneAcceso) {
      setLoadingData(false);
      return;
    }
    const unsubCfg = onSnapshot(
      doc(db, "config", "comprobantes_xml"),
      (snap) => {
        const raw = snap.exists() ? (snap.data()?.items as ComprobanteXml[]) : [];
        setItems(Array.isArray(raw) ? raw : []);
        setLoadingData(false);
      },
      () => {
        setItems([]);
        setLoadingData(false);
      }
    );
    const unsubSol = onSnapshot(
      collection(db, "solicitudes"),
      (snap) => {
        setFoliosActivos(
          snap.docs
            .map((d) => {
              const x = d.data();
              return {
                folioWeb: String(x.folioWeb || d.id),
                folioLocal: String(x.folioSistemaLocal || ""),
                proyecto: String(x.proyecto || ""),
                area: String(x.area || ""),
              };
            })
            .sort((a, b) => b.folioWeb.localeCompare(a.folioWeb))
        );
      },
      () => setFoliosActivos([])
    );
    const unsubSup = onSnapshot(
      collection(db, "suppliers"),
      (snap) => {
        setSuppliers(
          snap.docs
            .map((d) => ({
              id: d.id,
              name: String(d.data().name || ""),
              rfc: String(d.data().rfc || ""),
              creditTime: String(d.data().creditTime || ""),
            }))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      },
      () => setSuppliers([])
    );
    const unsubFlo = onSnapshot(
      doc(db, "config", "flotilla_vehiculos"),
      (snap) => {
        const raw = snap.exists() ? (snap.data()?.vehiculos as any[]) : [];
        setUnidadesFlotilla(
          Array.isArray(raw)
            ? raw.map((v) => ({ economico: String(v.economico || ""), placas: String(v.placas || "") }))
            : []
        );
      },
      () => setUnidadesFlotilla([])
    );
    let unsubPo: (() => void) | null = null;
    if (puedeLeerPOs) {
      unsubPo = onSnapshot(
        collection(db, "purchase_orders"),
        (snap) => {
          setOrdenesCompra(
            snap.docs.map((d) => ({
              id: d.id,
              purchaseOrderNumber: String(d.data().purchaseOrderNumber || d.id),
              supplierName: String(d.data().supplierName || ""),
              total: Number(d.data().total || 0),
            }))
          );
        },
        () => setOrdenesCompra([])
      );
    } else {
      setOrdenesCompra([]);
    }

    return () => {
      unsubCfg();
      unsubSol();
      unsubSup();
      unsubFlo();
      if (unsubPo) unsubPo();
    };
  }, [tieneAcceso, puedeLeerPOs]);

  async function persistir(nuevos: ComprobanteXml[]) {
    await setDoc(
      doc(db, "config", "comprobantes_xml"),
      { items: nuevos, actualizadoEn: Date.now() },
      { merge: true }
    );
  }

  function poTotalDe(folioOc?: string): number | null {
    if (!folioOc) return null;
    const match = ordenesCompra.find(
      (p) => p.purchaseOrderNumber.toUpperCase() === folioOc.trim().toUpperCase()
    );
    return match ? match.total : null;
  }

  function construirDesdeForm(idBase?: string): ComprobanteXml {
    const subtotal = parseNum(form.subtotal);
    const descuento = parseNum(form.descuento);
    const iva = parseNum(form.iva);
    const retencionIsr = parseNum(form.retencionIsr);
    const retencionIva = parseNum(form.retencionIva);
    const totalRetenciones = Number((retencionIsr + retencionIva).toFixed(2));
    const total = parseNum(form.total);
    const conceptoResumen =
      form.conceptoResumen.trim() ||
      (form.conceptos.length > 0
        ? form.conceptos.length > 1
          ? `${form.conceptos[0].descripcion} (+${form.conceptos.length - 1} concepto${form.conceptos.length - 1 === 1 ? "" : "s"})`
          : form.conceptos[0].descripcion
        : "");

    return {
      id: idBase || `REC-${Date.now()}`,
      ...(form.codigoCorporativo ? { codigoCorporativo: form.codigoCorporativo } : {}),
      ...(form.claveNumerica ? { claveNumerica: form.claveNumerica } : {}),
      empresa: form.empresa,
      uuid: form.uuid.trim().toUpperCase(),
      serie: form.serie.trim(),
      folio: form.folio.trim() || "S/F",
      fecha: form.fecha,
      rfcEmisor: form.rfcEmisor.trim().toUpperCase(),
      nombreEmisor: form.nombreEmisor.trim(),
      rfcReceptor: form.rfcReceptor.trim().toUpperCase() || RFC_EMPRESA_LEBAREF,
      subtotal,
      descuento,
      iva,
      retencionIsr,
      retencionIva,
      totalRetenciones,
      total,
      moneda: form.moneda || "MXN",
      tipoCambio: parseNum(form.tipoCambio) || 1,
      versionCfdi: form.versionCfdi || (form.uuid ? "4.0" : "MANUAL"),
      tipoComprobante: form.tipoComprobante,
      usoCfdi: form.usoCfdi,
      regimenFiscalEmisor: form.regimenFiscalEmisor,
      metodoPago: form.metodoPago,
      formaPago: form.formaPago,
      conceptoResumen,
      conceptos: form.conceptos.filter((c) => c.descripcion.trim()),
      supplierId: form.supplierId || undefined,
      folioSolicitud: form.folioSolicitud || undefined,
      folioOc: form.folioOc.trim() || undefined,
      categoria: form.categoria,
      departamento: form.departamento,
      proyecto: form.proyecto.trim() || undefined,
      unidadFlotilla: form.unidadFlotilla || undefined,
      fechaVencimiento: form.fechaVencimiento || undefined,
      estatus: form.estatus,
      fechaPago: form.fechaPago || undefined,
      referenciaPago: form.referenciaPago.trim() || undefined,
      notas: form.notas.trim() || undefined,
      archivoNombre: form.archivoNombre || undefined,
      creadoPor: editando?.creadoPor || String(userData?.displayName || user?.email || "Compras"),
      creadoEn: editando?.creadoEn || Date.now(),
      actualizadoEn: Date.now(),
    };
  }

  function recalcularImportes(next: Partial<FormComprobante>) {
    setForm((prev) => {
      const m = { ...prev, ...next };
      const sub = parseNum(m.subtotal);
      const desc = parseNum(m.descuento);
      const tasa = parseNum(m.tasaIva);
      const ivaCalc = Number((Math.max(0, sub - desc) * (tasa / 100)).toFixed(2));
      const retIsr = parseNum(m.retencionIsr);
      const retIva = parseNum(m.retencionIva);
      const totalCalc = Number((Math.max(0, sub - desc) + ivaCalc - retIsr - retIva).toFixed(2));
      return {
        ...m,
        iva: ivaCalc.toFixed(2),
        total: totalCalc.toFixed(2),
      };
    });
  }

  function desglosarDesdeTotal() {
    const tot = parseNum(form.total);
    if (!(tot > 0)) return;
    const tasa = parseNum(form.tasaIva);
    const sub = Number((tot / (1 + tasa / 100)).toFixed(2));
    const iva = Number((tot - sub).toFixed(2));
    setForm((p) => ({
      ...p,
      subtotal: sub.toFixed(2),
      descuento: "0",
      iva: iva.toFixed(2),
      retencionIsr: "0",
      retencionIva: "0",
    }));
  }

  function abrirNuevo() {
    setEditando(null);
    setForm(formInicial());
    setModalAbierto(true);
  }

  function abrirEditar(c: ComprobanteXml) {
    setEditando(c);
    const baseNeto = Math.max(0, (c.subtotal || 0) - (c.descuento || 0));
    const tasaEst = baseNeto > 0 && c.iva > 0 ? Math.round((c.iva / baseNeto) * 100) : c.iva === 0 ? 0 : 16;
    setForm({
      codigoCorporativo: c.codigoCorporativo || "",
      claveNumerica: c.claveNumerica || "",
      empresa: c.empresa || "LBF",
      tipoComprobante: c.tipoComprobante || (c.uuid ? "I" : "MANUAL"),
      versionCfdi: c.versionCfdi || (c.uuid ? "4.0" : "MANUAL"),
      supplierId: c.supplierId || "",
      nombreEmisor: c.nombreEmisor || "",
      rfcEmisor: c.rfcEmisor || "",
      rfcReceptor: c.rfcReceptor || RFC_EMPRESA_LEBAREF,
      serie: c.serie || "",
      folio: c.folio || "",
      uuid: c.uuid || "",
      fecha: c.fecha || new Date().toISOString().slice(0, 10),
      moneda: c.moneda || "MXN",
      tipoCambio: String(c.tipoCambio || 1),
      usoCfdi: c.usoCfdi || "G03",
      metodoPago: c.metodoPago || "PUE",
      formaPago: c.formaPago || "03",
      regimenFiscalEmisor: c.regimenFiscalEmisor || "",
      folioSolicitud: c.folioSolicitud || "",
      folioOc: c.folioOc || "",
      categoria: c.categoria || "Materiales / Refacciones",
      departamento: c.departamento || "Compras",
      proyecto: c.proyecto || "",
      unidadFlotilla: c.unidadFlotilla || "",
      subtotal: String(c.subtotal ?? ""),
      descuento: String(c.descuento ?? 0),
      tasaIva: String([0, 8, 16].includes(tasaEst) ? tasaEst : 16),
      iva: String(c.iva ?? ""),
      retencionIsr: String(c.retencionIsr ?? 0),
      retencionIva: String(c.retencionIva ?? 0),
      total: String(c.total ?? ""),
      fechaVencimiento: c.fechaVencimiento || "",
      estatus: c.estatus || "PENDIENTE",
      fechaPago: c.fechaPago || "",
      referenciaPago: c.referenciaPago || "",
      conceptos: Array.isArray(c.conceptos) ? c.conceptos : [],
      conceptoResumen: c.conceptoResumen || "",
      notas: c.notas || "",
      archivoNombre: c.archivoNombre || "",
    });
    setModalAbierto(true);
  }

  async function handleAutollenarDesdeXml(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCfdiXml(text, file.name);
      const matchedSup = suppliers.find(
        (s) => s.rfc && parsed.rfcEmisor && s.rfc.toUpperCase() === parsed.rfcEmisor.toUpperCase()
      );
      const diasCred = matchedSup?.creditTime ? parseInt(matchedSup.creditTime, 10) : 0;
      const baseNeto = Math.max(0, parsed.subtotal - (parsed.descuento || 0));
      const tasaEst = baseNeto > 0 && parsed.iva > 0 ? Math.round((parsed.iva / baseNeto) * 100) : 16;

      setForm((p) => ({
        ...p,
        tipoComprobante: parsed.tipoComprobante || "I",
        versionCfdi: parsed.versionCfdi || "4.0",
        supplierId: matchedSup?.id || p.supplierId,
        nombreEmisor: parsed.nombreEmisor,
        rfcEmisor: parsed.rfcEmisor,
        rfcReceptor: parsed.rfcReceptor || RFC_EMPRESA_LEBAREF,
        serie: parsed.serie,
        folio: parsed.folio,
        uuid: parsed.uuid,
        fecha: parsed.fecha,
        moneda: parsed.moneda,
        tipoCambio: String(parsed.tipoCambio || 1),
        usoCfdi: parsed.usoCfdi || "G03",
        regimenFiscalEmisor: parsed.regimenFiscalEmisor || "",
        metodoPago: parsed.metodoPago || "PUE",
        formaPago: parsed.formaPago || "03",
        subtotal: parsed.subtotal.toFixed(2),
        descuento: String(parsed.descuento || 0),
        tasaIva: String([0, 8, 16].includes(tasaEst) ? tasaEst : 16),
        iva: parsed.iva.toFixed(2),
        retencionIsr: String(parsed.retencionIsr || 0),
        retencionIva: String(parsed.retencionIva || 0),
        total: parsed.total.toFixed(2),
        fechaVencimiento: diasCred > 0 ? sumarDiasIso(parsed.fecha, diasCred) : p.fechaVencimiento || parsed.fecha,
        conceptos: parsed.conceptos || [],
        conceptoResumen: parsed.conceptoResumen,
        archivoNombre: file.name,
      }));
      toast({
        title: "XML leído correctamente",
        description: `${parsed.nombreEmisor} · ${fMxn.format(parsed.total)} (${(parsed.conceptos || []).length} concepto(s)).`,
      });
    } catch (err) {
      toast({ title: "XML inválido", description: (err as Error).message, variant: "destructive" });
    }
  }

  async function handleSubirXmlMasivo(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setProcesandoXml(true);
    try {
      const uuidsExistentes = new Set(items.map((x) => x.uuid).filter(Boolean));
      const agregados: ComprobanteXml[] = [];
      const duplicados: string[] = [];
      const errores: string[] = [];
      const ahora = Date.now();
      const creador = String(userData?.displayName || user?.email || "Compras");

      for (const file of files) {
        try {
          const text = await file.text();
          const parsed = parseCfdiXml(text, file.name);
          if (parsed.uuid && uuidsExistentes.has(parsed.uuid)) {
            duplicados.push(`${file.name} (UUID ya registrado)`);
            continue;
          }
          if (parsed.uuid) uuidsExistentes.add(parsed.uuid);
          const matchedSup = suppliers.find(
            (s) => s.rfc && parsed.rfcEmisor && s.rfc.toUpperCase() === parsed.rfcEmisor.toUpperCase()
          );
          const diasCred = matchedSup?.creditTime ? parseInt(matchedSup.creditTime, 10) : 0;
          const reserva = await reservarSiguienteCodigoCorporativo(db, "DOC", {
            empresa: "LBF",
            anio: Number((parsed.fecha || "").slice(0, 4)) || new Date().getFullYear(),
          });
          agregados.push({
            id: `CFDI-${ahora}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
            ...parsed,
            codigoCorporativo: reserva.codigoCorporativo,
            claveNumerica: reserva.claveNumerica,
            empresa: reserva.empresa,
            supplierId: matchedSup?.id,
            categoria: "Materiales / Refacciones",
            departamento: "Compras",
            fechaVencimiento: diasCred > 0 ? sumarDiasIso(parsed.fecha, diasCred) : parsed.fecha,
            estatus: "PENDIENTE",
            creadoPor: creador,
            creadoEn: ahora,
            actualizadoEn: ahora,
          });
        } catch (err) {
          errores.push(`${file.name}: ${(err as Error).message}`);
        }
      }

      if (agregados.length > 0) {
        await persistir([...agregados, ...items]);
      }

      toast({
        title: `${agregados.length} comprobante(s) XML cargado(s)`,
        description:
          [
            duplicados.length ? `${duplicados.length} duplicado(s) omitido(s).` : "",
            errores.length ? `${errores.length} error(es): ${errores[0]}` : "",
          ]
            .filter(Boolean)
            .join(" ") || "Listos en bandeja para validar y vincular.",
        variant: errores.length > 0 && agregados.length === 0 ? "destructive" : "default",
      });
    } finally {
      setProcesandoXml(false);
    }
  }

  async function handleGuardarModal() {
    const totalNum = parseNum(form.total);
    if (!form.nombreEmisor.trim() || !(totalNum > 0)) {
      toast({
        title: "Datos incompletos",
        description: "Captura el emisor/proveedor y un total mayor a 0.",
        variant: "destructive",
      });
      return;
    }
    const uuidNorm = form.uuid.trim().toUpperCase();
    if (uuidNorm) {
      const dup = items.find((x) => x.uuid === uuidNorm && x.id !== editando?.id);
      if (dup) {
        toast({
          title: "UUID duplicado",
          description: `Ya existe el comprobante ${dup.serie ? `${dup.serie}-` : ""}${dup.folio} con ese UUID.`,
          variant: "destructive",
        });
        return;
      }
    }

    setGuardando(true);
    try {
      const ahora = Date.now();
      if (editando) {
        const actualizado = construirDesdeForm(editando.id);
        actualizado.codigoCorporativo = editando.codigoCorporativo || actualizado.codigoCorporativo;
        actualizado.claveNumerica = editando.claveNumerica || actualizado.claveNumerica;
        actualizado.actualizadoEn = ahora;
        await persistir(items.map((x) => (x.id === editando.id ? actualizado : x)));
        toast({ title: "Comprobante actualizado", description: `${actualizado.nombreEmisor} · ${fMxn.format(actualizado.total)}` });
      } else {
        const reserva = await reservarSiguienteCodigoCorporativo(db, "DOC", {
          empresa: form.empresa,
          anio: Number((form.fecha || "").slice(0, 4)) || new Date().getFullYear(),
        });
        const nuevo = construirDesdeForm(
          `${uuidNorm ? "CFDI" : "REC"}-${ahora}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        );
        nuevo.codigoCorporativo = reserva.codigoCorporativo;
        nuevo.claveNumerica = reserva.claveNumerica;
        nuevo.empresa = reserva.empresa;
        await persistir([nuevo, ...items]);
        toast({
          title: "Comprobante registrado",
          description: `${nuevo.codigoCorporativo} · ${nuevo.nombreEmisor} · ${fMxn.format(nuevo.total)}`,
        });
      }
      setModalAbierto(false);
    } catch (err) {
      toast({ title: "Error al guardar", description: (err as Error).message, variant: "destructive" });
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstatus(id: string, estatus: EstatusComprobante) {
    const ahora = Date.now();
    await persistir(
      items.map((x) =>
        x.id === id
          ? {
              ...x,
              estatus,
              ...(estatus === "PAGADO" && !x.fechaPago ? { fechaPago: new Date().toISOString().slice(0, 10) } : {}),
              actualizadoEn: ahora,
            }
          : x
      )
    );
    toast({ title: `Comprobante marcado como ${ESTATUS_META[estatus].label}` });
  }

  async function vincularFolio(id: string, folioSolicitud: string) {
    const match = foliosActivos.find((f) => f.folioWeb === folioSolicitud);
    await persistir(
      items.map((x) =>
        x.id === id
          ? {
              ...x,
              folioSolicitud,
              folioOc: x.folioOc || match?.folioLocal || "",
              proyecto: x.proyecto || match?.proyecto || "",
              departamento: x.departamento || match?.area || "",
              actualizadoEn: Date.now(),
            }
          : x
      )
    );
    toast({ title: folioSolicitud ? `Vinculado a ${folioSolicitud}` : "Vínculo retirado" });
  }

  async function eliminar(id: string) {
    await persistir(items.filter((x) => x.id !== id));
    toast({ title: "Comprobante eliminado" });
  }

  function seleccionarProveedor(supplierId: string) {
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) {
      setForm((p) => ({ ...p, supplierId: "" }));
      return;
    }
    const dias = sup.creditTime ? parseInt(sup.creditTime, 10) : 0;
    setForm((p) => ({
      ...p,
      supplierId: sup.id,
      nombreEmisor: sup.name,
      rfcEmisor: sup.rfc || p.rfcEmisor,
      fechaVencimiento: dias > 0 ? sumarDiasIso(p.fecha, dias) : p.fecha,
    }));
  }

  function exportarExcel() {
    const rows = filtrados.map((x) => ({
      Codigo_Corporativo: x.codigoCorporativo || "",
      Clave_Numerica: x.claveNumerica || "",
      Empresa: x.empresa || "LBF",
      Estatus: ESTATUS_META[x.estatus]?.label || x.estatus,
      Version_CFDI: x.versionCfdi || (x.uuid ? "4.0" : "MANUAL"),
      Tipo: x.tipoComprobante || "I",
      Fecha_Emision: x.fecha,
      Fecha_Vencimiento: x.fechaVencimiento || "",
      Serie: x.serie,
      Folio: x.folio,
      UUID: x.uuid || "MANUAL",
      RFC_Emisor: x.rfcEmisor,
      Proveedor_Emisor: x.nombreEmisor,
      RFC_Receptor: x.rfcReceptor || RFC_EMPRESA_LEBAREF,
      Uso_CFDI: x.usoCfdi || "",
      Metodo_Pago: x.metodoPago || "",
      Forma_Pago: x.formaPago || "",
      Categoria: x.categoria || "",
      Departamento: x.departamento || "",
      Proyecto: x.proyecto || "",
      Unidad_Flotilla: x.unidadFlotilla || "",
      Folio_Solicitud: x.folioSolicitud || "",
      Folio_OC: x.folioOc || "",
      Concepto: x.conceptoResumen,
      Subtotal: x.subtotal,
      Descuento: x.descuento || 0,
      IVA: x.iva,
      Retencion_ISR: x.retencionIsr || 0,
      Retencion_IVA: x.retencionIva || 0,
      Total: x.total,
      Moneda: x.moneda,
      Tipo_Cambio: x.tipoCambio || 1,
      Fecha_Pago: x.fechaPago || "",
      Ref_Pago: x.referenciaPago || "",
      Archivo: x.archivoNombre || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Comprobantes XML");
    XLSX.writeFile(wb, `Registro_Comprobantes_LEBAREF_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return items
      .filter((x) => filtroEstatus === "TODOS" || x.estatus === filtroEstatus)
      .filter((x) => filtroCategoria === "TODAS" || (x.categoria || "") === filtroCategoria)
      .filter((x) => !soloSinVincular || !x.folioSolicitud)
      .filter((x) => !soloPpd || (x.metodoPago || "").toUpperCase() === "PPD")
      .filter((x) => enRangoFecha(x.fecha || x.creadoEn, fechaRango))
      .filter((x) => {
        if (!q) return true;
        return [
          x.uuid,
          x.rfcEmisor,
          x.nombreEmisor,
          x.folio,
          x.serie,
          x.folioSolicitud,
          x.folioOc,
          x.proyecto,
          x.unidadFlotilla,
          x.conceptoResumen,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.creadoEn - a.creadoEn);
  }, [items, filtroEstatus, filtroCategoria, soloSinVincular, soloPpd, fechaRango, busqueda]);

  const kpis = useMemo(() => {
    const pend = items.filter((x) => x.estatus === "PENDIENTE");
    const val = items.filter((x) => x.estatus === "VALIDADO");
    const pag = items.filter((x) => x.estatus === "PAGADO");
    const venc = items.filter((x) =>
      validarComprobanteFiscal(x).some((a) => a.codigo === "VENCIDO" || a.codigo === "POR_VENCER")
    );
    const sum = (arr: ComprobanteXml[]) => arr.reduce((s, x) => s + Number(x.total || 0), 0);
    return {
      pendCount: pend.length,
      pendMonto: sum(pend),
      valCount: val.length,
      valMonto: sum(val),
      pagCount: pag.length,
      pagMonto: sum(pag),
      vencCount: venc.length,
      total: sum(items),
    };
  }, [items]);

  const alertasForm = useMemo(
    () => validarComprobanteFiscal(construirDesdeForm(editando?.id), poTotalDe(form.folioOc)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, ordenesCompra]
  );

  if (authLoading || loadingProfile || loadingData) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!tieneAcceso) {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-2">
          <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground" />
          <h2 className="text-lg font-semibold">Acceso restringido</h2>
          <p className="text-sm text-muted-foreground">
            El Registro de Comprobantes XML está habilitado para el Encargado de Compras y Administradores.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileCode2 className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg">Registro de Comprobantes (Bandeja XML CFDI)</CardTitle>
              <CardDescription>
                Carga CFDI 3.3 / 4.0 con validación fiscal (RFC, UUID, PPD y cruce vs OC), vínculo a Solicitud/Flotilla y Contra-Recibo oficial en PDF.
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex">
              <input
                type="file"
                accept=".xml,text/xml,application/xml"
                multiple
                className="hidden"
                disabled={procesandoXml}
                onChange={handleSubirXmlMasivo}
              />
              <span className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground cursor-pointer hover:opacity-90">
                {procesandoXml ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Subir XML masivo
              </span>
            </label>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={abrirNuevo}>
              <PlusCircle className="h-4 w-4" /> Alta / Captura
            </Button>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={!filtrados.length} onClick={exportarExcel}>
              <Download className="h-4 w-4" /> Exportar Excel
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* 5 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20 p-3">
              <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Pendientes ({kpis.pendCount})</div>
              <div className="text-base font-bold text-amber-900 dark:text-amber-100 truncate">{fMxn.format(kpis.pendMonto)}</div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 dark:border-sky-900 dark:bg-sky-950/20 p-3">
              <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">Validados por Pagar ({kpis.valCount})</div>
              <div className="text-base font-bold text-sky-900 dark:text-sky-100 truncate">{fMxn.format(kpis.valMonto)}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20 p-3">
              <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Pagados ({kpis.pagCount})</div>
              <div className="text-base font-bold text-emerald-900 dark:text-emerald-100 truncate">{fMxn.format(kpis.pagMonto)}</div>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/50 dark:border-red-900 dark:bg-red-950/20 p-3">
              <div className="text-[11px] font-semibold text-red-800 dark:text-red-300">Vencidos / ≤7d</div>
              <div className="text-2xl font-bold text-red-900 dark:text-red-100">{kpis.vencCount}</div>
            </div>
            <div className="rounded-xl border bg-muted/40 p-3">
              <div className="text-[11px] font-semibold text-muted-foreground">Total Registrado</div>
              <div className="text-base font-bold truncate">{fMxn.format(kpis.total)}</div>
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["TODOS", "PENDIENTE", "VALIDADO", "PAGADO", "RECHAZADO"] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={filtroEstatus === st ? "default" : "outline"}
                  className="h-8 rounded-full text-xs"
                  onClick={() => setFiltroEstatus(st)}
                >
                  {st === "TODOS" ? "Todos" : ESTATUS_META[st].label}
                </Button>
              ))}
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
              >
                <option value="TODAS">Todas las categorías</option>
                {CATEGORIAS_COMPROBANTE.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
              <label className="inline-flex items-center gap-1.5 rounded-md border px-2.5 h-8 text-xs cursor-pointer hover:bg-muted/50">
                <Checkbox checked={soloSinVincular} onCheckedChange={(c) => setSoloSinVincular(Boolean(c))} />
                Sin vincular
              </label>
              <label className="inline-flex items-center gap-1.5 rounded-md border px-2.5 h-8 text-xs cursor-pointer hover:bg-muted/50">
                <Checkbox checked={soloPpd} onCheckedChange={(c) => setSoloPpd(Boolean(c))} />
                Solo PPD
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px] justify-end">
              <DateRangeFilter
                date={fechaRango}
                onChange={setFechaRango}
                className="h-9 text-xs sm:w-[215px]"
              />
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="h-9 pl-8 text-xs"
                  placeholder="Buscar UUID, RFC, proveedor, OC, proyecto…"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>
              {(Boolean(busqueda) || filtroEstatus !== "TODOS" || filtroCategoria !== "TODAS" || soloSinVincular || soloPpd || Boolean(fechaRango?.from)) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  title="Limpiar filtros"
                  onClick={() => {
                    setBusqueda("");
                    setFiltroEstatus("TODOS");
                    setFiltroCategoria("TODAS");
                    setSoloSinVincular(false);
                    setSoloPpd(false);
                    setFechaRango(undefined);
                  }}
                >
                  <Eraser className="h-4 w-4" />
                  <span className="sr-only">Limpiar filtros</span>
                </Button>
              )}
            </div>
          </div>

          {/* Tabla */}
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha / Folio</TableHead>
                  <TableHead>Emisor / Fiscal</TableHead>
                  <TableHead>UUID / Alertas</TableHead>
                  <TableHead>Solicitud / OC</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!filtrados.length ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                      <ReceiptText className="h-7 w-7 mx-auto mb-2 opacity-40" />
                      No hay comprobantes con esos filtros. Sube archivos <b>.xml</b> CFDI o usa <b>Alta / Captura</b>.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtrados.map((c) => {
                    const alertas = validarComprobanteFiscal(c, poTotalDe(c.folioOc));
                    return (
                      <TableRow key={c.id}>
                        <TableCell className="whitespace-nowrap">
                          {c.codigoCorporativo && (
                            <div className="font-mono text-[10.5px] font-bold text-primary">
                              {c.codigoCorporativo}
                            </div>
                          )}
                          <div className="font-medium text-xs">{c.fecha}</div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {[c.serie, c.folio].filter(Boolean).join("-") || "S/F"}
                          </div>
                          {c.fechaVencimiento && c.estatus !== "PAGADO" && (
                            <div className="text-[10px] text-muted-foreground">Vence: {c.fechaVencimiento}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-xs max-w-[210px] truncate" title={c.nombreEmisor}>
                            {c.nombreEmisor}
                          </div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {c.rfcEmisor || "—"} {c.metodoPago ? `· ${c.metodoPago}` : ""} {c.usoCfdi ? `· ${c.usoCfdi}` : ""}
                          </div>
                          {c.categoria && (
                            <div className="text-[10px] text-muted-foreground">{c.categoria}{c.unidadFlotilla ? ` · ${c.unidadFlotilla}` : ""}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-mono text-[10px] text-muted-foreground max-w-[175px] truncate" title={c.uuid}>
                            {c.uuid || "Captura manual"}
                          </div>
                          <div className="text-[11px] max-w-[210px] truncate" title={c.conceptoResumen}>
                            {c.conceptoResumen || "—"}
                          </div>
                          {alertas.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {alertas.map((al, i) => (
                                <span
                                  key={i}
                                  title={al.mensaje}
                                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                    al.severidad === "error"
                                      ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                  }`}
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  {al.codigo === "RFC_MISMATCH"
                                    ? "RFC"
                                    : al.codigo === "PPD_SIN_REP"
                                    ? "PPD"
                                    : al.codigo === "VENCIDO"
                                    ? "Vencido"
                                    : al.codigo === "POR_VENCER"
                                    ? "Por vencer"
                                    : "Dif. OC"}
                                </span>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <select
                            className="h-8 rounded-md border border-input bg-background px-2 text-[11px] font-mono max-w-[165px]"
                            value={c.folioSolicitud || ""}
                            onChange={(e) => vincularFolio(c.id, e.target.value)}
                          >
                            <option value="">Sin vincular</option>
                            {foliosActivos.map((f) => (
                              <option key={f.folioWeb} value={f.folioWeb}>
                                {f.folioLocal ? `${f.folioLocal} (${f.folioWeb})` : f.folioWeb}
                              </option>
                            ))}
                          </select>
                          {c.folioOc && (
                            <div className="font-mono text-[10px] text-muted-foreground mt-0.5">OC: {c.folioOc}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="font-bold text-xs">{fMxn.format(c.total)}</div>
                          <div className="text-[10px] text-muted-foreground">
                            IVA {fMxn.format(c.iva)}
                            {(c.totalRetenciones || 0) > 0 ? ` · Ret -${fMxn.format(c.totalRetenciones || 0)}` : ""}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10.5px] ${ESTATUS_META[c.estatus]?.cls || ""}`}>
                            {ESTATUS_META[c.estatus]?.label || c.estatus}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap space-x-1">
                          {c.estatus === "PENDIENTE" && (
                            <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => cambiarEstatus(c.id, "VALIDADO")}>
                              <CheckCircle2 className="h-3 w-3" /> Validar
                            </Button>
                          )}
                          {c.estatus === "VALIDADO" && (
                            <Button size="sm" className="h-7 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => cambiarEstatus(c.id, "PAGADO")}>
                              <CheckCircle2 className="h-3 w-3" /> Pagado
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-blue-700 dark:text-blue-400"
                            title="Contra-Recibo PDF"
                            onClick={() => setPreviewPdf(c)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" title="Editar comprobante" onClick={() => abrirEditar(c)}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Eliminar comprobante">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>¿Eliminar comprobante?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Se eliminará el registro de <b>{c.nombreEmisor}</b> ({fMxn.format(c.total)}). Esta acción no se puede deshacer.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => eliminar(c.id)}>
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

      {/* Modal Estructurado Alta / Edición de Comprobante (estilo Cotizaciones) */}
      <Dialog open={modalAbierto} onOpenChange={setModalAbierto}>
        <DialogContent className="sm:max-w-4xl p-0">
          <DialogHeader className="p-6 pb-0 flex flex-row flex-wrap items-start justify-between gap-3 pr-12">
            <div>
              <DialogTitle>
                {editando ? `Editar Comprobante ${[editando.serie, editando.folio].filter(Boolean).join("-")}` : "Alta / Captura de Comprobante"}
              </DialogTitle>
              <DialogDescription>
                Registra un XML CFDI o ticket manual con cruce fiscal, centro de costos y conceptos detallados.
              </DialogDescription>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <label className="inline-flex">
                <input type="file" accept=".xml,text/xml,application/xml" className="hidden" onChange={handleAutollenarDesdeXml} />
                <span className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium cursor-pointer hover:bg-muted">
                  <Upload className="h-3.5 w-3.5" /> Cargar XML para autollenar
                </span>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400"
                onClick={() => setPreviewPdf(construirDesdeForm(editando?.id))}
              >
                <Eye className="h-3.5 w-3.5" /> Vista Previa Contra-Recibo (PDF)
              </Button>
            </div>
          </DialogHeader>

          <div className="px-6 py-4 space-y-4 overflow-y-auto max-h-[calc(82vh-140px)] text-sm">
            {alertasForm.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 space-y-1 text-xs">
                {alertasForm.map((al, i) => (
                  <div key={i} className={`flex items-center gap-2 ${al.severidad === "error" ? "text-red-800 dark:text-red-300 font-semibold" : "text-amber-900 dark:text-amber-200"}`}>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{al.mensaje}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Sección 1: Datos Fiscales */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">1. Datos Fiscales del Comprobante (Familia 12 · DOC)</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {form.codigoCorporativo
                      ? `Folio corporativo inmutable: ${form.codigoCorporativo} · Clave: ${form.claveNumerica || "—"}`
                      : "Al guardar se asignará DOC-LBF/CLF-AAAA-NNNNN (no reutilizable)."}
                  </p>
                </div>
                {form.codigoCorporativo && (
                  <Code128Barcode value={form.codigoCorporativo} height={26} />
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Empresa</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.empresa} onChange={(e) => setForm((p) => ({ ...p, empresa: e.target.value as EmpresaCorporativa }))}>
                    <option value="LBF">LBF — LEBAREF</option>
                    <option value="CLF">CLF</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tipo Documento</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.tipoComprobante} onChange={(e) => setForm((p) => ({ ...p, tipoComprobante: e.target.value as any }))}>
                    <option value="I">I - Factura / Ingreso</option>
                    <option value="E">E - Nota de Crédito / Egreso</option>
                    <option value="P">P - Complemento de Pago (REP)</option>
                    <option value="MANUAL">Ticket / Nota Manual</option>
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold">Proveedor del catálogo (autollena RFC y crédito)</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.supplierId} onChange={(e) => seleccionarProveedor(e.target.value)}>
                    <option value="">— Seleccionar o capturar abajo —</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}{s.rfc ? ` (${s.rfc})` : ""}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Fecha Emisión</Label>
                  <Input type="date" value={form.fecha} onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold">Razón Social / Emisor *</Label>
                  <Input value={form.nombreEmisor} onChange={(e) => setForm((p) => ({ ...p, nombreEmisor: e.target.value }))} placeholder="Nombre comercial o razón social" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">RFC Emisor</Label>
                  <Input className="font-mono uppercase" value={form.rfcEmisor} onChange={(e) => setForm((p) => ({ ...p, rfcEmisor: e.target.value }))} placeholder="XAXX010101000" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">RFC Receptor</Label>
                  <Input className="font-mono uppercase" value={form.rfcReceptor} onChange={(e) => setForm((p) => ({ ...p, rfcReceptor: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Serie / Folio</Label>
                  <div className="flex gap-1.5">
                    <Input className="w-20 font-mono" value={form.serie} onChange={(e) => setForm((p) => ({ ...p, serie: e.target.value }))} placeholder="A" />
                    <Input className="flex-1 font-mono" value={form.folio} onChange={(e) => setForm((p) => ({ ...p, folio: e.target.value }))} placeholder="1042" />
                  </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold">UUID Fiscal</Label>
                  <Input className="font-mono uppercase text-xs" value={form.uuid} onChange={(e) => setForm((p) => ({ ...p, uuid: e.target.value }))} placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Moneda / T.C.</Label>
                  <div className="flex gap-1.5">
                    <select className="flex h-9 w-20 rounded-md border border-input bg-background px-2 text-xs" value={form.moneda} onChange={(e) => setForm((p) => ({ ...p, moneda: e.target.value }))}>
                      <option value="MXN">MXN</option>
                      <option value="USD">USD</option>
                    </select>
                    <Input className="flex-1" inputMode="decimal" value={form.tipoCambio} onChange={(e) => setForm((p) => ({ ...p, tipoCambio: e.target.value }))} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Uso CFDI</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.usoCfdi} onChange={(e) => setForm((p) => ({ ...p, usoCfdi: e.target.value }))}>
                    {USOS_CFDI_COMUNES.map((u) => <option key={u.codigo} value={u.codigo}>{u.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Método Pago</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.metodoPago} onChange={(e) => setForm((p) => ({ ...p, metodoPago: e.target.value }))}>
                    <option value="PUE">PUE - Una sola exhibición</option>
                    <option value="PPD">PPD - Parcialidades / diferido</option>
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold">Forma Pago SAT</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.formaPago} onChange={(e) => setForm((p) => ({ ...p, formaPago: e.target.value }))}>
                    {FORMAS_PAGO_SAT.map((fp) => <option key={fp.codigo} value={fp.codigo}>{fp.label}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Sección 2: Vínculo Operativo */}
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="text-sm font-semibold">2. Vínculo Operativo y Centro de Costos</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Solicitud WEB / SOL</Label>
                  <select
                    className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-mono"
                    value={form.folioSolicitud}
                    onChange={(e) => {
                      const val = e.target.value;
                      const m = foliosActivos.find((f) => f.folioWeb === val);
                      setForm((p) => ({
                        ...p,
                        folioSolicitud: val,
                        folioOc: p.folioOc || m?.folioLocal || "",
                        proyecto: p.proyecto || m?.proyecto || "",
                        departamento: p.departamento || m?.area || "",
                      }));
                    }}
                  >
                    <option value="">Sin vincular</option>
                    {foliosActivos.map((f) => (
                      <option key={f.folioWeb} value={f.folioWeb}>
                        {f.folioLocal ? `${f.folioLocal} (${f.folioWeb})` : f.folioWeb}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Orden de Compra (OC)</Label>
                  <Input
                    list="po-folios-list"
                    className="font-mono uppercase"
                    value={form.folioOc}
                    onChange={(e) => setForm((p) => ({ ...p, folioOc: e.target.value }))}
                    placeholder="OC05-0001"
                  />
                  <datalist id="po-folios-list">
                    {ordenesCompra.map((po) => (
                      <option key={po.id} value={po.purchaseOrderNumber}>
                        {po.supplierName} · {fMxn.format(po.total)}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Categoría del Gasto</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.categoria} onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}>
                    {CATEGORIAS_COMPROBANTE.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Área / Depto.</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.departamento} onChange={(e) => setForm((p) => ({ ...p, departamento: e.target.value }))}>
                    {AREAS_OPCIONES.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Proyecto / Obra</Label>
                  <Input value={form.proyecto} onChange={(e) => setForm((p) => ({ ...p, proyecto: e.target.value }))} placeholder="Ej. Hospital Regional / USO-INTERNO" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Unidad Flotilla (opcional)</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.unidadFlotilla} onChange={(e) => setForm((p) => ({ ...p, unidadFlotilla: e.target.value }))}>
                    <option value="">No aplica</option>
                    {unidadesFlotilla.map((u) => (
                      <option key={u.economico} value={u.economico}>{u.economico} · {u.placas}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Sección 3: Desglose de Importes y Pago */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">3. Desglose de Importes y Control de Pago</h3>
                <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={desglosarDesdeTotal}>
                  <Calculator className="h-3 w-3" /> Desglosar desde Total
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Subtotal</Label>
                  <Input inputMode="decimal" value={form.subtotal} onChange={(e) => recalcularImportes({ subtotal: e.target.value })} placeholder="0.00" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Descuento</Label>
                  <Input inputMode="decimal" value={form.descuento} onChange={(e) => recalcularImportes({ descuento: e.target.value })} placeholder="0.00" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tasa IVA</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.tasaIva} onChange={(e) => recalcularImportes({ tasaIva: e.target.value })}>
                    <option value="16">16%</option>
                    <option value="8">8% (Frontera)</option>
                    <option value="0">0% / Exento</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">IVA Trasladado</Label>
                  <Input inputMode="decimal" value={form.iva} onChange={(e) => setForm((p) => ({ ...p, iva: e.target.value }))} placeholder="0.00" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Retención ISR</Label>
                  <Input inputMode="decimal" value={form.retencionIsr} onChange={(e) => recalcularImportes({ retencionIsr: e.target.value })} placeholder="0.00" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Retención IVA</Label>
                  <Input inputMode="decimal" value={form.retencionIva} onChange={(e) => recalcularImportes({ retencionIva: e.target.value })} placeholder="0.00" />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold">Total Neto ({form.moneda}) *</Label>
                  <Input className="font-bold text-base" inputMode="decimal" value={form.total} onChange={(e) => setForm((p) => ({ ...p, total: e.target.value }))} placeholder="0.00" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Estatus</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.estatus} onChange={(e) => setForm((p) => ({ ...p, estatus: e.target.value as EstatusComprobante }))}>
                    <option value="PENDIENTE">Pendiente</option>
                    <option value="VALIDADO">Validado</option>
                    <option value="PAGADO">Pagado</option>
                    <option value="RECHAZADO">Rechazado</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Fecha Vencimiento</Label>
                  <Input type="date" value={form.fechaVencimiento} onChange={(e) => setForm((p) => ({ ...p, fechaVencimiento: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Fecha Pago Real</Label>
                  <Input type="date" value={form.fechaPago} onChange={(e) => setForm((p) => ({ ...p, fechaPago: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Ref. Bancaria / SPEI</Label>
                  <Input className="font-mono" value={form.referenciaPago} onChange={(e) => setForm((p) => ({ ...p, referenciaPago: e.target.value }))} placeholder="Clave de rastreo" />
                </div>
              </div>
            </div>

            {/* Sección 4: Conceptos y Notas */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">4. Conceptos / Partidas ({form.conceptos.length})</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px] gap-1"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      conceptos: [
                        ...p.conceptos,
                        { cantidad: 1, unidad: "PZA", descripcion: "", valorUnitario: 0, importe: 0 },
                      ],
                    }))
                  }
                >
                  <PlusCircle className="h-3 w-3" /> Agregar concepto
                </Button>
              </div>
              {form.conceptos.length > 0 && (
                <div className="space-y-2">
                  {form.conceptos.map((con, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <Input
                        className="col-span-5 h-8 text-xs"
                        placeholder="Descripción"
                        value={con.descripcion}
                        onChange={(e) => {
                          const next = [...form.conceptos];
                          next[idx] = { ...next[idx], descripcion: e.target.value };
                          setForm((p) => ({ ...p, conceptos: next }));
                        }}
                      />
                      <Input
                        className="col-span-2 h-8 text-xs"
                        placeholder="Unidad"
                        value={con.unidad}
                        onChange={(e) => {
                          const next = [...form.conceptos];
                          next[idx] = { ...next[idx], unidad: e.target.value };
                          setForm((p) => ({ ...p, conceptos: next }));
                        }}
                      />
                      <Input
                        className="col-span-2 h-8 text-xs"
                        inputMode="decimal"
                        placeholder="Cant."
                        value={String(con.cantidad)}
                        onChange={(e) => {
                          const next = [...form.conceptos];
                          const cant = parseNum(e.target.value);
                          next[idx] = { ...next[idx], cantidad: cant, importe: Number((cant * next[idx].valorUnitario).toFixed(2)) };
                          setForm((p) => ({ ...p, conceptos: next }));
                        }}
                      />
                      <Input
                        className="col-span-2 h-8 text-xs"
                        inputMode="decimal"
                        placeholder="P. Unit."
                        value={String(con.valorUnitario)}
                        onChange={(e) => {
                          const next = [...form.conceptos];
                          const pu = parseNum(e.target.value);
                          next[idx] = { ...next[idx], valorUnitario: pu, importe: Number((next[idx].cantidad * pu).toFixed(2)) };
                          setForm((p) => ({ ...p, conceptos: next }));
                        }}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="col-span-1 h-8 w-8 text-destructive"
                        onClick={() => setForm((p) => ({ ...p, conceptos: p.conceptos.filter((_, i) => i !== idx) }))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Resumen del concepto</Label>
                  <Input value={form.conceptoResumen} onChange={(e) => setForm((p) => ({ ...p, conceptoResumen: e.target.value }))} placeholder="Opcional si ya cargaste partidas" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Notas internas / Tesorería</Label>
                  <Input value={form.notas} onChange={(e) => setForm((p) => ({ ...p, notas: e.target.value }))} placeholder="Observaciones de revisión o pago" />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="p-6 bg-muted/30 border-t flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalAbierto(false)}>Cancelar</Button>
            <Button onClick={handleGuardarModal} disabled={guardando}>
              {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editando ? "Guardar Cambios" : "Registrar Comprobante"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Vista Previa Contra-Recibo PDF */}
      <PdfPreviewDialog
        isOpen={Boolean(previewPdf)}
        onOpenChange={(open) => !open && setPreviewPdf(null)}
        title={`Contra-Recibo — ${previewPdf ? [previewPdf.serie, previewPdf.folio].filter(Boolean).join("-") || "Comprobante" : ""}`}
        fileName={`ContraRecibo_${previewPdf ? [previewPdf.serie, previewPdf.folio].filter(Boolean).join("-") || previewPdf.id : "CFDI"}.pdf`}
        generateDoc={() => generarContraReciboPDFDoc(previewPdf!)}
      />
    </div>
  );
}
