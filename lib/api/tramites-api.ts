// Wrapper tipado sobre `/tramites/*` en el backend (newApi): trámites del lote.
// Fase 1: retiros (desistimiento o incumplimiento) con liquidación desde SAP.

import { avisarSiSesionVencida } from "@/lib/api/sesion-vencida"

const BASE_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/tramites`
const TIMEOUT_MS = 45_000

export class TramitesApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = "TramitesApiError"
    this.status = status
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      credentials: "include",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...options.headers },
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new TramitesApiError("El servidor tardó demasiado en responder", 0)
    }
    throw new TramitesApiError("No se pudo conectar con el servidor", 0)
  } finally {
    clearTimeout(timeoutId)
  }
  const esJson = response.headers.get("content-type")?.includes("application/json")
  const cuerpo = esJson ? await response.json().catch(() => null) : null
  if (!response.ok) {
    avisarSiSesionVencida(response.status)
    const mensaje = Array.isArray(cuerpo?.message) ? cuerpo.message[0] : cuerpo?.message
    throw new TramitesApiError(
      mensaje ?? response.statusText ?? "Error desconocido",
      response.status
    )
  }
  return cuerpo as T
}

export const TIPOS_TRAMITE = [
  { value: "retiro_desistimiento", label: "Retiro por desistimiento" },
  { value: "retiro_incumplimiento", label: "Retiro por incumplimiento" },
  { value: "cambio_lote", label: "Cambio de lote" },
  { value: "cesion_derechos", label: "Cesión de derechos" },
] as const

export type TipoTramite = (typeof TIPOS_TRAMITE)[number]["value"]

export type EstadoTramite =
  "borrador" | "en_revision" | "aprobado" | "ejecutado" | "rechazado" | "anulado"

export interface Tramite {
  id: number
  tipo: TipoTramite
  estado: EstadoTramite
  lote: string
  id_inventario: number | null
  proyecto: string | null
  process_id: number | null
  // Cambio de lote (lote = origen)
  lote_destino: string | null
  proyecto_destino: string | null
  precio_destino: string | null
  /** Todo lo pagado en el lote de origen: pasa completo al lote nuevo. */
  credito: string
  /** Parte del crédito que se usa en el lote nuevo (hasta su precio). */
  abono_aplicado: string
  /** Si el lote nuevo es más barato: lo que sobra queda como abono, no se devuelve. */
  excedente: string
  /** Lo que el cliente todavía debe del lote nuevo. */
  saldo_destino: string
  /** Proceso de venta creado en el lote nuevo o para el cesionario. */
  nuevo_process_id: number | null
  // Cesión de derechos: nuevo titular
  cesionario_nombre: string | null
  cesionario_identificacion: string | null
  cesionario_nacionalidad: string | null
  cesionario_sexo: string | null
  cesionario_estado_civil: string | null
  cesionario_fecha_nacimiento: string | null
  cliente: string | null
  cedula: string | null
  card_code: string | null
  doc_num: number | null
  observacion: string | null
  precio_venta: string | null
  abono_capital: string | null
  fecha_abono_capital: string | null
  anticipos_escritura: string | null
  fecha_anticipos: string | null
  dias_mora: number | null
  fecha_firma: string | null
  superficie: string | null
  sap_leido_at: string | null
  porcentaje_multa: string
  porcentaje_gastos: string
  /** Multa escrita a mano (gana sobre el %); null = se calcula. */
  multa_manual: string | null
  /** Gastos administrativos escritos a mano; null = se calculan con el %. */
  gastos_manual: string | null
  total_abonado: string
  multa: string
  gastos_administrativos: string
  total_otros: string
  devolucion: string
  aplica_nota_credito: boolean
  porcentaje_nota_credito: string
  /** Nota de crédito escrita a mano; null = % del precio. */
  nota_credito_manual: string | null
  /** Hasta 3 comentarios. */
  comentarios: string[] | null
  nota_credito: string
  documento_sap: string | null
  creado_por_id: string | null
  creado_por: string | null
  enviado_revision_at: string | null
  revisado_por: string | null
  revisado_at: string | null
  observacion_revision: string | null
  ejecutado_por: string | null
  ejecutado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
  created_at: string
}

export interface ConceptoTramite {
  id: number
  concepto: string
  valor: string
  orden: number
  /** «multa» = tarjeta Multas; «otro» = tarjeta Otros gastos. */
  grupo: "multa" | "otro"
}

export interface CuotaTramite {
  id: number
  numero: number
  fecha: string
  valor: string
  devuelta_at: string | null
  devuelta_por: string | null
  comprobante: string | null
  observacion: string | null
}

export interface DetalleTramite {
  tramite: Tramite
  conceptos: ConceptoTramite[]
  cuotas: CuotaTramite[]
  avisos: string[]
  /** Asesor de la venta (sale_process.cli_asesor). */
  asesor: string | null
  /** Cambio de lote: proceso del lote nuevo y si ya tiene todo aprobado. */
  procesoNuevo: { id: number; ventaCompleta: boolean } | null
  /** Precio actual del lote (solo en trámites aprobados que liberan el lote). */
  precioLote?: number | null
  historial: {
    id: string
    fecha: string
    usuario: string | null
    accion: string
    detalle: Record<string, unknown> | null
  }[]
  esCreador: boolean
}

export interface LoteParaTramite {
  lote: string
  idInventario: number
  estadoLote: string | null
  proyecto: string | null
  procesoId: number | null
  cliente: string | null
  cedula: string | null
  cardCode: string | null
  docNum: number | null
  enSap: boolean
  /** Valores de SAP para la liquidación; null si SAP no respondió. */
  abonos: {
    precioVenta: number
    /** Capital pagado según pagos y facturas de SAP (sin intereses). */
    abonoCapital: number
    /** Intereses pagados; solo informativo. null si SAP no devolvió los pagos. */
    interesesPagados: number | null
    anticiposEscritura: number
    diasMora: number
  } | null
  tramiteAbierto: { id: number; estado: EstadoTramite } | null
  libre: boolean
}

export interface GuardarLiquidacion {
  precioVenta?: number | null
  abonoCapital?: number | null
  anticiposEscritura?: number | null
  porcentajeMulta?: number
  porcentajeGastos?: number
  otrosGastos?: { concepto: string; valor: number; grupo: "multa" | "otro" }[]
  aplicaNotaCredito?: boolean
  porcentajeNotaCredito?: number
  multaManual?: number | null
  gastosManual?: number | null
  notaCreditoManual?: number | null
  diasMora?: number | null
  fechaAbonoCapital?: string | null
  fechaAnticipos?: string | null
  comentarios?: string[]
  observacion?: string | null
  documentoSap?: string | null
  cuotas?: { fecha: string; valor: number }[]
}

export interface DestinoCambio {
  id: number
  codigo: string
  proyecto: string | null
  precio: number
  area: number
}

export interface DatosCesionario {
  nombre: string
  identificacion: string
  nacionalidad: string
  sexo: string
  estadoCivil: string
  fechaNacimiento: string
}

export interface CambioLoteProceso {
  tramiteId: number
  tipo: TipoTramite
  /** El cambio ya se ejecutó (el lote anterior quedó libre). */
  ejecutado: boolean
  loteOrigen: string
  loteDestino: string | null
  credito: number
  abonoAplicado: number
  excedente: number
  saldoDestino: number
}

export interface RepresentanteFirma {
  id: number
  nombre: string
  cedula: string | null
}

/** Fila del reporte de trámites: el trámite más su avance de devolución. */
export interface TramiteReporte extends Tramite {
  cuotas: number
  cuotasDevueltas: number
  devuelto: number
}

/**
 * Cesión de derechos o cambio de lote aprobado cuyo proceso nuevo (del cesionario o del
 * lote destino) espera la oferta del asesor.
 */
export interface CesionPendiente {
  tramiteId: number
  tipo: "cesion_derechos" | "cambio_lote"
  lote: string
  /** Lote donde está el proceso nuevo (el destino en un cambio de lote). */
  loteProceso: string
  /** Solo en cambio de lote. */
  loteDestino: string | null
  /** Titular actual (quien cede). */
  cedente: string | null
  cesionario: string | null
  aprobadoAt: string | null
  processId: number
  /** Estado de la oferta del proceso del cesionario (null = todavía no empieza). */
  ofertaEstado: string | null
  /** Asesor que ya tomó el proceso (null = nadie todavía). */
  asignado: { id: string; nombre: string | null } | null
  esMio: boolean
}

export const tramitesApi = {
  /** Para el inicio del asesor: requiere ventas:crear, no permisos de trámites. */
  /**
   * Para el panel del inicio. `completo`: ve todos (tramites:ver/crear o Administrador);
   * si no, `items` trae solo los trámites de los que es el asesor asignado.
   */
  cesionesPendientes: () =>
    apiFetch<{ completo: boolean; items: CesionPendiente[] }>("/cesiones-pendientes"),
  tomarCesion: (id: number) =>
    apiFetch<{ processId: number }>(`/${id}/tomar-cesion`, { method: "POST" }),
  representantes: () => apiFetch<RepresentanteFirma[]>("/representantes"),
  listar: (filtros: { estado?: string; q?: string } = {}) => {
    const q = new URLSearchParams()
    if (filtros.estado) q.set("estado", filtros.estado)
    if (filtros.q) q.set("q", filtros.q)
    const texto = q.toString()
    return apiFetch<Tramite[]>(texto ? `?${texto}` : "")
  },
  reporte: (filtros: { desde?: string; hasta?: string } = {}) => {
    const q = new URLSearchParams()
    if (filtros.desde) q.set("desde", filtros.desde)
    if (filtros.hasta) q.set("hasta", filtros.hasta)
    const texto = q.toString()
    return apiFetch<TramiteReporte[]>(`/reporte${texto ? `?${texto}` : ""}`)
  },
  buscarLote: (lote: string) =>
    apiFetch<LoteParaTramite>(`/lote/${encodeURIComponent(lote)}`),
  detalle: (id: number) => apiFetch<DetalleTramite>(`/${id}`),
  /** Cambio de lote: revisa que el lote nuevo se pueda usar y trae su precio. */
  revisarDestino: (lote: string, origen: string) =>
    apiFetch<DestinoCambio>(
      `/destino/${encodeURIComponent(lote)}?origen=${encodeURIComponent(origen)}`
    ),
  /** Si el proceso viene de un cambio de lote, el abono que trae (financiamiento). */
  cambioLoteDeProceso: (processId: number) =>
    apiFetch<CambioLoteProceso | null>(`/proceso/${processId}/cambio-lote`),
  crear: (datos: {
    lote: string
    tipo: TipoTramite
    observacion?: string | null
    loteDestino?: string | null
    cesionario?: DatosCesionario | null
  }) => apiFetch<DetalleTramite>("", { method: "POST", body: JSON.stringify(datos) }),
  leerSap: (id: number) => apiFetch<DetalleTramite>(`/${id}/sap`, { method: "POST" }),
  guardarLiquidacion: (id: number, datos: GuardarLiquidacion) =>
    apiFetch<DetalleTramite>(`/${id}/liquidacion`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  /** Corrección de quien revisa (tramites:aprobar), mientras está en revisión. */
  corregirEnRevision: (id: number, datos: GuardarLiquidacion) =>
    apiFetch<DetalleTramite>(`/${id}/liquidacion/revision`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  /** Cambio de lote aprobado: crea el proceso de venta del lote nuevo. */
  crearProcesoNuevo: (id: number) =>
    apiFetch<DetalleTramite>(`/${id}/proceso-nuevo`, { method: "POST" }),
  enviarARevision: (id: number) =>
    apiFetch<DetalleTramite>(`/${id}/revision`, { method: "POST" }),
  revisar: (
    id: number,
    decision: "aprobar" | "devolver" | "rechazar",
    observacion?: string
  ) =>
    apiFetch<DetalleTramite>(`/${id}/revisar`, {
      method: "POST",
      body: JSON.stringify({ decision, observacion: observacion ?? null }),
    }),
  /** `precio`: con el que queda el lote que se libera (obligatorio salvo en la cesión). */
  ejecutar: (id: number, confirmacion: string, precio: number | null) =>
    apiFetch<DetalleTramite>(`/${id}/ejecutar`, {
      method: "POST",
      body: JSON.stringify({ confirmacion, precio }),
    }),
  anular: (id: number, motivo: string) =>
    apiFetch<DetalleTramite>(`/${id}/anular`, {
      method: "POST",
      body: JSON.stringify({ motivo }),
    }),
  marcarCuota: (
    id: number,
    cuotaId: number,
    datos: {
      devuelta: boolean
      fecha?: string
      comprobante?: string
      observacion?: string
    }
  ) =>
    apiFetch<DetalleTramite>(`/${id}/cuotas/${cuotaId}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
}
