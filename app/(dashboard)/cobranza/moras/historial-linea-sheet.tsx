"use client"

import { useEffect, useState } from "react"
import { ArrowRight } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Spinner } from "@/components/shared/spinner"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  CobranzaApiError,
  cobranzaApi,
  type EventoCartera,
  type FilaCartera,
} from "@/lib/api/cobranza-api"
import { cn } from "@/lib/utils"

const ACCIONES: Record<string, { texto: string; clase: string }> = {
  QUITAR: {
    texto: "Quitó de la lista",
    clase: "bg-status-bloqueado-bg text-status-bloqueado-fg",
  },
  INCLUIR: {
    texto: "Volvió a incluir",
    clase: "bg-status-disponible-bg text-status-disponible-fg",
  },
  EDITAR: { texto: "Editó", clase: "bg-accent text-accent-foreground" },
  RESTABLECER: {
    texto: "Volvió a los valores de SAP",
    clase: "bg-status-hipotecado-bg text-status-hipotecado-fg",
  },
}

const CAMPOS: Record<string, string> = {
  lista: "Lista",
  vencido: "Valor vencido",
  interes: "Interés de mora",
  total: "Total",
  celular: "Celular",
}

function fechaHora(iso: string) {
  const f = new Date(iso)
  if (Number.isNaN(f.getTime())) return "—"
  return f.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

function valor(campo: string, v: string | null) {
  if (v === null || v === "") return "—"
  if (["vencido", "interes", "total"].includes(campo) && !Number.isNaN(Number(v))) {
    return new Intl.NumberFormat("es-US", { style: "currency", currency: "USD" }).format(
      Number(v)
    )
  }
  return v
}

/** Quién quitó, volvió a incluir o editó esta línea de la cartera, y cuándo. */
export function HistorialLineaSheet({
  fila,
  onOpenChange,
}: {
  fila: FilaCartera | null
  onOpenChange: (open: boolean) => void
}) {
  const [eventos, setEventos] = useState<EventoCartera[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!fila) return
    let cancelado = false
    setEventos(null)
    setError(null)
    cobranzaApi
      .historial(fila.id)
      .then((lista) => {
        if (!cancelado) setEventos(lista)
      })
      .catch((err) => {
        if (!cancelado) {
          setError(
            err instanceof CobranzaApiError
              ? err.message
              : "No se pudo cargar el historial."
          )
        }
      })
    return () => {
      cancelado = true
    }
  }, [fila])

  return (
    <Sheet open={Boolean(fila)} onOpenChange={(v) => !v && onOpenChange(false)}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Historial de cambios</SheetTitle>
          <SheetDescription>
            {fila ? (
              <>
                <span className="text-foreground font-semibold">
                  {fila.cliente ?? "—"}
                </span>
                {" · "}
                <span className="font-mono">{fila.lote}</span>
              </>
            ) : null}
          </SheetDescription>
        </SheetHeader>

        <div className="p-5">
          {error ? (
            <EmptyState
              title="No se pudo cargar el historial"
              description={error}
              dashed
            />
          ) : !eventos ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : eventos.length === 0 ? (
            <EmptyState
              title="Sin cambios"
              description="Nadie ha quitado, incluido ni editado esta línea en este corte."
              dashed
            />
          ) : (
            <ol className="border-border relative ml-1 border-l">
              {eventos.map((e) => {
                const accion = ACCIONES[e.accion] ?? {
                  texto: e.accion,
                  clase: "bg-muted text-muted-foreground",
                }
                return (
                  <li key={e.id} className="relative pb-5 pl-5 last:pb-0">
                    <span
                      aria-hidden
                      className="bg-primary absolute top-1.5 -left-[5px] size-2.5 rounded-full"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-bold",
                          accion.clase
                        )}
                      >
                        {accion.texto}
                      </span>
                    </div>
                    <p className="text-muted-foreground mt-1 text-[12px]">
                      <span className="text-foreground font-semibold">
                        {e.usuario ?? "Usuario desconocido"}
                      </span>
                      {" · "}
                      {fechaHora(e.fecha)}
                    </p>
                    {e.cambios.length > 0 ? (
                      <ul className="mt-1.5 space-y-1">
                        {e.cambios.map((c) => (
                          <li
                            key={c.campo}
                            className="flex flex-wrap items-center gap-x-1.5 text-[12.5px]"
                          >
                            <span className="text-muted-foreground w-28 shrink-0 font-semibold">
                              {CAMPOS[c.campo] ?? c.campo}
                            </span>
                            <span className="text-muted-foreground font-mono line-through">
                              {valor(c.campo, c.antes)}
                            </span>
                            <ArrowRight className="text-muted-foreground size-3" />
                            <span className="font-mono font-semibold">
                              {valor(c.campo, c.despues)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {e.motivo ? (
                      <p className="mt-1.5 text-[12px] italic">“{e.motivo}”</p>
                    ) : null}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
