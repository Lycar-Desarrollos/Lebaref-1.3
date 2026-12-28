"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, ExternalLink, Eye, FileText, Loader2, RefreshCw } from "lucide-react";
import type jsPDF from "jspdf";

interface PdfPreviewDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fileName: string;
  generateDoc: () => jsPDF | Promise<jsPDF>;
}

export function PdfPreviewDialog({
  isOpen,
  onOpenChange,
  title,
  description = "Así se verá el documento oficial al emitirse o descargarse en PDF.",
  fileName,
  generateDoc,
}: PdfPreviewDialogProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildPreview = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const doc = await generateDoc();
      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err: any) {
      console.error("Error al generar vista previa PDF:", err);
      setErrorMsg(err?.message || "No se pudo generar la vista previa del documento.");
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      buildPreview();
    } else {
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
    return () => {
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleDownload = async () => {
    try {
      const doc = await generateDoc();
      const cleanName = fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`;
      doc.save(cleanName);
    } catch (err) {
      console.error("Error al descargar PDF:", err);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[96vw] lg:max-w-[1050px] h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b bg-muted/30 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-400/10 dark:text-blue-400">
                <Eye className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg">{title}</DialogTitle>
                <DialogDescription className="text-xs">{description}</DialogDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={buildPreview}
                disabled={isGenerating}
                className="h-8 text-xs gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? "animate-spin" : ""}`} />
                Actualizar Vista
              </Button>
              {blobUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(blobUrl, "_blank", "noopener,noreferrer")}
                  className="h-8 text-xs gap-1.5"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir en Pestaña
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={handleDownload}
                className="h-8 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar PDF
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 bg-slate-100 dark:bg-slate-900/70 relative overflow-hidden flex items-center justify-center">
          {isGenerating ? (
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <span className="text-sm font-medium">Renderizando documento oficial PDF...</span>
            </div>
          ) : errorMsg ? (
            <div className="text-center p-6 max-w-md space-y-3">
              <FileText className="h-10 w-10 text-destructive mx-auto" />
              <p className="text-sm font-medium text-destructive">{errorMsg}</p>
              <Button type="button" variant="outline" size="sm" onClick={buildPreview}>
                Reintentar
              </Button>
            </div>
          ) : blobUrl ? (
            <iframe
              src={`${blobUrl}#toolbar=1&navpanes=0&view=FitH`}
              title={title}
              className="w-full h-full border-0"
            />
          ) : null}
        </div>

        <DialogFooter className="px-6 py-3 border-t bg-muted/30 shrink-0 flex items-center justify-between sm:justify-between">
          <span className="text-xs text-muted-foreground">
            Formato estándar LEBAREF · Texto justificado y estructura respetada.
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Seguir Editando
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleDownload}
              className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar PDF
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
