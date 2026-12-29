"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  collection,
  onSnapshot,
  query,
  where,
  doc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DateRange } from "react-day-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CalendarIcon,
  Loader2,
  DollarSign,
  FileText,
  ShoppingCart,
  AreaChart,
  Download,
  ChevronsUpDown,
  Check,
  Eraser,
  Mail,
  Eye,
  Plus,
  X,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Send,
  CalendarClock,
  Trash2,
  Pencil,
  Play,
  Lock,
} from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import {
  format,
  startOfMonth,
  endOfMonth,
  subDays,
  subMonths,
  startOfYear,
} from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";
import type { Quote } from "@/components/admin/quote-manager";
import type { PurchaseOrder } from "@/components/admin/purchase-order-manager";
import type { Supplier } from "@/components/admin/supplier-manager";
import type { Client } from "@/components/admin/client-manager";
import { ESTATUS, type Solicitud } from "@/lib/solicitudes-tipos";
import {
  WEEKDAY_OPTIONS,
  computeNextRunAt,
  describePeriodPreset,
  describeScheduleCadence,
  formatNextRunLabel,
  resolveScheduleDateRange,
  type BiweeklyMode,
  type CustomUnit,
  type MonthlyMode,
  type QuarterlyMode,
  type ReportScheduleConfig,
  type ScheduleFrequency,
  type SchedulePeriodPreset,
} from "@/lib/report-schedules";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PdfPreviewDialog } from "@/components/ui/pdf-preview-dialog";
import { computeItemsSubtotal } from "@/lib/quote-excel";
import {
  downloadQuotesReportExcel,
  triggerXlsxBytesDownload,
  type ReportUserDirectoryEntry,
} from "@/lib/quotes-report-excel";
import {
  buildComprasReportData,
  buildComprasWorkbook,
  buildCotizacionesReportData,
  buildEmailPayloadForReport,
  buildVentasReportData,
  buildVentasWorkbook,
  formatRangeLabel,
  formatRecordDate,
  generateComprasPDFDoc,
  generateCotizacionesPDFDoc,
  generateVentasPDFDoc,
  unifyComprasRecords,
  type CompraUnifiedRecord,
  type ReportType,
} from "@/lib/reports-engine";

type UserProfile = {
  displayName?: string;
  name?: string;
  userCode?: string;
  department?: string;
  role: "admin" | "employee";
  permissions?: { [key: string]: boolean };
  reportSchedules?: ReportScheduleConfig[];
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const StatCard = ({
  title,
  value,
  icon,
}: {
  title: string;
  value: string;
  icon: React.ReactNode;
}) => {
  return (
    <Card className="text-left">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 text-left">
        <CardTitle className="text-sm font-medium text-left">{title}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent className="text-left">
        <div className="text-2xl font-bold text-left">{value}</div>
      </CardContent>
    </Card>
  );
};

function DatePresetsBar({
  onSelectRange,
}: {
  onSelectRange: (r: DateRange | undefined) => void;
}) {
  const now = new Date();
  const prevMonth = subMonths(now, 1);
  return (
    <div className="flex flex-wrap gap-1.5 p-2.5 border-b bg-muted/30 max-w-[320px] text-left">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs px-2"
        onClick={() => onSelectRange({ from: subDays(now, 6), to: now })}
      >
        Últimos 7 días
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs px-2"
        onClick={() => onSelectRange({ from: startOfMonth(now), to: endOfMonth(now) })}
      >
        Este mes
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs px-2"
        onClick={() =>
          onSelectRange({ from: startOfMonth(prevMonth), to: endOfMonth(prevMonth) })
        }
      >
        Mes anterior
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs px-2"
        onClick={() => onSelectRange({ from: subDays(now, 29), to: now })}
      >
        Últimos 30 días
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs px-2"
        onClick={() => onSelectRange({ from: startOfYear(now), to: now })}
      >
        Este año
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="h-7 text-xs px-2 font-medium"
        onClick={() => onSelectRange(undefined)}
      >
        Todo el historial
      </Button>
    </div>
  );
}

// ─── Página Principal de Reportes Unificada ──────────────────────────────────

export default function ReportsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [date, setDate] = useState<DateRange | undefined>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);

  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [solicitudes, setSolicitudes] = useState<(Solicitud & { id?: string })[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [usersDirectory, setUsersDirectory] = useState<ReportUserDirectoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<ReportType>("sales");
  const [selectedClient, setSelectedClient] = useState<string | null>(null);
  const [isClientPopoverOpen, setIsClientPopoverOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null);
  const [isSupplierPopoverOpen, setIsSupplierPopoverOpen] = useState(false);
  const [quoteStatusFilter, setQuoteStatusFilter] = useState<string>("ALL");

  // Vista previa PDF y desglose en tabla opcional
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
  const [showTablePreview, setShowTablePreview] = useState(false);

  // Modal de Envío / Programación Personalizada por Correo (exclusivo de la pestaña activa)
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [emailModalInitialMode, setEmailModalInitialMode] = useState<"now" | "schedule">(
    "now"
  );

  // Control para evitar doble ejecución simultánea de programaciones vencidas
  const dispatchingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push("/");
      return;
    }
    const unsub = onSnapshot(doc(db, "users", user.uid), (docSnap) => {
      if (docSnap.exists()) {
        const profile = docSnap.data() as UserProfile;
        setUserProfile(profile);
        if (profile.role !== "admin" && !profile.permissions?.reports) {
          router.push("/admin");
        }
      }
    });
    return () => unsub();
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user || !userProfile) return;
    const is_admin = userProfile.role === "admin";
    if (!is_admin && !userProfile.permissions?.reports) return;

    setIsLoading(true);
    const unsubs: (() => void)[] = [];

    const quotesQuery = is_admin
      ? query(collection(db, "quotes"))
      : query(collection(db, "quotes"), where("userId", "==", user.uid));

    const poQuery = is_admin
      ? query(collection(db, "purchase_orders"))
      : query(collection(db, "purchase_orders"), where("userId", "==", user.uid));

    const canReadAllSolicitudes = Boolean(
      is_admin ||
        userProfile.permissions?.purchase_requests_encargado ||
        userProfile.permissions?.purchase_requests_all ||
        userProfile.permissions?.purchase_requests_jefe ||
        userProfile.permissions?.purchase_requests_director ||
        userProfile.permissions?.purchase_requests_direccion
    );

    const solicitudesQuery = canReadAllSolicitudes
      ? query(collection(db, "solicitudes"))
      : query(collection(db, "solicitudes"), where("solicitanteUid", "==", user.uid));

    unsubs.push(
      onSnapshot(
        quotesQuery,
        (snapshot) => {
          setQuotes(snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Quote)));
        },
        () =>
          errorEmitter.emit(
            "permission-error",
            new FirestorePermissionError({ path: "quotes", operation: "list" })
          )
      )
    );

    unsubs.push(
      onSnapshot(
        poQuery,
        (snapshot) => {
          setPurchaseOrders(
            snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as PurchaseOrder))
          );
        },
        () =>
          errorEmitter.emit(
            "permission-error",
            new FirestorePermissionError({ path: "purchase_orders", operation: "list" })
          )
      )
    );

    unsubs.push(
      onSnapshot(
        solicitudesQuery,
        (snapshot) => {
          setSolicitudes(
            snapshot.docs.map(
              (d) => ({ id: d.id, ...(d.data() as Solicitud) })
            )
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, "suppliers"),
        (snapshot) => {
          setSuppliers(
            snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Supplier))
          );
        },
        () => {}
      )
    );

    if (is_admin) {
      unsubs.push(
        onSnapshot(
          collection(db, "clients"),
          (snapshot) => {
            setClients(snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Client)));
          },
          () => {}
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, "users"),
          (snapshot) => {
            setUsersDirectory(
              snapshot.docs.map((d) => {
                const u = d.data() as UserProfile;
                return {
                  uid: d.id,
                  userCode: u.userCode,
                  displayName: u.displayName,
                  name: u.name,
                  department: u.department,
                  role: u.role,
                };
              })
            );
          },
          () => {}
        )
      );
    } else {
      setClients([]);
      setUsersDirectory([]);
    }

    setIsLoading(false);
    return () => unsubs.forEach((unsub) => unsub());
  }, [user, userProfile]);

  const isAdmin = userProfile?.role === "admin";
  const currentUserDirectoryEntry: ReportUserDirectoryEntry | null = useMemo(
    () =>
      user && userProfile
        ? {
            uid: user.uid,
            userCode: userProfile.userCode,
            displayName: userProfile.displayName,
            name: userProfile.name,
            department: userProfile.department,
            role: userProfile.role,
          }
        : null,
    [user, userProfile]
  );
  const allSchedules: ReportScheduleConfig[] = useMemo(
    () =>
      Array.isArray(userProfile?.reportSchedules) ? userProfile!.reportSchedules! : [],
    [userProfile?.reportSchedules]
  );

  const activeTabSchedules = useMemo(
    () => allSchedules.filter((s) => s.reportType === activeTab),
    [allSchedules, activeTab]
  );

  const activeTabEnabledSchedules = useMemo(
    () => activeTabSchedules.filter((s) => s.enabled),
    [activeTabSchedules]
  );

  const visibleQuotes = useMemo(
    () =>
      isAdmin
        ? quotes
        : quotes.filter((q) => !!user?.uid && q.userId === user.uid),
    [quotes, isAdmin, user?.uid]
  );

  const unifiedCompras = useMemo(
    () => unifyComprasRecords(purchaseOrders, solicitudes),
    [purchaseOrders, solicitudes]
  );

  const clientOptions: Client[] = useMemo(() => {
    if (isAdmin && clients.length > 0) return clients;
    return Array.from(
      new Set(visibleQuotes.map((q) => q.clientName).filter(Boolean))
    )
      .sort()
      .map((name) => ({ id: name, name } as Client));
  }, [isAdmin, clients, visibleQuotes]);

  const supplierOptions: Supplier[] = useMemo(() => {
    const names = new Set<string>();
    suppliers.forEach((s) => {
      if (s.name?.trim()) names.add(s.name.trim());
    });
    unifiedCompras.forEach((c) => {
      if (c.supplierName?.trim()) names.add(c.supplierName.trim());
    });
    return Array.from(names)
      .sort((a, b) => a.localeCompare(b, "es"))
      .map((name) => ({ id: name, name } as Supplier));
  }, [suppliers, unifiedCompras]);

  const saveSchedulesToFirestore = useCallback(
    async (nextList: ReportScheduleConfig[]) => {
      if (!user) return;
      const userRef = doc(db, "users", user.uid);
      await updateDoc(userRef, {
        reportSchedules: nextList,
      });
    },
    [user]
  );

  // Despachador automático de envíos programados vencidos cuando el usuario tiene sesión activa
  useEffect(() => {
    if (!user || !userProfile || isLoading) return;
    if (!allSchedules.some((s) => s.enabled)) return;

    const checkAndDispatchDueSchedules = async () => {
      const now = Date.now();
      const dueList = allSchedules.filter(
        (s) =>
          s.enabled &&
          s.nextRunAt > 0 &&
          s.nextRunAt <= now &&
          !dispatchingIdsRef.current.has(s.id)
      );
      if (dueList.length === 0) return;

      let updatedList = [...allSchedules];
      let changed = false;

      for (const sched of dueList) {
        dispatchingIdsRef.current.add(sched.id);
        try {
          const dynamicRange = resolveScheduleDateRange(sched, new Date());
          const payload = buildEmailPayloadForReport({
            reportType: sched.reportType,
            range: dynamicRange,
            selectedClient:
              sched.reportType !== "purchases" ? sched.filterEntity : null,
            selectedSupplier:
              sched.reportType === "purchases" ? sched.filterEntity : null,
            quoteStatusFilter: sched.quoteStatusFilter || "ALL",
            visibleQuotes,
            unifiedCompras,
            isAdmin,
            attachPdf: sched.attachPdf,
            attachExcel: sched.attachExcel,
            currentUserUid: user.uid,
            currentUserProfile: currentUserDirectoryEntry,
            usersDirectory: isAdmin ? usersDirectory : undefined,
          });

          const senderName =
            userProfile.displayName ||
            userProfile.name ||
            user.email ||
            "Usuario LEBAREF";

          await fetch("/api/reports/send-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              to: sched.recipients,
              subject: `[Envío Programado] ${payload.defaultSubject}`,
              message:
                sched.customNote?.trim() ||
                `Hola,\n\nSe entrega automáticamente el ${payload.title.toLowerCase()} programado (${describeScheduleCadence(
                  sched
                )}) correspondiente al periodo "${payload.periodLabel}".\n\nSaludos,\n${senderName}`,
              reportTitle: payload.title,
              periodLabel: payload.periodLabel,
              filterLabel: payload.filterLabel,
              senderName,
              senderEmail: user.email || "",
              metrics: payload.metrics,
              attachments: payload.attachments,
            }),
          });

          const nextRun = computeNextRunAt(
            { ...sched, lastSentAt: now },
            new Date(now + 1000)
          );
          updatedList = updatedList.map((item) =>
            item.id === sched.id
              ? {
                  ...item,
                  lastSentAt: now,
                  nextRunAt: nextRun,
                  updatedAt: now,
                }
              : item
          );
          changed = true;

          toast({
            title: "Envío programado procesado",
            description: `Se procesó el envío automático de ${payload.title}. Próximo envío: ${formatNextRunLabel(
              nextRun
            )}.`,
          });
        } catch (err) {
          console.error("Error procesando envío programado:", err);
        } finally {
          dispatchingIdsRef.current.delete(sched.id);
        }
      }

      if (changed) {
        await saveSchedulesToFirestore(updatedList);
      }
    };

    const timer = setInterval(checkAndDispatchDueSchedules, 45_000);
    const initialTimeout = setTimeout(checkAndDispatchDueSchedules, 3_500);
    return () => {
      clearInterval(timer);
      clearTimeout(initialTimeout);
    };
  }, [
    user,
    userProfile,
    isLoading,
    allSchedules,
    visibleQuotes,
    unifiedCompras,
    isAdmin,
    currentUserDirectoryEntry,
    usersDirectory,
    saveSchedulesToFirestore,
    toast,
  ]);

  const hasActiveFilters = Boolean(
    selectedClient ||
      selectedSupplier ||
      quoteStatusFilter !== "ALL" ||
      !date?.from
  );

  const handleClearFilters = () => {
    setDate({ from: startOfMonth(new Date()), to: endOfMonth(new Date()) });
    setSelectedClient(null);
    setSelectedSupplier(null);
    setQuoteStatusFilter("ALL");
  };

  // Datos calculados de cada pestaña con el mismo rango y filtros
  const ventasData = useMemo(
    () => buildVentasReportData(visibleQuotes, date, selectedClient),
    [visibleQuotes, date, selectedClient]
  );

  const comprasData = useMemo(
    () => buildComprasReportData(unifiedCompras, date, selectedSupplier),
    [unifiedCompras, date, selectedSupplier]
  );

  const cotizacionesData = useMemo(
    () =>
      buildCotizacionesReportData(
        visibleQuotes,
        isAdmin,
        date,
        selectedClient,
        quoteStatusFilter
      ),
    [visibleQuotes, isAdmin, date, selectedClient, quoteStatusFilter]
  );

  // Generación activa según la pestaña seleccionada
  const getCurrentPdf = () => {
    if (activeTab === "sales") {
      return generateVentasPDFDoc(visibleQuotes, date, selectedClient);
    }
    if (activeTab === "purchases") {
      return generateComprasPDFDoc(unifiedCompras, date, selectedSupplier);
    }
    return generateCotizacionesPDFDoc(
      visibleQuotes,
      isAdmin,
      date,
      selectedClient,
      quoteStatusFilter
    );
  };

  const handleDownloadPDF = () => {
    const { doc: pdfDoc, fileName } = getCurrentPdf();
    pdfDoc.save(fileName);
  };

  const handleDownloadExcel = () => {
    if (activeTab === "sales") {
      const { workbook, fileName } = buildVentasWorkbook(
        visibleQuotes,
        date,
        selectedClient
      );
      XLSX.writeFile(workbook, fileName);
      return;
    }
    if (activeTab === "purchases") {
      const { workbook, fileName } = buildComprasWorkbook(
        unifiedCompras,
        date,
        selectedSupplier
      );
      XLSX.writeFile(workbook, fileName);
      return;
    }
    downloadQuotesReportExcel(visibleQuotes, isAdmin, date, selectedClient, {
      statusFilter: quoteStatusFilter,
      currentUserUid: user?.uid,
      currentUserProfile: currentUserDirectoryEntry,
      usersDirectory: isAdmin ? usersDirectory : undefined,
    });
  };

  if (isLoading || authLoading) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  const currentTabName =
    activeTab === "sales"
      ? "Ventas"
      : activeTab === "purchases"
      ? "Compras"
      : "Cotizaciones";

  const currentPreviewTitle =
    activeTab === "sales"
      ? "Vista Previa — Reporte de Ventas"
      : activeTab === "purchases"
      ? "Vista Previa — Reporte de Compras"
      : isAdmin
      ? "Vista Previa — Reporte General de Cotizaciones"
      : "Vista Previa — Reporte de Mis Cotizaciones";

  const activeRecordsCount =
    activeTab === "sales"
      ? ventasData.paid.length
      : activeTab === "purchases"
      ? comprasData.filteredItems.length
      : cotizacionesData.filtered.length;

  const nextScheduledForActiveTab =
    activeTabEnabledSchedules.length > 0
      ? [...activeTabEnabledSchedules].sort((a, b) => a.nextRunAt - b.nextRunAt)[0]
      : null;

  return (
    <div className="flex flex-col gap-6 text-left">
      {/* Encabezado Superior Unificado para las 3 Pestañas */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-left">
        <div className="flex items-center gap-3">
          <AreaChart className="w-6 h-6" />
          <h1 className="text-2xl font-bold text-left">Reportes</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de Rango de Fechas con Atajos Rápidos (idéntico en las 3 pestañas) */}
          <Popover open={isDatePopoverOpen} onOpenChange={setIsDatePopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                id="date"
                variant="outline"
                className={cn(
                  "w-[280px] sm:w-[300px] justify-start text-left font-normal",
                  !date?.from && "text-primary font-medium"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                <span className="truncate">{formatRangeLabel(date)}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 text-left" align="end">
              <DatePresetsBar
                onSelectRange={(r) => {
                  setDate(r);
                  setIsDatePopoverOpen(false);
                }}
              />
              <Calendar
                initialFocus
                mode="range"
                defaultMonth={date?.from}
                selected={date}
                onSelect={setDate}
                numberOfMonths={1}
                locale={es}
              />
            </PopoverContent>
          </Popover>

          {/* Filtro por Cliente (en Ventas y en Cotizaciones) */}
          {(activeTab === "sales" || activeTab === "quotes") && (
            <Popover open={isClientPopoverOpen} onOpenChange={setIsClientPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-[260px] sm:w-[280px] justify-start text-left font-normal"
                >
                  <span className="truncate">
                    {selectedClient || "Filtrar por cliente..."}
                  </span>
                  <ChevronsUpDown className="ml-auto h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[280px] p-0 text-left" align="start">
                <Command>
                  <CommandInput placeholder="Buscar cliente..." />
                  <CommandList>
                    <CommandEmpty>No se encontraron clientes.</CommandEmpty>
                    <CommandGroup>
                      <CommandItem
                        value="all"
                        onSelect={() => {
                          setSelectedClient(null);
                          setIsClientPopoverOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            !selectedClient ? "opacity-100" : "opacity-0"
                          )}
                        />
                        Todos los clientes
                      </CommandItem>
                      {clientOptions.map((client) => (
                        <CommandItem
                          key={client.id}
                          value={client.name}
                          onSelect={() => {
                            setSelectedClient(client.name);
                            setIsClientPopoverOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              selectedClient === client.name
                                ? "opacity-100"
                                : "opacity-0"
                            )}
                          />
                          {client.name}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          )}

          {/* Filtro opcional de Estado en Cotizaciones */}
          {activeTab === "quotes" && (
            <Select value={quoteStatusFilter} onValueChange={setQuoteStatusFilter}>
              <SelectTrigger className="w-[175px] font-normal text-left">
                <SelectValue placeholder="Estado..." />
              </SelectTrigger>
              <SelectContent className="text-left">
                <SelectItem value="ALL">Todos los estados</SelectItem>
                <SelectItem value="Borrador">Borrador</SelectItem>
                <SelectItem value="Enviada">Enviada</SelectItem>
                <SelectItem value="Aceptada">Aceptada</SelectItem>
                <SelectItem value="Pagada">Pagada</SelectItem>
                <SelectItem value="Rechazada">Rechazada</SelectItem>
              </SelectContent>
            </Select>
          )}

          {/* Filtro por Proveedor (en Compras) */}
          {activeTab === "purchases" && (
            <Popover
              open={isSupplierPopoverOpen}
              onOpenChange={setIsSupplierPopoverOpen}
            >
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-[260px] sm:w-[280px] justify-start text-left font-normal"
                >
                  <span className="truncate">
                    {selectedSupplier || "Filtrar por proveedor..."}
                  </span>
                  <ChevronsUpDown className="ml-auto h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[280px] p-0 text-left" align="start">
                <Command>
                  <CommandInput placeholder="Buscar proveedor..." />
                  <CommandList>
                    <CommandEmpty>No se encontraron proveedores.</CommandEmpty>
                    <CommandGroup>
                      <CommandItem
                        value="all"
                        onSelect={() => {
                          setSelectedSupplier(null);
                          setIsSupplierPopoverOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            !selectedSupplier ? "opacity-100" : "opacity-0"
                          )}
                        />
                        Todos los proveedores
                      </CommandItem>
                      {supplierOptions.map((supplier) => (
                        <CommandItem
                          key={supplier.id}
                          value={supplier.name}
                          onSelect={() => {
                            setSelectedSupplier(supplier.name);
                            setIsSupplierPopoverOpen(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              selectedSupplier === supplier.name
                                ? "opacity-100"
                                : "opacity-0"
                            )}
                          />
                          {supplier.name}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          )}

          {hasActiveFilters && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" onClick={handleClearFilters} size="icon">
                    <Eraser className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Restablecer filtros al mes actual</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </div>

      {/* Pestañas con Diseño 100% Idéntico (4 Tarjetas KPI + Misma Barra de Acciones) */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as ReportType)}
      >
        <TabsList>
          <TabsTrigger value="sales">Ventas</TabsTrigger>
          <TabsTrigger value="purchases">Compras</TabsTrigger>
          <TabsTrigger value="quotes">Cotizaciones</TabsTrigger>
        </TabsList>

        {/* PESTAÑA 1: VENTAS */}
        <TabsContent value="sales" className="mt-4">
          <div className="grid gap-6">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatCard
                title="Ingresos Totales"
                value={`$${ventasData.totalIncome.toLocaleString("es-MX")}`}
                icon={<DollarSign className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Cotizaciones Aceptadas"
                value={`${ventasData.acceptedCount}`}
                icon={<FileText className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Cotizaciones Pagadas"
                value={`${ventasData.paidCount}`}
                icon={<CheckCircle2 className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Cotizaciones Rechazadas"
                value={`${ventasData.rejectedCount}`}
                icon={<FileText className="h-4 w-4 text-muted-foreground" />}
              />
            </div>
          </div>
        </TabsContent>

        {/* PESTAÑA 2: COMPRAS (4 Tarjetas idénticas en proporción a Ventas) */}
        <TabsContent value="purchases" className="mt-4">
          <div className="grid gap-6">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatCard
                title="Gasto Total"
                value={`$${comprasData.totalSpending.toLocaleString("es-MX", {
                  maximumFractionDigits: 0,
                })}`}
                icon={<ShoppingCart className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Solicitudes / Órdenes"
                value={`${comprasData.poCount}`}
                icon={<FileText className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="En Proceso / Autorizadas"
                value={`${comprasData.inProcessCount}`}
                icon={<Clock className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Recibidas / Entregadas"
                value={`${comprasData.receivedCount}`}
                icon={<CheckCircle2 className="h-4 w-4 text-muted-foreground" />}
              />
            </div>
          </div>
        </TabsContent>

        {/* PESTAÑA 3: COTIZACIONES (4 Tarjetas idénticas en proporción a Ventas) */}
        <TabsContent value="quotes" className="mt-4">
          <div className="grid gap-6">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatCard
                title={isAdmin ? "Total de Cotizaciones" : "Mis Cotizaciones"}
                value={`${cotizacionesData.filtered.length}`}
                icon={<FileText className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Monto Total Cotizado"
                value={`$${cotizacionesData.totalQuoted.toLocaleString("es-MX", {
                  maximumFractionDigits: 0,
                })}`}
                icon={<DollarSign className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Borrador / Enviadas"
                value={`${cotizacionesData.openCount}`}
                icon={<Clock className="h-4 w-4 text-muted-foreground" />}
              />
              <StatCard
                title="Aceptadas / Pagadas"
                value={`${cotizacionesData.closedWonCount}`}
                icon={<CheckCircle2 className="h-4 w-4 text-muted-foreground" />}
              />
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Indicador de programación activa exclusiva para la pestaña actual */}
      {nextScheduledForActiveTab && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-left">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-4 w-4 text-primary shrink-0" />
            <span>
              <strong>
                Envío automático de {currentTabName} activo (
                {activeTabEnabledSchedules.length}):
              </strong>{" "}
              {describeScheduleCadence(nextScheduledForActiveTab)} · Próximo envío:{" "}
              <span className="font-medium text-foreground">
                {formatNextRunLabel(nextScheduledForActiveTab.nextRunAt)}
              </span>
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs shrink-0 self-start sm:self-center"
            onClick={() => {
              setEmailModalInitialMode("schedule");
              setIsEmailModalOpen(true);
            }}
          >
            Configurar programación
          </Button>
        </div>
      )}

      {/* Barra Inferior Unificada de Acciones para las 3 Pestañas */}
      <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowTablePreview((prev) => !prev)}
          className="text-muted-foreground hover:text-foreground gap-1.5"
        >
          {showTablePreview ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
          {showTablePreview
            ? "Ocultar desglose en pantalla"
            : `Ver desglose en pantalla (${activeRecordsCount})`}
        </Button>

        <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsPdfPreviewOpen(true)}
          >
            <Eye className="mr-2 h-4 w-4" />
            Vista Previa PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setEmailModalInitialMode("now");
              setIsEmailModalOpen(true);
            }}
          >
            <Mail className="mr-2 h-4 w-4" />
            Enviar / Programar {currentTabName}
            {activeTabEnabledSchedules.length > 0 && (
              <Badge variant="secondary" className="ml-2 px-1.5 py-0 text-[10px]">
                {activeTabEnabledSchedules.length}
              </Badge>
            )}
          </Button>
          <Button type="button" variant="outline" onClick={handleDownloadPDF}>
            <Download className="mr-2 h-4 w-4" />
            Descargar PDF
          </Button>
          <Button type="button" onClick={handleDownloadExcel}>
            <Download className="mr-2 h-4 w-4" />
            Descargar Excel
          </Button>
        </div>
      </div>

      {/* Tabla Desplegable Opcional para revisar los registros antes de exportar o enviar */}
      {showTablePreview && (
        <Card className="overflow-hidden text-left">
          <div className="max-h-[380px] overflow-auto">
            {activeTab === "purchases" ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Folio</TableHead>
                    <TableHead>Proveedor</TableHead>
                    <TableHead>Área / Proyecto</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Total (c/IVA)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {comprasData.filteredItems.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-muted-foreground"
                      >
                        No hay solicitudes ni órdenes de compra en el periodo
                        seleccionado.
                      </TableCell>
                    </TableRow>
                  ) : (
                    comprasData.filteredItems.slice(0, 100).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                          {item.folio}
                        </TableCell>
                        <TableCell>{item.supplierName}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">
                          {item.areaOrProject}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {formatRecordDate(item.dateStr)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant="outline">{item.statusLabel}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                          $
                          {(item.total || 0).toLocaleString("es-MX", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Folio</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Total (c/IVA)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(activeTab === "sales"
                    ? ventasData.paid
                    : cotizacionesData.filtered
                  ).length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center py-8 text-muted-foreground"
                      >
                        No hay registros para el periodo y filtros seleccionados.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (activeTab === "sales"
                      ? ventasData.paid
                      : cotizacionesData.filtered
                    )
                      .slice(0, 100)
                      .map((q) => {
                        const sub = q.subtotal ?? computeItemsSubtotal(q.items || []);
                        const tot = q.total ?? sub * (1 + (q.iva ?? 16) / 100);
                        return (
                          <TableRow key={q.id}>
                            <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                              {q.quoteNumber}
                            </TableCell>
                            <TableCell>{q.clientName}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {formatRecordDate(q.date)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge variant="outline">{q.status}</Badge>
                            </TableCell>
                            <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                              $
                              {tot.toLocaleString("es-MX", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </TableCell>
                          </TableRow>
                        );
                      })
                  )}
                </TableBody>
              </Table>
            )}
          </div>
        </Card>
      )}

      {/* Diálogo de Vista Previa PDF en Vivo */}
      <PdfPreviewDialog
        isOpen={isPdfPreviewOpen}
        onOpenChange={setIsPdfPreviewOpen}
        title={currentPreviewTitle}
        fileName={getCurrentPdf().fileName}
        generateDoc={() => getCurrentPdf().doc}
      />

      {/* Diálogo de Envío Inmediato y Programación Recurrente (bloqueado estrictamente a la pestaña actual) */}
      <SendReportEmailDialog
        isOpen={isEmailModalOpen}
        onOpenChange={setIsEmailModalOpen}
        initialMode={emailModalInitialMode}
        lockedReportType={activeTab}
        initialRange={date}
        selectedClient={selectedClient}
        selectedSupplier={selectedSupplier}
        quoteStatusFilter={quoteStatusFilter}
        visibleQuotes={visibleQuotes}
        unifiedCompras={unifiedCompras}
        isAdmin={isAdmin}
        currentUserProfile={currentUserDirectoryEntry}
        usersDirectory={isAdmin ? usersDirectory : undefined}
        userEmail={user?.email || ""}
        userName={
          userProfile?.displayName ||
          userProfile?.name ||
          user?.email ||
          "Usuario LEBAREF"
        }
        userUid={user?.uid || "anon"}
        allSchedules={allSchedules}
        onSaveSchedules={saveSchedulesToFirestore}
        onSuccess={(msg) =>
          toast({
            title: "Operación exitosa",
            description: msg,
          })
        }
      />
    </div>
  );
}

// ─── Modal de Envío Inmediato y Programación Recurrente por Pestaña ──────────

interface SendReportEmailDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode: "now" | "schedule";
  lockedReportType: ReportType;
  initialRange?: DateRange;
  selectedClient: string | null;
  selectedSupplier: string | null;
  quoteStatusFilter: string;
  visibleQuotes: Quote[];
  unifiedCompras: CompraUnifiedRecord[];
  isAdmin: boolean;
  currentUserProfile: ReportUserDirectoryEntry | null;
  usersDirectory?: ReportUserDirectoryEntry[];
  userEmail: string;
  userName: string;
  userUid: string;
  allSchedules: ReportScheduleConfig[];
  onSaveSchedules: (nextList: ReportScheduleConfig[]) => Promise<void>;
  onSuccess: (msg: string) => void;
}

const FREQUENCY_CARDS: {
  id: ScheduleFrequency;
  label: string;
  hint: string;
}[] = [
  { id: "weekly", label: "Semanal", hint: "Elige día(s)" },
  { id: "biweekly", label: "Quincenal", hint: "Cada 15 días" },
  { id: "monthly", label: "Mensual", hint: "1 vez al mes" },
  { id: "quarterly", label: "Trimestral", hint: "Cada 3 meses" },
  { id: "custom", label: "Personalizado", hint: "A tu medida" },
];

const QUICK_TIMES = ["08:00", "09:00", "13:00", "18:00"];

function SendReportEmailDialog({
  isOpen,
  onOpenChange,
  initialMode,
  lockedReportType,
  initialRange,
  selectedClient,
  selectedSupplier,
  quoteStatusFilter,
  visibleQuotes,
  unifiedCompras,
  isAdmin,
  currentUserProfile,
  usersDirectory,
  userEmail,
  userName,
  userUid,
  allSchedules,
  onSaveSchedules,
  onSuccess,
}: SendReportEmailDialogProps) {
  const [deliveryMode, setDeliveryMode] = useState<"now" | "schedule">(initialMode);

  // Estado de "Enviar ahora"
  const [customRange, setCustomRange] = useState<DateRange | undefined>(initialRange);
  const [isRangeOpen, setIsRangeOpen] = useState(false);

  // Destinatarios (compartidos entre Enviar ahora y Programar envío)
  const [includeOwnEmail, setIncludeOwnEmail] = useState(true);
  const [ownEmailInput, setOwnEmailInput] = useState(userEmail);
  const [extraEmails, setExtraEmails] = useState<string[]>([]);
  const [newEmailDraft, setNewEmailDraft] = useState("");
  const [recentEmails, setRecentEmails] = useState<string[]>([]);

  // Adjuntos y textos
  const [attachPdf, setAttachPdf] = useState(true);
  const [attachExcel, setAttachExcel] = useState(true);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  // Estado moldeable de "Programar envío"
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<ScheduleFrequency>("weekly");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1]); // Lunes por defecto
  const [biweeklyMode, setBiweeklyMode] = useState<BiweeklyMode>("days_1_15");
  const [monthlyMode, setMonthlyMode] = useState<MonthlyMode>("day_1");
  const [quarterlyMode, setQuarterlyMode] = useState<QuarterlyMode>("first_day");
  const [dayOfMonth, setDayOfMonth] = useState<number>(1);
  const [customInterval, setCustomInterval] = useState<number>(2);
  const [customUnit, setCustomUnit] = useState<CustomUnit>("weeks");
  const [sendTime, setSendTime] = useState<string>("08:00");
  const [periodPreset, setPeriodPreset] =
    useState<SchedulePeriodPreset>("auto_period");
  const [scheduleNote, setScheduleNote] = useState<string>("");

  const [isSending, setIsSending] = useState(false);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [testingScheduleId, setTestingScheduleId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [fallbackMailLinks, setFallbackMailLinks] = useState<{
    previewUrl?: string | null;
    gmailUrl: string;
    mailtoUrl: string;
  } | null>(null);

  const storageKey = `lebaref_recent_report_emails_${userUid}`;

  // Solo las programaciones de la pestaña actual (Compras -> solo Compras, Ventas -> solo Ventas, etc.)
  const tabSchedules = useMemo(
    () => allSchedules.filter((s) => s.reportType === lockedReportType),
    [allSchedules, lockedReportType]
  );

  const lockedReportLabel =
    lockedReportType === "sales"
      ? "Reporte de Ventas"
      : lockedReportType === "purchases"
      ? "Reporte de Compras"
      : isAdmin
      ? "Reporte de Cotizaciones (Todas)"
      : "Reporte de Mis Cotizaciones";

  const activeFilterSummary =
    lockedReportType === "purchases"
      ? selectedSupplier
        ? `Proveedor filtrado: ${selectedSupplier}`
        : "Todos los proveedores"
      : selectedClient
      ? `Cliente filtrado: ${selectedClient}`
      : "Todos los clientes";

  useEffect(() => {
    if (!isOpen) return;
    setDeliveryMode(initialMode);
    setCustomRange(initialRange);
    setOwnEmailInput(userEmail);
    setIncludeOwnEmail(Boolean(userEmail));
    setEditingScheduleId(null);
    setErrorText(null);
    setFallbackMailLinks(null);

    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setRecentEmails(JSON.parse(saved));
    } catch {
      setRecentEmails([]);
    }
  }, [isOpen, initialMode, initialRange, userEmail, storageKey]);

  const effectivePreviewRange = useMemo(() => {
    if (deliveryMode === "now") return customRange;
    return resolveScheduleDateRange(
      { frequency, periodPreset, customInterval, customUnit },
      new Date()
    );
  }, [deliveryMode, customRange, frequency, periodPreset, customInterval, customUnit]);

  const reportMeta = useMemo(() => {
    const periodLabel = formatRangeLabel(effectivePreviewRange);
    if (lockedReportType === "sales") {
      const data = buildVentasReportData(
        visibleQuotes,
        effectivePreviewRange,
        selectedClient
      );
      return {
        title: "REPORTE DE VENTAS",
        periodLabel,
        filterLabel: selectedClient
          ? `Cliente: ${selectedClient}`
          : "Todos los clientes",
        metrics: data.metrics,
        defaultSubject: `Reporte de Ventas LEBAREF (${periodLabel})`,
      };
    }
    if (lockedReportType === "purchases") {
      const data = buildComprasReportData(
        unifiedCompras,
        effectivePreviewRange,
        selectedSupplier
      );
      return {
        title: "REPORTE DE COMPRAS",
        periodLabel,
        filterLabel: selectedSupplier
          ? `Proveedor: ${selectedSupplier}`
          : "Todos los proveedores",
        metrics: data.metrics,
        defaultSubject: `Reporte de Compras LEBAREF (${periodLabel})`,
      };
    }
    const data = buildCotizacionesReportData(
      visibleQuotes,
      isAdmin,
      effectivePreviewRange,
      selectedClient,
      quoteStatusFilter
    );
    const title = isAdmin
      ? "REPORTE GENERAL DE COTIZACIONES"
      : "REPORTE DE MIS COTIZACIONES";
    return {
      title,
      periodLabel,
      filterLabel: selectedClient
        ? `Cliente: ${selectedClient}`
        : "Todos los clientes",
      metrics: data.metrics,
      defaultSubject: `${
        isAdmin ? "Reporte de Cotizaciones" : "Mis Cotizaciones"
      } LEBAREF (${periodLabel})`,
    };
  }, [
    lockedReportType,
    effectivePreviewRange,
    visibleQuotes,
    unifiedCompras,
    selectedClient,
    selectedSupplier,
    quoteStatusFilter,
    isAdmin,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    setSubject(reportMeta.defaultSubject);
    setMessage(
      `Hola,\n\nComparto el ${reportMeta.title.toLowerCase()} correspondiente al periodo "${
        reportMeta.periodLabel
      }". Se adjunta el respaldo ejecutivo para su revisión.\n\nSaludos,\n${userName}`
    );
  }, [
    isOpen,
    reportMeta.defaultSubject,
    reportMeta.title,
    reportMeta.periodLabel,
    userName,
  ]);

  const draftSchedulePreview = useMemo(() => {
    const draft = {
      frequency,
      daysOfWeek,
      biweeklyMode,
      monthlyMode,
      quarterlyMode,
      dayOfMonth,
      customInterval,
      customUnit,
      sendTime,
      periodPreset,
      lastSentAt: null,
    };
    const nextRun = computeNextRunAt(draft, new Date());
    return {
      cadenceText: describeScheduleCadence(draft),
      periodText: describePeriodPreset(draft),
      nextRunLabel: formatNextRunLabel(nextRun),
      nextRunMs: nextRun,
    };
  }, [
    frequency,
    daysOfWeek,
    biweeklyMode,
    monthlyMode,
    quarterlyMode,
    dayOfMonth,
    customInterval,
    customUnit,
    sendTime,
    periodPreset,
  ]);

  const toggleWeekday = (dayVal: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(dayVal)) {
        if (prev.length === 1) return prev; // mantener al menos 1 día seleccionado
        return prev.filter((d) => d !== dayVal);
      }
      return [...prev, dayVal];
    });
  };

  const handleAddExtraEmail = (rawValue?: string) => {
    setErrorText(null);
    const candidate = String(rawValue ?? newEmailDraft)
      .trim()
      .toLowerCase();
    if (!candidate) return;

    if (extraEmails.length >= 3) {
      setErrorText("Solo puedes agregar hasta 3 correos adicionales además del tuyo.");
      return;
    }
    if (!EMAIL_REGEX.test(candidate)) {
      setErrorText(`"${candidate}" no es un correo electrónico válido.`);
      return;
    }
    if (
      extraEmails.includes(candidate) ||
      (includeOwnEmail && ownEmailInput.trim().toLowerCase() === candidate)
    ) {
      setErrorText("Ese correo ya está en la lista de destinatarios.");
      return;
    }
    setExtraEmails((prev) => [...prev, candidate]);
    if (rawValue === undefined) setNewEmailDraft("");
  };

  const handleRemoveExtraEmail = (mail: string) => {
    setExtraEmails((prev) => prev.filter((e) => e !== mail));
  };

  const allRecipients = useMemo(() => {
    const list: string[] = [];
    if (includeOwnEmail && ownEmailInput.trim()) {
      list.push(ownEmailInput.trim().toLowerCase());
    }
    extraEmails.forEach((e) => {
      if (!list.includes(e)) list.push(e);
    });
    return list;
  }, [includeOwnEmail, ownEmailInput, extraEmails]);

  const saveRecentRecipients = (extras: string[]) => {
    if (extras.length === 0) return;
    try {
      const merged = Array.from(new Set([...extras, ...recentEmails])).slice(0, 6);
      localStorage.setItem(storageKey, JSON.stringify(merged));
      setRecentEmails(merged);
    } catch {}
  };

  const resolveValidatedRecipients = (): {
    ok: boolean;
    recipients: string[];
    finalExtras: string[];
  } => {
    let finalExtras = [...extraEmails];
    if (newEmailDraft.trim()) {
      const draft = newEmailDraft.trim().toLowerCase();
      if (!EMAIL_REGEX.test(draft)) {
        setErrorText(`"${draft}" no es un correo válido.`);
        return { ok: false, recipients: [], finalExtras };
      }
      if (finalExtras.length >= 3) {
        setErrorText("Máximo 3 correos adicionales permitidos.");
        return { ok: false, recipients: [], finalExtras };
      }
      if (!finalExtras.includes(draft)) finalExtras.push(draft);
      setExtraEmails(finalExtras);
      setNewEmailDraft("");
    }

    const recipients: string[] = [];
    if (includeOwnEmail && ownEmailInput.trim()) {
      const own = ownEmailInput.trim().toLowerCase();
      if (!EMAIL_REGEX.test(own)) {
        setErrorText("Tu correo principal no tiene un formato válido.");
        return { ok: false, recipients: [], finalExtras };
      }
      recipients.push(own);
    }
    finalExtras.forEach((e) => {
      if (!recipients.includes(e)) recipients.push(e);
    });

    if (recipients.length === 0) {
      setErrorText("Selecciona tu correo o agrega al menos un destinatario.");
      return { ok: false, recipients: [], finalExtras };
    }
    if (recipients.length > 4) {
      setErrorText("Máximo 4 destinatarios en total (tu correo + 3 adicionales).");
      return { ok: false, recipients: [], finalExtras };
    }
    if (!attachPdf && !attachExcel) {
      setErrorText("Selecciona al menos un formato adjunto (PDF o Excel).");
      return { ok: false, recipients: [], finalExtras };
    }

    return { ok: true, recipients, finalExtras };
  };

  // 1. Envío inmediato ("Enviar ahora")
  const handleSendNow = async () => {
    setErrorText(null);
    setFallbackMailLinks(null);

    const check = resolveValidatedRecipients();
    if (!check.ok) return;

    setIsSending(true);
    try {
      const payload = buildEmailPayloadForReport({
        reportType: lockedReportType,
        range: customRange,
        selectedClient,
        selectedSupplier,
        quoteStatusFilter,
        visibleQuotes,
        unifiedCompras,
        isAdmin,
        attachPdf,
        attachExcel,
        currentUserUid: userUid,
        currentUserProfile,
        usersDirectory: isAdmin ? usersDirectory : undefined,
      });

      saveRecentRecipients(check.finalExtras);

      const resp = await fetch("/api/reports/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: check.recipients,
          subject: subject.trim() || payload.defaultSubject,
          message,
          reportTitle: payload.title,
          periodLabel: payload.periodLabel,
          filterLabel: payload.filterLabel,
          senderName: userName,
          senderEmail: userEmail,
          metrics: payload.metrics,
          attachments: payload.attachments,
        }),
      });

      const data = await resp.json();

      if (data.ok) {
        onSuccess(`Correo enviado con éxito a: ${check.recipients.join(", ")}`);
        onOpenChange(false);
        return;
      }

      if (data.mode === "unconfigured") {
        if (payload.generatedPdfDoc) {
          payload.generatedPdfDoc.doc.save(payload.generatedPdfDoc.fileName);
        }
        if (payload.generatedXlsxBytes) {
          triggerXlsxBytesDownload(
            payload.generatedXlsxBytes.bytes,
            payload.generatedXlsxBytes.fileName
          );
        } else if (payload.generatedWorkbook) {
          XLSX.writeFile(
            payload.generatedWorkbook.workbook,
            payload.generatedWorkbook.fileName
          );
        }

        const bodyLines = [
          message.trim(),
          "",
          `RESUMEN (${payload.title} — ${payload.periodLabel}):`,
          ...payload.metrics.map((m) => `• ${m.label}: ${m.value}`),
          "",
          "(Archivos generados y descargados listos para adjuntar).",
        ].join("\n");

        const toParam = check.recipients.join(",");
        const subjEncoded = encodeURIComponent(
          subject.trim() || payload.defaultSubject
        );
        const bodyEncoded = encodeURIComponent(bodyLines);

        setFallbackMailLinks({
          previewUrl: data.previewUrl || null,
          gmailUrl: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
            toParam
          )}&su=${subjEncoded}&body=${bodyEncoded}`,
          mailtoUrl: `mailto:${toParam}?subject=${subjEncoded}&body=${bodyEncoded}`,
        });
        onSuccess(
          data.previewUrl
            ? "Vista previa real del correo con sus reportes anexados lista para revisar."
            : "Se descargaron los archivos del periodo seleccionado; elige Gmail o tu correo para enviarlos."
        );
        return;
      }

      setErrorText(data.error || "Ocurrió un problema al enviar el reporte.");
    } catch (err: any) {
      setErrorText(err?.message || "No se pudo conectar con el servicio de correo.");
    } finally {
      setIsSending(false);
    }
  };

  // 2. Guardar o Actualizar Programación Recurrente ("Programar envío")
  const handleSaveSchedule = async () => {
    setErrorText(null);
    const check = resolveValidatedRecipients();
    if (!check.ok) return;

    setIsSavingSchedule(true);
    try {
      saveRecentRecipients(check.finalExtras);
      const now = Date.now();
      const nextRunAt = computeNextRunAt(
        {
          frequency,
          daysOfWeek,
          biweeklyMode,
          monthlyMode,
          quarterlyMode,
          dayOfMonth,
          customInterval,
          customUnit,
          sendTime,
          lastSentAt: null,
        },
        new Date()
      );

      const newConfig: ReportScheduleConfig = {
        id:
          editingScheduleId ||
          `sched_${lockedReportType}_${now}_${Math.random().toString(36).slice(2, 7)}`,
        reportType: lockedReportType,
        enabled: true,
        frequency,
        daysOfWeek: daysOfWeek.length > 0 ? daysOfWeek : [1],
        biweeklyMode,
        monthlyMode,
        quarterlyMode,
        dayOfMonth: Math.min(28, Math.max(1, Number(dayOfMonth) || 1)),
        customInterval: Math.max(1, Math.min(365, Number(customInterval) || 1)),
        customUnit,
        sendTime: sendTime || "08:00",
        periodPreset,
        recipients: check.recipients,
        attachPdf,
        attachExcel,
        customNote: scheduleNote.trim(),
        filterEntity:
          lockedReportType === "purchases" ? selectedSupplier : selectedClient,
        quoteStatusFilter:
          lockedReportType === "quotes" ? quoteStatusFilter : "ALL",
        nextRunAt,
        lastSentAt: editingScheduleId
          ? allSchedules.find((s) => s.id === editingScheduleId)?.lastSentAt ?? null
          : null,
        createdAt: editingScheduleId
          ? allSchedules.find((s) => s.id === editingScheduleId)?.createdAt ?? now
          : now,
        updatedAt: now,
      };

      const nextList = editingScheduleId
        ? allSchedules.map((s) => (s.id === editingScheduleId ? newConfig : s))
        : [...allSchedules, newConfig];

      await onSaveSchedules(nextList);
      setEditingScheduleId(null);
      onSuccess(
        `Programación guardada (${describeScheduleCadence(
          newConfig
        )}). Próximo envío: ${formatNextRunLabel(nextRunAt)}.`
      );
    } catch (err: any) {
      setErrorText(
        err?.message || "No se pudo guardar la programación en tu perfil."
      );
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleEditSchedule = (sched: ReportScheduleConfig) => {
    setEditingScheduleId(sched.id);
    setFrequency(sched.frequency);
    setDaysOfWeek(sched.daysOfWeek?.length ? sched.daysOfWeek : [1]);
    setBiweeklyMode(sched.biweeklyMode || "days_1_15");
    setMonthlyMode(sched.monthlyMode || "day_1");
    setQuarterlyMode(sched.quarterlyMode || "first_day");
    setDayOfMonth(sched.dayOfMonth || 1);
    setCustomInterval(sched.customInterval || 2);
    setCustomUnit(sched.customUnit || "weeks");
    setSendTime(sched.sendTime || "08:00");
    setPeriodPreset(sched.periodPreset || "auto_period");
    setAttachPdf(sched.attachPdf);
    setAttachExcel(sched.attachExcel);
    setScheduleNote(sched.customNote || "");

    const ownLower = userEmail.trim().toLowerCase();
    const hasOwn = ownLower && sched.recipients.includes(ownLower);
    setIncludeOwnEmail(Boolean(hasOwn));
    setOwnEmailInput(userEmail);
    setExtraEmails(
      sched.recipients.filter((r) => !ownLower || r !== ownLower).slice(0, 3)
    );
    setErrorText(null);
  };

  const handleToggleScheduleEnabled = async (
    sched: ReportScheduleConfig,
    enabled: boolean
  ) => {
    const now = Date.now();
    const nextRunAt = enabled
      ? computeNextRunAt({ ...sched, lastSentAt: null }, new Date())
      : sched.nextRunAt;
    const nextList = allSchedules.map((s) =>
      s.id === sched.id ? { ...s, enabled, nextRunAt, updatedAt: now } : s
    );
    await onSaveSchedules(nextList);
  };

  const handleDeleteSchedule = async (id: string) => {
    const nextList = allSchedules.filter((s) => s.id !== id);
    await onSaveSchedules(nextList);
    if (editingScheduleId === id) setEditingScheduleId(null);
    onSuccess("Programación eliminada.");
  };

  const handleRunScheduleTestNow = async (sched: ReportScheduleConfig) => {
    setErrorText(null);
    setFallbackMailLinks(null);
    setTestingScheduleId(sched.id);
    try {
      const dynamicRange = resolveScheduleDateRange(sched, new Date());
      const payload = buildEmailPayloadForReport({
        reportType: lockedReportType,
        range: dynamicRange,
        selectedClient:
          lockedReportType !== "purchases" ? sched.filterEntity : null,
        selectedSupplier:
          lockedReportType === "purchases" ? sched.filterEntity : null,
        quoteStatusFilter: sched.quoteStatusFilter || "ALL",
        visibleQuotes,
        unifiedCompras,
        isAdmin,
        attachPdf: sched.attachPdf,
        attachExcel: sched.attachExcel,
        currentUserUid: userUid,
        currentUserProfile,
        usersDirectory: isAdmin ? usersDirectory : undefined,
      });

      const resp = await fetch("/api/reports/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: sched.recipients,
          subject: `[Prueba de Programación] ${payload.defaultSubject}`,
          message:
            sched.customNote?.trim() ||
            `Hola,\n\nEste es un envío de prueba de tu programación (${describeScheduleCadence(
              sched
            )}) para el ${payload.title.toLowerCase()} del periodo "${
              payload.periodLabel
            }".\n\nSaludos,\n${userName}`,
          reportTitle: payload.title,
          periodLabel: payload.periodLabel,
          filterLabel: payload.filterLabel,
          senderName: userName,
          senderEmail: userEmail,
          metrics: payload.metrics,
          attachments: payload.attachments,
        }),
      });

      const data = await resp.json();
      if (data.ok) {
        onSuccess(
          `Prueba enviada con éxito a: ${sched.recipients.join(", ")}`
        );
      } else if (data.mode === "unconfigured") {
        if (payload.generatedPdfDoc) {
          payload.generatedPdfDoc.doc.save(payload.generatedPdfDoc.fileName);
        }
        if (payload.generatedXlsxBytes) {
          triggerXlsxBytesDownload(
            payload.generatedXlsxBytes.bytes,
            payload.generatedXlsxBytes.fileName
          );
        } else if (payload.generatedWorkbook) {
          XLSX.writeFile(
            payload.generatedWorkbook.workbook,
            payload.generatedWorkbook.fileName
          );
        }
        if (data.previewUrl) {
          setFallbackMailLinks({
            previewUrl: data.previewUrl,
            gmailUrl: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
              sched.recipients.join(",")
            )}&su=${encodeURIComponent(payload.defaultSubject)}`,
            mailtoUrl: `mailto:${sched.recipients.join(",")}?subject=${encodeURIComponent(
              payload.defaultSubject
            )}`,
          });
        }
        onSuccess(
          "Prueba generada con éxito (vista previa y archivos descargados listos)."
        );
      } else {
        setErrorText(data.error || "No se pudo ejecutar la prueba.");
      }
    } catch (err: any) {
      setErrorText(err?.message || "Error al probar el envío programado.");
    } finally {
      setTestingScheduleId(null);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[660px] max-h-[92vh] overflow-y-auto text-left">
        <DialogHeader className="text-left space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-left">
              <Mail className="h-5 w-5 text-primary shrink-0" />
              <span>{lockedReportLabel}</span>
            </DialogTitle>
            <Badge variant="secondary" className="gap-1 text-xs font-medium">
              <Lock className="h-3 w-3" />
              {activeFilterSummary}
            </Badge>
          </div>
          <DialogDescription className="text-left">
            Envía este reporte al instante o deja programado cada cuándo y a qué hora
            se enviará automáticamente a tu correo y hasta a{" "}
            <strong>3 destinatarios adicionales</strong>.
          </DialogDescription>
        </DialogHeader>

        {/* Selector de Modo: Enviar Ahora vs Programar Envío Recurrente */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1 text-left">
          <button
            type="button"
            onClick={() => {
              setDeliveryMode("now");
              setErrorText(null);
            }}
            className={cn(
              "flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-all",
              deliveryMode === "now"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Send className="h-4 w-4" />
            Enviar ahora
          </button>
          <button
            type="button"
            onClick={() => {
              setDeliveryMode("schedule");
              setErrorText(null);
            }}
            className={cn(
              "flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-all",
              deliveryMode === "schedule"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <CalendarClock className="h-4 w-4" />
            Programar envío
            {tabSchedules.length > 0 && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {tabSchedules.length}
              </Badge>
            )}
          </button>
        </div>

        <div className="grid gap-4 py-1 text-left">
          {deliveryMode === "now" ? (
            <>
              {/* MODO 1: ENVIAR AHORA — Fechas del reporte + KPIs en vivo */}
              <div className="space-y-1.5 text-left">
                <Label className="block text-left font-medium">
                  Fechas del reporte a enviar
                </Label>
                <Popover open={isRangeOpen} onOpenChange={setIsRangeOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-start text-left font-normal"
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {formatRangeLabel(customRange)}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 text-left" align="start">
                    <DatePresetsBar
                      onSelectRange={(r) => {
                        setCustomRange(r);
                        setIsRangeOpen(false);
                      }}
                    />
                    <Calendar
                      initialFocus
                      mode="range"
                      defaultMonth={customRange?.from}
                      selected={customRange}
                      onSelect={setCustomRange}
                      numberOfMonths={1}
                      locale={es}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Vista rápida de las 4 tarjetas KPI que viajarán en el correo */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-lg bg-muted/50 border text-left">
                {reportMeta.metrics.map((m) => (
                  <div key={m.label} className="space-y-0.5 text-left">
                    <div className="text-[11px] text-muted-foreground truncate text-left">
                      {m.label}
                    </div>
                    <div className="text-sm font-bold text-foreground text-left">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {/* MODO 2: PROGRAMAR ENVÍO RECURRENTE MOLDEABLE Y ENTENDIBLE */}
              <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5 text-left">
                <div className="flex items-center justify-between">
                  <Label className="block text-left font-semibold text-sm">
                    1. ¿Cada cuánto quieres que se envíe?
                  </Label>
                  {editingScheduleId && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => setEditingScheduleId(null)}
                    >
                      Cancelar edición
                    </Button>
                  )}
                </div>

                {/* Botones de frecuencia claros */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {FREQUENCY_CARDS.map((item) => {
                    const active = frequency === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setFrequency(item.id)}
                        className={cn(
                          "flex flex-col items-start rounded-md border p-2 text-left transition-all",
                          active
                            ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary"
                            : "bg-background hover:bg-muted/60 text-muted-foreground"
                        )}
                      >
                        <span className="text-xs font-semibold text-foreground">
                          {item.label}
                        </span>
                        <span className="text-[10px] leading-tight mt-0.5">
                          {item.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Controles moldeables según la frecuencia elegida */}
                {frequency === "weekly" && (
                  <div className="space-y-1.5 pt-1 text-left">
                    <Label className="block text-left text-xs text-muted-foreground">
                      Elige el día o los días de la semana:
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAY_OPTIONS.map((day) => {
                        const selected = daysOfWeek.includes(day.value);
                        return (
                          <button
                            key={day.value}
                            type="button"
                            onClick={() => toggleWeekday(day.value)}
                            className={cn(
                              "h-8 min-w-[44px] px-2.5 rounded-md border text-xs font-medium transition-colors",
                              selected
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background hover:bg-muted text-foreground"
                            )}
                          >
                            {day.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {frequency === "biweekly" && (
                  <div className="space-y-1.5 pt-1 text-left">
                    <Label className="block text-left text-xs text-muted-foreground">
                      ¿Qué días de la quincena prefieres?
                    </Label>
                    <Select
                      value={biweeklyMode}
                      onValueChange={(v) => setBiweeklyMode(v as BiweeklyMode)}
                    >
                      <SelectTrigger className="bg-background text-left">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="text-left">
                        <SelectItem value="days_1_15">
                          Días 1 y 15 de cada mes (estándar)
                        </SelectItem>
                        <SelectItem value="days_15_last">
                          Día 15 y último día de cada mes (cierres quincenales)
                        </SelectItem>
                        <SelectItem value="every_14_days">
                          Exactamente cada 14 días a partir de hoy
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {frequency === "monthly" && (
                  <div className="grid sm:grid-cols-3 gap-2 pt-1 text-left">
                    <div
                      className={cn(
                        "space-y-1.5",
                        monthlyMode === "custom_day"
                          ? "sm:col-span-2"
                          : "sm:col-span-3"
                      )}
                    >
                      <Label className="block text-left text-xs text-muted-foreground">
                        ¿Qué día del mes se enviará?
                      </Label>
                      <Select
                        value={monthlyMode}
                        onValueChange={(v) => setMonthlyMode(v as MonthlyMode)}
                      >
                        <SelectTrigger className="bg-background text-left">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="text-left">
                          <SelectItem value="day_1">
                            El día 1 de cada mes
                          </SelectItem>
                          <SelectItem value="day_15">
                            El día 15 de cada mes
                          </SelectItem>
                          <SelectItem value="last_day">
                            El último día de cada mes (28/30/31)
                          </SelectItem>
                          <SelectItem value="custom_day">
                            Elegir un día específico (del 1 al 28)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {monthlyMode === "custom_day" && (
                      <div className="space-y-1.5 text-left">
                        <Label className="block text-left text-xs text-muted-foreground">
                          Día (1 - 28)
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          max={28}
                          value={dayOfMonth}
                          onChange={(e) =>
                            setDayOfMonth(
                              Math.min(28, Math.max(1, Number(e.target.value) || 1))
                            )
                          }
                          className="bg-background"
                        />
                      </div>
                    )}
                  </div>
                )}

                {frequency === "quarterly" && (
                  <div className="grid sm:grid-cols-3 gap-2 pt-1 text-left">
                    <div
                      className={cn(
                        "space-y-1.5",
                        quarterlyMode === "custom_day"
                          ? "sm:col-span-2"
                          : "sm:col-span-3"
                      )}
                    >
                      <Label className="block text-left text-xs text-muted-foreground">
                        ¿Cuándo dentro de cada trimestre?
                      </Label>
                      <Select
                        value={quarterlyMode}
                        onValueChange={(v) => setQuarterlyMode(v as QuarterlyMode)}
                      >
                        <SelectTrigger className="bg-background text-left">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="text-left">
                          <SelectItem value="first_day">
                            Inicio de trimestre (1 Ene, 1 Abr, 1 Jul, 1 Oct)
                          </SelectItem>
                          <SelectItem value="last_day">
                            Cierre de trimestre (31 Mar, 30 Jun, 30 Sep, 31 Dic)
                          </SelectItem>
                          <SelectItem value="custom_day">
                            Día específico cada trimestre (Ene / Abr / Jul / Oct)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {quarterlyMode === "custom_day" && (
                      <div className="space-y-1.5 text-left">
                        <Label className="block text-left text-xs text-muted-foreground">
                          Día (1 - 28)
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          max={28}
                          value={dayOfMonth}
                          onChange={(e) =>
                            setDayOfMonth(
                              Math.min(28, Math.max(1, Number(e.target.value) || 1))
                            )
                          }
                          className="bg-background"
                        />
                      </div>
                    )}
                  </div>
                )}

                {frequency === "custom" && (
                  <div className="space-y-1.5 pt-1 text-left">
                    <Label className="block text-left text-xs text-muted-foreground">
                      Define tu propio intervalo a medida:
                    </Label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">Cada</span>
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={customInterval}
                        onChange={(e) =>
                          setCustomInterval(
                            Math.max(1, Math.min(365, Number(e.target.value) || 1))
                          )
                        }
                        className="w-20 bg-background"
                      />
                      <Select
                        value={customUnit}
                        onValueChange={(v) => setCustomUnit(v as CustomUnit)}
                      >
                        <SelectTrigger className="w-36 bg-background text-left">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="text-left">
                          <SelectItem value="days">días</SelectItem>
                          <SelectItem value="weeks">semanas</SelectItem>
                          <SelectItem value="months">meses</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {/* Hora de envío + Periodo dinámico */}
                <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t text-left">
                  <div className="space-y-1.5 text-left">
                    <Label className="block text-left text-xs font-medium">
                      2. ¿A qué hora se enviará?
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="time"
                        value={sendTime}
                        onChange={(e) => setSendTime(e.target.value || "08:00")}
                        className="w-32 bg-background"
                      />
                      <div className="flex flex-wrap gap-1">
                        {QUICK_TIMES.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSendTime(t)}
                            className={cn(
                              "px-2 py-1 rounded border text-[11px] transition-colors",
                              sendTime === t
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background hover:bg-muted text-muted-foreground"
                            )}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-left">
                    <Label className="block text-left text-xs font-medium">
                      3. ¿Qué fechas abarcará cada envío?
                    </Label>
                    <Select
                      value={periodPreset}
                      onValueChange={(v) =>
                        setPeriodPreset(v as SchedulePeriodPreset)
                      }
                    >
                      <SelectTrigger className="bg-background text-left">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="text-left">
                        <SelectItem value="auto_period">
                          Automático según frecuencia ({draftSchedulePreview.periodText})
                        </SelectItem>
                        <SelectItem value="current_month">
                          Acumulado del mes en curso
                        </SelectItem>
                        <SelectItem value="prev_month">
                          Mes anterior completo (cierre mensual)
                        </SelectItem>
                        <SelectItem value="current_year">
                          Acumulado del año en curso
                        </SelectItem>
                        <SelectItem value="all_history">
                          Todo el historial completo
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Resumen entendible en lenguaje natural */}
                <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs space-y-1 text-left">
                  <div className="font-semibold text-primary flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                    Resumen claro de cómo funcionará este envío:
                  </div>
                  <p className="text-foreground leading-relaxed text-left">
                    Se enviará el <strong>{lockedReportLabel}</strong> con frecuencia{" "}
                    <strong>{draftSchedulePreview.cadenceText.toLowerCase()}</strong>,
                    incluyendo los datos de{" "}
                    <strong>{draftSchedulePreview.periodText}</strong> a{" "}
                    <strong>
                      {allRecipients.length}{" "}
                      {allRecipients.length === 1 ? "destinatario" : "destinatarios"}
                    </strong>
                    .
                  </p>
                  <div className="text-[11px] text-muted-foreground pt-0.5 text-left">
                    Próximo envío programado:{" "}
                    <strong className="text-foreground">
                      {draftSchedulePreview.nextRunLabel}
                    </strong>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Bloque común de Destinatarios: Mi correo + hasta 3 adicionales */}
          <div className="space-y-2 rounded-lg border p-3 text-left">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="send-own-email"
                  checked={includeOwnEmail}
                  onCheckedChange={(v) => setIncludeOwnEmail(Boolean(v))}
                />
                <Label
                  htmlFor="send-own-email"
                  className="cursor-pointer font-medium text-left"
                >
                  Enviar a mi correo
                </Label>
              </div>
              <Badge variant="secondary" className="text-xs">
                {allRecipients.length} / 4 destinatarios totales
              </Badge>
            </div>
            {includeOwnEmail && (
              <Input
                type="email"
                value={ownEmailInput}
                onChange={(e) => setOwnEmailInput(e.target.value)}
                placeholder="tu.correo@lebaref.com"
                className="h-9"
                style={{ textTransform: "none" }}
              />
            )}

            {/* Hasta 3 destinatarios adicionales */}
            <div className="pt-2 border-t mt-2 space-y-2 text-left">
              <div className="flex items-center justify-between">
                <Label className="block text-left text-xs text-muted-foreground">
                  Correos adicionales ({extraEmails.length} de 3 máx.)
                </Label>
              </div>

              <div className="flex gap-2">
                <Input
                  type="email"
                  placeholder={
                    extraEmails.length >= 3
                      ? "Límite de 3 correos adicionales alcanzado"
                      : "Agregar otro correo (ej. direccion@lebaref.com)"
                  }
                  value={newEmailDraft}
                  disabled={extraEmails.length >= 3}
                  onChange={(e) => setNewEmailDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      handleAddExtraEmail();
                    }
                  }}
                  className="h-9"
                  style={{ textTransform: "none" }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={extraEmails.length >= 3 || !newEmailDraft.trim()}
                  onClick={() => handleAddExtraEmail()}
                  className="h-9 shrink-0"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Agregar
                </Button>
              </div>

              {extraEmails.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {extraEmails.map((mail) => (
                    <Badge
                      key={mail}
                      variant="default"
                      className="gap-1 pl-2.5 pr-1.5 py-1 font-normal"
                    >
                      {mail}
                      <button
                        type="button"
                        onClick={() => handleRemoveExtraEmail(mail)}
                        className="ml-1 rounded-full hover:bg-primary-foreground/20 p-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}

              {recentEmails.filter(
                (r) =>
                  !extraEmails.includes(r) &&
                  r !== ownEmailInput.trim().toLowerCase()
              ).length > 0 &&
                extraEmails.length < 3 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] text-muted-foreground">
                      Recientes:
                    </span>
                    {recentEmails
                      .filter(
                        (r) =>
                          !extraEmails.includes(r) &&
                          r !== ownEmailInput.trim().toLowerCase()
                      )
                      .slice(0, 4)
                      .map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => handleAddExtraEmail(r)}
                          className="text-[11px] px-2 py-0.5 rounded-full border bg-muted/40 hover:bg-muted transition-colors"
                        >
                          + {r}
                        </button>
                      ))}
                  </div>
                )}
            </div>
          </div>

          {/* Formatos Adjuntos */}
          <div className="flex flex-wrap items-center gap-5 rounded-lg border p-3 text-left">
            <span className="text-sm font-medium text-left">
              Archivos adjuntos:
            </span>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={attachPdf}
                onCheckedChange={(v) => setAttachPdf(Boolean(v))}
              />
              PDF Ejecutivo (.pdf)
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={attachExcel}
                onCheckedChange={(v) => setAttachExcel(Boolean(v))}
              />
              Excel Completo (.xlsx)
            </label>
          </div>

          {/* Asunto / Nota según el modo */}
          {deliveryMode === "now" ? (
            <>
              <div className="space-y-1.5 text-left">
                <Label className="block text-left">Asunto del correo</Label>
                <Input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  style={{ textTransform: "none" }}
                />
              </div>

              <div className="space-y-1.5 text-left">
                <Label className="block text-left">Mensaje personalizado</Label>
                <Textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  style={{ textTransform: "none" }}
                />
              </div>
            </>
          ) : (
            <div className="space-y-1.5 text-left">
              <Label className="block text-left">
                Nota fija opcional para cada envío programado
              </Label>
              <Textarea
                rows={2}
                placeholder="Opcional: agrega una nota o instrucción para quienes reciban este reporte periódico..."
                value={scheduleNote}
                onChange={(e) => setScheduleNote(e.target.value)}
                style={{ textTransform: "none" }}
              />
            </div>
          )}

          {/* Lista de programaciones guardadas de ESTA pestaña */}
          {deliveryMode === "schedule" && tabSchedules.length > 0 && (
            <div className="space-y-2 rounded-lg border p-3 text-left">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-left">
                Programaciones guardadas de {lockedReportLabel} ({tabSchedules.length})
              </div>
              <div className="space-y-2">
                {tabSchedules.map((sched) => (
                  <div
                    key={sched.id}
                    className={cn(
                      "flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border p-2.5 text-xs",
                      sched.enabled ? "bg-background" : "bg-muted/40 opacity-75"
                    )}
                  >
                    <div className="space-y-0.5 text-left">
                      <div className="font-semibold text-foreground flex flex-wrap items-center gap-1.5">
                        <span>{describeScheduleCadence(sched)}</span>
                        <Badge
                          variant={sched.enabled ? "default" : "outline"}
                          className="text-[10px] px-1.5 py-0"
                        >
                          {sched.enabled ? "Activa" : "Pausada"}
                        </Badge>
                      </div>
                      <div className="text-muted-foreground text-[11px] text-left">
                        Corte: {describePeriodPreset(sched)} · Destinatarios:{" "}
                        {sched.recipients.join(", ")}
                      </div>
                      {sched.enabled && (
                        <div className="text-[11px] text-primary font-medium text-left">
                          Próximo envío: {formatNextRunLabel(sched.nextRunAt)}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Switch
                        checked={sched.enabled}
                        onCheckedChange={(val) =>
                          handleToggleScheduleEnabled(sched, val)
                        }
                      />
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              disabled={testingScheduleId === sched.id}
                              onClick={() => handleRunScheduleTestNow(sched)}
                            >
                              {testingScheduleId === sched.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Enviar prueba ahora</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>

                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => handleEditSchedule(sched)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Editar programación</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>

                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={() => handleDeleteSchedule(sched.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Eliminar programación</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {errorText && (
            <div className="text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-md px-3 py-2 text-left">
              {errorText}
            </div>
          )}

          {fallbackMailLinks && (
            <div className="rounded-lg border border-blue-300 bg-blue-50/80 dark:bg-blue-950/30 p-3 space-y-2.5 text-xs text-left">
              <p className="font-semibold text-blue-900 dark:text-blue-200 text-left">
                ¡Correo generado con éxito (con tus archivos PDF/Excel anexados) y
                respaldos descargados en tu equipo!
              </p>
              <div className="flex flex-wrap gap-2">
                {fallbackMailLinks.previewUrl && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      window.open(
                        fallbackMailLinks.previewUrl!,
                        "_blank",
                        "noopener,noreferrer"
                      )
                    }
                    className="gap-1.5"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Ver Correo Real con Adjuntos (Demo)
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={fallbackMailLinks.previewUrl ? "outline" : "default"}
                  onClick={() =>
                    window.open(
                      fallbackMailLinks.gmailUrl,
                      "_blank",
                      "noopener,noreferrer"
                    )
                  }
                  className="gap-1.5"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir en Gmail Web ({allRecipients.length} dest.)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    window.location.href = fallbackMailLinks.mailtoUrl;
                  }}
                  className="gap-1.5"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Abrir App de Correo
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground text-left">
                Para entrega directa por servidor SMTP corporativo (ej. Hostinger{" "}
                <code>smtp.hostinger.com</code> puerto <code>465</code>), configura en{" "}
                <code>.env.local</code> / Netlify: <code>SMTP_HOST</code>,{" "}
                <code>SMTP_PORT</code>, <code>SMTP_USER</code> y <code>SMTP_PASS</code>.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Cerrar
          </Button>
          {deliveryMode === "now" ? (
            <Button type="button" onClick={handleSendNow} disabled={isSending}>
              {isSending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Enviar Ahora ({allRecipients.length})
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleSaveSchedule}
              disabled={isSavingSchedule}
            >
              {isSavingSchedule ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CalendarClock className="mr-2 h-4 w-4" />
              )}
              {editingScheduleId
                ? "Actualizar Programación"
                : "Guardar Programación"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
