import jsPDF from "jspdf";
import autoTable from "./tabla-pdf";
import type { AjustePeriodoLinea } from "./tipos";
import { asesorTieneReporte, esLoteAPagarPeriodo, esRawRowAPagarPeriodo, esRawRowAPagarPeriodoEstricto, esLotePendienteOSaldoReporte, esFilaPendienteOSaldoReporte } from "./liquidacion-datos";
import {
  calcComisionInmobiliaria,
  porPagarInmobiliariaResumen,
} from "./comision-inmobiliaria";
import {
  ensureProyectoOnRows,
  resolveProyecto,
  sortProyectosByOrder,
} from "./proyecto-desde-lote";
import {
  extractCambiosFromRows,
  parseCambioObservacion,
  asciiArrowText,
} from "./cambios-reporte";

/** Helvetica (jsPDF): evita flechas/ellipsis unicode que corrompen el texto. */
function pdfSafe(s: unknown): string {
  return asciiArrowText(String(s ?? ""));
}

/** Ordena claves `PROYECTO|EMPRESA` por catálogo de proyectos y luego empresa. */
function sortProyectoEmpresaKeys(keys: string[]): string[] {
  const byProy = new Map<string, string[]>();
  keys.forEach((k) => {
    const p = k.split("|")[0] || "SIN PROYECTO";
    if (!byProy.has(p)) byProy.set(p, []);
    byProy.get(p)!.push(k);
  });
  const result: string[] = [];
  sortProyectosByOrder(Array.from(byProy.keys())).forEach((p) => {
    const group = (byProy.get(p) || []).sort((a, b) =>
      String(a.split("|")[1] || "").localeCompare(String(b.split("|")[1] || ""))
    );
    result.push(...group);
  });
  return result;
}

const M = 12;

let C = {
  primary: [255, 189, 102] as [number, number, number],
  primaryLight: [255, 245, 230] as [number, number, number],
  secondary: [230, 140, 50] as [number, number, number],
  secondaryLight: [255, 235, 210] as [number, number, number],
  text: [26, 32, 44] as [number, number, number],
  textMuted: [113, 128, 150] as [number, number, number],
  bg: [247, 250, 252] as [number, number, number],
  border: [226, 232, 240] as [number, number, number],
  success: [16, 185, 129] as [number, number, number],
  warning: [245, 158, 11] as [number, number, number],
  danger: [239, 68, 68] as [number, number, number],
  successBg: [236, 253, 245] as [number, number, number],
  warningBg: [255, 251, 235] as [number, number, number],
  dangerBg: [254, 242, 242] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  cardBg: [241, 245, 249] as [number, number, number],
};

const fill = (doc: jsPDF, c: number[]) => doc.setFillColor(c[0], c[1], c[2]);
const txt = (doc: jsPDF, c: number[]) => doc.setTextColor(c[0], c[1], c[2]);
const stroke = (doc: jsPDF, c: number[]) => doc.setDrawColor(c[0], c[1], c[2]);

const fmt = (n: number) => n.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const estadoColor = (e: string): number[] => {
  if (e === "PAGO COMPLETO") return C.success;
  if (e === "SALDO" || e === "PAGO PARCIAL") return C.warning;
  return C.danger;
};

const estadoBg = (e: string): number[] => {
  if (e === "PAGO COMPLETO") return C.successBg;
  if (e === "SALDO" || e === "PAGO PARCIAL") return C.warningBg;
  return C.dangerBg;
};

export interface FilaAsesor {
  inmueble: string;
  proyecto: string;
  cliente: string;
  actual: number;
  precio_venta: number;
  comision: number;
  abono_mes?: number;
  porcentaje: number;
  monto_anticipo: number;
  pagos_previos: number;
  saldo: number;
  observaciones: string;
  estado?: string;
  empresa?: string;
}

export interface AsesorLiquidacion {
  nombre: string;
  empresa?: string;
  filas: FilaAsesor[];
  total_pagar: number;
  total_previos: number;
  aprobadas: number;
  parciales: number;
  pendientes: number;
  saldos?: number;
  completos?: number;
  ajustes?: AjustePeriodoLinea[];
  total_ajustes_neto?: number;
  total_neto?: number;
}

export interface LiquidacionPDFProps {
  periodo: string;
  asesores: AsesorLiquidacion[];
  generadoPor?: keyof typeof AdminInfo;
  rawRows?: any[];
  fechaCorte?: string;
  isCierre?: boolean;
}

const AdminInfo = {
  Admin: { name: "Sistema de Comisiones", email: "finanzas@grupoancon.com" }
};

function drawHeader(doc: jsPDF, periodo: string, generadoPor: keyof typeof AdminInfo, fechaCorte?: string) {
  const W = doc.internal.pageSize.getWidth();
  fill(doc, C.primary);
  doc.rect(0, 0, W, 22, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  txt(doc, C.white);
  doc.text("GRUPO ANCON", M, 10);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  txt(doc, [240, 240, 240]);
  doc.text("Resumen de Comisiones", M, 16);

  txt(doc, C.white);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`PERIODO: ${periodo}`, M + 45, 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  if (fechaCorte) doc.text(`FECHA DE CORTE: ${fechaCorte}`, M + 45, 16);

  const admin = AdminInfo[generadoPor];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  txt(doc, C.white);
  const now = new Date();
  const dateStr = now.toLocaleDateString("es-EC") + " " + now.toLocaleTimeString("es-EC");
  doc.text(`FECHA DE EMISIÓN: ${dateStr}`, W - M, 10, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text(admin.name, W - M, 16, { align: "right" });
}

function drawSummary(
  doc: jsPDF,
  total: number,
  aprobadas: number,
  parciales: number,
  pendientes: number,
  totalAsesores: number,
  totalCompletos: number,
  totalIC: number,
  totalIG: number
) {
  const W = doc.internal.pageSize.getWidth();
  let y = 28;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  txt(doc, C.primary);
  doc.text("RESUMEN GENERAL", M, y);
  y += 5;

  // First row of cards
  const cards = [
    { label: "Pago a Asesores", value: `${fmt(total)}`, color: C.primary, bg: C.primaryLight },
    { label: "Lotes a Pagar", value: String(aprobadas), color: C.success, bg: C.successBg },
    { label: "Abonos Parciales", value: `${fmt(parciales)}`, color: C.warning, bg: C.warningBg },
    { label: "Trámites Pendientes", value: `${fmt(pendientes)}`, color: C.danger, bg: C.dangerBg },
    { label: "Asesores", value: String(totalAsesores), color: C.text, bg: C.cardBg },
  ];

  const cardW = (W - M * 2 - 5 * (cards.length - 1)) / cards.length;
  const cardH = 14;

  cards.forEach((card, i) => {
    const x = M + i * (cardW + 5);
    fill(doc, card.bg);
    stroke(doc, C.border);
    doc.roundedRect(x, y, cardW, cardH, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    txt(doc, C.textMuted);
    doc.text(card.label, x + 4, y + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    txt(doc, card.color);
    doc.text(card.value, x + 4, y + 11);
  });

  y += cardH + 3;

  // Second row: IC / IG breakdown
  const empresaCards = [
    { label: "INMOCONSTRUCCIONES (IC) - Total a Pagar", value: `${fmt(totalIC)}`, color: C.primary, bg: C.primaryLight },
    { label: "INMOGESTION (IG) - Total a Pagar", value: `${fmt(totalIG)}`, color: [41, 128, 185] as [number, number, number], bg: [236, 245, 250] as [number, number, number] },
  ];

  const eCardW = (W - M * 2 - 5) / 2;
  const eCardH = 14;

  empresaCards.forEach((card, i) => {
    const x = M + i * (eCardW + 5);
    fill(doc, card.bg);
    stroke(doc, C.border);
    doc.roundedRect(x, y, eCardW, eCardH, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    txt(doc, C.textMuted);
    doc.text(card.label, x + 4, y + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    txt(doc, card.color);
    doc.text(card.value, x + 4, y + 11);
  });

  return y + eCardH + 6;
}

function drawAsesorHeader(doc: jsPDF, asesor: AsesorLiquidacion, y: number) {
  const W = doc.internal.pageSize.getWidth();
  const marginR = 14;
  fill(doc, C.cardBg);
  stroke(doc, C.border);
  doc.roundedRect(M, y, W - M - marginR, 12, 1.2, 1.2, "FD");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.5);
  txt(doc, C.textMuted);
  doc.text("ASESOR COMERCIAL", M + 3, y + 4);
  const empresa = asesor.empresa || "";
  const empSuffix = empresa ? ` - (${empresa})` : "";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  txt(doc, C.text);
  doc.text(`${asesor.nombre}${empSuffix}`, M + 3, y + 9.5);

  const totalX = W - marginR - 52;
  fill(doc, C.success);
  doc.roundedRect(totalX, y + 1.5, 48, 9, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5);
  txt(doc, [255, 255, 255]);
  const tieneAjustes = (asesor.total_ajustes_neto ?? 0) !== 0;
  doc.text(tieneAjustes ? "TOTAL NETO" : "TOTAL A PAGAR", totalX + 24, y + 4.5, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(fmt(asesor.total_neto ?? asesor.total_pagar), totalX + 24, y + 9.5, { align: "center" });

  const completosCount = asesor.filas.filter(f => f.estado === "PAGO COMPLETO").length;
  const parcialesCount = asesor.filas.filter(f => f.estado === "PAGO PARCIAL").length;
  const pendientesCount = asesor.filas.filter(
    f => f.estado === "PENDIENTE" || !f.estado || f.estado.trim() === ""
  ).length;
  const saldosCount = asesor.filas.filter(f => f.estado === "SALDO").length;

  const stats = [
    { L: "Ventas", V: String(asesor.filas.length), C: C.text },
    { L: "Completos", V: String(completosCount), C: C.success },
    { L: "Parciales", V: String(parcialesCount), C: C.warning },
    { L: "Pendientes", V: String(pendientesCount), C: C.danger },
    { L: "Saldos", V: String(saldosCount), C: C.warning },
  ];

  let sx = M + 95;
  stats.forEach((st) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(4.5);
    txt(doc, C.textMuted);
    doc.text(st.L, sx, y + 4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    txt(doc, st.C);
    doc.text(st.V, sx + 7, y + 9.5, { align: "right" });
    sx += 20;
  });

  return y + 14;
}

/** Escala tipografía/padding para que el detalle del asesor quepa en 1 hoja. */
function asesoresTableScale(rowCount: number, availableH: number) {
  const overhead = 10; // encabezado + pie de tabla
  const perRow = rowCount > 0 ? (availableH - overhead) / rowCount : 7;
  if (perRow >= 7) {
    return { fontSize: 6.5, headSize: 6, pad: 1.3, minH: 6.5, badgeH: 5, badgeFs: 5 };
  }
  if (perRow >= 5.5) {
    return { fontSize: 5.5, headSize: 5, pad: 1, minH: 5.2, badgeH: 4.5, badgeFs: 4.5 };
  }
  if (perRow >= 4.2) {
    return { fontSize: 5, headSize: 4.5, pad: 0.7, minH: 4, badgeH: 3.8, badgeFs: 4 };
  }
  return { fontSize: 4.5, headSize: 4, pad: 0.5, minH: 3.4, badgeH: 3.4, badgeFs: 3.5 };
}

function drawAjustesAsesorTable(doc: jsPDF, asesor: AsesorLiquidacion, startY: number): number {
  const W = doc.internal.pageSize.getWidth();
  const ajustes = asesor.ajustes || [];
  if (!ajustes.length) return startY;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  txt(doc, [91, 33, 182]);
  doc.text("AJUSTES DEL PERÍODO (adicionales / descuentos)", M, startY);

  autoTable(doc, {
    startY: startY + 3,
    margin: { left: M, right: 14, bottom: 14 },
    head: [["TIPO", "MOTIVO", "CUOTA", "MONTO"]],
    body: ajustes.map((aj) => [
      aj.tipo === "ADICIONAL" ? "Adicional" : "Descuento",
      (aj.motivo || "Ajuste").slice(0, 80),
      aj.etiqueta_cuota,
      aj.monto_signed >= 0 ? `+${fmt(aj.monto_signed)}` : `-${fmt(Math.abs(aj.monto_signed))}`,
    ]),
    foot: [[
      { content: "Subtotal comisiones", colSpan: 3, styles: { halign: "right" } },
      fmt(asesor.total_pagar),
    ], [
      { content: "Neto ajustes", colSpan: 3, styles: { halign: "right" } },
      (asesor.total_ajustes_neto ?? 0) >= 0
        ? `+${fmt(asesor.total_ajustes_neto ?? 0)}`
        : `-${fmt(Math.abs(asesor.total_ajustes_neto ?? 0))}`,
    ], [
      { content: "TOTAL NETO A PAGAR", colSpan: 3, styles: { halign: "right", fontStyle: "bold" } },
      fmt(asesor.total_neto ?? asesor.total_pagar),
    ]],
    theme: "grid",
    styles: {
      fontSize: 6,
      cellPadding: 1.2,
      textColor: [C.text[0], C.text[1], C.text[2]],
      lineColor: [C.border[0], C.border[1], C.border[2]],
      lineWidth: 0.1,
      overflow: "ellipsize",
      minCellHeight: 4.5,
    },
    headStyles: {
      fillColor: [128, 90, 213] as [number, number, number],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 5.5,
      halign: "center",
    },
    footStyles: {
      fillColor: [237, 233, 254] as [number, number, number],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      fontSize: 6,
      halign: "right",
    },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: W - M - 14 - 26 - 20 - 28 },
      2: { halign: "center", cellWidth: 20 },
      3: { halign: "right", cellWidth: 28, fontStyle: "bold" },
    },
  });

  return (doc as any).lastAutoTable?.finalY ?? startY;
}

function drawFooter(doc: jsPDF, page: number, total: number, isCierre: boolean) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  stroke(doc, C.border);
  doc.line(M, H - 12, W - M, H - 12);

  doc.setFontSize(7);
  txt(doc, C.textMuted);
  if (isCierre) {
    doc.text("Reporte de Cierre", M, H - 7);
  } else {
    doc.text("Reporte Preliminar", M, H - 7);
  }
  doc.text("Grupo ANCON Inmobiliario", W / 2, H - 7, { align: "center" });

  txt(doc, C.text);
  doc.text(`Pag. ${page}/${total}`, W - M, H - 7, { align: "right" });
}

export function generarLiquidacionPDF({ periodo, asesores, generadoPor = "Admin", rawRows, fechaCorte, isCierre = false }: LiquidacionPDFProps) {
  if (isCierre) {
    C.primary = [41, 128, 185];
    C.primaryLight = [236, 245, 250];
    C.secondary = [30, 100, 160];
    C.secondaryLight = [220, 235, 248];
  } else {
    C.primary = [255, 189, 102];
    C.primaryLight = [255, 245, 230];
    C.secondary = [230, 140, 50];
    C.secondaryLight = [255, 235, 210];
  }
  const doc = new jsPDF("landscape", "mm", "a4");

  // Normalizar proyecto (incluye Perla Verde / PV* / Praderas) en filas y rawRows
  asesores.forEach((a) => {
    a.filas.forEach((f) => {
      f.proyecto = resolveProyecto(f.proyecto, f.inmueble);
    });
    a.filas.sort((x, y) => {
      const px = x.proyecto || "";
      const py = y.proyecto || "";
      if (px !== py) {
        const ordered = sortProyectosByOrder([px, py]);
        return ordered[0] === px ? -1 : 1;
      }
      return String(x.inmueble || "").localeCompare(String(y.inmueble || ""));
    });
  });
  if (rawRows) {
    rawRows = ensureProyectoOnRows(rawRows);
  }

  asesores.forEach((a) => {
    a.total_pagar = a.filas
      .filter((f) => esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0))
      .reduce((sum, f) => sum + (f.monto_anticipo || 0), 0);
  });

  const totalGlobal = asesores.reduce((s, a) => s + a.total_pagar, 0);
  const totalAprobadas = asesores.reduce((s, a) => s + a.filas.filter(f => esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0)).length, 0);
  const totalParciales = asesores.reduce((s, a) => s + a.filas.filter(f => f.estado === "PAGO PARCIAL").reduce((sum, f) => sum + (f.monto_anticipo || 0), 0), 0);
  const totalPendientes = asesores.reduce((s, a) => s + a.filas.filter(f => {
    return esLotePendienteOSaldoReporte(f.estado, f.monto_anticipo || 0);
  }).reduce((sum, f) => sum + (f.monto_anticipo || 0), 0), 0);
  const totalCompletos = asesores.reduce((s, a) => s + (a.saldos ?? 0), 0);

  // IC / IG totals from rawRows (comisión inmobiliaria neta de supervisor)
  let totalIC = 0;
  let totalIG = 0;
  if (rawRows) {
    rawRows.forEach((r) => {
      const { ic, ig } = porPagarInmobiliariaResumen(r);
      totalIC += ic;
      totalIG += ig;
    });
  }

  let totalSupervisor = 0;
  if (rawRows) {
    rawRows.forEach((r) => {
      const pSup =
        parseFloat(r.por_pagar_superv) ||
        parseFloat(r.por_pagar_supervisor) ||
        0;
      if (pSup <= 0) return;
      if (!esLoteAPagarPeriodo(r.estado, pSup)) return;
      totalSupervisor += pSup;
    });
  }

  // Asegurarnos de que el total general incluye al supervisor en todas las vistas (resumen y tablas)
  const asesoresReporte = asesores.filter(asesorTieneReporte);
  const totalAjustesGlobal = asesoresReporte.reduce((s, a) => s + (a.total_ajustes_neto ?? 0), 0);
  const totalGlobalSum = totalGlobal + totalSupervisor + totalAjustesGlobal;

  drawHeader(doc, periodo, generadoPor, fechaCorte);
  let y = drawSummary(doc, totalGlobalSum, totalAprobadas, totalParciales, totalPendientes, asesoresReporte.length, totalCompletos, totalIC, totalIG);

  // Helper seguro para obtener el Y final de la última tabla
  const getY = () => (doc as any).lastAutoTable?.finalY ?? y;

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["ASESOR", "VENTAS", "COMPLETOS", "PARCIALES", "PENDIENTES", "SALDOS", "COMISIONES", "AJUSTES", "SUPERVISOR", "TOTAL NETO"]],
    body: asesoresReporte.map((a) => {
      const cCount = a.filas.filter(f => f.estado === "PAGO COMPLETO").length;
      const pCount = a.filas.filter(f => f.estado === "PAGO PARCIAL").length;
      const pendCount = a.filas.filter(f => f.estado === "PENDIENTE" || !f.estado || f.estado.trim() === "").length;
      const salCount = a.filas.filter(f => f.estado === "SALDO").length;

      const isSupervisor = a.nombre.toUpperCase().includes("ALCAZAR SANTOS JHOANNA");
      const valorSupervisor = isSupervisor ? totalSupervisor : 0;
      const ajusteNeto = a.total_ajustes_neto ?? 0;
      const totalFinal = a.total_pagar + valorSupervisor + ajusteNeto;

      return [
        a.empresa ? `${a.nombre} - (${a.empresa})` : a.nombre,
        String(a.filas.length),
        String(cCount),
        String(pCount),
        String(pendCount),
        String(salCount),
        fmt(a.total_pagar),
        ajusteNeto !== 0 ? (ajusteNeto >= 0 ? `+${fmt(ajusteNeto)}` : `-${fmt(Math.abs(ajusteNeto))}`) : "-",
        isSupervisor ? fmt(valorSupervisor) : "-",
        fmt(totalFinal),
      ];
    }),
    foot: [
      [
        { content: "TOTAL", styles: { halign: "right" } },
        String(asesoresReporte.reduce((s, a) => s + a.filas.length, 0)),
        String(asesoresReporte.reduce((s, a) => s + a.filas.filter(f => f.estado === "PAGO COMPLETO").length, 0)),
        String(asesoresReporte.reduce((s, a) => s + a.filas.filter(f => f.estado === "PAGO PARCIAL").length, 0)),
        String(asesoresReporte.reduce((s, a) => s + a.filas.filter(f => f.estado === "PENDIENTE" || !f.estado || f.estado.trim() === "").length, 0)),
        String(asesoresReporte.reduce((s, a) => s + a.filas.filter(f => f.estado === "SALDO").length, 0)),
        fmt(totalGlobal),
        totalAjustesGlobal !== 0
          ? (totalAjustesGlobal >= 0 ? `+${fmt(totalAjustesGlobal)}` : `-${fmt(Math.abs(totalAjustesGlobal))}`)
          : "-",
        fmt(totalSupervisor),
        fmt(totalGlobalSum),
      ]
    ],
    theme: "grid",
    styles: { fontSize: 7, cellPadding: 2, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.15 },
    headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 6.5, halign: "center" },
    footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 7, halign: "right" },
    alternateRowStyles: { fillColor: [C.bg[0], C.bg[1], C.bg[2]] },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 70 },
      1: { halign: "right", cellWidth: 15 },
      2: { halign: "right", cellWidth: 20, textColor: [C.success[0], C.success[1], C.success[2]] },
      3: { halign: "right", cellWidth: 20, textColor: [C.warning[0], C.warning[1], C.warning[2]] },
      4: { halign: "right", cellWidth: 20, textColor: [C.danger[0], C.danger[1], C.danger[2]] },
      5: { halign: "right", cellWidth: 20, textColor: [C.warning[0], C.warning[1], C.warning[2]] },
      6: { halign: "right", cellWidth: 24, fontStyle: "bold", textColor: [C.success[0], C.success[1], C.success[2]] },
      7: { halign: "right", cellWidth: 22, fontStyle: "bold", textColor: [128, 90, 213] as [number, number, number] },
      8: { halign: "right", cellWidth: 24, fontStyle: "bold", textColor: [C.secondary[0], C.secondary[1], C.secondary[2]] },
      9: { halign: "right", cellWidth: 28, fontStyle: "bold", textColor: [C.primary[0], C.primary[1], C.primary[2]] },
    },
  });

  // ── Mapas para resumen general ────────────────────────────────────────
  const proyectosMap: Record<string, { ventas: number, total: number }> = {};
  const empresasMap: Record<string, { ventas: number, total: number }> = {};

  asesores.forEach((a) => {
    a.filas.forEach((f) => {
      if (!esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0)) return;
      if (!proyectosMap[f.proyecto]) proyectosMap[f.proyecto] = { ventas: 0, total: 0 };
      proyectosMap[f.proyecto].ventas += 1;
      proyectosMap[f.proyecto].total += f.monto_anticipo;

      const emp = f.empresa || "SIN EMPRESA";
      if (!empresasMap[emp]) empresasMap[emp] = { ventas: 0, total: 0 };
      empresasMap[emp].ventas += 1;
      empresasMap[emp].total += f.monto_anticipo;
    });
  });

  const proyectosL = Object.entries(proyectosMap).map(([k, v]) => ({ nombre: k, ...v }));
  const empresasL = Object.entries(empresasMap).map(([k, v]) => ({ nombre: k, ...v }));

  // ── Desglose IC / IG por proyecto (solo lotes que se pagan; sin pendientes) ─
  const proyICIG: Record<string, { ic: number, ig: number, ventas: number, asesorIC: number, asesorIG: number }> = {};
  if (rawRows) {
    rawRows.forEach((r) => {
      if (!esRawRowAPagarPeriodoEstricto(r)) return;
      const proy = resolveProyecto(r.proyecto, r.inmueble);
      if (!proyICIG[proy]) proyICIG[proy] = { ic: 0, ig: 0, ventas: 0, asesorIC: 0, asesorIG: 0 };

      const { ic, ig } = porPagarInmobiliariaResumen(r);
      proyICIG[proy].ic += ic;
      proyICIG[proy].ig += ig;
      proyICIG[proy].ventas += 1;

      [1, 2, 3, 4].forEach(n => {
        const empA = String(r[`empresa_asesor${n}`] || r[`empresa${n}`] || "").toUpperCase();
        const ppA = parseFloat(r[`por_pagar_asesor${n}`]) || 0;
        const nomA = String(r[`asesor${n}`] || r[`nombre_asesor${n}`] || "").trim();
        if (!nomA || nomA.toUpperCase() === "NA" || ppA <= 0) return;
        if (empA === "IC" || empA === "INMOCONSTRUCCIONES") proyICIG[proy].asesorIC += ppA;
        else if (empA === "IG" || empA === "INMOGESTION") proyICIG[proy].asesorIG += ppA;
      });
    });
  }
  const proyICIGList = sortProyectosByOrder(Object.keys(proyICIG)).map((k) => ({
    nombre: k,
    ...proyICIG[k],
  }));

  // ── Desglose IC / IG comisión asesores ───────────────────────────────
  let asesorICTotal = 0;
  let asesorIGTotal = 0;
  const asesorByEmpresa: Record<string, { ic: number, ig: number }> = {};
  if (rawRows) {
    rawRows.forEach(r => {
      if (!esRawRowAPagarPeriodoEstricto(r)) return;
      [1, 2, 3, 4].forEach(n => {
        const emp = String(r[`empresa_asesor${n}`] || r[`empresa${n}`] || "").toUpperCase();
        const pp = parseFloat(r[`por_pagar_asesor${n}`]) || 0;
        const nombre = String(r[`asesor${n}`] || r[`nombre_asesor${n}`] || "").trim();
        if (!nombre || nombre.toUpperCase() === "NA" || pp <= 0) return;

        const empKey = (emp === "IC" || emp === "INMOCONSTRUCCIONES") ? "IC" : (emp === "IG" || emp === "INMOGESTION") ? "IG" : emp || "SIN EMPRESA";
        if (!asesorByEmpresa[empKey]) asesorByEmpresa[empKey] = { ic: 0, ig: 0 };
        if (empKey === "IC") { asesorByEmpresa["IC"].ic += pp; asesorICTotal += pp; }
        else if (empKey === "IG") { asesorByEmpresa["IG"].ig += pp; asesorIGTotal += pp; }
      });
    });
  }

  /* autoTable(doc, {
    startY: getY() + 10,
    margin: { left: M, right: M },
    head: [["RESUMEN POR PROYECTO", "CANT. VENTAS", "TOTAL A PAGAR"]],
    body: proyectosL.map(p => [p.nombre, String(p.ventas), fmt(p.total)]),
    foot: [[{ content: "TOTAL", styles: { halign: "right" } }, String(proyectosL.reduce((s, p) => s + p.ventas, 0)), fmt(totalGlobal)]],
    theme: "grid",
    styles: { fontSize: 7, cellPadding: 2, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.15 },
    headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 6.5, halign: "center" },
    footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 7, halign: "right" },
    columnStyles: { 0: { fontStyle: "bold" }, 2: { halign: "right", fontStyle: "bold", textColor: [C.success[0], C.success[1], C.success[2]] } }
  });

  autoTable(doc, {
    startY: getY() + 10,
    margin: { left: M, right: M },
    head: [["RESUMEN POR EMPRESA", "CANT. VENTAS", "TOTAL A PAGAR"]],
    body: empresasL.map(e => [e.nombre, String(e.ventas), fmt(e.total)]),
    foot: [[{ content: "TOTAL", styles: { halign: "right" } }, String(empresasL.reduce((s, e) => s + e.ventas, 0)), fmt(totalGlobal)]],
    theme: "grid",
    styles: { fontSize: 7, cellPadding: 2, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.15 },
    headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 6.5, halign: "center" },
    footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 7, halign: "right" },
    columnStyles: { 0: { fontStyle: "bold" }, 2: { halign: "right", fontStyle: "bold", textColor: [C.success[0], C.success[1], C.success[2]] } }
  }); */

  // ── Tabla: Comisión Proyecto por Empresa (IC / IG) + Asesores ────────
  autoTable(doc, {
    startY: getY() + 10,
    margin: { left: M, right: M },
    head: [
      [
        { content: "PROYECTO", rowSpan: 2, styles: { valign: "middle", halign: "left", fillColor: [C.primary[0], C.primary[1], C.primary[2]] } },
        { content: "LOTES", rowSpan: 2, styles: { valign: "middle", halign: "center", fillColor: [C.primary[0], C.primary[1], C.primary[2]] } },
        { content: "COMISIÓN EMPRESA", colSpan: 2, styles: { halign: "center", fillColor: [C.primary[0], C.primary[1], C.primary[2]] } },
        { content: "COMISIÓN ASESORES", colSpan: 2, styles: { halign: "center", fillColor: [C.secondary[0], C.secondary[1], C.secondary[2]] } },
        { content: "TOTAL", rowSpan: 2, styles: { valign: "middle", halign: "center", fillColor: [C.primary[0], C.primary[1], C.primary[2]] } },
      ],
      [
        { content: "IC", styles: { halign: "center", fillColor: [C.primary[0], C.primary[1], C.primary[2]] } },
        { content: "IG", styles: { halign: "center", fillColor: [C.primary[0], C.primary[1], C.primary[2]] } },
        { content: "IC", styles: { halign: "center", fillColor: [C.secondary[0], C.secondary[1], C.secondary[2]] } },
        { content: "IG", styles: { halign: "center", fillColor: [C.secondary[0], C.secondary[1], C.secondary[2]] } },
      ],
    ],
    body: proyICIGList.map(p => [
      p.nombre,
      String(p.ventas),
      fmt(p.ic),
      fmt(p.ig),
      fmt(p.asesorIC),
      fmt(p.asesorIG),
      fmt(p.ic + p.ig + p.asesorIC + p.asesorIG),
    ]),
    foot: [[
      { content: "TOTAL", styles: { halign: "right" } },
      String(proyICIGList.reduce((s, p) => s + p.ventas, 0)),
      fmt(proyICIGList.reduce((s, p) => s + p.ic, 0)),
      fmt(proyICIGList.reduce((s, p) => s + p.ig, 0)),
      fmt(proyICIGList.reduce((s, p) => s + p.asesorIC, 0)),
      fmt(proyICIGList.reduce((s, p) => s + p.asesorIG, 0)),
      fmt(proyICIGList.reduce((s, p) => s + p.ic + p.ig + p.asesorIC + p.asesorIG, 0)),
    ]],
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.15 },
    headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 7, halign: "center", valign: "middle" },
    footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 8, halign: "right" },
    columnStyles: {
      0: { fontStyle: "bold" },
      1: { halign: "center" },
      2: { halign: "right", textColor: [0, 0, 0], fontStyle: "bold" },
      3: { halign: "right", textColor: [0, 0, 0], fontStyle: "bold" },
      4: { halign: "right", textColor: [C.secondary[0], C.secondary[1], C.secondary[2]], fontStyle: "bold" },
      5: { halign: "right", textColor: [C.secondary[0], C.secondary[1], C.secondary[2]], fontStyle: "bold" },
      6: { halign: "right", textColor: [C.success[0], C.success[1], C.success[2]], fontStyle: "bold" },
    }
  });

  // ── Tabla: Comisión Asesores por Empresa (IC / IG) ────────────────────
  /*   autoTable(doc, {
      startY: getY() + 10,
      margin: { left: M, right: M },
      head: [["EMPRESA", "COMISIÓN A CANCELAR A ASESORES"]],
      body: [
        ["INMOCONSTRUCCIONES (IC)", fmt(asesorICTotal)],
        ["INMOGESTION (IG)", fmt(asesorIGTotal)],
      ],
      foot: [[
        { content: "TOTAL A PAGAR ASESORES", styles: { halign: "right", fontStyle: "bold" } },
        fmt(asesorICTotal + asesorIGTotal),
      ]],
      theme: "grid",
      styles: { fontSize: 7, cellPadding: 2, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.15 },
      headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 6.5, halign: "center" },
      footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 7, halign: "right" },
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 80 },
        1: { halign: "right", fontStyle: "bold", textColor: [C.success[0], C.success[1], C.success[2]], cellWidth: 50 },
      }
    }); */

  asesoresReporte.forEach((asesor) => {
    doc.addPage();
    drawHeader(doc, periodo, generadoPor, fechaCorte);
    y = drawAsesorHeader(doc, asesor, 26);

    const filasAprobadas = asesor.filas.filter(f =>
      esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0)
    );

    const cambioRowIdx = new Set<number>();
    const observacionesCambio: string[] = [];
    const pageH = doc.internal.pageSize.getHeight();
    const pageW = doc.internal.pageSize.getWidth();
    const footerReserve = 14;
    const ajustesReserve = asesor.ajustes?.length
      ? 8 + 6 + asesor.ajustes.length * 5 + 14
      : 0;

    if (filasAprobadas.length > 0) {
      filasAprobadas.forEach((f, i) => {
        const obs = asciiArrowText(String(f.observaciones || ""));
        if (!obs.toUpperCase().startsWith("CAMBIO:")) return;
        cambioRowIdx.add(i);
        const p = parseCambioObservacion(obs);
        const ant = p.lote_anterior || "";
        const neu = p.lote_nuevo || String(f.inmueble || "");
        observacionesCambio.push(
          pdfSafe(
            ant && neu
              ? `OBSERVACIONES CAMBIO DEL LOTE ${ant} -> ${neu}`
              : `OBSERVACIONES CAMBIO DEL LOTE ${neu || f.inmueble || ""}`
          )
        );
      });

      const obsBlock =
        observacionesCambio.length > 0
          ? 6 + observacionesCambio.length * 3.2
          : 0;
      const availableH =
        pageH - y - footerReserve - obsBlock - ajustesReserve - 2;
      const scale = asesoresTableScale(filasAprobadas.length, availableH);
      const marginL = 10;
      const marginR = 14;
      const usableW = pageW - marginL - marginR;

      autoTable(doc, {
        startY: y,
        margin: { left: marginL, right: marginR, bottom: footerReserve },
        tableWidth: usableW,
        showHead: "firstPage",
        rowPageBreak: "auto",
        head: [["#", "LOTE", "PROYECTO", "CLIENTE", "P.VENTA", "ABONO", "% AB.", "COMISIÓN", "% COM.", "COM.CANCEL.", "% PAG.", "A PAGAR", "SALDO", "ESTADO"]],
        body: filasAprobadas.map((f, i) => {
          const estado = f.estado || "PENDIENTE";
          const abono = f.actual || 0;
          const pVenta = f.precio_venta || 0;
          const pctAbonos = pVenta > 0 ? (abono / pVenta * 100) : 0;
          const comision = f.comision || 0;
          const pagado = f.pagos_previos || 0;
          const pctPagado = comision > 0 ? (pagado / comision * 100) : 0;
          const proy = resolveProyecto(f.proyecto, f.inmueble);
          return [
            String(i + 1),
            pdfSafe(String(f.inmueble || "")),
            pdfSafe(proy),
            pdfSafe(String(f.cliente || "")),
            fmt(pVenta),
            fmt(abono),
            `${pctAbonos.toFixed(1)}%`,
            fmt(comision),
            `${(f.porcentaje || 0).toFixed(2)}%`,
            fmt(pagado),
            `${pctPagado.toFixed(1)}%`,
            fmt(f.monto_anticipo || 0),
            fmt(f.saldo || 0),
            estado,
          ];
        }),
        foot: [[
          { content: "TOTAL", colSpan: 5, styles: { halign: "right" } },
          `${fmt(filasAprobadas.reduce((s, f) => s + (f.actual || 0), 0))}`,
          "",
          `${fmt(filasAprobadas.reduce((s, f) => s + (f.comision || 0), 0))}`,
          "",
          "",
          "",
          `${fmt(filasAprobadas.reduce((s, f) => s + (f.monto_anticipo || 0), 0))}`,
          `${fmt(filasAprobadas.reduce((s, f) => s + (f.saldo || 0), 0))}`,
          "",
        ]],
        theme: "grid",
        styles: {
          fontSize: scale.fontSize,
          cellPadding: scale.pad,
          textColor: [C.text[0], C.text[1], C.text[2]],
          lineColor: [C.border[0], C.border[1], C.border[2]],
          lineWidth: 0.1,
          overflow: "ellipsize",
          minCellHeight: scale.minH,
          valign: "middle",
        },
        headStyles: {
          fillColor: [C.primary[0], C.primary[1], C.primary[2]],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: scale.headSize,
          cellPadding: scale.pad,
          halign: "center",
          valign: "middle",
        },
        footStyles: {
          fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]],
          textColor: [0, 0, 0],
          fontStyle: "bold",
          fontSize: scale.fontSize,
          halign: "right",
        },
        alternateRowStyles: { fillColor: [C.bg[0], C.bg[1], C.bg[2]] },
        columnStyles: {
          0: { cellWidth: usableW * 0.03, halign: "center" },
          1: { cellWidth: usableW * 0.08, cellPadding: { left: 4, right: 1, top: scale.pad, bottom: scale.pad } },
          2: { cellWidth: usableW * 0.12 },
          3: { cellWidth: usableW * 0.16 },
          4: { halign: "right", cellWidth: usableW * 0.07 },
          5: { halign: "right", cellWidth: usableW * 0.07 },
          6: { halign: "right", cellWidth: usableW * 0.05 },
          7: { halign: "right", cellWidth: usableW * 0.07 },
          8: { halign: "center", cellWidth: usableW * 0.05, fontStyle: "bold" },
          9: { halign: "right", cellWidth: usableW * 0.07, textColor: [C.warning[0], C.warning[1], C.warning[2]] },
          10: { halign: "right", cellWidth: usableW * 0.05 },
          11: { halign: "right", cellWidth: usableW * 0.07, textColor: [C.success[0], C.success[1], C.success[2]], fontStyle: "bold" },
          12: { halign: "right", cellWidth: usableW * 0.06 },
          13: { cellWidth: usableW * 0.08, halign: "center" },
        },
        didDrawCell: (data: any) => {
          if (data.section === "body" && data.column.index === 1 && cambioRowIdx.has(data.row.index)) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(Math.max(7, scale.fontSize + 1));
            doc.setTextColor(220, 38, 38);
            doc.text("*", data.cell.x + 1, data.cell.y + data.cell.height / 2 + 1.8);
          }
          if (data.section !== "body" || data.column.index !== 13) return;
          const rawEstado = String(data.cell.raw || "").split("\n")[0];
          const bg = estadoBg(rawEstado);
          const col = estadoColor(rawEstado);
          const badgeW = Math.min(20, data.cell.width - 1.5);
          const badgeH = Math.min(scale.badgeH, data.cell.height - 1);
          const bx = data.cell.x + (data.cell.width - badgeW) / 2;
          const by = data.cell.y + (data.cell.height - badgeH) / 2;
          fill(doc, bg);
          doc.roundedRect(bx, by, badgeW, badgeH, 1, 1, "F");
          doc.setFontSize(scale.badgeFs);
          doc.setFont("helvetica", "bold");
          txt(doc, col);
          doc.text(rawEstado, bx + badgeW / 2, by + badgeH * 0.72, { align: "center" });
        },
      });
      y = (doc as any).lastAutoTable?.finalY ?? y;

      if (observacionesCambio.length > 0) {
        y += 3;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(220, 38, 38);
        doc.text("*", marginL, y);
        doc.setTextColor(0, 0, 0);
        doc.text("Observaciones", marginL + 4, y);
        y += 3.2;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6);
        observacionesCambio.forEach((nota) => {
          const line = doc.splitTextToSize(`* ${nota}`, usableW);
          doc.text(line[0], marginL, y);
          y += 3;
        });
      }
    }

    if (asesor.ajustes?.length) {
      y = drawAjustesAsesorTable(doc, asesor, y + 4);
    }
  });

  if (rawRows && rawRows.length > 0) {
    drawPendientesSaldosGroup(doc, asesores, periodo, fechaCorte);
    drawProyectosGroup(doc, rawRows, periodo, fechaCorte);
    drawCambiosGroup(doc, rawRows, periodo, fechaCorte);
    drawSupervisorGroup(doc, rawRows, periodo, fechaCorte);
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    drawFooter(doc, i, totalPages, isCierre);
  }

  return doc;
}

function drawProyectosGroup(doc: jsPDF, rows: any[], periodo: string, fechaCorte?: string) {
  const grupos: Record<string, { r: any, asesores: any[] }[]> = {};

  // Lotes / proyectos a pagar en este período (incluye SALDO con por_pagar > 0)
  rows
    .filter((r) => esRawRowAPagarPeriodo(r))
    .forEach((r) => {
    const proy = resolveProyecto(r.proyecto, r.inmueble);
    r.proyecto = proy;

    const asesoresValidos = [
      { emp: String(r.empresa_asesor1 || r.empresa1 || "").toUpperCase(), n: r.asesor1 || r.nombre_asesor1, c: r.comision_asesor1, p: r.pagada_a1 || r.pagada_asesor1, pp: r.por_pagar_asesor1 },
      { emp: String(r.empresa_asesor2 || r.empresa2 || "").toUpperCase(), n: r.asesor2 || r.nombre_asesor2, c: r.comision_asesor2, p: r.pagada_a2 || r.pagada_asesor2, pp: r.por_pagar_asesor2 },
      { emp: String(r.empresa_asesor3 || r.empresa3 || "").toUpperCase(), n: r.asesor3 || r.nombre_asesor3, c: r.comision_asesor3, p: r.pagada_a3 || r.pagada_asesor3, pp: r.por_pagar_asesor3 },
      { emp: String(r.empresa_asesor4 || r.empresa4 || "").toUpperCase(), n: r.asesor4 || r.nombre_asesor4, c: r.comision_asesor4, p: r.pagada_a4 || r.pagada_asesor4, pp: r.por_pagar_asesor4 },
    ].filter(a => a.n && String(a.n).trim() !== "" && String(a.n).toUpperCase() !== "NA" && parseFloat(String(a.c)) > 0);

    const porEmpresa: Record<string, any[]> = {};

    if (asesoresValidos.length === 0) {
      let eMain = String(r.empresa_asesor1 || r.empresa1 || r.empresa || "SIN EMPRESA").toUpperCase();
      if (eMain === "IC") eMain = "INMOCONSTRUCCIONES";
      if (eMain === "IG") eMain = "INMOGESTION";
      porEmpresa[eMain] = [];
    } else {
      asesoresValidos.forEach(a => {
        let e = a.emp || String(r.empresa_asesor1 || r.empresa1 || r.empresa || "SIN EMPRESA").toUpperCase();
        if (e === "IC") e = "INMOCONSTRUCCIONES";
        if (e === "IG") e = "INMOGESTION";
        if (!porEmpresa[e]) porEmpresa[e] = [];
        porEmpresa[e].push(a);
      });
    }

    Object.entries(porEmpresa).forEach(([emp, asesoresDeEmpresa]) => {
      const key = `${proy}|${emp}`;
      if (!grupos[key]) grupos[key] = [];
      grupos[key].push({ r, asesores: asesoresDeEmpresa });
    });
  });

  sortProyectoEmpresaKeys(Object.keys(grupos)).forEach((key) => {
    doc.addPage();
    drawHeader(doc, periodo, "Admin", fechaCorte);

    const prData = grupos[key];
    const r0 = prData[0].r;
    const proy = resolveProyecto(r0.proyecto, r0.inmueble);
    const empReal = key.split('|')[1];

    let y = 28;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(`PROYECTO ${String(proy).toUpperCase()} ( ${String(empReal).toUpperCase()} )`, M, y);
    y += 6;

    const hayPendientes = prData.some(
      ({ r }) => String(r.estado || "").trim().toUpperCase() === "PENDIENTE"
    );
    if (hayPendientes) {
      fill(doc, [255, 224, 178]);
      stroke(doc, C.border);
      doc.rect(M, y - 3, 4, 4, "FD");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(124, 45, 18);
      doc.text(
        "Fila resaltada = lote PENDIENTE (no se liquida este período; no consta en el reporte por asesor).",
        M + 6,
        y
      );
      doc.setTextColor(0, 0, 0);
      y += 5;
    }

    const body: any[] = [];
    let rowIndex = 0;

    prData.forEach(({ r, asesores }) => {
      rowIndex++;
      const pVenta = parseFloat(r.precio_venta) || 0;
      const oAnt = parseFloat(r.anterior) || 0;
      const oAct = parseFloat(r.actual) || 0;

      const inmo = calcComisionInmobiliaria(r, empReal);
      const mk = (v: string) =>
        inmo.highlightPendiente
          ? {
              content: v,
              styles: { fillColor: [255, 224, 178], textColor: [124, 45, 18] },
            }
          : v;

      const ocultarVendedorPp =
        String(r.estado || "").trim().toUpperCase() === "PENDIENTE";
      const obsTexto = (base: string) =>
        inmo.highlightPendiente
          ? `PENDIENTE${base ? ` - ${base}` : ""}`
          : base;

      let firstValid = true;

      if (asesores.length === 0) {
        body.push([
          mk(String(rowIndex)), mk(r.inmueble || ""), mk(String(r.cliente || "")), mk(fmt(pVenta)), mk(fmt(oAnt)), mk(fmt(oAct)), mk(fmt(inmo.comision)), mk(fmt(inmo.pagada)), mk(fmt(inmo.porPagar)), mk(fmt(inmo.saldo)),
          mk(fmt(0)), mk(fmt(0)), mk(fmt(0)), mk(fmt(0)), mk(obsTexto(pdfSafe(String(r.observaciones || "")))), mk("")
        ]);
      } else {
        asesores.forEach((as: any) => {
          const cVend = parseFloat(as.c) || 0;
          const pVend = parseFloat(as.p) || 0;
          const ppVend = ocultarVendedorPp ? 0 : (parseFloat(as.pp) || 0);
          const nVend = String(as.n || "");
          const sVend = cVend - pVend - ppVend;

          body.push([
            mk(firstValid ? String(rowIndex) : ""),
            mk(firstValid ? (r.inmueble || "") : ""),
            mk(firstValid ? String(r.cliente || "") : ""),
            mk(firstValid ? fmt(pVenta) : ""),
            mk(firstValid ? fmt(oAnt) : ""),
            mk(firstValid ? fmt(oAct) : ""),
            mk(firstValid ? fmt(inmo.comision) : ""),
            mk(firstValid ? fmt(inmo.pagada) : ""),
            mk(firstValid ? fmt(inmo.porPagar) : ""),
            mk(firstValid ? fmt(inmo.saldo) : ""),
            mk(fmt(cVend)),
            mk(fmt(pVend)),
            mk(fmt(ppVend)),
            mk(fmt(sVend)),
            mk(firstValid ? obsTexto(pdfSafe(String(r.observaciones || ""))) : ""),
            mk(nVend.length > 22 ? nVend.slice(0, 22) + "..." : pdfSafe(nVend)),
          ]);
          firstValid = false;
        });
      }
    });

    const sum = (idx: number) => {
      const total = body.reduce((acc, row) => {
        let cell = row[idx];
        if (cell && typeof cell === "object" && "content" in cell) cell = cell.content;
        if (!cell) return acc;
        const val = parseFloat(String(cell).replace(/\./g, "").replace(/,/g, "."));
        return acc + (isNaN(val) ? 0 : val);
      }, 0);
      return fmt(total);
    };

    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [
        [
          { content: "", colSpan: 6, styles: { fillColor: [255, 255, 255] } },
          { content: "COMISIÓN INMOBILIARIA", colSpan: 4, styles: { halign: "center" } },
          { content: "VENDEDOR", colSpan: 4, styles: { halign: "center" } },
          { content: "", colSpan: 2, styles: { fillColor: [255, 255, 255] } }
        ],
        [
          "#", "INMUEBLE", "CLIENTE", "PRECIO VENTA", "ANTERIOR", "ACTUAL",
          "COMISION", "COMISION CANCELADA", "POR PAGAR", "SALDO",
          "COMISION", "COMISION CANCELADA", "POR PAGAR", "SALDO",
          "OBSERVACION", "ASESOR"
        ]
      ],
      body,
      foot: [[
        { content: "TOTAL", colSpan: 3, styles: { halign: "right" } }, sum(3), sum(4), sum(5),
        sum(6), sum(7), sum(8), sum(9),
        sum(10), sum(11), sum(12), sum(13),
        "", ""
      ]],
      theme: "grid",
      styles: { fontSize: 5, cellPadding: 1, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.1 },
      headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 4.5, halign: "center" },
      footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 5.5, halign: "right" },
      columnStyles: {
        0: { cellWidth: 5, halign: "center" },
        1: { cellWidth: 12 },
        2: { cellWidth: 38 },
        3: { halign: "right", cellWidth: 15 },
        4: { halign: "right", cellWidth: 15 },
        5: { halign: "right", cellWidth: 15 },
        6: { halign: "right", cellWidth: 14 },
        7: { halign: "right", cellWidth: 14 },
        8: { halign: "right", cellWidth: 14 },
        9: { halign: "right", cellWidth: 14 },
        10: { halign: "right", cellWidth: 13 },
        11: { halign: "right", cellWidth: 13 },
        12: { halign: "right", cellWidth: 14 },
        13: { halign: "right", cellWidth: 14 },
        14: { cellWidth: 18 },
        15: { cellWidth: 42, fontStyle: "bold" },
      }
    });
  });
}

function drawCambiosGroup(
  doc: jsPDF,
  rows: any[],
  periodo: string,
  fechaCorte?: string
) {
  const cambios = extractCambiosFromRows(rows);
  if (!cambios.length) return;

  doc.addPage();
  drawHeader(doc, periodo, "Admin", fechaCorte);

  let y = 28;
  const marginL = 8;
  const marginR = 8;
  const pageW = doc.internal.pageSize.getWidth();
  const usable = pageW - marginL - marginR;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text("CAMBIOS DE LOTE", marginL, y);
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(80, 80, 80);
  doc.text(
    `${cambios.length} cambio${cambios.length === 1 ? "" : "s"} en el período`,
    marginL,
    y
  );
  y += 4;

  const totalDiff = cambios.reduce((s, c) => s + c.diferencia_precio, 0);
  const totalPagar = cambios.reduce((s, c) => s + c.total_a_pagar, 0);

  autoTable(doc, {
    startY: y,
    margin: { left: marginL, right: marginR },
    tableWidth: usable,
    head: [
      [
        "#",
        "LOTE ANT.",
        "LOTE NUEVO",
        "PROYECTO",
        "CLIENTE",
        "P. ANTERIOR",
        "P. NUEVO",
        "DIFF. PRECIO",
        "TOTAL A PAGAR",
        "ASESORES",
        "EMP.",
        "ESTADO",
        "OBS.",
      ],
    ],
    body: cambios.map((c, i) => [
      String(i + 1),
      pdfSafe(c.lote_anterior),
      pdfSafe(c.lote_nuevo),
      pdfSafe(c.proyecto),
      pdfSafe(c.cliente),
      fmt(c.precio_anterior),
      fmt(c.precio_nuevo),
      fmt(c.diferencia_precio),
      fmt(c.total_a_pagar),
      pdfSafe(c.asesores),
      pdfSafe(c.empresas),
      c.estado,
      pdfSafe(c.observaciones),
    ]),
    foot: [
      [
        {
          content: "TOTAL",
          colSpan: 5,
          styles: { halign: "right" },
        },
        "",
        "",
        fmt(totalDiff),
        fmt(totalPagar),
        "",
        "",
        "",
        "",
      ],
    ],
    theme: "grid",
    styles: {
      fontSize: 6,
      cellPadding: 1.2,
      textColor: [C.text[0], C.text[1], C.text[2]],
      lineColor: [C.border[0], C.border[1], C.border[2]],
      lineWidth: 0.1,
      overflow: "linebreak",
      valign: "middle",
    },
    headStyles: {
      fillColor: [194, 65, 12],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 5.5,
      halign: "center",
      valign: "middle",
    },
    footStyles: {
      fillColor: [255, 237, 213],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      fontSize: 6,
      halign: "right",
    },
    columnStyles: {
      0: { cellWidth: usable * 0.025, halign: "center" },
      1: { cellWidth: usable * 0.055, fontStyle: "bold" },
      2: { cellWidth: usable * 0.055, fontStyle: "bold" },
      3: { cellWidth: usable * 0.105 },
      4: { cellWidth: usable * 0.13 },
      5: { halign: "right", cellWidth: usable * 0.065 },
      6: { halign: "right", cellWidth: usable * 0.065 },
      7: { halign: "right", cellWidth: usable * 0.065 },
      8: { halign: "right", cellWidth: usable * 0.07 },
      9: { cellWidth: usable * 0.115 },
      10: { cellWidth: usable * 0.035, halign: "center" },
      11: { cellWidth: usable * 0.065, halign: "center" },
      12: { cellWidth: usable * 0.15 },
    },
  });
}

function drawSupervisorGroup(doc: jsPDF, rows: any[], periodo: string, fechaCorte?: string) {
  const supervisorRows = rows
    .map((r) => ({
      ...r,
      proyecto: resolveProyecto(r.proyecto, r.inmueble),
      por_pagar_superv:
        parseFloat(r.por_pagar_superv) ||
        parseFloat(r.por_pagar_supervisor) ||
        0,
      comision_sup:
        parseFloat(r.comision_sup) || parseFloat(r.comision_supervisor) || 0,
      pagada_sup:
        parseFloat(r.pagada_sup) || parseFloat(r.pagada_supervisor) || 0,
      saldo_sup: parseFloat(r.saldo_sup) || parseFloat(r.saldo_supervisor) || 0,
      asesor1: r.asesor1 || r.nombre_asesor1 || "",
      asesor2: r.asesor2 || r.nombre_asesor2 || "",
      asesor3: r.asesor3 || r.nombre_asesor3 || "",
    }))
    .filter((r) => {
      const pSup = parseFloat(r.por_pagar_superv) || 0;
      if (pSup <= 0) return false;
      // Misma regla que asesores: PENDIENTE no entra al reporte de supervisor
      return esLoteAPagarPeriodo(r.estado, pSup);
    })
    .sort((a, b) => {
      const pa = String(a.proyecto || "");
      const pb = String(b.proyecto || "");
      if (pa !== pb) {
        const ordered = sortProyectosByOrder([pa, pb]);
        return ordered[0] === pa ? -1 : 1;
      }
      return String(a.inmueble || "").localeCompare(String(b.inmueble || ""));
    });

  if (supervisorRows.length === 0) return;

  const tieneAsesor3 = supervisorRows.some((r) => {
    const n = String(r.asesor3 || "")
      .trim()
      .toUpperCase();
    return n !== "" && n !== "NA" && n !== "-";
  });

  doc.addPage();
  drawHeader(doc, periodo, "Admin", fechaCorte);

  let y = 28;

  fill(doc, C.warning);
  doc.rect(M, y, 65, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text("COMISIONES SUPERVISOR", M + 32, y + 5, { align: "center", baseline: "middle" });

  fill(doc, [245, 158, 11]);
  doc.rect(M + 90, y, 30, 8, "F");
  doc.setTextColor(255, 255, 255);
  doc.text("SUPERVISOR", M + 105, y + 5, { align: "center", baseline: "middle" });

  doc.setTextColor(0, 0, 0);
  doc.setFontSize(8);
  doc.text("JHOANNA ALCAZAR", M + 125, y + 5, { baseline: "middle" });

  y += 12;

  const body = supervisorRows.map((r) => {
    const row = [
      r.proyecto || "",
      r.inmueble || "",
      r.cliente || "",
      fmt(r.precio_venta || 0),
      fmt(r.actual || 0),
      `${(parseFloat(r.porcentaje_supervisor || 0)).toFixed(2)}`,
      fmt(r.comision_sup || 0),
      fmt(r.pagada_sup || 0),
      fmt(r.por_pagar_superv || 0),
      (parseFloat(r.saldo_sup) || 0) > 0 ? fmt(r.saldo_sup) : "-",
      r.asesor1 || "",
      r.asesor2 || "",
    ];
    if (tieneAsesor3) row.push(r.asesor3 || "");
    return row;
  });

  const head = [
    "PROYECTO",
    "INMUEBLE",
    "CLIENTE",
    "PRECIO VENTA",
    "ABONOS",
    "% SUPERVISOR",
    "COMISION SUPERVISOR",
    "COMISION PAGADA",
    "VALOR A PAGAR",
    "SALDO PENDIENTE",
    "ASESOR 1",
    "ASESOR 2",
    ...(tieneAsesor3 ? ["ASESOR 3"] : []),
  ];

  const fieldMap: Record<number, string> = {
    3: "precio_venta",
    4: "actual",
    6: "comision_sup",
    7: "pagada_sup",
    8: "por_pagar_superv",
    9: "saldo_sup"
  };

  const sum = (idx: number) => {
    const field = fieldMap[idx];
    if (!field) return "";
    const total = supervisorRows.reduce((acc, row) => acc + (parseFloat(row[field]) || 0), 0);
    return fmt(total);
  };

  const footAsesores = tieneAsesor3 ? ["", "", ""] : ["", ""];

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [head],
    body,
    foot: [[
      { content: "TOTAL", colSpan: 3, styles: {halign: "right" } },
      sum(3), sum(4), "", sum(6), sum(7), sum(8), sum(9), ...footAsesores
    ]],
    theme: "grid",
    styles: { fontSize: 5, cellPadding: 1, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.1 },
    headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 4.5,halign: "center" },
    footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 5.5,halign: "right" },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 12 },
      2: { cellWidth: 35 },
      3: { cellWidth: 15,halign: "right" },
      4: { cellWidth: 15,halign: "right" },
      5: { cellWidth: 14,halign: "right" },
      6: { cellWidth: 16,halign: "right" },
      7: { cellWidth: 16,halign: "right" },
      8: { cellWidth: 16,halign: "right" },
      9: { cellWidth: 16,halign: "right" },
      10: { cellWidth: tieneAsesor3 ? 28 : 40 },
      11: { cellWidth: tieneAsesor3 ? 28 : 40 },
      ...(tieneAsesor3 ? { 12: { cellWidth: 28 } } : {}),
    }
  });
}

function drawPendientesSaldosGroup(doc: jsPDF, asesores: AsesorLiquidacion[], periodo: string, fechaCorte?: string) {
  const allPendientes = asesores.flatMap(a =>
    a.filas
      .filter(f => esFilaPendienteOSaldoReporte(f.estado, f.monto_anticipo || 0, f.saldo || 0))
      .map(f => ({ ...f, asesorNombre: a.nombre, empresaA: a.empresa }))
  );

  if (allPendientes.length === 0) return;

  doc.addPage();
  drawHeader(doc, periodo, "Admin", fechaCorte);

  let y = 28;

  fill(doc, C.primary);
  doc.rect(M, y, 70, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text("LOTES CON PENDIENTES Y SALDOS", M + 35, y + 5, { align: "center", baseline: "middle" });

  y += 12;

  autoTable(doc, {
    startY: y,
    margin: { left: 10, right: 10 },
    tableWidth: "auto",
    head: [["#", "LOTE", "PROYECTO", "CLIENTE", "P.VENTA", "ABONO", "% AB.", "COMISIÓN", "% COM.", "COM.CANCEL.", "% PAG.", "A PAGAR", "SALDO", "ESTADO", "ASESOR"]],
    body: allPendientes.map((f, i) => {
      // En este reporte los lotes que no se pagan pero conservan comisión
      // por cobrar se rotulan como SALDO (no "PAGO PARCIAL").
      const estado = f.estado === "PAGO PARCIAL" ? "SALDO" : f.estado || "PENDIENTE";
      const abono = f.actual || 0;
      const pVenta = f.precio_venta || 0;
      const pctAbonos = pVenta > 0 ? (abono / pVenta * 100) : 0;
      const comision = f.comision || 0;
      const pagado = f.pagos_previos || 0;
      const pctPagado = comision > 0 ? (pagado / comision * 100) : 0;
      const proyResolved = resolveProyecto(f.proyecto, f.inmueble);
      const proyTxt = proyResolved.length > 24 ? proyResolved.slice(0, 23) + "..." : proyResolved;
      const cliTxt = (f.cliente || "").length > 38 ? (f.cliente || "").slice(0, 37) + "..." : (f.cliente || "");

      const aseTxt = ((f as any).asesorNombre || "").length > 22 ? ((f as any).asesorNombre || "").slice(0, 21) + "..." : ((f as any).asesorNombre || "");
      const empSufx = (f as any).empresaA ? ` - ${(f as any).empresaA}` : "";

      return [
        String(i + 1),
        pdfSafe(f.inmueble || ""),
        pdfSafe(proyTxt),
        pdfSafe(cliTxt),
        fmt(pVenta),
        fmt(abono),
        `${pctAbonos.toFixed(1)}%`,
        fmt(comision),
        `${(f.porcentaje || 0).toFixed(2)}%`,
        fmt(pagado),
        `${pctPagado.toFixed(1)}%`,
        fmt(f.monto_anticipo || 0),
        fmt(f.saldo || 0),
        estado,
        pdfSafe(`${aseTxt}${empSufx}`)
      ];
    }),
    foot: [[
      { content: "TOTAL", colSpan: 5, styles: { halign: "right" } },
      `${fmt(allPendientes.reduce((s, f) => s + (f.actual || 0), 0))}`,
      "",
      `${fmt(allPendientes.reduce((s, f) => s + (f.comision || 0), 0))}`,
      "",
      `${fmt(allPendientes.reduce((s, f) => s + (f.pagos_previos || 0), 0))}`,
      "",
      `${fmt(allPendientes.reduce((s, f) => s + (f.monto_anticipo || 0), 0))}`,
      `${fmt(allPendientes.reduce((s, f) => s + (f.saldo || 0), 0))}`,
      "",
      ""
    ]],
    theme: "grid",
    styles: { fontSize: 5, cellPadding: 1.5, textColor: [C.text[0], C.text[1], C.text[2]], lineColor: [C.border[0], C.border[1], C.border[2]], lineWidth: 0.15, overflow: "ellipsize" },
    headStyles: { fillColor: [C.primary[0], C.primary[1], C.primary[2]], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 5, halign: "center", valign: "middle" },
    footStyles: { fillColor: [C.primaryLight[0], C.primaryLight[1], C.primaryLight[2]], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 5, halign: "right" },
    columnStyles: {
      0: { cellWidth: 5, halign: "center" },
      1: { cellWidth: 12 },
      2: { cellWidth: 32 },
      3: { cellWidth: 44 },
      4: { halign: "right", cellWidth: 15 },
      5: { halign: "right", cellWidth: 15 },
      6: { halign: "right", cellWidth: 10 },
      7: { halign: "right", cellWidth: 14 },
      8: { halign: "right", cellWidth: 11 },
      9: { halign: "right", cellWidth: 15 },
      10: { halign: "right", cellWidth: 11 },
      11: { halign: "right", cellWidth: 15 },
      12: { halign: "right", cellWidth: 15 },
      13: { cellWidth: 20, halign: "center" },
      14: { cellWidth: 36 },
    },
    didDrawCell: (data: any) => {
      if (data.section !== "body" || data.column.index !== 13) return;
      const rawEstado = String(data.cell.raw || "").split("\n")[0];
      const bg = estadoBg(rawEstado);
      const col = estadoColor(rawEstado);
      const cellX = data.cell.x;
      const cellY = data.cell.y;
      const cellW = data.cell.width;
      const cellH = data.cell.height;
      const badgeW = Math.min(20, cellW - 2);
      const badgeH = 5;
      const bx = cellX + (cellW - badgeW) / 2;
      const by = cellY + (cellH - badgeH) / 2;
      fill(doc, bg);
      doc.roundedRect(bx, by, badgeW, badgeH, 1.5, 1.5, "F");
      doc.setFontSize(4.5);
      doc.setFont("helvetica", "bold");
      txt(doc, col);
      doc.text(rawEstado, bx + badgeW / 2, by + 3.5, { align: "center" });
    },
  });
}

