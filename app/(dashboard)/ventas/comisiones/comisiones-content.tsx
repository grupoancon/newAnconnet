"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  Clock,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Plus,
  StickyNote,
} from "lucide-react"

import { useCan } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar } from "@/components/shared/filter-bar"
import { PageHeader } from "@/components/shared/page-header"
import { PillTabs } from "@/components/shared/pill-tabs"
import { Spinner } from "@/components/shared/spinner"
import { StatusBadge } from "@/components/shared/status-badge"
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
import { Textarea } from "@/components/ui/textarea"
import {
  ComisionesApiError,
  guardarObservacionesPeriodo,
  listarPeriodos,
  type CierreComision,
  type PeriodoComision,
} from "@/lib/api/comisiones-api"
import { dinero, nombreMes } from "@/lib/comisiones-calculos"
import {
  descargarReporteLiquidacion,
  type FormatoReporte,
} from "@/lib/comisiones-reportes"
import { cn } from "@/lib/utils"

import { SeccionesComisiones } from "./comisiones-comun"
import { SaldosAsesoresSheet } from "./saldos-asesores-sheet"

type Vista = "borrador" | "cierres"

const COLUMNAS_PERIODOS =
  "md:grid-cols-[minmax(0,1.2fr)_110px_150px_90px_minmax(0,1.4fr)_280px]"
const COLUMNAS_CIERRES =
  "md:grid-cols-[minmax(0,1.2fr)_110px_150px_minmax(0,1.4fr)_96px_190px]"

// Botones Excel / PDF del reporte de liquidación de un cierre o de un preliminar.
function BotonesReporte({
  mes,
  anio,
  preliminar,
}: {
  mes: string
  anio: string
  preliminar: "CIERRE" | number
}) {
  const toast = useToast()
  const [generando, setGenerando] = useState<FormatoReporte | null>(null)

  async function descargar(formato: FormatoReporte) {
    setGenerando(formato)
    try {
      const hayDatos = await descargarReporteLiquidacion({
        mes,
        anio,
        preliminar,
        formato,
      })
      if (!hayDatos)
        toast({ variant: "error", description: "No hay datos para el reporte." })
    } catch (err) {
      toast({
        variant: "error",
        description:
          err instanceof ComisionesApiError
            ? err.message
            : "No se pudo generar el reporte.",
      })
    } finally {
      setGenerando(null)
    }
  }

  const titulo = preliminar === "CIERRE" ? "del cierre" : `del preliminar #${preliminar}`
  return (
    <span className="flex gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={generando !== null}
        title={`Descargar Excel ${titulo}`}
        className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950"
        onClick={() => void descargar("excel")}
      >
        {generando === "excel" ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <FileSpreadsheet className="size-3.5" strokeWidth={1.8} />
        )}
        {preliminar === "CIERRE" ? "Excel" : `Excel #${preliminar}`}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={generando !== null}
        title={`Descargar PDF ${titulo}`}
        className="border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
        onClick={() => void descargar("pdf")}
      >
        {generando === "pdf" ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <FileText className="size-3.5" strokeWidth={1.8} />
        )}
        {preliminar === "CIERRE" ? "PDF" : `PDF #${preliminar}`}
      </Button>
    </span>
  )
}

function mensaje(err: unknown, porDefecto: string) {
  return err instanceof ComisionesApiError ? err.message : porDefecto
}

function fechaHora(iso: string | null): string {
  if (!iso) return "—"
  const f = new Date(iso)
  if (Number.isNaN(f.getTime())) return "—"
  return f.toLocaleDateString("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export function ComisionesContent() {
  const toast = useToast()
  const puedeEditar = useCan("comisiones:editar")
  const [periodos, setPeriodos] = useState<PeriodoComision[] | null>(null)
  const [cierres, setCierres] = useState<CierreComision[]>([])
  const [error, setError] = useState<string | null>(null)
  const [vista, setVista] = useState<Vista>("borrador")
  const [editando, setEditando] = useState<{
    id: number
    titulo: string
    texto: string
  } | null>(null)
  const [guardando, setGuardando] = useState(false)
  // Preliminar elegido por período (id → n.º) para los reportes Excel / PDF del borrador.
  // Se elige pasando el mouse sobre su botón; por defecto, el último guardado.
  const [saldosAbierto, setSaldosAbierto] = useState(false)
  const [preliminarElegido, setPreliminarElegido] = useState<Record<number, number>>({})

  useEffect(() => {
    listarPeriodos()
      .then((r) => {
        setPeriodos(r.periodos)
        setCierres(r.cierres)
      })
      .catch((err) => {
        setPeriodos([])
        setError(mensaje(err, "No se pudo conectar con el servidor"))
      })
  }, [])

  const abiertos = useMemo(
    () => (periodos ?? []).filter((p) => p.estado === "ABIERTO"),
    [periodos]
  )
  const cargando = periodos === null

  async function guardarObservacion() {
    if (!editando) return
    setGuardando(true)
    try {
      const r = await guardarObservacionesPeriodo(editando.id, editando.texto)
      setPeriodos((lista) =>
        (lista ?? []).map((p) =>
          p.id === editando.id ? { ...p, observaciones: r.observaciones || null } : p
        )
      )
      setCierres((lista) =>
        lista.map((c) => {
          const p = periodos?.find((x) => x.id === editando.id)
          return p && c.mes === p.mes && c.anio === p.anio
            ? { ...c, observaciones: r.observaciones || null }
            : c
        })
      )
      setEditando(null)
      toast({ variant: "success", description: "Observación guardada." })
    } catch (err) {
      toast({
        variant: "error",
        description: mensaje(err, "No se pudo guardar la observación"),
      })
    } finally {
      setGuardando(false)
    }
  }

  function abrirObservacion(p: {
    id: number
    mes: string
    anio: string
    observaciones: string | null
  }) {
    setEditando({
      id: p.id,
      titulo: `${nombreMes(p.mes)} ${p.anio}`,
      texto: p.observaciones ?? "",
    })
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Ventas · Comisiones"
            title="Comisiones"
            stackOnMobile
            actions={
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  onClick={() => setSaldosAbierto(true)}
                >
                  <Clock className="size-3.5" strokeWidth={2} />
                  Saldos asesores
                </Button>
                {puedeEditar ? (
                  <Button asChild size="sm">
                    <Link href="/ventas/comisiones/procesamiento">
                      <Plus className="size-3.5" strokeWidth={2} />
                      Nuevo procesamiento
                    </Link>
                  </Button>
                ) : null}
              </>
            }
          />

          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <SeccionesComisiones />
            <PillTabs
              className="sm:ml-auto"
              value={vista}
              onChange={(id) => setVista(id as Vista)}
              tabs={[
                { id: "borrador", label: `En borrador (${abiertos.length})` },
                { id: "cierres", label: `Cierres definitivos (${cierres.length})` },
              ]}
            />
          </FilterBar>

          {cargando ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : error ? (
            <div className="p-4">
              <EmptyState title="No se pudo cargar" description={error} dashed />
            </div>
          ) : vista === "borrador" ? (
            abiertos.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No hay períodos en borrador"
                  description="Al guardar ventas, abonos o un preliminar de un mes, aparece aquí."
                  dashed
                />
              </div>
            ) : (
              <>
                <div
                  className={cn(
                    "text-muted-foreground border-border hidden gap-3 border-b px-5 py-2.5 text-[10.5px] font-bold tracking-wider md:grid",
                    COLUMNAS_PERIODOS
                  )}
                >
                  <span>PERÍODO</span>
                  <span>ESTADO</span>
                  <span className="text-right">PRELIMINARES</span>
                  <span className="text-right">LOTES</span>
                  <span>OBSERVACIÓN</span>
                  <span />
                </div>
                <ul>
                  {abiertos.map((p) => (
                    <li
                      key={p.id}
                      className={cn(
                        "border-border grid grid-cols-1 items-center gap-2 border-b px-5 py-3.5 last:border-b-0 md:gap-3",
                        COLUMNAS_PERIODOS
                      )}
                    >
                      <span className="text-[13.5px] font-bold">
                        {nombreMes(p.mes)} {p.anio}
                      </span>
                      <StatusBadge variant="reservado">Borrador</StatusBadge>
                      <span className="flex flex-wrap gap-1 font-mono text-[13px] md:justify-end">
                        {/* Un botón por preliminar guardado. Al pasar el mouse queda elegido
                            (naranja) para los reportes Excel / PDF; al hacer clic abre ese
                            preliminar ya cargado en Procesamiento (?preliminar=N). */}
                        {p.ultimoPreliminar
                          ? Array.from(
                              { length: p.ultimoPreliminar },
                              (_, i) => i + 1
                            ).map((n) => (
                              <Button
                                key={n}
                                asChild
                                size="sm"
                                variant={
                                  n === (preliminarElegido[p.id] ?? p.ultimoPreliminar)
                                    ? "default"
                                    : "outline"
                                }
                                className="h-7 px-2.5 font-mono"
                                onMouseEnter={() =>
                                  setPreliminarElegido((x) => ({ ...x, [p.id]: n }))
                                }
                                onFocus={() =>
                                  setPreliminarElegido((x) => ({ ...x, [p.id]: n }))
                                }
                              >
                                <Link
                                  href={`/ventas/comisiones/procesamiento?mes=${p.mes}&anio=${p.anio}&preliminar=${n}`}
                                  title={`Preliminar #${n}: clic para abrirlo; Excel / PDF imprimen este preliminar`}
                                >
                                  #{n}
                                </Link>
                              </Button>
                            ))
                          : 0}
                      </span>
                      <span className="font-mono text-[13px] md:text-right">
                        {p.totalRegistros}
                      </span>
                      <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[12.5px]">
                        <span className="truncate">{p.observaciones || "—"}</span>
                        {puedeEditar ? (
                          <button
                            type="button"
                            aria-label="Editar observación"
                            className="text-muted-foreground hover:text-foreground shrink-0"
                            onClick={() => abrirObservacion(p)}
                          >
                            <Pencil className="size-3.5" strokeWidth={1.8} />
                          </button>
                        ) : null}
                      </span>
                      <span className="flex flex-wrap justify-end gap-1.5">
                        {/* Reporte del preliminar elegido en la columna Preliminares. */}
                        {p.ultimoPreliminar ? (
                          <BotonesReporte
                            mes={p.mes}
                            anio={p.anio}
                            preliminar={preliminarElegido[p.id] ?? p.ultimoPreliminar}
                          />
                        ) : null}
                        <Button asChild variant="outline" size="sm">
                          <Link
                            href={`/ventas/comisiones/procesamiento?mes=${p.mes}&anio=${p.anio}`}
                          >
                            Procesar
                          </Link>
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )
          ) : cierres.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Aún no hay cierres definitivos"
                description="Cuando cierres un período aparecerá aquí."
                dashed
              />
            </div>
          ) : (
            <>
              <div
                className={cn(
                  "text-muted-foreground border-border hidden gap-3 border-b px-5 py-2.5 text-[10.5px] font-bold tracking-wider md:grid",
                  COLUMNAS_CIERRES
                )}
              >
                <span>PERÍODO</span>
                <span className="text-right">LOTES</span>
                <span className="text-right">COMISIONES (10%)</span>
                <span>OBSERVACIÓN</span>
                <span>CIERRE</span>
                <span className="text-right">EXPORTAR</span>
              </div>
              <ul>
                {cierres.map((c) => {
                  const periodo = periodos?.find(
                    (p) => p.mes === c.mes && p.anio === c.anio
                  )
                  return (
                    <li
                      key={`${c.mes}-${c.anio}`}
                      className={cn(
                        "border-border grid grid-cols-1 items-center gap-2 border-b px-5 py-3.5 last:border-b-0 md:gap-3",
                        COLUMNAS_CIERRES
                      )}
                    >
                      <span className="text-[13.5px] font-bold">
                        {nombreMes(c.mes)} {c.anio}
                      </span>
                      <span className="font-mono text-[13px] md:text-right">
                        {c.totalRegistros}
                      </span>
                      <span className="font-mono text-[13px] md:text-right">
                        {dinero(c.totalComisiones)}
                      </span>
                      <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[12.5px]">
                        <StickyNote className="size-3.5 shrink-0" strokeWidth={1.7} />
                        <span className="truncate" title={c.observaciones ?? ""}>
                          {c.observaciones || "—"}
                        </span>
                        {puedeEditar && periodo ? (
                          <button
                            type="button"
                            aria-label="Editar observación"
                            className="text-muted-foreground hover:text-foreground shrink-0"
                            onClick={() => abrirObservacion(periodo)}
                          >
                            <Pencil className="size-3.5" strokeWidth={1.8} />
                          </button>
                        ) : null}
                      </span>
                      <span className="text-muted-foreground text-[12.5px]">
                        {fechaHora(c.fechaCierre)}
                      </span>
                      <span className="flex md:justify-end">
                        <BotonesReporte mes={c.mes} anio={c.anio} preliminar="CIERRE" />
                      </span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      <SaldosAsesoresSheet
        abierto={saldosAbierto}
        onCerrar={() => setSaldosAbierto(false)}
      />

      <Sheet
        open={editando !== null}
        onOpenChange={(abierto) => !abierto && setEditando(null)}
      >
        <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader className="border-border border-b px-5 py-4">
            <SheetTitle>Observación del período</SheetTitle>
            <SheetDescription>{editando?.titulo}</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-5">
            <Textarea
              value={editando?.texto ?? ""}
              onChange={(e) =>
                setEditando((x) => (x ? { ...x, texto: e.target.value } : x))
              }
              rows={8}
              placeholder="Notas del período (comisiones compartidas, cambios de precio, cambios de lote…)"
            />
          </div>
          <SheetFooter className="border-border flex-row justify-end gap-2 border-t px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditando(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={guardando}
              onClick={guardarObservacion}
            >
              {guardando ? "Guardando…" : "Guardar"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
