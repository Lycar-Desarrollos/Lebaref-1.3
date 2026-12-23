import * as XLSX from "xlsx";
import { format } from "date-fns";
import type { Quote } from "@/components/admin/quote-manager";

export type QuotesReportRange = { from?: Date; to?: Date };

/** Cotizaciones cuya fecha cae dentro del rango (inclusive). Sin rango => todas. */
export function filterQuotesByRange(quotes: Quote[], range?: QuotesReportRange): Quote[] {
    if (!range?.from) return quotes;
    const from = new Date(range.from);
    from.setHours(0, 0, 0, 0);
    const to = new Date(range.to ?? range.from);
    to.setHours(23, 59, 59, 999);
    return quotes.filter(q => {
        if (!q.date) return false;
        const d = new Date(q.date.replace(/-/g, '/'));
        return d >= from && d <= to;
    });
}

/**
 * Reporte general de cotizaciones en Excel.
 * Recibe las cotizaciones YA filtradas por permisos (admin: todas; usuario: solo las suyas).
 * `range` es opcional: si se indica, solo se incluyen las cotizaciones de ese periodo.
 */
export function downloadQuotesReportExcel(quotes: Quote[], isAdmin: boolean, range?: QuotesReportRange) {
    const inRange = filterQuotesByRange(quotes, range);
    const sorted = [...inRange].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const fmtDate = (d?: string) => d ? new Date(d.replace(/-/g, '/')).toLocaleDateString('es-MX', { timeZone: 'UTC' }) : '';

    const dataToExport = sorted.map(q => ({
        'ID Cotización': q.quoteNumber,
        'Cliente': q.clientName,
        'Responsable': q.responsable || '',
        'Fecha': fmtDate(q.date),
        'Vigencia': fmtDate(q.expirationDate),
        'Estado': q.status,
        'Subtotal': q.subtotal ?? 0,
        'IVA': q.iva ?? 0,
        'Total': q.total ?? 0,
        'Pagado': q.paidAmount ?? 0,
        'Factura': q.invoiceNumber || '',
        'Descripción': q.shortDescription || '',
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, isAdmin ? "Todas las Cotizaciones" : "Mis Cotizaciones");
    const prefix = isAdmin ? 'Todas_las_Cotizaciones' : 'Mis_Cotizaciones';
    const rangePart = range?.from
        ? `_${format(range.from, "yyyy-MM-dd")}_a_${format(range.to ?? range.from, "yyyy-MM-dd")}`
        : `_${format(new Date(), "yyyy-MM-dd")}`;
    XLSX.writeFile(workbook, `${prefix}${rangePart}.xlsx`);
}