"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Loader2,
  ArrowRight,
  ShieldCheck,
  X,
} from "lucide-react";
import { Logo } from "@/components/logo";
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
  extraerFolioDeEscaneo,
  type ResultadoVerificacionPublica,
} from "@/lib/verificador-folios";

export default function VerificarPublicoPage() {
  const [folioInput, setFolioInput] = useState("");
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultado, setResultado] =
    useState<ResultadoVerificacionPublica | null>(null);

  const [camaraActiva, setCamaraActiva] = useState(false);
  const [camaraError, setCamaraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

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

  const verificarFolio = useCallback(async (raw: string) => {
    const limpio = extraerFolioDeEscaneo(raw);
    if (!limpio) return;
    setFolioInput(limpio);
    setCargando(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/verificar?folio=${encodeURIComponent(limpio)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setResultado(null);
        setErrorMsg(data?.error || "No se pudo verificar el folio.");
        return;
      }
      setResultado(data.resultado as ResultadoVerificacionPublica);
    } catch {
      setResultado(null);
      setErrorMsg("Error de conexión al verificar el documento.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const f = params.get("folio") || params.get("f");
    if (f) {
      verificarFolio(f);
    }
    return () => {
      detenerCamara();
    };
  }, [verificarFolio, detenerCamara]);

  async function iniciarCamara() {
    setCamaraError(null);
    const BarcodeDetectorCtor =
      typeof window !== "undefined" ? (window as any).BarcodeDetector : null;
    if (!BarcodeDetectorCtor) {
      setCamaraError(
        "Tu navegador no soporta lectura nativa de cámara QR. Puedes usar la cámara normal de tu celular o escribir el folio arriba."
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamaraError(
        "No se pudo acceder a la cámara (requiere HTTPS o localhost)."
      );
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
          // Seguir escaneando
        }
        rafRef.current = requestAnimationFrame(scan);
      };
      rafRef.current = requestAnimationFrame(scan);
    } catch {
      setCamaraError("Permiso de cámara denegado o cámara no disponible.");
      detenerCamara();
    }
  }

  const selloMeta = resultado
    ? resultado.estadoSello === "VALIDO"
      ? {
          icon: CheckCircle2,
          title: "DOCUMENTO AUTÉNTICO LEBAREF",
          desc: "Este folio existe y está registrado en el sistema oficial.",
          cardClass:
            "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30",
          iconClass: "text-emerald-600 dark:text-emerald-400",
          badgeClass: "bg-emerald-600 text-white",
        }
      : resultado.estadoSello === "CANCELADO"
      ? {
          icon: XCircle,
          title: "DOCUMENTO CANCELADO / INACTIVO",
          desc: "Este folio existió en LEBAREF pero actualmente no está vigente.",
          cardClass:
            "border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30",
          iconClass: "text-red-600 dark:text-red-400",
          badgeClass: "bg-red-600 text-white",
        }
      : resultado.estadoSello === "VENCIDO"
      ? {
          icon: AlertTriangle,
          title: "DOCUMENTO VENCIDO",
          desc: "Este folio está registrado pero su vigencia ya concluyó.",
          cardClass:
            "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30",
          iconClass: "text-amber-600 dark:text-amber-400",
          badgeClass: "bg-amber-600 text-white",
        }
      : {
          icon: XCircle,
          title: "FOLIO NO ENCONTRADO EN LEBAREF",
          desc: "No existe ningún registro oficial con este folio. Verifica que esté bien escrito.",
          cardClass:
            "border-slate-300 bg-slate-50/90 dark:border-slate-700 dark:bg-slate-900/50",
          iconClass: "text-slate-600 dark:text-slate-400",
          badgeClass: "bg-slate-600 text-white",
        }
    : null;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 px-4 py-8 flex flex-col items-center">
      <div className="w-full max-w-xl space-y-5">
        <div className="flex flex-col items-center text-center gap-2">
          <Logo />
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white dark:bg-slate-900 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Validador Oficial de Documentos
          </div>
          <p className="text-xs text-muted-foreground max-w-md">
            Escanea el código QR o escribe el folio para comprobar al instante si
            un documento es auténtico y está vigente en LEBAREF. No se muestran
            precios ni datos confidenciales.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Verificar Folio o QR</CardTitle>
            <CardDescription className="text-xs">
              Compatible con Solicitudes, Órdenes de Compra, Vales, Contratos,
              Comprobantes, Ubicaciones y Flotilla.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                verificarFolio(folioInput);
              }}
            >
              <div className="relative flex-1 min-w-[190px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={folioInput}
                  onChange={(e) => setFolioInput(e.target.value)}
                  placeholder="Ej. WEB-2026-00023 · ODC-LBF-..."
                  className="pl-9 font-mono text-sm h-10"
                  autoFocus
                />
              </div>
              <Button
                type="submit"
                disabled={cargando || !folioInput.trim()}
                className="h-10"
              >
                {cargando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verificar
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 gap-1.5"
                onClick={camaraActiva ? detenerCamara : iniciarCamara}
              >
                {camaraActiva ? (
                  <>
                    <X className="h-4 w-4" /> Cerrar
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" /> Cámara
                  </>
                )}
              </Button>
            </form>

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
                    Apunta al código QR o código de barras
                  </span>
                </div>
              </div>
            )}

            {camaraError && (
              <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2">
                {camaraError}
              </p>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                {errorMsg}
              </div>
            )}
          </CardContent>
        </Card>

        {resultado && selloMeta && (
          <Card className={selloMeta.cardClass}>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <selloMeta.icon className={`h-8 w-8 shrink-0 ${selloMeta.iconClass}`} />
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold tracking-tight">
                      {selloMeta.title}
                    </h2>
                    <Badge className={`${selloMeta.badgeClass} text-[10px]`}>
                      {resultado.estatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {selloMeta.desc}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg bg-background/80 border p-3.5 text-xs">
                <div>
                  <span className="text-muted-foreground block">Folio</span>
                  <span className="font-mono font-bold text-sm">
                    {resultado.folio}
                  </span>
                </div>
                {resultado.codigoCorporativo &&
                  resultado.codigoCorporativo !== resultado.folio && (
                    <div>
                      <span className="text-muted-foreground block">
                        Código Corporativo
                      </span>
                      <span className="font-mono font-semibold">
                        {resultado.codigoCorporativo}
                      </span>
                    </div>
                  )}
                <div>
                  <span className="text-muted-foreground block">
                    Tipo de Documento
                  </span>
                  <span className="font-semibold">{resultado.tipoDocumento}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Estatus</span>
                  <span className="font-semibold">{resultado.estatus}</span>
                </div>
                {resultado.fecha && (
                  <div>
                    <span className="text-muted-foreground block">Fecha</span>
                    <span className="font-medium">{resultado.fecha}</span>
                  </div>
                )}
                {resultado.empresa && (
                  <div>
                    <span className="text-muted-foreground block">Empresa</span>
                    <span className="font-medium">{resultado.empresa}</span>
                  </div>
                )}
              </div>

              <div className="text-[11px] text-muted-foreground text-center">
                Verificado en vivo el{" "}
                {new Date(resultado.verificadoEn).toLocaleString("es-MX")}
              </div>
            </CardContent>
          </Card>
        )}

        <div className="text-center pt-1">
          <Link
            href={
              resultado?.folio
                ? `/admin/verificar?folio=${encodeURIComponent(resultado.folio)}`
                : "/admin/verificar"
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            ¿Eres parte del equipo LEBAREF? Ver detalle interno
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </main>
  );
}
