// Wrapper tipado sobre `/anuncios/*` en el backend (newApi): anuncios de la portada.
// Todo usuario logueado los lee; publicar/editar/eliminar requiere "anuncios:gestionar".
// Los de tipo LIBERADO / PRECIO los crea el backend solo al liberar un lote o cambiarle
// el precio (ver AnunciosService.avisarCambioLote).

import { avisarSiSesionVencida } from "@/lib/api/sesion-vencida"

const BASE_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/anuncios`
const TIMEOUT_MS = 20_000

export class AnunciosApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = "AnunciosApiError"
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
      throw new AnunciosApiError("El servidor tardó demasiado en responder", 0)
    }
    throw new AnunciosApiError("No se pudo conectar con el servidor", 0)
  } finally {
    clearTimeout(timeoutId)
  }

  const esJson = response.headers.get("content-type")?.includes("application/json")
  const cuerpo = esJson ? await response.json().catch(() => null) : null
  if (!response.ok) {
    avisarSiSesionVencida(response.status)
    const mensaje = Array.isArray(cuerpo?.message) ? cuerpo.message[0] : cuerpo?.message
    throw new AnunciosApiError(
      mensaje ?? response.statusText ?? "Error desconocido",
      response.status
    )
  }
  return cuerpo as T
}

export const TIPOS_ANUNCIO = [
  { value: "NOVEDAD", label: "Novedad" },
  { value: "LIBERADO", label: "Lote liberado" },
  { value: "PRECIO", label: "Cambio de precio" },
] as const

export type TipoAnuncio = (typeof TIPOS_ANUNCIO)[number]["value"]

export interface Anuncio {
  id: number
  tipo: TipoAnuncio
  titulo: string
  mensaje: string | null
  lote_codigo: string | null
  id_inventario: number | null
  proyecto: string | null
  valor_anterior: string | null
  valor_nuevo: string | null
  fijado: boolean
  automatico: boolean
  visible_desde: string
  visible_hasta: string | null
  creado_por_nombre: string | null
  created_at: string
}

export interface GuardarAnuncio {
  tipo: TipoAnuncio
  titulo: string
  mensaje?: string | null
  idInventario?: number | null
  fijado?: boolean
  // AAAA-MM-DD. Sin "desde" = ahora; sin "hasta" = no vence.
  visibleDesde?: string | null
  visibleHasta?: string | null
}

export const anunciosApi = {
  activos: () => apiFetch<Anuncio[]>(""),
  todos: () => apiFetch<Anuncio[]>("/todos"),
  crear: (data: GuardarAnuncio) =>
    apiFetch<Anuncio>("", { method: "POST", body: JSON.stringify(data) }),
  actualizar: (id: number, data: GuardarAnuncio) =>
    apiFetch<Anuncio>(`/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  eliminar: (id: number) => apiFetch<{ ok: true }>(`/${id}`, { method: "DELETE" }),
}
