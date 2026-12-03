// Textos y colores de las campañas de cobranza, compartidos por el listado y el detalle.

import type { EstadoCampana, EstadoEnvio } from "@/lib/api/cobranza-api"

export const ESTADO_CAMPANA: Record<EstadoCampana, { texto: string; clase: string }> = {
  borrador: { texto: "Borrador", clase: "bg-muted text-muted-foreground" },
  en_revision: {
    texto: "En revisión",
    clase: "bg-status-reservado-bg text-status-reservado-fg",
  },
  aprobada: {
    texto: "Aprobada · falta iniciar envío",
    clase: "bg-status-reservado-bg text-status-reservado-fg",
  },
  enviando: {
    texto: "Enviando",
    clase: "bg-status-hipotecado-bg text-status-hipotecado-fg",
  },
  terminada: {
    texto: "Enviada",
    clase: "bg-status-disponible-bg text-status-disponible-fg",
  },
  descartada: {
    texto: "Descartada",
    clase: "bg-status-bloqueado-bg text-status-bloqueado-fg",
  },
  detenida: {
    texto: "Envío detenido",
    clase: "bg-status-bloqueado-bg text-status-bloqueado-fg",
  },
}

export const ESTADO_ENVIO: Record<EstadoEnvio, { texto: string; clase: string }> = {
  pendiente: { texto: "Pendiente", clase: "bg-muted text-muted-foreground" },
  en_cola: { texto: "En cola", clase: "bg-muted text-muted-foreground" },
  enviado: {
    texto: "Enviado",
    clase: "bg-status-hipotecado-bg text-status-hipotecado-fg",
  },
  entregado: {
    texto: "Entregado",
    clase: "bg-status-disponible-bg text-status-disponible-fg",
  },
  leido: { texto: "Leído", clase: "bg-status-disponible text-white" },
  fallido: { texto: "Falló", clase: "bg-status-bloqueado-bg text-status-bloqueado-fg" },
  cancelado: { texto: "Cancelado", clase: "bg-muted text-muted-foreground line-through" },
  excluido: {
    texto: "Quitado en revisión",
    clase: "bg-status-bloqueado-bg text-status-bloqueado-fg",
  },
}

/** "Semana del 30/11 al 06/12/2026" a partir del lunes AAAA-MM-DD. */
export function textoSemana(lunes: string): string {
  const [a, m, d] = lunes.slice(0, 10).split("-").map(Number)
  const inicio = new Date(a, m - 1, d)
  const fin = new Date(a, m - 1, d + 6)
  const dos = (n: number) => String(n).padStart(2, "0")
  return `Semana del ${dos(inicio.getDate())}/${dos(inicio.getMonth() + 1)} al ${dos(fin.getDate())}/${dos(fin.getMonth() + 1)}/${fin.getFullYear()}`
}

export function fechaHora(iso: string | null): string {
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

export function dinero(valor: string | number | null | undefined): string {
  const n = Number(valor)
  if (valor === null || valor === undefined || Number.isNaN(n)) return "—"
  return new Intl.NumberFormat("es-US", { style: "currency", currency: "USD" }).format(n)
}
