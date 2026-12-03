import type { EtapaEscritura } from "@/lib/api/escrituras-api"
import { ETAPA_TEXTO } from "@/lib/escrituras-reporte"
import { cn } from "@/lib/utils"

const ETAPA_CLASES: Record<EtapaEscritura, string> = {
  tramite: "bg-status-reservado-bg text-status-reservado-fg",
  firmada: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  inscrita: "bg-status-hipotecado-bg text-status-hipotecado-fg",
  entregada: "bg-status-disponible-bg text-status-disponible-fg",
}

export function EtapaBadge({
  etapa,
  className,
}: {
  etapa: EtapaEscritura
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap",
        ETAPA_CLASES[etapa],
        className
      )}
    >
      {ETAPA_TEXTO[etapa]}
    </span>
  )
}

export function BarraProgreso({
  completos,
  total,
  className,
}: {
  completos: number
  total: number
  className?: string
}) {
  const pct = total > 0 ? Math.round((completos / total) * 100) : 0
  return (
    <div
      className={cn("bg-muted h-1.5 w-full overflow-hidden rounded-full", className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${completos} de ${total} pasos`}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300",
          pct === 100 ? "bg-status-disponible-fg" : "bg-brand-gradient"
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function porcentaje(completos: number, total: number): number {
  return total > 0 ? Math.round((completos / total) * 100) : 0
}

export function dinero(n: number | null | undefined): string {
  return `$${(n ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "—"
  const [anio, mes, dia] = iso.slice(0, 10).split("-")
  return `${dia}/${mes}/${anio}`
}

export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

// Puntos de progreso: completo (verde), paso actual (ámbar) y pendientes (gris).
export function PuntosPasos({
  pasos,
  className,
}: {
  pasos: { id: number; completado: boolean }[]
  className?: string
}) {
  const actual = pasos.findIndex((p) => !p.completado)
  const completos = pasos.filter((p) => p.completado).length
  return (
    <span
      className={cn("flex flex-wrap gap-[3px]", className)}
      role="img"
      aria-label={`${completos} de ${pasos.length} pasos completos`}
    >
      {pasos.map((p, i) => (
        <span
          key={p.id}
          className={cn(
            "size-2 rounded-full",
            p.completado
              ? "bg-status-disponible-fg"
              : i === actual
                ? "bg-status-reservado-fg"
                : "bg-border"
          )}
        />
      ))}
    </span>
  )
}

// "01/11/2026 → 05/12/2026", "01/11/2026 → hoy" o solo "01/11/2026" (paso 1).
export function tramoPaso(p: {
  desde: string | null
  fecha: string | null
  enCurso: boolean
}): string | null {
  const hasta = p.fecha ? fechaCorta(p.fecha) : p.enCurso ? "hoy" : null
  if (p.desde && hasta) return `${fechaCorta(p.desde)} → ${hasta}`
  return hasta
}

// "34 d / 2 est." con los días reales contra los estimados.
export function diasContraEstimado(dias: number | null, estimados: number | null) {
  if (dias === null) return null
  return estimados === null ? `${dias} d` : `${dias} d / ${estimados} est.`
}
