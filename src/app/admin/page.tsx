

"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where, orderBy, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Briefcase, FileText, ShoppingCart, List, Loader2, Download, FileSpreadsheet, Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useRouter } from "next/navigation";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  downloadQuotePDF,
  downloadQuoteExcel,
  type Quote,
} from "@/components/admin/quote-manager";

type StatCardProps = {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  description?: string;
};

type UserProfile = {
    role: 'admin' | 'employee';
    preferences?: {
      showDashboardStats?: boolean;
      [key: string]: any;
    };
};

type Project = {
    id: string;
    client: string;
    description: string;
    responsible: string;
    status: "Nuevo" | "En Progreso" | "En Pausa" | "Completado";
    programmedDate: string;
    priority: "Baja" | "Media" | "Alta";
    userId: string;
    lastUpdated: any;
    createdAt: any;
    quoteId?: string;
};


const StatCard = ({ title, value, icon, description }: StatCardProps) => (
  <Card>
    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
      <CardTitle className="text-sm font-medium">{title}</CardTitle>
      {icon}
    </CardHeader>
    <CardContent>
      <div className="text-2xl font-bold">{value}</div>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
    </CardContent>
  </Card>
);

export default function AdminDashboardPage() {
  const { user, isLoading: authIsLoading } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState({
    quotes: 0,
    pendingQuotes: 0,
    purchaseOrders: 0,
    projects: 0,
  });
  const [inProgressProjects, setInProgressProjects] = useState<Project[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showStats, setShowStats] = useState(true);
  const [userPrefs, setUserPrefs] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const PROJECTS_PER_PAGE = 10;

  useEffect(() => {
    if (authIsLoading) {
      return;
    }
    if (!user) {
      router.push('/');
      return;
    }

    let dataListenersUnsubs: (() => void)[] = [];

    const profileUnsub = onSnapshot(doc(db, "users", user.uid), (profileDoc) => {
      dataListenersUnsubs.forEach(unsub => unsub());
      dataListenersUnsubs = [];

      if (!profileDoc.exists()) {
        setIsLoading(false);
        console.error("User profile document not found!");
        return;
      }
      
      const userProfile = profileDoc.data() as UserProfile & { permissions?: Record<string, boolean> };
      const is_admin = userProfile.role === 'admin';
      const perms = userProfile.permissions || {};

      const canListQuotes =
        is_admin ||
        Boolean(perms.quotes || perms.projects || perms.reports || perms.accounts_receivable);
      const canListPurchaseOrders =
        is_admin ||
        Boolean(perms.purchase_orders || perms.projects || perms.reports);

      if (userProfile.preferences) {
        setUserPrefs(userProfile.preferences);
        if (userProfile.preferences.showDashboardStats !== undefined) {
          setShowStats(userProfile.preferences.showDashboardStats);
        }
      }
      
      const projectsQuery = query(collection(db, "projects"), where("status", "==", "En Progreso"), orderBy("programmedDate", "asc"));

      dataListenersUnsubs.push(onSnapshot(projectsQuery, (snapshot) => {
          const projectsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Project));
          setInProgressProjects(is_admin ? projectsData : projectsData.filter(p => p.userId === user.uid));
          setIsLoading(false);
      }, (error) => {
          console.warn("Firestore: no se pudieron leer los proyectos (permisos o indice faltante).", error?.code);
          setInProgressProjects([]);
          setIsLoading(false);
      }));

      const projectsStatsQuery = is_admin
        ? query(collection(db, "projects"))
        : query(collection(db, "projects"), where("userId", "==", user.uid));

      if (canListQuotes) {
        const quotesStatsQuery = is_admin
          ? query(collection(db, "quotes"))
          : query(collection(db, "quotes"), where("userId", "==", user.uid));

        dataListenersUnsubs.push(onSnapshot(quotesStatsQuery, (snapshot) => {
          const quotesData = snapshot.docs.map(doc => doc.data());
          const pendingQuotes = quotesData.filter(q => q.status === 'Enviada' || q.status === 'Borrador').length;
          setStats(prev => ({ ...prev, quotes: quotesData.length, pendingQuotes }));
          const fullQuotesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data()} as Quote));
          setQuotes(fullQuotesData);
        }, () => {
          setQuotes([]);
          setStats(prev => ({ ...prev, quotes: 0, pendingQuotes: 0 }));
        }));
      } else {
        setQuotes([]);
        setStats(prev => ({ ...prev, quotes: 0, pendingQuotes: 0 }));
      }

      dataListenersUnsubs.push(onSnapshot(projectsStatsQuery, (snapshot) => {
          setStats(prev => ({ ...prev, projects: snapshot.size }));
      }, () => {
          setStats(prev => ({ ...prev, projects: 0 }));
      }));

      if (canListPurchaseOrders) {
        const purchaseOrdersStatsQuery = is_admin
          ? query(collection(db, "purchase_orders"))
          : query(collection(db, "purchase_orders"), where("userId", "==", user.uid));

        dataListenersUnsubs.push(onSnapshot(purchaseOrdersStatsQuery, (snapshot) => {
            setStats(prev => ({ ...prev, purchaseOrders: snapshot.size }));
        }, () => {
            setStats(prev => ({ ...prev, purchaseOrders: 0 }));
        }));
      } else {
        setStats(prev => ({ ...prev, purchaseOrders: 0 }));
      }

    }, (error) => {
      errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `users/${user.uid}`, operation: 'get' }));
      setIsLoading(false);
    });

    return () => {
      profileUnsub();
      dataListenersUnsubs.forEach(unsub => unsub());
    };
  }, [user, authIsLoading, router]);

  const paginatedProjects = inProgressProjects.slice(
    (currentPage - 1) * PROJECTS_PER_PAGE,
    currentPage * PROJECTS_PER_PAGE
  );
  const totalPages = Math.ceil(inProgressProjects.length / PROJECTS_PER_PAGE);

   if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-theme(spacing.16))]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="ml-4">Cargando dashboard...</p>
      </div>
    );
  }

  return (
    <>
      {/* Top Header Actions */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">Panel General de Control</h2>
          <p className="text-xs text-muted-foreground">Resumen operativo y proyectos en ejecución de LEBAREF.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowStats(!showStats)}
            className="h-8 text-xs gap-1.5 rounded-lg"
          >
            {showStats ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showStats ? "Ocultar Métricas" : "Mostrar Métricas"}
          </Button>
        </div>
      </div>

      {showStats && (
        <div className="grid gap-4 md:grid-cols-2 md:gap-8 lg:grid-cols-4 animate-in fade-in-50 duration-300">
          <StatCard 
            title="Total de Cotizaciones" 
            value={stats.quotes} 
            icon={<FileText className="h-4 w-4 text-muted-foreground" />} 
            description="Todas las cotizaciones históricas."
          />
          <StatCard 
            title="Pendientes General" 
            value={stats.pendingQuotes} 
            icon={<List className="h-4 w-4 text-muted-foreground" />}
            description="Cotizaciones en 'Borrador' o 'Enviada'."
          />
          <StatCard 
            title="Órdenes de Compra" 
            value={stats.purchaseOrders}
            icon={<ShoppingCart className="h-4 w-4 text-muted-foreground" />}
            description="Total de órdenes de compra creadas."
          />
          <StatCard 
            title="Proyectos" 
            value={stats.projects}
            icon={<Briefcase className="h-4 w-4 text-muted-foreground" />}
            description="Total de proyectos registrados."
          />
        </div>
      )}
      <div className="mt-8">
        <Card>
            <CardHeader>
                <CardTitle>Proyectos en Proceso</CardTitle>
            </CardHeader>
            <CardContent>
                {isLoading ? (
                    <div className="flex justify-center items-center h-64">
                        <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                ) : paginatedProjects.length > 0 ? (
                    <>
                        <div className="rounded-md border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Cliente</TableHead>
                                        <TableHead>Descripción</TableHead>
                                        <TableHead>Responsable</TableHead>
                                        <TableHead>Cotización</TableHead>
                                        <TableHead>Prioridad</TableHead>
                                        <TableHead>Fecha Prog.</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {paginatedProjects.map((project) => (
                                        <TableRow key={project.id}>
                                            <TableCell>{project.client}</TableCell>
                                            <TableCell className="max-w-xs truncate">{project.description}</TableCell>
                                            <TableCell>{project.responsible}</TableCell>
                                            <TableCell>
                                                {(() => {
                                                    const linkedQuote = quotes.find(q => q.id === project.quoteId);
                                                    if (linkedQuote) {
                                                        return (
                                                            <div className="flex items-center gap-1 whitespace-nowrap">
                                                                <span className="font-mono text-xs font-semibold">{linkedQuote.quoteNumber}</span>
                                                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={async () => await downloadQuotePDF(linkedQuote)}>
                                                                    <Download className="h-4 w-4" />
                                                                </Button>
                                                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => downloadQuoteExcel(linkedQuote)}>
                                                                    <FileSpreadsheet className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        );
                                                    }
                                                    return 'N/A';
                                                })()}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline" className={cn('capitalize', {
                                                    'text-red-600 border-red-600': project.priority === 'Alta',
                                                    'text-yellow-600 border-yellow-600': project.priority === 'Media',
                                                    'text-green-600 border-green-600': project.priority === 'Baja',
                                                })}>{project.priority}</Badge>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-xs">
                                                {project.programmedDate ? new Date(project.programmedDate.replace(/-/g, '\/')).toLocaleDateString('es-MX', {timeZone: 'UTC'}) : 'N/A'}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                        <div className="flex items-center justify-end space-x-2 py-4">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                disabled={currentPage === 1}
                            >
                                Anterior
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                disabled={currentPage === totalPages}
                            >
                                Siguiente
                            </Button>
                        </div>
                    </>
                ) : (
                    <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed rounded-lg">
                        <p className="text-muted-foreground">No hay proyectos en proceso actualmente.</p>
                    </div>
                )}
            </CardContent>
        </Card>
      </div>
    </>
  );
}

    

    


