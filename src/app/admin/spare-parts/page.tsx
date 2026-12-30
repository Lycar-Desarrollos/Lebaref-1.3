import { Suspense } from "react";
import { SparePartsManager } from "@/components/admin/spare-parts-manager";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Package } from "lucide-react";

export default function SparePartsPage() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 text-primary rounded-xl">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <CardTitle>Control Integral de Almacén e Inventario</CardTitle>
            <CardDescription>
              Existencias físicas (MAT/HER/EQP/ACT), Kardex inmutable con Vales PDF/QR y Ubicaciones / Racks (11 UBI) con etiquetas Code 128.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Suspense
          fallback={
            <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
              <Loader2 className="h-5 w-5 animate-spin" />
              Cargando inventario...
            </div>
          }
        >
          <SparePartsManager />
        </Suspense>
      </CardContent>
    </Card>
  );
}
