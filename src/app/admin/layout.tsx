
"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect, Suspense } from "react";
import { Home, Briefcase, FileText, Users, ShoppingCart, ShoppingBag, Truck, User, LogOut, Menu, Wrench, Package, Calendar, AreaChart, DollarSign, ClipboardList, Settings, ChevronDown, CheckCircle2, Layers, Bell, X, Car, FileCode2, Scale, FileSignature, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/use-auth";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { Loader2 } from "lucide-react";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { mapearPerfilLebaref, type Solicitud } from "@/lib/solicitudes-tipos";
import { puedeAprobar as puedeAprobarSolicitud, puedeAutorizar as puedeAutorizarSolicitud } from "@/lib/solicitudes-datos";
import { LebarefAiTriggerButton, LebarefAiPanel } from "@/components/admin/lebaref-ai-agent";

type UserProfile = {
    displayName?: string;
    name?: string;
    role: 'admin' | 'employee';
    userCode?: string;
    jobTitle?: string;
    department?: string;
    permissions?: { [key: string]: boolean };
};

function AdminLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const currentTab = searchParams?.get("tab") || (pathname === "/admin/spare-parts" ? "inventario" : "mias");
    const { user, isLoading: authIsLoading } = useAuth();
    const router = useRouter();
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [isProfileLoading, setIsProfileLoading] = useState(true);
    const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
    const [notifs, setNotifs] = useState<{ id: string; titulo: string; detalle: string; href: string; urgente?: boolean }[]>([]);
    const [dismissedNotifs, setDismissedNotifs] = useState<string[]>([]);
    const [isAiOpen, setIsAiOpen] = useState(false);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
                e.preventDefault();
                setIsAiOpen((prev) => !prev);
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

    useEffect(() => {
        if (!user?.uid) {
            setDismissedNotifs([]);
            return;
        }
        try {
            const raw = localStorage.getItem(`lebaref_dismissed_notifs_${user.uid}`);
            setDismissedNotifs(raw ? JSON.parse(raw) : []);
        } catch {
            setDismissedNotifs([]);
        }
    }, [user?.uid]);

    const dismissNotif = (id: string) => {
        setDismissedNotifs((prev) => {
            if (prev.includes(id)) return prev;
            const next = [...prev, id].slice(-100);
            if (user?.uid) {
                try {
                    localStorage.setItem(`lebaref_dismissed_notifs_${user.uid}`, JSON.stringify(next));
                } catch {}
            }
            return next;
        });
    };

    const dismissAllNotifs = () => {
        const ids = notifs.map((n) => n.id);
        setDismissedNotifs((prev) => {
            const next = Array.from(new Set([...prev, ...ids])).slice(-150);
            if (user?.uid) {
                try {
                    localStorage.setItem(`lebaref_dismissed_notifs_${user.uid}`, JSON.stringify(next));
                } catch {}
            }
            return next;
        });
    };

    const visibleNotifs = notifs.filter((n) => !dismissedNotifs.includes(n.id));

    const toggleGroup = (title: string) => {
        setOpenGroups((prev) => ({ ...prev, [title]: !prev[title] }));
    };

    useEffect(() => {
        if (authIsLoading) return;
        if (!user) {
            router.push('/');
            return;
        }

        setIsProfileLoading(true);
        const docRef = doc(db, "users", user.uid);
        const unsubscribe = onSnapshot(docRef, (docSnap) => {
            if (docSnap.exists()) {
                setUserProfile(docSnap.data() as UserProfile);
            } else {
                console.error("User profile document not found!");
                setUserProfile(null);
            }
            setIsProfileLoading(false);
        }, (error) => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({
                path: docRef.path,
                operation: 'get',
            }));
            setIsProfileLoading(false);
        });

        return () => unsubscribe();
    }, [user, authIsLoading, router]);

    // Notificaciones en tiempo real para la campanita (material listo en almacén y pendientes de aprobación)
    useEffect(() => {
        if (authIsLoading || !user || !userProfile) {
            setNotifs([]);
            return;
        }
        const unsubs: (() => void)[] = [];
        let miasListas: { id: string; titulo: string; detalle: string; href: string; urgente?: boolean }[] = [];
        let porAprobarList: { id: string; titulo: string; detalle: string; href: string; urgente?: boolean }[] = [];

        const sync = () => setNotifs([...miasListas, ...porAprobarList]);

        const qMias = query(collection(db, "solicitudes"), where("solicitanteUid", "==", user.uid));
        unsubs.push(
            onSnapshot(
                qMias,
                (snap) => {
                    miasListas = snap.docs
                        .map((d) => d.data() as Record<string, any>)
                        .filter((s) => s.estatus === "LISTO_ALMACEN" || s.estatus === "RECHAZADA")
                        .map((s) => ({
                            id: `mia-${s.folioWeb}-${s.estatus}-${s.actualizadaEn || 0}`,
                            titulo:
                                s.estatus === "LISTO_ALMACEN"
                                    ? `${s.folioWeb} · ¡Listo en Almacén!`
                                    : `${s.folioWeb} · Solicitud rechazada`,
                            detalle:
                                s.estatus === "LISTO_ALMACEN"
                                    ? `Proyecto ${s.proyecto || "General"} — Ya puedes pasar a recoger tu material y firmar Vale.`
                                    : s.motivoRechazo
                                    ? `Motivo: ${s.motivoRechazo}`
                                    : `Revisa las observaciones en Mis Solicitudes.`,
                            href: "/admin/solicitudes-compra?tab=mias",
                            urgente: s.estatus === "LISTO_ALMACEN",
                        }));
                    sync();
                },
                () => {}
            )
        );

        const puedeAprobar =
            userProfile.role === "admin" ||
            Boolean(userProfile.permissions?.purchase_requests_encargado) ||
            Boolean(userProfile.permissions?.purchase_requests_all) ||
            Boolean(userProfile.permissions?.purchase_requests_jefe) ||
            Boolean(userProfile.permissions?.purchase_requests_director) ||
            Boolean(userProfile.permissions?.purchase_requests_direccion);

        if (puedeAprobar) {
            const perfilSolicitudes = mapearPerfilLebaref(user.uid, userProfile, user);
            const qPend = query(
                collection(db, "solicitudes"),
                where("estatus", "in", ["ENVIADA", "EN_AUTORIZACION"])
            );
            unsubs.push(
                onSnapshot(
                    qPend,
                    (snap) => {
                        porAprobarList = snap.docs
                            .map((d) => d.data() as Solicitud)
                            .filter(
                                (s) =>
                                    puedeAprobarSolicitud(perfilSolicitudes, s) ||
                                    puedeAutorizarSolicitud(perfilSolicitudes, s)
                            )
                            .map((s) => ({
                                id: `apr-${s.folioWeb}-${s.estatus}-${s.actualizadaEn || 0}`,
                                titulo:
                                    s.estatus === "EN_AUTORIZACION"
                                        ? `${s.folioWeb} · Por autorizar compra`
                                        : `${s.folioWeb} · Por aprobar`,
                                detalle: `${s.solicitante?.nombre || "Solicitante"} · Proyecto ${s.proyecto || "—"}`,
                                href: "/admin/solicitudes-compra?tab=aprobaciones",
                            }));
                        sync();
                    },
                    () => {}
                )
            );
        }

        return () => unsubs.forEach((u) => u());
    }, [user, authIsLoading, userProfile]);

    const hasAccess = (module: string) => {
        if (userProfile?.role === 'admin') return true;
        return userProfile?.permissions?.[module] ?? false;
    };

    const mainLinks = [
        { href: "/admin", label: "Inicio", icon: Home, id: "dashboard", exact: true },
        { href: "/admin/projects", label: "Proyectos", icon: Briefcase, id: "projects" },
    ].filter(link => hasAccess(link.id) || link.id === 'dashboard');
    
    const salesLinks = [
        { href: "/admin/quotes", label: "Cotizaciones", icon: FileText, id: "quotes" },
        { href: "/admin/clients", label: "Clientes", icon: Users, id: "clients" },
        { href: "/admin/services", label: "Servicios", icon: Wrench, id: "services" },
    ].filter(link => hasAccess(link.id));

    const operacionesLinks = [
        { href: "/admin/operaciones/ordenes-de-trabajo", label: "Órdenes de Trabajo", icon: ClipboardList, id: "work_orders" },
    ].filter(link => hasAccess(link.id));
    
    const isEncargadoCompras =
        userProfile?.role === "admin" ||
        Boolean(userProfile?.permissions?.purchase_requests_encargado) ||
        Boolean(userProfile?.permissions?.purchase_requests_all);

    const isAprobadorCompras =
        isEncargadoCompras ||
        Boolean(userProfile?.permissions?.purchase_requests_jefe) ||
        Boolean(userProfile?.permissions?.purchase_requests_director) ||
        Boolean(userProfile?.permissions?.purchase_requests_direccion);

    const hasPurchaseRequestsAccess =
        userProfile?.role === "admin" ||
        Boolean(userProfile?.permissions?.purchase_requests) ||
        Boolean(userProfile?.permissions?.purchase_requests_own) ||
        isEncargadoCompras ||
        isAprobadorCompras;

    const purchasesLinks = [
        {
            href: "/admin/solicitudes-compra?tab=todas",
            basePath: "/admin/solicitudes-compra",
            tab: "todas",
            label: "Bandeja de Compras",
            icon: Layers,
            id: "purchase_requests_bandeja",
            show: isEncargadoCompras,
        },
        {
            href: "/admin/solicitudes-compra?tab=aprobaciones",
            basePath: "/admin/solicitudes-compra",
            tab: "aprobaciones",
            label: "Por Aprobar / Autorizar",
            icon: CheckCircle2,
            id: "purchase_requests_aprobaciones",
            show: isAprobadorCompras,
        },
        {
            href: "/admin/solicitudes-compra?tab=comparativas",
            basePath: "/admin/solicitudes-compra",
            tab: "comparativas",
            label: "Cotizaciones de proveedores",
            icon: Scale,
            id: "purchase_requests_comparativas",
            show: isEncargadoCompras,
        },
        {
            href: "/admin/purchase-orders",
            label: "Órdenes de compra",
            icon: ShoppingCart,
            id: "purchase_orders",
            show: hasAccess("purchase_orders") || isEncargadoCompras,
        },
        {
            href: "/admin/comprobantes",
            label: "Registro de comprobantes",
            icon: FileCode2,
            id: "comprobantes_xml",
            show: isEncargadoCompras || hasAccess("comprobantes"),
        },
        {
            href: "/admin/solicitudes-compra?tab=mias",
            basePath: "/admin/solicitudes-compra",
            tab: "mias",
            label: "Solicitar Compra",
            icon: ShoppingBag,
            id: "purchase_requests",
            show: hasPurchaseRequestsAccess,
        },
    ].filter((link) => link.show);

    const catalogsControlLinks = [
        {
            href: "/admin/suppliers",
            label: "Proveedores",
            icon: Truck,
            id: "suppliers",
            show: hasAccess("suppliers") || isEncargadoCompras,
        },
        {
            href: "/admin/contratos",
            label: "Contratos",
            icon: FileSignature,
            id: "contratos",
            show: userProfile?.role === "admin" || isEncargadoCompras || hasAccess("contratos"),
        },
        {
            href: "/admin/catalogos",
            label: "Catálogos y Reglas",
            icon: Settings,
            id: "catalogos_compras",
            show: userProfile?.role === "admin" || isEncargadoCompras,
        },
    ].filter((link) => link.show);

    const flotillaLinks = [
        {
            href: "/admin/flotilla",
            label: "Flotilla Vehicular",
            icon: Car,
            id: "flotilla",
            show: userProfile?.role === "admin" || isEncargadoCompras || hasAccess("flotilla"),
        },
    ].filter((link) => link.show);
    
    const hasInventoryAccess =
        hasAccess("spare_parts") ||
        hasAccess("spare_parts_viewer") ||
        hasAccess("spare_parts_coordinator") ||
        hasAccess("spare_parts_manager");

    const canManageCatalogsAndMatrix =
        userProfile?.role === "admin" ||
        hasAccess("spare_parts_manager") ||
        isEncargadoCompras;

    const warehouseLinks = [
        {
            href: "/admin/spare-parts",
            label: "Inventario / Refacciones",
            icon: Package,
            id: "spare_parts",
            show: hasInventoryAccess || canManageCatalogsAndMatrix,
        },
    ].filter(link => link.show);

    const toolsLinks = [
        { href: "/admin/verificar", label: "Verificar Folio / QR", icon: QrCode, id: "verificar_folio" },
        { href: "/admin/calendar", label: "Calendario", icon: Calendar, id: "calendar"},
        { href: "/admin/reports", label: "Reportes", icon: AreaChart, id: "reports" },
    ].filter(link => link.id === "verificar_folio" || hasAccess(link.id));

    const cobranzaLinks = [
        { href: "/admin/cuentas-por-cobrar", label: "Cuentas por Cobrar", icon: DollarSign, id: "accounts_receivable" },
    ].filter(link => hasAccess(link.id) || hasAccess("cuentas_por_cobrar"));

    const adminControlLink = { href: "/admin/users", label: "Control de Usuarios", icon: User, id: "users" };
    
    const allNavLinks = [
        ...mainLinks,
        ...salesLinks,
        ...operacionesLinks,
        ...cobranzaLinks,
        ...purchasesLinks,
        ...warehouseLinks,
        ...catalogsControlLinks,
        ...flotillaLinks,
        ...toolsLinks,
        ...(hasAccess(adminControlLink.id) ? [adminControlLink] : [])
    ];

    const handleSignOut = async () => {
        await auth.signOut();
        router.push('/');
    };

    const isActive = (href: string, exact = false) => {
        if (exact) return pathname === href;
        return pathname.startsWith(href);
    }

    const isLinkActive = (link: { href: string; exact?: boolean; basePath?: string; tab?: string }) => {
        if (link.basePath && link.tab) {
            return pathname === link.basePath && currentTab === link.tab;
        }
        if (link.exact) return pathname === link.href;
        return pathname.startsWith(link.href);
    };

    // Desplegar automáticamente la sección que contiene la ruta activa
    useEffect(() => {
        const groups: { title: string; links: { href: string; exact?: boolean; basePath?: string; tab?: string }[] }[] = [
            { title: "Ventas", links: salesLinks },
            { title: "Operaciones", links: operacionesLinks },
            { title: "Cobranza", links: cobranzaLinks },
            { title: "Compras", links: purchasesLinks },
            { title: "Almacenes", links: warehouseLinks },
            { title: "Catálogos y Control", links: catalogsControlLinks },
            { title: "Flotilla", links: flotillaLinks },
            { title: "Herramientas", links: toolsLinks },
        ];
        const activeGroup = groups.find((g) => g.links.some((l) => isLinkActive(l)));
        if (activeGroup) {
            setOpenGroups((prev) => (prev[activeGroup.title] ? prev : { ...prev, [activeGroup.title]: true }));
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname, currentTab, isProfileLoading]);

    const NavLink = ({ link, isMobile = false }: { link: { href: string, label: string, icon: React.ElementType, exact?: boolean, basePath?: string, tab?: string }, isMobile?: boolean}) => {
        const active = isLinkActive(link);
        return (
            <Link
                href={link.href}
                className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-left leading-tight transition-all hover:text-primary",
                    active ? "bg-muted text-primary font-semibold" : "text-muted-foreground",
                    isMobile && `gap-4 rounded-xl text-foreground hover:text-foreground ${active ? "bg-muted text-primary font-semibold" : ""}`
                )}
            >
                <link.icon className={cn("shrink-0", isMobile ? "h-5 w-5" : "h-4 w-4")} />
                <span className="text-left">{link.label}</span>
            </Link>
        );
    };

    const NavGroup = ({ title, links, isMobile = false }: { title: string, links: any[], isMobile?: boolean }) => {
        if (links.length === 0) return null;
        const hasActiveChild = links.some((l) => isLinkActive(l));
        const isOpen = Boolean(openGroups[title]);

        return (
            <div id={title === "Compras" && !isMobile ? "tour-sidebar-compras" : undefined} className="py-1 rounded-lg">
                <button
                    type="button"
                    onClick={() => toggleGroup(title)}
                    aria-expanded={isOpen}
                    className={cn(
                        "w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors hover:bg-muted/70 hover:text-foreground",
                        hasActiveChild ? "text-primary" : "text-muted-foreground"
                    )}
                >
                    <span className="flex items-center gap-2">
                        {title}
                        {hasActiveChild && !isOpen && (
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                        )}
                    </span>
                    <ChevronDown
                        className={cn(
                            "h-3.5 w-3.5 transition-transform duration-200",
                            isOpen ? "rotate-0" : "-rotate-90"
                        )}
                    />
                </button>
                {isOpen && (
                    <div className="mt-1 space-y-0.5 pl-1 border-l border-border/60 ml-3">
                        {links.map((link) => (
                            <NavLink key={link.href} link={link} isMobile={isMobile} />
                        ))}
                    </div>
                )}
            </div>
        );
    }
    
    if (authIsLoading || isProfileLoading) {
        return (
          <div className="flex h-screen w-full items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        );
    }

    return (
        <div className="grid h-screen w-full md:grid-cols-[220px_1fr] lg:grid-cols-[280px_1fr]">
        <div className="hidden border-r bg-muted/40 md:block">
            <div className="flex h-full max-h-screen flex-col gap-2">
            <div className="flex h-24 items-center border-b pl-4 pr-4 pt-2">
                <Logo href="/admin" width={150} height={84} />
            </div>
            <div className="flex-1 overflow-auto py-2">
                <nav className="grid items-start px-2 text-sm font-medium lg:px-4">
                {mainLinks.map((link) => <NavLink key={link.href} link={link} />)}
                <NavGroup title="Ventas" links={salesLinks} />
                <NavGroup title="Operaciones" links={operacionesLinks} />
                <NavGroup title="Cobranza" links={cobranzaLinks} />
                <NavGroup title="Compras" links={purchasesLinks} />
                <NavGroup title="Almacenes" links={warehouseLinks} />
                <NavGroup title="Catálogos y Control" links={catalogsControlLinks} />
                <NavGroup title="Flotilla" links={flotillaLinks} />
                <NavGroup title="Herramientas" links={toolsLinks} />
                </nav>
            </div>
                <div className="mt-auto p-4">
                    <nav className="grid items-start px-2 text-sm font-medium lg:px-4">
                        {hasAccess(adminControlLink.id) && (
                            <NavLink link={adminControlLink} />
                        )}
                    </nav>
                </div>
            </div>
        </div>
        <div className="flex flex-col h-screen overflow-hidden">
            <header className="flex h-14 items-center gap-4 border-b bg-muted/40 px-4 lg:h-[60px] lg:px-6 shrink-0">
                <Sheet>
                    <SheetTrigger asChild>
                        <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0 md:hidden"
                        >
                        <Menu className="h-5 w-5" />
                        <span className="sr-only">Abrir/cerrar menú de navegación</span>
                        </Button>
                    </SheetTrigger>
                    <SheetContent side="left" className="flex flex-col p-0">
                        <div className="flex h-24 items-center border-b pl-4 pr-4 pt-2">
                            <Logo href="/admin" width={150} height={84} />
                        </div>
                        <nav className="flex-1 overflow-y-auto grid gap-1 text-base font-medium p-4 content-start">
                            {mainLinks.map((link) => <NavLink key={link.href} link={link} isMobile={true} />)}
                            <NavGroup title="Ventas" links={salesLinks} isMobile={true} />
                            <NavGroup title="Operaciones" links={operacionesLinks} isMobile={true} />
                            <NavGroup title="Cobranza" links={cobranzaLinks} isMobile={true} />
                            <NavGroup title="Compras" links={purchasesLinks} isMobile={true} />
                            <NavGroup title="Almacenes" links={warehouseLinks} isMobile={true} />
                            <NavGroup title="Catálogos y Control" links={catalogsControlLinks} isMobile={true} />
                            <NavGroup title="Flotilla" links={flotillaLinks} isMobile={true} />
                            <NavGroup title="Herramientas" links={toolsLinks} isMobile={true} />
                            {hasAccess(adminControlLink.id) && (
                                <div className="pt-2 mt-2 border-t">
                                    <NavLink link={adminControlLink} isMobile={true} />
                                </div>
                            )}
                        </nav>
                    </SheetContent>
                </Sheet>
                <div className="w-full flex-1">
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    {/* Botón Píldora LEBAREF AI (Ask AI) */}
                    <LebarefAiTriggerButton
                        isOpen={isAiOpen}
                        onClick={() => setIsAiOpen((v) => !v)}
                        hasAlerts={visibleNotifs.length > 0}
                    />

                    {/* Campanita de Notificaciones en Tiempo Real */}
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                variant="outline"
                                size="icon"
                                className="relative h-10 w-10 rounded-full border-border/70 bg-background hover:bg-muted/50"
                                title="Notificaciones"
                            >
                                <Bell className="h-4 w-4 text-foreground" />
                                {visibleNotifs.length > 0 && (
                                    <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white shadow">
                                        {visibleNotifs.length}
                                    </span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-80 p-0 shadow-xl rounded-xl overflow-hidden">
                            <div className="border-b bg-muted/40 px-4 py-2.5 flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                                    Notificaciones
                                </span>
                                {visibleNotifs.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={dismissAllNotifs}
                                        className="text-[11px] font-medium text-muted-foreground hover:text-destructive transition-colors"
                                    >
                                        Limpiar todo ({visibleNotifs.length})
                                    </button>
                                )}
                            </div>
                            <div className="max-h-72 overflow-y-auto divide-y">
                                {visibleNotifs.length === 0 ? (
                                    <div className="p-6 text-center text-xs text-muted-foreground">
                                        No tienes avisos pendientes por ahora.
                                    </div>
                                ) : (
                                    visibleNotifs.map((n) => (
                                        <div
                                            key={n.id}
                                            className="flex items-start gap-2 px-4 py-3 hover:bg-muted/50 transition-colors"
                                        >
                                            <Link
                                                href={n.href}
                                                onClick={() => dismissNotif(n.id)}
                                                className="flex-1 min-w-0"
                                            >
                                                <div className={cn("text-xs font-semibold", n.urgente ? "text-cyan-700 dark:text-cyan-400" : "text-foreground")}>
                                                    {n.titulo}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                                                    {n.detalle}
                                                </div>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => dismissNotif(n.id)}
                                                title="Descartar notificación"
                                                className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </PopoverContent>
                    </Popover>

                    {(() => {
                        const fullName = userProfile?.displayName || userProfile?.name || user?.displayName || user?.email?.split('@')[0] || "Usuario";
                        const firstName = fullName.split(' ')[0];
                        const initials = fullName
                            .split(' ')
                            .filter(Boolean)
                            .map((n: string) => n[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase() || "U";
                        const roleLabel = userProfile?.role === 'admin' ? 'Admin' : 'Empleado';
                        const subtitle = userProfile?.jobTitle || roleLabel;

                        return (
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button 
                                        variant="outline" 
                                        className="h-10 pl-2 pr-3 py-1 rounded-full border-border/70 hover:bg-muted/50 hover:border-primary/30 transition-all flex items-center gap-2.5 shadow-sm bg-background"
                                    >
                                        <Avatar className="h-7 w-7 border border-primary/20 bg-primary/10 text-primary">
                                            <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
                                                {initials}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="flex flex-col items-start text-left leading-tight hidden sm:flex">
                                            <span className="text-xs font-semibold text-foreground truncate max-w-[120px]">
                                                {firstName}
                                            </span>
                                            <span className="text-[10px] text-muted-foreground truncate max-w-[120px]">
                                                {subtitle}
                                            </span>
                                        </div>
                                        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground opacity-60 ml-0.5" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-64 p-2 shadow-xl border-border/80 rounded-xl">
                                    <DropdownMenuLabel className="p-2 pb-3 font-normal">
                                        <div className="flex items-center gap-3">
                                            <Avatar className="h-10 w-10 border border-primary/20 bg-primary/10 text-primary">
                                                <AvatarFallback className="bg-primary/15 text-primary font-bold text-sm">
                                                    {initials}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="flex flex-col space-y-0.5 min-w-0 flex-1">
                                                <p className="text-sm font-semibold text-foreground truncate">{fullName}</p>
                                                <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                                                <div className="pt-1">
                                                    <Badge variant={userProfile?.role === 'admin' ? "default" : "secondary"} className="text-[10px] px-1.5 py-0 font-medium">
                                                        {userProfile?.role === 'admin' ? 'Administrador' : 'Empleado'}
                                                    </Badge>
                                                </div>
                                            </div>
                                        </div>
                                    </DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => router.push('/profile')} className="cursor-pointer py-2 rounded-lg">
                                        <User className="mr-2.5 h-4 w-4 text-primary" /> Mi Perfil
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => router.push('/admin/configuracion')} className="cursor-pointer py-2 rounded-lg">
                                        <Settings className="mr-2.5 h-4 w-4 text-muted-foreground" /> Configuración
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer py-2 rounded-lg text-red-600 dark:text-red-400 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950/40">
                                        <LogOut className="mr-2.5 h-4 w-4 text-red-500" />
                                        Cerrar Sesión
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        );
                    })()}
                </div>
            </header>
            <div className="flex-1 flex min-h-0 overflow-hidden">
                <main className="flex-1 overflow-auto p-4 lg:p-6 bg-background min-w-0">
                {children}
                </main>
                <LebarefAiPanel
                    isOpen={isAiOpen}
                    onClose={() => setIsAiOpen(false)}
                    user={user}
                    userProfile={userProfile}
                    pathname={pathname}
                    currentTab={currentTab}
                />
            </div>
        </div>
        </div>
    );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-full items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      }
    >
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </Suspense>
  );
}
