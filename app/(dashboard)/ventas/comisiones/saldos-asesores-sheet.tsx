"use client"

// Saldos asesores (antes "Pendientes asesores" en la intranet vieja): saldos del último
// cierre + lo que cada asesor recibe en el período abierto (preliminar, ventas sin
// preliminar y cambios de lote), con filtro por asesor y exportación a Excel.

import { useEffect, useMemo, useState } from "react"
import { FileSpreadsheet, Loader2 } from "lucide-react"

import { SelectField } from "@/components/shared/select-field"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  ComisionesApiError,
  obtenerSaldosAsesores,
  type OrigenSaldoAsesor,
  type SaldosAsesoresRespuesta,
} from "@/lib/api/comisiones-api"
import { dinero, nombreMes } from "@/lib/comisiones-calculos"
import { exportarSaldosAsesoresExcel } from "@/lib/comisiones-reportes/saldos-asesores-excel"
import { cn } from "@/lib/utils"

const TODOS = "__todos__"

const ORIGEN: Record<OrigenSaldoAsesor, { etiqueta: string; clase: string }> = {
  SALDO: { etiqueta: "Saldo", clase: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  PRELIMINAR: { etiqueta: "Preliminar", clase: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  VENTA: { etiqueta: "Venta", clase: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  CAMBIO: { etiqueta: "Cambio", clase: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300" },
}

export function SaldosAsesoresSheet({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const toast = useToast()
  const [datos, setDatos] = useState<SaldosAsesoresRespuesta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asesor, setAsesor] = useState(TODOS)
  const [exportando, setExportando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setDatos(null)
    setError(null)
    setAsesor(TODOS)
    obtenerSaldosAsesores()
      .then(setDatos)
      .catch((err) =>
        setError(err instanceof ComisionesApiError ? err.message : "No se pudieron cargar los saldos")
      )
  }, [abierto])

  const lineas = useMemo(
    () => (datos?.lineas ?? []).filter((l) => asesor === TODOS || l.asesor === asesor),
    [datos, asesor]
  )
  const totalSaldo = lineas.filter((l) => l.origen === "SALDO").reduce((s, l) => s + l.saldo, 0)
  const totalRecibir = lineas.reduce((s, l) => s + (l.a_recibir || 0), 0)
  const totalAsesores = new Set(lineas.map((l) => l.asesor)).size

  async function exportar() {
    if (!datos || !lineas.length) return
    setExportando(true)
    try {
      await exportarSaldosAsesoresExcel(lineas, {
        periodo: datos.periodo.etiqueta,
        asesor: asesor === TODOS ? undefined : asesor,
        totalAsesores,
      })
    } catch {
      toast({ variant: "error", description: "No se pudo generar el Excel." })
    } finally {
      setExportando(false)
    }
  }

  return (
    <Sheet open={abierto} onOpenChange={(a) => !a && onCerrar()}>
      <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[1200px]">
        <SheetHeader className="border-border border-b px-5 py-4">
          <SheetTitle>
            Saldos de asesores{datos ? ` — ${datos.periodo.etiqueta}` : ""}
          </SheetTitle>
          <SheetDescription>
            Saldos del último cierre
            {datos?.periodoCierre ? ` (${datos.periodoCierre.etiqueta})` : ""} + ventas / cambios /
            abonos del período
            {datos?.ultimoPreliminar != null ? ` · preliminar #${datos.ultimoPreliminar}` : ""}
            {datos?.preliminarAbonos != null ? ` · abonos #${datos.preliminarAbonos}` : ""}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
          {error ? (
            <p className="text-destructive py-8 text-center text-sm">{error}</p>
          ) : !datos ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Cifra titulo="Asesores" valor={String(totalAsesores)} clase="border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" />
                <Cifra titulo="Registros" valor={String(lineas.length)} clase="border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" />
                <Cifra titulo="Saldo pendiente" valor={dinero(totalSaldo)} clase="border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" />
                <Cifra titulo="A recibir (mes)" valor={dinero(totalRecibir)} clase="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300" />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <SelectField
                    label="Ver asesor"
                    placeholder="Todos los asesores"
                    opciones={[
                      { value: TODOS, label: "Todos los asesores" },
                      ...datos.asesores.map((a) => ({ value: a, label: a })),
                    ]}
                    value={asesor}
                    onValueChange={setAsesor}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="border border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                  disabled={exportando || !lineas.length}
                  onClick={() => void exportar()}
                >
                  {exportando ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="size-4" strokeWidth={1.8} />
                  )}
                  Exportar Excel
                </Button>
              </div>

              <div className="border-border min-h-0 flex-1 overflow-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 z-10 bg-amber-50 text-[10.5px] font-bold tracking-wider text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    <tr>
                      {[
                        ["ORIGEN", "text-left"],
                        ["LOTE", "text-left"],
                        ["PROYECTO", "text-left"],
                        ["CLIENTE", "text-left"],
                        ["ASESOR", "text-left"],
                        ["EMP.", "text-left"],
                        ["P. VENTA", "text-right"],
                        ["ABONO REALIZADO", "text-right"],
                        ["%", "text-right"],
                        ["COMISIÓN", "text-right"],
                        ["PAGADA", "text-right"],
                        ["SALDO PEND.", "text-right"],
                        ["A RECIBIR", "text-right"],
                        ["ESTADO", "text-center"],
                        ["PERÍODO", "text-left"],
                      ].map(([t, c]) => (
                        <th key={t} className={cn("px-3 py-2.5 whitespace-nowrap", c)}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lineas.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="text-muted-foreground px-3 py-10 text-center">
                          No hay saldos ni movimientos para mostrar.
                        </td>
                      </tr>
                    ) : (
                      lineas.map((l, i) => (
                        <tr key={`${l.origen}-${l.inmueble}-${l.asesor}-${i}`} className="border-border border-t">
                          <td className="px-3 py-2">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", ORIGEN[l.origen].clase)}>
                              {ORIGEN[l.origen].etiqueta}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-semibold whitespace-nowrap" title={l.observaciones || undefined}>
                            {l.inmueble}
                          </td>
                          <td className="text-muted-foreground px-3 py-2 whitespace-nowrap">{l.proyecto}</td>
                          <td className="text-muted-foreground max-w-[180px] truncate px-3 py-2" title={l.cliente}>
                            {l.cliente}
                          </td>
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{l.asesor}</td>
                          <td className="text-muted-foreground px-3 py-2">{l.empresa}</td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{dinero(l.precio_venta)}</td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{dinero(l.abono_realizado)}</td>
                          <td className="px-3 py-2 text-right font-mono">{l.porcentaje.toFixed(2)}%</td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{dinero(l.comision)}</td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                            {dinero(l.pagada)}
                          </td>
                          <td className="text-destructive px-3 py-2 text-right font-mono font-bold whitespace-nowrap">
                            {dinero(l.saldo)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                            {dinero(l.a_recibir)}
                          </td>
                          <td className="px-3 py-2 text-center text-[10.5px] whitespace-nowrap">{l.estado_lote}</td>
                          <td className="text-muted-foreground px-3 py-2 whitespace-nowrap">
                            {nombreMes(l.mes_ultimo)} {l.anio_ultimo}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Cifra({ titulo, valor, clase }: { titulo: string; valor: string; clase: string }) {
  return (
    <div className={cn("rounded-lg border px-4 py-3", clase)}>
      <p className="text-[11px] opacity-80">{titulo}</p>
      <p className="font-mono text-xl font-bold">{valor}</p>
    </div>
  )
}
