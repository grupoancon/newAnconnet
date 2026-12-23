// Tablas para jsPDF sin librerías extra: reemplaza a "jspdf-autotable" en los reportes
// de liquidación (liquidacion-pdf.ts), con solo lo que esos reportes usan:
//  - head / body / foot, con celdas texto o { content, colSpan, rowSpan, styles }
//  - styles / headStyles / footStyles / alternateRowStyles / columnStyles (cellWidth,
//    halign, valign, fontSize, fontStyle, textColor, fillColor, lineColor, lineWidth,
//    cellPadding, overflow "ellipsize" | "linebreak", minCellHeight)
//  - startY, margin, tableWidth, theme "grid", showHead "everyPage" | "firstPage"
//  - salto de página automático (repite encabezado y pie como autotable)
//  - didDrawCell(data) y doc.lastAutoTable.finalY
// Mismo orden de estilos que autotable: base < tema < styles < sección < fila alterna <
// columna (solo cuerpo) < celda.

import type { jsPDF } from "jspdf"

type ColorPdf = number | [number, number, number] | number[] | false
type Relleno = { top?: number; right?: number; bottom?: number; left?: number }

export type EstiloTabla = {
  fontSize?: number
  fontStyle?: string
  textColor?: ColorPdf
  fillColor?: ColorPdf
  lineColor?: ColorPdf
  lineWidth?: number
  halign?: string
  valign?: string
  cellPadding?: number | Relleno
  overflow?: string
  minCellHeight?: number
  cellWidth?: number | string
}

type CeldaEntrada =
  | string
  | number
  | null
  | undefined
  | { content?: unknown; colSpan?: number; rowSpan?: number; styles?: EstiloTabla }

type Seccion = "head" | "body" | "foot"

export type DatosCelda = {
  section: Seccion
  row: { index: number; section: Seccion }
  column: { index: number }
  cell: { x: number; y: number; width: number; height: number; raw: unknown; text: string[] }
  doc: jsPDF
}

export type OpcionesTabla = {
  startY?: number
  margin?: { left?: number; right?: number; top?: number; bottom?: number }
  tableWidth?: number | string
  head?: CeldaEntrada[][]
  body?: CeldaEntrada[][]
  foot?: CeldaEntrada[][]
  theme?: string
  styles?: EstiloTabla
  headStyles?: EstiloTabla
  bodyStyles?: EstiloTabla
  footStyles?: EstiloTabla
  alternateRowStyles?: EstiloTabla
  columnStyles?: Record<number | string, EstiloTabla | undefined>
  showHead?: string
  showFoot?: string
  rowPageBreak?: string
  didDrawCell?: (data: DatosCelda) => void
}

// jsPDF trabaja en mm en estos reportes: autotable usa 40pt de margen y 5pt de relleno.
const PT_A_MM = 25.4 / 72
const MARGEN_DEFECTO = 40 * PT_A_MM
const ALTO_LINEA = 1.15

const BASE: EstiloTabla = {
  fontSize: 10,
  fontStyle: "normal",
  textColor: 20,
  fillColor: false,
  lineColor: 200,
  lineWidth: 0,
  halign: "left",
  valign: "top",
  cellPadding: 5 * PT_A_MM,
  overflow: "linebreak",
  minCellHeight: 0,
}
const TEMA_GRID: Record<"table" | Seccion, EstiloTabla> = {
  table: { fillColor: 255, textColor: 80, fontStyle: "normal", lineWidth: 0.1 },
  head: { textColor: 255, fillColor: [26, 188, 156], fontStyle: "bold", lineWidth: 0 },
  body: {},
  foot: { textColor: 255, fillColor: [26, 188, 156], fontStyle: "bold", lineWidth: 0 },
}

type CeldaPreparada = {
  raw: unknown
  texto: string
  colSpan: number
  rowSpan: number
  col: number
  estilo: EstiloTabla
  lineas: string[]
  alto: number
  x: number
  ancho: number
}
type FilaPreparada = { celdas: CeldaPreparada[]; alto: number; indice: number }

function rgb(c: ColorPdf | undefined): [number, number, number] | null {
  if (c === false || c === undefined || c === null) return null
  if (typeof c === "number") return [c, c, c]
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0]
}

function relleno(p: EstiloTabla["cellPadding"]): Required<Relleno> {
  if (typeof p === "number") return { top: p, right: p, bottom: p, left: p }
  const d = 5 * PT_A_MM
  return {
    top: p?.top ?? d,
    right: p?.right ?? d,
    bottom: p?.bottom ?? d,
    left: p?.left ?? d,
  }
}

function textoCelda(entrada: CeldaEntrada): { raw: unknown; texto: string } {
  if (entrada !== null && typeof entrada === "object") {
    const contenido = entrada.content
    return { raw: contenido, texto: contenido == null ? "" : String(contenido) }
  }
  return { raw: entrada, texto: entrada == null ? "" : String(entrada) }
}

function aplicarFuente(doc: jsPDF, e: EstiloTabla) {
  doc.setFont("helvetica", e.fontStyle === "bold" ? "bold" : e.fontStyle === "italic" ? "italic" : "normal")
  doc.setFontSize(e.fontSize ?? 10)
}

function altoLinea(e: EstiloTabla): number {
  return ((e.fontSize ?? 10) * ALTO_LINEA) / (72 / 25.4)
}

function recortar(doc: jsPDF, texto: string, ancho: number): string {
  if (doc.getTextWidth(texto) <= ancho) return texto
  let t = texto
  while (t.length > 0 && doc.getTextWidth(`${t}...`) > ancho) t = t.slice(0, -1)
  return t.length ? `${t}...` : ""
}

export default function autoTable(doc: jsPDF, op: OpcionesTabla): void {
  const anchoPagina = doc.internal.pageSize.getWidth()
  const altoPagina = doc.internal.pageSize.getHeight()
  const margen = {
    left: op.margin?.left ?? MARGEN_DEFECTO,
    right: op.margin?.right ?? MARGEN_DEFECTO,
    top: op.margin?.top ?? MARGEN_DEFECTO,
    bottom: op.margin?.bottom ?? MARGEN_DEFECTO,
  }
  const anchoTabla =
    typeof op.tableWidth === "number" ? op.tableWidth : anchoPagina - margen.left - margen.right
  const tema = op.theme === "grid" ? TEMA_GRID : null
  const secciones: Record<Seccion, CeldaEntrada[][]> = {
    head: op.head ?? [],
    body: op.body ?? [],
    foot: op.foot ?? [],
  }
  const estilosSeccion: Record<Seccion, EstiloTabla | undefined> = {
    head: op.headStyles,
    body: op.bodyStyles,
    foot: op.footStyles,
  }

  // N.º de columnas: el máximo de colSpan sumado por fila.
  const numColumnas = Math.max(
    1,
    ...(["head", "body", "foot"] as Seccion[]).flatMap((s) =>
      secciones[s].map((fila) =>
        fila.reduce<number>(
          (n, c) => n + (c !== null && typeof c === "object" ? (c.colSpan ?? 1) : 1),
          0
        )
      )
    )
  )

  const estiloDe = (
    seccion: Seccion,
    fila: number,
    col: number,
    celda?: EstiloTabla
  ): EstiloTabla => ({
    ...BASE,
    ...(tema?.table ?? {}),
    ...(tema?.[seccion] ?? {}),
    ...(op.styles ?? {}),
    ...(estilosSeccion[seccion] ?? {}),
    ...(seccion === "body" && fila % 2 === 0 ? (op.alternateRowStyles ?? {}) : {}),
    ...(seccion === "body" ? (op.columnStyles?.[col] ?? {}) : {}),
    ...(celda ?? {}),
  })

  // --- Anchos de columna: fijos (cellWidth) + el resto repartido según el contenido.
  const anchos: (number | null)[] = Array.from({ length: numColumnas }, (_, c) => {
    const w = op.columnStyles?.[c]?.cellWidth
    return typeof w === "number" ? w : null
  })
  const natural = Array.from({ length: numColumnas }, () => 0)
  ;(["head", "body", "foot"] as Seccion[]).forEach((s) =>
    secciones[s].forEach((fila, f) => {
      let col = 0
      fila.forEach((entrada) => {
        const span = entrada !== null && typeof entrada === "object" ? (entrada.colSpan ?? 1) : 1
        if (span === 1 && col < numColumnas) {
          const e = estiloDe(s, f, col, typeof entrada === "object" && entrada ? entrada.styles : undefined)
          aplicarFuente(doc, e)
          const p = relleno(e.cellPadding)
          const masLargo = Math.max(
            0,
            ...textoCelda(entrada).texto.split("\n").map((l) => doc.getTextWidth(l))
          )
          natural[col] = Math.max(natural[col]!, masLargo + p.left + p.right)
        }
        col += span
      })
    })
  )
  const fijo = anchos.reduce<number>((s, w) => s + (w ?? 0), 0)
  const libres = anchos.map((w, i) => (w === null ? i : -1)).filter((i) => i >= 0)
  const restante = Math.max(0, anchoTabla - fijo)
  const sumaNatural = libres.reduce((s, i) => s + Math.max(natural[i]!, 1), 0)
  libres.forEach((i) => {
    anchos[i] = sumaNatural > 0 ? (restante * Math.max(natural[i]!, 1)) / sumaNatural : restante / libres.length
  })
  const xCol: number[] = []
  anchos.reduce<number>((x, w, i) => {
    xCol[i] = x
    return x + (w ?? 0)
  }, margen.left)

  // --- Preparar filas: posición de cada celda (respetando rowSpan), líneas y altos.
  function preparar(seccion: Seccion): FilaPreparada[] {
    const ocupadas = new Map<string, true>()
    const filas: FilaPreparada[] = secciones[seccion].map((entradaFila, f) => {
      const celdas: CeldaPreparada[] = []
      let col = 0
      for (const entrada of entradaFila) {
        while (ocupadas.has(`${f}:${col}`)) col++
        const esObjeto = entrada !== null && typeof entrada === "object"
        const colSpan = esObjeto ? (entrada.colSpan ?? 1) : 1
        const rowSpan = esObjeto ? (entrada.rowSpan ?? 1) : 1
        for (let r = 1; r < rowSpan; r++)
          for (let c = 0; c < colSpan; c++) ocupadas.set(`${f + r}:${col + c}`, true)
        const { raw, texto } = textoCelda(entrada)
        const estilo = estiloDe(seccion, f, col, esObjeto ? entrada.styles : undefined)
        const ancho = anchos.slice(col, col + colSpan).reduce<number>((s, w) => s + (w ?? 0), 0)
        aplicarFuente(doc, estilo)
        const p = relleno(estilo.cellPadding)
        const util = Math.max(1, ancho - p.left - p.right)
        const lineas = texto
          .split("\n")
          .flatMap((l) =>
            estilo.overflow === "ellipsize"
              ? [recortar(doc, l, util)]
              : (doc.splitTextToSize(l, util) as string[])
          )
        const alto = Math.max(
          estilo.minCellHeight ?? 0,
          lineas.length * altoLinea(estilo) + p.top + p.bottom
        )
        celdas.push({ raw, texto, colSpan, rowSpan, col, estilo, lineas, alto, x: xCol[col] ?? margen.left, ancho })
        col += colSpan
      }
      return { celdas, alto: 0, indice: f }
    })
    filas.forEach((fila) => {
      fila.alto = Math.max(0.1, ...fila.celdas.filter((c) => c.rowSpan === 1).map((c) => c.alto))
    })
    return filas
  }

  const cabecera = preparar("head")
  const cuerpo = preparar("body")
  const pie = preparar("foot")
  const altoDe = (filas: FilaPreparada[]) => filas.reduce((s, f) => s + f.alto, 0)

  function dibujarFila(seccion: Seccion, filas: FilaPreparada[], i: number, y: number) {
    const fila = filas[i]!
    for (const c of fila.celdas) {
      const alto = filas.slice(i, i + c.rowSpan).reduce((s, f) => s + f.alto, 0)
      const e = c.estilo
      const fondo = rgb(e.fillColor)
      const linea = rgb(e.lineColor)
      const grosor = e.lineWidth ?? 0
      if (fondo) doc.setFillColor(fondo[0], fondo[1], fondo[2])
      if (grosor > 0 && linea) {
        doc.setDrawColor(linea[0], linea[1], linea[2])
        doc.setLineWidth(grosor)
      }
      const modo = fondo && grosor > 0 ? "FD" : fondo ? "F" : grosor > 0 ? "S" : null
      if (modo) doc.rect(c.x, y, c.ancho, alto, modo)

      aplicarFuente(doc, e)
      const color = rgb(e.textColor) ?? [20, 20, 20]
      doc.setTextColor(color[0], color[1], color[2])
      const p = relleno(e.cellPadding)
      const lh = altoLinea(e)
      const altoTexto = c.lineas.length * lh
      const yTexto =
        e.valign === "middle"
          ? y + (alto - altoTexto) / 2
          : e.valign === "bottom"
            ? y + alto - p.bottom - altoTexto
            : y + p.top
      const xTexto =
        e.halign === "right"
          ? c.x + c.ancho - p.right
          : e.halign === "center"
            ? c.x + c.ancho / 2
            : c.x + p.left
      c.lineas.forEach((l, n) => {
        doc.text(l, xTexto, yTexto + n * lh, {
          baseline: "top",
          align: e.halign === "right" ? "right" : e.halign === "center" ? "center" : "left",
        })
      })
      op.didDrawCell?.({
        section: seccion,
        row: { index: fila.indice, section: seccion },
        column: { index: c.col },
        cell: { x: c.x, y, width: c.ancho, height: alto, raw: c.raw, text: c.lineas },
        doc,
      })
    }
  }

  const dibujarTodas = (seccion: Seccion, filas: FilaPreparada[], y: number) => {
    filas.forEach((f, i) => {
      dibujarFila(seccion, filas, i, y)
      y += f.alto
    })
    return y
  }

  const altoPie = altoDe(pie)
  const limite = () => altoPagina - margen.bottom
  const repetirCabecera = op.showHead !== "firstPage" && op.showHead !== "never"
  const repetirPie = op.showFoot !== "lastPage" && op.showFoot !== "never"

  let y = op.startY ?? margen.top
  // Si ni el encabezado y la primera fila entran, se empieza en otra página.
  if (cuerpo.length && y + altoDe(cabecera) + cuerpo[0]!.alto > limite()) {
    doc.addPage()
    y = margen.top
  }
  if (op.showHead !== "never") y = dibujarTodas("head", cabecera, y)

  cuerpo.forEach((fila, i) => {
    const reserva = repetirPie ? altoPie : 0
    if (y + fila.alto + reserva > limite() && y > margen.top + altoDe(cabecera) + 0.5) {
      if (repetirPie) y = dibujarTodas("foot", pie, y)
      doc.addPage()
      y = margen.top
      if (repetirCabecera) y = dibujarTodas("head", cabecera, y)
    }
    dibujarFila("body", cuerpo, i, y)
    y += fila.alto
  })
  if (op.showFoot !== "never") y = dibujarTodas("foot", pie, y)

  ;(doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable = { finalY: y }
}
