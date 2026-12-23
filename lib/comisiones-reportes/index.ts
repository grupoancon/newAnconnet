// Reportes de liquidación de comisiones (PDF y Excel), los mismos de la intranet vieja
// (anconnet: LiquidacionPDF / LiquidacionExcel). Sirven para un cierre definitivo o
// para un preliminar guardado del período.

import { obtenerReporteLiquidacion } from "@/lib/api/comisiones-api"
import { nombreMes } from "@/lib/comisiones-calculos"

import { generarLiquidacionExcel } from "./liquidacion-excel"
import {
  buildAsesoresFromCierreRows,
  getFechaCorteFromRows,
  mergeAjustesEnAsesores,
} from "./liquidacion-datos"
import { generarLiquidacionPDF } from "./liquidacion-pdf"
import { ensureProyectoOnRows } from "./proyecto-desde-lote"

export type FormatoReporte = "pdf" | "excel"

// Devuelve false si el período no tiene datos para el reporte.
export async function descargarReporteLiquidacion({
  mes,
  anio,
  preliminar,
  formato,
}: {
  mes: string
  anio: string
  preliminar: "CIERRE" | number
  formato: FormatoReporte
}): Promise<boolean> {
  const { filas, ajustes } = await obtenerReporteLiquidacion(mes, anio, preliminar)
  const rows = ensureProyectoOnRows(filas)
  if (!rows.length && !ajustes.length) return false

  const asesores = mergeAjustesEnAsesores(buildAsesoresFromCierreRows(rows), ajustes)
  const fechaCorte = getFechaCorteFromRows(rows)
  const esCierre = preliminar === "CIERRE"
  const periodo = `${nombreMes(mes)} ${anio}${esCierre ? "" : ` · Preliminar #${preliminar}`}`
  const mes2 = String(parseInt(mes, 10)).padStart(2, "0")
  const nombre = esCierre
    ? `Comisiones_${mes2}_${anio}`
    : `Comisiones_${mes2}_${anio}_preliminar_${preliminar}`

  if (formato === "pdf") {
    const doc = generarLiquidacionPDF({
      periodo,
      asesores,
      rawRows: rows,
      fechaCorte,
      generadoPor: "Admin",
      isCierre: esCierre,
    })
    doc.save(`${nombre}.pdf`)
  } else {
    await generarLiquidacionExcel({
      periodo,
      asesores,
      rawRows: rows,
      fechaCorte,
      fileName: `${nombre}.xlsx`,
    })
  }
  return true
}
