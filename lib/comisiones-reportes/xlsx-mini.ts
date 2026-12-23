// Escritor .xlsx mínimo con estilos, sobre jszip (ya es dependencia del proyecto), para
// no sumar librerías. Imita solo la parte de la API de "xlsx-js-style" que usa
// liquidacion-excel.ts: utils.book_new / aoa_to_sheet / book_append_sheet /
// encode_cell, celdas con estilo `s` (fuente, relleno, alineación, borde), anchos de
// columna `!cols`, y writeFile (descarga en el navegador). Además, gráficos nativos de
// Excel (`!graficos`): columnas, barras, áreas, líneas, torta y dona, leídos de rangos
// de la misma hoja (se pueden editar en Excel y se actualizan si cambian los datos).

import JSZip from "jszip"

type Color = { rgb?: string }
export type EstiloCelda = {
  font?: { bold?: boolean; sz?: number; color?: Color }
  fill?: { fgColor?: Color }
  alignment?: { horizontal?: string; vertical?: string; wrapText?: boolean }
  border?: Partial<Record<"top" | "bottom" | "left" | "right", { style?: string; color?: Color }>>
  /** Formato de número de Excel, p. ej. "#,##0.00". */
  numFmt?: string
}
export type Celda = { v: string | number; t: "s" | "n"; s?: EstiloCelda }

export type TipoGrafico =
  | "columnas"
  | "columnasApiladas"
  | "barras"
  | "areaApilada"
  | "lineas"
  | "torta"
  | "dona"

/** Gráfico nativo de Excel. Filas y columnas en base 0, como encode_cell. */
export type GraficoHoja = {
  tipo: TipoGrafico
  titulo: string
  /** Filas de datos (inclusive). Las categorías salen de `columnaCategorias`. */
  filaDesde: number
  filaHasta: number
  columnaCategorias: number
  /** Una serie por columna; el nombre sale de `filaNombres` (el encabezado). */
  columnasSeries: number[]
  filaNombres: number
  /** Esquina superior izquierda (celda) y tamaño en columnas / filas. */
  ancla: { col: number; fila: number; columnas: number; filas: number }
  /** Formato de los números del eje (por defecto "#,##0"). */
  formato?: string
}

export type WorkSheet = {
  [direccion: string]: unknown
  "!ref"?: string
  "!cols"?: { wch?: number }[]
  "!graficos"?: GraficoHoja[]
  /** Celdas combinadas, p. ej. "A7:H7". */
  "!merges"?: string[]
} & { [direccion: string]: Celda | undefined }
export type WorkBook = { SheetNames: string[]; Sheets: Record<string, WorkSheet> }

function letraColumna(indice: number): string {
  let letra = ""
  let n = indice + 1
  while (n > 0) {
    const resto = (n - 1) % 26
    letra = String.fromCharCode(65 + resto) + letra
    n = Math.floor((n - 1) / 26)
  }
  return letra
}

function encode_cell({ r, c }: { r: number; c: number }): string {
  return `${letraColumna(c)}${r + 1}`
}

function aoa_to_sheet(filas: (string | number | null | undefined)[][]): WorkSheet {
  const ws = {} as WorkSheet
  let maxC = 0
  filas.forEach((fila, r) => {
    fila.forEach((valor, c) => {
      if (valor === null || valor === undefined || valor === "") return
      maxC = Math.max(maxC, c)
      ws[encode_cell({ r, c })] =
        typeof valor === "number" && Number.isFinite(valor)
          ? { v: valor, t: "n" }
          : { v: String(valor), t: "s" }
    })
  })
  ws["!ref"] = `A1:${encode_cell({ r: Math.max(filas.length - 1, 0), c: maxC })}`
  return ws
}

export const utils = {
  book_new: (): WorkBook => ({ SheetNames: [], Sheets: {} }),
  book_append_sheet(wb: WorkBook, ws: WorkSheet, nombre: string) {
    wb.SheetNames.push(nombre)
    wb.Sheets[nombre] = ws
  },
  aoa_to_sheet,
  encode_cell,
}

// --- Estilos: se deduplican y se escriben en styles.xml ------------------------------

function escaparXml(texto: string): string {
  return (
    texto
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
  )
}

const argb = (c?: Color) => (c?.rgb ? `FF${c.rgb.replace(/^#/, "").slice(-6).toUpperCase()}` : null)

class Estilos {
  fuentes = ['<font><sz val="11"/><name val="Calibri"/></font>']
  rellenos = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ]
  bordes = ["<border><left/><right/><top/><bottom/><diagonal/></border>"]
  xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  formatos: string[] = []
  private indice = new Map<string, number>()

  private agregar(lista: string[], xml: string): number {
    const i = lista.indexOf(xml)
    if (i >= 0) return i
    lista.push(xml)
    return lista.length - 1
  }

  idDe(s?: EstiloCelda): number {
    if (!s) return 0
    const clave = JSON.stringify(s)
    const previo = this.indice.get(clave)
    if (previo !== undefined) return previo

    const color = argb(s.font?.color)
    const fontId = s.font
      ? this.agregar(
          this.fuentes,
          `<font>${s.font.bold ? "<b/>" : ""}<sz val="${s.font.sz ?? 11}"/>${
            color ? `<color rgb="${color}"/>` : ""
          }<name val="Calibri"/></font>`
        )
      : 0
    const relleno = argb(s.fill?.fgColor)
    const fillId = relleno
      ? this.agregar(
          this.rellenos,
          `<fill><patternFill patternType="solid"><fgColor rgb="${relleno}"/><bgColor indexed="64"/></patternFill></fill>`
        )
      : 0
    const lado = (n: "left" | "right" | "top" | "bottom") => {
      const st = s.border?.[n]?.style
      const colorBorde = argb(s.border?.[n]?.color)
      return st
        ? `<${n} style="${st}">${colorBorde ? `<color rgb="${colorBorde}"/>` : '<color auto="1"/>'}</${n}>`
        : `<${n}/>`
    }
    const borderId = s.border
      ? this.agregar(
          this.bordes,
          `<border>${lado("left")}${lado("right")}${lado("top")}${lado("bottom")}<diagonal/></border>`
        )
      : 0
    const al = s.alignment
    const alineacion = al
      ? `<alignment${al.horizontal ? ` horizontal="${al.horizontal}"` : ""}${
          al.vertical ? ` vertical="${al.vertical}"` : ""
        }${al.wrapText ? ' wrapText="1"' : ""}/>`
      : ""
    // Formatos de número propios: Excel reserva los id < 164 para los integrados.
    let numFmtId = 0
    if (s.numFmt) {
      let i = this.formatos.indexOf(s.numFmt)
      if (i < 0) i = this.formatos.push(s.numFmt) - 1
      numFmtId = 164 + i
    }
    const xf =
      `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"` +
      `${numFmtId ? ' applyNumberFormat="1"' : ""}` +
      `${fontId ? ' applyFont="1"' : ""}${fillId ? ' applyFill="1"' : ""}${
        borderId ? ' applyBorder="1"' : ""
      }${alineacion ? ' applyAlignment="1">' + alineacion + "</xf>" : "/>"}`
    const id = this.agregar(this.xfs, xf)
    this.indice.set(clave, id)
    return id
  }

  xml(): string {
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      (this.formatos.length
        ? `<numFmts count="${this.formatos.length}">${this.formatos
            .map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escaparXml(f)}"/>`)
            .join("")}</numFmts>`
        : "") +
      `<fonts count="${this.fuentes.length}">${this.fuentes.join("")}</fonts>` +
      `<fills count="${this.rellenos.length}">${this.rellenos.join("")}</fills>` +
      `<borders count="${this.bordes.length}">${this.bordes.join("")}</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>` +
      `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
      `</styleSheet>`
    )
  }
}

function decodificar(direccion: string): { r: number; c: number } | null {
  const m = /^([A-Z]+)(\d+)$/.exec(direccion)
  if (!m) return null
  let c = 0
  for (const letra of m[1]!) c = c * 26 + (letra.charCodeAt(0) - 64)
  return { r: Number(m[2]) - 1, c: c - 1 }
}

function xmlHoja(ws: WorkSheet, estilos: Estilos, conDibujo: boolean): string {
  const porFila = new Map<number, { c: number; xml: string }[]>()
  for (const [direccion, celda] of Object.entries(ws)) {
    if (direccion.startsWith("!")) continue
    const pos = decodificar(direccion)
    const cel = celda as Celda | undefined
    if (!pos || !cel) continue
    const s = estilos.idDe(cel.s)
    const atributoS = s ? ` s="${s}"` : ""
    const xml =
      cel.t === "n"
        ? `<c r="${direccion}"${atributoS}><v>${cel.v}</v></c>`
        : `<c r="${direccion}"${atributoS} t="inlineStr"><is><t xml:space="preserve">${escaparXml(
            String(cel.v)
          )}</t></is></c>`
    const lista = porFila.get(pos.r) ?? []
    lista.push({ c: pos.c, xml })
    porFila.set(pos.r, lista)
  }
  const filas = Array.from(porFila.keys())
    .sort((a, b) => a - b)
    .map((r) => {
      const celdas = porFila
        .get(r)!
        .sort((a, b) => a.c - b.c)
        .map((x) => x.xml)
        .join("")
      return `<row r="${r + 1}">${celdas}</row>`
    })
    .join("")
  const anchos = ws["!cols"]?.length
    ? `<cols>${ws["!cols"]
        .map((col, i) => `<col min="${i + 1}" max="${i + 1}" width="${col.wch ?? 10}" customWidth="1"/>`)
        .join("")}</cols>`
    : ""
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<dimension ref="${ws["!ref"] ?? "A1"}"/>${anchos}<sheetData>${filas}</sheetData>` +
    (ws["!merges"]?.length
      ? `<mergeCells count="${ws["!merges"].length}">${ws["!merges"].map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "") +
    `${conDibujo ? '<drawing r:id="rId1"/>' : ""}</worksheet>`
  )
}

// --- Gráficos (DrawingML) -------------------------------------------------------------

const PALETA = ["2A78D6", "1BAF7A", "6250D6", "E87BA4", "EDA100", "EB6834", "14A3B8", "8A5A2B", "A3A7AE"]
const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart"
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

const relleno = (color: string) => `<c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></c:spPr>`

function rango(hoja: string, c: number, f0: number, f1: number): string {
  const col = letraColumna(c)
  return escaparXml(`'${hoja.replace(/'/g, "''")}'!${col}${f0 + 1}:${col}${f1 + 1}`)
}

function cacheTexto(ws: WorkSheet, c: number, f0: number, f1: number): string {
  const pts: string[] = []
  for (let r = f0; r <= f1; r++) {
    const v = (ws[encode_cell({ r, c })] as Celda | undefined)?.v
    pts.push(`<c:pt idx="${r - f0}"><c:v>${escaparXml(String(v ?? ""))}</c:v></c:pt>`)
  }
  return `<c:strCache><c:ptCount val="${f1 - f0 + 1}"/>${pts.join("")}</c:strCache>`
}

function cacheNumeros(ws: WorkSheet, c: number, f0: number, f1: number): string {
  const pts: string[] = []
  for (let r = f0; r <= f1; r++) {
    const v = Number((ws[encode_cell({ r, c })] as Celda | undefined)?.v)
    if (Number.isFinite(v)) pts.push(`<c:pt idx="${r - f0}"><c:v>${v}</c:v></c:pt>`)
  }
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${f1 - f0 + 1}"/>${pts.join("")}</c:numCache>`
}

function xmlGrafico(g: GraficoHoja, ws: WorkSheet, hoja: string): string {
  const circular = g.tipo === "torta" || g.tipo === "dona"
  const barra = g.tipo === "columnas" || g.tipo === "columnasApiladas" || g.tipo === "barras"
  const puntos = g.filaHasta - g.filaDesde + 1
  const series = g.columnasSeries
    .map((col, i) => {
      const nombre = (ws[encode_cell({ r: g.filaNombres, c: col })] as Celda | undefined)?.v ?? ""
      const colores = circular
        ? Array.from({ length: puntos }, (_, k) =>
            `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/>${relleno(PALETA[k % PALETA.length]!)}</c:dPt>`
          ).join("")
        : ""
      const estilo =
        g.tipo === "lineas"
          ? `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${PALETA[i % PALETA.length]}"/></a:solidFill></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>`
          : circular
            ? ""
            : relleno(PALETA[i % PALETA.length]!)
      const etiquetas = circular
        ? `<c:dLbls><c:numFmt formatCode="0.0%" sourceLinked="0"/>` +
          // En la torta Excel acomoda las etiquetas (fuera, con línea guía, si no caben).
          (g.tipo === "torta" ? '<c:dLblPos val="bestFit"/>' : "") +
          `<c:showLegendKey val="0"/><c:showVal val="0"/>` +
          `<c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/>` +
          `<c:showLeaderLines val="1"/></c:dLbls>`
        : ""
      return (
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
        `<c:tx><c:strRef><c:f>${rango(hoja, col, g.filaNombres, g.filaNombres)}</c:f>` +
        `<c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${escaparXml(String(nombre))}</c:v></c:pt></c:strCache></c:strRef></c:tx>` +
        estilo +
        (barra ? '<c:invertIfNegative val="0"/>' : "") +
        colores +
        etiquetas +
        `<c:cat><c:strRef><c:f>${rango(hoja, g.columnaCategorias, g.filaDesde, g.filaHasta)}</c:f>` +
        `${cacheTexto(ws, g.columnaCategorias, g.filaDesde, g.filaHasta)}</c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${rango(hoja, col, g.filaDesde, g.filaHasta)}</c:f>` +
        `${cacheNumeros(ws, col, g.filaDesde, g.filaHasta)}</c:numRef></c:val>` +
        (g.tipo === "lineas" ? '<c:smooth val="0"/>' : "") +
        `</c:ser>`
      )
    })
    .join("")

  const ejes = '<c:axId val="101"/><c:axId val="102"/>'
  let grafico: string
  if (g.tipo === "torta") {
    grafico = `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`
  } else if (g.tipo === "dona") {
    grafico = `<c:doughnutChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`
  } else if (g.tipo === "areaApilada") {
    grafico = `<c:areaChart><c:grouping val="stacked"/><c:varyColors val="0"/>${series}${ejes}</c:areaChart>`
  } else if (g.tipo === "lineas") {
    grafico = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${ejes}</c:lineChart>`
  } else {
    const apilado = g.tipo === "columnasApiladas"
    grafico =
      `<c:barChart><c:barDir val="${g.tipo === "barras" ? "bar" : "col"}"/>` +
      `<c:grouping val="${apilado ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${series}` +
      `<c:gapWidth val="60"/>${apilado ? '<c:overlap val="100"/>' : ""}${ejes}</c:barChart>`
  }

  // Barras horizontales: la primera categoría arriba (eje invertido, valores abajo).
  const horizontal = g.tipo === "barras"
  const lineaGris = '<c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D1D5DB"/></a:solidFill></a:ln></c:spPr>'
  const ejesXml = circular
    ? ""
    : `<c:catAx><c:axId val="101"/><c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling>` +
      `<c:delete val="0"/><c:axPos val="${horizontal ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/>` +
      `<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${lineaGris}` +
      `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="es-EC"/></a:p></c:txPr>` +
      `<c:crossAx val="102"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>` +
      `<c:noMultiLvlLbl val="0"/></c:catAx>` +
      `<c:valAx><c:axId val="102"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>` +
      `<c:axPos val="${horizontal ? "b" : "l"}"/>` +
      `<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
      `<c:numFmt formatCode="${escaparXml(g.formato ?? "#,##0")}" sourceLinked="0"/><c:majorTickMark val="none"/>` +
      `<c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>` +
      `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="es-EC"/></a:p></c:txPr>` +
      `<c:crossAx val="101"/><c:crosses val="${horizontal ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`

  const leyenda =
    circular || g.columnasSeries.length > 1
      ? `<c:legend><c:legendPos val="${circular ? "r" : "b"}"/><c:overlay val="0"/>` +
        `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="800"/></a:pPr><a:endParaRPr lang="es-EC"/></a:p></c:txPr></c:legend>`
      : ""

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr>` +
    `<a:r><a:rPr lang="es-EC" sz="1200" b="1"/><a:t>${escaparXml(g.titulo)}</a:t></a:r></a:p></c:rich></c:tx>` +
    `<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` +
    `<c:plotArea><c:layout/>${grafico}${ejesXml}</c:plotArea>${leyenda}` +
    `<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`
  )
}

function xmlDibujo(graficos: GraficoHoja[], primerId: number): string {
  const anclas = graficos
    .map((g, i) => {
      const { col, fila, columnas, filas } = g.ancla
      return (
        `<xdr:twoCellAnchor editAs="oneCell">` +
        `<xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fila}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
        `<xdr:to><xdr:col>${col + columnas}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fila + filas}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
        `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${primerId + i}" name="Gráfico ${i + 1}"/>` +
        `<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
        `<a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/>` +
        `</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
      )
    })
    .join("")
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}">${anclas}</xdr:wsDr>`
  )
}

const relaciones = (items: { tipo: string; destino: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  items
    .map((it, i) => `<Relationship Id="rId${i + 1}" Type="${NS_R}/${it.tipo}" Target="${it.destino}"/>`)
    .join("") +
  `</Relationships>`

export async function generarXlsx(wb: WorkBook): Promise<Blob> {
  const estilos = new Estilos()
  const zip = new JSZip()
  let siguienteGrafico = 1
  let siguienteDibujo = 1
  const partesExtra: string[] = []
  const hojas = wb.SheetNames.map((nombre, i) => {
    const ws = wb.Sheets[nombre]!
    const graficos = ws["!graficos"] ?? []
    const archivo = `sheet${i + 1}.xml`
    if (graficos.length) {
      const dibujo = siguienteDibujo++
      const archivosGraficos = graficos.map((g) => {
        const n = siguienteGrafico++
        zip.file(`xl/charts/chart${n}.xml`, xmlGrafico(g, ws, nombre))
        partesExtra.push(
          `<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`
        )
        return `../charts/chart${n}.xml`
      })
      zip.file(`xl/drawings/drawing${dibujo}.xml`, xmlDibujo(graficos, 2))
      zip.file(
        `xl/drawings/_rels/drawing${dibujo}.xml.rels`,
        relaciones(archivosGraficos.map((destino) => ({ tipo: "chart", destino })))
      )
      zip.file(
        `xl/worksheets/_rels/${archivo}.rels`,
        relaciones([{ tipo: "drawing", destino: `../drawings/drawing${dibujo}.xml` }])
      )
      partesExtra.push(
        `<Override PartName="/xl/drawings/drawing${dibujo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`
      )
    }
    return { nombre, archivo, xml: xmlHoja(ws, estilos, graficos.length > 0) }
  })
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      hojas
        .map(
          (h) =>
            `<Override PartName="/xl/worksheets/${h.archivo}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
        )
        .join("") +
      partesExtra.join("") +
      `</Types>`
  )
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`
  )
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
      hojas
        .map((h, i) => `<sheet name="${escaparXml(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("") +
      `</sheets></workbook>`
  )
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      hojas
        .map(
          (h, i) =>
            `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${h.archivo}"/>`
        )
        .join("") +
      `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`
  )
  hojas.forEach((h) => zip.file(`xl/worksheets/${h.archivo}`, h.xml))
  // styles.xml al final: los estilos se registran mientras se arman las hojas.
  zip.file("xl/styles.xml", estilos.xml())
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
}

export async function writeFile(wb: WorkBook, nombreArchivo: string): Promise<void> {
  const blob = await generarXlsx(wb)
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement("a")
  enlace.href = url
  enlace.download = nombreArchivo
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
