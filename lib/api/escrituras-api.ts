// Wrappers tipados sobre los endpoints de escrituras (`/escrituras/*` en el backend).
// Todas las llamadas van con `credentials: "include"`: el backend identifica al actor
// via la cookie de sesion.

import { avisarSiSesionVencida } from "@/lib/api/sesion-vencida"

const ESCRITURAS_BASE_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/escrituras`
const TIMEOUT_MS = 30_000

export class EscriturasApiError extends Error {
  status: number
  code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = "EscriturasApiError"
    this.status = status
    this.code = code
  }
}

export type EtapaEscritura = "tramite" | "firmada" | "inscrita" | "entregada"

// Quién hace la escritura: "empresa" (nosotros: con liquidación y días estimados) o
// "cliente" (la hace el propio cliente: sin liquidación ni días estimados).
export type Tramita = "empresa" | "cliente"

export const TRAMITA_TEXTO: Record<Tramita, string> = {
  empresa: "Nosotros",
  cliente: "El cliente",
}

export type PasoEscritura = {
  id: number
  orden: number
  nombre: string
  // FIRMA / INSCRIPCION: los pasos que definen la etapa (ver calcularEtapa en el backend).
  hito: string | null
  // Una sola fecha (YYYY-MM-DD). Al completar sin fecha, el backend pone la de hoy.
  fecha: string | null
  // Días que se esperan entre el paso anterior y este (null = sin plazo).
  diasEstimados: number | null
  // Plazo real calculado por el backend: de la fecha del paso anterior (`desde`) a la
  // de este paso, o a hoy si es el paso actual sin fecha (`enCurso`).
  desde: string | null
  dias: number | null
  enCurso: boolean
  atrasado: boolean
  valor: number | null
  completado: boolean
  observacion: string | null
}

export type EscrituraListado = {
  id: number
  processId: number | null
  tramita: Tramita
  lote: string
  cliente: string
  identificacion: string | null
  // Proyecto real (proyectos.id); `proyecto` es su nombre.
  proyectoId: number | null
  proyecto: string | null
  // Cuantía de la escritura (se digita a mano).
  valor: number
  numeroPagos: number | null
  numeroNotaria: string | null
  // Día en que la carpeta pasó a archivo muerto (YYYY-MM-DD).
  fechaArchivoMuerto: string | null
  etapa: EtapaEscritura
  pasosTotal: number
  pasosCompletos: number
  gastos: number
  // Días en trámite: desde la fecha del paso 1 hasta hoy (o la entrega).
  dias: number | null
  // Paso actual que superó los días estimados, o null.
  atraso: AtrasoEscritura | null
  ultimaFecha: string | null
  creadoEn: string | null
  // Posición elegida a mano en la lista (null = sin orden manual).
  ordenManual: number | null
  pasos: PasoEscritura[]
}

export type AtrasoEscritura = {
  pasoId: number
  paso: string
  dias: number
  estimados: number
}

export type HistorialEscritura = {
  id: number
  usuario: string | null
  accion: string
  detalle: string | null
  fecha: string | null
}

export type EscrituraDetalle = EscrituraListado & {
  observacion: string | null
  historial: HistorialEscritura[]
}

export type VentaParaEscritura = {
  processId: number
  lote: string
  cliente: string
  identificacion: string | null
  proyectoId: number | null
  proyecto: string | null
  valor: number
  fecha: string | null
}

export type DatosEscritura = {
  tramita?: Tramita
  lote: string
  cliente: string
  identificacion?: string | null
  proyectoId?: number | null
  valor?: number | string | null
  numeroPagos?: number | string | null
  numeroNotaria?: string | null
  fechaArchivoMuerto?: string | null
  observacion?: string | null
}

export type LineaLiquidacion = {
  concepto: string
  valor: number | null
  observacion: string | null
}

export type Liquidacion = {
  // false = aún no se guardó: son los valores sugeridos.
  guardada: boolean
  para: string | null
  inmueble: string | null
  asunto: string | null
  fecha: string | null
  lineas: LineaLiquidacion[]
  total: number
  anticipo: number
  saldo: number
  observaciones: string | null
  titularCuenta: string | null
  cedulaCuenta: string | null
  bancoCuenta: string | null
  numeroCuenta: string | null
  actualizadoPor: string | null
  actualizadoEn: string | null
  // Configuración vigente: base de las sugerencias en pantalla.
  referencia: ReferenciaLiquidacion
  // Con qué configuración se guardó (null si aún no se guarda).
  calculadoCon: ReferenciaLiquidacion | null
}

// --- Configuración (/escrituras/configuracion) -----------------------------------

// Porcentajes en puntos: 1 = 1 %.
export type ParametrosEscritura = {
  minuta: number
  honorariosTramitador: number
  gastosAdministrativos: number
  porcentajeAlcabala: number
  porcentajeConsejo: number
  baseConsejo: number
  // Valor de notaría = subtotal × este % (cada proyecto puede tener el suyo).
  porcentajeNotaria: number
  porcentajeIva: number
  // Valor fijo que se suma al final de los derechos de notaría.
  cargoFijoNotaria: number
  // Derechos de registrador = cuantía × % + valor base + valor adicional.
  porcentajeRegistrador: number
  baseRegistrador: number
  adicionalRegistrador: number
}

export type CalculoRegistrador = {
  porcentaje: number
  subtotal: number
  base: number
  conBase: number
  adicional: number
  derechos: number
}

// Rango de cuantía y su factor: subtotal de notaría = SBU × factor.
export type RangoNotaria = { desde: number; hasta: number; factor: number }

export type ReferenciaLiquidacion = {
  // Derechos de registrador (null sin cuantía; falta en las guardadas antes de esto).
  registrador?: CalculoRegistrador | null
  parametros: ParametrosEscritura
  sbu: { anio: number; valor: number } | null
  // % de notaría propio del proyecto (null = el general).
  notariaProyecto: number | null
  // null si falta el SBU o la cuantía cae fuera de la tabla. Puede faltar en
  // liquidaciones guardadas antes de existir la tabla. Los campos del valor/IVA/total
  // pueden faltar en las guardadas antes de este cálculo.
  notaria?:
    | (RangoNotaria & {
        subtotal: number
        porcentaje?: number
        valor?: number
        porcentajeIva?: number
        iva?: number
        total?: number
        ivaSubtotal?: number
        subtotalConIva?: number
        suma?: number
        cargoFijo?: number
        // Lo que va en la línea "Derechos de notaría".
        derechos?: number
      })
    | null
}

export type SbuAnio = {
  anio: number
  valor: number
  actualizadoPor: string | null
  actualizadoEn: string | null
}

// porcentajeNotaria null = usa el % general.
export type ProyectoNotaria = {
  id: number
  nombre: string
  porcentajeNotaria: number | null
}

export type ConfiguracionEscrituras = {
  parametros: ParametrosEscritura
  sbu: SbuAnio[]
  tablaNotaria: RangoNotaria[]
  proyectos: ProyectoNotaria[]
}

export type GuardarLiquidacion = Omit<
  Liquidacion,
  | "guardada"
  | "total"
  | "saldo"
  | "anticipo"
  | "actualizadoPor"
  | "actualizadoEn"
  | "lineas"
  | "referencia"
  | "calculadoCon"
> & {
  anticipo: number | string | null
  lineas: {
    concepto: string
    valor: number | string | null
    observacion: string | null
  }[]
}

export type CambiosPaso = {
  nombre?: string
  fecha?: string | null
  diasEstimados?: number | string | null
  valor?: number | string | null
  completado?: boolean
  observacion?: string | null
}

async function escriturasFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${ESCRITURAS_BASE_URL}${path}`, {
      ...options,
      credentials: "include",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new EscriturasApiError("El servidor tardó demasiado en responder", 0)
    }
    throw new EscriturasApiError("No se pudo conectar con el servidor", 0)
  } finally {
    clearTimeout(timeoutId)
  }

  const esJson = response.headers.get("content-type")?.includes("application/json")
  const cuerpo = esJson ? await response.json().catch(() => null) : null
  if (!response.ok) {
    avisarSiSesionVencida(response.status)
    const mensaje = Array.isArray(cuerpo?.message)
      ? cuerpo.message.join(", ")
      : cuerpo?.message
    throw new EscriturasApiError(
      mensaje ?? cuerpo?.error ?? response.statusText ?? "Error desconocido",
      response.status,
      cuerpo?.code
    )
  }
  return cuerpo as T
}

// GET /escrituras
export function listarEscrituras() {
  return escriturasFetch<EscrituraListado[]>("")
}

// POST /escrituras/orden — orden manual de las escrituras en curso.
export function reordenarEscrituras(ids: number[]) {
  return escriturasFetch<{ ok: true }>("/orden", {
    method: "POST",
    body: JSON.stringify({ ids }),
  })
}

// Índice de la vista: mejores valores por usuario (top 10). Nombres cortos a propósito.
export type RankingJuego = {
  ranking: { nombre: string; puntaje: number; esYo: boolean }[]
  miRecord: number
}

type IndiceCrudo = { l: { n: string; v: number; y: boolean }[]; m: number }

const desdeIndice = (r: IndiceCrudo): RankingJuego => ({
  ranking: r.l.map((f) => ({ nombre: f.n, puntaje: f.v, esYo: f.y })),
  miRecord: r.m,
})

// GET /escrituras/vista/indice
export function obtenerRankingJuego() {
  return escriturasFetch<IndiceCrudo>("/vista/indice").then(desdeIndice)
}

// POST /escrituras/vista/indice
export function guardarPuntajeJuego(puntaje: number) {
  return escriturasFetch<IndiceCrudo>("/vista/indice", {
    method: "POST",
    body: JSON.stringify({ v: puntaje }),
  }).then(desdeIndice)
}

// GET /escrituras/:id
export function obtenerEscritura(id: number) {
  return escriturasFetch<EscrituraDetalle>(`/${id}`)
}

// GET /escrituras/ventas/:lote
export function buscarVentasParaEscritura(lote: string) {
  return escriturasFetch<{
    escrituraExistenteId: number | null
    ventas: VentaParaEscritura[]
  }>(`/ventas/${encodeURIComponent(lote.trim())}`)
}

// POST /escrituras
export function crearEscritura(datos: DatosEscritura & { processId?: number | null }) {
  return escriturasFetch<EscrituraDetalle>("", {
    method: "POST",
    body: JSON.stringify(datos),
  })
}

// PATCH /escrituras/:id
export function editarEscritura(id: number, datos: Partial<DatosEscritura>) {
  return escriturasFetch<EscrituraDetalle>(`/${id}`, {
    method: "PATCH",
    body: JSON.stringify(datos),
  })
}

// PATCH /escrituras/:id/pasos/:pasoId
export function editarPaso(id: number, pasoId: number, cambios: CambiosPaso) {
  return escriturasFetch<EscrituraDetalle>(`/${id}/pasos/${pasoId}`, {
    method: "PATCH",
    body: JSON.stringify(cambios),
  })
}

// POST /escrituras/:id/pasos
export function agregarPaso(id: number, nombre: string) {
  return escriturasFetch<EscrituraDetalle>(`/${id}/pasos`, {
    method: "POST",
    body: JSON.stringify({ nombre }),
  })
}

// DELETE /escrituras/:id/pasos/:pasoId
export function eliminarPaso(id: number, pasoId: number) {
  return escriturasFetch<EscrituraDetalle>(`/${id}/pasos/${pasoId}`, { method: "DELETE" })
}

// POST /escrituras/:id/pasos/orden
export function reordenarPasos(id: number, ids: number[]) {
  return escriturasFetch<EscrituraDetalle>(`/${id}/pasos/orden`, {
    method: "POST",
    body: JSON.stringify({ ids }),
  })
}

// GET /escrituras/:id/liquidacion — guardada, o sugerida si aún no existe.
export function obtenerLiquidacion(id: number) {
  return escriturasFetch<Liquidacion>(`/${id}/liquidacion`)
}

// PUT /escrituras/:id/liquidacion
export function guardarLiquidacion(id: number, datos: GuardarLiquidacion) {
  return escriturasFetch<Liquidacion>(`/${id}/liquidacion`, {
    method: "PUT",
    body: JSON.stringify(datos),
  })
}

// La configuración vive en /escrituras-config (ruta aparte de /escrituras/:id).
const CONFIG = "-config"

// GET /escrituras-config
export function obtenerConfiguracion() {
  return escriturasFetch<ConfiguracionEscrituras>(CONFIG)
}

// GET /escrituras-config/proyectos — para elegir el proyecto de una escritura.
export function listarProyectosEscritura() {
  return escriturasFetch<{ id: number; nombre: string }[]>(`${CONFIG}/proyectos`)
}

// PUT /escrituras-config/parametros
export function guardarParametros(
  parametros: Partial<Record<keyof ParametrosEscritura, string | number>>
) {
  return escriturasFetch<ConfiguracionEscrituras>(`${CONFIG}/parametros`, {
    method: "PUT",
    body: JSON.stringify(parametros),
  })
}

// PUT /escrituras-config/sbu/:anio
export function guardarSbu(anio: number, valor: string | number) {
  return escriturasFetch<ConfiguracionEscrituras>(`${CONFIG}/sbu/${anio}`, {
    method: "PUT",
    body: JSON.stringify({ valor }),
  })
}

// DELETE /escrituras-config/sbu/:anio
export function eliminarSbu(anio: number) {
  return escriturasFetch<ConfiguracionEscrituras>(`${CONFIG}/sbu/${anio}`, {
    method: "DELETE",
  })
}

// PUT /escrituras-config/proyectos/:id/notaria — valor null lo quita.
export function guardarNotariaProyecto(
  proyectoId: number,
  valor: string | number | null
) {
  return escriturasFetch<ConfiguracionEscrituras>(
    `${CONFIG}/proyectos/${proyectoId}/notaria`,
    { method: "PUT", body: JSON.stringify({ valor }) }
  )
}

// PUT /escrituras-config/tabla-notaria — reemplaza la tabla entera.
export function guardarTablaNotaria(
  rangos: { desde: string | number; hasta: string | number; factor: string | number }[]
) {
  return escriturasFetch<ConfiguracionEscrituras>(`${CONFIG}/tabla-notaria`, {
    method: "PUT",
    body: JSON.stringify({ rangos }),
  })
}
