"use client";

import React, { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Barcode, ShieldCheck } from "lucide-react";
import {
  CATALOGO_ESTANDAR_V01,
  REGLAS_GOBERNANZA_V01,
  VERSION_ESTANDAR_CODIFICACION,
} from "@/lib/codificacion-corporativa";
import { Code128Barcode } from "@/components/ui/code128-barcode";

/**
 * Catálogo Maestro de Codificación Corporativa v0.1 (16 familias oficiales)
 * Propuesta de Oscar Gómez | Gerencia de Compras y Proveedores | 28 dic 2026.
 */
export function CatalogoCodificacionCard() {
  const [contadores, setContadores] = useState<Record<string, number>>({});
  const [contadoresDoc, setContadoresDoc] = useState<Record<string, number>>({});

  useEffect(() => {
    return onSnapshot(
      doc(db, "config", "estandar_codificacion"),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, any>;
          setContadores(data.contadores || {});
          setContadoresDoc(data.contadoresDoc || {});
        } else {
          setContadores({});
          setContadoresDoc({});
        }
      },
      () => {
        setContadores({});
        setContadoresDoc({});
      }
    );
  }, []);

  const totalPorFamilia = (prefijo: string, tipo: string) => {
    if (tipo === "DOCUMENTO") {
      const fromDoc = Object.entries(contadoresDoc)
        .filter(([k]) => k.startsWith(`${prefijo}-`))
        .reduce((s, [, v]) => s + (Number(v) || 0), 0);
      return Math.max(fromDoc, Number(contadores[prefijo] || 0));
    }
    return Number(contadores[prefijo] || 0);
  };

  return (
    <Card className="border-indigo-200 dark:border-indigo-900">
      <CardHeader className="pb-3 flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
            <Barcode className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-base flex flex-wrap items-center gap-2">
              Catálogo Maestro de Codificación Corporativa
              <Badge variant="outline" className="text-[10.5px]">Versión {VERSION_ESTANDAR_CODIFICACION}</Badge>
              <Badge variant="outline" className="text-[10.5px] border-emerald-400 text-emerald-700 dark:text-emerald-300">16/16 Familias Activas · Code 128</Badge>
            </CardTitle>
            <CardDescription className="text-xs">
              Estándar LEBAREF / CLF (Propuesta Gerencia de Compras, 28 dic 2026). Consecutivos atómicos no reutilizables y claves numéricas de 7 dígitos conservadas como texto.
            </CardDescription>
          </div>
        </div>
        <Code128Barcode value="VEH-00001" height={30} className="shrink-0" />
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Clave</TableHead>
                <TableHead className="w-20">Prefijo</TableHead>
                <TableHead>Entidad / Registro</TableHead>
                <TableHead>Familia</TableHead>
                <TableHead>Ejemplo Visible</TableHead>
                <TableHead>Clave Num.</TableHead>
                <TableHead>Módulo ERP</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Emitidos</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CATALOGO_ESTANDAR_V01.map((fam) => {
                const count = totalPorFamilia(fam.prefijo, fam.tipo);
                const esEquivalencia = fam.prefijo === "SOL" || fam.prefijo === "COT";
                return (
                  <TableRow key={fam.prefijo}>
                    <TableCell className="font-mono text-xs font-bold">{fam.clave}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="font-mono text-[11px]">{fam.prefijo}</Badge>
                    </TableCell>
                    <TableCell className="text-xs font-medium">{fam.nombre}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          fam.tipo === "DOCUMENTO"
                            ? "text-[10px] border-sky-300 text-sky-700 dark:text-sky-300"
                            : fam.tipo === "ACTIVO"
                            ? "text-[10px] border-amber-300 text-amber-700 dark:text-amber-300"
                            : "text-[10px]"
                        }
                      >
                        {fam.tipo}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">{fam.ejemplo}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{fam.ejemploNumerico}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fam.modulo}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          esEquivalencia
                            ? "text-[10px] whitespace-nowrap border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "text-[10px] whitespace-nowrap border-emerald-400 text-emerald-700 dark:text-emerald-300"
                        }
                      >
                        {esEquivalencia ? "Activa · Equivalencia" : "Activa"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-bold">
                      {count > 0 ? count : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Reglas de Gobernanza Activas (v0.1)
          </div>
          <ul className="grid gap-1 sm:grid-cols-2 text-[11px] text-muted-foreground list-disc pl-4">
            {REGLAS_GOBERNANZA_V01.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
