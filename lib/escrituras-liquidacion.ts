// Hoja imprimible de la "Liquidación de gastos de escritura de compraventa", con el
// mismo formato que el Excel que se usaba. Se abre en una ventana aparte y se imprime
// (o se guarda como PDF desde el diálogo de impresión).

import type { Liquidacion } from "@/lib/api/escrituras-api"

function esc(texto: string | null | undefined): string {
  return (texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

// Como en el Excel: coma decimal y punto de miles ("1.360,87").
function dinero(n: number | null): string {
  if (n === null) return "-"
  const [entero, dec] = Math.abs(n).toFixed(2).split(".")
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  return `${n < 0 ? "-" : ""}${miles},${dec}`
}

// "viernes, 27 de noviembre de 2026"
export function fechaLarga(iso: string | null): string {
  if (!iso) return ""
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number)
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("es-EC", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

export function construirHtmlLiquidacion(l: Liquidacion): string {
  const filas = l.lineas
    .map(
      (x) => `<tr>
  <td>${esc(x.concepto.toUpperCase())}</td>
  <td class="mon"><span>$</span><span>${dinero(x.valor)}</span></td>
  <td class="obs">${esc(x.observacion)}</td>
</tr>`
    )
    .join("\n")
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Liquidación de gastos de escritura</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #000; margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #000; padding: 3px 6px; vertical-align: middle; }
  h1 { font-size: 14px; text-align: center; margin: 0; padding: 6px; border: 1.5px solid #000; border-bottom: 0; }
  .cab td:first-child { width: 22%; font-weight: bold; }
  .resaltado { background: #fff59d; }
  th { text-align: center; font-weight: bold; }
  .mon { width: 18%; white-space: nowrap; }
  .mon span:first-child { float: left; }
  .mon span:last-child { float: right; }
  .obs { width: 40%; font-size: 9px; }
  .tot td { font-weight: bold; }
  .firmas td { height: 22px; }
  .sin { border: 0; height: 10px; }
</style>
</head>
<body>
  <h1>LIQUIDACIÓN DE GASTOS DE ESCRITURA DE COMPRAVENTA</h1>
  <table class="cab">
    <tr><td>PARA:</td><td>${esc(l.para)}</td></tr>
    <tr><td>INMUEBLE</td><td>${esc(l.inmueble)}</td></tr>
    <tr class="resaltado"><td>ASUNTO:</td><td>${esc(l.asunto?.toUpperCase())}</td></tr>
    <tr><td>FECHA:</td><td>${esc(fechaLarga(l.fecha))}</td></tr>
  </table>
  <table>
    <tr><th>DETALLE</th><th class="mon">VALOR</th><th class="obs">OBSERVACIÓN</th></tr>
    ${filas}
    <tr><td class="sin" colspan="3"></td></tr>
    <tr class="tot resaltado"><td>TOTAL</td><td class="mon"><span>$</span><span>${dinero(l.total)}</span></td><td style="background:#fff">APROXIMADO</td></tr>
    <tr class="tot resaltado"><td>ANTICIPO</td><td class="mon"><span>$</span><span>${dinero(l.anticipo)}</span></td><td style="background:#fff"></td></tr>
    <tr class="tot resaltado"><td>SALDO CONTRA FIRMA DE ESCRITURA</td><td class="mon"><span>$</span><span>${dinero(l.saldo)}</span></td><td style="background:#fff"></td></tr>
    <tr><td class="sin" colspan="3"></td></tr>
  </table>
  <table class="firmas">
    <tr><td style="width:42%">Atentamente</td><td>OBSERVACIONES</td></tr>
    <tr><td></td><td rowspan="3" style="vertical-align:top; white-space:pre-line">${esc(l.observaciones)}</td></tr>
    <tr><td></td></tr>
    <tr><td>INMOCONSTRUCCIONES</td></tr>
    <tr><td>Recibí Escritura Original</td><td>TITULAR DE LA CUENTA: ${esc(l.titularCuenta)}</td></tr>
    <tr><td></td><td># DE CÉDULA: ${esc(l.cedulaCuenta)}</td></tr>
    <tr><td></td><td>BANCO Y CUENTA: ${esc(l.bancoCuenta)}</td></tr>
    <tr><td></td><td># DE CUENTA: ${esc(l.numeroCuenta)}</td></tr>
  </table>
  <script>window.addEventListener("load", function () { window.print() })</script>
</body>
</html>`
}

export function imprimirLiquidacion(l: Liquidacion): boolean {
  const ventana = window.open("", "_blank")
  if (!ventana) return false
  ventana.document.open()
  ventana.document.write(construirHtmlLiquidacion(l))
  ventana.document.close()
  return true
}
