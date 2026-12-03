"use client"

import { useEffect, useState, useTransition } from "react"

import { CampoSelect } from "@/components/shared/campo-select"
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
  AnunciosApiError,
  TIPOS_ANUNCIO,
  anunciosApi,
  type Anuncio,
  type TipoAnuncio,
} from "@/lib/api/anuncios-api"
import { listarInventario } from "@/lib/api/inventario-api"

const SIN_LOTE = "ninguno"

function hoyIso() {
  const f = new Date()
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`
}

function fechaLocal(iso: string | null): string {
  if (!iso) return ""
  const f = new Date(iso)
  if (Number.isNaN(f.getTime())) return ""
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`
}

// "2026-12-01" + 7 días → "2026-12-07" (el día de inicio cuenta como el primero).
function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split("-").map(Number)
  const f = new Date(a, m - 1, d + dias - 1)
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`
}

function diasEntre(desde: string, hasta: string): number {
  const [a1, m1, d1] = desde.split("-").map(Number)
  const [a2, m2, d2] = hasta.split("-").map(Number)
  const ms = new Date(a2, m2 - 1, d2).getTime() - new Date(a1, m1 - 1, d1).getTime()
  return Math.round(ms / 86_400_000) + 1
}

function fechaLegible(fecha: string) {
  const [a, m, d] = fecha.split("-")
  return `${d}/${m}/${a}`
}

const claseCampo =
  "border-input bg-card focus:border-primary focus:ring-ring/15 w-full rounded-md border px-3.5 text-sm outline-none focus:ring-3"

/** Publicar o editar un anuncio de la portada (permiso "anuncios:gestionar"). */
export function AnuncioFormSheet({
  open,
  onOpenChange,
  anuncio,
  onGuardado,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  // null = nuevo anuncio
  anuncio: Anuncio | null
  onGuardado: () => void
}) {
  const toast = useToast()
  const [tipo, setTipo] = useState<TipoAnuncio>("NOVEDAD")
  const [titulo, setTitulo] = useState("")
  const [mensaje, setMensaje] = useState("")
  const [lote, setLote] = useState(SIN_LOTE)
  const [fijado, setFijado] = useState(false)
  const [desde, setDesde] = useState(hoyIso())
  const [dias, setDias] = useState("")
  const [lotes, setLotes] = useState<{ value: string; label: string }[] | null>(null)
  const [isSaving, startSaving] = useTransition()

  useEffect(() => {
    if (!open) return
    setTipo(anuncio?.tipo ?? "NOVEDAD")
    setTitulo(anuncio?.titulo ?? "")
    setMensaje(anuncio?.mensaje ?? "")
    setLote(anuncio?.id_inventario ? String(anuncio.id_inventario) : SIN_LOTE)
    setFijado(anuncio?.fijado ?? false)
    setDesde(anuncio ? fechaLocal(anuncio.visible_desde) : hoyIso())
    const desdeInicial = anuncio ? fechaLocal(anuncio.visible_desde) : hoyIso()
    const hastaInicial = anuncio ? fechaLocal(anuncio.visible_hasta) : ""
    setDias(
      desdeInicial && hastaInicial
        ? String(Math.max(1, diasEntre(desdeInicial, hastaInicial)))
        : ""
    )
  }, [open, anuncio])

  // Lotes para asociar el anuncio (opcional). Si el usuario no puede ver el inventario,
  // el campo simplemente no aparece.
  useEffect(() => {
    if (!open || lotes !== null) return
    listarInventario()
      .then((filas) =>
        setLotes(
          filas
            .filter((l) => l.codigo)
            .sort((a, b) => a.codigo.localeCompare(b.codigo))
            .map((l) => ({
              value: String(l.id),
              label: `${l.codigo}${l.proyecto?.nombre ? ` · ${l.proyecto.nombre}` : ""}`,
            }))
        )
      )
      .catch(() => setLotes([]))
  }, [open, lotes])

  const numeroDias = Number(dias)
  const diasValidos = Number.isInteger(numeroDias) && numeroDias >= 1 && numeroDias <= 365
  const hasta = desde && diasValidos ? sumarDias(desde, numeroDias) : ""

  function guardar() {
    startSaving(async () => {
      try {
        const datos = {
          tipo,
          titulo: titulo.trim(),
          mensaje: mensaje.trim() || null,
          idInventario: lote === SIN_LOTE ? null : Number(lote),
          fijado,
          visibleDesde: desde || null,
          visibleHasta: hasta,
        }
        if (anuncio) await anunciosApi.actualizar(anuncio.id, datos)
        else await anunciosApi.crear(datos)
        toast({
          variant: "success",
          description: anuncio ? "Anuncio actualizado." : "Anuncio publicado.",
        })
        onGuardado()
        onOpenChange(false)
      } catch (error) {
        toast({
          variant: "error",
          title: "No se pudo guardar el anuncio",
          description:
            error instanceof AnunciosApiError ? error.message : "Intenta de nuevo.",
        })
      }
    })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>{anuncio ? "Editar anuncio" : "Nuevo anuncio"}</SheetTitle>
          <SheetDescription>
            Lo ve todo el mundo en la pantalla principal.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 p-5">
          <CampoSelect
            label="Tipo"
            value={tipo}
            onChange={(v) => setTipo(v as TipoAnuncio)}
            opciones={TIPOS_ANUNCIO.map((t) => ({ ...t }))}
          />

          <div>
            <label className="text-muted-foreground mb-1.5 block text-xs font-semibold">
              Título
            </label>
            <input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={200}
              placeholder="Ej. Nueva etapa disponible en Perla Verde"
              className={`${claseCampo} h-11`}
            />
          </div>

          <div>
            <label className="text-muted-foreground mb-1.5 block text-xs font-semibold">
              Mensaje (opcional)
            </label>
            <textarea
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
              maxLength={5000}
              rows={3}
              placeholder="Detalle del anuncio…"
              className={`${claseCampo} resize-none py-2.5`}
            />
          </div>

          {lotes && lotes.length > 0 ? (
            <CampoSelect
              label="Lote (opcional)"
              value={lote}
              onChange={setLote}
              placeholder="Buscar lote…"
              opciones={[{ value: SIN_LOTE, label: "Sin lote" }, ...lotes]}
            />
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-muted-foreground mb-1.5 block text-xs font-semibold">
                Mostrar desde
              </label>
              <input
                type="date"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
                className={`${claseCampo} h-11`}
              />
            </div>
            <div>
              <label className="text-muted-foreground mb-1.5 block text-xs font-semibold">
                Días de vigencia
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                step={1}
                value={dias}
                onChange={(e) => setDias(e.target.value)}
                placeholder="Ej. 7"
                className={`${claseCampo} h-11`}
              />
            </div>
          </div>
          <p
            className={
              dias && !diasValidos
                ? "text-status-bloqueado-fg -mt-2 text-xs"
                : "text-muted-foreground -mt-2 text-xs"
            }
          >
            {dias && !diasValidos
              ? "Escribe un número de días entre 1 y 365."
              : hasta
                ? `Se muestra hasta el ${fechaLegible(hasta)}.`
                : "Cuántos días se muestra en la pantalla principal."}
          </p>

          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={fijado}
              onChange={(e) => setFijado(e.target.checked)}
              className="accent-primary mt-0.5 size-4"
            />
            <span>
              Fijar arriba
              <span className="text-muted-foreground block text-xs">
                Se muestra antes que los demás anuncios.
              </span>
            </span>
          </label>
        </div>

        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={!titulo.trim() || !desde || !diasValidos || isSaving}
            onClick={guardar}
          >
            {isSaving ? "Guardando…" : anuncio ? "Guardar cambios" : "Publicar anuncio"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
