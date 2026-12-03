"use client"

import { useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { Plus, Settings2 } from "lucide-react"

import { Can } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { CobranzaApiError, campanasApi, type Campana } from "@/lib/api/cobranza-api"
import { ESTADO_CAMPANA, dinero, fechaHora, textoSemana } from "@/lib/cobranza-campanas"
import { useRouter } from "@/lib/navigation"
import { cn } from "@/lib/utils"

/** Campañas semanales de cobranza por WhatsApp. */
export function CampanasContent() {
  const toast = useToast()
  const router = useRouter()
  const [campanas, setCampanas] = useState<Campana[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creando, startCreando] = useTransition()

  useEffect(() => {
    campanasApi
      .listar()
      .then(setCampanas)
      .catch((e) =>
        setError(
          e instanceof CobranzaApiError
            ? e.message
            : "No se pudieron cargar las campañas."
        )
      )
  }, [])

  function prepararSemana() {
    startCreando(async () => {
      try {
        const campana = await campanasApi.crear()
        router.push(`/cobranza/campanas/${campana.id}`)
      } catch (e) {
        toast({
          variant: "error",
          title: "No se pudo abrir la campaña",
          description: e instanceof CobranzaApiError ? e.message : "Intenta de nuevo.",
        })
      }
    })
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Cobranza"
            title="Campañas de WhatsApp"
            actions={
              <div className="flex flex-wrap gap-2">
                <Can permiso="cobranza:configurar">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/cobranza/configuracion">
                      <Settings2 className="size-3.5" strokeWidth={1.8} />
                      Configuración
                    </Link>
                  </Button>
                </Can>
                <Can permiso="cobranza:preparar">
                  <Button size="sm" disabled={creando} onClick={prepararSemana}>
                    <Plus className="size-3.5" strokeWidth={2} />
                    Campaña de esta semana
                  </Button>
                </Can>
              </div>
            }
          />
          <p className="text-muted-foreground border-border border-b px-4 py-2.5 text-[12.5px] sm:px-6.5">
            La campaña de la semana se abre a mano con «Campaña de esta semana» y queda en
            borrador. La lista sale de Moras; se envía a revisión y los mensajes salen
            cuando aprueban las revisoras obligatorias.
          </p>

          {error ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="No se pudieron cargar las campañas"
                description={error}
                dashed
              />
            </div>
          ) : !campanas ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : campanas.length === 0 ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="Todavía no hay campañas"
                description="Ábrela con «Campaña de esta semana»."
                dashed
              />
            </div>
          ) : (
            <ul className="divide-border divide-y">
              {campanas.map((c) => {
                const estado = ESTADO_CAMPANA[c.estado] ?? ESTADO_CAMPANA.borrador
                const envio = ["enviando", "terminada"].includes(c.estado)
                return (
                  <li key={c.id}>
                    <Link
                      href={`/cobranza/campanas/${c.id}`}
                      className="hover:bg-muted/60 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3.5 transition-colors sm:px-6.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-semibold">
                            {textoSemana(c.semana)}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[11px] font-bold",
                              estado.clase
                            )}
                          >
                            {estado.texto}
                          </span>
                        </div>
                        <p className="text-muted-foreground mt-0.5 text-[12px]">
                          {c.preparada_por
                            ? `Preparada por ${c.preparada_por}`
                            : `Creada por ${c.creada_por ?? "—"}`}
                          {c.aprobada_at ? ` · aprobada ${fechaHora(c.aprobada_at)}` : ""}
                          {c.estado === "descartada" && c.motivo_descarte
                            ? ` · ${c.motivo_descarte}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] tabular-nums">
                        {c.total > 0 ? (
                          <span>
                            <b>{c.total}</b> mensajes · {dinero(c.valor_total)}
                          </span>
                        ) : null}
                        {envio ? (
                          <span className="text-muted-foreground">
                            {c.entregados} entregados · {c.leidos} leídos
                            {c.fallidos ? (
                              <span className="text-status-bloqueado-fg">
                                {" "}
                                · {c.fallidos} fallidos
                              </span>
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
