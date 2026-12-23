// Excel de "Saldos asesores" (antes exportPendientesAsesoresExcel de la intranet vieja),
// escrito con el generador propio (xlsx-mini, sobre jszip).

import type { SaldoAsesorLinea } from "@/lib/api/comisiones-api"
import { nombreMes } from "@/lib/comisiones-calculos"

import * as XLSX from "./xlsx-mini"

const fmt = (n: number) =>
  n.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const estiloEncabezado: XLSX.EstiloCelda = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10 },
  fill: { fgColor: { rgb: "D97706" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: {
    top: { style: "thin" },
    bottom: { style: "thin" },
    left: { style: "thin" },
    right: { style: "thin" },
  },
}

export async function exportarSaldosAsesoresExcel(
  lineas: SaldoAsesorLinea[],
  opciones: { periodo: string; asesor?: string; totalAsesores: number }
) {
  const ahora = new Date()
  const titulo = opciones.asesor
    ? `GRUPO ANCON — SALDOS DEL ASESOR: ${opciones.asesor} — ${opciones.periodo}`
    : `GRUPO ANCON — SALDOS DE ASESORES — ${opciones.periodo}`
  const totalSaldo = lineas.filter((l) => l.origen === "SALDO").reduce((s, l) => s + l.saldo, 0)
  const totalRecibir = lineas.reduce((s, l) => s + (l.a_recibir || 0), 0)

  const encabezados = [
    "Origen", "Lote", "Proyecto", "Cliente", "Asesor", "Emp.", "P. Venta", "Abono realizado",
    "%", "Comisión", "Pagada", "Saldo pend.", "A recibir", "Estado", "Período", "Obs.",
  ]
  const filas: (string | number)[][] = [
    [titulo],
    [`Emisión: ${ahora.toLocaleString("es-EC")}`],
    [`Filtro: ${opciones.asesor || "Todos los asesores"}`],
    [],
    ["Asesores", "Registros", "Saldo pendiente", "A recibir (mes)"],
    [opciones.totalAsesores, lineas.length, fmt(totalSaldo), fmt(totalRecibir)],
    [],
    encabezados,
    ...lineas.map((l) => [
      l.origen,
      l.inmueble,
      l.proyecto,
      l.cliente,
      l.asesor,
      l.empresa,
      fmt(l.precio_venta),
      fmt(l.abono_realizado),
      `${l.porcentaje.toFixed(2)}%`,
      fmt(l.comision),
      fmt(l.pagada),
      fmt(l.saldo),
      fmt(l.a_recibir || 0),
      l.estado_lote,
      `${nombreMes(l.mes_ultimo)} ${l.anio_ultimo}`,
      l.observaciones || "",
    ]),
    [
      opciones.asesor ? `Totales — ${opciones.asesor}` : "Totales",
      "", "", "", "", "", "", "", "", "", "",
      fmt(totalSaldo),
      fmt(totalRecibir),
    ],
  ]

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(filas)
  encabezados.forEach((_, c) => {
    const celda = ws[XLSX.utils.encode_cell({ r: 7, c })]
    if (celda) celda.s = estiloEncabezado
  })
  if (ws.A1) ws.A1.s = { font: { bold: true, sz: 12 } }
  ws["!cols"] = [12, 12, 20, 26, 26, 8, 12, 12, 8, 12, 12, 12, 12, 12, 14, 28].map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(wb, ws, "Saldos asesores")

  const sufijo = opciones.asesor ? `_${opciones.asesor.replace(/[\\/?*[\]:]/g, "_").slice(0, 24)}` : ""
  await XLSX.writeFile(wb, `Saldos_asesores_${ahora.toISOString().slice(0, 10)}${sufijo}.xlsx`)
}
