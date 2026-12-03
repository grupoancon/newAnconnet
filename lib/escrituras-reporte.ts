// Exportar el control de escrituras a Excel (CSV con ";" y BOM UTF-8, igual que el
// reporte de entregas: Excel en español lo abre en columnas y con tildes). Se arma en el
// navegador con las filas ya cargadas, respetando el filtro y la búsqueda en pantalla.
//
// Dos bloques: el resumen (una fila por escritura) y el detalle (una fila por paso).

import type { EscrituraListado, EtapaEscritura } from "@/lib/api/escrituras-api"

export const ETAPA_TEXTO: Record<EtapaEscritura, string> = {
  tramite: "En trámite",
  firmada: "Firmada",
  inscrita: "Inscrita",
  entregada: "Entregada",
}

function fecha(iso: string | null): string {
  if (!iso) return ""
  const [anio, mes, dia] = iso.slice(0, 10).split("-")
  return `${dia}/${mes}/${anio}`
}

// Coma decimal para que Excel en español lo lea como número.
function monto(n: number | null): string {
  return n === null ? "" : n.toFixed(2).replace(".", ",")
}

function celda(valor: string): string {
  return /[";\n\r]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor
}

function numero(n: number | null): string {
  return n === null ? "" : String(n)
}

function unaLinea(texto: string | null): string {
  return (texto ?? "").replace(/\s+/g, " ").trim()
}

function marcaAhora(): string {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}`
}

export function construirCsvEscrituras(
  filas: EscrituraListado[],
  filtros: string[]
): string {
  const resumen = filas.map((e) => [
    e.lote,
    e.cliente,
    e.identificacion ?? "",
    e.proyecto ?? "",
    ETAPA_TEXTO[e.etapa],
    e.tramita === "cliente" ? "El cliente" : "Nosotros",
    `${e.pasosCompletos}/${e.pasosTotal}`,
    monto(e.valor),
    e.numeroPagos === null ? "" : String(e.numeroPagos),
    e.numeroNotaria ?? "",
    monto(e.gastos),
    e.dias === null ? "" : String(e.dias),
    e.atraso ? `${e.atraso.paso} (${e.atraso.dias}/${e.atraso.estimados} d)` : "",
    fecha(e.ultimaFecha),
    fecha(e.fechaArchivoMuerto),
    e.processId ? `Venta #${e.processId}` : "Manual",
  ])
  const detalle = filas.flatMap((e) =>
    e.pasos.map((p, i) => [
      e.lote,
      e.cliente,
      String(i + 1),
      p.nombre,
      p.completado ? "Sí" : "No",
      fecha(p.fecha),
      numero(p.dias),
      numero(p.diasEstimados),
      p.atrasado ? "Sí" : "No",
      monto(p.valor),
      unaLinea(p.observacion),
    ])
  )
  const lineas: string[][] = [
    ["Control de escrituras"],
    ["Generado", marcaAhora()],
    ["Filtros", filtros.join(" | ") || "Ninguno"],
    [],
    [
      "Lote",
      "Cliente",
      "Identificación",
      "Proyecto",
      "Etapa",
      "Hace la escritura",
      "Pasos",
      "Cuantía",
      "Número de pagos",
      "Notaría",
      "Gastos",
      "Días en trámite",
      "Atraso",
      "Última fecha",
      "Archivo muerto",
      "Origen",
    ],
    ...resumen,
    [],
    ["Detalle por paso"],
    [
      "Lote",
      "Cliente",
      "#",
      "Paso",
      "Completado",
      "Fecha",
      "Días desde el paso anterior",
      "Días estimados",
      "Atrasado",
      "Valor",
      "Observación",
    ],
    ...detalle,
  ]
  return "﻿" + lineas.map((fila) => fila.map(celda).join(";")).join("\r\n")
}

export function descargarEscriturasExcel(filas: EscrituraListado[], filtros: string[]) {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  const nombre = `escrituras-${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}.csv`
  const blob = new Blob([construirCsvEscrituras(filas, filtros)], {
    type: "text/csv;charset=utf-8",
  })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement("a")
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  URL.revokeObjectURL(url)
}
