import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import type { Quote } from "@/components/admin/quote-manager";
import type { PurchaseOrder } from "@/components/admin/purchase-order-manager";
import { ESTATUS, type Solicitud } from "@/lib/solicitudes-tipos";
import { getAutoTableJustifyHooks } from "@/lib/pdf-text-utils";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import { computeItemsSubtotal } from "@/lib/quote-excel";
import {
  buildQuotesReportXlsxBytes,
  filterQuotesByRange,
  parseQuoteDate,
  type ReportUserDirectoryEntry,
} from "@/lib/quotes-report-excel";
import { compareLebarefFolios } from "@/lib/folio-utils";

export type ReportType = "sales" | "purchases" | "quotes";

export type MetricItem = {
  label: string;
  value: string;
};

export type CompraUnifiedRecord = {
  id: string;
  folio: string;
  sourceType: "Solicitud" | "Orden de Compra";
  supplierName: string;
  areaOrProject: string;
  dateStr: string;
  statusLabel: string;
  subtotal: number;
  total: number;
  isCancelled: boolean;
  isReceived: boolean;
  isInProcess: boolean;
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(buffer).toString("base64");
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function isDateInRange(dateStr?: string, range?: DateRange): boolean {
  if (!range?.from) return true;
  const parsed = parseQuoteDate(dateStr);
  if (!parsed) return false;
  const from = new Date(range.from);
  from.setHours(0, 0, 0, 0);
  const to = new Date(range.to ?? range.from);
  to.setHours(23, 59, 59, 999);
  return parsed >= from && parsed <= to;
}

export function formatRangeLabel(range?: DateRange): string {
  if (!range?.from) return "Todo el historial";
  if (!range.to) return format(range.from, "d 'de' LLL, y", { locale: es });
  return `${format(range.from, "d 'de' LLL, y", { locale: es })} - ${format(
    range.to,
    "d 'de' LLL, y",
    { locale: es }
  )}`;
}

export function formatRangeFilePart(range?: DateRange): string {
  if (!range?.from) return `Historial_Completo_${format(new Date(), "yyyy-MM-dd")}`;
  const to = range.to ?? range.from;
  return `${format(range.from, "yyyy-MM-dd")}_a_${format(to, "yyyy-MM-dd")}`;
}

export function formatRecordDate(dateStr?: string): string {
  const parsed = parseQuoteDate(dateStr);
  return parsed
    ? parsed.toLocaleDateString("es-MX", { timeZone: "UTC" })
    : dateStr || "—";
}

// ─── Unificador de Registros de Compras (Solicitudes v1 + Órdenes de Compra) ──

export function unifyComprasRecords(
  purchaseOrders: PurchaseOrder[],
  solicitudes: (Solicitud & { id?: string })[]
): CompraUnifiedRecord[] {
  const poItems: CompraUnifiedRecord[] = purchaseOrders.map((po) => {
    const isCancelled = String(po.status) === "Cancelada";
    const isReceived = po.status === "Recibida";
    const total = Number(po.total || 0);
    const subtotal =
      typeof po.subtotal === "number" ? po.subtotal : total > 0 ? total / 1.16 : 0;

    return {
      id: `po-${po.id}`,
      folio: po.purchaseOrderNumber || po.id,
      sourceType: "Orden de Compra",
      supplierName: po.supplierName?.trim() || "Por asignar",
      areaOrProject: "—",
      dateStr: po.date || "",
      statusLabel: po.status || "Enviada",
      subtotal,
      total,
      isCancelled,
      isReceived,
      isInProcess: !isCancelled && !isReceived,
    };
  });

  const solItems: CompraUnifiedRecord[] = solicitudes.map((s) => {
    const isCancelled = s.estatus === "CANCELADA" || s.estatus === "RECHAZADA";
    const isReceived = s.estatus === "LISTO_ALMACEN" || s.estatus === "ENTREGADA";
    const refSub = (s.partidas || []).reduce(
      (acc, p) =>
        acc + (Number(p.cantidad) || 0) * (Number(p.precioRefSinIva) || 0),
      0
    );
    const authMontoSinIva = Number(s.autorizacion?.monto || 0);
    const subtotal = authMontoSinIva > 0 ? authMontoSinIva : refSub;
    const total = subtotal * 1.16;
    const dateStr = s.creadaEn
      ? new Date(s.creadaEn).toISOString()
      : s.fechaRequerida || "";
    const folio = s.folioSistemaLocal
      ? `${s.folioWeb} (${s.folioSistemaLocal})`
      : s.folioWeb || s.id || "—";

    return {
      id: `sol-${s.folioWeb || s.id}`,
      folio,
      sourceType: "Solicitud",
      supplierName: s.autorizacion?.proveedor?.trim() || "Por asignar",
      areaOrProject: [s.area, s.proyecto].filter(Boolean).join(" · ") || "—",
      dateStr,
      statusLabel: ESTATUS[s.estatus]?.etiqueta || s.estatus,
      subtotal,
      total,
      isCancelled,
      isReceived,
      isInProcess: !isCancelled && !isReceived,
    };
  });

  return [...solItems, ...poItems].sort((a, b) => {
    const da = parseQuoteDate(a.dateStr)?.getTime() || 0;
    const dbTime = parseQuoteDate(b.dateStr)?.getTime() || 0;
    return dbTime - da;
  });
}

// ─── Plantilla PDF Corporativa Única (4 Tarjetas KPI + Tabla + Pie de Página) ─

export function renderUnifiedCorporateReportPDF({
  title,
  filterTitle,
  periodLabel,
  metrics,
  tableHead,
  tableRows,
  emptyMessage,
  rightAlignCols = [],
}: {
  title: string;
  filterTitle: string;
  periodLabel: string;
  metrics: MetricItem[];
  tableHead: string[];
  tableRows: (string | number)[][];
  emptyMessage: string;
  rightAlignCols?: number[];
}): jsPDF {
  const doc = new jsPDF({ compress: true });
  const justifyHooks = getAutoTableJustifyHooks(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  doc.addImage(LOGO_BASE64, "PNG", margin, 8, 32, 17.9, "lebaref_logo", "FAST");
  doc.setFont("helvetica", "bold").setFontSize(15).setTextColor(30, 62, 98);
  doc.text(title, pageWidth - margin, 14, { align: "right" });

  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90, 100, 115);
  doc.text(filterTitle.toUpperCase(), pageWidth - margin, 20, { align: "right" });
  doc.text(`PERIODO: ${periodLabel.toUpperCase()}`, pageWidth - margin, 25, {
    align: "right",
  });

  doc.setDrawColor(30, 62, 98).setLineWidth(0.6);
  doc.line(margin, 29, pageWidth - margin, 29);

  const cardTop = 34;
  const cardHeight = 20;
  const gap = 4;
  const count = Math.max(1, metrics.length);
  const cardWidth = (pageWidth - margin * 2 - gap * (count - 1)) / count;

  metrics.forEach((m, idx) => {
    const x = margin + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(215, 222, 232);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cardTop, cardWidth, cardHeight, 2, 2, "FD");

    doc.setFont("helvetica", "bold").setFontSize(7).setTextColor(100, 116, 139);
    doc.text(m.label.toUpperCase(), x + 3.5, cardTop + 6.5, {
      maxWidth: cardWidth - 7,
    });

    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(15, 23, 42);
    doc.text(String(m.value), x + 3.5, cardTop + 15, {
      maxWidth: cardWidth - 7,
    });
  });

  const tableStartY = cardTop + cardHeight + 7;

  if (tableRows.length > 0) {
    const colStyles: Record<number, any> = {
      0: { minCellWidth: 31 }, // Espacio garantizado para folios de 15 caracteres (ej. C03-100127-0036)
    };
    rightAlignCols.forEach((colIdx) => {
      colStyles[colIdx] = { ...(colStyles[colIdx] || {}), halign: "right" };
    });

    autoTable(doc, {
      startY: tableStartY,
      ...justifyHooks,
      head: [tableHead],
      body: tableRows,
      theme: "striped",
      headStyles: {
        fillColor: [30, 62, 98],
        textColor: 255,
        fontStyle: "bold",
        fontSize: 8,
      },
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
      },
      columnStyles: colStyles,
      margin: { left: margin, right: margin, bottom: 18 },
    });
  } else {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, tableStartY, pageWidth - margin * 2, 16, 2, 2, "FD");
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(100, 116, 139);
    doc.text(emptyMessage, pageWidth / 2, tableStartY + 9.5, { align: "center" });
  }

  const totalPages = (doc as any).internal.getNumberOfPages();
  const emittedAt = format(new Date(), "dd/MM/yyyy HH:mm");
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240).setLineWidth(0.3);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(120, 130, 145);
    doc.text(
      `LEBAREF · Reporte Ejecutivo Oficial · Emitido ${emittedAt}`,
      margin,
      pageHeight - 8.5
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 8.5, {
      align: "right",
    });
  }

  return doc;
}

// ─── Ventas ──────────────────────────────────────────────────────────────────

export function buildVentasReportData(
  allQuotes: Quote[],
  range?: DateRange,
  selectedClient?: string | null
) {
  let inRange = allQuotes.filter((q) => isDateInRange(q.date, range));
  if (selectedClient) {
    inRange = inRange.filter((q) => q.clientName === selectedClient);
  }
  const accepted = inRange.filter((q) => q.status === "Aceptada");
  const rejected = inRange.filter((q) => q.status === "Rechazada");
  const paid = inRange
    .filter((q) => q.status === "Pagada")
    .sort((a, b) => {
      const ta = parseQuoteDate(a.date)?.getTime() ?? 0;
      const tb = parseQuoteDate(b.date)?.getTime() ?? 0;
      if (tb !== ta) return tb - ta;
      return compareLebarefFolios(b.quoteNumber, a.quoteNumber);
    });
  const totalIncome = paid.reduce((sum, q) => sum + (q.total || 0), 0);

  const metrics: MetricItem[] = [
    {
      label: "Ingresos Totales",
      value: `$${totalIncome.toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    },
    { label: "Cotizaciones Aceptadas", value: `${accepted.length}` },
    { label: "Cotizaciones Pagadas", value: `${paid.length}` },
    { label: "Cotizaciones Rechazadas", value: `${rejected.length}` },
  ];

  return {
    inRange,
    paid,
    acceptedCount: accepted.length,
    rejectedCount: rejected.length,
    paidCount: paid.length,
    totalIncome,
    metrics,
  };
}

export function generateVentasPDFDoc(
  allQuotes: Quote[],
  range?: DateRange,
  selectedClient?: string | null
): { doc: jsPDF; fileName: string } {
  const { paid, metrics } = buildVentasReportData(allQuotes, range, selectedClient);
  const clientName = selectedClient || "Todos los clientes";
  const doc = renderUnifiedCorporateReportPDF({
    title: "REPORTE DE VENTAS",
    filterTitle: `CLIENTE: ${clientName}`,
    periodLabel: formatRangeLabel(range),
    metrics,
    tableHead: ["ID COTIZACIÓN", "CLIENTE", "FECHA", "ESTADO", "TOTAL (C/IVA)"],
    tableRows: paid.map((q) => [
      q.quoteNumber,
      q.clientName,
      formatRecordDate(q.date),
      q.status,
      `$${(q.total || 0).toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    ]),
    emptyMessage: "NO HAY COTIZACIONES PAGADAS PARA ESTE PERIODO Y CLIENTE.",
    rightAlignCols: [4],
  });

  const clientPart = selectedClient ? `${selectedClient.replace(/\s+/g, "_")}_` : "";
  const fileName = `Reporte_Ventas_${clientPart}${formatRangeFilePart(range)}.pdf`;
  return { doc, fileName };
}

export function buildVentasWorkbook(
  allQuotes: Quote[],
  range?: DateRange,
  selectedClient?: string | null
): { workbook: XLSX.WorkBook; fileName: string } {
  const { paid } = buildVentasReportData(allQuotes, range, selectedClient);
  const rows = paid.map((q) => ({
    "ID Cotización": q.quoteNumber,
    Cliente: q.clientName,
    Responsable: q.responsable || "",
    Fecha: formatRecordDate(q.date),
    Subtotal: q.subtotal ?? computeItemsSubtotal(q.items || []),
    Total: q.total || 0,
    Estado: q.status,
    Factura: q.invoiceNumber || "",
  }));

  const worksheet =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([
          [
            "ID Cotización",
            "Cliente",
            "Responsable",
            "Fecha",
            "Subtotal",
            "Total",
            "Estado",
            "Factura",
          ],
        ]);
  worksheet["!cols"] = [
    { wch: 18 },
    { wch: 30 },
    { wch: 24 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
    { wch: 14 },
    { wch: 16 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Reporte de Ventas");
  const clientPart = selectedClient ? `${selectedClient.replace(/\s+/g, "_")}_` : "";
  const fileName = `Reporte_Ventas_${clientPart}${formatRangeFilePart(range)}.xlsx`;
  return { workbook, fileName };
}

// ─── Compras ─────────────────────────────────────────────────────────────────

export function buildComprasReportData(
  unifiedCompras: CompraUnifiedRecord[],
  range?: DateRange,
  selectedSupplier?: string | null
) {
  let filteredItems = unifiedCompras.filter((item) =>
    isDateInRange(item.dateStr, range)
  );
  if (selectedSupplier) {
    filteredItems = filteredItems.filter(
      (item) => item.supplierName === selectedSupplier
    );
  }
  const activeNonCancelled = filteredItems.filter((item) => !item.isCancelled);
  const totalSpending = activeNonCancelled.reduce(
    (sum, item) => sum + (item.total || 0),
    0
  );
  const inProcessCount = filteredItems.filter((item) => item.isInProcess).length;
  const receivedCount = filteredItems.filter((item) => item.isReceived).length;

  const metrics: MetricItem[] = [
    {
      label: "Gasto Total",
      value: `$${totalSpending.toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    },
    { label: "Solicitudes / Órdenes", value: `${filteredItems.length}` },
    { label: "En Proceso / Autorizadas", value: `${inProcessCount}` },
    { label: "Recibidas / Entregadas", value: `${receivedCount}` },
  ];

  return {
    filteredItems,
    totalSpending,
    poCount: filteredItems.length,
    inProcessCount,
    receivedCount,
    metrics,
  };
}

export function generateComprasPDFDoc(
  unifiedCompras: CompraUnifiedRecord[],
  range?: DateRange,
  selectedSupplier?: string | null
): { doc: jsPDF; fileName: string } {
  const { filteredItems, metrics } = buildComprasReportData(
    unifiedCompras,
    range,
    selectedSupplier
  );
  const supplierName = selectedSupplier || "Todos los proveedores";
  const doc = renderUnifiedCorporateReportPDF({
    title: "REPORTE DE COMPRAS",
    filterTitle: `PROVEEDOR: ${supplierName}`,
    periodLabel: formatRangeLabel(range),
    metrics,
    tableHead: [
      "FOLIO",
      "PROVEEDOR",
      "ÁREA / PROYECTO",
      "FECHA",
      "ESTADO",
      "TOTAL (C/IVA)",
    ],
    tableRows: filteredItems.map((item) => [
      item.folio,
      item.supplierName,
      item.areaOrProject,
      formatRecordDate(item.dateStr),
      item.statusLabel,
      `$${(item.total || 0).toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    ]),
    emptyMessage: "NO HAY REGISTROS DE COMPRAS PARA ESTE PERIODO Y PROVEEDOR.",
    rightAlignCols: [5],
  });

  const supplierPart = selectedSupplier
    ? `${selectedSupplier.replace(/\s+/g, "_")}_`
    : "";
  const fileName = `Reporte_Compras_${supplierPart}${formatRangeFilePart(range)}.pdf`;
  return { doc, fileName };
}

export function buildComprasWorkbook(
  unifiedCompras: CompraUnifiedRecord[],
  range?: DateRange,
  selectedSupplier?: string | null
): { workbook: XLSX.WorkBook; fileName: string } {
  const { filteredItems } = buildComprasReportData(
    unifiedCompras,
    range,
    selectedSupplier
  );
  const rows = filteredItems.map((item) => ({
    Folio: item.folio,
    Tipo: item.sourceType,
    Proveedor: item.supplierName,
    "Área / Proyecto": item.areaOrProject,
    Fecha: formatRecordDate(item.dateStr),
    "Subtotal (s/IVA)": Number(item.subtotal.toFixed(2)),
    "Total (c/IVA)": Number(item.total.toFixed(2)),
    Estado: item.statusLabel,
  }));

  const worksheet =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([
          [
            "Folio",
            "Tipo",
            "Proveedor",
            "Área / Proyecto",
            "Fecha",
            "Subtotal (s/IVA)",
            "Total (c/IVA)",
            "Estado",
          ],
        ]);
  worksheet["!cols"] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 28 },
    { wch: 24 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Reporte de Compras");
  const supplierPart = selectedSupplier
    ? `${selectedSupplier.replace(/\s+/g, "_")}_`
    : "";
  const fileName = `Reporte_Compras_${supplierPart}${formatRangeFilePart(range)}.xlsx`;
  return { workbook, fileName };
}

// ─── Cotizaciones ────────────────────────────────────────────────────────────

export function buildCotizacionesReportData(
  visibleQuotes: Quote[],
  isAdmin: boolean,
  range?: DateRange,
  selectedClient?: string | null,
  statusFilter?: string
) {
  let filtered = filterQuotesByRange(visibleQuotes, range);
  if (selectedClient) {
    filtered = filtered.filter((q) => q.clientName === selectedClient);
  }
  if (statusFilter && statusFilter !== "ALL") {
    filtered = filtered.filter((q) => q.status === statusFilter);
  }
  filtered = [...filtered].sort((a, b) => {
    const ta = parseQuoteDate(a.date)?.getTime() ?? 0;
    const tb = parseQuoteDate(b.date)?.getTime() ?? 0;
    if (tb !== ta) return tb - ta;
    return compareLebarefFolios(b.quoteNumber, a.quoteNumber);
  });

  const totalQuoted = filtered.reduce((sum, q) => {
    const sub = q.subtotal ?? computeItemsSubtotal(q.items || []);
    const ivaPct = q.iva ?? 16;
    return sum + (q.total ?? sub * (1 + ivaPct / 100));
  }, 0);

  const openCount = filtered.filter(
    (q) => q.status === "Borrador" || q.status === "Enviada"
  ).length;
  const closedWonCount = filtered.filter(
    (q) => q.status === "Aceptada" || q.status === "Pagada"
  ).length;

  const metrics: MetricItem[] = [
    {
      label: isAdmin ? "Total de Cotizaciones" : "Mis Cotizaciones",
      value: `${filtered.length}`,
    },
    {
      label: "Monto Total Cotizado",
      value: `$${totalQuoted.toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    },
    { label: "Borrador / Enviadas", value: `${openCount}` },
    { label: "Aceptadas / Pagadas", value: `${closedWonCount}` },
  ];

  return {
    filtered,
    totalQuoted,
    openCount,
    closedWonCount,
    metrics,
  };
}

export function generateCotizacionesPDFDoc(
  visibleQuotes: Quote[],
  isAdmin: boolean,
  range?: DateRange,
  selectedClient?: string | null,
  statusFilter?: string
): { doc: jsPDF; fileName: string } {
  const { filtered, metrics } = buildCotizacionesReportData(
    visibleQuotes,
    isAdmin,
    range,
    selectedClient,
    statusFilter
  );

  const clientName = selectedClient || "Todos los clientes";
  const statusStr =
    statusFilter && statusFilter !== "ALL" ? ` · ESTADO: ${statusFilter}` : "";
  const sorted = [...filtered].sort((a, b) => {
    const ta = parseQuoteDate(a.date)?.getTime() ?? 0;
    const tb = parseQuoteDate(b.date)?.getTime() ?? 0;
    if (tb !== ta) return tb - ta;
    return compareLebarefFolios(b.quoteNumber, a.quoteNumber);
  });

  const doc = renderUnifiedCorporateReportPDF({
    title: isAdmin ? "REPORTE DE COTIZACIONES" : "REPORTE DE MIS COTIZACIONES",
    filterTitle: `CLIENTE: ${clientName}${statusStr}`,
    periodLabel: formatRangeLabel(range),
    metrics,
    tableHead: [
      "ID COTIZACIÓN",
      "CLIENTE",
      "FECHA",
      "ESTADO",
      "SUBTOTAL",
      "TOTAL (C/IVA)",
    ],
    tableRows: sorted.map((q) => {
      const sub = q.subtotal ?? computeItemsSubtotal(q.items || []);
      const tot = q.total ?? sub * (1 + (q.iva ?? 16) / 100);
      return [
        q.quoteNumber,
        q.clientName,
        formatRecordDate(q.date),
        q.status,
        `$${sub.toLocaleString("es-MX", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
        `$${tot.toLocaleString("es-MX", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
      ];
    }),
    emptyMessage: "NO HAY COTIZACIONES PARA ESTE PERIODO Y FILTRO.",
    rightAlignCols: [4, 5],
  });

  const prefix = isAdmin ? "Todas_las_Cotizaciones" : "Mis_Cotizaciones";
  const clientPart = selectedClient
    ? `_${selectedClient.replace(/\s+/g, "_")}`
    : "";
  const fileName = `${prefix}${clientPart}_${formatRangeFilePart(range)}.pdf`;
  return { doc, fileName };
}

// ─── Constructor Isomórfico de Payload de Correo (Navegador + Cron Servidor) ─

export function buildEmailPayloadForReport({
  reportType,
  range,
  selectedClient,
  selectedSupplier,
  quoteStatusFilter,
  visibleQuotes,
  unifiedCompras,
  isAdmin,
  attachPdf,
  attachExcel,
  currentUserUid,
  currentUserProfile,
  usersDirectory,
}: {
  reportType: ReportType;
  range?: DateRange;
  selectedClient?: string | null;
  selectedSupplier?: string | null;
  quoteStatusFilter?: string;
  visibleQuotes: Quote[];
  unifiedCompras: CompraUnifiedRecord[];
  isAdmin: boolean;
  attachPdf: boolean;
  attachExcel: boolean;
  currentUserUid?: string;
  currentUserProfile?: ReportUserDirectoryEntry | null;
  usersDirectory?: ReportUserDirectoryEntry[];
}) {
  const periodLabel = formatRangeLabel(range);

  let title = "REPORTE DE VENTAS";
  let filterLabel = "Todos los clientes";
  let metrics: MetricItem[] = [];
  let defaultSubject = `Reporte de Ventas LEBAREF (${periodLabel})`;

  if (reportType === "sales") {
    const data = buildVentasReportData(visibleQuotes, range, selectedClient);
    title = "REPORTE DE VENTAS";
    filterLabel = selectedClient
      ? `Cliente: ${selectedClient}`
      : "Todos los clientes";
    metrics = data.metrics;
    defaultSubject = `Reporte de Ventas LEBAREF (${periodLabel})`;
  } else if (reportType === "purchases") {
    const data = buildComprasReportData(unifiedCompras, range, selectedSupplier);
    title = "REPORTE DE COMPRAS";
    filterLabel = selectedSupplier
      ? `Proveedor: ${selectedSupplier}`
      : "Todos los proveedores";
    metrics = data.metrics;
    defaultSubject = `Reporte de Compras LEBAREF (${periodLabel})`;
  } else {
    const data = buildCotizacionesReportData(
      visibleQuotes,
      isAdmin,
      range,
      selectedClient,
      quoteStatusFilter
    );
    title = isAdmin
      ? "REPORTE GENERAL DE COTIZACIONES"
      : "REPORTE DE MIS COTIZACIONES";
    filterLabel = selectedClient
      ? `Cliente: ${selectedClient}`
      : "Todos los clientes";
    metrics = data.metrics;
    defaultSubject = `${
      isAdmin ? "Reporte de Cotizaciones" : "Mis Cotizaciones"
    } LEBAREF (${periodLabel})`;
  }

  const attachments: {
    filename: string;
    contentBase64: string;
    contentType: string;
  }[] = [];

  let generatedPdfDoc: { doc: jsPDF; fileName: string } | null = null;
  let generatedWorkbook: { workbook: XLSX.WorkBook; fileName: string } | null =
    null;
  let generatedXlsxBytes: { bytes: Uint8Array; fileName: string } | null = null;

  if (attachPdf) {
    generatedPdfDoc =
      reportType === "sales"
        ? generateVentasPDFDoc(visibleQuotes, range, selectedClient)
        : reportType === "purchases"
        ? generateComprasPDFDoc(unifiedCompras, range, selectedSupplier)
        : generateCotizacionesPDFDoc(
            visibleQuotes,
            isAdmin,
            range,
            selectedClient,
            quoteStatusFilter
          );
    const pdfArrayBuffer = generatedPdfDoc.doc.output("arraybuffer");
    attachments.push({
      filename: generatedPdfDoc.fileName,
      contentBase64: arrayBufferToBase64(pdfArrayBuffer),
      contentType: "application/pdf",
    });
  }

  if (attachExcel) {
    if (reportType === "sales") {
      generatedWorkbook = buildVentasWorkbook(
        visibleQuotes,
        range,
        selectedClient
      );
      const xlsxBase64 = XLSX.write(generatedWorkbook.workbook, {
        bookType: "xlsx",
        type: "base64",
      });
      attachments.push({
        filename: generatedWorkbook.fileName,
        contentBase64: xlsxBase64,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    } else if (reportType === "purchases") {
      generatedWorkbook = buildComprasWorkbook(
        unifiedCompras,
        range,
        selectedSupplier
      );
      const xlsxBase64 = XLSX.write(generatedWorkbook.workbook, {
        bookType: "xlsx",
        type: "base64",
      });
      attachments.push({
        filename: generatedWorkbook.fileName,
        contentBase64: xlsxBase64,
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    } else {
      const { bytes, fileName } = buildQuotesReportXlsxBytes(visibleQuotes, {
        isAdmin,
        range,
        selectedClient: selectedClient || null,
        statusFilter: quoteStatusFilter || "ALL",
        currentUserUid,
        currentUserProfile,
        usersDirectory: isAdmin ? usersDirectory : undefined,
      });
      generatedXlsxBytes = { bytes, fileName };
      const bufferCopy = bytes.slice().buffer;
      attachments.push({
        filename: fileName,
        contentBase64: arrayBufferToBase64(bufferCopy),
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    }
  }

  return {
    title,
    periodLabel,
    filterLabel,
    metrics,
    defaultSubject,
    attachments,
    generatedPdfDoc,
    generatedWorkbook,
    generatedXlsxBytes,
  };
}
