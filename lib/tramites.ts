// Textos, colores y cálculos de los trámites del lote, compartidos por las pantallas.
// La liquidación repite la fórmula de newApi (tramites/liquidacion.ts) solo para la
// vista previa mientras se edita: el valor que vale es el que guarda el backend.

import type { EstadoTramite, TipoTramite } from "@/lib/api/tramites-api"

export const NOMBRE_TIPO: Record<TipoTramite, string> = {
  retiro_desistimiento: "Retiro por desistimiento",
  retiro_incumplimiento: "Retiro por incumplimiento",
  cambio_lote: "Cambio de lote",
  cesion_derechos: "Cesión de derechos",
}

export const ESTADO_TRAMITE: Record<EstadoTramite, { texto: string; clase: string }> = {
  borrador: { texto: "Borrador", clase: "bg-muted text-muted-foreground" },
  en_revision: {
    texto: "En revisión",
    clase: "bg-status-reservado-bg text-status-reservado-fg",
  },
  aprobado: {
    texto: "Aprobado · falta ejecutar",
    clase: "bg-status-hipotecado-bg text-status-hipotecado-fg",
  },
  ejecutado: {
    texto: "Ejecutado",
    clase: "bg-status-disponible-bg text-status-disponible-fg",
  },
  rechazado: {
    texto: "Rechazado",
    clase: "bg-status-bloqueado-bg text-status-bloqueado-fg",
  },
  anulado: { texto: "Anulado", clase: "bg-status-bloqueado-bg text-status-bloqueado-fg" },
}

export function dinero(valor: string | number | null | undefined): string {
  const n = Number(valor)
  if (valor === null || valor === undefined || valor === "" || Number.isNaN(n)) return "—"
  return new Intl.NumberFormat("es-US", { style: "currency", currency: "USD" }).format(n)
}

export function fecha(valor: string | null | undefined): string {
  if (!valor) return "—"
  const [a, m, d] = valor.slice(0, 10).split("-")
  return a && m && d ? `${d}/${m}/${a}` : "—"
}

export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "—"
  const f = new Date(iso)
  if (Number.isNaN(f.getTime())) return "—"
  return f.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

export function liquidar(e: {
  precioVenta: number
  abonoCapital: number
  anticiposEscritura: number
  porcentajeMulta: number
  porcentajeGastos: number
  otros: number
  aplicaNotaCredito: boolean
  porcentajeNotaCredito: number
  /** Valores escritos a mano: ganan sobre el % (y la multa, sobre el tope). */
  multaManual?: number | null
  gastosManual?: number | null
  /** Multas adicionales de la tarjeta «Multas». */
  multasExtra?: number
  notaCreditoManual?: number | null
}) {
  const extra = r2(e.multasExtra ?? 0)
  const totalAbonado = r2(e.abonoCapital + e.anticiposEscritura)
  const gastos =
    e.gastosManual != null
      ? r2(e.gastosManual)
      : r2((e.abonoCapital * e.porcentajeGastos) / 100)
  // Tope: la multa no pasa lo que queda del abono después de gastos y otros gastos.
  const multaCalculada = r2((e.precioVenta * e.porcentajeMulta) / 100)
  const multa =
    e.multaManual != null
      ? r2(e.multaManual)
      : r2(Math.min(multaCalculada, Math.max(0, totalAbonado - gastos - e.otros - extra)))
  const totalMultas = r2(multa + gastos + extra)
  const descuentos = r2(totalMultas + e.otros)
  return {
    totalAbonado,
    multa,
    multaCalculada,
    gastos,
    multasExtra: extra,
    totalMultas,
    otros: r2(e.otros),
    descuentos,
    devolucion: r2(Math.max(0, totalAbonado - descuentos)),
    notaCredito: !e.aplicaNotaCredito
      ? 0
      : e.notaCreditoManual != null
        ? r2(e.notaCreditoManual)
        : r2((e.precioVenta * e.porcentajeNotaCredito) / 100),
  }
}

/** Cuotas mensuales iguales; la última absorbe los centavos. */
export function planCuotas(total: number, n: number, primera: string) {
  const cuotas = Math.max(0, Math.floor(n))
  if (!cuotas || r2(total) <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(primera)) return []
  const base = Math.floor((r2(total) * 100) / cuotas) / 100
  const [a, m, d] = primera.split("-").map(Number)
  return Array.from({ length: cuotas }, (_, i) => {
    const destino = new Date(Date.UTC(a, m - 1 + i, 1))
    const ultimo = new Date(
      Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0)
    ).getUTCDate()
    destino.setUTCDate(Math.min(d, ultimo))
    return {
      fecha: destino.toISOString().slice(0, 10),
      valor: (i === cuotas - 1 ? r2(total - base * (cuotas - 1)) : base).toFixed(2),
    }
  })
}

// ── Montos en letras (certificado de nota de crédito) ─────────────────────────────

const UNIDADES = [
  "",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
  "veinte",
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
]
const DECENAS = [
  "",
  "",
  "",
  "treinta",
  "cuarenta",
  "cincuenta",
  "sesenta",
  "setenta",
  "ochenta",
  "noventa",
]
const CENTENAS = [
  "",
  "ciento",
  "doscientos",
  "trescientos",
  "cuatrocientos",
  "quinientos",
  "seiscientos",
  "setecientos",
  "ochocientos",
  "novecientos",
]

function hasta999(n: number): string {
  if (n === 0) return ""
  if (n === 100) return "cien"
  const c = Math.floor(n / 100)
  const resto = n % 100
  let texto = ""
  if (resto < 30) texto = UNIDADES[resto]
  else {
    const d = Math.floor(resto / 10)
    const u = resto % 10
    texto = u ? `${DECENAS[d]} y ${UNIDADES[u]}` : DECENAS[d]
  }
  return [CENTENAS[c], texto].filter(Boolean).join(" ")
}

/** Entero en letras ("uno" se apocopa a "un" delante de "mil" y "millones"). */
function enteroEnLetras(n: number): string {
  if (n === 0) return "cero"
  const apocope = (t: string) => t.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un")
  const millones = Math.floor(n / 1_000_000)
  const miles = Math.floor((n % 1_000_000) / 1000)
  const resto = n % 1000
  const partes: string[] = []
  if (millones) {
    partes.push(
      millones === 1 ? "un millón" : `${apocope(enteroEnLetras(millones))} millones`
    )
  }
  if (miles) partes.push(miles === 1 ? "mil" : `${apocope(hasta999(miles))} mil`)
  if (resto) partes.push(hasta999(resto))
  return partes.join(" ")
}

/** 850.5 → "OCHOCIENTOS CINCUENTA CON 50/100" (para "USD. 850.50 (… dólares)"). */
export function montoEnLetras(valor: number | string): string {
  const total = Math.round(Math.abs(Number(valor) || 0) * 100)
  const entero = Math.floor(total / 100)
  const centavos = total % 100
  return `${enteroEnLetras(entero)} con ${String(centavos).padStart(2, "0")}/100`.toUpperCase()
}

/** Cambio de lote: todo lo pagado pasa al lote nuevo; si es más barato, lo que sobra
 *  queda como abono y no se devuelve (misma regla que newApi, liquidacion.ts). */
export function cambioLote(totalAbonado: number, precioDestino: number) {
  const credito = r2(Math.max(0, totalAbonado))
  const precio = r2(Math.max(0, precioDestino))
  const abonoAplicado = r2(Math.min(credito, precio))
  return {
    credito,
    abonoAplicado,
    excedente: r2(credito - abonoAplicado),
    saldoDestino: r2(precio - abonoAplicado),
  }
}
