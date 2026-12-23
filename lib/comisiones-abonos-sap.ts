import type { AbonoCarga, LoteSapLeido, OrigenLoteSap } from "@/lib/api/comisiones-api"

// Comparación de los abonos leídos de SAP con la última carga (Comisiones → Cargar abonos).

export type SituacionAbono =
  "igual" | "subio" | "lote_nuevo" | "cliente_nuevo" | "bajo" | "sin_pagos"

export type LoteComparado = {
  lote: string
  cliente: string
  origen: OrigenLoteSap
  // Lo que tenía este mismo cliente en la carga anterior (null si no estaba).
  anterior: number | null
  valor: number
  diferencia: number
  situacion: SituacionAbono
  // Pagos en el lote a nombre de otra persona: no se cuentan.
  otros: { cliente: string; valor: number }[]
}

const claveLote = (lote: string) => lote.trim().toUpperCase()
const claveCliente = (nombre: string) =>
  nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
// Misma persona aunque SAP la tenga escrita de dos formas (3 de cada 4 palabras iguales);
// mismo criterio que el backend (abonos-sap.util.ts).
function mismaPersona(uno: string, otro: string): boolean {
  const a = claveCliente(uno).split(" ")
  const b = claveCliente(otro).split(" ")
  const comunes = a.filter((p) => p && b.includes(p)).length
  return comunes / Math.max(a.length, b.length) >= 0.75
}
// SAP y el Excel redondean distinto cada pago: hasta unos centavos por lote no es un cambio.
const TOLERANCIA = 0.1
const r2 = (n: number) => Math.round(n * 100) / 100

export function compararAbonos(
  leidos: LoteSapLeido[],
  anterior: AbonoCarga[]
): LoteComparado[] {
  const previos = new Map<string, AbonoCarga[]>()
  for (const f of anterior) {
    const filas = previos.get(claveLote(f.lote)) ?? []
    filas.push(f)
    previos.set(claveLote(f.lote), filas)
  }
  return leidos
    .filter((l) => !l.error)
    .map((l) => {
      const delLote = previos.get(claveLote(l.lote))
      const suyas = delLote?.filter((f) => mismaPersona(f.cliente, l.cliente)) ?? []
      const antes = suyas.length === 0 ? null : r2(suyas.reduce((s, f) => s + f.valor, 0))
      const diferencia = r2(l.valor - (antes ?? 0))
      const situacion: SituacionAbono = !delLote
        ? "lote_nuevo"
        : antes === null
          ? "cliente_nuevo"
          : Math.abs(diferencia) < TOLERANCIA
            ? "igual"
            : l.valor === 0
              ? "sin_pagos"
              : diferencia > 0
                ? "subio"
                : "bajo"
      return {
        lote: l.lote,
        cliente: l.cliente,
        origen: l.origen,
        anterior: antes,
        valor: l.valor,
        diferencia,
        situacion,
        otros: l.otros,
      }
    })
}

// Con cliente nuevo hay que revisar la comisión: el lote pudo quedar a nombre del anterior.
export const porRevisar = (f: LoteComparado) =>
  f.situacion === "bajo" ||
  f.situacion === "cliente_nuevo" ||
  f.situacion === "sin_pagos" ||
  f.otros.length > 0

export const esVentaNueva = (f: LoteComparado) => f.origen !== "pendiente"

// Un cliente activo por lote; los que aún no pagan van en cero.
export function abonosParaGuardar(leidos: LoteSapLeido[]): AbonoCarga[] {
  return leidos
    .filter((l) => !l.error)
    .map((l) => ({ lote: l.lote, cliente: l.cliente, valor: l.valor }))
}

// Fecha local AAAA-MM-DD: hasta cuándo se leen los pagos.
export function fechaHoy(hoy = new Date()): string {
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`
}
