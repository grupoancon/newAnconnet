// Reporte de trámites del lote (/gestion/tramites/reporte): totales, resumen por mes y
// exportación a Excel. Se arma en el navegador con las filas que trae
// GET /tramites/reporte, respetando los filtros en pantalla.
//
// Excel: CSV con ";" y BOM UTF-8, igual que los demás reportes (Excel en español lo abre
// en columnas y con tildes).

import type { TipoTramite, TramiteReporte } from "@/lib/api/tramites-api"
import { fechaLocal } from "@/lib/fecha-local"
import { ESTADO_TRAMITE, NOMBRE_TIPO } from "@/lib/tramites"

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

const num = (v: string | number | null | undefined) => Number(v) || 0
const r2 = (n: number) => Math.round(n * 100) / 100

export const esRetiro = (tipo: TipoTramite) =>
  tipo === "retiro_desistimiento" || tipo === "retiro_incumplimiento"

// Anulados y rechazados no tienen efecto: no suman en los totales de dinero.
export const cuentaEnTotales = (t: TramiteReporte) =>
  t.estado !== "anulado" && t.estado !== "rechazado"

/** Lo que se descuenta en un retiro: multas + gastos administrativos + otros gastos. */
export const multasYGastos = (t: TramiteReporte) =>
  esRetiro(t.tipo)
    ? r2(num(t.multa) + num(t.gastos_administrativos) + num(t.total_otros))
    : 0

/** Monto principal: devolución en retiros; abono que pasa al proceso nuevo en traspasos. */
export const montoPrincipal = (t: TramiteReporte) =>
  esRetiro(t.tipo) ? num(t.devolucion) : num(t.abono_aplicado)

/** Destino del trámite: lote nuevo (cambio) o nuevo titular (cesión). */
export function destino(t: TramiteReporte): string {
  if (t.tipo === "cambio_lote") return t.lote_destino ?? ""
  if (t.tipo === "cesion_derechos") return t.cesionario_nombre ?? ""
  return ""
}

/** Mes del trámite ("YYYY-MM") por su fecha de ingreso, en hora local. */
export const mesDe = (t: TramiteReporte) => fechaLocal(t.created_at).slice(0, 7)

export function nombreMes(mes: string): string {
  const [anio, m] = mes.split("-")
  return `${MESES[Number(m) - 1] ?? m} ${anio}`
}

export type Totales = {
  tramites: number
  retiros: number
  cambios: number
  cesiones: number
  devolucion: number
  devuelto: number
  porDevolver: number
  multasYGastos: number
  abonoTraspasado: number
}

export function totales(filas: TramiteReporte[]): Totales {
  const t: Totales = {
    tramites: filas.length,
    retiros: 0,
    cambios: 0,
    cesiones: 0,
    devolucion: 0,
    devuelto: 0,
    porDevolver: 0,
    multasYGastos: 0,
    abonoTraspasado: 0,
  }
  for (const f of filas) {
    if (esRetiro(f.tipo)) t.retiros++
    else if (f.tipo === "cambio_lote") t.cambios++
    else t.cesiones++
    if (!cuentaEnTotales(f)) continue
    if (esRetiro(f.tipo)) {
      t.devolucion += num(f.devolucion)
      t.devuelto += num(f.devuelto)
      t.multasYGastos += multasYGastos(f)
    } else {
      t.abonoTraspasado += num(f.abono_aplicado)
    }
  }
  t.devolucion = r2(t.devolucion)
  t.devuelto = r2(t.devuelto)
  t.porDevolver = r2(Math.max(0, t.devolucion - t.devuelto))
  t.multasYGastos = r2(t.multasYGastos)
  t.abonoTraspasado = r2(t.abonoTraspasado)
  return t
}

export type FilaMes = {
  mes: string
  proyecto: string
  retiros: number
  cambios: number
  cesiones: number
  total: number
  devolucion: number
  multasYGastos: number
  abonoTraspasado: number
}

export type GrupoMes = { mes: string; filas: FilaMes[]; total: FilaMes }

function filaVacia(mes: string, proyecto: string): FilaMes {
  return {
    mes,
    proyecto,
    retiros: 0,
    cambios: 0,
    cesiones: 0,
    total: 0,
    devolucion: 0,
    multasYGastos: 0,
    abonoTraspasado: 0,
  }
}

function sumar(destinoFila: FilaMes, f: TramiteReporte) {
  if (esRetiro(f.tipo)) destinoFila.retiros++
  else if (f.tipo === "cambio_lote") destinoFila.cambios++
  else destinoFila.cesiones++
  destinoFila.total++
  if (!cuentaEnTotales(f)) return
  if (esRetiro(f.tipo)) {
    destinoFila.devolucion = r2(destinoFila.devolucion + num(f.devolucion))
    destinoFila.multasYGastos = r2(destinoFila.multasYGastos + multasYGastos(f))
  } else {
    destinoFila.abonoTraspasado = r2(destinoFila.abonoTraspasado + num(f.abono_aplicado))
  }
}

/** Resumen por mes (más reciente primero) y, dentro de cada mes, por proyecto. */
export function resumenPorMes(filas: TramiteReporte[]): GrupoMes[] {
  const grupos = new Map<string, Map<string, FilaMes>>()
  for (const f of filas) {
    const mes = mesDe(f)
    if (!mes) continue
    const proyecto = f.proyecto?.trim() || "Sin proyecto"
    const porProyecto = grupos.get(mes) ?? new Map<string, FilaMes>()
    grupos.set(mes, porProyecto)
    const fila = porProyecto.get(proyecto) ?? filaVacia(mes, proyecto)
    porProyecto.set(proyecto, fila)
    sumar(fila, f)
  }
  return Array.from(grupos.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([mes, porProyecto]) => {
      const filasMes = Array.from(porProyecto.values()).sort((a, b) =>
        a.proyecto.localeCompare(b.proyecto)
      )
      const total = filaVacia(mes, "Total")
      for (const f of filasMes) {
        total.retiros += f.retiros
        total.cambios += f.cambios
        total.cesiones += f.cesiones
        total.total += f.total
        total.devolucion = r2(total.devolucion + f.devolucion)
        total.multasYGastos = r2(total.multasYGastos + f.multasYGastos)
        total.abonoTraspasado = r2(total.abonoTraspasado + f.abonoTraspasado)
      }
      return { mes, filas: filasMes, total }
    })
}

// ---------------------------------------------------------------- Excel (CSV)

function fechaCsv(valor: string | null | undefined): string {
  const f = fechaLocal(valor)
  if (!f) return ""
  const [anio, mes, dia] = f.split("-")
  return `${dia}/${mes}/${anio}`
}

// Coma decimal para que Excel en español lo lea como número.
const monto = (n: number) => n.toFixed(2).replace(".", ",")

function celda(valor: string): string {
  return /[";\n\r]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor
}

function marcaAhora(): string {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}`
}

export function construirCsvTramites(filas: TramiteReporte[], filtros: string[]): string {
  const t = totales(filas)
  const lineas: string[][] = [
    ["Reporte de trámites del lote"],
    ["Generado", marcaAhora()],
    ["Filtros", filtros.join(" | ") || "Ninguno"],
    [],
    ["Totales (sin anulados ni rechazados en los montos)"],
    ["Trámites", String(t.tramites)],
    ["Retiros", String(t.retiros)],
    ["Cambios de lote", String(t.cambios)],
    ["Cesiones de derechos", String(t.cesiones)],
    ["Devolución total (retiros)", monto(t.devolucion)],
    ["Devuelto", monto(t.devuelto)],
    ["Por devolver", monto(t.porDevolver)],
    ["Multas y gastos (retiros)", monto(t.multasYGastos)],
    ["Abono traspasado (cambios y cesiones)", monto(t.abonoTraspasado)],
    [],
    ["Resumen por mes"],
    [
      "Mes",
      "Proyecto",
      "Retiros",
      "Cambios de lote",
      "Cesiones",
      "Total",
      "Devolución",
      "Multas y gastos",
      "Abono traspasado",
    ],
    ...resumenPorMes(filas).flatMap((g) =>
      [...g.filas, g.total].map((f) => [
        nombreMes(f.mes),
        f.proyecto,
        String(f.retiros),
        String(f.cambios),
        String(f.cesiones),
        String(f.total),
        monto(f.devolucion),
        monto(f.multasYGastos),
        monto(f.abonoTraspasado),
      ])
    ),
    [],
    ["Listado"],
    [
      "#",
      "Fecha",
      "Tipo",
      "Estado",
      "Lote",
      "Proyecto",
      "Cliente",
      "Identificación",
      "Lote nuevo / nuevo titular",
      "Precio de venta",
      "Total abonado",
      "Multas y gastos",
      "Devolución / abono",
      "Devuelto",
      "Cuotas devueltas",
      "Nota de crédito",
      "Ingresado por",
      "Aprobado por",
      "Ejecutado",
    ],
    ...filas.map((f) => [
      String(f.id),
      fechaCsv(f.created_at),
      NOMBRE_TIPO[f.tipo],
      ESTADO_TRAMITE[f.estado].texto,
      f.lote,
      f.proyecto ?? "",
      f.cliente ?? "",
      f.cedula ?? "",
      destino(f),
      monto(num(f.precio_venta)),
      monto(num(f.total_abonado)),
      monto(multasYGastos(f)),
      monto(montoPrincipal(f)),
      esRetiro(f.tipo) ? monto(f.devuelto) : "",
      esRetiro(f.tipo) && f.cuotas > 0 ? `${f.cuotasDevueltas}/${f.cuotas}` : "",
      f.aplica_nota_credito ? monto(num(f.nota_credito)) : "",
      f.creado_por ?? "",
      f.revisado_por ?? "",
      fechaCsv(f.ejecutado_at),
    ]),
  ]
  return "﻿" + lineas.map((fila) => fila.map(celda).join(";")).join("\r\n")
}

export function descargarTramitesExcel(filas: TramiteReporte[], filtros: string[]) {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  const nombre = `tramites-${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}.csv`
  const blob = new Blob([construirCsvTramites(filas, filtros)], {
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
