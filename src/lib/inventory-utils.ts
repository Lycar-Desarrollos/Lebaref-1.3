"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import QRCode from "qrcode";
import { collection, doc, runTransaction } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import { getAutoTableJustifyHooks } from "@/lib/pdf-text-utils";
import { construirUrlVerificacionFolio } from "@/lib/verificador-folios";

export type InventoryRole = "viewer" | "coordinator" | "manager";

export interface InventoryPermissions {
  role: InventoryRole;
  label: string;
  description: string;
  canViewCosts: boolean;
  canMoveStock: boolean; // Entradas, Salidas (Vales), Devoluciones
  canEditOperational: boolean; // Ubicación, almacén, stockMin/Max, proveedor, notas
  canCreateOrEditAll: boolean; // Alta y edición de todos los campos incluyendo precio/costo
  canAdjustPhysical: boolean; // Ajustes directos de conteo físico
  canDelete: boolean;
  canImportExcel: boolean;
  canExportExcel: boolean;
}

export function resolveInventoryPermissions(
  userData: Record<string, any> | null | undefined
): InventoryPermissions {
  const isAdmin = userData?.role === "admin";
  const perms: Record<string, boolean> = userData?.permissions || {};

  if (isAdmin || perms.spare_parts_manager) {
    return {
      role: "manager",
      label: isAdmin ? "Administrador (Control Total)" : "Encargado / Jefe de Almacén",
      description: "Control total: alta, edición, eliminación, costos, valuación, ajustes físicos, Excel y Vales PDF.",
      canViewCosts: true,
      canMoveStock: true,
      canEditOperational: true,
      canCreateOrEditAll: true,
      canAdjustPhysical: true,
      canDelete: true,
      canImportExcel: true,
      canExportExcel: true,
    };
  }

  if (perms.spare_parts_coordinator || (perms.spare_parts && !perms.spare_parts_viewer)) {
    return {
      role: "coordinator",
      label: "Coordinador de Almacén",
      description: "Registra Entradas, emite Vales de Salida PDF y Devoluciones, edita ubicaciones y stock mínimo/máximo (sin cambiar costos ni eliminar).",
      canViewCosts: false,
      canMoveStock: true,
      canEditOperational: true,
      canCreateOrEditAll: false,
      canAdjustPhysical: false,
      canDelete: false,
      canImportExcel: false,
      canExportExcel: true,
    };
  }

  // Sin permiso explícito de operación en Almacén (o Auxiliar / Encargado de Compras solo consultando Existencias)
  return {
    role: "viewer",
    label: "Solo Consulta en Almacén",
    description: "Consulta de existencias y ubicaciones. Para emitir Vales o mover stock, solicita el perfil de Coordinador o Encargado de Almacén en Control de Usuarios.",
    canViewCosts: false,
    canMoveStock: false,
    canEditOperational: false,
    canCreateOrEditAll: false,
    canAdjustPhysical: false,
    canDelete: false,
    canImportExcel: false,
    canExportExcel: true,
  };
}

export type MovementType = "SALIDA" | "ENTRADA" | "DEVOLUCION" | "AJUSTE";

export const MOVEMENT_META: Record<
  MovementType,
  {
    prefix: "VAL" | "ENT" | "DEV" | "AJU";
    label: string;
    docTitle: string;
    sign: 1 | -1 | 0;
    badgeClass: string;
  }
> = {
  SALIDA: {
    prefix: "VAL",
    label: "Salida (Vale de Almacén)",
    docTitle: "VALE DE SALIDA Y RESGUARDO DE ALMACÉN",
    sign: -1,
    badgeClass: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/50 dark:text-orange-300",
  },
  ENTRADA: {
    prefix: "ENT",
    label: "Entrada de Material",
    docTitle: "COMPROBANTE DE ENTRADA A ALMACÉN",
    sign: 1,
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  DEVOLUCION: {
    prefix: "DEV",
    label: "Devolución a Almacén",
    docTitle: "VALE DE DEVOLUCIÓN DE MATERIAL",
    sign: 1,
    badgeClass: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300",
  },
  AJUSTE: {
    prefix: "AJU",
    label: "Ajuste de Inventario Físico",
    docTitle: "ACTA DE AJUSTE DE INVENTARIO FÍSICO",
    sign: 0,
    badgeClass: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/50 dark:text-purple-300",
  },
};

export interface InventoryMovementItem {
  partId: string;
  sku: string;
  name: string;
  brand?: string;
  itemType?: string;
  serialOrLot?: string;
  unidad: string;
  warehouse?: string;
  location?: string;
  quantity: number; // En AJUSTE, cantidad nueva final o delta; guardamos stockBefore/stockAfter exactos
  stockBefore: number;
  stockAfter: number;
  unitCost: number;
  conversionNote?: string;
  lowStockAlert?: boolean;
}

export interface InventoryMovement {
  id: string;
  folio: string;
  type: MovementType;
  createdAt: number;
  userId: string;
  userName: string;
  userRoleLabel?: string;
  archiveLocation?: string;
  recipientName: string;
  projectOrOt: string;
  department: string;
  referenceDoc: string;
  notes: string;
  items: InventoryMovementItem[];
  totalCost: number;
}

export interface RegistrarMovimientoInput {
  type: MovementType;
  userId: string;
  userName: string;
  userRoleLabel: string;
  recipientName: string;
  projectOrOt: string;
  department: string;
  referenceDoc: string;
  notes: string;
  items: { partId: string; quantity: number; inputUnitMode?: "base" | "purchase" }[];
}

export async function registrarMovimientoInventario(
  input: RegistrarMovimientoInput
): Promise<InventoryMovement> {
  if (!input.items.length) {
    throw new Error("Agrega al menos un artículo al movimiento.");
  }
  const meta = MOVEMENT_META[input.type];
  const year = new Date().getFullYear();
  const counterId = `${meta.prefix}-${year}`;
  const counterRef = doc(db, "counters", counterId);

  return runTransaction(db, async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const nextNum = (counterSnap.exists() ? Number(counterSnap.data().ultimo || 0) : 0) + 1;
    const folio = `${meta.prefix}-${year}-${String(nextNum).padStart(4, "0")}`;

    // Leer todos los artículos primero (regla de transacciones Firestore)
    const partRefs = input.items.map((it) => doc(db, "spare_parts", it.partId));
    const partSnaps = await Promise.all(partRefs.map((ref) => tx.get(ref)));

    const processedItems: InventoryMovementItem[] = [];
    let totalCost = 0;

    for (let i = 0; i < input.items.length; i++) {
      const snap = partSnaps[i];
      if (!snap.exists()) {
        throw new Error("Uno de los artículos seleccionados ya no existe en el almacén.");
      }
      const data = snap.data();
      const stockBefore = Number(data.stock ?? 0);
      const stockMin = Number(data.stockMin ?? 0);
      const rawQty = Number(input.items[i].quantity);
      const purchaseUnit = String(data.purchaseUnit || "").trim();
      const convFactor = Math.max(1, Number(data.conversionFactor ?? 1));
      const usePurchaseUnit =
        input.type === "ENTRADA" && input.items[i].inputUnitMode === "purchase" && convFactor > 1;
      const qty = usePurchaseUnit ? rawQty * convFactor : rawQty;
      const baseUnit = String(data.unidad || "PZA");
      const conversionNote = usePurchaseUnit
        ? `${rawQty} ${purchaseUnit || "CAJA"} × ${convFactor} = ${qty} ${baseUnit}`
        : "";

      if (input.type !== "AJUSTE" && (!Number.isFinite(rawQty) || rawQty <= 0)) {
        throw new Error(`La cantidad para "${data.name}" debe ser mayor a 0.`);
      }
      if (input.type === "AJUSTE" && (!Number.isFinite(rawQty) || rawQty < 0)) {
        throw new Error(`El conteo físico para "${data.name}" no puede ser negativo.`);
      }

      let stockAfter = stockBefore;
      let effectiveQty = qty;

      if (input.type === "SALIDA") {
        if (qty > stockBefore) {
          throw new Error(
            `Stock insuficiente para "${data.name}" (Disponible: ${stockBefore}, Solicitado: ${qty}).`
          );
        }
        stockAfter = stockBefore - qty;
      } else if (input.type === "ENTRADA" || input.type === "DEVOLUCION") {
        stockAfter = stockBefore + qty;
      } else {
        // AJUSTE: qty representa el nuevo conteo físico real
        stockAfter = qty;
        effectiveQty = qty - stockBefore;
      }

      const unitCost = Number(data.price ?? 0);
      totalCost += Math.abs(effectiveQty) * unitCost;
      const lowStockAlert = input.type === "SALIDA" && stockAfter <= stockMin;

      tx.update(partRefs[i], {
        stock: stockAfter,
        lastMovementAt: Date.now(),
        lastMovementFolio: folio,
      });

      processedItems.push({
        partId: snap.id,
        sku: String(data.sku || ""),
        name: String(data.name || ""),
        brand: String(data.brand || ""),
        itemType: String(data.itemType || "Consumible / Refacción"),
        serialOrLot: String(data.serialOrLot || ""),
        unidad: baseUnit,
        warehouse: String(data.warehouse || "Almacén Central"),
        location: String(data.location || ""),
        quantity: effectiveQty,
        stockBefore,
        stockAfter,
        unitCost,
        ...(conversionNote ? { conversionNote } : {}),
        ...(lowStockAlert ? { lowStockAlert } : {}),
      });
    }

    const movRef = doc(collection(db, "inventory_movements"));
    const now = Date.now();
    const archiveLocation = `LEBAREF / Almacenes / Kardex y Vales / ${year} / ${folio}`;
    const movData: Omit<InventoryMovement, "id"> = {
      folio,
      type: input.type,
      createdAt: now,
      userId: input.userId,
      userName: input.userName,
      userRoleLabel: input.userRoleLabel,
      archiveLocation,
      recipientName: input.recipientName.trim(),
      projectOrOt: input.projectOrOt.trim(),
      department: input.department.trim(),
      referenceDoc: input.referenceDoc.trim(),
      notes: input.notes.trim(),
      items: processedItems,
      totalCost,
    };

    tx.set(movRef, movData);
    tx.set(counterRef, { ultimo: nextNum, ultimoFolio: folio }, { merge: true });

    return { id: movRef.id, ...movData };
  });
}

// ─── Generador PDF Oficial: Vale de Salida / Entrada / Devolución / Ajuste ───

const MARINO: [number, number, number] = [30, 62, 98];
const GRIS: [number, number, number] = [100, 116, 139];

const fFechaHora = new Intl.DateTimeFormat("es-MX", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export async function generarValeMovimientoPDFDoc(
  mov: InventoryMovement,
  showCosts = false
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "letter", compress: true });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const m = 14;
  const meta = MOVEMENT_META[mov.type];
  const justifyHooks = getAutoTableJustifyHooks(doc);

  // Logo corporativo
  try {
    if (LOGO_BASE64) {
      doc.addImage(LOGO_BASE64, "PNG", m, 8, 28, 16);
    }
  } catch {}

  // Título oficial
  doc.setFont("helvetica", "bold").setFontSize(12.5).setTextColor(...MARINO);
  doc.text(meta.docTitle, m + 32, 14);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...GRIS);
  doc.text("LEBAREF SERVICIO DE MANTENIMIENTO GENERAL S.A. DE C.V.", m + 32, 19);
  doc.text(`Emitido: ${fFechaHora.format(mov.createdAt)} · Control Interno de Almacén`, m + 32, 23.5);

  // Código QR del folio
  try {
    const qrDataUrl = await QRCode.toDataURL(
      construirUrlVerificacionFolio(mov.folio),
      { margin: 0, width: 140 }
    );
    doc.addImage(qrDataUrl, "PNG", ancho - m - 19, 7, 19, 19);
  } catch {}

  doc.setFont("courier", "bold").setFontSize(11).setTextColor(0);
  doc.text(mov.folio, ancho - m - 22, 15.5, { align: "right" });
  doc.setFont("helvetica", "bold").setFontSize(7.5).setTextColor(...GRIS);
  doc.text(meta.label.toUpperCase(), ancho - m - 22, 20.5, { align: "right" });

  doc.setDrawColor(...MARINO).setLineWidth(0.6).line(m, 27.5, ancho - m, 27.5);

  // Datos generales del movimiento (incluye perfil/rol y ubicación de archivo)
  const archivePath =
    mov.archiveLocation || `LEBAREF / Almacenes / Kardex y Vales / ${mov.folio}`;
  const infoRows: any[] = [
    [
      "Responsable Almacén:",
      `${mov.userName || "—"}${mov.userRoleLabel ? ` (${mov.userRoleLabel})` : ""}`,
      mov.type === "ENTRADA" ? "Entrega / Proveedor:" : "Recibe (Técnico / Ing.):",
      mov.recipientName || "—",
    ],
    [
      "Proyecto / Obra / OT:",
      mov.projectOrOt || "Almacén General",
      "Área / Departamento:",
      mov.department || "—",
    ],
    [
      "Documento Referencia:",
      mov.referenceDoc || "—",
      "Total Partidas:",
      `${mov.items.length} artículo(s)`,
    ],
    [
      "Ubicación del Archivo:",
      { content: archivePath, colSpan: 3 },
    ],
  ];

  if (mov.notes) {
    infoRows.push([
      "Observaciones / Motivo:",
      { content: mov.notes, colSpan: 3, styles: { halign: "justify" } },
    ]);
  }

  autoTable(doc, {
    startY: 31,
    ...justifyHooks,
    margin: { left: m, right: m },
    theme: "plain",
    styles: { fontSize: 8.2, cellPadding: 1.4 },
    columnStyles: {
      0: { fontStyle: "bold", textColor: GRIS, cellWidth: 37 },
      2: { fontStyle: "bold", textColor: GRIS, cellWidth: 38 },
    },
    body: infoRows,
  });

  // Tabla de artículos del vale (con Almacén + Ubicación exacta + Tipo/Serie)
  const headCols = showCosts
    ? [["#", "SKU", "Artículo / Tipo / Serie-Lote", "Almacén y Ubicación", "Cantidad", "Exist.", "Costo Unit.", "Importe"]]
    : [["#", "SKU", "Artículo / Tipo / Serie-Lote", "Almacén y Ubicación", "Unidad", "Cantidad", "Exist. Ant -> Nva"]];

  const bodyRows = mov.items.map((it, idx) => {
    const qtyDisplay =
      mov.type === "AJUSTE"
        ? `${it.quantity >= 0 ? "+" : ""}${it.quantity}`
        : `${it.quantity}`;
    const detalles = [
      it.itemType ? `Tipo: ${it.itemType}` : "",
      it.serialOrLot ? `Serie/Lote: ${it.serialOrLot}` : "",
      it.conversionNote ? `Conversión: ${it.conversionNote}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const desc = `${it.name}${it.brand ? ` (${it.brand})` : ""}${detalles ? `\n${detalles}` : ""}`;
    const ubicacionCompleta = [it.warehouse || "Almacén Central", it.location || "Sin anaquel"].join(" · ");
    if (showCosts) {
      return [
        String(idx + 1),
        it.sku || "—",
        { content: desc, styles: { halign: "justify" as const } },
        ubicacionCompleta,
        `${qtyDisplay} ${it.unidad}`,
        `${it.stockBefore}->${it.stockAfter}`,
        `$${it.unitCost.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`,
        `$${(Math.abs(it.quantity) * it.unitCost).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`,
      ];
    }
    return [
      String(idx + 1),
      it.sku || "—",
      { content: desc, styles: { halign: "justify" as const } },
      ubicacionCompleta,
      it.unidad,
      qtyDisplay,
      `${it.stockBefore} -> ${it.stockAfter}`,
    ];
  });

  autoTable(doc, {
    startY: ((doc as any).lastAutoTable?.finalY ?? 60) + 5,
    ...justifyHooks,
    margin: { left: m, right: m },
    headStyles: { fillColor: MARINO, fontSize: 8, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 1.8, valign: "top" },
    head: headCols,
    body: bodyRows as any,
  });

  let finalY = (doc as any).lastAutoTable?.finalY ?? 120;

  if (showCosts) {
    doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(...MARINO);
    doc.text(
      `Valor Total del Movimiento: $${mov.totalCost.toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} MXN`,
      ancho - m,
      finalY + 7,
      { align: "right" }
    );
    finalY += 10;
  }

  // Leyenda de resguardo en salidas
  if (mov.type === "SALIDA") {
    doc.setFont("helvetica", "italic").setFontSize(7.5).setTextColor(...GRIS);
    const leyenda =
      "Declaro recibir de conformidad los materiales y refacciones descritos en el presente Vale de Salida para uso exclusivo en la obra, servicio o proyecto indicado, comprometiéndome a su correcto resguardo y devolución de sobrantes a Almacén.";
    const lineasLeyenda = doc.splitTextToSize(leyenda, ancho - 2 * m);
    doc.text(lineasLeyenda, m, finalY + 8);
    finalY += 16;
  }

  // Bloque de 3 firmas
  let yFirma = Math.max(finalY + 26, alto - 36);
  if (yFirma > alto - 18) {
    doc.addPage();
    yFirma = 45;
  }
  const anchoFirma = (ancho - 2 * m - 20) / 3;
  const etiquetasFirma =
    mov.type === "ENTRADA"
      ? ["Entrega (Proveedor / Compras)", "Recibe en Almacén", "Vo. Bo. Jefe de Almacén"]
      : ["Entrega (Almacén)", `Recibe (${mov.recipientName || "Técnico / Obra"})`, "Autoriza (Coordinador / Jefe)"];

  etiquetasFirma.forEach((t, i) => {
    const x = m + i * (anchoFirma + 10);
    doc.setDrawColor(...GRIS).setLineWidth(0.35).line(x, yFirma, x + anchoFirma, yFirma);
    doc.setFont("helvetica", "normal").setFontSize(7.8).setTextColor(...GRIS);
    doc.text(t, x + anchoFirma / 2, yFirma + 4.5, { align: "center" });
  });

  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...GRIS);
  doc.text(`Archivo Digital: ${archivePath} · Perfil emisor: ${mov.userRoleLabel || "Almacén"}`, m, alto - 8);

  return doc;
}

// ─── Reporte General de Existencias y Valuación (PDF) ────────────────────────

export function generarReporteInventarioPDFDoc(
  parts: {
    sku: string;
    barcode?: string;
    name: string;
    brand: string;
    itemType?: string;
    serialOrLot?: string;
    category?: string;
    warehouse?: string;
    location?: string;
    unidad?: string;
    stock: number;
    stockMin: number;
    stockMax?: number;
    price: number;
  }[],
  showCosts: boolean,
  filterLabel = "Inventario General",
  generatedBy = "Usuario",
  roleLabel = "Almacén"
): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter", compress: true });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const m = 12;
  const justifyHooks = getAutoTableJustifyHooks(doc);

  try {
    if (LOGO_BASE64) {
      doc.addImage(LOGO_BASE64, "PNG", m, 7, 26, 15);
    }
  } catch {}

  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...MARINO);
  doc.text(
    showCosts ? "REPORTE OFICIAL DE EXISTENCIAS Y VALUACIÓN DE ALMACÉN" : "REPORTE OFICIAL DE EXISTENCIAS DE ALMACÉN",
    m + 30,
    12.5
  );
  doc.setFont("helvetica", "normal").setFontSize(8.2).setTextColor(...GRIS);
  doc.text(`LEBAREF SERVICIO DE MANTENIMIENTO GENERAL · Filtro: ${filterLabel}`, m + 30, 17.2);
  doc.text(
    `Emitido: ${fFechaHora.format(Date.now())} · Por: ${generatedBy} (${roleLabel}) · Total SKUs: ${parts.length}`,
    m + 30,
    21.5
  );
  doc.text(
    "Ubicación Archivo Digital: LEBAREF / Almacenes / Inventario General / Reportes PDF",
    m + 30,
    25.2
  );

  doc.setDrawColor(...MARINO).setLineWidth(0.6).line(m, 27.5, ancho - m, 27.5);

  const head = showCosts
    ? [["SKU", "Artículo / Marca / Serie-Lote", "Tipo / Categoría", "Almacén / Ubicación", "Exist.", "Mín/Máx", "Estado", "Costo Unit.", "Valor Total"]]
    : [["SKU", "Artículo / Marca / Serie-Lote", "Tipo / Categoría", "Almacén / Ubicación", "Unidad", "Exist.", "Mín/Máx", "Estado"]];

  let valorTotal = 0;
  const body = parts.map((p) => {
    const estado = p.stock === 0 ? "SIN STOCK" : p.stock <= p.stockMin ? "STOCK BAJO" : "ÓPTIMO";
    const ubic = [p.warehouse || "Almacén Central", p.location].filter(Boolean).join(" · ");
    const tipoCat = [p.itemType || "Consumible", p.category].filter(Boolean).join(" / ");
    const desc = `${p.name} (${p.brand})${p.serialOrLot ? `\nSerie/Lote: ${p.serialOrLot}` : ""}`;
    const val = (p.stock || 0) * (p.price || 0);
    valorTotal += val;

    if (showCosts) {
      return [
        p.sku,
        { content: desc, styles: { halign: "justify" as const } },
        tipoCat,
        ubic,
        `${p.stock} ${p.unidad || "PZA"}`,
        `${p.stockMin}/${p.stockMax ?? "—"}`,
        estado,
        `$${(p.price || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`,
        `$${val.toLocaleString("es-MX", { minimumFractionDigits: 2 })}`,
      ];
    }
    return [
      p.sku,
      { content: desc, styles: { halign: "justify" as const } },
      tipoCat,
      ubic,
      p.unidad || "PZA",
      String(p.stock),
      `${p.stockMin}/${p.stockMax ?? "—"}`,
      estado,
    ];
  });

  autoTable(doc, {
    startY: 30.5,
    ...justifyHooks,
    margin: { left: m, right: m },
    headStyles: { fillColor: MARINO, fontSize: 7.8 },
    styles: { fontSize: 7.5, cellPadding: 1.5 },
    head,
    body: body as any,
  });

  if (showCosts) {
    const finalY = (doc as any).lastAutoTable?.finalY ?? 150;
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...MARINO);
    doc.text(
      `Valor Total del Inventario Mostrado: $${valorTotal.toLocaleString("es-MX", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} MXN`,
      ancho - m,
      Math.min(finalY + 8, alto - 14),
      { align: "right" }
    );
  }

  const totalPags = doc.getNumberOfPages();
  for (let i = 1; i <= totalPags; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...GRIS);
    doc.text("LEBAREF 1.1 · Control de Inventarios y Almacén", m, alto - 7);
    doc.text(`Página ${i} de ${totalPags}`, ancho - m, alto - 7, { align: "right" });
  }

  return doc;
}
