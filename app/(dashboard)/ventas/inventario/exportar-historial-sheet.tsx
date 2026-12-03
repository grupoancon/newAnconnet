"use client"

import { useEffect, useState, useTransition } from "react"
import { Download } from "lucide-react"

import { CampoSelect } from "@/components/shared/campo-select"
import { PillTabs } from "@/components/shared/pill-tabs"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  InventarioApiError,
  exportarHistorial,
  type ProyectoInventario,
} from "@/lib/api/inventario-api"
import { descargarHistorialExcel, esEventoRelevante } from "@/lib/inventario-historial"

function fechaLegible(valor: string) {
  const [anio, mes, dia] = valor.split("-")
  return `${dia}/${mes}/${anio}`
}

/**
 * Exporta a Excel el historial de cambios de todos los lotes (o los de un proyecto) o
 * de todos los proyectos, entre fechas. Mismo permiso que ver el historial.
 */
export function ExportarHistorialSheet({
  open,
  onOpenChange,
  proyectos,
  tipoInicial,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  proyectos: ProyectoInventario[]
  tipoInicial: "lote" | "proyecto"
}) {
  const toast = useToast()
  const [tipo, setTipo] = useState<"lote" | "proyecto">(tipoInicial)
  const [proyecto, setProyecto] = useState("todos")
  const [desde, setDesde] = useState("")
  const [hasta, setHasta] = useState("")
  const [soloImportantes, setSoloImportantes] = useState(true)
  const [exportando, startExportando] = useTransition()

  useEffect(() => {
    if (open) setTipo(tipoInicial)
  }, [open, tipoInicial])

  const fechasInvalidas = Boolean(desde && hasta && desde > hasta)

  function exportar() {
    startExportando(async () => {
      try {
        const idProyecto = tipo === "lote" && proyecto !== "todos" ? Number(proyecto) : null
        const respuesta = await exportarHistorial({
          tipo,
          proyecto: idProyecto,
          desde: desde || null,
          hasta: hasta || null,
        })
        const eventos = soloImportantes
          ? respuesta.eventos.filter(esEventoRelevante)
          : respuesta.eventos
        if (eventos.length === 0) {
          toast({
            variant: "error",
            title: "Nada para exportar",
            description: "No hay cambios con estos filtros.",
          })
          return
        }

        const nombreProyecto = proyectos.find((p) => p.id === idProyecto)?.nombre
        const filtros = [
          ...(tipo === "lote" ? [`Proyecto: ${nombreProyecto ?? "Todos"}`] : []),
          ...(desde ? [`Desde: ${fechaLegible(desde)}`] : []),
          ...(hasta ? [`Hasta: ${fechaLegible(hasta)}`] : []),
        ]
        descargarHistorialExcel({
          tipo,
          eventos: respuesta.eventos,
          soloImportantes,
          filtros,
          nombreArchivo: tipo === "lote" ? "historial-lotes" : "historial-proyectos",
          nombreProyecto: (id) => proyectos.find((p) => p.id === id)?.nombre,
        })

        if (respuesta.truncado) {
          toast({
            variant: "error",
            title: "Exportación incompleta",
            description:
              "Hay demasiados cambios: se exportaron los más recientes. Acota las fechas o el proyecto.",
          })
        } else if (respuesta.legado && !respuesta.legado.disponible) {
          toast({
            variant: "error",
            title: "Falta el historial de la intranet vieja",
            description: "Se exportaron solo los cambios de este sistema.",
          })
        } else {
          toast({ variant: "success", description: `Historial exportado (${eventos.length} cambios).` })
        }
        onOpenChange(false)
      } catch (error) {
        toast({
          variant: "error",
          title: "No se pudo exportar el historial",
          description:
            error instanceof InventarioApiError ? error.message : "Intenta de nuevo.",
        })
      }
    })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-sm">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Exportar historial</SheetTitle>
          <SheetDescription>
            Descarga en Excel quién cambió qué, cuándo y de qué valor a qué valor.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 p-5">
          <PillTabs
            tabs={[
              { id: "lote", label: "Lotes" },
              { id: "proyecto", label: "Proyectos" },
            ]}
            value={tipo}
            onChange={(id) => setTipo(id as "lote" | "proyecto")}
          />

          {tipo === "lote" ? (
            <CampoSelect
              label="Proyecto"
              value={proyecto}
              onChange={setProyecto}
              opciones={[
                { value: "todos", label: "Todos los proyectos" },
                ...proyectos.map((p) => ({
                  value: String(p.id),
                  label: `${p.nombre} (${p.nomenclatura})`,
                })),
              ]}
            />
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-muted-foreground mb-1.5 block text-xs font-semibold">
                Desde
              </label>
              <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </div>
            <div>
              <label className="text-muted-foreground mb-1.5 block text-xs font-semibold">
                Hasta
              </label>
              <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </div>
          </div>
          {fechasInvalidas ? (
            <p className="text-status-bloqueado-fg text-xs">
              La fecha «desde» no puede ser posterior a «hasta».
            </p>
          ) : (
            <p className="text-muted-foreground text-xs">Sin fechas = todo el historial.</p>
          )}

          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={soloImportantes}
              onChange={(e) => setSoloImportantes(e.target.checked)}
              className="accent-primary mt-0.5 size-4"
            />
            <span>
              Solo cambios de valores y estado
              <span className="text-muted-foreground block text-xs">
                Precio, costo, escritura, alícuotas y estado. Desmarca para incluir áreas,
                plano y demás datos.
              </span>
            </span>
          </label>
        </div>

        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button size="sm" disabled={exportando || fechasInvalidas} onClick={exportar}>
            <Download className="size-3.5" />
            {exportando ? "Exportando..." : "Descargar Excel"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
