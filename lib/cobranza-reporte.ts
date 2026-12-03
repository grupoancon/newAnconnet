// Exportación a Excel (CSV) de la cartera en mora, con lo que se ve en pantalla. ";" y
// BOM UTF-8 para que Excel en español lo abra en columnas y con tildes (mismo criterio
// que lib/entregas-reporte.ts).

import {
  celularEfectivo,
  interesMora,
  tieneCorrecciones,
  valorVencidoEfectivo,
  vencidoEfectivo,
  type FilaCartera,
} from "@/lib/api/cobranza-api"

function celdaCsv(valor: string): string {
  return /[";\n\r]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor
}

function fecha(valor: string | null): string {
  if (!valor) return ""
  const [a, m, d] = valor.slice(0, 10).split("-")
  return `${d}/${m}/${a}`
}

function fechaHora(valor: string | null): string {
  if (!valor) return ""
  const f = new Date(valor)
  if (Number.isNaN(f.getTime())) return ""
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}:${dos(f.getSeconds())}`
}

export function descargarCarteraExcel(opciones: {
  filas: FilaCartera[]
  fechaCorte: string
  filtros: string[]
  nombreTramo: (codigo: string | null) => string
}) {
  const encabezados = [
    "Lote",
    "Cliente",
    "Código SAP",
    "Proyecto",
    "Asesor",
    "Tramo",
    "Días de mora",
    "Cuotas vencidas",
    "Tipo de crédito",
    "Valor vencido",
    "Interés de mora",
    "Total",
    "Corregido a mano",
    "Motivo del ajuste",
    "Primera cuota vencida",
    "Celular (WhatsApp)",
    "Teléfono en SAP",
    "Quitado de la lista",
    "Último cambio por",
    "Fecha y hora del último cambio",
  ]
  const filas = opciones.filas.map((f) => [
    f.lote,
    f.cliente ?? "",
    f.card_code ?? "",
    f.proyecto ?? "",
    f.asesor ?? "",
    opciones.nombreTramo(f.tramo),
    String(f.dias_mora),
    String(f.cuotas_vencidas),
    f.tipo_credito ?? "",
    vencidoEfectivo(f).toFixed(2),
    interesMora(f).toFixed(2),
    valorVencidoEfectivo(f).toFixed(2),
    tieneCorrecciones(f) ? "Sí" : "",
    f.motivo_ajuste ?? "",
    fecha(f.fecha_cuota_vencida),
    celularEfectivo(f) ?? "Sin celular válido",
    f.telefono_sap ?? "",
    f.excluido ? `Sí: ${f.motivo_exclusion ?? ""}` : "",
    f.ajustado_por ?? "",
    fechaHora(f.ajustado_at),
  ])
  // Fila de totales debajo de Valor vencido, Interés de mora y Total.
  const suma = (fn: (f: FilaCartera) => number) =>
    opciones.filas.reduce((s, f) => s + fn(f), 0).toFixed(2)
  const totales = encabezados.map(() => "")
  totales[0] = `TOTAL (${opciones.filas.length} clientes)`
  totales[encabezados.indexOf("Valor vencido")] = suma(vencidoEfectivo)
  totales[encabezados.indexOf("Interés de mora")] = suma(interesMora)
  totales[encabezados.indexOf("Total")] = suma(valorVencidoEfectivo)

  const lineas = [
    ["Cartera en mora"],
    ["Corte", fecha(opciones.fechaCorte)],
    ["Filtros", opciones.filtros.join(" | ") || "Ninguno"],
    [],
    encabezados,
    ...filas,
    totales,
  ].map((fila) => fila.map(celdaCsv).join(";"))

  const blob = new Blob(["﻿" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement("a")
  enlace.href = url
  enlace.download = `cartera-mora-${opciones.fechaCorte}.csv`
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  URL.revokeObjectURL(url)
}
