// Reporte "Tiempos de venta" (/reportes?r=tiempos-venta): cuánto tarda una venta desde
// que se abre el proceso hasta que queda completa (pago aprobado → venta_nueva_at), con
// el desglose por etapa. No hay fecha de aprobación de cada etapa, así que cada tramo va
// hasta que se crea la etapa siguiente:
//   Oferta         = abrir el proceso → crear el financiamiento
//   Financiamiento = crear el financiamiento → crear el pago
//   Pago           = crear el pago → pago aprobado (venta completa)

import type { VentaConTiempos } from "@/lib/api/reportes-api"

const HORA = 60 * 60 * 1000
const DIA = 24 * HORA

export type EtapaVenta = "oferta" | "financiamiento" | "pago"

export const ETAPAS: { id: EtapaVenta; nombre: string; descripcion: string }[] = [
  {
    id: "oferta",
    nombre: "Oferta",
    descripcion: "De abrir el proceso a crear el financiamiento",
  },
  {
    id: "financiamiento",
    nombre: "Financiamiento",
    descripcion: "De crear el financiamiento a crear el pago",
  },
  { id: "pago", nombre: "Pago", descripcion: "De crear el pago a su aprobación" },
]

export type VentaMedida = VentaConTiempos & {
  /** Total en días (de abrir el proceso a la venta completa). */
  dias: number
  /** Días de cada etapa; null si falta la fecha de alguna punta. */
  etapas: Record<EtapaVenta, number | null>
}

function ms(valor: string | null | undefined): number | null {
  if (!valor) return null
  const t = new Date(valor).getTime()
  return Number.isNaN(t) ? null : t
}

// Tramo entre dos fechas, en días; nunca negativo (una oferta copiada o un dato raro
// puede tener la fecha de inicio después del fin).
function tramo(inicio: number | null, fin: number | null): number | null {
  if (inicio === null || fin === null) return null
  return Math.max(0, fin - inicio) / DIA
}

export function medir(venta: VentaConTiempos): VentaMedida | null {
  const creado = ms(venta.creado_at)
  const fin = ms(venta.venta_at)
  if (creado === null || fin === null) return null
  const financiamiento = ms(venta.financiamiento_at)
  const pago = ms(venta.pago_at)
  return {
    ...venta,
    dias: tramo(creado, fin) ?? 0,
    etapas: {
      oferta: tramo(creado, financiamiento),
      financiamiento: tramo(financiamiento, pago),
      pago: tramo(pago, fin),
    },
  }
}

export function media(valores: number[]): number | null {
  if (valores.length === 0) return null
  return valores.reduce((a, b) => a + b, 0) / valores.length
}

export function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null
  const orden = [...valores].sort((a, b) => a - b)
  const medio = Math.floor(orden.length / 2)
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2
}

export type Estadistica = {
  ventas: number
  media: number | null
  mediana: number | null
  minimo: number | null
  maximo: number | null
}

export function estadistica(valores: number[]): Estadistica {
  return {
    ventas: valores.length,
    media: media(valores),
    mediana: mediana(valores),
    minimo: valores.length ? Math.min(...valores) : null,
    maximo: valores.length ? Math.max(...valores) : null,
  }
}

export function porEtapa(ventas: VentaMedida[]): Record<EtapaVenta, Estadistica> {
  const resultado = {} as Record<EtapaVenta, Estadistica>
  for (const etapa of ETAPAS) {
    resultado[etapa.id] = estadistica(
      ventas.map((v) => v.etapas[etapa.id]).filter((d): d is number => d !== null)
    )
  }
  return resultado
}

/** Estadística por grupo (asesor o proyecto), de la media más alta a la más baja. */
export function porGrupo(
  ventas: VentaMedida[],
  clave: (v: VentaMedida) => string | null
): ({ grupo: string } & Estadistica)[] {
  const grupos = new Map<string, number[]>()
  for (const v of ventas) {
    const grupo = clave(v)?.trim() || "Sin asignar"
    grupos.set(grupo, [...(grupos.get(grupo) ?? []), v.dias])
  }
  return Array.from(grupos.entries())
    .map(([grupo, dias]) => ({ grupo, ...estadistica(dias) }))
    .sort((a, b) => (b.media ?? 0) - (a.media ?? 0))
}

/** Las ventas que más se tardaron, de la más lenta a la más rápida. */
export function masLentas(ventas: VentaMedida[], cantidad = 15): VentaMedida[] {
  return [...ventas].sort((a, b) => b.dias - a.dias).slice(0, cantidad)
}

/** "45 min", "2 h 15 min", "1,5 días", "12 días". */
export function duracion(dias: number | null | undefined): string {
  if (dias === null || dias === undefined || Number.isNaN(dias)) return "—"
  if (dias < 1) {
    // Menos de un día: minutos, o horas y minutos ("45 min", "2 h 15 min").
    const minutos = Math.round(dias * 24 * 60)
    if (minutos < 60) return `${minutos} min`
    const horas = Math.floor(minutos / 60)
    const resto = minutos % 60
    return resto ? `${horas} h ${resto} min` : `${horas} h`
  }
  const redondeado = dias < 10 ? Math.round(dias * 10) / 10 : Math.round(dias)
  const texto = redondeado.toLocaleString("es-EC", { maximumFractionDigits: 1 })
  return `${texto} ${redondeado === 1 ? "día" : "días"}`
}

// ---------------------------------------------------------------- Excel (CSV)

const dosDecimales = (n: number | null) =>
  n === null ? "" : (Math.round(n * 100) / 100).toFixed(2).replace(".", ",")

function celda(valor: string): string {
  return /[";\n\r]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor
}

function fechaHora(valor: string | null | undefined): string {
  const t = ms(valor)
  if (t === null) return ""
  const f = new Date(t)
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}`
}

export function construirCsvTiempos(ventas: VentaMedida[], filtros: string[]): string {
  const total = estadistica(ventas.map((v) => v.dias))
  const etapas = porEtapa(ventas)
  const lineas: string[][] = [
    ["Tiempos de venta (días)"],
    ["Filtros", filtros.join(" | ") || "Ninguno"],
    [],
    ["", "Ventas", "Media", "Mediana", "Mínimo", "Máximo"],
    [
      "Total",
      String(total.ventas),
      dosDecimales(total.media),
      dosDecimales(total.mediana),
      dosDecimales(total.minimo),
      dosDecimales(total.maximo),
    ],
    ...ETAPAS.map((e) => [
      e.nombre,
      String(etapas[e.id].ventas),
      dosDecimales(etapas[e.id].media),
      dosDecimales(etapas[e.id].mediana),
      dosDecimales(etapas[e.id].minimo),
      dosDecimales(etapas[e.id].maximo),
    ]),
    [],
    [
      "Proceso",
      "Lote",
      "Cliente",
      "Asesor",
      "Proyecto",
      "Tipo de financiamiento",
      "Lugar de venta",
      "Proceso abierto",
      "Venta completa",
      "Días totales",
      "Días oferta",
      "Días financiamiento",
      "Días pago",
    ],
    ...[...ventas]
      .sort((a, b) => b.dias - a.dias)
      .map((v) => [
        String(v.id),
        v.lote ?? "",
        v.cliente ?? "",
        v.asesor ?? "",
        v.proyecto ?? "",
        v.tipo_financiamiento ?? "",
        v.lugar_venta ?? "",
        fechaHora(v.creado_at),
        fechaHora(v.venta_at),
        dosDecimales(v.dias),
        dosDecimales(v.etapas.oferta),
        dosDecimales(v.etapas.financiamiento),
        dosDecimales(v.etapas.pago),
      ]),
  ]
  return "﻿" + lineas.map((fila) => fila.map(celda).join(";")).join("\r\n")
}

export function descargarTiemposExcel(ventas: VentaMedida[], filtros: string[]) {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  const nombre = `tiempos-venta-${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}.csv`
  const blob = new Blob([construirCsvTiempos(ventas, filtros)], {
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

// ---------------------------------------------------------------- Gráficos

/** Rangos del histograma "¿Cuánto tardan las ventas?" (en días). */
export const RANGOS_TIEMPO: { hasta: number; etiqueta: string }[] = [
  { hasta: 1 / 24, etiqueta: "< 1 h" },
  { hasta: 3 / 24, etiqueta: "1–3 h" },
  { hasta: 8 / 24, etiqueta: "3–8 h" },
  { hasta: 1, etiqueta: "8 h–1 día" },
  { hasta: 3, etiqueta: "1–3 días" },
  { hasta: 7, etiqueta: "3–7 días" },
  { hasta: Infinity, etiqueta: "> 7 días" },
]

/** Cuántas ventas caen en cada rango de tiempo. */
export function histograma(ventas: VentaMedida[]): { etiqueta: string; valor: number }[] {
  const conteo = RANGOS_TIEMPO.map((r) => ({ etiqueta: r.etiqueta, valor: 0 }))
  for (const v of ventas) {
    const i = RANGOS_TIEMPO.findIndex((r) => v.dias < r.hasta)
    conteo[i === -1 ? conteo.length - 1 : i].valor++
  }
  return conteo
}

/**
 * Reparto de las ventas para el pastel: de mayor a menor, y lo que pase de `maximo`
 * partes se junta en "Otros" (más colores no se distinguen).
 */
export function reparto(
  ventas: VentaMedida[],
  clave: (v: VentaMedida) => string | null,
  maximo = 5
): { nombre: string; valor: number; porcentaje: number }[] {
  const conteo = new Map<string, number>()
  for (const v of ventas) {
    const nombre = clave(v)?.trim() || "Sin asignar"
    conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1)
  }
  const orden = Array.from(conteo.entries()).sort((a, b) => b[1] - a[1])
  const partes =
    orden.length > maximo
      ? [
          ...orden.slice(0, maximo - 1),
          ["Otros", orden.slice(maximo - 1).reduce((a, [, n]) => a + n, 0)] as const,
        ]
      : orden
  const total = ventas.length || 1
  return partes.map(([nombre, valor]) => ({
    nombre,
    valor,
    porcentaje: (valor / total) * 100,
  }))
}
