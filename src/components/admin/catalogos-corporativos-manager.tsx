"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Barcode, Loader2, Settings, ShieldAlert, ShieldCheck } from "lucide-react";
import { CatalogoCodificacionCard } from "@/components/admin/catalogo-codificacion-card";
import { CatalogosYMatrizIntegrado } from "@/components/admin/purchase-request-manager";

export function CatalogosCorporativosManager() {
  const { user, isLoading: authIsLoading } = useAuth();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<"compras" | "estandar">("compras");

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const t = params.get("tab");
      if (t === "estandar" || t === "compras") {
        setActiveTab(t);
      }
    } catch {
      // Ignorar en SSR
    }
  }, []);

  useEffect(() => {
    if (authIsLoading) return;
    if (!user) {
      setHasPermission(false);
      return;
    }
    return onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        const d = snap.data() as Record<string, any> | undefined;
        const ok =
          d?.role === "admin" ||
          Boolean(d?.permissions?.purchase_requests_encargado) ||
          Boolean(d?.permissions?.purchase_requests_all);
        setHasPermission(ok);
      },
      () => {
        setHasPermission(false);
      }
    );
  }, [user, authIsLoading]);

  if (hasPermission === null || authIsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!hasPermission) {
    return (
      <Card className="border-red-200 dark:border-red-900">
        <CardContent className="py-12 text-center space-y-2">
          <ShieldAlert className="h-9 w-9 text-red-500 mx-auto" />
          <h2 className="text-lg font-semibold">Acceso restringido</h2>
          <p className="text-sm text-muted-foreground">
            La configuración de Catálogos, Matriz de Montos y Estándar Corporativo requiere perfil de Gerencia de Compras o Administrador.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 text-primary rounded-xl shrink-0">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Catálogos, Matriz y Estándar Corporativo
              <Badge variant="outline" className="font-mono text-[10.5px] border-emerald-400 text-emerald-700 dark:text-emerald-300">
                16/16 Familias · v0.1
              </Badge>
            </CardTitle>
            <CardDescription>
              Reglas de aprobación de Compras, catálogo maestro de artículos PRD, áreas/proyectos y nomenclatura corporativa LEBAREF / CLF.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "compras" | "estandar")} className="space-y-4">
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="compras" className="gap-1.5">
              <ShieldCheck className="h-4 w-4" /> Catálogos y Matriz de Compras
            </TabsTrigger>
            <TabsTrigger value="estandar" className="gap-1.5">
              <Barcode className="h-4 w-4" /> Estándar Corporativo (16 Familias)
            </TabsTrigger>
          </TabsList>

          <TabsContent value="compras" className="space-y-4">
            <CatalogosYMatrizIntegrado />
          </TabsContent>

          <TabsContent value="estandar" className="space-y-4">
            <CatalogoCodificacionCard />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
