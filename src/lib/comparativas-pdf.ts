// Cálculos puros y generador PDF oficial para Cuadro Comparativo de Proveedores LEBAREF.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { LOGO_BASE64 } from "@/lib/logo-base64";
import { dibujarCode128EnPdf } from "@/lib/codificacion-corporativa";
import type { OfertaProveedor, Solicitud } from "@/lib/solicitudes-tipos";

export interface TotalesOferta {
  subtotalBruto: number;
  descuentoMonto: number;
  flete: number;
  subtotalNeto: number;
  ivaMonto: number;
  totalConIva: number;
  totalMxn: number;
}

export function calcularTotalesOferta(input: {
  montoSinIva: number;
  descuentoPorcentaje?: number;
  flete?: number;
  ivaPorcentaje?: number;
  moneda?: "MXN" | "USD";
  tipoCambio?: number;
}): TotalesOferta {
  const subtotalBruto = Math.max(0, Number(input.montoSinIva) || 0);
  const descPct = Math.min(100, Math.max(0, Number(input.descuentoPorcentaje) || 0));
  const descuentoMonto = Number((subtotalBruto * (descPct / 100)).toFixed(2));
  const flete = Math.max(0, Number(input.flete) || 0);
  const subtotalNeto = Number(Math.max(0, subtotalBruto - descuentoMonto + flete).toFixed(2));
  const ivaPct = typeof input.ivaPorcentaje === "number" ? Math.max(0, input.ivaPorcentaje) : 16;
  const ivaMonto = Number((subtotalNeto * (ivaPct / 100)).toFixed(2));
  const totalConIva = Number((subtotalNeto + ivaMonto).toFixed(2));
  const moneda = input.moneda === "USD" ? "USD" : "MXN";
  const tc = moneda === "USD" ? Math.max(0.01, Number(input.tipoCambio) || 1) : 1;
  const totalMxn = Number((totalConIva * tc).toFixed(2));

  return {
    subtotalBruto,
    descuentoMonto,
    flete,
    subtotalNeto,
    ivaMonto,
    totalConIva,
    totalMxn,
  };
}

export interface ResumenComparativa {
  mejorMonto: number | null;
  mayorMonto: number | null;
  ahorroMxn: number;
  ahorroPorcentaje: number;
  ganadora: OfertaProveedor | null;
  vigentesCount: number;
  vencidasCount: number;
}

function estaVencidaVigencia(iso?: string): boolean {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const now = new Date();
  const hoyUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Date.UTC(y, m - 1, d) < hoyUtc;
}

export function resumenComparativa(ofertas: OfertaProveedor[]): ResumenComparativa {
  if (!ofertas.length) {
    return {
      mejorMonto: null,
      mayorMonto: null,
      ahorroMxn: 0,
      ahorroPorcentaje: 0,
      ganadora: null,
      vigentesCount: 0,
      vencidasCount: 0,
    };
  }

  const montos = ofertas.map((o) => {
    const tc = o.moneda === "USD" ? Math.max(0.01, Number(o.tipoCambio) || 1) : 1;
    const t = calcularTotalesOferta({
      montoSinIva: o.montoSinIva,
      descuentoPorcentaje: o.descuentoPorcentaje,
      flete: o.flete,
      ivaPorcentaje: o.ivaPorcentaje,
      moneda: o.moneda,
      tipoCambio: tc,
    });
    return t.subtotalNeto * tc;
  });

  const mejorMonto = Number(Math.min(...montos).toFixed(2));
  const mayorMonto = Number(Math.max(...montos).toFixed(2));
  const ahorroMxn = ofertas.length >= 2 ? Number((mayorMonto - mejorMonto).toFixed(2)) : 0;
  const ahorroPorcentaje =
    ofertas.length >= 2 && mayorMonto > 0
      ? Number(((ahorroMxn / mayorMonto) * 100).toFixed(1))
      : 0;

  const ganadora = ofertas.find((o) => o.seleccionada) || null;
  let vencidasCount = 0;
  let vigentesCount = 0;
  for (const o of ofertas) {
    if (estaVencidaVigencia(o.vigencia)) vencidasCount++;
    else vigentesCount++;
  }

  return {
    mejorMonto,
    mayorMonto,
    ahorroMxn,
    ahorroPorcentaje,
    ganadora,
    vigentesCount,
    vencidasCount,
  };
}

const fCur = (n: number, moneda = "MXN") =>
  `$${(Number(n) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${moneda}`;

/** Genera el CUADRO COMPARATIVO DE PROVEEDORES oficial LEBAREF en PDF (apaisado). */
export function generarCuadroComparativoPDFDoc(
  solicitud: Solicitud,
  ofertas: OfertaProveedor[],
  areaNombre?: string
): jsPDF {
  const doc = new jsPDF({ orientation: "landscape" });
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  try {
    if (LOGO_BASE64 && LOGO_BASE64.startsWith("data:image")) {
      doc.addImage(LOGO_BASE64, "PNG", margin, 10, 26, 15, "lebaref_logo", "FAST");
    }
  } catch {
    // Entorno sin imagen
  }

  const folioMostrar = solicitud.folioSistemaLocal || solicitud.folioWeb;
  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(15, 23, 42);
  doc.text("CUADRO COMPARATIVO DE PROVEEDORES", pageWidth - margin, 16.5, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(71, 85, 105);
  doc.text(`Folio: ${folioMostrar} (${solicitud.folioWeb})  |  Proyecto: ${solicitud.proyecto || "—"}`, pageWidth - margin, 21.5, { align: "right" });
  doc.text(`Área: ${areaNombre || solicitud.area}  |  Emisión: ${new Date().toLocaleDateString("es-MX")}`, pageWidth - margin, 26, { align: "right" });
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, 29.5, pageWidth - margin, 29.5);

  dibujarCode128EnPdf(doc, folioMostrar, pageWidth - margin - 54, 30.8, 54, 7.5, true);

  const res = resumenComparativa(ofertas);

  // Resumen de ahorro
  autoTable(doc, {
    startY: 42,
    margin: { left: margin, right: margin },
    head: [["Ofertas Evaluadas", "Mejor Oferta s/IVA (MXN)", "Mayor Oferta s/IVA (MXN)", "Ahorro Potencial", "Propuesta Ganadora"]],
    body: [
      [
        `${ofertas.length} / 3 (meta)`,
        res.mejorMonto !== null ? fCur(res.mejorMonto, "MXN") : "—",
        res.mayorMonto !== null ? fCur(res.mayorMonto, "MXN") : "—",
        res.ahorroMxn > 0 ? `${fCur(res.ahorroMxn, "MXN")} (${res.ahorroPorcentaje}%)` : "—",
        res.ganadora ? res.ganadora.proveedor : "Pendiente de selección",
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 58, 95], textColor: 255, fontSize: 7.5, halign: "center" },
    styles: { fontSize: 8.5, fontStyle: "bold", halign: "center", cellPadding: 2.5 },
  });

  // Tabla comparativa lado a lado
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    head: [
      [
        "Proveedor / RFC",
        "Subtotal s/IVA",
        "Desc. / Flete",
        "IVA",
        "Total c/IVA",
        "Entrega / Disp.",
        "Condiciones",
        "Garantía",
        "Vigencia",
        "Estatus",
      ],
    ],
    body:
      ofertas.length > 0
        ? ofertas.map((o) => {
            const t = calcularTotalesOferta({
              montoSinIva: o.montoSinIva,
              descuentoPorcentaje: o.descuentoPorcentaje,
              flete: o.flete,
              ivaPorcentaje: o.ivaPorcentaje,
              moneda: o.moneda,
              tipoCambio: o.tipoCambio,
            });
            const esMejor =
              res.mejorMonto !== null &&
              Math.abs(
                t.subtotalNeto * (o.moneda === "USD" ? Math.max(0.01, Number(o.tipoCambio) || 1) : 1) -
                  res.mejorMonto
              ) < 0.01;
            const mon = o.moneda || "MXN";
            const est = o.seleccionada ? "GANADORA" : esMejor ? "MEJOR PRECIO" : "EVALUADA";
            return [
              `${o.proveedor}${o.rfc ? `\n${o.rfc}` : ""}${o.referencia ? `\nRef: ${o.referencia}` : ""}`,
              fCur(o.montoSinIva, mon),
              `${o.descuentoPorcentaje ? `-${o.descuentoPorcentaje}%` : "0%"} / ${fCur(o.flete || 0, mon)}`,
              `${o.ivaPorcentaje ?? 16}%\n${fCur(t.ivaMonto, mon)}`,
              fCur(t.totalConIva, mon),
              `${o.tiempoEntrega || "—"}${o.disponibilidad ? `\n${o.disponibilidad.replace("_", " ")}` : ""}`,
              o.condicionesPago || "—",
              o.garantia || "—",
              o.vigencia || "—",
              est,
            ];
          })
        : [["Sin ofertas registradas", "—", "—", "—", "—", "—", "—", "—", "—", "—"]],
    theme: "grid",
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.2, halign: "center" },
    styles: { fontSize: 7.2, cellPadding: 2, overflow: "linebreak", valign: "middle" },
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right", fontStyle: "bold" },
      9: { halign: "center", fontStyle: "bold" },
    },
  });

  // Partidas solicitadas de referencia
  if (solicitud.partidas && solicitud.partidas.length > 0) {
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 5,
      margin: { left: margin, right: margin },
      head: [[{ content: `PARTIDAS DE LA SOLICITUD (${solicitud.partidas.length})`, colSpan: 4 }]],
      body: solicitud.partidas.map((p) => [
        p.renglon,
        `${p.codigoLocal ? `[${p.codigoLocal}] ` : ""}${p.descripcion}`,
        `${p.cantidad} ${p.unidad}`,
        p.marcaModeloRef || "—",
      ]),
      theme: "grid",
      headStyles: { fillColor: [71, 85, 105], textColor: 255, fontSize: 7.2 },
      styles: { fontSize: 7.2, cellPadding: 1.8 },
      columnStyles: { 0: { halign: "center", cellWidth: 12 }, 2: { halign: "center", cellWidth: 28 } },
    });
  }

  const sigY = Math.min(Math.max((doc as any).lastAutoTable.finalY + 22, 165), doc.internal.pageSize.getHeight() - 18);
  doc.setDrawColor(51, 65, 85);
  doc.line(margin + 20, sigY, margin + 100, sigY);
  doc.line(pageWidth - margin - 100, sigY, pageWidth - margin - 20, sigY);
  doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(15, 23, 42);
  doc.text("ELABORÓ · COMPRAS", margin + 60, sigY + 4.5, { align: "center" });
  doc.text("AUTORIZÓ · GERENCIA / DIRECCIÓN", pageWidth - margin - 60, sigY + 4.5, { align: "center" });

  return doc;
}
