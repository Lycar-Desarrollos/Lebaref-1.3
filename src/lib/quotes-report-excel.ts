import * as XLSX from "xlsx";
import { format } from "date-fns";
import type { Quote } from "@/components/admin/quote-manager";

/**
 * Reporte general de cotizaciones en Excel.
 * Recibe las cotizaciones YA filtradas por permisos (admin: todas; usuario: solo las suyas).
 */
export function downloadQuotesReportExcel(quotes: Quote[], isAdmin: boolean) {
    const sorted = [...quotes].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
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
    XLSX.writeFile(workbook, `${prefix}_${format(new Date(), "yyyy-MM-dd")}.xlsx`);
}