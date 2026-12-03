// Reglas compartidas del historial de cambios de lotes/proyectos: nombres de campos,
// qué cuenta como "importante" (valores y estado) y la exportación a Excel (CSV). Lo
// usan la hoja de historial y la exportación en bloque de Gestión de inventario.

import type { CambioHistorial, EventoHistorial } from "@/lib/api/inventario-api"

// Nombre legible de cada campo que registra el backend (ver snapshotLote /
// snapshotProyecto en newApi, inventario-historial.service.ts). El orden de este objeto
// es el orden en que se listan los campos.
export const ETIQUETAS: Record<string, string> = {
  codigo: "Código",
  estado: "Estado",
  id_proyecto: "Proyecto",
  pvp: "Precio (PVP)",
  costo: "Costo",
  areaUtil: "Área útil",
  areaProtec: "Área de protección",
  numFac: "N.º de factura",
  anioFac: "Año de factura",
  plano: "Ubicación en el plano",
  nombre: "Nombre",
  nomenclatura: "Nomenclatura",
  etapa: "Etapa",
  direccion: "Dirección",
  fecha_entrega: "Fecha de entrega",
  escritura: "Valor de escritura",
  alicuota: "Alícuota",
  componentesAlicuota: "Componentes de alícuota",
  descripcion: "Descripción",
  plano_url: "Plano del proyecto",
  imagen_url: "Imagen del proyecto",
  sin_interes_habilitado: "Sin interés habilitado",
  sin_interes_fecha_limite: "Sin interés hasta",
  orden: "Posición en la lista",
}

export const CAMPOS_DINERO = new Set(["pvp", "costo", "escritura", "alicuota"])
export const CAMPOS_URL = new Set(["plano_url", "imagen_url"])

// Lo que importa ver de un vistazo: cambios de valores (dinero) y de estado.
export const IMPORTANTES: Record<string, string> = {
  estado: "Estado",
  pvp: "Precio",
  costo: "Costo",
  escritura: "Escritura",
  alicuota: "Alícuota",
  componentesAlicuota: "Alícuotas",
}

export const ACCIONES: Record<string, string> = {
  CREATE: "Creación",
  UPDATE: "Edición",
  UPDATE_ESTADO: "Cambio de estado",
  DELETE: "Eliminación",
}

export function esImportante(c: CambioHistorial) {
  return c.campo in IMPORTANTES
}

// Creaciones y eliminaciones siempre cuentan; las ediciones solo si tocan valores o
// estado (o, en eventos viejos sin detalle, si traen una observación).
export function esEventoRelevante(e: EventoHistorial) {
  return (
    e.accion === "CREATE" ||
    e.accion === "DELETE" ||
    e.cambios.some(esImportante) ||
    (e.cambios.length === 0 && Boolean(e.descripcion || e.motivo))
  )
}

export function formatearFechaHora(iso: string) {
  if (!iso) return "Fecha desconocida"
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return "Fecha desconocida"
  return fecha.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

// "Nombre: $45 desde 2026-05-30; Otro: $10" → una línea por componente. Si llega el
// JSON crudo de un evento viejo ([{"valor":45,"nombre":…}]) también se entiende.
export function lineasComponentes(valor: string): string[] {
  if (valor.trim().startsWith("[")) {
    try {
      const lista = JSON.parse(valor) as {
        nombre?: string
        valor?: number
        fechaInicio?: string | null
      }[]
      return lista.map(
        (c) =>
          `${c.nombre?.trim() || "Sin nombre"}: $${Number(c.valor) || 0}${
            c.fechaInicio ? ` desde ${String(c.fechaInicio).slice(0, 10)}` : ""
          }`
      )
    } catch {
      return [valor]
    }
  }
  return valor.split("; ")
}

const ORDEN_CAMPOS = Object.keys(ETIQUETAS)
export function ordenarCambios(cambios: CambioHistorial[]) {
  const posicion = (campo: string) => {
    const i = ORDEN_CAMPOS.indexOf(campo)
    return i === -1 ? ORDEN_CAMPOS.length : i
  }
  return [...cambios].sort((a, b) => posicion(a.campo) - posicion(b.campo))
}

// En una creación solo interesan los campos que quedaron con valor.
export function cambiosVisibles(evento: EventoHistorial) {
  return ordenarCambios(
    evento.accion === "CREATE"
      ? evento.cambios.filter((c) => c.despues !== null && c.despues !== "")
      : evento.cambios
  )
}

/** Valor de un campo como texto plano (para Excel). */
export function valorComoTexto(
  campo: string,
  valor: string | null,
  nombreProyecto?: (id: number) => string | null | undefined
): string {
  if (valor === null || valor === "") return ""
  if (CAMPOS_DINERO.has(campo) && !Number.isNaN(Number(valor))) {
    return Number(valor).toFixed(2)
  }
  if (campo === "componentesAlicuota") return lineasComponentes(valor).join(" | ")
  if (campo === "id_proyecto") return nombreProyecto?.(Number(valor)) || `#${valor}`
  return valor
}

// --- Excel (CSV) ---------------------------------------------------------------------
// ";" como separador y BOM UTF-8: así Excel en español lo abre en columnas y con tildes
// (mismo criterio que lib/entregas-reporte.ts).

function celdaCsv(valor: string): string {
  return /[";\n\r]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor
}

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement("a")
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  URL.revokeObjectURL(url)
}

function fechaArchivo() {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}`
}

function fechaYHora(iso: string): [string, string] {
  const f = new Date(iso)
  if (!iso || Number.isNaN(f.getTime())) return ["", ""]
  const dos = (n: number) => String(n).padStart(2, "0")
  return [
    `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()}`,
    `${dos(f.getHours())}:${dos(f.getMinutes())}`,
  ]
}

export type OpcionesExportacion = {
  tipo: "lote" | "proyecto"
  eventos: (EventoHistorial & { lote: string | null; proyecto: string | null })[]
  soloImportantes: boolean
  // Resumen legible de los filtros, ej. ["Proyecto: Perla Verde", "Desde: 01/11/2026"]
  filtros: string[]
  nombreArchivo: string
  nombreProyecto?: (id: number) => string | null | undefined
}

/**
 * Una fila por campo cambiado (un evento con 3 campos = 3 filas), para poder filtrar
 * y ordenar en Excel por lote, campo, usuario o fecha.
 */
export function descargarHistorialExcel(opciones: OpcionesExportacion) {
  const { tipo, soloImportantes, nombreProyecto } = opciones
  const eventos = soloImportantes
    ? opciones.eventos.filter(esEventoRelevante)
    : opciones.eventos

  const encabezados = [
    "Fecha",
    "Hora",
    ...(tipo === "lote" ? ["Lote"] : []),
    "Proyecto",
    "Usuario",
    "Acción",
    "Campo",
    "Valor anterior",
    "Valor nuevo",
    "Motivo / observación",
    "Origen",
  ]

  const filas: string[][] = []
  for (const e of eventos) {
    const [fecha, hora] = fechaYHora(e.fecha)
    const usuario =
      e.usuario ?? (e.origen === "intranet-vieja" ? "Sin usuario" : "Sistema")
    const comunes = (campo: string, antes: string, despues: string) => [
      fecha,
      hora,
      ...(tipo === "lote" ? [e.lote ?? ""] : []),
      e.proyecto ?? "",
      usuario,
      ACCIONES[e.accion] ?? e.accion,
      campo,
      antes,
      despues,
      [e.motivo, e.cambios.length > 0 ? null : e.descripcion].filter(Boolean).join(" — "),
      e.origen === "intranet-vieja" ? "Intranet vieja" : "Sistema",
    ]

    let cambios = cambiosVisibles(e)
    if (soloImportantes && e.accion !== "CREATE" && e.accion !== "DELETE") {
      cambios = cambios.filter(esImportante)
    }
    if (cambios.length === 0) {
      filas.push(comunes("", "", ""))
      continue
    }
    for (const c of cambios) {
      const sinAnterior = e.accion === "CREATE" || c.sinAnterior
      filas.push(
        comunes(
          ETIQUETAS[c.campo] ?? c.campo,
          sinAnterior ? "" : valorComoTexto(c.campo, c.antes, nombreProyecto),
          e.accion === "DELETE" ? "" : valorComoTexto(c.campo, c.despues, nombreProyecto)
        )
      )
    }
  }

  const ahora = new Date()
  const lineas = [
    [tipo === "lote" ? "Historial de cambios de lotes" : "Historial de cambios de proyectos"],
    ["Generado", ahora.toLocaleString("es-EC")],
    ["Filtros", opciones.filtros.join(" | ") || "Ninguno"],
    ["Contenido", soloImportantes ? "Solo cambios de valores y estado" : "Todos los cambios"],
    [],
    encabezados,
    ...filas,
  ].map((fila) => fila.map(celdaCsv).join(";"))

  descargar(
    new Blob(["﻿" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" }),
    `${opciones.nombreArchivo}-${fechaArchivo()}.csv`
  )
}
