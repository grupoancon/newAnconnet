"use client"

import { useCallback, useEffect, useState } from "react"
import { ArrowRight, Handshake } from "lucide-react"
import Link from "next/link"

import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  TramitesApiError,
  tramitesApi,
  type CesionPendiente,
} from "@/lib/api/tramites-api"
import { cn } from "@/lib/utils"

// Estado de la oferta del cesionario, en palabras del asesor.
function estadoOferta(estado: string | null): { texto: string; clase: string } {
  const clave = (estado ?? "").trim().toLowerCase()
  if (clave === "aprobado")
    return {
      texto: "Oferta aprobada",
      clase: "bg-status-disponible-bg text-status-disponible-fg",
    }
  if (clave === "ingresado")
    return {
      texto: "Oferta en revisión",
      clase: "bg-status-reservado-bg text-status-reservado-fg",
    }
  if (clave === "rechazado")
    return {
      texto: "Oferta devuelta",
      clase: "bg-status-bloqueado-bg text-status-bloqueado-fg",
    }
  if (clave === "incompleto")
    return { texto: "Oferta incompleta", clase: "bg-muted text-muted-foreground" }
  return { texto: "Sin oferta", clase: "bg-muted text-muted-foreground" }
}

function urlProceso(c: CesionPendiente) {
  return `/ventas/procesos?lote=${encodeURIComponent(c.loteProceso)}`
}

// Panel del inicio (al lado de Anuncios) con los trámites de lote aprobados (cesiones de
// derechos y cambios de lote) cuyo proceso nuevo espera la oferta. El asesor no ve
// trámites: desde aquí toma el proceso (queda a su nombre) y va a hacer la oferta.
export function CesionesPanel({ className }: { className?: string }) {
  const toast = useToast()
  const [cesiones, setCesiones] = useState<CesionPendiente[] | null>(null)
  const [completo, setCompleto] = useState(false)
  const [error, setError] = useState(false)
  const [tomandoId, setTomandoId] = useState<number | null>(null)

  const cargar = useCallback(() => {
    tramitesApi
      .cesionesPendientes()
      .then((r) => {
        setCesiones(r.items)
        setCompleto(r.completo)
        setError(false)
      })
      .catch(() => setError(true))
  }, [])

  useEffect(() => cargar(), [cargar])

  async function tomar(c: CesionPendiente) {
    setTomandoId(c.tramiteId)
    try {
      await tramitesApi.tomarCesion(c.tramiteId)
      toast({
        variant: "success",
        description: `El proceso del lote ${c.loteProceso} quedó a tu nombre: ya puedes hacer la oferta.`,
      })
      cargar()
    } catch (err) {
      toast({
        variant: "error",
        title: "No se pudo tomar el trámite",
        description: err instanceof TramitesApiError ? err.message : "Intenta de nuevo.",
      })
      cargar()
    } finally {
      setTomandoId(null)
    }
  }

  // Solo lo ve quien tiene algún trámite asignado, o quien ve todos (tramites:ver/crear o
  // Administrador), a quien sí se le muestra vacío. Mientras carga no se pinta.
  if (error || !cesiones || (cesiones.length === 0 && !completo)) return null

  return (
    <section
      className={cn(
        "bg-card border-border shrink-0 rounded-lg border p-4 lg:p-4.5",
        className
      )}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Handshake className="text-primary size-4.5" strokeWidth={1.8} />
        <h2 className="text-sm font-bold">Trámites de lote</h2>
        {cesiones.length > 0 ? (
          <span className="bg-primary text-primary-foreground rounded-full px-2 py-0.5 text-[10.5px] font-bold">
            {cesiones.length}
          </span>
        ) : null}
      </div>

      {cesiones.length === 0 ? (
        <p className="text-muted-foreground text-[12.5px]">
          No hay trámites esperando oferta. Cuando se apruebe una cesión de derechos o un
          cambio de lote, aparece aquí para que un asesor haga la oferta.
        </p>
      ) : (
        <ul className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto pr-1">
          {cesiones.map((c) => {
            const oferta = estadoOferta(c.ofertaEstado)
            return (
              <li
                key={c.tramiteId}
                className={cn(
                  "flex flex-col gap-2 rounded-md border px-3 py-2.5",
                  c.esMio ? "border-primary/30 bg-primary/5" : "border-border"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-muted-foreground text-[10.5px] font-semibold tracking-wide uppercase">
                      {c.tipo === "cambio_lote" ? "Cambio de lote" : "Cesión de derechos"}
                    </span>
                    {c.tipo === "cambio_lote" && c.loteDestino ? (
                      <span className="flex items-center gap-1.5 font-mono text-[13px] font-bold">
                        <span className="text-muted-foreground">{c.lote}</span>
                        <ArrowRight className="text-muted-foreground size-3 shrink-0" />
                        {c.loteDestino}
                      </span>
                    ) : (
                      <span className="font-mono text-[13px] font-bold">{c.lote}</span>
                    )}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold",
                      oferta.clase
                    )}
                  >
                    {oferta.texto}
                  </span>
                </div>
                {c.tipo === "cambio_lote" ? (
                  <p className="text-[12px] font-semibold">{c.cedente ?? "—"}</p>
                ) : (
                  <p className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="text-muted-foreground">{c.cedente ?? "—"}</span>
                    <ArrowRight className="text-muted-foreground size-3 shrink-0" />
                    <span className="font-semibold">{c.cesionario ?? "—"}</span>
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-[11.5px]">
                    {c.esMio
                      ? "La tienes tú"
                      : c.asignado
                        ? `La tiene ${c.asignado.nombre ?? "otro asesor"}`
                        : "Sin asesor"}
                  </span>
                  {c.esMio ? (
                    <Button size="sm" asChild>
                      <Link href={urlProceso(c)}>Hacer la oferta</Link>
                    </Button>
                  ) : c.asignado ? (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={urlProceso(c)}>Ver proceso</Link>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={tomandoId === c.tramiteId}
                      onClick={() => tomar(c)}
                    >
                      {tomandoId === c.tramiteId ? "Tomando…" : "Tomar"}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
