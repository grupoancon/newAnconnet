"use client"

import { Fragment, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, FileSpreadsheet } from "lucide-react"

import { BotonImprimir } from "@/components/shared/boton-imprimir"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { KpiCard } from "@/components/shared/kpi-card"
import { Spinner } from "@/components/shared/spinner"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  TIPOS_TRAMITE,
  TramitesApiError,
  tramitesApi,
  type TramiteReporte,
} from "@/lib/api/tramites-api"
import { ESTADO_TRAMITE, NOMBRE_TIPO, dinero, fecha } from "@/lib/tramites"
import {
  cuentaEnTotales,
  descargarTramitesExcel,
  destino,
  esRetiro,
  montoPrincipal,
  multasYGastos,
  nombreMes,
  resumenPorMes,
  totales,
} from "@/lib/tramites-reporte"
import { fechaLocal } from "@/lib/fecha-local"
import { cn } from "@/lib/utils"

const TODOS = "todos"

// "retiros" junta desistimiento e incumplimiento.
const OPCIONES_TIPO = [
  { value: TODOS, label: "Todos los tipos" },
  { value: "retiros", label: "Retiros (todos)" },
  ...TIPOS_TRAMITE.map((t) => ({ value: t.value, label: t.label })),
]

const OPCIONES_ESTADO = [
  { value: TODOS, label: "Todos los estados" },
  { value: "vigentes", label: "Sin anulados ni rechazados" },
  ...Object.entries(ESTADO_TRAMITE).map(([value, e]) => ({ value, label: e.texto })),
]

const celda = "px-3 py-2.5 print:px-1.5! print:py-1!"
const claseFecha =
  "border-input bg-card focus:border-primary focus:ring-ring/15 h-9 rounded-md border px-3 text-sm outline-none focus:ring-3"

function Filtro({
  value,
  onChange,
  opciones,
  className,
}: {
  value: string
  onChange: (v: string) => void
  opciones: { value: string; label: string }[]
  className?: string
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn("w-52", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opciones.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function ReporteTramitesContent() {
  const [filas, setFilas] = useState<TramiteReporte[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [desde, setDesde] = useState("")
  const [hasta, setHasta] = useState("")
  const [tipo, setTipo] = useState(TODOS)
  const [estado, setEstado] = useState(TODOS)
  const [proyecto, setProyecto] = useState(TODOS)

  useEffect(() => {
    let cancelado = false
    setFilas(null)
    setError(null)
    tramitesApi
      .reporte({ desde: desde || undefined, hasta: hasta || undefined })
      .then((d) => !cancelado && setFilas(d))
      .catch(
        (e) =>
          !cancelado &&
          setError(e instanceof TramitesApiError ? e.message : "Intenta de nuevo.")
      )
    return () => {
      cancelado = true
    }
  }, [desde, hasta])

  const proyectos = useMemo(
    () =>
      Array.from(
        new Set((filas ?? []).map((f) => f.proyecto?.trim()).filter(Boolean) as string[])
      ).sort((a, b) => a.localeCompare(b)),
    [filas]
  )

  const visibles = useMemo(
    () =>
      (filas ?? []).filter((f) => {
        if (tipo === "retiros" ? !esRetiro(f.tipo) : tipo !== TODOS && f.tipo !== tipo)
          return false
        if (
          estado === "vigentes"
            ? !cuentaEnTotales(f)
            : estado !== TODOS && f.estado !== estado
        )
          return false
        if (proyecto !== TODOS && (f.proyecto?.trim() ?? "") !== proyecto) return false
        return true
      }),
    [filas, tipo, estado, proyecto]
  )

  const t = useMemo(() => totales(visibles), [visibles])
  const meses = useMemo(() => resumenPorMes(visibles), [visibles])

  const hayFiltros =
    desde !== "" ||
    hasta !== "" ||
    tipo !== TODOS ||
    estado !== TODOS ||
    proyecto !== TODOS

  // Texto de los filtros aplicados (Excel y encabezado de impresión).
  const filtrosAplicados = useMemo(() => {
    const lista: string[] = []
    if (desde || hasta)
      lista.push(`Fechas: ${desde ? fecha(desde) : "…"} a ${hasta ? fecha(hasta) : "…"}`)
    if (tipo !== TODOS)
      lista.push(`Tipo: ${OPCIONES_TIPO.find((o) => o.value === tipo)?.label}`)
    if (estado !== TODOS)
      lista.push(`Estado: ${OPCIONES_ESTADO.find((o) => o.value === estado)?.label}`)
    if (proyecto !== TODOS) lista.push(`Proyecto: ${proyecto}`)
    return lista
  }, [desde, hasta, tipo, estado, proyecto])

  function limpiar() {
    setDesde("")
    setHasta("")
    setTipo(TODOS)
    setEstado(TODOS)
    setProyecto(TODOS)
  }

  const cargando = filas === null && !error

  return (
    <div className="flex h-full flex-col">
      <div className="no-print print:hidden">
        <DashboardTopbar />
      </div>

      <div className="reporte-tramites flex-1 overflow-y-auto p-6.5 print:overflow-visible! print:p-0!">
        <div className="mb-4.5 flex flex-wrap items-start justify-between gap-3 print:mb-2!">
          <div className="flex items-start gap-3">
            <Button
              asChild
              variant="outline"
              size="icon-lg"
              className="no-print print:hidden"
              aria-label="Volver a trámites"
            >
              <Link href="/gestion/tramites">
                <ArrowLeft />
              </Link>
            </Button>
            <div>
              <div className="text-muted-foreground mb-1.5 text-[11px] font-semibold print:hidden">
                Gestión · Trámites del lote
              </div>
              <h1 className="text-[23px] font-extrabold tracking-tight print:text-[20px]">
                Reporte de trámites del lote
              </h1>
              <p className="text-muted-foreground hidden text-[11px] print:block">
                {filtrosAplicados.join(" · ") || "Sin filtros"}
              </p>
            </div>
          </div>
          <div className="no-print flex gap-2 print:hidden">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={visibles.length === 0}
              onClick={() => descargarTramitesExcel(visibles, filtrosAplicados)}
            >
              <FileSpreadsheet className="size-3.5" />
              Excel
            </Button>
            <BotonImprimir
              type="button"
              size="sm"
              selector=".reporte-tramites"
              nombreArchivo="Reporte de trámites"
              horizontal
              disabled={visibles.length === 0}
            />
          </div>
        </div>

        <div className="no-print mb-4 flex flex-wrap items-center gap-2.5 print:hidden">
          <input
            type="date"
            aria-label="Desde"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className={claseFecha}
          />
          <span className="text-muted-foreground text-xs">a</span>
          <input
            type="date"
            aria-label="Hasta"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className={claseFecha}
          />
          <Filtro value={tipo} onChange={setTipo} opciones={OPCIONES_TIPO} />
          <Filtro value={estado} onChange={setEstado} opciones={OPCIONES_ESTADO} />
          <Filtro
            value={proyecto}
            onChange={setProyecto}
            opciones={[
              { value: TODOS, label: "Todos los proyectos" },
              ...proyectos.map((p) => ({ value: p, label: p })),
            ]}
          />
          {hayFiltros && (
            <button
              type="button"
              onClick={limpiar}
              className="text-primary text-xs font-semibold hover:underline"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        {cargando ? (
          <div className="flex items-center justify-center py-16">
            <Spinner />
          </div>
        ) : error ? (
          <EmptyState title="No se pudo cargar el reporte" description={error} dashed />
        ) : visibles.length === 0 ? (
          <EmptyState
            title="No hay trámites con estos filtros"
            description="Prueba cambiando las fechas, el tipo, el estado o el proyecto."
          />
        ) : (
          <>
            <div className="mb-2 grid grid-cols-2 gap-3.5 md:grid-cols-4 print:grid-cols-4! print:gap-1.5!">
              <KpiCard
                label="Trámites"
                value={t.tramites}
                trendLabel={`${t.retiros} retiros · ${t.cambios} cambios · ${t.cesiones} cesiones`}
                className="print:p-1.5!"
              />
              <KpiCard
                label="Devolución total (retiros)"
                value={dinero(t.devolucion)}
                trendLabel={`Devuelto ${dinero(t.devuelto)}`}
                className="print:p-1.5!"
              />
              <KpiCard
                label="Por devolver"
                value={dinero(t.porDevolver)}
                accentClassName={
                  t.porDevolver > 0 ? "border-l-status-reservado" : undefined
                }
                className="print:p-1.5!"
              />
              <KpiCard
                label="Multas y gastos (retiros)"
                value={dinero(t.multasYGastos)}
                trendLabel={`Abono traspasado ${dinero(t.abonoTraspasado)}`}
                className="print:p-1.5!"
              />
            </div>
            <p className="text-muted-foreground mb-5 text-[11.5px] print:mb-2">
              Los montos no suman los trámites anulados ni rechazados. «Abono traspasado»
              es lo que pasó a un proceso nuevo en cambios de lote y cesiones.
            </p>

            <h2 className="mb-2 text-base font-bold">Resumen por mes</h2>
            <div className="border-border bg-card mb-6 overflow-x-auto rounded-lg border print:mb-3 print:break-inside-avoid print:rounded-none! print:border-0!">
              <table className="w-full text-sm print:text-[11px]!">
                <thead>
                  <tr className="border-border text-muted-foreground border-b text-left text-[11px] font-semibold whitespace-nowrap uppercase">
                    <th className={celda}>Mes</th>
                    <th className={celda}>Proyecto</th>
                    <th className={cn(celda, "text-right")}>Retiros</th>
                    <th className={cn(celda, "text-right")}>Cambios de lote</th>
                    <th className={cn(celda, "text-right")}>Cesiones</th>
                    <th className={cn(celda, "text-right")}>Total</th>
                    <th className={cn(celda, "text-right")}>Devolución</th>
                    <th className={cn(celda, "text-right")}>Multas y gastos</th>
                    <th className={cn(celda, "text-right")}>Abono traspasado</th>
                  </tr>
                </thead>
                <tbody>
                  {meses.map((g) => (
                    <Fragment key={g.mes}>
                      {g.filas.map((f, i) => (
                        <tr key={f.proyecto} className="border-border border-b">
                          <td className={cn(celda, "font-semibold whitespace-nowrap")}>
                            {i === 0 ? nombreMes(g.mes) : ""}
                          </td>
                          <td className={celda}>{f.proyecto}</td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {f.retiros}
                          </td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {f.cambios}
                          </td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {f.cesiones}
                          </td>
                          <td className={cn(celda, "text-right font-mono")}>{f.total}</td>
                          <td
                            className={cn(
                              celda,
                              "text-right font-mono whitespace-nowrap"
                            )}
                          >
                            {dinero(f.devolucion)}
                          </td>
                          <td
                            className={cn(
                              celda,
                              "text-right font-mono whitespace-nowrap"
                            )}
                          >
                            {dinero(f.multasYGastos)}
                          </td>
                          <td
                            className={cn(
                              celda,
                              "text-right font-mono whitespace-nowrap"
                            )}
                          >
                            {dinero(f.abonoTraspasado)}
                          </td>
                        </tr>
                      ))}
                      {g.filas.length > 1 && (
                        <tr className="border-border bg-muted/40 border-b font-bold">
                          <td className={celda} />
                          <td className={celda}>Total {nombreMes(g.mes)}</td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {g.total.retiros}
                          </td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {g.total.cambios}
                          </td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {g.total.cesiones}
                          </td>
                          <td className={cn(celda, "text-right font-mono")}>
                            {g.total.total}
                          </td>
                          <td
                            className={cn(
                              celda,
                              "text-right font-mono whitespace-nowrap"
                            )}
                          >
                            {dinero(g.total.devolucion)}
                          </td>
                          <td
                            className={cn(
                              celda,
                              "text-right font-mono whitespace-nowrap"
                            )}
                          >
                            {dinero(g.total.multasYGastos)}
                          </td>
                          <td
                            className={cn(
                              celda,
                              "text-right font-mono whitespace-nowrap"
                            )}
                          >
                            {dinero(g.total.abonoTraspasado)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            <h2 className="mb-2 text-base font-bold print:break-before-page">
              Listado ({visibles.length})
            </h2>
            <div className="border-border bg-card overflow-x-auto rounded-lg border print:rounded-none! print:border-0!">
              <table className="w-full text-sm print:text-[10.5px]!">
                <thead>
                  <tr className="border-border text-muted-foreground border-b text-left text-[11px] font-semibold whitespace-nowrap uppercase">
                    <th className={celda}>Fecha</th>
                    <th className={celda}>Tipo</th>
                    <th className={celda}>Lote</th>
                    <th className={celda}>Cliente</th>
                    <th className={celda}>Lote nuevo / titular</th>
                    <th className={celda}>Estado</th>
                    <th className={cn(celda, "text-right")}>Precio</th>
                    <th className={cn(celda, "text-right")}>Abonado</th>
                    <th className={cn(celda, "text-right")}>Multas y gastos</th>
                    <th className={cn(celda, "text-right")}>Devolución / abono</th>
                    <th className={cn(celda, "text-right")}>Devuelto</th>
                    <th className={celda}>Ejecutado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((f) => {
                    const est = ESTADO_TRAMITE[f.estado]
                    const retiro = esRetiro(f.tipo)
                    return (
                      <tr
                        key={f.id}
                        className={cn(
                          "border-border border-b last:border-b-0",
                          !cuentaEnTotales(f) && "text-muted-foreground"
                        )}
                      >
                        <td className={cn(celda, "whitespace-nowrap")}>
                          {fecha(fechaLocal(f.created_at))}
                        </td>
                        <td className={cn(celda, "whitespace-nowrap")}>
                          {NOMBRE_TIPO[f.tipo]}
                        </td>
                        <td className={cn(celda, "font-mono whitespace-nowrap")}>
                          <Link
                            href={`/gestion/tramites/${f.id}`}
                            className="text-primary font-semibold hover:underline print:text-inherit"
                          >
                            {f.lote}
                          </Link>
                          {f.proyecto && (
                            <div className="text-muted-foreground font-sans text-[11px]">
                              {f.proyecto}
                            </div>
                          )}
                        </td>
                        <td className={celda}>{f.cliente ?? "—"}</td>
                        <td className={celda}>{destino(f) || "—"}</td>
                        <td className={celda}>
                          <span
                            className={cn(
                              "inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap print:bg-transparent! print:px-0!",
                              est.clase
                            )}
                          >
                            {est.texto}
                          </span>
                        </td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {dinero(f.precio_venta)}
                        </td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {dinero(f.total_abonado)}
                        </td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {retiro ? dinero(multasYGastos(f)) : "—"}
                        </td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {dinero(montoPrincipal(f))}
                        </td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {retiro ? (
                            <>
                              {dinero(f.devuelto)}
                              {f.cuotas > 0 && (
                                <div className="text-muted-foreground font-sans text-[11px]">
                                  {f.cuotasDevueltas}/{f.cuotas} cuotas
                                </div>
                              )}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className={cn(celda, "whitespace-nowrap")}>
                          {f.ejecutado_at ? fecha(fechaLocal(f.ejecutado_at)) : "—"}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
