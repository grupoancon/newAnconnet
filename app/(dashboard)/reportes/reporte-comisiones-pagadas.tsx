"use client"

// "Comisiones pagadas" (botón Reporte del Dashboard de comisiones; antes
// ventas/comisiones/reportes en la intranet vieja): lo liquidado en los cierres de mes
// con filtros de rango, proyecto y empresa, por mes / proyecto / empresa, y el
// historial de pagos de un lote. Excel y PDF con las mismas columnas que la vieja.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, FileSpreadsheet, FileText, LayoutDashboard, Search } from "lucide-react"

import { PillTabs } from "@/components/shared/pill-tabs"
import { SelectField } from "@/components/shared/select-field"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  ComisionesApiError,
  obtenerHistorialLote,
  obtenerReportePagado,
  listarLotesRetirados,
  sugerirLotesHistorial,
  type GrupoLiquidado,
  type HistorialLote,
  type LoteRetirado,
  type MotivoSalidaLote,
  type ReporteLiquidado,
} from "@/lib/api/comisiones-api"
import { dinero } from "@/lib/comisiones-calculos"
import {
  exportarHistorialLoteExcel,
  exportarHistorialLotePdf,
  exportarReportePagadoExcel,
  exportarReportePagadoPdf,
} from "@/lib/comisiones-reportes/comisiones-pagadas-export"
import { cn } from "@/lib/utils"

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
].map((label, i) => ({ value: String(i + 1).padStart(2, "0"), label }))

type Pestana = "mes" | "proyecto" | "empresa" | "lote"
const PESTANAS: { id: Pestana; label: string }[] = [
  { id: "mes", label: "Por mes" },
  { id: "proyecto", label: "Por proyecto" },
  { id: "empresa", label: "Por empresa" },
  { id: "lote", label: "Por lote" },
]

const th = "px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide"
const td = "px-3 py-2.5"

function filtrosIniciales() {
  const ahora = new Date()
  return {
    mesDesde: "01",
    anioDesde: String(ahora.getFullYear()),
    mesHasta: String(ahora.getMonth() + 1).padStart(2, "0"),
    anioHasta: String(ahora.getFullYear()),
    proyecto: "",
    empresa: "",
  }
}

function TablaGrupos({ filas, detallada }: { filas: GrupoLiquidado[]; detallada: boolean }) {
  if (!filas.length) {
    return (
      <p className="text-muted-foreground py-10 text-center text-sm">
        No hay pagos liquidados para los filtros seleccionados.
      </p>
    )
  }
  const total = (c: keyof GrupoLiquidado) => filas.reduce((s, f) => s + Number(f[c] || 0), 0)
  const columnas: { campo: keyof GrupoLiquidado; titulo: string }[] = detallada
    ? [
        { campo: "asesoresIC", titulo: "Asesores IC" },
        { campo: "asesoresIG", titulo: "Asesores IG" },
        { campo: "inmobiliariaIC", titulo: "Inmob. IC" },
        { campo: "inmobiliariaIG", titulo: "Inmob. IG" },
        { campo: "supervisor", titulo: "Supervisor" },
      ]
    : [
        { campo: "asesores", titulo: "Asesores" },
        { campo: "inmobiliaria", titulo: "Inmobiliaria" },
        { campo: "supervisor", titulo: "Supervisor" },
      ]
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-muted/60 text-muted-foreground">
            <th className={cn(th, "text-left")}>Concepto</th>
            {columnas.map((c) => (
              <th key={c.campo} className={cn(th, "text-right")}>
                {c.titulo}
              </th>
            ))}
            <th className={cn(th, "text-right text-blue-700 dark:text-blue-400")}>Total</th>
            <th className={cn(th, "text-center")}>Lotes</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave} className="border-border hover:bg-muted/40 border-t">
              <td className={cn(td, "font-medium")}>{f.etiqueta}</td>
              {columnas.map((c) => (
                <td key={c.campo} className={cn(td, "text-right font-mono text-[13px]")}>
                  {dinero(Number(f[c.campo]))}
                </td>
              ))}
              <td className={cn(td, "text-right font-mono text-[13px] font-semibold text-blue-700 dark:text-blue-400")}>
                {dinero(f.total)}
              </td>
              <td className={cn(td, "text-muted-foreground text-center")}>{f.lotes}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-border bg-muted/60 border-t-2 font-semibold">
            <td className={td}>TOTAL</td>
            {columnas.map((c) => (
              <td key={c.campo} className={cn(td, "text-right font-mono text-[13px]")}>
                {dinero(total(c.campo))}
              </td>
            ))}
            <td className={cn(td, "text-right font-mono text-[13px] text-blue-800 dark:text-blue-300")}>
              {dinero(total("total"))}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function Dato({ titulo, children, className }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("bg-muted/50 border-border rounded-lg border p-3", className)}>
      <p className="text-muted-foreground text-[11px] font-medium">{titulo}</p>
      <div className="text-[13px] font-bold">{children}</div>
    </div>
  )
}

function MotivoSalida({ motivo }: { motivo: MotivoSalidaLote }) {
  return (
    <span
      className={cn(
        "inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
        motivo === "RETIRADO"
          ? "bg-status-bloqueado-bg text-status-bloqueado-fg"
          : "bg-status-reservado-bg text-status-reservado-fg"
      )}
    >
      {motivo}
    </span>
  )
}

const nombresAsesores = (lista: { nombre: string }[]) => lista.map((a) => a.nombre).join(" · ") || "—"

// Clientes que dejaron su lote después de generar comisiones; al elegir uno se abre su historial.
function LotesRetirados({ onElegir }: { onElegir: (lote: string) => void }) {
  const [lotes, setLotes] = useState<LoteRetirado[] | null>(null)
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    listarLotesRetirados()
      .then(setLotes)
      .catch(() => setFallo(true))
  }, [])

  if (fallo) {
    return <p className="text-muted-foreground py-12 text-center text-sm">No se pudo cargar la lista de lotes retirados.</p>
  }
  if (!lotes) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    )
  }
  return (
    <>
      <h3 className="text-sm font-bold">Clientes que dejaron su lote ({lotes.length})</h3>
      <p className="text-muted-foreground mb-3 text-xs">
        Según los cierres de comisiones: lotes retirados, cambiados o cedidos. Elige uno para ver su historial.
      </p>
      <div className="border-border overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/60 text-muted-foreground">
              <th className={cn(th, "text-left")}>Lote</th>
              <th className={cn(th, "text-left")}>Cliente anterior</th>
              <th className={cn(th, "text-left")}>Motivo</th>
              <th className={cn(th, "text-left")}>Asesores</th>
              <th className={cn(th, "text-left")}>Períodos</th>
              <th className={cn(th, "text-right")}>Comisión pagada</th>
              <th className={cn(th, "text-left")}>Cliente actual</th>
            </tr>
          </thead>
          <tbody>
            {lotes.map((l) => (
              <tr key={`${l.lote}-${l.cliente}`} className="border-border hover:bg-muted/40 border-t">
                <td className={td}>
                  <button
                    type="button"
                    className="text-primary font-mono text-[13px] font-bold hover:underline"
                    onClick={() => onElegir(l.lote)}
                  >
                    {l.lote}
                  </button>
                </td>
                <td className={cn(td, "text-xs font-medium")}>{l.cliente}</td>
                <td className={td}>
                  <MotivoSalida motivo={l.motivo} />
                </td>
                <td className={cn(td, "text-xs")}>{nombresAsesores(l.asesores)}</td>
                <td className={cn(td, "text-xs")}>{l.desde === l.hasta ? l.desde : `${l.desde} – ${l.hasta}`}</td>
                <td className={cn(td, "text-right font-mono text-[13px] font-semibold")}>{dinero(l.pagado)}</td>
                <td className={cn(td, "text-xs")}>{l.clienteActual ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function HistorialPorLote({
  historial,
  onBuscar,
  buscando,
}: {
  historial: HistorialLote | null
  onBuscar: (lote: string) => void
  buscando: boolean
}) {
  const [texto, setTexto] = useState("")
  const [sugerencias, setSugerencias] = useState<string[]>([])
  const [abierto, setAbierto] = useState<string | null>(null)
  const [verRetirados, setVerRetirados] = useState(false)
  const pedido = useRef(0)

  useEffect(() => {
    setAbierto(historial?.historial[0]?.id ?? null)
  }, [historial])

  function escribir(valor: string) {
    setTexto(valor)
    const n = ++pedido.current
    if (valor.trim().length < 2) return setSugerencias([])
    sugerirLotesHistorial(valor)
      .then((lista) => n === pedido.current && setSugerencias(lista))
      .catch(() => {})
  }

  function buscar(lote: string) {
    if (!lote.trim()) return
    setTexto(lote)
    setVerRetirados(false)
    setSugerencias([])
    pedido.current++
    onBuscar(lote)
  }

  const r = historial?.resumen
  return (
    <div className="p-4">
      <div className="relative mb-4 max-w-xl">
        <label className="text-muted-foreground mb-1 block text-xs font-semibold">Buscar lote</label>
        <div className="flex gap-2">
          <Input
            value={texto}
            onChange={(e) => escribir(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && buscar(texto)}
            placeholder="Ej. EJ-M1-034 / PV-J-167"
            className="uppercase"
          />
          <Button type="button" onClick={() => buscar(texto)} disabled={buscando}>
            {buscando ? <Spinner className="size-4" /> : <Search className="size-4" />}
            Buscar
          </Button>
          {historial && !verRetirados ? (
            <Button type="button" variant="outline" onClick={() => setVerRetirados(true)}>
              Lotes retirados
            </Button>
          ) : null}
        </div>
        {sugerencias.length > 0 && (
          <ul className="bg-popover border-border absolute right-24 left-0 z-20 mt-1 max-h-48 overflow-auto rounded-lg border shadow-lg">
            {sugerencias.map((s) => (
              <li key={s}>
                <button type="button" className="hover:bg-muted w-full px-3 py-2 text-left text-sm" onClick={() => buscar(s)}>
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {buscando ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : !historial || verRetirados ? (
        <LotesRetirados onElegir={buscar} />
      ) : !historial.encontrado || !r ? (
        <p className="text-muted-foreground py-12 text-center text-sm">{historial.message ?? "No hay registros para ese lote."}</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Dato titulo="Lote">{historial.lote}</Dato>
            <Dato titulo="Cliente / Proyecto">
              <p className="truncate" title={r.cliente}>
                {r.cliente}
              </p>
              {r.motivoSalida ? <MotivoSalida motivo={r.motivoSalida} /> : null}
              <p className="text-muted-foreground text-xs font-normal">{r.proyecto}</p>
            </Dato>
            <Dato titulo="Precio del lote" className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40">
              {dinero(r.precio_venta)}
            </Dato>
            <Dato titulo="Abono actual / Estado">
              {dinero(r.abono_actual)}
              <p className="text-muted-foreground text-xs font-normal">{r.estado}</p>
            </Dato>
            <Dato titulo="Asesores" className="col-span-2 border-indigo-200 bg-indigo-50 dark:border-indigo-900 dark:bg-indigo-950/40">
              {r.ventaCompartida && (
                <span className="mb-1 inline-block rounded bg-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900 uppercase">
                  Venta compartida
                </span>
              )}
              {r.asesores.length === 0 ? (
                <p className="text-muted-foreground text-xs font-normal">Sin asesores registrados</p>
              ) : (
                <ul className="space-y-0.5 text-xs font-normal">
                  {r.asesores.map((a) => (
                    <li key={`${a.slot}-${a.nombre}`}>
                      <span className="font-semibold">A{a.slot}:</span> {a.nombre}
                      {a.empresa && a.empresa !== "SIN EMPRESA" ? ` · ${a.empresa}` : ""}
                      {a.porcentaje > 0 ? ` · ${a.porcentaje}%` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </Dato>
            <Dato titulo="Comisión pagada (este cliente)" className="border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40">
              {dinero(r.totalPagadoHistorico)}
              <p className="text-muted-foreground text-xs font-normal">{r.periodos} período(s)</p>
            </Dato>
          </div>

          {r.ventasAnteriores.length > 0 && (
            <div className="border-status-bloqueado-border bg-status-bloqueado-bg/40 mb-4 rounded-lg border p-3">
              <p className="mb-1.5 text-xs font-bold">Este lote se vendió antes a otro cliente</p>
              <ul className="space-y-1.5 text-xs">
                {r.ventasAnteriores.map((v) => (
                  <li key={v.cliente} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <MotivoSalida motivo={v.motivo} />
                    <span className="font-semibold">{v.cliente}</span>
                    <span className="text-muted-foreground">
                      {v.desde === v.hasta ? v.desde : `${v.desde} – ${v.hasta}`} · {nombresAsesores(v.asesores)} · Abonó{" "}
                      {dinero(v.abono)} · Comisión pagada {dinero(v.pagado)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="border-border overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/60 text-muted-foreground">
                  <th className={cn(th, "text-left")}>Período</th>
                  <th className={cn(th, "text-left")}>Cliente</th>
                  <th className={cn(th, "text-left")}>Preliminar</th>
                  <th className={cn(th, "text-left")}>Estado</th>
                  <th className={cn(th, "text-right")}>Precio</th>
                  <th className={cn(th, "text-right")}>Abono</th>
                  <th className={cn(th, "text-right")}>Pagado período</th>
                  <th className={cn(th, "text-left")}>Asesores</th>
                  <th className={cn(th, "text-center")}>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {historial.historial.map((h) => (
                  <Fragment key={h.id}>
                    <tr className="border-border hover:bg-muted/40 border-t">
                      <td className={cn(td, "font-medium")}>{h.periodoLabel}</td>
                      <td className={cn(td, "max-w-[200px] text-xs")}>
                        <span className="block">{h.cliente || "—"}</span>
                        {h.motivoSalida ? <MotivoSalida motivo={h.motivoSalida} /> : null}
                      </td>
                      <td className={cn(td, "text-muted-foreground")}>{h.preliminar}</td>
                      <td className={td}>
                        <span className="bg-muted rounded px-2 py-0.5 text-xs font-semibold">{h.estado || "—"}</span>
                      </td>
                      <td className={cn(td, "text-right font-mono text-[13px]")}>{dinero(h.precio_venta)}</td>
                      <td className={cn(td, "text-right font-mono text-[13px]")}>{dinero(h.actual)}</td>
                      <td className={cn(td, "text-right font-mono text-[13px] font-semibold text-blue-700 dark:text-blue-400")}>
                        {dinero(h.totalPagadoPeriodo)}
                        {h.retenido > 0 ? (
                          <span className="block text-[11px] font-normal text-amber-700 dark:text-amber-400">
                            Retenido {dinero(h.retenido)}
                          </span>
                        ) : null}
                      </td>
                      <td className={cn(td, "max-w-[240px] text-xs")}>
                        {h.asesores.length === 0
                          ? "—"
                          : h.asesores.map((a) => `${a.nombre}${a.porcentaje ? ` (${a.porcentaje}%)` : ""}`).join(" · ")}
                      </td>
                      <td className={cn(td, "text-center")}>
                        <button
                          type="button"
                          className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                          onClick={() => setAbierto((a) => (a === h.id ? null : h.id))}
                        >
                          {abierto === h.id ? "Ocultar" : "Ver pagos"}
                        </button>
                      </td>
                    </tr>
                    {abierto === h.id && (
                      <tr className="bg-muted/30">
                        <td colSpan={9} className="px-3 py-3">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-muted-foreground uppercase">
                                <th className="py-1 text-left">Rol</th>
                                <th className="py-1 text-left">Nombre</th>
                                <th className="py-1 text-left">Emp.</th>
                                <th className="py-1 text-right">%</th>
                                <th className="py-1 text-right">Comisión</th>
                                <th className="py-1 text-right">Pagado mes</th>
                                <th className="py-1 text-right">Pago acumulado</th>
                                <th className="py-1 text-right">Saldo</th>
                              </tr>
                            </thead>
                            <tbody>
                              {h.pagos.length === 0 ? (
                                <tr>
                                  <td colSpan={8} className="text-muted-foreground py-2 text-center">
                                    Sin montos en este período
                                  </td>
                                </tr>
                              ) : (
                                h.pagos.map((p, i) => (
                                  <tr key={`${p.rol}-${i}`} className="border-border border-t">
                                    <td className="text-muted-foreground py-1.5">{p.rol}</td>
                                    <td className="py-1.5">{p.nombre}</td>
                                    <td className="text-muted-foreground py-1.5">{p.empresa}</td>
                                    <td className="py-1.5 text-right">{p.porcentaje ? `${p.porcentaje}%` : "—"}</td>
                                    <td className="py-1.5 text-right font-mono">{dinero(p.comision)}</td>
                                    <td className="py-1.5 text-right font-mono font-semibold text-blue-700 dark:text-blue-400">
                                      {dinero(p.pagado_mes)}
                                    </td>
                                    <td className="py-1.5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                      {dinero(p.pagado_acumulado)}
                                    </td>
                                    <td className="text-muted-foreground py-1.5 text-right font-mono">{dinero(p.saldo)}</td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

export function ReporteComisionesPagadas({ onVolver, anios }: { onVolver: () => void; anios: number[] }) {
  const toast = useToast()
  const [filtros, setFiltros] = useState(filtrosIniciales)
  const [datos, setDatos] = useState<ReporteLiquidado | null>(null)
  const [cargando, setCargando] = useState(false)
  const [pestana, setPestana] = useState<Pestana>("mes")
  const [historial, setHistorial] = useState<HistorialLote | null>(null)
  const [buscandoLote, setBuscandoLote] = useState(false)
  const [exportando, setExportando] = useState(false)
  // Lo que se buscó por última vez (los exportes usan eso, no los selects sin aplicar).
  const [aplicados, setAplicados] = useState(filtros)

  const cambiar = (campo: keyof typeof filtros) => (valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }))

  const buscar = useCallback(
    (f: typeof filtros) => {
      setCargando(true)
      obtenerReportePagado(f)
        .then((d) => {
          setDatos(d)
          setAplicados(f)
        })
        .catch((err) =>
          toast({
            variant: "error",
            title: "No se pudo cargar el reporte",
            description: err instanceof ComisionesApiError ? err.message : "Intenta de nuevo.",
          })
        )
        .finally(() => setCargando(false))
    },
    [toast]
  )

  useEffect(() => {
    buscar(filtrosIniciales())
  }, [buscar])

  const opcionesAnios = useMemo(() => {
    const actual = new Date().getFullYear()
    return Array.from(new Set([...(datos?.opciones.anios ?? []), ...anios, actual, actual - 1, actual - 2]))
      .sort((a, b) => b - a)
      .map(String)
  }, [datos?.opciones.anios, anios])

  const periodoTxt = useMemo(() => {
    const mes = (m: string) => MESES.find((x) => x.value === m)?.label ?? m
    const partes = [`Período: ${mes(aplicados.mesDesde)} ${aplicados.anioDesde} — ${mes(aplicados.mesHasta)} ${aplicados.anioHasta}`]
    if (aplicados.proyecto) partes.push(`Proyecto: ${aplicados.proyecto}`)
    if (aplicados.empresa) partes.push(`Empresa: ${aplicados.empresa}`)
    return partes.join(" | ")
  }, [aplicados])

  function buscarLote(lote: string) {
    setBuscandoLote(true)
    obtenerHistorialLote(lote)
      .then(setHistorial)
      .catch((err) =>
        toast({
          variant: "error",
          title: "No se pudo consultar el lote",
          description: err instanceof ComisionesApiError ? err.message : "Intenta de nuevo.",
        })
      )
      .finally(() => setBuscandoLote(false))
  }

  async function exportar(formato: "excel" | "pdf") {
    setExportando(true)
    try {
      if (pestana === "lote") {
        if (!historial?.encontrado) {
          toast({ variant: "error", title: "Sin historial", description: "Busca un lote con historial antes de exportar." })
          return
        }
        if (formato === "excel") await exportarHistorialLoteExcel(historial)
        else exportarHistorialLotePdf(historial)
        return
      }
      if (!datos || datos.kpis.totalPagado <= 0) {
        toast({ variant: "error", title: "Sin datos", description: "No hay pagos liquidados para exportar con estos filtros." })
        return
      }
      if (formato === "excel") await exportarReportePagadoExcel(datos, periodoTxt)
      else exportarReportePagadoPdf(datos, periodoTxt)
    } catch (e) {
      toast({ variant: "error", title: "No se pudo exportar", description: e instanceof Error ? e.message : "Intenta de nuevo." })
    } finally {
      setExportando(false)
    }
  }

  const k = datos?.kpis
  const valor = (texto: string) => (cargando || !k ? "…" : texto)

  return (
    <div className="h-full overflow-y-auto p-6.5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={onVolver} className="text-muted-foreground hover:text-foreground mb-1 inline-flex items-center gap-1.5 text-xs">
            <ArrowLeft className="size-3.5" /> Volver al dashboard
          </button>
          <h2 className="text-lg font-extrabold tracking-tight">Comisiones pagadas</h2>
          <p className="text-muted-foreground text-[13px]">Liquidado en cierres de mes, agrupado por período, proyecto y empresa</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onVolver}>
            <LayoutDashboard className="size-3.5" />
            Dashboard
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exportando}
            onClick={() => exportar("excel")}
            className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <FileSpreadsheet className="size-3.5" />
            Excel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exportando}
            onClick={() => exportar("pdf")}
            className="border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
          >
            <FileText className="size-3.5" />
            PDF
          </Button>
        </div>
      </div>

      <section className="bg-card border-border mb-5 rounded-lg border p-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <SelectField label="Mes desde" placeholder="Mes" opciones={MESES} value={filtros.mesDesde} onValueChange={cambiar("mesDesde")} />
          <SelectField label="Año desde" placeholder="Año" options={opcionesAnios} value={filtros.anioDesde} onValueChange={cambiar("anioDesde")} />
          <SelectField label="Mes hasta" placeholder="Mes" opciones={MESES} value={filtros.mesHasta} onValueChange={cambiar("mesHasta")} />
          <SelectField label="Año hasta" placeholder="Año" options={opcionesAnios} value={filtros.anioHasta} onValueChange={cambiar("anioHasta")} />
          <SelectField
            label="Proyecto"
            placeholder="Todos"
            opcionVacia="Todos"
            options={datos?.opciones.proyectos ?? []}
            value={filtros.proyecto}
            onValueChange={cambiar("proyecto")}
          />
          <SelectField
            label="Empresa"
            placeholder="Todas"
            opcionVacia="Todas"
            options={datos?.opciones.empresas ?? []}
            value={filtros.empresa}
            onValueChange={cambiar("empresa")}
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" onClick={() => buscar(filtros)} disabled={cargando}>
            {cargando ? <Spinner className="size-4" /> : <Search className="size-4" />}
            Buscar
          </Button>
          <Button type="button" variant="secondary" onClick={() => setFiltros(filtrosIniciales())}>
            Limpiar filtros
          </Button>
        </div>
      </section>

      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { titulo: "Total pagado", texto: dinero(k?.totalPagado), color: "text-blue-700 dark:text-blue-400" },
          { titulo: "Asesores IC / IG", texto: `${dinero(k?.asesoresIC)} / ${dinero(k?.asesoresIG)}`, color: "text-emerald-700 dark:text-emerald-400" },
          { titulo: "Inmobiliaria IC / IG", texto: `${dinero(k?.inmobiliariaIC)} / ${dinero(k?.inmobiliariaIG)}`, color: "text-violet-700 dark:text-violet-400" },
          { titulo: "Supervisor", texto: dinero(k?.supervisor), color: "text-amber-700 dark:text-amber-400" },
        ].map((x) => (
          <div key={x.titulo} className="bg-card border-border rounded-lg border p-4">
            <p className="text-muted-foreground text-xs font-medium">{x.titulo}</p>
            <p className={cn("mt-1 font-mono text-[16px] font-bold", x.color)}>{valor(x.texto)}</p>
          </div>
        ))}
      </div>
      <div className="mb-5 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { titulo: "Meses con cierre", n: k?.mesesConCierre },
          { titulo: "Proyectos", n: k?.proyectos },
          { titulo: "Empresas", n: k?.empresas },
          { titulo: "Lotes", n: k?.lotes },
        ].map((x) => (
          <div key={x.titulo} className="bg-card border-border flex items-center justify-between rounded-lg border px-4 py-3">
            <span className="text-muted-foreground text-xs font-medium">{x.titulo}</span>
            <span className="text-lg font-bold">{valor(String(x.n ?? 0))}</span>
          </div>
        ))}
      </div>

      <section className="bg-card border-border overflow-hidden rounded-lg border">
        <div className="border-border border-b p-3">
          <PillTabs tabs={PESTANAS} value={pestana} onChange={(id) => setPestana(id as Pestana)} />
        </div>
        {pestana === "lote" ? (
          <HistorialPorLote historial={historial} onBuscar={buscarLote} buscando={buscandoLote} />
        ) : cargando && !datos ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : (
          <div className={cn("p-2", cargando && "opacity-60")}>
            <TablaGrupos
              detallada={pestana !== "empresa"}
              filas={pestana === "mes" ? datos?.porMes ?? [] : pestana === "proyecto" ? datos?.porProyecto ?? [] : datos?.porEmpresa ?? []}
            />
          </div>
        )}
      </section>

      <p className="text-muted-foreground mt-4 text-xs">
        {pestana === "lote"
          ? "Historial por lote desde los cierres de mes (si el lote no tiene cierres, sus preliminares). “Pagado período” = lo que se pagó en ese cierre (si quedó PENDIENTE no se pagó: aparece como retenido); en el detalle, “Pagado mes” es el pago de ese mes, “Pago acumulado” la suma de los pagos de ese cliente hasta ese cierre y “Saldo” lo que falta."
          : "Fuente: cierres de mes. Se suman los montos por pagar liquidados en cada cierre; se excluyen lotes RETIRADO y PENDIENTE."}
      </p>
    </div>
  )
}
