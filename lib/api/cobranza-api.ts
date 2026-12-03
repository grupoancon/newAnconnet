// Wrapper tipado sobre `/cobranza/*` en el backend (newApi): cartera en mora tomada de
// SAP cada madrugada (Fase 1 del módulo de moras por WhatsApp). Ver
// newApi/apps/intranet/cobranza.

import { avisarSiSesionVencida } from "@/lib/api/sesion-vencida"

const BASE_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/cobranza`
const TIMEOUT_MS = 30_000

export class CobranzaApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = "CobranzaApiError"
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
      throw new CobranzaApiError("El servidor tardó demasiado en responder", 0)
    }
    throw new CobranzaApiError("No se pudo conectar con el servidor", 0)
  } finally {
    clearTimeout(timeoutId)
  }

  const esJson = response.headers.get("content-type")?.includes("application/json")
  const cuerpo = esJson ? await response.json().catch(() => null) : null
  if (!response.ok) {
    avisarSiSesionVencida(response.status)
    const mensaje = Array.isArray(cuerpo?.message) ? cuerpo.message[0] : cuerpo?.message
    throw new CobranzaApiError(
      mensaje ?? response.statusText ?? "Error desconocido",
      response.status
    )
  }
  return cuerpo as T
}

export type EstadoCorte = "procesando" | "completo" | "error"

export interface CorteCartera {
  id: number
  fecha: string // AAAA-MM-DD
  estado: EstadoCorte
  origen: "automatico" | "manual"
  iniciado_por: string | null
  iniciado_at: string
  terminado_at: string | null
  total_ordenes: number
  total_en_mora: number
  valor_vencido: string
  error: string | null
}

export interface FilaCartera {
  id: number
  lote: string
  doc_num: number | null
  card_code: string | null
  cliente: string | null
  telefono_sap: string | null
  telefono: string | null // +593… ; null = sin celular válido
  proyecto: string | null
  asesor: string | null
  precio_venta: string | null
  dias_mora: number
  cuotas_vencidas: number
  valor_vencido: string
  valor_vencido_interes: string
  fecha_cuota_vencida: string | null
  valor_proxima_cuota: string | null
  fecha_proxima_cuota: string | null
  tipo_credito: string | null // Contado, Crédito directo, BIESS, Mixto, Trueque
  tramo: string | null
  // Ajustes de cobranza sobre el corte: quitado de la lista o valor corregido (el de
  // SAP sigue en valor_vencido).
  excluido: boolean
  motivo_exclusion: string | null
  // Correcciones a mano (null = el de SAP): vencido sin interés, interés y celular.
  valor_vencido_ajustado: string | null
  interes_ajustado: string | null
  telefono_ajustado: string | null
  motivo_ajuste: string | null
  ajustado_por: string | null
  ajustado_at: string | null
}

export interface AjusteCartera {
  excluido?: boolean
  motivoExclusion?: string | null
  // Corrección a mano; null = el de SAP. El total es vencido + interés.
  valorVencido?: number | null
  interes?: number | null
  telefono?: string | null
  motivoAjuste?: string | null
  // true = volver a los valores y el celular de SAP
  restablecer?: boolean
}

// Mismo cálculo que newApi (cartera-calculo.ts: vencidoEfectivo, interesEfectivo,
// totalCobrar, celularEfectivo).

/** Interés de mora según SAP (con interés − sin interés). */
export function interesSap(fila: FilaCartera): number {
  return Math.max(
    0,
    (Number(fila.valor_vencido_interes) || 0) - (Number(fila.valor_vencido) || 0)
  )
}

/** Vencido sin interés: el corregido a mano o el de SAP. */
export function vencidoEfectivo(fila: FilaCartera): number {
  return fila.valor_vencido_ajustado !== null
    ? Number(fila.valor_vencido_ajustado) || 0
    : Number(fila.valor_vencido) || 0
}

/** Interés de mora: el corregido a mano o el de SAP. */
export function interesMora(fila: FilaCartera): number {
  return fila.interes_ajustado !== null
    ? Number(fila.interes_ajustado) || 0
    : interesSap(fila)
}

/** Total según SAP (vencido + interés, sin correcciones). */
export function valorVencidoSap(fila: FilaCartera): number {
  return Math.round(((Number(fila.valor_vencido) || 0) + interesSap(fila)) * 100) / 100
}

/** Total que se cobra y que suman todos los totales: vencido + interés (corregidos). */
export function valorVencidoEfectivo(fila: FilaCartera): number {
  return Math.round((vencidoEfectivo(fila) + interesMora(fila)) * 100) / 100
}

/** Celular al que se envía: el corregido a mano o el de SAP. */
export function celularEfectivo(fila: FilaCartera): string | null {
  return fila.telefono_ajustado ?? fila.telefono
}

/** ¿Tiene alguna corrección de valores o celular? */
export function tieneCorrecciones(fila: FilaCartera): boolean {
  return (
    fila.valor_vencido_ajustado !== null ||
    fila.interes_ajustado !== null ||
    fila.telefono_ajustado !== null
  )
}

export interface ResumenTramo {
  tramo: string | null
  clientes: number
  valor: number
  sinTelefono: number
}

export interface TramoCobranza {
  id: number
  codigo: string
  nombre: string
  dias_desde: number
  dias_hasta: number | null
  orden: number
  activo: boolean
}

export interface RespuestaCartera {
  corte: CorteCartera | null
  filas: FilaCartera[]
  resumen: ResumenTramo[]
  proyectos: string[]
}

// Una acción sobre una línea de la cartera (ver CobranzaService.historial en newApi).
export interface EventoCartera {
  id: string
  fecha: string // ISO
  usuario: string | null
  accion: "QUITAR" | "INCLUIR" | "EDITAR" | "RESTABLECER" | string
  motivo: string | null
  // campo: lista | vencido | interes | total | celular
  cambios: { campo: string; antes: string | null; despues: string | null }[]
}

export const cobranzaApi = {
  cartera: (filtros: { corte?: number | null; todos?: boolean } = {}) => {
    const q = new URLSearchParams()
    if (filtros.corte) q.set("corte", String(filtros.corte))
    if (filtros.todos) q.set("todos", "1")
    const texto = q.toString()
    return apiFetch<RespuestaCartera>(`/cartera${texto ? `?${texto}` : ""}`)
  },
  cortes: () => apiFetch<CorteCartera[]>("/cortes"),
  corte: (id: number) => apiFetch<CorteCartera>(`/cortes/${id}`),
  tramos: () => apiFetch<TramoCobranza[]>("/tramos"),
  actualizar: () =>
    apiFetch<CorteCartera | null>("/cartera/actualizar", { method: "POST" }),
  historial: (id: number) => apiFetch<EventoCartera[]>(`/cartera/${id}/historial`),
  ajustar: (id: number, cambios: AjusteCartera) =>
    apiFetch<FilaCartera>(`/cartera/${id}`, {
      method: "PATCH",
      body: JSON.stringify(cambios),
    }),
}

// ── Fase 2: configuración y campañas semanales ────────────────────────────────────────

export interface PlantillaTwilio {
  sid: string
  nombre: string
  idioma: string | null
  variables: string[] // ["1", "2", …]
  cuerpo: string | null // texto con {{n}}
  estado: string | null // approved | pending | rejected…
  categoria: string | null
}

export interface TramoConfig extends TramoCobranza {
  plantilla_sid: string | null
  variables: Record<string, string> | null // {"1": "cliente", "2": "fijo:Texto"}
}

export interface Revisora {
  id: number
  usuario_id: string
  nombre: string
  email: string | null
  obligatoria: boolean
  orden: number
}

export interface Horario {
  horaInicio: string // "08:00:00"
  horaFin: string
  dias: number[] // 1 = lunes … 7 = domingo
}

export interface ConfigCobranza {
  horario: Horario
  revisoras: Revisora[]
  tramos: TramoConfig[]
  campos: { clave: string; etiqueta: string }[]
}

export interface UsuarioCandidato {
  id: string
  nombre: string
  email: string
}

export type EstadoCampana =
  | "borrador"
  | "en_revision"
  | "aprobada"
  | "enviando"
  | "terminada"
  | "descartada"
  | "detenida"

export interface Campana {
  id: number
  semana: string // lunes AAAA-MM-DD
  estado: EstadoCampana
  corte_id: number | null
  creada_por: string | null
  preparada_por_id: string | null
  preparada_por: string | null
  enviada_revision_at: string | null
  aprobada_at: string | null
  inicio_envio_at: string | null
  envio_iniciado_por: string | null
  terminada_at: string | null
  descartada_por: string | null
  motivo_descarte: string | null
  total: number
  enviados: number
  entregados: number
  leidos: number
  fallidos: number
  valor_total: string
  created_at: string
}

export type EstadoEnvio =
  | "pendiente"
  | "en_cola"
  | "enviado"
  | "entregado"
  | "leido"
  | "fallido"
  | "cancelado"
  | "excluido" // una revisora lo quitó de la lista: no se envía

export interface ItemCampana {
  id?: number
  cartera_id: number | null
  lote: string
  cliente: string | null
  telefono: string
  tramo: string
  dias_mora: number
  total: string
  plantilla_sid: string
  variables: Record<string, string> | null
  mensaje: string | null
  estado: EstadoEnvio
  twilio_sid: string | null
  error: string | null
  enviado_at: string | null
  entregado_at: string | null
  leido_at: string | null
  excluido_por?: string | null
  motivo_exclusion?: string | null
  excluido_at?: string | null
}

export interface RevisionCampana {
  id: number
  vuelta: number
  usuario_id: string
  nombre: string
  obligatoria: boolean
  estado: "pendiente" | "aprobada" | "devuelta" | "omitida"
  observacion: string | null
  respondida_at: string | null
}

export interface DetalleCampana {
  campana: Campana
  items: ItemCampana[]
  // Solo en borrador: cómo se armó la lista desde Moras.
  armado: {
    corte: CorteCartera | null
    sinCelular: number
    quitados: number
    tramosSinPlantilla: { codigo: string; nombre: string; clientes: number }[]
  } | null
  revisiones: RevisionCampana[]
  devoluciones: RevisionCampana[]
  vuelta: number
  puedoRevisar: boolean
  // Revisoras de la vuelta actual, mientras está en revisión: pueden quitar clientes.
  puedoExcluir: boolean
}

export const campanasApi = {
  config: () => apiFetch<ConfigCobranza>("/config"),
  plantillas: (recargar = false) =>
    apiFetch<PlantillaTwilio[]>(`/config/plantillas${recargar ? "?recargar=1" : ""}`),
  candidatas: () => apiFetch<UsuarioCandidato[]>("/config/revisoras/candidatas"),
  guardarTramo: (
    id: number,
    datos: { plantillaSid: string | null; variables: Record<string, string> | null }
  ) =>
    apiFetch<TramoConfig>(`/config/tramos/${id}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  guardarRevisoras: (revisoras: { usuarioId: string; obligatoria: boolean }[]) =>
    apiFetch<Revisora[]>("/config/revisoras", {
      method: "PUT",
      body: JSON.stringify({ revisoras }),
    }),
  guardarHorario: (datos: { horaInicio: string; horaFin: string; dias: number[] }) =>
    apiFetch<Horario>("/config/horario", { method: "PUT", body: JSON.stringify(datos) }),

  listar: () => apiFetch<Campana[]>("/campanas"),
  crear: () => apiFetch<Campana>("/campanas", { method: "POST" }),
  detalle: (id: number) => apiFetch<DetalleCampana>(`/campanas/${id}`),
  enviarARevision: (id: number) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/revision`, { method: "POST" }),
  aprobar: (id: number, observacion?: string) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/aprobar`, {
      method: "POST",
      body: JSON.stringify({ observacion: observacion ?? null }),
    }),
  devolver: (id: number, observacion: string) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/devolver`, {
      method: "POST",
      body: JSON.stringify({ observacion }),
    }),
  descartar: (id: number, motivo: string) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/descartar`, {
      method: "POST",
      body: JSON.stringify({ motivo }),
    }),
  // Aprobar no envía: el envío se inicia a mano escribiendo el número de clientes.
  iniciarEnvio: (id: number, confirmacion: number) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/enviar`, {
      method: "POST",
      body: JSON.stringify({ confirmacion }),
    }),
  // Frena todo lo que sigue en cola (lo ya enviado no se puede anular).
  detener: (id: number, motivo: string) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/detener`, {
      method: "POST",
      body: JSON.stringify({ motivo }),
    }),
  excluirMensaje: (id: number, itemId: number, motivo: string) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/mensajes/${itemId}/excluir`, {
      method: "POST",
      body: JSON.stringify({ motivo }),
    }),
  incluirMensaje: (id: number, itemId: number) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/mensajes/${itemId}/incluir`, {
      method: "POST",
    }),
  cancelarMensaje: (id: number, itemId: number) =>
    apiFetch<DetalleCampana>(`/campanas/${id}/mensajes/${itemId}/cancelar`, {
      method: "POST",
    }),
  prueba: (id: number, telefono: string, lote?: string | null) =>
    apiFetch<{ sid: string; lote: string; telefono: string; mensaje: string | null }>(
      `/campanas/${id}/prueba`,
      { method: "POST", body: JSON.stringify({ telefono, lote: lote ?? null }) }
    ),
}
