import { Suspense } from "react";
import { LevantamientoManager } from "@/components/admin/levantamiento-manager";
import { Loader2 } from "lucide-react";

export default function LevantamientosPage() {
    return (
        <Suspense
            fallback={
                <div className="flex h-64 w-full items-center justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            }
        >
            <LevantamientoManager />
        </Suspense>
    );
}

