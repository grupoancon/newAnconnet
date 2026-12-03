"use client"

import { useEffect, useState, useTransition } from "react"

import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  CobranzaApiError,
  celularEfectivo,
  cobranzaApi,
  interesMora,
  interesSap,
  tieneCorrecciones,
  vencidoEfectivo,
  type AjusteCartera,
  type FilaCartera,
} from "@/lib/api/cobranza-api"

export type ModoAjuste = "quitar" | "editar"

const claseCampo =
  "border-input bg-card focus:border-primary focus:ring-ring/15 w-full rounded-md border px-3.5 text-sm outline-none focus:ring-3"

function dinero(valor: number) {
  return new Intl.NumberFormat("es-US", { style: "currency", currency: "USD" }).format(
    valor
  )
}

// "1.234,50" o "1234.50" → 1234.5 ; vacío o inválido → null
function leerMonto(texto: string): number | null {
  const limpio = texto.trim().replace(/\s/g, "")
  if (!limpio) return null
  const normal =
    limpio.includes(",") && limpio.includes(".")
      ? limpio.lastIndexOf(",") > limpio.lastIndexOf(".")
        ? limpio.replace(/\./g, "").replace(",", ".")
        : limpio.replace(/,/g, "")
      : limpio.replace(",", ".")
  const n = Number(normal)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function Campo({
  id,
  etiqueta,
  ayuda,
  children,
}: {
  id: string
  etiqueta: string
  ayuda?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="text-muted-foreground mb-1.5 block text-xs font-semibold"
      >
        {etiqueta}
      </label>
      {children}
      {ayuda ? <p className="text-muted-foreground mt-1 text-[11.5px]">{ayuda}</p> : null}
    </div>
  )
}

/**
 * Quitar a un cliente de la lista de cobranza, o editar su valor vencido, su interés de
 * mora y su celular. El total es siempre vencido + interés. Los valores de SAP se
 * conservan y se puede volver a ellos.
 */
export function AjusteCarteraSheet({
  fila,
  modo,
  onOpenChange,
  onGuardado,
}: {
  fila: FilaCartera | null
  modo: ModoAjuste
  onOpenChange: (open: boolean) => void
  onGuardado: (fila: FilaCartera) => void
}) {
  const toast = useToast()
  const [motivo, setMotivo] = useState("")
  const [vencido, setVencido] = useState("")
  const [interes, setInteres] = useState("")
  const [celular, setCelular] = useState("")
  const [isSaving, startSaving] = useTransition()

  useEffect(() => {
    if (!fila) return
    if (modo === "editar") {
      setVencido(vencidoEfectivo(fila).toFixed(2))
      setInteres(interesMora(fila).toFixed(2))
      setCelular(celularEfectivo(fila) ?? "")
      setMotivo(fila.motivo_ajuste ?? "")
    } else {
      setMotivo(fila.motivo_exclusion ?? "")
    }
  }, [fila, modo])

  const nVencido = leerMonto(vencido)
  const nInteres = leerMonto(interes)
  const total = (nVencido ?? 0) + (nInteres ?? 0)
  const montosValidos = nVencido !== null && nInteres !== null

  function guardar(cambios: AjusteCartera, mensaje: string) {
    if (!fila) return
    startSaving(async () => {
      try {
        const actualizada = await cobranzaApi.ajustar(fila.id, cambios)
        toast({ variant: "success", description: mensaje })
        onGuardado(actualizada)
        onOpenChange(false)
      } catch (error) {
        toast({
          variant: "error",
          title: "No se pudo guardar",
          description:
            error instanceof CobranzaApiError ? error.message : "Intenta de nuevo.",
        })
      }
    })
  }

  const sapVencido = fila ? Number(fila.valor_vencido) || 0 : 0
  const sapInteres = fila ? interesSap(fila) : 0

  return (
    <Sheet open={Boolean(fila)} onOpenChange={(v) => !v && onOpenChange(false)}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-sm">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>
            {modo === "quitar" ? "Quitar de la lista" : "Editar cliente"}
          </SheetTitle>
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

        <div className="space-y-4 p-5">
          {modo === "editar" && fila ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Campo
                  id="ajuste-vencido"
                  etiqueta="Valor vencido"
                  ayuda={`SAP: ${dinero(sapVencido)}`}
                >
                  <input
                    id="ajuste-vencido"
                    type="text"
                    inputMode="decimal"
                    value={vencido}
                    onChange={(e) => setVencido(e.target.value)}
                    className={`${claseCampo} h-11 font-mono`}
                  />
                </Campo>
                <Campo
                  id="ajuste-interes"
                  etiqueta="Interés de mora"
                  ayuda={`SAP: ${dinero(sapInteres)}`}
                >
                  <input
                    id="ajuste-interes"
                    type="text"
                    inputMode="decimal"
                    value={interes}
                    onChange={(e) => setInteres(e.target.value)}
                    className={`${claseCampo} h-11 font-mono`}
                  />
                </Campo>
              </div>

              <div className="bg-muted flex items-center justify-between rounded-md px-3.5 py-2.5">
                <span className="text-muted-foreground text-xs font-semibold">
                  Total a cobrar
                </span>
                <span className="font-mono text-base font-bold">
                  {montosValidos ? dinero(total) : "—"}
                </span>
              </div>
              {!montosValidos ? (
                <p className="text-status-bloqueado-fg -mt-2 text-[11.5px]">
                  Escribe montos válidos (0 o más) en valor vencido e interés.
                </p>
              ) : null}

              <Campo
                id="ajuste-celular"
                etiqueta="Celular (WhatsApp)"
                ayuda={
                  fila.telefono
                    ? `SAP: ${fila.telefono}`
                    : `SAP: ${fila.telefono_sap ? `${fila.telefono_sap} (no es celular válido)` : "sin teléfono"}`
                }
              >
                <input
                  id="ajuste-celular"
                  type="tel"
                  inputMode="tel"
                  value={celular}
                  onChange={(e) => setCelular(e.target.value)}
                  placeholder="0991234567"
                  className={`${claseCampo} h-11 font-mono`}
                />
              </Campo>
            </>
          ) : (
            <p className="text-muted-foreground text-[12.5px]">
              No se le enviará el mensaje de cobranza de este corte. Se puede volver a
              incluir cuando quieras.
            </p>
          )}

          <Campo id="ajuste-motivo" etiqueta="Motivo">
            <textarea
              id="ajuste-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={
                modo === "quitar"
                  ? "Ej. Pagó hoy en oficina; tiene acuerdo de pago…"
                  : "Ej. Abono del 28/11 que todavía no está en SAP; celular nuevo del cliente…"
              }
              className={`${claseCampo} resize-none py-2.5`}
            />
          </Campo>
        </div>

        <SheetFooter className="border-border flex-row flex-wrap justify-end gap-2 border-t p-4">
          {modo === "editar" && fila && tieneCorrecciones(fila) ? (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto"
              disabled={isSaving}
              onClick={() =>
                guardar({ restablecer: true }, "Se volvió a los valores de SAP.")
              }
            >
              Volver a SAP
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant={modo === "quitar" ? "destructive" : "default"}
            disabled={!motivo.trim() || (modo === "editar" && !montosValidos) || isSaving}
            onClick={() =>
              modo === "quitar"
                ? guardar(
                    { excluido: true, motivoExclusion: motivo.trim() },
                    "Cliente quitado de la lista."
                  )
                : guardar(
                    {
                      valorVencido: nVencido,
                      interes: nInteres,
                      telefono: celular.trim() || null,
                      motivoAjuste: motivo.trim(),
                    },
                    "Cambios guardados."
                  )
            }
          >
            {isSaving
              ? "Guardando…"
              : modo === "quitar"
                ? "Quitar de la lista"
                : "Guardar cambios"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
