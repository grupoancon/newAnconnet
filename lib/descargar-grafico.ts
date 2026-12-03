// Descargar un gráfico SVG como imagen PNG.
//
// Los gráficos usan variables CSS (colores del tema claro/oscuro), que una imagen
// suelta no entiende: antes de exportar se copian a cada elemento los colores y la
// fuente ya calculados por el navegador. Luego el SVG se dibuja en un canvas al doble
// de resolución (se ve nítido al imprimir o pegarlo en una presentación) sobre el
// fondo de la tarjeta.

const PROPIEDADES = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
] as const

function copiarEstilos(original: Element, copia: Element) {
  const estilo = window.getComputedStyle(original)
  const destino = copia as SVGElement
  for (const prop of PROPIEDADES) {
    const valor = estilo.getPropertyValue(prop)
    if (valor) destino.style.setProperty(prop, valor)
  }
  const hijosO = original.children
  const hijosC = copia.children
  for (let i = 0; i < hijosO.length; i++) copiarEstilos(hijosO[i], hijosC[i])
}

export async function descargarGraficoPng(
  svg: SVGSVGElement,
  nombreArchivo: string,
  escala = 2
) {
  const caja = svg.viewBox.baseVal
  const ancho = caja?.width || svg.clientWidth
  const alto = caja?.height || svg.clientHeight

  const copia = svg.cloneNode(true) as SVGSVGElement
  copiarEstilos(svg, copia)
  copia.setAttribute("xmlns", "http://www.w3.org/2000/svg")
  copia.setAttribute("width", String(ancho))
  copia.setAttribute("height", String(alto))

  const texto = new XMLSerializer().serializeToString(copia)
  const url = URL.createObjectURL(
    new Blob([texto], { type: "image/svg+xml;charset=utf-8" })
  )
  try {
    const imagen = new Image()
    await new Promise<void>((resolver, rechazar) => {
      imagen.onload = () => resolver()
      imagen.onerror = () => rechazar(new Error("No se pudo dibujar el gráfico."))
      imagen.src = url
    })
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(ancho * escala)
    canvas.height = Math.round(alto * escala)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("El navegador no permite generar la imagen.")
    // Fondo: el de la tarjeta donde está el gráfico (claro u oscuro).
    let fondo = "#ffffff"
    for (let el: Element | null = svg; el; el = el.parentElement) {
      const c = window.getComputedStyle(el).backgroundColor
      if (c && c !== "transparent" && c !== "rgba(0, 0, 0, 0)") {
        fondo = c
        break
      }
    }
    ctx.fillStyle = fondo
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"))
    if (!blob) throw new Error("No se pudo generar la imagen.")
    const enlace = document.createElement("a")
    enlace.href = URL.createObjectURL(blob)
    enlace.download = `${nombreArchivo}.png`
    document.body.appendChild(enlace)
    enlace.click()
    enlace.remove()
    URL.revokeObjectURL(enlace.href)
  } finally {
    URL.revokeObjectURL(url)
  }
}
