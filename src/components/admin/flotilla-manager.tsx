"use client";

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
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
  Car,
  PlusCircle,
  Search,
  Download,
  Edit,
  Trash2,
  Wrench,
  Fuel,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  Eye,
  FileText,
  Gauge,
} from "lucide-react";
import {
  reservarSiguienteCodigoCorporativo,
  type EmpresaCorporativa,
} from "@/lib/codificacion-corporativa";
import { Code128Barcode } from "@/components/ui/code128-barcode";
import {
  CHECKLIST_INICIAL,
  CHECKLIST_LABELS,
  TIPOS_MOVIMIENTO_META,
  calcularEstadisticasUnidad,
  evaluarAlertasVehiculo,
  generarBitacoraFlotillaPDFDoc,
  generarFichaResguardoPDFDoc,
  siguienteEconomico,
  type ChecklistFlotilla,
  type EstatusVehiculo,
  type MovimientoFlotilla,
  type PropiedadVehiculo,
  type TipoMovimientoFlotilla,
  type VehiculoFlotilla,
} from "@/lib/flotilla-utils";

export type { EstatusVehiculo, MovimientoFlotilla, VehiculoFlotilla };

const ESTATUS_VEH_META: Record<EstatusVehiculo, { label: string; cls: string }> = {
  ACTIVA: {
    label: "Activa",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  TALLER: {
    label: "En taller",
    cls: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  EN_TRAMITE: {
    label: "En trámite",
    cls: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  },
  BAJA: {
    label: "Baja",
    cls: "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300",
  },
};

const TIPOS_VEHICULO = [
  "Camioneta Pick-up",
  "Van / Panel de Carga",
  "Sedán / Utilitario",
  "SUV",
  "Camión 3.5 Ton",
  "Motocicleta",
  "Otro",
];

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

const COMBUSTIBLES = ["Gasolina Magna", "Gasolina Premium", "Diésel", "Híbrido", "Eléctrico"];

const fMxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

interface FormVehiculo {
  codigoCorporativo: string;
  claveNumerica: string;
  empresa: EmpresaCorporativa;
  economico: string;
  placas: string;
  vin: string;
  numeroMotor: string;
  marca: string;
  modelo: string;
  anio: string;
  color: string;
  tipo: string;
  propiedad: PropiedadVehiculo;
  tipoCombustible: string;
  capacidadTanqueLitros: string;
  rendimientoEsperadoKmL: string;
  area: string;
  responsable: string;
  licenciaNumero: string;
  licenciaVigencia: string;
  tarjetaCombustible: string;
  tagCaseta: string;
  kilometraje: string;
  intervaloServicioKm: string;
  proximoServicioKm: string;
  estatus: EstatusVehiculo;
  aseguradora: string;
  numeroPoliza: string;
  telefonoSiniestros: string;
  vigenciaSeguro: string;
  tarjetaCirculacionFolio: string;
  tarjetaCirculacionVigencia: string;
  proximaVerificacion: string;
  proximoMantenimiento: string;
  tenenciaAnio: string;
  checklist: ChecklistFlotilla;
  observacionesFisicas: string;
  notas: string;
}

const formInicial = (economicoSugerido = "ECO-01"): FormVehiculo => ({
  codigoCorporativo: "",
  claveNumerica: "",
  empresa: "LBF",
  economico: economicoSugerido,
  placas: "",
  vin: "",
  numeroMotor: "",
  marca: "",
  modelo: "",
  anio: new Date().getFullYear().toString(),
  color: "",
  tipo: "Camioneta Pick-up",
  propiedad: "PROPIA",
  tipoCombustible: "Gasolina Magna",
  capacidadTanqueLitros: "",
  rendimientoEsperadoKmL: "",
  area: "Mantenimiento",
  responsable: "",
  licenciaNumero: "",
  licenciaVigencia: "",
  tarjetaCombustible: "",
  tagCaseta: "",
  kilometraje: "0",
  intervaloServicioKm: "10000",
  proximoServicioKm: "10000",
  estatus: "ACTIVA",
  aseguradora: "",
  numeroPoliza: "",
  telefonoSiniestros: "",
  vigenciaSeguro: "",
  tarjetaCirculacionFolio: "",
  tarjetaCirculacionVigencia: "",
  proximaVerificacion: "",
  proximoMantenimiento: "",
  tenenciaAnio: new Date().getFullYear().toString(),
  checklist: { ...CHECKLIST_INICIAL },
  observacionesFisicas: "",
  notas: "",
});

const parseNum = (v: string) => {
  const n = Number(String(v || "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function FlotillaManager() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const [userData, setUserData] = useState<Record<string, any> | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [vehiculos, setVehiculos] = useState<VehiculoFlotilla[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<"TODOS" | EstatusVehiculo>("TODOS");
  const [filtroArea, setFiltroArea] = useState("TODAS");
  const [soloAlertas, setSoloAlertas] = useState(false);

  const [editando, setEditando] = useState<VehiculoFlotilla | null>(null);
  const [modalUnidad, setModalUnidad] = useState(false);
  const [form, setForm] = useState<FormVehiculo>(() => formInicial());
  const [proximoServicioEditadoManual, setProximoServicioEditadoManual] = useState(false);

  const [unidadBitacora, setUnidadBitacora] = useState<VehiculoFlotilla | null>(null);
  const [movForm, setMovForm] = useState({
    fecha: new Date().toISOString().slice(0, 10),
    tipo: "SERVICIO" as TipoMovimientoFlotilla,
    proveedor: "",
    folioComprobante: "",
    litros: "",
    descripcion: "",
    costo: "",
    km: "",
    reprogramarServicio: true,
  });

  const [previewPdf, setPreviewPdf] = useState<
    | null
    | { tipo: "resguardo"; vehiculo: VehiculoFlotilla }
    | { tipo: "bitacora"; vehiculo: VehiculoFlotilla }
  >(null);

  const [guardando, setGuardando] = useState(false);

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
    Boolean(userData?.permissions?.flotilla) ||
    Boolean(userData?.permissions?.purchase_requests_encargado) ||
    Boolean(userData?.permissions?.purchase_requests_all);

  useEffect(() => {
    if (!tieneAcceso) {
      setLoadingData(false);
      return;
    }
    return onSnapshot(
      doc(db, "config", "flotilla_vehiculos"),
      (snap) => {
        const raw = snap.exists() ? (snap.data()?.vehiculos as VehiculoFlotilla[]) : [];
        setVehiculos(Array.isArray(raw) ? raw : []);
        setLoadingData(false);
      },
      () => {
        setVehiculos([]);
        setLoadingData(false);
      }
    );
  }, [tieneAcceso]);

  async function persistir(nuevos: VehiculoFlotilla[]) {
    await setDoc(
      doc(db, "config", "flotilla_vehiculos"),
      { vehiculos: nuevos, actualizadoEn: Date.now() },
      { merge: true }
    );
  }

  function construirVehiculoDesdeForm(baseId?: string): VehiculoFlotilla {
    const km = Math.max(0, Math.round(parseNum(form.kilometraje)));
    const intervalo = Math.max(0, Math.round(parseNum(form.intervaloServicioKm))) || 10000;
    const proxKm = Math.max(0, Math.round(parseNum(form.proximoServicioKm))) || km + intervalo;
    return {
      id: baseId || `PREVIEW-${Date.now()}`,
      ...(form.codigoCorporativo ? { codigoCorporativo: form.codigoCorporativo } : {}),
      ...(form.claveNumerica ? { claveNumerica: form.claveNumerica } : {}),
      empresa: form.empresa,
      economico: form.economico.trim().toUpperCase() || siguienteEconomico(vehiculos),
      placas: form.placas.trim().toUpperCase(),
      vin: form.vin.trim().toUpperCase(),
      numeroMotor: form.numeroMotor.trim().toUpperCase(),
      marca: form.marca.trim(),
      modelo: form.modelo.trim(),
      anio: form.anio.trim(),
      color: form.color.trim(),
      tipo: form.tipo.trim(),
      propiedad: form.propiedad,
      tipoCombustible: form.tipoCombustible,
      capacidadTanqueLitros: parseNum(form.capacidadTanqueLitros) || undefined,
      rendimientoEsperadoKmL: parseNum(form.rendimientoEsperadoKmL) || undefined,
      area: form.area,
      responsable: form.responsable.trim(),
      licenciaNumero: form.licenciaNumero.trim().toUpperCase(),
      licenciaVigencia: form.licenciaVigencia,
      tarjetaCombustible: form.tarjetaCombustible.trim(),
      tagCaseta: form.tagCaseta.trim(),
      kilometraje: km,
      intervaloServicioKm: intervalo,
      proximoServicioKm: proxKm,
      estatus: form.estatus,
      aseguradora: form.aseguradora.trim(),
      numeroPoliza: form.numeroPoliza.trim().toUpperCase(),
      telefonoSiniestros: form.telefonoSiniestros.trim(),
      vigenciaSeguro: form.vigenciaSeguro,
      tarjetaCirculacionFolio: form.tarjetaCirculacionFolio.trim().toUpperCase(),
      tarjetaCirculacionVigencia: form.tarjetaCirculacionVigencia,
      proximaVerificacion: form.proximaVerificacion,
      proximoMantenimiento: form.proximoMantenimiento,
      tenenciaAnio: form.tenenciaAnio.trim(),
      checklist: { ...CHECKLIST_INICIAL, ...form.checklist },
      observacionesFisicas: form.observacionesFisicas.trim(),
      notas: form.notas.trim(),
      bitacora: editando?.bitacora || [],
      actualizadoEn: Date.now(),
    };
  }

  function abrirNueva() {
    setEditando(null);
    setProximoServicioEditadoManual(false);
    setForm(formInicial(siguienteEconomico(vehiculos)));
    setModalUnidad(true);
  }

  function abrirEditar(v: VehiculoFlotilla) {
    setEditando(v);
    setProximoServicioEditadoManual(true);
    setForm({
      codigoCorporativo: v.codigoCorporativo || "",
      claveNumerica: v.claveNumerica || "",
      empresa: v.empresa || "LBF",
      economico: v.economico || "",
      placas: v.placas || "",
      vin: v.vin || "",
      numeroMotor: v.numeroMotor || "",
      marca: v.marca || "",
      modelo: v.modelo || "",
      anio: v.anio || "",
      color: v.color || "",
      tipo: v.tipo || "Camioneta Pick-up",
      propiedad: v.propiedad || "PROPIA",
      tipoCombustible: v.tipoCombustible || "Gasolina Magna",
      capacidadTanqueLitros: v.capacidadTanqueLitros ? String(v.capacidadTanqueLitros) : "",
      rendimientoEsperadoKmL: v.rendimientoEsperadoKmL ? String(v.rendimientoEsperadoKmL) : "",
      area: v.area || "Mantenimiento",
      responsable: v.responsable || "",
      licenciaNumero: v.licenciaNumero || "",
      licenciaVigencia: v.licenciaVigencia || "",
      tarjetaCombustible: v.tarjetaCombustible || "",
      tagCaseta: v.tagCaseta || "",
      kilometraje: String(v.kilometraje || 0),
      intervaloServicioKm: String(v.intervaloServicioKm || 10000),
      proximoServicioKm: String(v.proximoServicioKm || (v.kilometraje || 0) + (v.intervaloServicioKm || 10000)),
      estatus: v.estatus || "ACTIVA",
      aseguradora: v.aseguradora || "",
      numeroPoliza: v.numeroPoliza || "",
      telefonoSiniestros: v.telefonoSiniestros || "",
      vigenciaSeguro: v.vigenciaSeguro || "",
      tarjetaCirculacionFolio: v.tarjetaCirculacionFolio || "",
      tarjetaCirculacionVigencia: v.tarjetaCirculacionVigencia || "",
      proximaVerificacion: v.proximaVerificacion || "",
      proximoMantenimiento: v.proximoMantenimiento || "",
      tenenciaAnio: v.tenenciaAnio || "",
      checklist: { ...CHECKLIST_INICIAL, ...(v.checklist || {}) },
      observacionesFisicas: v.observacionesFisicas || "",
      notas: v.notas || "",
    });
    setModalUnidad(true);
  }

  function actualizarKmOIntervalo(kmStr: string, intStr: string) {
    setForm((prev) => {
      const next = { ...prev, kilometraje: kmStr, intervaloServicioKm: intStr };
      if (!proximoServicioEditadoManual) {
        const km = Math.max(0, Math.round(parseNum(kmStr)));
        const intv = Math.max(0, Math.round(parseNum(intStr))) || 10000;
        next.proximoServicioKm = String(km + intv);
      }
      return next;
    });
  }

  async function guardarUnidad() {
    const placasNorm = form.placas.trim().toUpperCase();
    if (!placasNorm || !form.marca.trim()) {
      toast({
        title: "Datos incompletos",
        description: "Placas y marca son obligatorias para dar de alta la unidad.",
        variant: "destructive",
      });
      return;
    }
    const duplicada = vehiculos.find(
      (v) => v.placas.trim().toUpperCase() === placasNorm && v.id !== editando?.id
    );
    if (duplicada) {
      toast({
        title: "Placas duplicadas",
        description: `Ya existe la unidad ${duplicada.economico} con placas ${placasNorm}.`,
        variant: "destructive",
      });
      return;
    }

    setGuardando(true);
    try {
      const ahora = Date.now();
      if (editando) {
        const actualizado = construirVehiculoDesdeForm(editando.id);
        actualizado.codigoCorporativo = editando.codigoCorporativo || actualizado.codigoCorporativo;
        actualizado.claveNumerica = editando.claveNumerica || actualizado.claveNumerica;
        actualizado.actualizadoEn = ahora;
        await persistir(vehiculos.map((v) => (v.id === editando.id ? actualizado : v)));
        toast({ title: "Unidad actualizada", description: `${actualizado.codigoCorporativo || actualizado.economico} · ${actualizado.placas}` });
      } else {
        const maxExist = vehiculos.reduce((m, v) => {
          const match = /(\d+)$/.exec(v.codigoCorporativo || "");
          return match ? Math.max(m, parseInt(match[1], 10)) : m;
        }, 0);
        const reserva = await reservarSiguienteCodigoCorporativo(db, "VEH", {
          empresa: form.empresa,
          minimoExistente: Math.max(maxExist, vehiculos.length),
        });
        const nueva = construirVehiculoDesdeForm(
          `VEH-${ahora}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
        );
        nueva.codigoCorporativo = reserva.codigoCorporativo;
        nueva.claveNumerica = reserva.claveNumerica;
        nueva.empresa = form.empresa;
        nueva.bitacora = [];
        nueva.actualizadoEn = ahora;
        await persistir([nueva, ...vehiculos]);
        toast({
          title: "Unidad dada de alta",
          description: `${nueva.codigoCorporativo} (${nueva.claveNumerica}) · ${nueva.placas}. Ya puedes imprimir su Carta Resguardo con Code 128.`,
        });
      }
      setModalUnidad(false);
    } catch (err) {
      toast({ title: "Error al guardar", description: (err as Error).message, variant: "destructive" });
    } finally {
      setGuardando(false);
    }
  }

  async function registrarMovimiento() {
    if (!unidadBitacora || !movForm.descripcion.trim()) {
      toast({ title: "Descripción requerida", variant: "destructive" });
      return;
    }
    setGuardando(true);
    try {
      const kmInput = Math.round(parseNum(movForm.km));
      const kmNuevo = kmInput > 0 ? Math.max(unidadBitacora.kilometraje, kmInput) : unidadBitacora.kilometraje;
      const costo = parseNum(movForm.costo);
      const litros = movForm.tipo === "COMBUSTIBLE" ? parseNum(movForm.litros) : 0;
      const precioLitro = litros > 0 && costo > 0 ? Number((costo / litros).toFixed(2)) : undefined;

      const mov: MovimientoFlotilla = {
        id: `MOV-${Date.now()}`,
        fecha: movForm.fecha,
        tipo: movForm.tipo,
        descripcion: movForm.descripcion.trim(),
        costo,
        km: kmNuevo,
        registradoPor: String(userData?.displayName || user?.email || "Usuario"),
        ...(movForm.proveedor.trim() ? { proveedor: movForm.proveedor.trim() } : {}),
        ...(movForm.folioComprobante.trim() ? { folioComprobante: movForm.folioComprobante.trim().toUpperCase() } : {}),
        ...(litros > 0 ? { litros, precioLitro } : {}),
      };

      const intervalo = unidadBitacora.intervaloServicioKm || 10000;
      const updatedList = vehiculos.map((v) =>
        v.id === unidadBitacora.id
          ? {
              ...v,
              kilometraje: kmNuevo,
              ...(movForm.tipo === "SERVICIO" && movForm.reprogramarServicio
                ? { proximoServicioKm: kmNuevo + intervalo }
                : {}),
              bitacora: [mov, ...(v.bitacora || [])],
              actualizadoEn: Date.now(),
            }
          : v
      );
      await persistir(updatedList);
      setUnidadBitacora(updatedList.find((v) => v.id === unidadBitacora.id) || null);
      setMovForm({
        fecha: new Date().toISOString().slice(0, 10),
        tipo: "SERVICIO",
        proveedor: "",
        folioComprobante: "",
        litros: "",
        descripcion: "",
        costo: "",
        km: "",
        reprogramarServicio: true,
      });
      toast({
        title: "Movimiento registrado en bitácora",
        description:
          movForm.tipo === "SERVICIO" && movForm.reprogramarServicio
            ? `Próximo servicio reprogramado a ${(kmNuevo + intervalo).toLocaleString("es-MX")} km.`
            : undefined,
      });
    } finally {
      setGuardando(false);
    }
  }

  async function eliminarUnidad(id: string) {
    await persistir(vehiculos.filter((v) => v.id !== id));
    toast({ title: "Unidad eliminada" });
  }

  function exportarExcel() {
    const rowsUnidades = filtrados.map((v) => {
      const stats = calcularEstadisticasUnidad(v);
      const alertas = evaluarAlertasVehiculo(v);
      return {
        Codigo_Corporativo: v.codigoCorporativo || "",
        Clave_Numerica: v.claveNumerica || "",
        Empresa: v.empresa || "LBF",
        Economico: v.economico,
        Placas: v.placas,
        VIN: v.vin || "",
        No_Motor: v.numeroMotor || "",
        Marca: v.marca,
        Modelo: v.modelo,
        Anio: v.anio,
        Color: v.color || "",
        Tipo: v.tipo,
        Propiedad: v.propiedad || "PROPIA",
        Combustible: v.tipoCombustible || "",
        Area: v.area || "",
        Responsable: v.responsable,
        Licencia: v.licenciaNumero || "",
        Vigencia_Licencia: v.licenciaVigencia || "",
        Tarjeta_Combustible: v.tarjetaCombustible || "",
        TAG_Caseta: v.tagCaseta || "",
        Kilometraje: v.kilometraje,
        Proximo_Servicio_Km: v.proximoServicioKm || "",
        Estatus: ESTATUS_VEH_META[v.estatus]?.label || v.estatus,
        Aseguradora: v.aseguradora || "",
        Poliza: v.numeroPoliza || "",
        Vigencia_Seguro: v.vigenciaSeguro,
        Folio_Tarjeta_Circ: v.tarjetaCirculacionFolio || "",
        Vigencia_Tarjeta_Circ: v.tarjetaCirculacionVigencia || "",
        Proxima_Verificacion: v.proximaVerificacion,
        Proximo_Mantenimiento: v.proximoMantenimiento,
        Tenencia_Anio: v.tenenciaAnio || "",
        Gasto_Total_MXN: stats.gastoTotal,
        Gasto_Combustible_MXN: stats.gastoCombustible,
        Gasto_Mantto_MXN: stats.gastoMantto,
        Rendimiento_Real_KmL: stats.rendimientoRealKmL ?? "",
        Alertas_Activas: alertas.map((a) => `${a.label}: ${a.detalle}`).join(" | "),
        Notas: [v.observacionesFisicas, v.notas].filter(Boolean).join(" / "),
      };
    });

    const rowsBitacora = filtrados.flatMap((v) =>
      (v.bitacora || []).map((m) => ({
        Economico: v.economico,
        Placas: v.placas,
        Fecha: m.fecha,
        Tipo: TIPOS_MOVIMIENTO_META[m.tipo]?.label || m.tipo,
        Proveedor_Taller: m.proveedor || "",
        Folio_Factura_OC: m.folioComprobante || "",
        Descripcion: m.descripcion,
        Km: m.km,
        Litros: m.litros ?? "",
        Precio_Litro: m.precioLitro ?? "",
        Costo_MXN: m.costo,
        Registrado_Por: m.registradoPor,
      }))
    );

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsUnidades), "Unidades");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(rowsBitacora.length ? rowsBitacora : [{ Mensaje: "Sin movimientos registrados" }]),
      "Bitacora"
    );
    XLSX.writeFile(wb, `Flotilla_LEBAREF_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const areasDisponibles = useMemo(() => {
    const s = new Set<string>(AREAS_OPCIONES);
    vehiculos.forEach((v) => {
      if (v.area) s.add(v.area);
    });
    return Array.from(s);
  }, [vehiculos]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return vehiculos
      .filter((v) => filtroEstatus === "TODOS" || v.estatus === filtroEstatus)
      .filter((v) => filtroArea === "TODAS" || (v.area || "") === filtroArea)
      .filter((v) => !soloAlertas || evaluarAlertasVehiculo(v).length > 0)
      .filter((v) => {
        if (!q) return true;
        return [
          v.codigoCorporativo,
          v.claveNumerica,
          v.empresa,
          v.economico,
          v.placas,
          v.vin,
          v.marca,
          v.modelo,
          v.responsable,
          v.area,
          v.aseguradora,
          v.numeroPoliza,
          v.tipo,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
  }, [vehiculos, filtroEstatus, filtroArea, soloAlertas, busqueda]);

  const kpis = useMemo(() => {
    const activas = vehiculos.filter((v) => v.estatus === "ACTIVA").length;
    const tallerOTramite = vehiculos.filter((v) => v.estatus === "TALLER" || v.estatus === "EN_TRAMITE").length;
    const alertas = vehiculos.filter((v) => evaluarAlertasVehiculo(v).length > 0).length;
    const gastoTotal = vehiculos.reduce((s, v) => s + calcularEstadisticasUnidad(v).gastoTotal, 0);
    return { total: vehiculos.length, activas, tallerOTramite, alertas, gastoTotal };
  }, [vehiculos]);

  const statsBitacora = useMemo(
    () => (unidadBitacora ? calcularEstadisticasUnidad(unidadBitacora) : null),
    [unidadBitacora]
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
            El módulo de Flotilla está restringido a usuarios autorizados por el Administrador.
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
              <Car className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg">Control de Flotilla Vehicular</CardTitle>
              <CardDescription>
                Expediente completo por unidad, Carta Resguardo en PDF, alertas automáticas de seguro/verificación/km y bitácora de combustible y servicios.
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="h-9 gap-1.5" onClick={abrirNueva}>
              <PlusCircle className="h-4 w-4" /> Nueva Unidad
            </Button>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" disabled={!filtrados.length} onClick={exportarExcel}>
              <Download className="h-4 w-4" /> Exportar Excel (2 hojas)
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* 5 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border bg-muted/40 p-3">
              <div className="text-[11px] font-semibold text-muted-foreground">Total Unidades</div>
              <div className="text-2xl font-bold">{kpis.total}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20 p-3">
              <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Activas</div>
              <div className="text-2xl font-bold text-emerald-900 dark:text-emerald-100">{kpis.activas}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20 p-3">
              <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Taller / Trámite</div>
              <div className="text-2xl font-bold text-amber-900 dark:text-amber-100">{kpis.tallerOTramite}</div>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/50 dark:border-red-900 dark:bg-red-950/20 p-3">
              <div className="text-[11px] font-semibold text-red-800 dark:text-red-300">Unidades con Alerta</div>
              <div className="text-2xl font-bold text-red-900 dark:text-red-100">{kpis.alertas}</div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 dark:border-sky-900 dark:bg-sky-950/20 p-3">
              <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">Gasto Acumulado</div>
              <div className="text-lg font-bold text-sky-900 dark:text-sky-100 truncate">{fMxn.format(kpis.gastoTotal)}</div>
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["TODOS", "ACTIVA", "TALLER", "EN_TRAMITE", "BAJA"] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={filtroEstatus === st ? "default" : "outline"}
                  className="h-8 rounded-full text-xs"
                  onClick={() => setFiltroEstatus(st)}
                >
                  {st === "TODOS" ? "Todas" : ESTATUS_VEH_META[st].label}
                </Button>
              ))}
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={filtroArea}
                onChange={(e) => setFiltroArea(e.target.value)}
              >
                <option value="TODAS">Todas las áreas</option>
                {areasDisponibles.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 rounded-md border px-2.5 h-8 text-xs cursor-pointer hover:bg-muted/50">
                <Checkbox checked={soloAlertas} onCheckedChange={(c) => setSoloAlertas(Boolean(c))} />
                Solo con alertas
              </label>
            </div>
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="h-9 pl-8 text-xs"
                placeholder="Buscar económico, placas, VIN, responsable…"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
          </div>

          {/* Tabla */}
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Unidad</TableHead>
                  <TableHead>Vehículo</TableHead>
                  <TableHead>Asignación</TableHead>
                  <TableHead>Kilometraje</TableHead>
                  <TableHead>Alertas Activas</TableHead>
                  <TableHead className="text-right">Gasto Acum.</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!filtrados.length ? (
                  <TableRow>
                    <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                      No hay unidades que coincidan con los filtros. Usa «Nueva Unidad» para dar de alta una.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtrados.map((v) => {
                    const alertas = evaluarAlertasVehiculo(v);
                    const stats = calcularEstadisticasUnidad(v);
                    return (
                      <TableRow key={v.id}>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-xs text-primary">
                              {v.codigoCorporativo || v.economico}
                            </span>
                            <Badge variant="outline" className="text-[9.5px] px-1 py-0">
                              {v.empresa || "LBF"}
                            </Badge>
                          </div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {[v.claveNumerica, v.codigoCorporativo ? v.economico : "", v.placas].filter(Boolean).join(" · ")}
                          </div>
                          {v.vin && (
                            <div className="font-mono text-[9.5px] text-muted-foreground" title={`VIN: ${v.vin}`}>
                              VIN …{v.vin.slice(-6)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-xs">{v.marca} {v.modelo} {v.anio}</div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {v.tipo}{v.tipoCombustible ? ` · ${v.tipoCombustible}` : ""}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium">{v.responsable || "Sin asignar"}</div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {[v.area, v.tarjetaCombustible ? `Gas: ${v.tarjetaCombustible}` : ""].filter(Boolean).join(" · ") || "—"}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-mono whitespace-nowrap">
                          <div>{(v.kilometraje || 0).toLocaleString("es-MX")} km</div>
                          {typeof v.proximoServicioKm === "number" && v.proximoServicioKm > 0 && (
                            <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                              <Gauge className="h-2.5 w-2.5" /> Próx: {v.proximoServicioKm.toLocaleString("es-MX")}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          {!alertas.length ? (
                            <span className="text-[10.5px] text-emerald-700 dark:text-emerald-400 font-medium">Al día</span>
                          ) : (
                            <div className="flex flex-col gap-1 items-start">
                              {alertas.slice(0, 3).map((al, i) => (
                                <span
                                  key={i}
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    al.severidad === "critica"
                                      ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                  }`}
                                >
                                  <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                  {al.label}: {al.detalle}
                                </span>
                              ))}
                              {alertas.length > 3 && (
                                <span className="text-[10px] text-muted-foreground">+{alertas.length - 3} alerta(s) más</span>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="font-semibold text-xs">{fMxn.format(stats.gastoTotal)}</div>
                          {stats.rendimientoRealKmL !== null && (
                            <div className="text-[10px] text-muted-foreground">{stats.rendimientoRealKmL} km/L</div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10.5px] ${ESTATUS_VEH_META[v.estatus]?.cls || ""}`}>
                            {ESTATUS_VEH_META[v.estatus]?.label || v.estatus}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap space-x-1">
                          <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => setUnidadBitacora(v)}>
                            <Wrench className="h-3 w-3" /> Bitácora ({(v.bitacora || []).length})
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-blue-700 dark:text-blue-400"
                            title="Vista Previa Ficha / Carta Resguardo PDF"
                            onClick={() => setPreviewPdf({ tipo: "resguardo", vehiculo: v })}
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" title="Editar unidad" onClick={() => abrirEditar(v)}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Eliminar unidad">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>¿Eliminar unidad {v.economico}?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Se eliminará el expediente de <b>{v.placas}</b> y su bitácora de {(v.bitacora || []).length} movimiento(s). Esta acción no se puede deshacer.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => eliminarUnidad(v.id)}>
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

      {/* Modal Estructurado Alta / Edición Unidad (estilo Cotizaciones) */}
      <Dialog open={modalUnidad} onOpenChange={setModalUnidad}>
        <DialogContent className="sm:max-w-4xl p-0">
          <DialogHeader className="p-6 pb-0 flex flex-row flex-wrap items-start justify-between gap-3 pr-12">
            <div>
              <DialogTitle>
                {editando ? `Editar Unidad ${editando.economico} (${editando.placas})` : "Alta de Unidad Vehicular"}
              </DialogTitle>
              <DialogDescription>
                Expediente técnico, asignación operativa, póliza legal y checklist de entrega para Carta Resguardo.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 shrink-0"
              onClick={() =>
                setPreviewPdf({
                  tipo: "resguardo",
                  vehiculo: construirVehiculoDesdeForm(editando?.id),
                })
              }
            >
              <Eye className="h-4 w-4" /> Vista Previa Ficha / Resguardo (PDF)
            </Button>
          </DialogHeader>

          <div className="px-6 py-4 space-y-5 overflow-y-auto max-h-[calc(82vh-140px)] text-sm">
            {/* Sección 1: Identificación */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">1. Identificación de la Unidad (Familia 02 · VEH)</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {form.codigoCorporativo
                      ? `Identidad inmutable: ${form.codigoCorporativo} · Clave numérica: ${form.claveNumerica || "—"}`
                      : "Al dar de alta se asignará automáticamente el siguiente código VEH-NNNNN y clave 02NNNNN (no reutilizables)."}
                  </p>
                </div>
                {form.codigoCorporativo && (
                  <Code128Barcode value={form.codigoCorporativo} height={28} />
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Empresa (atributo)</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.empresa} onChange={(e) => setForm((p) => ({ ...p, empresa: e.target.value as EmpresaCorporativa }))}>
                    <option value="LBF">LBF — LEBAREF</option>
                    <option value="CLF">CLF</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Alias / No. Económico</Label>
                  <Input className="font-mono uppercase" value={form.economico} onChange={(e) => setForm((p) => ({ ...p, economico: e.target.value }))} placeholder="ECO-03" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Placas *</Label>
                  <Input className="font-mono uppercase" value={form.placas} onChange={(e) => setForm((p) => ({ ...p, placas: e.target.value }))} placeholder="YR-1234-B" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">VIN / No. Serie</Label>
                  <Input className="font-mono uppercase" value={form.vin} onChange={(e) => setForm((p) => ({ ...p, vin: e.target.value }))} placeholder="17 caracteres" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">No. Motor</Label>
                  <Input className="font-mono uppercase" value={form.numeroMotor} onChange={(e) => setForm((p) => ({ ...p, numeroMotor: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Marca *</Label>
                  <Input value={form.marca} onChange={(e) => setForm((p) => ({ ...p, marca: e.target.value }))} placeholder="Nissan" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Modelo</Label>
                  <Input value={form.modelo} onChange={(e) => setForm((p) => ({ ...p, modelo: e.target.value }))} placeholder="NP300" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Año</Label>
                  <Input inputMode="numeric" value={form.anio} onChange={(e) => setForm((p) => ({ ...p, anio: e.target.value }))} placeholder="2025" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Color</Label>
                  <Input value={form.color} onChange={(e) => setForm((p) => ({ ...p, color: e.target.value }))} placeholder="Blanco" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tipo</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.tipo} onChange={(e) => setForm((p) => ({ ...p, tipo: e.target.value }))}>
                    {TIPOS_VEHICULO.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Propiedad</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.propiedad} onChange={(e) => setForm((p) => ({ ...p, propiedad: e.target.value as PropiedadVehiculo }))}>
                    <option value="PROPIA">Propia</option>
                    <option value="ARRENDAMIENTO">Arrendamiento</option>
                    <option value="COMODATO">Comodato</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Combustible</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.tipoCombustible} onChange={(e) => setForm((p) => ({ ...p, tipoCombustible: e.target.value }))}>
                    {COMBUSTIBLES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Tanque (L)</Label>
                    <Input inputMode="numeric" value={form.capacidadTanqueLitros} onChange={(e) => setForm((p) => ({ ...p, capacidadTanqueLitros: e.target.value }))} placeholder="60" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Rend. km/L</Label>
                    <Input inputMode="decimal" value={form.rendimientoEsperadoKmL} onChange={(e) => setForm((p) => ({ ...p, rendimientoEsperadoKmL: e.target.value }))} placeholder="11.5" />
                  </div>
                </div>
              </div>
            </div>

            {/* Sección 2: Asignación y Operación */}
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="text-sm font-semibold text-foreground">2. Asignación y Operación</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Área / Depto.</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.area} onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}>
                    {AREAS_OPCIONES.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Conductor Responsable</Label>
                  <Input value={form.responsable} onChange={(e) => setForm((p) => ({ ...p, responsable: e.target.value }))} placeholder="Nombre completo" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Licencia No.</Label>
                  <Input className="font-mono uppercase" value={form.licenciaNumero} onChange={(e) => setForm((p) => ({ ...p, licenciaNumero: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Vigencia Licencia</Label>
                  <Input type="date" value={form.licenciaVigencia} onChange={(e) => setForm((p) => ({ ...p, licenciaVigencia: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tarjeta Combustible</Label>
                  <Input value={form.tarjetaCombustible} onChange={(e) => setForm((p) => ({ ...p, tarjetaCombustible: e.target.value }))} placeholder="Edenred / SiVale ****" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">TAG Caseta</Label>
                  <Input value={form.tagCaseta} onChange={(e) => setForm((p) => ({ ...p, tagCaseta: e.target.value }))} placeholder="PASE / IAVE" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Estatus Operativo</Label>
                  <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={form.estatus} onChange={(e) => setForm((p) => ({ ...p, estatus: e.target.value as EstatusVehiculo }))}>
                    <option value="ACTIVA">Activa</option>
                    <option value="TALLER">En taller</option>
                    <option value="EN_TRAMITE">En trámite</option>
                    <option value="BAJA">Baja</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Kilometraje Actual</Label>
                  <Input inputMode="numeric" value={form.kilometraje} onChange={(e) => actualizarKmOIntervalo(e.target.value, form.intervaloServicioKm)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Intervalo Servicio (km)</Label>
                  <Input inputMode="numeric" value={form.intervaloServicioKm} onChange={(e) => actualizarKmOIntervalo(form.kilometraje, e.target.value)} placeholder="10000" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Próximo Servicio (km)</Label>
                  <Input
                    inputMode="numeric"
                    value={form.proximoServicioKm}
                    onChange={(e) => {
                      setProximoServicioEditadoManual(true);
                      setForm((p) => ({ ...p, proximoServicioKm: e.target.value }));
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Sección 3: Seguro y Legal */}
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="text-sm font-semibold text-foreground">3. Póliza de Seguro y Documentación Legal</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Aseguradora</Label>
                  <Input value={form.aseguradora} onChange={(e) => setForm((p) => ({ ...p, aseguradora: e.target.value }))} placeholder="Quálitas / GNP / Chubb" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">No. de Póliza</Label>
                  <Input className="font-mono uppercase" value={form.numeroPoliza} onChange={(e) => setForm((p) => ({ ...p, numeroPoliza: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tel. Siniestros</Label>
                  <Input value={form.telefonoSiniestros} onChange={(e) => setForm((p) => ({ ...p, telefonoSiniestros: e.target.value }))} placeholder="800 ..." />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Vigencia Seguro</Label>
                  <Input type="date" value={form.vigenciaSeguro} onChange={(e) => setForm((p) => ({ ...p, vigenciaSeguro: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Folio Tarjeta Circulación</Label>
                  <Input className="font-mono uppercase" value={form.tarjetaCirculacionFolio} onChange={(e) => setForm((p) => ({ ...p, tarjetaCirculacionFolio: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Vigencia T. Circulación</Label>
                  <Input type="date" value={form.tarjetaCirculacionVigencia} onChange={(e) => setForm((p) => ({ ...p, tarjetaCirculacionVigencia: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Próx. Verificación</Label>
                  <Input type="date" value={form.proximaVerificacion} onChange={(e) => setForm((p) => ({ ...p, proximaVerificacion: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Próx. Mantto (Fecha)</Label>
                  <Input type="date" value={form.proximoMantenimiento} onChange={(e) => setForm((p) => ({ ...p, proximoMantenimiento: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tenencia / Refrendo</Label>
                  <Input value={form.tenenciaAnio} onChange={(e) => setForm((p) => ({ ...p, tenenciaAnio: e.target.value }))} placeholder="2026 pagada" />
                </div>
              </div>
            </div>

            {/* Sección 4: Checklist y Observaciones */}
            <div className="rounded-lg border p-4 space-y-3">
              <h3 className="text-sm font-semibold text-foreground">4. Checklist de Entrega / Equipamiento y Observaciones</h3>
              <div className="grid gap-2 sm:grid-cols-3">
                {CHECKLIST_LABELS.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs cursor-pointer hover:bg-muted/40">
                    <Checkbox
                      checked={Boolean(form.checklist[key])}
                      onCheckedChange={(checked) =>
                        setForm((p) => ({
                          ...p,
                          checklist: { ...p.checklist, [key]: Boolean(checked) },
                        }))
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Observaciones físicas / carrocería</Label>
                  <Textarea rows={2} value={form.observacionesFisicas} onChange={(e) => setForm((p) => ({ ...p, observacionesFisicas: e.target.value }))} placeholder="Rayones, golpes previos, estado de llantas…" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Notas administrativas</Label>
                  <Textarea rows={2} value={form.notas} onChange={(e) => setForm((p) => ({ ...p, notas: e.target.value }))} placeholder="Restricciones de uso, observaciones internas…" />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="p-6 bg-muted/30 border-t flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalUnidad(false)}>Cancelar</Button>
            <Button onClick={guardarUnidad} disabled={guardando}>
              {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editando ? "Guardar Cambios" : "Registrar Unidad"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Bitácora por Unidad */}
      <Dialog open={Boolean(unidadBitacora)} onOpenChange={(open) => !open && setUnidadBitacora(null)}>
        <DialogContent className="sm:max-w-3xl p-0">
          <DialogHeader className="p-6 pb-0 flex flex-row flex-wrap items-start justify-between gap-3 pr-12">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <Fuel className="h-4 w-4 text-primary" />
                Bitácora · {unidadBitacora?.economico} ({unidadBitacora?.placas})
              </DialogTitle>
              <DialogDescription>
                {unidadBitacora?.marca} {unidadBitacora?.modelo} {unidadBitacora?.anio} · {(unidadBitacora?.kilometraje || 0).toLocaleString("es-MX")} km actual
              </DialogDescription>
            </div>
            {unidadBitacora && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 shrink-0"
                onClick={() => setPreviewPdf({ tipo: "bitacora", vehiculo: unidadBitacora })}
              >
                <Eye className="h-4 w-4" /> Vista Previa Bitácora (PDF)
              </Button>
            )}
          </DialogHeader>

          <div className="px-6 py-4 space-y-4 overflow-y-auto max-h-[calc(82vh-100px)]">
            {statsBitacora && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-lg border bg-muted/40 p-2.5">
                  <div className="text-[10.5px] text-muted-foreground">Gasto Total</div>
                  <div className="text-sm font-bold">{fMxn.format(statsBitacora.gastoTotal)}</div>
                </div>
                <div className="rounded-lg border bg-emerald-50/50 dark:bg-emerald-950/20 p-2.5">
                  <div className="text-[10.5px] text-emerald-800 dark:text-emerald-300">Combustible ({statsBitacora.litrosTotales} L)</div>
                  <div className="text-sm font-bold">{fMxn.format(statsBitacora.gastoCombustible)}</div>
                </div>
                <div className="rounded-lg border bg-amber-50/50 dark:bg-amber-950/20 p-2.5">
                  <div className="text-[10.5px] text-amber-800 dark:text-amber-300">Mantto / Taller</div>
                  <div className="text-sm font-bold">{fMxn.format(statsBitacora.gastoMantto)}</div>
                </div>
                <div className="rounded-lg border bg-sky-50/50 dark:bg-sky-950/20 p-2.5">
                  <div className="text-[10.5px] text-sky-800 dark:text-sky-300">Rend. Real</div>
                  <div className="text-sm font-bold">
                    {statsBitacora.rendimientoRealKmL !== null ? `${statsBitacora.rendimientoRealKmL} km/L` : "—"}
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-4 rounded-lg border bg-muted/30 p-3 text-xs">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold">Tipo</Label>
                <select
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                  value={movForm.tipo}
                  onChange={(e) => setMovForm((p) => ({ ...p, tipo: e.target.value as TipoMovimientoFlotilla }))}
                >
                  {(Object.keys(TIPOS_MOVIMIENTO_META) as TipoMovimientoFlotilla[]).map((k) => (
                    <option key={k} value={k}>{TIPOS_MOVIMIENTO_META[k].label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold">Fecha</Label>
                <Input className="h-8 text-xs" type="date" value={movForm.fecha} onChange={(e) => setMovForm((p) => ({ ...p, fecha: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold">Proveedor / Taller</Label>
                <Input className="h-8 text-xs" value={movForm.proveedor} onChange={(e) => setMovForm((p) => ({ ...p, proveedor: e.target.value }))} placeholder="Agencia / Gasolinera" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold">Folio Factura / OC</Label>
                <Input className="h-8 text-xs font-mono uppercase" value={movForm.folioComprobante} onChange={(e) => setMovForm((p) => ({ ...p, folioComprobante: e.target.value }))} placeholder="F-1042" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold">Costo MXN</Label>
                <Input className="h-8 text-xs" inputMode="decimal" value={movForm.costo} onChange={(e) => setMovForm((p) => ({ ...p, costo: e.target.value }))} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold">Odómetro (km)</Label>
                <Input className="h-8 text-xs" inputMode="numeric" value={movForm.km} onChange={(e) => setMovForm((p) => ({ ...p, km: e.target.value }))} placeholder={String(unidadBitacora?.kilometraje ?? 0)} />
              </div>
              {movForm.tipo === "COMBUSTIBLE" && (
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Litros</Label>
                  <Input className="h-8 text-xs" inputMode="decimal" value={movForm.litros} onChange={(e) => setMovForm((p) => ({ ...p, litros: e.target.value }))} placeholder="45.0" />
                </div>
              )}
              <div className={`space-y-1 ${movForm.tipo === "COMBUSTIBLE" ? "sm:col-span-4" : "sm:col-span-2"}`}>
                <Label className="text-[11px] font-semibold">Descripción *</Label>
                <Input className="h-8 text-xs" value={movForm.descripcion} onChange={(e) => setMovForm((p) => ({ ...p, descripcion: e.target.value }))} placeholder="Ej. Cambio de aceite y filtros / carga 45 L Magna" />
              </div>
              <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                {movForm.tipo === "SERVICIO" ? (
                  <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <Checkbox
                      checked={movForm.reprogramarServicio}
                      onCheckedChange={(c) => setMovForm((p) => ({ ...p, reprogramarServicio: Boolean(c) }))}
                    />
                    Reprogramar próximo servicio (+{(unidadBitacora?.intervaloServicioKm || 10000).toLocaleString("es-MX")} km)
                  </label>
                ) : <span />}
                <Button size="sm" className="h-8 text-xs" onClick={registrarMovimiento} disabled={guardando}>
                  {guardando && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Agregar a Bitácora
                </Button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2">
              {!(unidadBitacora?.bitacora || []).length ? (
                <p className="text-xs text-muted-foreground text-center py-6">Sin registros en la bitácora.</p>
              ) : (
                (unidadBitacora?.bitacora || []).map((m) => (
                  <div key={m.id} className="rounded-lg border p-2.5 text-xs flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={`text-[10px] ${TIPOS_MOVIMIENTO_META[m.tipo]?.colorClass || ""}`}>
                          {TIPOS_MOVIMIENTO_META[m.tipo]?.label || m.tipo}
                        </Badge>
                        <span className="font-semibold">{m.fecha}</span>
                        {m.folioComprobante && <span className="font-mono text-[10px] text-muted-foreground">({m.folioComprobante})</span>}
                      </div>
                      <div className="text-foreground">{m.descripcion}</div>
                      <div className="text-[10.5px] text-muted-foreground">
                        {m.km.toLocaleString("es-MX")} km
                        {m.proveedor ? ` · ${m.proveedor}` : ""}
                        {m.litros ? ` · ${m.litros} L ($${m.precioLitro || "—"}/L)` : ""}
                        {` · ${m.registradoPor}`}
                      </div>
                    </div>
                    <div className="font-bold whitespace-nowrap">{fMxn.format(m.costo)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Vista Previa PDF oficial */}
      <PdfPreviewDialog
        isOpen={Boolean(previewPdf)}
        onOpenChange={(open) => !open && setPreviewPdf(null)}
        title={
          previewPdf?.tipo === "bitacora"
            ? `Bitácora Vehicular — ${previewPdf.vehiculo.economico}`
            : `Ficha Técnica y Carta Resguardo — ${previewPdf?.vehiculo.economico || "Nueva Unidad"}`
        }
        fileName={
          previewPdf?.tipo === "bitacora"
            ? `Bitacora_${previewPdf.vehiculo.economico}.pdf`
            : `Resguardo_${previewPdf?.vehiculo.economico || "UNIDAD"}.pdf`
        }
        generateDoc={() =>
          previewPdf!.tipo === "bitacora"
            ? generarBitacoraFlotillaPDFDoc(previewPdf!.vehiculo)
            : generarFichaResguardoPDFDoc(previewPdf!.vehiculo)
        }
      />
    </div>
  );
}
