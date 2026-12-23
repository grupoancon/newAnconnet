// Cálculo de comisiones en el navegador, para recalcular una fila del grid de
// procesamiento cuando el usuario edita un valor (Actual, comisión de un asesor, lo ya
// pagado, etc.). Es la misma regla que aplica el backend al generar los datos
// (comisiones.util.ts → recalcularFila):
//
//   - abonado (Actual) >= 10 % del precio → se paga todo lo que falta de la comisión;
//   - abonado < 10 %                      → se paga la parte proporcional.

import type { FilaComision } from "@/lib/api/comisiones-api"

export const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
]

export function nombreMes(mes: string | number): string {
  return MESES[(parseInt(String(mes), 10) || 1) - 1] ?? String(mes)
}

const EPS = 0.005

export function r2(n: number): number {
  const res = Math.round((n + Number.EPSILON) * 100) / 100
  return res === 0 ? 0 : res
}

function r4(n: number): number {
  const res = Math.round((n + Number.EPSILON) * 10000) / 10000
  return res === 0 ? 0 : res
}

export function aNumero(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0
  if (typeof v === "number") return Number.isFinite(v) ? v : 0
  const n = parseFloat(String(v).replace(/[$\s%,]/g, ""))
  return Number.isFinite(n) ? n : 0
}

function pagoSaldo(comision: number, pagada: number, actual: number, diez: number) {
  let xpagar = 0
  if (diez > 0) {
    xpagar =
      actual >= diez
        ? r2(comision - pagada)
        : r2(Math.max(0, (actual / diez) * comision - pagada))
  }
  return { xpagar, saldo: r2(comision - pagada - xpagar) }
}

export function esRetirado(estado: unknown): boolean {
  return String(estado ?? "").toUpperCase().trim() === "RETIRADO"
}

/**
 * Recalcula una fila completa. El estado se conserva si es PENDIENTE/RETIRADO manual
 * (o el lote es un pendiente arrastrado del histórico); si no, se deduce de los saldos.
 * Las filas de cambio de lote traen su por-pagar de la diferencia: no se recalculan.
 */
export function recalcularFila(fila: FilaComision): FilaComision {
  const precio = aNumero(fila.precio_venta)
  const actual = aNumero(fila.actual)
  const anterior = aNumero(fila.anterior)
  const diez = r2(precio * 0.1)
  const base: FilaComision = {
    ...fila,
    precio_venta: precio,
    diez_porciento: diez,
    anterior,
    actual,
    abono_mes: r2(actual - anterior),
  }

  if (fila.is_cambio || fila.skip_abono_calc) return base

  const out: FilaComision = base

  const ic = pagoSaldo(
    aNumero(fila.porcentaje_ic_x_lote) > 0
      ? r2((precio * r4(aNumero(fila.porcentaje_ic_x_lote))) / 100)
      : r2(aNumero(fila.comision_ic)),
    aNumero(fila.pagada_ic),
    actual,
    diez
  )
  out.comision_ic =
    aNumero(fila.porcentaje_ic_x_lote) > 0
      ? r2((precio * r4(aNumero(fila.porcentaje_ic_x_lote))) / 100)
      : r2(aNumero(fila.comision_ic))
  out.por_pagar_ic = ic.xpagar
  out.saldo_ic = ic.saldo

  const ig = pagoSaldo(
    aNumero(fila.porcentaje_ig_x_lote) > 0
      ? r2((precio * r4(aNumero(fila.porcentaje_ig_x_lote))) / 100)
      : r2(aNumero(fila.comision_ig)),
    aNumero(fila.pagada_ig),
    actual,
    diez
  )
  out.comision_ig =
    aNumero(fila.porcentaje_ig_x_lote) > 0
      ? r2((precio * r4(aNumero(fila.porcentaje_ig_x_lote))) / 100)
      : r2(aNumero(fila.comision_ig))
  out.por_pagar_ig = ig.xpagar
  out.saldo_ig = ig.saldo

  // Asesores: si se edita la comisión se recalcula el %; si no, se conserva el %.
  for (const i of [1, 2, 3, 4] as const) {
    const com = r2(aNumero(fila[`comision_asesor${i}`]))
    const pct =
      com > 0 && precio > 0
        ? r4((com / precio) * 100)
        : r4(aNumero(fila[`porcentaje_comision${i}`]))
    const calc = pagoSaldo(com, aNumero(fila[`pagada_a${i}`]), actual, diez)
    out[`comision_asesor${i}`] = com
    out[`porcentaje_comision${i}`] = pct
    out[`por_pagar_asesor${i}`] = calc.xpagar
    out[`saldo_a${i}`] = calc.saldo
  }

  const comSup = r2(aNumero(fila.comision_sup))
  const pctSup =
    comSup > 0 && precio > 0
      ? r4((comSup / precio) * 100)
      : r4(aNumero(fila.porcentaje_supervisor) || 0.25)
  const sup = pagoSaldo(comSup, aNumero(fila.pagada_sup), actual, diez)
  out.comision_sup = comSup
  out.porcentaje_supervisor = pctSup
  out.por_pagar_superv = sup.xpagar
  out.saldo_sup = sup.saldo

  // Estado: se conserva PENDIENTE / RETIRADO / pendiente histórico; si no, por saldos.
  const estado = String(fila.estado ?? "").toUpperCase().trim()
  if (fila.is_historico_pendiente || estado === "PENDIENTE") {
    out.estado = "PENDIENTE"
  } else if (estado !== "RETIRADO") {
    const totalSaldo = saldoTotal(out)
    out.estado =
      totalSaldo <= EPS ? "PAGO COMPLETO" : porPagarTotal(out) > EPS ? "PAGO PARCIAL" : "SALDO"
  }
  return out
}

export function porPagarTotal(f: FilaComision): number {
  return r2(
    aNumero(f.por_pagar_ic) +
      aNumero(f.por_pagar_ig) +
      aNumero(f.por_pagar_asesor1) +
      aNumero(f.por_pagar_asesor2) +
      aNumero(f.por_pagar_asesor3) +
      aNumero(f.por_pagar_asesor4) +
      aNumero(f.por_pagar_superv)
  )
}

export function saldoTotal(f: FilaComision): number {
  return r2(
    aNumero(f.saldo_ic) +
      aNumero(f.saldo_ig) +
      aNumero(f.saldo_a1) +
      aNumero(f.saldo_a2) +
      aNumero(f.saldo_a3) +
      aNumero(f.saldo_a4) +
      aNumero(f.saldo_sup)
  )
}

export function comisionTotal(f: FilaComision): number {
  return r2(
    aNumero(f.comision_ic) +
      aNumero(f.comision_ig) +
      aNumero(f.comision_asesor1) +
      aNumero(f.comision_asesor2) +
      aNumero(f.comision_asesor3) +
      aNumero(f.comision_asesor4) +
      aNumero(f.comision_sup)
  )
}

export function pagadaTotal(f: FilaComision): number {
  return r2(
    aNumero(f.pagada_ic) +
      aNumero(f.pagada_ig) +
      aNumero(f.pagada_a1) +
      aNumero(f.pagada_a2) +
      aNumero(f.pagada_a3) +
      aNumero(f.pagada_a4) +
      aNumero(f.pagada_sup)
  )
}

const FORMATO_DINERO = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function dinero(n: number | null | undefined): string {
  return FORMATO_DINERO.format(n ?? 0)
}

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "—"
  const [anio, mes, dia] = String(iso).slice(0, 10).split("-")
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : "—"
}
