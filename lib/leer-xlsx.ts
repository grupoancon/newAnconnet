// Lee la primera hoja de un .xlsx y la devuelve como texto separado por tabulaciones
// (una línea por fila), para pasarla a los lectores que ya trabajan con texto (ej.
// leerAbonos). Usa jszip, que ya es dependencia del proyecto: un .xlsx es un zip con
// XML adentro. No lee el formato viejo .xls (binario).

import JSZip from "jszip"

function columnaDesdeReferencia(ref: string): number {
  const letras = ref.replace(/[0-9]/g, "")
  let n = 0
  for (const letra of letras) n = n * 26 + (letra.charCodeAt(0) - 64)
  return n - 1
}

function textoDe(nodo: Element | null): string {
  if (!nodo) return ""
  // <si> puede traer varios <t> (texto con formato): se juntan todos.
  return Array.from(nodo.getElementsByTagName("t"))
    .map((t) => t.textContent ?? "")
    .join("")
}

function limpiarCelda(valor: string): string {
  return valor.replace(/[\t\r\n]+/g, " ").trim()
}

export async function xlsxATexto(datos: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(datos)
  const parser = new DOMParser()
  const leerXml = async (ruta: string) => {
    const archivo = zip.file(ruta)
    if (!archivo) return null
    return parser.parseFromString(await archivo.async("text"), "application/xml")
  }

  // Ruta de la primera hoja: workbook.xml → relación → archivo.
  const libro = await leerXml("xl/workbook.xml")
  const relaciones = await leerXml("xl/_rels/workbook.xml.rels")
  let rutaHoja = "xl/worksheets/sheet1.xml"
  const primera = libro?.getElementsByTagName("sheet")[0]
  const idRel =
    primera?.getAttribute("r:id") ??
    primera?.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "id"
    )
  if (idRel && relaciones) {
    const rel = Array.from(relaciones.getElementsByTagName("Relationship")).find(
      (r) => r.getAttribute("Id") === idRel
    )
    const destino = rel?.getAttribute("Target")
    if (destino) {
      rutaHoja = destino.startsWith("/")
        ? destino.slice(1)
        : `xl/${destino.replace(/^\.\//, "")}`
    }
  }

  const compartidos = await leerXml("xl/sharedStrings.xml")
  const textos = compartidos
    ? Array.from(compartidos.getElementsByTagName("si")).map((si) => textoDe(si))
    : []

  const hoja = await leerXml(rutaHoja)
  if (!hoja) throw new Error("El archivo no tiene hojas")

  const lineas: string[] = []
  for (const fila of Array.from(hoja.getElementsByTagName("row"))) {
    const celdas: string[] = []
    let siguiente = 0
    for (const celda of Array.from(fila.getElementsByTagName("c"))) {
      const ref = celda.getAttribute("r")
      const columna = ref ? columnaDesdeReferencia(ref) : siguiente
      const tipo = celda.getAttribute("t")
      const v = celda.getElementsByTagName("v")[0]?.textContent ?? ""
      let valor: string
      if (tipo === "s") valor = textos[Number(v)] ?? ""
      else if (tipo === "inlineStr")
        valor = textoDe(celda.getElementsByTagName("is")[0] ?? null)
      else valor = v
      celdas[columna] = limpiarCelda(valor)
      siguiente = columna + 1
    }
    const linea = Array.from(celdas, (c) => c ?? "").join("\t")
    if (linea.trim()) lineas.push(linea)
  }
  return lineas.join("\n")
}
