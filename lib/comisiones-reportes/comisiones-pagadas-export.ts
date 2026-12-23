// Excel y PDF del "Dashboard de comisiones" y de su reporte "Comisiones pagadas"
// (antes utils/ventas/comisiones/reportePagadoExport.ts de la intranet vieja). Sin
// librerías nuevas: Excel con xlsx-mini (jszip) y PDF con jspdf + tabla-pdf.

import jsPDF from "jspdf"

import type {
  DashboardComisiones,
  GrupoLiquidado,
  HistorialLote,
  ReporteLiquidado,
  ResumenVentasItem,
} from "@/lib/api/comisiones-api"

import autoTable from "./tabla-pdf"
import * as XLSX from "./xlsx-mini"

const fmt = (n: number) =>
  n.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const hoy = () => new Date().toISOString().slice(0, 10)
const suma = (filas: GrupoLiquidado[], campo: keyof GrupoLiquidado) =>
  r2(filas.reduce((s, f) => s + Number(f[campo] || 0), 0))

const borde = { style: "thin" }
const estiloEncabezado: XLSX.EstiloCelda = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10 },
  fill: { fgColor: { rgb: "1E40AF" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: { top: borde, bottom: borde, left: borde, right: borde },
}
const estiloTotal: XLSX.EstiloCelda = {
  font: { bold: true },
  fill: { fgColor: { rgb: "F1F5F9" } },
}

/** Hoja con título, subtítulo, encabezado azul y fila TOTAL en negrita. */
function hoja(
  titulo: string,
  subtitulo: string,
  encabezados: string[],
  filas: (string | number)[][],
  total: (string | number)[] | null,
  anchos: number[]
): XLSX.WorkSheet {
  const aoa: (string | number)[][] = [[titulo], [subtitulo], [], encabezados, ...filas]
  if (total) aoa.push(total)
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  if (ws.A1) ws.A1.s = { font: { bold: true, sz: 12 } }
  encabezados.forEach((_, c) => {
    const celda = ws[XLSX.utils.encode_cell({ r: 3, c })]
    if (celda) celda.s = estiloEncabezado
  })
  if (total) {
    const r = 4 + filas.length
    total.forEach((_, c) => {
      const celda = ws[XLSX.utils.encode_cell({ r, c })]
      if (celda) celda.s = estiloTotal
    })
  }
  ws["!cols"] = anchos.map((wch) => ({ wch }))
  return ws
}

// Gráficos nativos de Excel junto a cada tabla (ver xlsx-mini). Los datos de `hoja()`
// empiezan en la fila 5 (índice 4) y el encabezado está en la fila 4 (índice 3).
const FILA_ENCABEZADO = 3
const FILA_DATOS = 4

function conGrafico(
  ws: XLSX.WorkSheet,
  filas: number,
  g: Pick<XLSX.GraficoHoja, "tipo" | "titulo" | "columnasSeries"> & {
    ancla?: XLSX.GraficoHoja["ancla"]
    maximo?: number
    formato?: string
  }
) {
  if (filas <= 0) return ws
  const usadas = Math.min(filas, g.maximo ?? filas)
  const columnas = (ws["!cols"] ?? []).length
  ws["!graficos"] = [
    ...(ws["!graficos"] ?? []),
    {
      tipo: g.tipo,
      titulo: g.titulo,
      formato: g.formato,
      filaDesde: FILA_DATOS,
      filaHasta: FILA_DATOS + usadas - 1,
      columnaCategorias: 0,
      columnasSeries: g.columnasSeries,
      filaNombres: FILA_ENCABEZADO,
      // Por defecto, a la derecha de la tabla.
      ancla: g.ancla ?? { col: columnas + 1, fila: FILA_ENCABEZADO, columnas: 9, filas: 20 },
    },
  ]
  return ws
}

/** Hoja de resumen con un bloque "Distribución" (IC/IG/supervisor) y su gráfico de dona. */
function hojaResumen(
  titulo: string,
  subtitulo: string,
  encabezados: string[],
  filas: (string | number)[][],
  anchos: number[],
  k: ReporteLiquidado["kpis"]
) {
  const distribucion: [string, number][] = [
    ["Asesores IC", k.asesoresIC],
    ["Asesores IG", k.asesoresIG],
    ["Inmobiliaria IC", k.inmobiliariaIC],
    ["Inmobiliaria IG", k.inmobiliariaIG],
    ["Supervisor", k.supervisor],
  ]
  const filaTitulo = FILA_DATOS + filas.length + 1
  const ws = hoja(titulo, subtitulo, encabezados, [...filas, [], ["Distribución", "Monto"], ...distribucion], null, anchos)
  for (const c of [0, 1]) {
    const celda = ws[XLSX.utils.encode_cell({ r: filaTitulo, c })]
    if (celda) celda.s = estiloEncabezado
  }
  ws["!graficos"] = [
    {
      tipo: "dona",
      titulo: "Distribución de lo liquidado",
      filaDesde: filaTitulo + 1,
      filaHasta: filaTitulo + distribucion.length,
      columnaCategorias: 0,
      columnasSeries: [1],
      filaNombres: filaTitulo,
      ancla: { col: 3, fila: FILA_ENCABEZADO, columnas: 8, filas: 20 },
    },
  ]
  return ws
}

const ENC_IC_IG = [
  "Concepto", "Asesores IC", "Asesores IG", "Inmobiliaria IC", "Inmobiliaria IG",
  "Supervisor", "Total pagado", "Lotes",
]

function hojaIcIg(titulo: string, subtitulo: string, grupos: GrupoLiquidado[], grafico: "area" | "columnas" | "dona") {
  const ws = hoja(
    titulo,
    subtitulo,
    ENC_IC_IG,
    grupos.map((g) => [
      g.etiqueta, g.asesoresIC, g.asesoresIG, g.inmobiliariaIC, g.inmobiliariaIG,
      g.supervisor, g.total, g.lotes,
    ]),
    [
      "TOTAL", suma(grupos, "asesoresIC"), suma(grupos, "asesoresIG"),
      suma(grupos, "inmobiliariaIC"), suma(grupos, "inmobiliariaIG"),
      suma(grupos, "supervisor"), suma(grupos, "total"), "",
    ],
    [28, 13, 13, 14, 14, 12, 14, 8]
  )
  return grafico === "dona"
    ? conGrafico(ws, grupos.length, { tipo: "torta", titulo: "Total pagado por proyecto", columnasSeries: [6] })
    : conGrafico(ws, grupos.length, {
        tipo: grafico === "area" ? "areaApilada" : "columnasApiladas",
        titulo: titulo,
        columnasSeries: [1, 2, 3, 4, 5],
      })
}

function hojaEmpresa(subtitulo: string, grupos: GrupoLiquidado[]) {
  const ws = hoja(
    "Pagado por empresa",
    subtitulo,
    ["Empresa", "Asesores", "Inmobiliaria", "Supervisor", "Total pagado", "Lotes"],
    grupos.map((g) => [g.etiqueta, g.asesores, g.inmobiliaria, g.supervisor, g.total, g.lotes]),
    ["TOTAL", suma(grupos, "asesores"), suma(grupos, "inmobiliaria"), suma(grupos, "supervisor"), suma(grupos, "total"), ""],
    [28, 14, 14, 12, 14, 8]
  )
  return conGrafico(ws, grupos.length, {
    tipo: "columnasApiladas",
    titulo: "Asesores vs inmobiliaria por empresa",
    columnasSeries: [1, 2, 3],
  })
}

function hojaResumenVentas(
  titulo: string,
  subtitulo: string,
  items: ResumenVentasItem[],
  grafico: "dona" | "barras" | "columnas"
) {
  const cantidad = items.reduce((s, i) => s + i.cantidad, 0)
  const ws = hoja(
    titulo,
    subtitulo,
    ["Concepto", "Ventas", "Monto", "% ventas"],
    items.map((i) => [i.etiqueta, i.cantidad, i.monto, `${cantidad ? ((i.cantidad / cantidad) * 100).toFixed(1) : 0}%`]),
    ["TOTAL", cantidad, r2(items.reduce((s, i) => s + i.monto, 0)), ""],
    [30, 10, 16, 10]
  )
  return conGrafico(ws, items.length, {
    tipo: grafico,
    titulo: grafico === "barras" ? `${titulo} (top 10)` : titulo,
    columnasSeries: [1],
    maximo: grafico === "barras" ? 10 : undefined,
  })
}

function filasKpis(k: ReporteLiquidado["kpis"]): (string | number)[][] {
  return [
    ["Total pagado", k.totalPagado],
    ["Asesores IC", k.asesoresIC],
    ["Asesores IG", k.asesoresIG],
    ["Asesores (total)", k.totalAsesores],
    ["Inmobiliaria IC", k.inmobiliariaIC],
    ["Inmobiliaria IG", k.inmobiliariaIG],
    ["Inmobiliaria (total)", k.totalInmobiliaria],
    ["Supervisor", k.supervisor],
    ["Meses con cierre", k.mesesConCierre],
    ["Proyectos", k.proyectos],
    ["Empresas", k.empresas],
    ["Lotes", k.lotes],
  ]
}

// ───────────────────────────────────────────── Dashboard (botón Excel)

export async function exportarDashboardExcel(d: DashboardComisiones) {
  const sub = `Año ${d.anio} · Emisión: ${new Date().toLocaleString("es-EC")}`
  const k = d.liquidado.kpis
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    wb,
    hojaResumen(
      "GRUPO ANCON — DASHBOARD DE COMISIONES",
      sub,
      ["Indicador", "Valor"],
      [
        ["Total liquidado (Inmob. IC/IG + Supervisor)", r2(k.inmobiliariaIC + k.inmobiliariaIG + k.supervisor)],
        ...filasKpis(k),
        ["Ventas registradas", d.ventas.totales.ventas],
        ["Monto de ventas", d.ventas.totales.monto],
      ],
      [42, 16],
      k
    ),
    "Resumen"
  )
  XLSX.utils.book_append_sheet(wb, hojaResumenVentas("Ventas por tipo de venta", sub, d.ventas.porTipoVenta, "dona"), "Tipo de venta")
  XLSX.utils.book_append_sheet(wb, hojaResumenVentas("Ventas por dato de venta", sub, d.ventas.porDatoVenta, "barras"), "Dato de venta")
  XLSX.utils.book_append_sheet(wb, hojaResumenVentas("Ventas por lugar (venta en)", sub, d.ventas.porVentaEn, "dona"), "Venta en")
  XLSX.utils.book_append_sheet(wb, hojaResumenVentas("Ventas por mes", sub, d.ventas.porMes, "columnas"), "Ventas por mes")
  XLSX.utils.book_append_sheet(wb, hojaIcIg("Comisiones liquidadas por mes", sub, d.liquidado.porMes, "area"), "Liquidado por mes")
  XLSX.utils.book_append_sheet(wb, hojaIcIg("Comisiones liquidadas por proyecto", sub, d.liquidado.porProyecto, "dona"), "Por proyecto")
  XLSX.utils.book_append_sheet(wb, hojaEmpresa(sub, d.liquidado.porEmpresa), "Por empresa")
  const series = d.liquidado.asesoresSeries
  const meses = d.liquidado.porAsesorMes
  const wsAsesores = hoja(
    "Comisiones a asesores por mes (top 8 + Otros)",
    sub,
    ["Mes", ...series],
    meses.map((m) => [m.mes, ...series.map((a) => m.valores[a] ?? 0)]),
    ["TOTAL", ...series.map((a) => r2(meses.reduce((s, m) => s + (m.valores[a] ?? 0), 0)))],
    [16, ...series.map(() => 18)]
  )
  // Tabla ancha: el gráfico va debajo (después de la fila TOTAL).
  conGrafico(wsAsesores, meses.length, {
    tipo: "columnasApiladas",
    titulo: "Comisiones a asesores por mes",
    columnasSeries: series.map((_, i) => i + 1),
    ancla: { col: 0, fila: FILA_DATOS + meses.length + 2, columnas: Math.min(series.length + 1, 8), filas: 24 },
  })
  XLSX.utils.book_append_sheet(wb, wsAsesores, "Por asesor y mes")
  await XLSX.writeFile(wb, `dashboard_comisiones_${d.anio}_${hoy()}.xlsx`)
}

// ───────────────────────────────────────────── Comisiones pagadas

export async function exportarReportePagadoExcel(data: ReporteLiquidado, periodoTxt: string) {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    wb,
    hojaResumen(
      "REPORTE DE COMISIONES PAGADAS",
      `${periodoTxt} · Emisión: ${new Date().toLocaleString("es-EC")}`,
      ["KPI", "Valor"],
      filasKpis(data.kpis),
      [28, 16],
      data.kpis
    ),
    "Resumen"
  )
  XLSX.utils.book_append_sheet(wb, hojaIcIg("Pagado por mes", periodoTxt, data.porMes, "columnas"), "Por mes")
  XLSX.utils.book_append_sheet(wb, hojaIcIg("Pagado por proyecto", periodoTxt, data.porProyecto, "dona"), "Por proyecto")
  XLSX.utils.book_append_sheet(wb, hojaEmpresa(periodoTxt, data.porEmpresa), "Por empresa")
  await XLSX.writeFile(wb, `comisiones_pagadas_${hoy()}.xlsx`)
}

const AZUL: [number, number, number] = [30, 64, 175]
const PIE = { fillColor: [241, 245, 249] as [number, number, number], textColor: [15, 23, 42] as [number, number, number], fontStyle: "bold" }

/** Fila TOTAL del PDF: montos a la derecha (columnStyles no aplica al pie). */
const pieDerecha = (celdas: string[]) =>
  celdas.map((c, i) => (i === 0 ? c : { content: c, styles: { halign: "right" } }))

function finalY(doc: jsPDF, respaldo: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? respaldo
}

function tituloSeccion(doc: jsPDF, titulo: string, y: number) {
  doc.setFont("helvetica", "bold")
  doc.setFontSize(11)
  doc.setTextColor(...AZUL)
  doc.text(titulo, 14, y)
}

function tablaIcIg(doc: jsPDF, titulo: string, y: number, grupos: GrupoLiquidado[]): number {
  tituloSeccion(doc, titulo, y)
  autoTable(doc, {
    startY: y + 4,
    head: [["Concepto", "Ases. IC", "Ases. IG", "Inmob. IC", "Inmob. IG", "Superv.", "Total", "Lotes"]],
    body: grupos.map((g) => [
      g.etiqueta, fmt(g.asesoresIC), fmt(g.asesoresIG), fmt(g.inmobiliariaIC),
      fmt(g.inmobiliariaIG), fmt(g.supervisor), fmt(g.total), String(g.lotes),
    ]),
    foot: [pieDerecha([
      "TOTAL", fmt(suma(grupos, "asesoresIC")), fmt(suma(grupos, "asesoresIG")),
      fmt(suma(grupos, "inmobiliariaIC")), fmt(suma(grupos, "inmobiliariaIG")),
      fmt(suma(grupos, "supervisor")), fmt(suma(grupos, "total")), "",
    ])],
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: AZUL, textColor: 255 },
    footStyles: PIE,
    columnStyles: {
      1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" },
      5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "center" },
    },
    margin: { left: 14, right: 14 },
  })
  return finalY(doc, y + 40)
}

function tablaEmpresa(doc: jsPDF, y: number, grupos: GrupoLiquidado[]): number {
  tituloSeccion(doc, "Por empresa", y)
  autoTable(doc, {
    startY: y + 4,
    head: [["Empresa", "Asesores", "Inmobiliaria", "Supervisor", "Total", "Lotes"]],
    body: grupos.map((g) => [g.etiqueta, fmt(g.asesores), fmt(g.inmobiliaria), fmt(g.supervisor), fmt(g.total), String(g.lotes)]),
    foot: [pieDerecha(["TOTAL", fmt(suma(grupos, "asesores")), fmt(suma(grupos, "inmobiliaria")), fmt(suma(grupos, "supervisor")), fmt(suma(grupos, "total")), ""])],
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: AZUL, textColor: 255 },
    footStyles: PIE,
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "center" } },
    margin: { left: 14, right: 14 },
  })
  return finalY(doc, y + 40)
}

function encabezadoPdf(doc: jsPDF, titulo: string, lineas: string[]) {
  doc.setFont("helvetica", "bold")
  doc.setFontSize(14)
  doc.setTextColor(15, 23, 42)
  doc.text(titulo, 14, 16)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(9)
  doc.setTextColor(100, 116, 139)
  lineas.forEach((l, i) => doc.text(l, 14, 22 + i * 5))
}

export function exportarReportePagadoPdf(data: ReporteLiquidado, periodoTxt: string) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  const k = data.kpis
  encabezadoPdf(doc, "REPORTE DE COMISIONES PAGADAS", [periodoTxt, `Emisión: ${new Date().toLocaleString("es-EC")}`])
  doc.setFontSize(8)
  doc.setTextColor(15, 23, 42)
  doc.text(
    `Total: $${fmt(k.totalPagado)}  |  Ases. IC: $${fmt(k.asesoresIC)}  Ases. IG: $${fmt(k.asesoresIG)}  |  ` +
      `Inmob. IC: $${fmt(k.inmobiliariaIC)}  Inmob. IG: $${fmt(k.inmobiliariaIG)}  |  Superv.: $${fmt(k.supervisor)}`,
    14,
    34
  )
  let y = tablaIcIg(doc, "Por mes", 40, data.porMes) + 10
  if (y > 160) {
    doc.addPage()
    y = 16
  }
  y = tablaIcIg(doc, "Por proyecto", y, data.porProyecto) + 10
  if (y > 160) {
    doc.addPage()
    y = 16
  }
  tablaEmpresa(doc, y, data.porEmpresa)
  doc.save(`comisiones_pagadas_${hoy()}.pdf`)
}

// ───────────────────────────────────────────── Historial por lote

const textoAsesores = (h: HistorialLote) =>
  (h.resumen?.asesores ?? [])
    .map((a) => `A${a.slot}: ${a.nombre}${a.empresa && a.empresa !== "SIN EMPRESA" ? ` (${a.empresa})` : ""}${a.porcentaje ? ` ${a.porcentaje}%` : ""}`)
    .join(" · ")

// Franja de cada período, con su cliente: un lote se puede vender más de una vez.
const franjaPeriodo = (p: HistorialLote["historial"][number]) =>
  `${p.periodoLabel}  ·  ${p.preliminar}  ·  ${p.cliente}${p.motivoSalida ? ` (${p.motivoSalida})` : ""}  ·  ${p.estado || "—"}  ·  ` +
  `Abono $${fmt(p.actual)}  ·  Pagado período $${fmt(p.totalPagadoPeriodo)}` +
  (p.retenido > 0 ? `  ·  Retenido $${fmt(p.retenido)}` : "")

// Mismo formato que el PDF: título, datos del lote, encabezado azul y, por cada período,
// una franja gris (combinada) seguida de los pagos de cada rol.
export async function exportarHistorialLoteExcel(h: HistorialLote) {
  const r = h.resumen
  const encabezados = ["Rol", "Nombre", "Empresa", "%", "Comisión", "Pagado mes", "Pago acumulado", "Saldo"]
  const ultimaCol = encabezados.length - 1
  const gris = { style: "thin", color: { rgb: "D1D5DB" } }
  const bordeGris = { top: gris, bottom: gris, left: gris, right: gris }
  const texto: XLSX.EstiloCelda = { font: { sz: 9 }, border: bordeGris, alignment: { vertical: "center" } }
  const numero: XLSX.EstiloCelda = { ...texto, numFmt: "#,##0.00", alignment: { horizontal: "right", vertical: "center" } }
  const derecha: XLSX.EstiloCelda = { ...texto, alignment: { horizontal: "right", vertical: "center" } }
  const franja: XLSX.EstiloCelda = {
    font: { bold: true, sz: 9, color: { rgb: "475569" } },
    fill: { fgColor: { rgb: "E2E8F0" } },
    border: bordeGris,
    alignment: { vertical: "center" },
  }
  const encabezado: XLSX.EstiloCelda = {
    font: { bold: true, sz: 9, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "1E40AF" } },
    border: { top: { style: "thin", color: { rgb: "1E40AF" } }, bottom: { style: "thin", color: { rgb: "1E40AF" } } },
    alignment: { vertical: "center" },
  }
  const gris500: XLSX.EstiloCelda = { font: { sz: 10, color: { rgb: "64748B" } } }

  const aoa: (string | number)[][] = [
    ["HISTORIAL DE PAGOS POR LOTE"],
    [`Lote: ${h.lote}  ·  ${r?.cliente ?? ""}  ·  ${r?.proyecto ?? ""}`],
    [
      `Precio: $${fmt(r?.precio_venta ?? 0)}  ·  Abono actual: $${fmt(r?.abono_actual ?? 0)}  ·  Estado: ${r?.estado ?? ""}  ·  ` +
        `Total pagado: $${fmt(r?.totalPagadoHistorico ?? 0)} (${r?.periodos ?? 0} período(s))`,
    ],
    [`Asesores: ${textoAsesores(h) || "—"}`],
    [],
    encabezados,
  ]
  const franjaSalida: XLSX.EstiloCelda = {
    ...franja,
    font: { bold: true, sz: 9, color: { rgb: "B91C1C" } },
    fill: { fgColor: { rgb: "FEE2E2" } },
  }
  const estilosFila: ("franja" | "salida" | "pago" | "vacio")[] = []
  for (const p of h.historial) {
    aoa.push([franjaPeriodo(p)])
    estilosFila.push(p.motivoSalida ? "salida" : "franja")
    if (!p.pagos.length) {
      aoa.push(["Sin montos en este período"])
      estilosFila.push("vacio")
    }
    for (const pago of p.pagos) {
      aoa.push([
        pago.rol, pago.nombre, pago.empresa, pago.porcentaje ? `${pago.porcentaje}%` : "—",
        pago.comision, pago.pagado_mes, pago.pagado_acumulado, pago.saldo,
      ])
      estilosFila.push("pago")
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const celda = (fila: number, col: number) => {
    const ref = XLSX.utils.encode_cell({ r: fila, c: col })
    // Celdas vacías con borde/relleno: se crean para que la grilla se vea completa.
    ws[ref] ??= { v: "", t: "s" }
    return ws[ref]!
  }
  ws.A1!.s = { font: { bold: true, sz: 14, color: { rgb: "0F172A" } } }
  for (const f of [1, 2, 3]) if (ws[XLSX.utils.encode_cell({ r: f, c: 0 })]) celda(f, 0).s = gris500
  encabezados.forEach((_, c) => (celda(5, c).s = encabezado))
  const merges: string[] = []
  estilosFila.forEach((tipo, i) => {
    const fila = 6 + i
    if (tipo !== "pago") {
      for (let c = 0; c <= ultimaCol; c++) celda(fila, c).s = tipo === "franja" ? franja : tipo === "salida" ? franjaSalida : texto
      merges.push(`A${fila + 1}:${XLSX.utils.encode_cell({ r: fila, c: ultimaCol })}`)
      return
    }
    for (let c = 0; c <= ultimaCol; c++) celda(fila, c).s = c >= 4 ? numero : c === 3 ? derecha : texto
  })
  ws["!merges"] = merges
  ws["!cols"] = [16, 36, 22, 8, 13, 13, 16, 13].map((wch) => ({ wch }))

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, "Historial lote")
  await XLSX.writeFile(wb, `historial_lote_${h.lote}_${hoy()}.xlsx`)
}

export function exportarHistorialLotePdf(h: HistorialLote) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" })
  const r = h.resumen
  encabezadoPdf(doc, "HISTORIAL DE PAGOS POR LOTE", [
    `Lote: ${h.lote}  ·  ${r?.cliente ?? ""}  ·  ${r?.proyecto ?? ""}`,
    `Precio: $${fmt(r?.precio_venta ?? 0)}  ·  Abono actual: $${fmt(r?.abono_actual ?? 0)}  ·  Estado: ${r?.estado ?? ""}  ·  ` +
      `Total pagado: $${fmt(r?.totalPagadoHistorico ?? 0)} (${r?.periodos ?? 0} período(s))`,
    `Asesores: ${textoAsesores(h) || "—"}`,
  ])
  const body: (string | { content: string; colSpan: number; styles: Record<string, unknown> })[][] = []
  for (const p of h.historial) {
    body.push([
      {
        content: franjaPeriodo(p),
        colSpan: 8,
        styles: p.motivoSalida
          ? { fontStyle: "bold", fillColor: [254, 226, 226], textColor: [185, 28, 28] }
          : { fontStyle: "bold", fillColor: [226, 232, 240] },
      },
    ])
    if (!p.pagos.length) body.push(["Sin montos en este período", "", "", "", "", "", "", ""])
    for (const pago of p.pagos) {
      body.push([
        pago.rol, pago.nombre, pago.empresa, pago.porcentaje ? `${pago.porcentaje}%` : "—",
        fmt(pago.comision), fmt(pago.pagado_mes), fmt(pago.pagado_acumulado), fmt(pago.saldo),
      ])
    }
  }
  autoTable(doc, {
    startY: 42,
    head: [["Rol", "Nombre", "Empresa", "%", "Comisión", "Pagado mes", "Pago acumulado", "Saldo"]],
    body,
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 1.6 },
    headStyles: { fillColor: AZUL, textColor: 255 },
    columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" } },
    margin: { left: 14, right: 14 },
  })
  doc.save(`historial_lote_${h.lote}_${hoy()}.pdf`)
}
