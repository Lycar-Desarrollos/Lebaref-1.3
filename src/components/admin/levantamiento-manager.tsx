"use client";

import { useState, useEffect, useMemo } from "react";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ClipboardCheck,
  Search,
  FileText,
  Eye,
  MapPin,
  Calendar,
  User,
  ExternalLink,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  Clock,
  Layers,
  Phone,
  FileSignature
} from "lucide-react";

type UserProfile = {
  role: "admin" | "employee";
  displayName?: string;
  name?: string;
  permissions?: { [key: string]: boolean };
  userCode?: string;
};

export type Levantamiento = {
  id: string;
  folio?: string;
  cliente?: string;
  obra?: string;
  contacto?: string;
  telefono?: string;
  direccion?: string;
  tecnico?: string;
  userCode?: string;
  userId?: string;
  especialidadesTexto?: string;
  especialidades?: string[];
  estado?: string;
  alcance?: string;
  creadoEn?: number | any;
  actualizadoEn?: number | any;
  pdfUrl?: string | null;
  pdfRuta?: string | null;
  linkToken?: string | null;
  linkExpira?: number | null;
  gps?: { lat: number; lng: number } | null;
  areasResumen?: Array<{
    id: string;
    nombre: string;
    orden?: number;
    levantamientoId?: string;
  }>;
  conceptosResumen?: Array<{
    id: string;
    nombre: string;
    descripcion?: string;
    cantidad?: number;
    unidad?: string;
    areaId?: string;
    orden?: number;
  }>;
  firmasResumen?: Array<{
    id: string;
    nombre?: string;
    rol?: string;
    fechaHora?: number;
    pngBase64?: string | null;
    rutaStorage?: string | null;
  }>;
};

export function LevantamientoManager() {
  const { user, isLoading: authLoading } = useAuth();
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [levantamientos, setLevantamientos] = useState<Levantamiento[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLevantamiento, setSelectedLevantamiento] = useState<Levantamiento | null>(null);

  // 1. Cargar el perfil del usuario actual para verificar rol y permisos
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setProfileLoading(false);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, "users"),
      (snap) => {
        const found = snap.docs.find((d) => d.id === user.uid);
        if (found) {
          setUserProfile(found.data() as UserProfile);
        } else {
          setUserProfile(null);
        }
        setProfileLoading(false);
      },
      (error) => {
        console.error("Error al obtener perfil:", error);
        setProfileLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, authLoading]);

  const isAdmin = userProfile?.role === "admin";
  const hasLevantamientoPermission = Boolean(
    isAdmin || userProfile?.permissions?.["levantamientos"]
  );

  // 2. Cargar levantamientos filtrando estrictamente por perfil si es empleado
  useEffect(() => {
    if (!user || profileLoading) return;
    if (!hasLevantamientoPermission) {
      setLoadingDocs(false);
      return;
    }

    setLoadingDocs(true);
    const baseCol = collection(db, "levantamientos");

    // Si es admin: ve todos los levantamientos.
    // Si es empleado: ve ÚNICAMENTE los creados con su propio perfil (userId == user.uid).
    const q = isAdmin
      ? query(baseCol)
      : query(baseCol, where("userId", "==", user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        })) as Levantamiento[];

        // Ordenar en memoria por fecha más reciente
        data.sort((a, b) => {
          const timeA = typeof a.actualizadoEn === "number" ? a.actualizadoEn : (typeof a.creadoEn === "number" ? a.creadoEn : 0);
          const timeB = typeof b.actualizadoEn === "number" ? b.actualizadoEn : (typeof b.creadoEn === "number" ? b.creadoEn : 0);
          return timeB - timeA;
        });

        setLevantamientos(data);
        setLoadingDocs(false);
      },
      (error) => {
        console.error("Error al cargar levantamientos:", error);
        setLoadingDocs(false);
      }
    );

    return () => unsubscribe();
  }, [user, profileLoading, isAdmin, hasLevantamientoPermission]);

  // Filtrado por buscador
  const filteredLevantamientos = useMemo(() => {
    if (!searchTerm.trim()) return levantamientos;
    const term = searchTerm.toLowerCase();
    return levantamientos.filter((item) => {
      const folio = (item.folio || "").toLowerCase();
      const cliente = (item.cliente || "").toLowerCase();
      const obra = (item.obra || "").toLowerCase();
      const tecnico = (item.tecnico || "").toLowerCase();
      const estado = (item.estado || "").toLowerCase();
      const especialidades = (item.especialidadesTexto || "").toLowerCase();
      return (
        folio.includes(term) ||
        cliente.includes(term) ||
        obra.includes(term) ||
        tecnico.includes(term) ||
        estado.includes(term) ||
        especialidades.includes(term)
      );
    });
  }, [levantamientos, searchTerm]);

  const formatDate = (timestamp?: number | any) => {
    if (!timestamp) return "—";
    const date = typeof timestamp === "number" ? new Date(timestamp) : timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Validación de estado de carga
  if (authLoading || profileLoading) {
    return (
      <div className="flex h-64 w-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Validación estricta de permisos por rol
  if (!hasLevantamientoPermission) {
    return (
      <Card className="border-destructive/30 bg-destructive/5 shadow-sm">
        <CardHeader>
          <div className="flex items-center gap-3 text-destructive">
            <ShieldAlert className="h-6 w-6" />
            <CardTitle>Acceso Restringido</CardTitle>
          </div>
          <CardDescription>
            No cuentas con el permiso de <strong>Levantamiento</strong> asignado a tu perfil. Solicita acceso a un administrador para ingresar a esta sección.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado y Métricas */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Levantamientos Disponibles</CardTitle>
            <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{levantamientos.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {isAdmin ? "Mostrando todos los perfiles (Modo Admin)" : "Asignados a tu perfil"}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Firmados / Completados</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {levantamientos.filter((l) => (l.estado || "").toLowerCase().includes("firm")).length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Con firma de conformidad</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Origen de Datos</CardTitle>
            <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/30">
              App Móvil Externa
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="text-sm font-semibold truncate">
              {isAdmin ? "Acceso Global" : userProfile?.displayName || user?.email}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Colección sincronizada: <code className="text-[11px] bg-muted px-1 py-0.5 rounded">levantamientos</code>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabla de Levantamientos */}
      <Card className="shadow-sm border-border/60">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-primary" />
                Registros de Levantamientos
              </CardTitle>
              <CardDescription>
                {isAdmin
                  ? "Visualizando levantamientos de todos los técnicos y empleados."
                  : "Visualizando los levantamientos generados por tu cuenta de técnico."}
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por folio, cliente, obra..."
                className="pl-9 h-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loadingDocs ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
            </div>
          ) : filteredLevantamientos.length === 0 ? (
            <div className="text-center py-12 border border-dashed rounded-xl bg-muted/20">
              <ClipboardCheck className="mx-auto h-12 w-12 text-muted-foreground/50 mb-3" />
              <h3 className="text-base font-semibold">No se encontraron levantamientos</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto mt-1">
                {searchTerm
                  ? "No hay resultados para el término de búsqueda ingresado."
                  : isAdmin
                  ? "Aún no se han sincronizado levantamientos desde la app móvil."
                  : "Tu perfil aún no tiene levantamientos registrados."}
              </p>
            </div>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Folio</TableHead>
                    <TableHead>Cliente / Obra</TableHead>
                    <TableHead>Técnico</TableHead>
                    <TableHead>Especialidad</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLevantamientos.map((item) => (
                    <TableRow key={item.id} className="hover:bg-muted/50">
                      <TableCell className="font-mono text-xs font-semibold text-primary whitespace-nowrap">
                        {item.folio || "S/F"}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{item.cliente || "—"}</div>
                        {item.obra && (
                          <div className="text-xs text-muted-foreground truncate max-w-[200px]">
                            {item.obra}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-xs text-foreground">
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{item.tecnico || "—"}</span>
                        </div>
                        {item.userCode && (
                          <div className="text-[11px] text-muted-foreground">
                            Cód: {item.userCode}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="text-xs font-normal">
                          {item.especialidadesTexto || (item.especialidades && item.especialidades.join(", ")) || "General"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            (item.estado || "").toLowerCase().includes("firm")
                              ? "default"
                              : "outline"
                          }
                          className="text-xs font-medium"
                        >
                          {item.estado || "Registrado"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(item.actualizadoEn || item.creadoEn)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2"
                            onClick={() => setSelectedLevantamiento(item)}
                          >
                            <Eye className="h-4 w-4 mr-1 text-primary" />
                            Detalle
                          </Button>
                          {item.pdfUrl && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2"
                              asChild
                            >
                              <a
                                href={item.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <FileText className="h-4 w-4 mr-1 text-red-500" />
                                PDF
                              </a>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal de Detalle Completo del Levantamiento */}
      <Dialog
        open={Boolean(selectedLevantamiento)}
        onOpenChange={(open) => !open && setSelectedLevantamiento(null)}
      >
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          {selectedLevantamiento && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between gap-3 pr-6">
                  <div className="flex items-center gap-2">
                    <DialogTitle className="text-xl font-bold">
                      Levantamiento {selectedLevantamiento.folio || "S/F"}
                    </DialogTitle>
                    <Badge variant="outline" className="text-xs">
                      {selectedLevantamiento.estado || "Registrado"}
                    </Badge>
                  </div>
                  {selectedLevantamiento.pdfUrl && (
                    <Button variant="outline" size="sm" asChild>
                      <a
                        href={selectedLevantamiento.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <FileText className="h-4 w-4 mr-1 text-red-500" />
                        Ver Reporte PDF
                      </a>
                    </Button>
                  )}
                </div>
                <DialogDescription>
                  Datos capturados desde la aplicación externa de levantamiento en campo.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 pt-2">
                {/* Datos generales */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-lg bg-muted/40 text-xs">
                  <div>
                    <span className="font-semibold text-muted-foreground">Cliente:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.cliente || "—"}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Obra:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.obra || "—"}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Contacto:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.contacto || "—"}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Teléfono:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.telefono || "—"}</span>
                  </div>
                  <div className="col-span-1 md:col-span-2">
                    <span className="font-semibold text-muted-foreground">Dirección:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.direccion || "—"}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Técnico Responsable:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.tecnico || "—"}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Especialidad:</span>{" "}
                    <span className="text-foreground">{selectedLevantamiento.especialidadesTexto || "General"}</span>
                  </div>
                </div>

                {/* Alcance si existe */}
                {selectedLevantamiento.alcance && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Alcance del Trabajo
                    </h4>
                    <p className="text-xs bg-background p-3 rounded-lg border leading-relaxed">
                      {selectedLevantamiento.alcance}
                    </p>
                  </div>
                )}

                {/* Áreas inspeccionadas */}
                {selectedLevantamiento.areasResumen && selectedLevantamiento.areasResumen.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-primary" />
                      Áreas Registradas ({selectedLevantamiento.areasResumen.length})
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedLevantamiento.areasResumen.map((area, idx) => (
                        <Badge key={area.id || idx} variant="secondary" className="px-2.5 py-1 text-xs">
                          {area.nombre}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Conceptos / Materiales / Tareas */}
                {selectedLevantamiento.conceptosResumen && selectedLevantamiento.conceptosResumen.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Conceptos / Materiales Relevados ({selectedLevantamiento.conceptosResumen.length})
                    </h4>
                    <div className="rounded-lg border overflow-hidden text-xs">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/40">
                            <TableHead className="py-2">Concepto</TableHead>
                            <TableHead className="py-2">Descripción</TableHead>
                            <TableHead className="py-2 text-right">Cant.</TableHead>
                            <TableHead className="py-2">Unidad</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {selectedLevantamiento.conceptosResumen.map((c, i) => (
                            <TableRow key={c.id || i}>
                              <TableCell className="font-medium">{c.nombre}</TableCell>
                              <TableCell className="text-muted-foreground">{c.descripcion || "—"}</TableCell>
                              <TableCell className="text-right font-semibold">{c.cantidad ?? 1}</TableCell>
                              <TableCell>{c.unidad || "PZA"}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}

                {/* Firmas capturadas */}
                {selectedLevantamiento.firmasResumen && selectedLevantamiento.firmasResumen.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <FileSignature className="h-3.5 w-3.5 text-primary" />
                      Firmas de Conformidad ({selectedLevantamiento.firmasResumen.length})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {selectedLevantamiento.firmasResumen.map((firma, i) => (
                        <div key={firma.id || i} className="p-3 border rounded-lg bg-card space-y-2 text-xs">
                          <div className="flex justify-between items-center">
                            <span className="font-semibold text-foreground">{firma.nombre || "Firma"}</span>
                            <Badge variant="outline" className="text-[10px] uppercase">
                              {firma.rol || "Firmante"}
                            </Badge>
                          </div>
                          {firma.pngBase64 ? (
                            <div className="bg-white p-2 rounded border flex items-center justify-center">
                              <img
                                src={`data:image/png;base64,${firma.pngBase64}`}
                                alt={`Firma de ${firma.nombre}`}
                                className="max-h-20 object-contain"
                              />
                            </div>
                          ) : firma.rutaStorage ? (
                            <div className="bg-white p-2 rounded border flex items-center justify-center">
                              <img
                                src={firma.rutaStorage}
                                alt={`Firma de ${firma.nombre}`}
                                className="max-h-20 object-contain"
                              />
                            </div>
                          ) : null}
                          {firma.fechaHora && (
                            <div className="text-[10px] text-muted-foreground text-right">
                              {formatDate(firma.fechaHora)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
