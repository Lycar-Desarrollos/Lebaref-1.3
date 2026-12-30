"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, PlusCircle, Trash2, Sparkles, Eye, EyeOff } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { calcularTotalesOferta } from "@/lib/comparativas-pdf";
import type { OfertaProveedor, PartidaCotizadaOferta, Solicitud } from "@/lib/solicitudes-tipos";

export const PO_PREFILL_STORAGE_KEY = "lebaref_po_prefill";

export interface ProveedorRef {
  id: string;
  name: string;
  rfc?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  creditTime?: string;
  address?: string;
}

export interface PurchaseOrderPrefillPayload {
  solicitudFolio: string;
  folioSistemaLocal?: string;
  proyecto?: string;
  supplierId?: string;
  supplierName: string;
  rfc?: string;
  contacto?: string;
  telefono?: string;
  correo?: string;
  address?: string;
  condicionesPago?: string;
  moneda?: "MXN" | "USD";
  ivaPorcentaje?: number;
  discountPercentage?: number;
  deliveryLocation?: string;
  receiverContact?: string;
  items: Array<{
    description: string;
    unit: string;
    quantity: number;
    price: number;
  }>;
  observations?: string;
}

export function construirPrefillOrdenCompra(
  solicitud: Solicitud,
  oferta: OfertaProveedor,
  proveedores: ProveedorRef[] = []
): PurchaseOrderPrefillPayload {
  const sup = proveedores.find(
    (s) => s.id === oferta.supplierId || s.name.toLowerCase() === oferta.proveedor.toLowerCase()
  );
  const items =
    oferta.partidasCotizadas && oferta.partidasCotizadas.length > 0
      ? oferta.partidasCotizadas.map((p) => ({
          description: p.descripcion,
          unit: p.unidad || "PZA",
          quantity: Math.max(1, Number(p.cantidad) || 1),
          price: Math.max(0, Number(p.precioUnitario) || 0),
        }))
      : solicitud.partidas.length > 0
      ? solicitud.partidas.map((p, idx) => ({
          description: `${p.codigoLocal ? `[${p.codigoLocal}] ` : ""}${p.descripcion}`,
          unit: p.unidad || "PZA",
          quantity: Math.max(1, Number(p.cantidad) || 1),
          price: idx === 0 && solicitud.partidas.length === 1 ? oferta.montoSinIva / Math.max(1, p.cantidad) : 0,
        }))
      : [
          {
            description: `Suministro según cotización ${oferta.referencia || solicitud.folioWeb}`,
            unit: "SRV",
            quantity: 1,
            price: oferta.montoSinIva,
          },
        ];

  return {
    solicitudFolio: solicitud.folioWeb,
    folioSistemaLocal: solicitud.folioSistemaLocal || "",
    proyecto: solicitud.proyecto || "",
    supplierId: oferta.supplierId || sup?.id || "",
    supplierName: oferta.proveedor,
    rfc: oferta.rfc || sup?.rfc || "",
    contacto: oferta.contacto || sup?.contactPerson || "",
    telefono: oferta.telefono || sup?.phone || "",
    correo: oferta.correo || sup?.email || "",
    address: sup?.address || "",
    condicionesPago: oferta.condicionesPago || sup?.creditTime || "Contado",
    moneda: oferta.moneda || "MXN",
    ivaPorcentaje: typeof oferta.ivaPorcentaje === "number" ? oferta.ivaPorcentaje : 16,
    discountPercentage: oferta.descuentoPorcentaje || 0,
    deliveryLocation: solicitud.direccionEntrega || solicitud.lugarEntrega || "",
    receiverContact: solicitud.personaRecibe || solicitud.solicitante.nombre || "",
    items,
    observations: [
      `Generada desde comparativa de ${solicitud.folioSistemaLocal || solicitud.folioWeb} (${solicitud.proyecto}).`,
      oferta.referencia ? `Ref. cotización proveedor: ${oferta.referencia}.` : "",
      oferta.tiempoEntrega ? `Tiempo de entrega: ${oferta.tiempoEntrega}.` : "",
      oferta.garantia ? `Garantía: ${oferta.garantia}.` : "",
      oferta.notas || "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export function construirPrefillOrdenCompraDesdeSolicitud(
  solicitud: Solicitud,
  proveedores: ProveedorRef[] = []
): PurchaseOrderPrefillPayload {
  const ofertas = solicitud.comparativas ?? [];
  const ganadora = ofertas.find((o) => Boolean(o.seleccionada));
  if (ganadora) {
    return construirPrefillOrdenCompra(solicitud, ganadora, proveedores);
  }
  if (ofertas.length === 1 && solicitud.autorizacion?.proveedor) {
    const unica = ofertas[0];
    if (
      unica.proveedor.trim().toLowerCase() ===
      solicitud.autorizacion.proveedor.trim().toLowerCase()
    ) {
      return construirPrefillOrdenCompra(solicitud, unica, proveedores);
    }
  }

  const provAut = solicitud.autorizacion?.proveedor?.trim() || "";
  const sup = provAut
    ? proveedores.find((s) => s.name.toLowerCase() === provAut.toLowerCase())
    : undefined;
  const items =
    solicitud.partidas.length > 0
      ? solicitud.partidas.map((p) => ({
          description: `${p.codigoLocal ? `[${p.codigoLocal}] ` : ""}${p.descripcion}`,
          unit: p.unidad || "PZA",
          quantity: Math.max(1, Number(p.cantidad) || 1),
          price: Math.max(0, Number(p.precioRefSinIva) || 0),
        }))
      : [
          {
            description: `Suministro según solicitud ${solicitud.folioWeb}`,
            unit: "SRV",
            quantity: 1,
            price: Math.max(0, Number(solicitud.autorizacion?.monto) || 0),
          },
        ];

  return {
    solicitudFolio: solicitud.folioWeb,
    folioSistemaLocal: solicitud.folioSistemaLocal || "",
    proyecto: solicitud.proyecto || "",
    supplierId: sup?.id || "",
    supplierName: provAut,
    rfc: sup?.rfc || "",
    contacto: sup?.contactPerson || "",
    telefono: sup?.phone || "",
    correo: sup?.email || "",
    address: sup?.address || "",
    condicionesPago: sup?.creditTime || "Contado",
    moneda: "MXN",
    ivaPorcentaje: 16,
    discountPercentage: 0,
    deliveryLocation: solicitud.direccionEntrega || solicitud.lugarEntrega || "",
    receiverContact: solicitud.personaRecibe || solicitud.solicitante.nombre || "",
    items,
    observations: `Generada desde solicitud autorizada ${solicitud.folioWeb} (${solicitud.proyecto}).`,
  };
}

export function guardarPrefillOrdenCompra(
  solicitud: Solicitud,
  oferta: OfertaProveedor,
  proveedores: ProveedorRef[] = []
) {
  const payload = construirPrefillOrdenCompra(solicitud, oferta, proveedores);
  sessionStorage.setItem(PO_PREFILL_STORAGE_KEY, JSON.stringify(payload));
}

export function guardarPrefillOrdenCompraDesdeSolicitud(
  solicitud: Solicitud,
  proveedores: ProveedorRef[] = []
) {
  const payload = construirPrefillOrdenCompraDesdeSolicitud(solicitud, proveedores);
  sessionStorage.setItem(PO_PREFILL_STORAGE_KEY, JSON.stringify(payload));
}

const parseNum = (v: string) => {
  const n = Number(String(v || "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const fCur = (n: number, mon = "MXN") =>
  `$${(Number(n) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${mon}`;

interface ModalCotizacionProveedorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  solicitud: Solicitud | null;
  solicitudesDisponibles?: Solicitud[];
  onChangeSolicitud?: (folioWeb: string) => void;
  ofertaEditar?: OfertaProveedor | null;
  proveedores: ProveedorRef[];
  registradoPor: string;
  onSave: (solicitud: Solicitud, oferta: OfertaProveedor, esEdicion: boolean) => Promise<void>;
}

export function ModalCotizacionProveedor({
  open,
  onOpenChange,
  solicitud,
  solicitudesDisponibles,
  onChangeSolicitud,
  ofertaEditar = null,
  proveedores,
  registradoPor,
  onSave,
}: ModalCotizacionProveedorProps) {
  const { toast } = useToast();
  const [guardando, setGuardando] = useState(false);

  const [supplierId, setSupplierId] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [rfc, setRfc] = useState("");
  const [contacto, setContacto] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");

  const [referencia, setReferencia] = useState("");
  const [moneda, setMoneda] = useState<"MXN" | "USD">("MXN");
  const [tipoCambio, setTipoCambio] = useState("1");
  const [tiempoEntrega, setTiempoEntrega] = useState("24 - 48 hrs");
  const [disponibilidad, setDisponibilidad] = useState<"EN_STOCK" | "SOBRE_PEDIDO" | "IMPORTACION">("EN_STOCK");
  const [vigencia, setVigencia] = useState("");
  const [condicionesPago, setCondicionesPago] = useState("Crédito 30 días");
  const [garantia, setGarantia] = useState("12 meses");

  const [montoSinIva, setMontoSinIva] = useState("");
  const [descuentoPorcentaje, setDescuentoPorcentaje] = useState("0");
  const [flete, setFlete] = useState("0");
  const [ivaPorcentaje, setIvaPorcentaje] = useState("16");
  const [partidasCot, setPartidasCot] = useState<PartidaCotizadaOferta[]>([]);
  const [notas, setNotas] = useState("");
  const [visibleParaSolicitante, setVisibleParaSolicitante] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (ofertaEditar) {
      setSupplierId(ofertaEditar.supplierId || "");
      setProveedor(ofertaEditar.proveedor || "");
      setRfc(ofertaEditar.rfc || "");
      setContacto(ofertaEditar.contacto || "");
      setTelefono(ofertaEditar.telefono || "");
      setCorreo(ofertaEditar.correo || "");
      setReferencia(ofertaEditar.referencia || "");
      setMoneda(ofertaEditar.moneda || "MXN");
      setTipoCambio(String(ofertaEditar.tipoCambio || 1));
      setTiempoEntrega(ofertaEditar.tiempoEntrega || "24 - 48 hrs");
      setDisponibilidad(ofertaEditar.disponibilidad || "EN_STOCK");
      setVigencia(ofertaEditar.vigencia || "");
      setCondicionesPago(ofertaEditar.condicionesPago || "Crédito 30 días");
      setGarantia(ofertaEditar.garantia || "12 meses");
      setMontoSinIva(String(ofertaEditar.montoSinIva ?? ""));
      setDescuentoPorcentaje(String(ofertaEditar.descuentoPorcentaje ?? 0));
      setFlete(String(ofertaEditar.flete ?? 0));
      setIvaPorcentaje(String(ofertaEditar.ivaPorcentaje ?? 16));
      setPartidasCot(Array.isArray(ofertaEditar.partidasCotizadas) ? ofertaEditar.partidasCotizadas : []);
      setNotas(ofertaEditar.notas || "");
      setVisibleParaSolicitante(Boolean(ofertaEditar.visibleParaSolicitante));
    } else {
      const vig = new Date();
      vig.setDate(vig.getDate() + 15);
      setSupplierId("");
      setProveedor("");
      setRfc("");
      setContacto("");
      setTelefono("");
      setCorreo("");
      setReferencia("");
      setMoneda("MXN");
      setTipoCambio("1");
      setTiempoEntrega("24 - 48 hrs");
      setDisponibilidad("EN_STOCK");
      setVigencia(vig.toISOString().slice(0, 10));
      setCondicionesPago("Crédito 30 días");
      setGarantia("12 meses");
      setMontoSinIva("");
      setDescuentoPorcentaje("0");
      setFlete("0");
      setIvaPorcentaje("16");
      setPartidasCot([]);
      setNotas("");
      setVisibleParaSolicitante(false);
    }
  }, [open, ofertaEditar]);

  function handleSelectSupplier(id: string) {
    setSupplierId(id);
    const sup = proveedores.find((s) => s.id === id);
    if (!sup) return;
    setProveedor(sup.name);
    setRfc(sup.rfc || "");
    setContacto(sup.contactPerson || "");
    setTelefono(sup.phone || "");
    setCorreo(sup.email || "");
    if (sup.creditTime) {
      setCondicionesPago(
        sup.creditTime.toLowerCase() === "contado"
          ? "Contado"
          : /^\d+$/.test(sup.creditTime.trim())
          ? `Crédito ${sup.creditTime.trim()} días`
          : sup.creditTime
      );
    }
  }

  function cargarPartidasSolicitud() {
    if (!solicitud || !solicitud.partidas.length) return;
    const rows: PartidaCotizadaOferta[] = solicitud.partidas.map((p) => ({
      descripcion: `${p.codigoLocal ? `[${p.codigoLocal}] ` : ""}${p.descripcion}`,
      cantidad: Number(p.cantidad) || 1,
      unidad: p.unidad || "PZA",
      precioUnitario: Number(p.precioRefSinIva) || 0,
    }));
    setPartidasCot(rows);
    const sum = rows.reduce((s, r) => s + r.cantidad * r.precioUnitario, 0);
    if (sum > 0) setMontoSinIva(sum.toFixed(2));
  }

  function updatePartida(idx: number, patch: Partial<PartidaCotizadaOferta>) {
    setPartidasCot((prev) => {
      const next = prev.map((row, i) => (i === idx ? { ...row, ...patch } : row));
      const sum = next.reduce((s, r) => s + (Number(r.cantidad) || 0) * (Number(r.precioUnitario) || 0), 0);
      setMontoSinIva(sum.toFixed(2));
      return next;
    });
  }

  const totales = useMemo(
    () =>
      calcularTotalesOferta({
        montoSinIva: parseNum(montoSinIva),
        descuentoPorcentaje: parseNum(descuentoPorcentaje),
        flete: parseNum(flete),
        ivaPorcentaje: parseNum(ivaPorcentaje),
        moneda,
        tipoCambio: parseNum(tipoCambio),
      }),
    [montoSinIva, descuentoPorcentaje, flete, ivaPorcentaje, moneda, tipoCambio]
  );

  async function handleSubmit() {
    if (!solicitud) {
      toast({ title: "Selecciona una solicitud", variant: "destructive" });
      return;
    }
    const montoNum = parseNum(montoSinIva);
    if (!proveedor.trim() || !(montoNum > 0)) {
      toast({
        title: "Datos incompletos",
        description: "Captura el nombre del proveedor y un monto sin IVA mayor a 0.",
        variant: "destructive",
      });
      return;
    }
    setGuardando(true);
    try {
      const partidasValidas = partidasCot.filter((p) => p.descripcion.trim());
      const oferta: OfertaProveedor = {
        id: ofertaEditar?.id || `OF-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        ...(supplierId ? { supplierId } : {}),
        proveedor: proveedor.trim(),
        rfc: rfc.trim().toUpperCase(),
        ...(contacto.trim() ? { contacto: contacto.trim() } : {}),
        ...(telefono.trim() ? { telefono: telefono.trim() } : {}),
        ...(correo.trim() ? { correo: correo.trim() } : {}),
        referencia: referencia.trim(),
        moneda,
        tipoCambio: moneda === "USD" ? parseNum(tipoCambio) || 1 : 1,
        tiempoEntrega: tiempoEntrega.trim(),
        disponibilidad,
        ...(vigencia ? { vigencia } : {}),
        condicionesPago: condicionesPago.trim(),
        garantia: garantia.trim(),
        montoSinIva: montoNum,
        descuentoPorcentaje: parseNum(descuentoPorcentaje) || 0,
        flete: parseNum(flete) || 0,
        ivaPorcentaje: parseNum(ivaPorcentaje),
        montoTotalConIva: totales.totalConIva,
        ...(partidasValidas.length > 0 ? { partidasCotizadas: partidasValidas } : {}),
        notas: notas.trim(),
        seleccionada: ofertaEditar?.seleccionada || false,
        visibleParaSolicitante: Boolean(visibleParaSolicitante),
        registradaPor: ofertaEditar?.registradaPor || registradoPor,
        registradaEn: ofertaEditar?.registradaEn || Date.now(),
      };
      await onSave(solicitud, oferta, Boolean(ofertaEditar));
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Error al guardar oferta", description: (e as Error).message, variant: "destructive" });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl p-0">
        <DialogHeader className="p-6 pb-0">
          <DialogTitle>
            {ofertaEditar ? `Editar Cotización · ${ofertaEditar.proveedor}` : "Registrar Cotización de Proveedor"}
          </DialogTitle>
          <DialogDescription>
            {solicitud
              ? `Para ${solicitud.folioSistemaLocal || solicitud.folioWeb} · ${solicitud.proyecto}`
              : "Selecciona una solicitud y captura la oferta del proveedor."}
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-4 space-y-4 overflow-y-auto max-h-[calc(82vh-140px)] text-sm">
          {solicitudesDisponibles && onChangeSolicitud && !ofertaEditar && (
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
              <Label className="text-xs font-semibold">Solicitud a cotizar *</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-mono"
                value={solicitud?.folioWeb || ""}
                onChange={(e) => onChangeSolicitud(e.target.value)}
              >
                <option value="">— Seleccionar solicitud —</option>
                {solicitudesDisponibles.map((sol) => (
                  <option key={sol.folioWeb} value={sol.folioWeb}>
                    {sol.folioSistemaLocal ? `${sol.folioSistemaLocal} (${sol.folioWeb})` : sol.folioWeb} · {sol.proyecto}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Sección 1: Proveedor */}
          <div className="rounded-lg border p-4 space-y-3">
            <h3 className="text-sm font-semibold">1. Datos del Proveedor</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold">Catálogo de proveedores (autollena datos)</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  value={supplierId}
                  onChange={(e) => handleSelectSupplier(e.target.value)}
                >
                  <option value="">— Seleccionar del catálogo o capturar abajo —</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.rfc ? ` (${p.rfc})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Proveedor / Razón Social *</Label>
                <Input value={proveedor} onChange={(e) => setProveedor(e.target.value)} placeholder="Distribuidor / Proveedor" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">RFC</Label>
                <Input className="font-mono uppercase" value={rfc} onChange={(e) => setRfc(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Contacto / Asesor</Label>
                <Input value={contacto} onChange={(e) => setContacto(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Teléfono</Label>
                  <Input value={telefono} onChange={(e) => setTelefono(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Correo</Label>
                  <Input value={correo} onChange={(e) => setCorreo(e.target.value)} />
                </div>
              </div>
            </div>
          </div>

          {/* Sección 2: Condiciones Comerciales */}
          <div className="rounded-lg border p-4 space-y-3">
            <h3 className="text-sm font-semibold">2. Condiciones Comerciales</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Folio / Ref. Cotización</Label>
                <Input className="font-mono" value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="COT-PROV-102" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Moneda</Label>
                <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={moneda} onChange={(e) => setMoneda(e.target.value as "MXN" | "USD")}>
                  <option value="MXN">MXN</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              {moneda === "USD" && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tipo de Cambio</Label>
                  <Input inputMode="decimal" value={tipoCambio} onChange={(e) => setTipoCambio(e.target.value)} placeholder="20.00" />
                </div>
              )}
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Disponibilidad</Label>
                <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={disponibilidad} onChange={(e) => setDisponibilidad(e.target.value as any)}>
                  <option value="EN_STOCK">En stock</option>
                  <option value="SOBRE_PEDIDO">Sobre pedido</option>
                  <option value="IMPORTACION">Importación</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Tiempo de Entrega</Label>
                <Input value={tiempoEntrega} onChange={(e) => setTiempoEntrega(e.target.value)} placeholder="24 - 48 hrs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Vigencia de Oferta</Label>
                <Input type="date" value={vigencia} onChange={(e) => setVigencia(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Condiciones de Pago</Label>
                <Input value={condicionesPago} onChange={(e) => setCondicionesPago(e.target.value)} placeholder="Crédito 30 días" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Garantía</Label>
                <Input value={garantia} onChange={(e) => setGarantia(e.target.value)} placeholder="12 meses" />
              </div>
            </div>
          </div>

          {/* Sección 3: Desglose Económico */}
          <div className="rounded-lg border p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">3. Desglose Económico</h3>
              {solicitud && solicitud.partidas.length > 0 && (
                <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={cargarPartidasSolicitud}>
                  <Sparkles className="h-3 w-3" /> Cargar partidas de la solicitud ({solicitud.partidas.length})
                </Button>
              )}
            </div>

            {partidasCot.length > 0 && (
              <div className="space-y-2 rounded-md border bg-muted/20 p-2.5">
                {partidasCot.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                    <Input className="col-span-5 h-8 text-xs" value={p.descripcion} onChange={(e) => updatePartida(idx, { descripcion: e.target.value })} />
                    <Input className="col-span-2 h-8 text-xs" inputMode="decimal" value={String(p.cantidad)} onChange={(e) => updatePartida(idx, { cantidad: parseNum(e.target.value) })} />
                    <Input className="col-span-2 h-8 text-xs" value={p.unidad} onChange={(e) => updatePartida(idx, { unidad: e.target.value })} />
                    <Input className="col-span-2 h-8 text-xs" inputMode="decimal" placeholder="P. Unit." value={String(p.precioUnitario)} onChange={(e) => updatePartida(idx, { precioUnitario: parseNum(e.target.value) })} />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="col-span-1 h-8 w-8 text-destructive"
                      onClick={() => {
                        const next = partidasCot.filter((_, i) => i !== idx);
                        setPartidasCot(next);
                        const sum = next.reduce((s, r) => s + r.cantidad * r.precioUnitario, 0);
                        setMontoSinIva(sum > 0 ? sum.toFixed(2) : montoSinIva);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-[11px] gap-1"
                  onClick={() =>
                    setPartidasCot((prev) => [...prev, { descripcion: "", cantidad: 1, unidad: "PZA", precioUnitario: 0 }])
                  }
                >
                  <PlusCircle className="h-3 w-3" /> Agregar renglón
                </Button>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-4 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Subtotal s/IVA ({moneda}) *</Label>
                <Input inputMode="decimal" value={montoSinIva} onChange={(e) => setMontoSinIva(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Descuento (%)</Label>
                <Input inputMode="decimal" value={descuentoPorcentaje} onChange={(e) => setDescuentoPorcentaje(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Flete / Envío</Label>
                <Input inputMode="decimal" value={flete} onChange={(e) => setFlete(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">IVA (%)</Label>
                <select className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" value={ivaPorcentaje} onChange={(e) => setIvaPorcentaje(e.target.value)}>
                  <option value="16">16%</option>
                  <option value="8">8%</option>
                  <option value="0">0%</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg bg-muted/50 border p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-muted-foreground">Subtotal neto</span>
                <div className="font-semibold">{fCur(totales.subtotalNeto, moneda)}</div>
              </div>
              <div>
                <span className="text-muted-foreground">IVA ({ivaPorcentaje}%)</span>
                <div className="font-semibold">{fCur(totales.ivaMonto, moneda)}</div>
              </div>
              <div>
                <span className="text-muted-foreground">Total c/IVA</span>
                <div className="font-bold text-primary text-sm">{fCur(totales.totalConIva, moneda)}</div>
              </div>
              {moneda === "USD" && (
                <div>
                  <span className="text-muted-foreground">Equiv. MXN</span>
                  <div className="font-bold">{fCur(totales.totalMxn, "MXN")}</div>
                </div>
              )}
            </div>
          </div>

          {/* Sección 4: Notas y Visibilidad */}
          <div className="rounded-lg border p-4 space-y-3">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">4. Notas / Alcance de la oferta</Label>
              <Textarea rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Condiciones de entrega, inclusiones, exclusiones…" />
            </div>
            <label
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                visibleParaSolicitante
                  ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30"
                  : "border-border bg-muted/30"
              }`}
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-[220px]">
                <Checkbox
                  checked={visibleParaSolicitante}
                  onCheckedChange={(c) => setVisibleParaSolicitante(Boolean(c))}
                  className="mt-0.5"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold">
                    Mostrar esta cotización al ingeniero solicitante
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Si está en Sí, el ingeniero podrá ver los detalles y el PDF de esta cotización dentro de su solicitud. Por defecto es No (solo Compras).
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                  visibleParaSolicitante
                    ? "border-emerald-400 bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                    : "border-slate-300 bg-background text-muted-foreground"
                }`}
              >
                {visibleParaSolicitante ? (
                  <>
                    <Eye className="h-3 w-3" /> Sí · Visible al Ing.
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3" /> No · Solo Compras
                  </>
                )}
              </span>
            </label>
          </div>
        </div>

        <DialogFooter className="p-6 bg-muted/30 border-t flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={guardando}>
            {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {ofertaEditar ? "Guardar Cambios" : "Registrar Cotización"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
