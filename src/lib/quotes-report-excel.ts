import * as XLSX from "xlsx";
import { format } from "date-fns";
import type { Quote } from "@/components/admin/quote-manager";
import { computeItemsSubtotal } from "@/lib/quote-excel";
import { compareLebarefFolios } from "@/lib/folio-utils";

export type QuotesReportRange = { from?: Date; to?: Date };

const PARTIDAS_HEADERS = ['ID Cotización', 'Cliente', 'No.', 'Tipo', 'Descripción', 'Unidad', 'Cantidad', 'Precio Unitario', 'Importe'];
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function parseQuoteDate(d?: string): Date | null {
    if (!d) return null;
    const parsed = d.includes('T') ? new Date(d) : new Date(d.replace(/-/g, '/'));
    return isNaN(parsed.getTime()) ? null : parsed;
}

/** Cotizaciones cuya fecha cae dentro del rango (inclusive). Sin rango => todas. */
export function filterQuotesByRange(quotes: Quote[], range?: QuotesReportRange): Quote[] {
    if (!range?.from) return quotes;
    const from = new Date(range.from);
    from.setHours(0, 0, 0, 0);
    const to = new Date(range.to ?? range.from);
    to.setHours(23, 59, 59, 999);
    return quotes.filter(q => {
        const d = parseQuoteDate(q.date);
        return d !== null && d >= from && d <= to;
    });
}

export function buildQuotesReportWorkbook(
    quotes: Quote[],
    isAdmin: boolean,
    range?: QuotesReportRange,
    selectedClient?: string | null
) {
    let inRange = filterQuotesByRange(quotes, range);
    if (selectedClient) {
        inRange = inRange.filter(q => q.clientName === selectedClient);
    }
    const sorted = [...inRange].sort((a, b) => {
        const ta = parseQuoteDate(a.date)?.getTime() ?? 0;
        const tb = parseQuoteDate(b.date)?.getTime() ?? 0;
        if (tb !== ta) return tb - ta;
        return compareLebarefFolios(b.quoteNumber, a.quoteNumber);
    });
    const fmtDate = (d?: string) => {
        const parsed = parseQuoteDate(d);
        return parsed ? parsed.toLocaleDateString('es-MX', { timeZone: 'UTC' }) : '';
    };

    const dataToExport = sorted.map(q => {
        const subtotal = q.subtotal ?? computeItemsSubtotal(q.items || []);
        const ivaPercentage = q.iva ?? 16;
        const ivaAmount = subtotal * (ivaPercentage / 100);
        const total = q.total ?? (subtotal + ivaAmount);
        return {
            'ID Cotización': q.quoteNumber,
            'Cliente': q.clientName,
            'Teléfono': q.clientPhone || '',
            'Correo': q.clientEmail || '',
            'RFC': q.rfc || '',
            'Dirección': q.clientAddress || '',
            'Responsable': q.responsable || '',
            'Fecha': fmtDate(q.date),
            'Vigencia': fmtDate(q.expirationDate),
            'Estado': q.status,
            'Subtotal': money(subtotal),
            'IVA (%)': ivaPercentage,
            'IVA': money(ivaAmount),
            'Total': money(total),
            'Pagado': money(q.paidAmount ?? 0),
            'Factura': q.invoiceNumber || '',
            'No. Partidas': (q.items || []).length,
            'Descripción': q.shortDescription || '',
        };
    });

    // Hoja 2: una fila por partida (y sub-partida) de cada cotización incluida en el reporte.
    const partidas: Record<string, string | number>[] = [];
    sorted.forEach(q => {
        (q.items || []).forEach((item, i) => {
            const subs = item.subItems || [];
            const num = String(i + 1);
            if (subs.length > 0) {
                const total = subs.reduce((s, sub) => s + (sub.quantity || 0) * (sub.price || 0), 0);
                partidas.push({ 'ID Cotización': q.quoteNumber, 'Cliente': q.clientName, 'No.': num, 'Tipo': 'Partida', 'Descripción': item.description || '', 'Unidad': '', 'Cantidad': '', 'Precio Unitario': '', 'Importe': money(total) });
                subs.forEach((sub, j) => {
                    partidas.push({ 'ID Cotización': q.quoteNumber, 'Cliente': q.clientName, 'No.': `${num}.${j + 1}`, 'Tipo': 'Sub-partida', 'Descripción': sub.description || '', 'Unidad': sub.unidad || 'PZA', 'Cantidad': sub.quantity || 0, 'Precio Unitario': sub.price || 0, 'Importe': money((sub.quantity || 0) * (sub.price || 0)) });
                });
            } else {
                partidas.push({ 'ID Cotización': q.quoteNumber, 'Cliente': q.clientName, 'No.': num, 'Tipo': 'Partida', 'Descripción': item.description || '', 'Unidad': item.unidad || 'PZA', 'Cantidad': item.quantity || 0, 'Precio Unitario': item.price || 0, 'Importe': money((item.quantity || 0) * (item.price || 0)) });
            }
        });
    });

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const partidasSheet = partidas.length > 0
        ? XLSX.utils.json_to_sheet(partidas)
        : XLSX.utils.aoa_to_sheet([PARTIDAS_HEADERS]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, isAdmin ? "Todas las Cotizaciones" : "Mis Cotizaciones");
    XLSX.utils.book_append_sheet(workbook, partidasSheet, "Partidas");

    const prefix = isAdmin ? 'Todas_las_Cotizaciones' : 'Mis_Cotizaciones';
    const clientPart = selectedClient ? `_${selectedClient.replace(/\s+/g, '_')}` : '';
    const rangePart = range?.from
        ? `_${format(range.from, "yyyy-MM-dd")}_a_${format(range.to ?? range.from, "yyyy-MM-dd")}`
        : `_Historial_Completo_${format(new Date(), "yyyy-MM-dd")}`;
    const fileName = `${prefix}${clientPart}${rangePart}.xlsx`;

    return { workbook, fileName };
}

/**
 * Reporte general de cotizaciones en Excel.
 * Recibe las cotizaciones YA filtradas por permisos (admin: todas; usuario: solo las suyas).
 * `range` es opcional: si se indica, solo se incluyen las cotizaciones de ese periodo.
 */
export function downloadQuotesReportExcel(
    quotes: Quote[],
    isAdmin: boolean,
    range?: QuotesReportRange,
    selectedClient?: string | null
) {
    const { workbook, fileName } = buildQuotesReportWorkbook(quotes, isAdmin, range, selectedClient);
    XLSX.writeFile(workbook, fileName);
}
