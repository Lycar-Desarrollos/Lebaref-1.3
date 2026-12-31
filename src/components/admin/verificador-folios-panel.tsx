"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { doc, onSnapshot } from "firebase/firestore";
import {
  Camera,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Loader2,
  ArrowRight,
  Lock,
  QrCode,
  X,
  ExternalLink,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { resolveInventoryPermissions } from "@/lib/inventory-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  buscarFolioEnFirestore,
  construirUrlVerificacionFolio,
  extraerFolioDeEscaneo,
  type CampoDetalleVerificacion,
  type ResultadoVerificacionInterna,
} from "@/lib/verificador-folios";

const FOLIOS_DEMO = [
  "WEB-2026-00023",
  "WEB-2026-00021",
  "CTR-LBF-2026-00001",
  "UBI-00001",
  "FAKE-99999",
];

const fMxn = (n: any) =>
  `$${(Number(n) || 0).toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function VerificadorFoliosPanel() {
  const { user, isLoading: authLoading } = useAuth();
  const [userData, setUserData] = useState<Record<string, any> | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [folioInput, setFolioInput] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultado, setResultado] =
    useState<ResultadoVerificacionInterna | null>(null);
  const [qrPreview, setQrPreview] = useState<string>("");

  const [camaraActiva, setCamaraActiva] = useState(false);
  const [camaraError, setCamaraError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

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

  const role = userData?.role;
  const perms = useMemo(() => userData?.permissions || {}, [userData]);
  const isAdmin = role === "admin";
  const isCompras =
    isAdmin ||
    Boolean(perms.purchase_requests_encargado || perms.purchase_requests_all);
  const isVentas = isAdmin || Boolean(perms.quotes || perms.clients || perms.services);
  const hasInventoryAccess =
    isAdmin ||
    Boolean(
      perms.spare_parts ||
        perms.spare_parts_viewer ||
        perms.spare_parts_coordinator ||
        perms.spare_parts_manager
    );
  const invPerms = useMemo(() => resolveInventoryPermissions(userData), [userData]);

  const detenerCamara = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamaraActiva(false);
  }, []);

  const verificarFolio = useCallback(
    async (raw: string) => {
      const folio = extraerFolioDeEscaneo(raw);
      if (!folio || !user) return;
      setFolioInput(folio);
      setBuscando(true);
      setErrorMsg(null);
      setQrPreview("");
      try {
        const res = await buscarFolioEnFirestore(db, folio);
        const pub = res.publico;

        if (!res.encontrado || !res.rawDoc) {
          setResultado({
            ...pub,
            accesoPermitido: true,
          });
          return;
        }

        const d = res.rawDoc;
        let accesoPermitido = false;
        let motivoRestriccion: string | undefined;
        let titulo = pub.tipoDocumento;
        let subtitulo = pub.folio;
        let rutaModulo: string | undefined;
        const campos: CampoDetalleVerificacion[] = [];

        if (res.familia === "SOL") {
          const esPropia = d.solicitanteUid === user.uid;
          const esJefeMismaArea =
            Boolean(perms.purchase_requests_jefe) &&
            String(d.area || "").toUpperCase() ===
              String(userData?.department || "").toUpperCase();
          if (isCompras || esPropia || esJefeMismaArea || hasInventoryAccess) {
            accesoPermitido = true;
            titulo = d.proyecto || pub.tipoDocumento;
            subtitulo = `Solicita: ${d.solicitante?.nombre || "—"}`;
            rutaModulo = "/admin/solicitudes-compra";
            campos.push(
              { etiqueta: "Área", valor: String(d.area || "—") },
              { etiqueta: "Fecha requerida", valor: String(d.fechaRequerida || "—") },
              { etiqueta: "Partidas", valor: `${Array.isArray(d.partidas) ? d.partidas.length : 0} partida(s)` },
              { etiqueta: "Urgencia", valor: String(d.urgencia || "NORMAL") }
            );
            if (isCompras && d.autorizacion?.proveedor) {
              campos.push(
                { etiqueta: "Proveedor", valor: String(d.autorizacion.proveedor) },
                { etiqueta: "Monto autorizado s/IVA", valor: fMxn(d.autorizacion.monto) }
              );
            }
          } else {
            motivoRestriccion = "Solo puedes verificar tus propias solicitudes de compra.";
          }
        } else if (res.familia === "ODC") {
          if (isCompras || Boolean(perms.purchase_orders)) {
            accesoPermitido = true;
            titulo = d.supplierName || "Orden de Compra";
            subtitulo = d.projectOrCostCenter || pub.folio;
            rutaModulo = "/admin/purchase-orders";
            campos.push(
              { etiqueta: "Proveedor", valor: String(d.supplierName || "—") },
              { etiqueta: "Proyecto", valor: String(d.projectOrCostCenter || "—") },
              { etiqueta: "Total", valor: `${fMxn(d.total)} ${d.currency || "MXN"}` },
              { etiqueta: "Solicitud vinculada", valor: String(d.solicitudFolio || "—") }
            );
          } else {
            motivoRestriccion = "Las Órdenes de Compra solo están habilitadas para Compras / Administración.";
          }
        } else if (res.familia === "DOC") {
          if (isCompras || Boolean(perms.comprobantes)) {
            accesoPermitido = true;
            titulo = d.nombreEmisor || "Comprobante CFDI";
            subtitulo = d.uuid || pub.folio;
            rutaModulo = "/admin/comprobantes";
            campos.push(
              { etiqueta: "Emisor", valor: String(d.nombreEmisor || "—") },
              { etiqueta: "RFC", valor: String(d.rfcEmisor || "—") },
              { etiqueta: "Total", valor: `${fMxn(d.total)} ${d.moneda || "MXN"}` },
              { etiqueta: "OC vinculada", valor: String(d.folioOc || "—") }
            );
          } else {
            motivoRestriccion = "Los Comprobantes XML son exclusivos de Compras / Contabilidad.";
          }
        } else if (res.familia === "CTR") {
          if (isCompras || Boolean(perms.contratos)) {
            accesoPermitido = true;
            titulo = d.titulo || "Contrato Corporativo";
            subtitulo = d.contraparte || pub.folio;
            rutaModulo = "/admin/contratos";
            campos.push(
              { etiqueta: "Contraparte", valor: String(d.contraparte || "—") },
              { etiqueta: "Vigencia", valor: `${d.fechaInicio || "—"} al ${d.fechaFin || "—"}` },
              { etiqueta: "Monto", valor: `${fMxn(d.monto)} ${d.moneda || "MXN"}` },
              { etiqueta: "Tipo", valor: String(d.tipo || "—") }
            );
          } else {
            motivoRestriccion = "Los Contratos Corporativos están restringidos a Compras / Dirección.";
          }
        } else if (res.familia === "UBI") {
          accesoPermitido = true;
          titulo = `${d.zona || ""} ${d.rack ? `· ${d.rack}` : ""}`.trim() || "Ubicación de Almacén";
          subtitulo = d.almacen || "Almacén Central";
          rutaModulo = "/admin/spare-parts?tab=ubicaciones";
          campos.push(
            { etiqueta: "Almacén", valor: String(d.almacen || "—") },
            { etiqueta: "Zona / Pasillo", valor: `${d.zona || "—"} / ${d.pasillo || "—"}` },
            { etiqueta: "Rack / Nivel", valor: `${d.rack || "—"} / ${d.nivel || "—"}` },
            { etiqueta: "Descripción", valor: String(d.descripcion || "—") }
          );
        } else if (res.familia === "VEH") {
          accesoPermitido = true;
          titulo = `${d.economico || ""} ${d.marca || ""} ${d.modelo || ""}`.trim() || "Unidad de Flotilla";
          subtitulo = d.placas ? `Placas: ${d.placas}` : pub.folio;
          rutaModulo = isCompras || Boolean(perms.flotilla) ? "/admin/flotilla" : undefined;
          campos.push(
            { etiqueta: "Económico", valor: String(d.economico || "—") },
            { etiqueta: "Placas", valor: String(d.placas || "—") },
            { etiqueta: "Responsable", valor: String(d.responsable || "—") },
            { etiqueta: "Kilometraje", valor: d.kilometraje ? `${Number(d.kilometraje).toLocaleString("es-MX")} km` : "—" }
          );
        } else if (res.familia === "VAL") {
          if (isCompras || hasInventoryAccess || d.userId === user.uid) {
            accesoPermitido = true;
            titulo = d.folio || "Vale de Almacén";
            subtitulo = `Recibe: ${d.recipientName || "—"}`;
            rutaModulo = "/admin/spare-parts";
            campos.push(
              { etiqueta: "Tipo", valor: String(d.type || "—") },
              { etiqueta: "Recibe", valor: String(d.recipientName || "—") },
              { etiqueta: "Proyecto / OT", valor: String(d.projectOrOt || "—") },
              { etiqueta: "Artículos", valor: `${Array.isArray(d.items) ? d.items.length : 0} renglón(es)` }
            );
          } else {
            motivoRestriccion = "Solo Almacén, Compras o el emisor pueden ver el detalle de este Vale.";
          }
        } else if (res.familia === "INV") {
          accesoPermitido = true;
          titulo = d.name || "Artículo de Inventario";
          subtitulo = d.sku ? `SKU: ${d.sku}` : pub.folio;
          rutaModulo = isCompras || hasInventoryAccess ? "/admin/spare-parts" : undefined;
          campos.push(
            { etiqueta: "SKU", valor: String(d.sku || "—") },
            { etiqueta: "Categoría", valor: String(d.category || "—") },
            { etiqueta: "Almacén", valor: String(d.warehouse || "—") },
            { etiqueta: "Existencia", valor: `${d.stock ?? 0} ${d.unit || "pza"}` }
          );
          if (invPerms.canViewCosts || isCompras) {
            campos.push({ etiqueta: "Costo unitario", valor: fMxn(d.cost) });
          }
        } else if (res.familia === "COT") {
          if (isAdmin || isVentas && (isAdmin || d.userId === user.uid)) {
            accesoPermitido = true;
            titulo = d.clientName || "Cotización de Venta";
            subtitulo = pub.folio;
            rutaModulo = "/admin/quotes";
            campos.push(
              { etiqueta: "Cliente", valor: String(d.clientName || "—") },
              { etiqueta: "Total", valor: fMxn(d.total) },
              { etiqueta: "Fecha", valor: String(d.date || "—") }
            );
          } else {
            motivoRestriccion = "Solo Ventas o Administración pueden consultar el detalle de esta cotización.";
          }
        } else if (res.familia === "PRV") {
          if (isCompras || Boolean(perms.suppliers)) {
            accesoPermitido = true;
            titulo = d.name || "Proveedor";
            subtitulo = d.rfc || pub.folio;
            rutaModulo = "/admin/suppliers";
            campos.push(
              { etiqueta: "RFC", valor: String(d.rfc || "—") },
              { etiqueta: "Contacto", valor: String(d.contactPerson || "—") },
              { etiqueta: "Teléfono", valor: String(d.phone || "—") }
            );
          } else {
            motivoRestriccion = "El padrón de proveedores está reservado a Compras / Administración.";
          }
        } else if (res.familia === "CLI" || res.familia === "SRV" || res.familia === "PRY" || res.familia === "PER") {
          if (isAdmin || isVentas || isCompras) {
            accesoPermitido = true;
            titulo = d.name || d.displayName || pub.tipoDocumento;
            subtitulo = pub.folio;
            rutaModulo =
              res.familia === "CLI"
                ? "/admin/clients"
                : res.familia === "SRV"
                ? "/admin/services"
                : res.familia === "PRY"
                ? "/admin/projects"
                : "/admin/users";
            campos.push(
              { etiqueta: "Código", valor: String(d.codigoCorporativo || pub.folio) },
              { etiqueta: "Estatus", valor: pub.estatus }
            );
          } else {
            motivoRestriccion = "Tu perfil no tiene acceso al detalle interno de este catálogo.";
          }
        }

        setResultado({
          ...pub,
          accesoPermitido,
          motivoRestriccion,
          titulo,
          subtitulo,
          campos,
          rutaModulo,
        });

        try {
          const urlQr = construirUrlVerificacionFolio(pub.folio);
          const dataUrl = await QRCode.toDataURL(urlQr, { margin: 1, width: 180 });
          setQrPreview(dataUrl);
        } catch {
          setQrPreview("");
        }
      } catch (err: any) {
        const msg = String(err?.message || "");
        if (msg.toLowerCase().includes("permission") || err?.code === "permission-denied") {
          setResultado({
            encontrado: true,
            estadoSello: "VALIDO",
            folio,
            familiaCodigo: "DESCONOCIDO",
            tipoDocumento: "Documento restringido",
            estatus: "Protegido por permisos",
            verificadoEn: Date.now(),
            accesoPermitido: false,
            motivoRestriccion:
              "Tu perfil de usuario no tiene permiso para consultar este registro en la base de datos.",
          });
        } else {
          setResultado(null);
          setErrorMsg(msg || "No se pudo consultar el folio.");
        }
      } finally {
        setBuscando(false);
      }
    },
    [user, userData, perms, isAdmin, isCompras, isVentas, hasInventoryAccess, invPerms]
  );

  useEffect(() => {
    if (authLoading || loadingProfile || !user) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const f = params.get("folio") || params.get("f");
    if (f) {
      verificarFolio(f);
    }
    return () => {
      detenerCamara();
    };
  }, [authLoading, loadingProfile, user, verificarFolio, detenerCamara]);

  async function iniciarCamara() {
    setCamaraError(null);
    const BarcodeDetectorCtor =
      typeof window !== "undefined" ? (window as any).BarcodeDetector : null;
    if (!BarcodeDetectorCtor) {
      setCamaraError(
        "Este navegador no incluye lector nativo de cámara. Usa pistola escáner USB, la cámara normal del celular o escribe el folio."
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamaraError("Acceso a cámara no disponible en este contexto (requiere HTTPS o localhost).");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCamaraActiva(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      const detector = new BarcodeDetectorCtor({
        formats: ["qr_code", "code_128"],
      });

      const scan = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes && codes.length > 0 && codes[0]?.rawValue) {
            const val = String(codes[0].rawValue);
            detenerCamara();
            await verificarFolio(val);
            return;
          }
        } catch {
          // Seguir intentando
        }
        rafRef.current = requestAnimationFrame(scan);
      };
      rafRef.current = requestAnimationFrame(scan);
    } catch {
      setCamaraError("Permiso de cámara denegado o cámara no disponible.");
      detenerCamara();
    }
  }

  if (authLoading || loadingProfile) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-lg">Verificar Folio / QR / Código de Barras</CardTitle>
                <CardDescription className="text-xs">
                  Compatible con cámara QR, pistola láser USB (Code 128B) y captura manual. Respeta permisos Zero-Trust según tu perfil.
                </CardDescription>
              </div>
            </div>
            <Link
              href={
                resultado?.folio
                  ? `/verificar?folio=${encodeURIComponent(resultado.folio)}`
                  : "/verificar"
              }
              target="_blank"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Ver vista pública sin login <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              verificarFolio(folioInput);
            }}
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={inputRef}
                value={folioInput}
                onChange={(e) => setFolioInput(e.target.value)}
                placeholder="Escanea con pistola USB o escribe folio (ej. WEB-2026-00023, CTR-..., UBI-...)"
                className="pl-9 font-mono text-sm h-11"
                autoFocus
              />
            </div>
            <Button type="submit" className="h-11 px-5" disabled={buscando || !folioInput.trim()}>
              {buscando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Verificar
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-1.5"
              onClick={camaraActiva ? detenerCamara : iniciarCamara}
            >
              {camaraActiva ? (
                <>
                  <X className="h-4 w-4" /> Cerrar cámara
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" /> Escanear con cámara
                </>
              )}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-muted-foreground mr-1">Prueba rápida:</span>
            {FOLIOS_DEMO.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => verificarFolio(f)}
                className="rounded-full border bg-muted/40 hover:bg-muted px-2.5 py-0.5 font-mono text-[11px] transition-colors"
              >
                {f}
              </button>
            ))}
          </div>

          {camaraActiva && (
            <div className="overflow-hidden rounded-lg border bg-black relative">
              <video
                ref={videoRef}
                className="w-full max-h-72 object-cover"
                playsInline
                muted
              />
              <div className="absolute bottom-2 inset-x-0 text-center">
                <span className="rounded-full bg-black/70 px-3 py-1 text-[11px] text-white">
                  Apunta al código QR o Code 128B
                </span>
              </div>
            </div>
          )}

          {camaraError && (
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2">
              {camaraError}
            </p>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}
        </CardContent>
      </Card>

      {resultado && (
        <Card
          className={
            !resultado.encontrado
              ? "border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900/40"
              : !resultado.accesoPermitido
              ? "border-amber-300 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/25"
              : resultado.estadoSello === "CANCELADO"
              ? "border-red-300 bg-red-50/50 dark:border-red-800 dark:bg-red-950/25"
              : resultado.estadoSello === "VENCIDO"
              ? "border-amber-300 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/25"
              : "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/25"
          }
        >
          <CardContent className="p-5 flex flex-wrap gap-5 items-start justify-between">
            <div className="space-y-3 flex-1 min-w-[260px]">
              <div className="flex items-start gap-3">
                {!resultado.encontrado ? (
                  <XCircle className="h-7 w-7 text-slate-500 shrink-0" />
                ) : !resultado.accesoPermitido ? (
                  <Lock className="h-7 w-7 text-amber-600 shrink-0" />
                ) : resultado.estadoSello === "CANCELADO" ? (
                  <XCircle className="h-7 w-7 text-red-600 shrink-0" />
                ) : resultado.estadoSello === "VENCIDO" ? (
                  <AlertTriangle className="h-7 w-7 text-amber-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-bold">{resultado.folio}</span>
                    {resultado.codigoCorporativo &&
                      resultado.codigoCorporativo !== resultado.folio && (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {resultado.codigoCorporativo}
                        </Badge>
                      )}
                    <Badge
                      className={
                        !resultado.encontrado
                          ? "bg-slate-600 text-white"
                          : !resultado.accesoPermitido
                          ? "bg-amber-600 text-white"
                          : resultado.estadoSello === "CANCELADO"
                          ? "bg-red-600 text-white"
                          : resultado.estadoSello === "VENCIDO"
                          ? "bg-amber-600 text-white"
                          : "bg-emerald-600 text-white"
                      }
                    >
                      {!resultado.encontrado
                        ? "NO ENCONTRADO"
                        : !resultado.accesoPermitido
                        ? "ACCESO RESTRINGIDO"
                        : resultado.estatus}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold">
                    {!resultado.encontrado
                      ? "No existe ningún registro con este folio en LEBAREF."
                      : !resultado.accesoPermitido
                      ? "Acceso restringido por perfil"
                      : resultado.titulo || resultado.tipoDocumento}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {!resultado.encontrado
                      ? "Verifica que el folio esté completo y bien escrito."
                      : !resultado.accesoPermitido
                      ? resultado.motivoRestriccion
                      : `${resultado.tipoDocumento}${resultado.subtitulo ? ` · ${resultado.subtitulo}` : ""}`}
                  </p>
                </div>
              </div>

              {resultado.encontrado &&
                resultado.accesoPermitido &&
                resultado.campos &&
                resultado.campos.length > 0 && (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg border bg-background p-3.5 text-xs">
                    {resultado.campos.map((c, idx) => (
                      <div key={idx}>
                        <span className="text-muted-foreground block">{c.etiqueta}</span>
                        <span className="font-semibold break-words">{c.valor}</span>
                      </div>
                    ))}
                  </div>
                )}

              {resultado.encontrado && resultado.accesoPermitido && resultado.rutaModulo && (
                <div>
                  <Link href={resultado.rutaModulo}>
                    <Button size="sm" className="gap-1.5">
                      Abrir en su módulo <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              )}
            </div>

            {qrPreview && resultado.encontrado && (
              <div className="flex flex-col items-center gap-1.5 rounded-lg border bg-white p-3 text-center shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrPreview} alt={`QR ${resultado.folio}`} className="h-32 w-32" />
                <span className="text-[10px] font-medium text-slate-600 max-w-[140px]">
                  Escanea este QR con tu celular para probar la vista pública
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
