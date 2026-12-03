"use client"

import { useEffect, useMemo, useState } from "react"
import { FileSpreadsheet } from "lucide-react"

import { BotonImprimir } from "@/components/shared/boton-imprimir"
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
  ReportesApiError,
  obtenerTiemposVenta,
  type VentaConTiempos,
} from "@/lib/api/reportes-api"

import { fecha, fechaHora } from "@/lib/tramites"
import {
  ETAPAS,
  descargarTiemposExcel,
  duracion,
  estadistica,
  masLentas,
  medir,
  porEtapa,
  porGrupo,
  type VentaMedida,
} from "@/lib/tiempos-venta"
import { cn } from "@/lib/utils"

import { GraficosTiemposVenta } from "./graficos-tiempos-venta"

// Por defecto desde el 1 de noviembre de 2026 (lo pidió el usuario: "desde noviembre").
const DESDE_INICIAL = "2026-11-01"
const TODOS = "todos"
const celda = "px-3 py-2.5 print:px-1.5! print:py-1!"
const claseFecha =
  "border-input bg-card focus:border-primary focus:ring-ring/15 h-9 rounded-md border px-3 text-sm outline-none focus:ring-3"

function Seccion({
  titulo,
  descripcion,
  children,
}: {
  titulo: string
  descripcion?: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-card border-border rounded-lg border p-5 print:break-inside-avoid print:rounded-none print:border-0 print:p-0">
      <h3 className="text-base font-bold tracking-tight">{titulo}</h3>
      {descripcion && (
        <p className="text-muted-foreground mt-0.5 text-[12px]">{descripcion}</p>
      )}
      <div className="mt-3 overflow-x-auto">{children}</div>
    </section>
  )
}

function Filtro({
  value,
  onChange,
  opciones,
  todos,
}: {
  value: string
  onChange: (v: string) => void
  opciones: string[]
  todos: string
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{todos}</SelectItem>
        {opciones.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const unicos = (valores: (string | null)[]) =>
  Array.from(new Set(valores.map((v) => v?.trim()).filter(Boolean) as string[])).sort(
    (a, b) => a.localeCompare(b)
  )

export function ReporteTiemposVenta() {
  const [datos, setDatos] = useState<VentaConTiempos[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [desde, setDesde] = useState(DESDE_INICIAL)
  const [hasta, setHasta] = useState("")
  const [proyecto, setProyecto] = useState(TODOS)
  const [asesor, setAsesor] = useState(TODOS)
  const [tipo, setTipo] = useState(TODOS)
  const [lugar, setLugar] = useState(TODOS)

  useEffect(() => {
    let cancelado = false
    setDatos(null)
    setError(null)
    obtenerTiemposVenta({ desde: desde || undefined, hasta: hasta || undefined })
      .then((d) => !cancelado && setDatos(d))
      .catch(
        (e) =>
          !cancelado &&
          setError(
            e instanceof ReportesApiError ? e.message : "No se pudo cargar el reporte."
          )
      )
    return () => {
      cancelado = true
    }
  }, [desde, hasta])

  const medidas = useMemo(
    () => (datos ?? []).map(medir).filter((v): v is VentaMedida => v !== null),
    [datos]
  )
  const proyectos = useMemo(() => unicos(medidas.map((v) => v.proyecto)), [medidas])
  const asesores = useMemo(() => unicos(medidas.map((v) => v.asesor)), [medidas])
  const tipos = useMemo(
    () => unicos(medidas.map((v) => v.tipo_financiamiento)),
    [medidas]
  )
  const lugares = useMemo(() => unicos(medidas.map((v) => v.lugar_venta)), [medidas])

  const visibles = useMemo(
    () =>
      medidas.filter(
        (v) =>
          (proyecto === TODOS || v.proyecto?.trim() === proyecto) &&
          (asesor === TODOS || v.asesor?.trim() === asesor) &&
          (tipo === TODOS || v.tipo_financiamiento?.trim() === tipo) &&
          (lugar === TODOS || v.lugar_venta?.trim() === lugar)
      ),
    [medidas, proyecto, asesor, tipo, lugar]
  )

  const total = useMemo(() => estadistica(visibles.map((v) => v.dias)), [visibles])
  const etapas = useMemo(() => porEtapa(visibles), [visibles])
  const porAsesor = useMemo(() => porGrupo(visibles, (v) => v.asesor), [visibles])
  const porProyecto = useMemo(() => porGrupo(visibles, (v) => v.proyecto), [visibles])
  const porTipo = useMemo(
    () => porGrupo(visibles, (v) => v.tipo_financiamiento),
    [visibles]
  )
  const porLugar = useMemo(() => porGrupo(visibles, (v) => v.lugar_venta), [visibles])
  const lentas = useMemo(() => masLentas(visibles, 15), [visibles])

  const filtrosAplicados = useMemo(() => {
    const lista: string[] = []
    if (desde) lista.push(`Desde: ${fecha(desde)}`)
    if (hasta) lista.push(`Hasta: ${fecha(hasta)}`)
    if (proyecto !== TODOS) lista.push(`Proyecto: ${proyecto}`)
    if (asesor !== TODOS) lista.push(`Asesor: ${asesor}`)
    if (tipo !== TODOS) lista.push(`Financiamiento: ${tipo}`)
    if (lugar !== TODOS) lista.push(`Lugar de venta: ${lugar}`)
    return lista
  }, [desde, hasta, proyecto, asesor, tipo, lugar])

  const cargando = datos === null && !error

  return (
    <div className="reporte-tiempos h-full overflow-y-auto p-6.5 print:overflow-visible! print:p-0!">
      <h1 className="mb-1 hidden text-[20px] font-extrabold tracking-tight print:block">
        Tiempos de venta
      </h1>
      <p className="text-muted-foreground mb-3 hidden text-[11px] print:block">
        {filtrosAplicados.join(" · ") || "Sin filtros"}
      </p>

      <div className="no-print mb-4 flex flex-wrap items-center gap-2.5 print:hidden">
        <input
          type="date"
          aria-label="Venta completada desde"
          value={desde}
          onChange={(e) => setDesde(e.target.value)}
          className={claseFecha}
        />
        <span className="text-muted-foreground text-xs">a</span>
        <input
          type="date"
          aria-label="Venta completada hasta"
          value={hasta}
          onChange={(e) => setHasta(e.target.value)}
          className={claseFecha}
        />
        <Filtro
          value={proyecto}
          onChange={setProyecto}
          opciones={proyectos}
          todos="Todos los proyectos"
        />
        <Filtro
          value={asesor}
          onChange={setAsesor}
          opciones={asesores}
          todos="Todos los asesores"
        />
        <Filtro
          value={tipo}
          onChange={setTipo}
          opciones={tipos}
          todos="Todos los financiamientos"
        />
        <Filtro
          value={lugar}
          onChange={setLugar}
          opciones={lugares}
          todos="Todos los lugares"
        />
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={visibles.length === 0}
            onClick={() => descargarTiemposExcel(visibles, filtrosAplicados)}
          >
            <FileSpreadsheet className="size-3.5" />
            Excel
          </Button>
          <BotonImprimir
            type="button"
            size="sm"
            selector=".reporte-tiempos"
            nombreArchivo="Tiempos de venta"
            horizontal
            disabled={visibles.length === 0}
          />
        </div>
      </div>

      {cargando ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : error ? (
        <EmptyState title="No se pudo cargar el reporte" description={error} dashed />
      ) : visibles.length === 0 ? (
        <EmptyState
          title="No hay ventas completadas en este rango"
          description="Prueba con otras fechas u otros filtros."
        />
      ) : (
        <div className="flex flex-col gap-4 print:gap-3">
          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4 print:grid-cols-4! print:gap-1.5!">
            <KpiCard
              label="Ventas completadas"
              value={total.ventas}
              className="print:p-1.5!"
            />
            <KpiCard
              label="Media"
              value={duracion(total.media)}
              className="print:p-1.5!"
            />
            <KpiCard
              label="Mediana"
              value={duracion(total.mediana)}
              trendLabel="La mitad de las ventas tarda esto o menos"
              className="print:p-1.5!"
            />
            <KpiCard
              label="La más lenta"
              value={duracion(total.maximo)}
              trendLabel={`La más rápida: ${duracion(total.minimo)}`}
              className="print:p-1.5!"
            />
          </div>
          <p className="text-muted-foreground -mt-2 text-[11.5px]">
            Se mide desde que se abre el proceso hasta que el pago queda aprobado (venta
            completa). Las fechas filtran por el día en que se completó la venta, igual
            que el reporte de ventas. No cuentan las ventas que vienen de un cambio de
            lote o una cesión, ni las que se pasaron de la intranet vieja con la misma
            hora de inicio y de fin (no tienen un tiempo real que medir).
          </p>

          <GraficosTiemposVenta ventas={visibles} />

          <Seccion
            titulo="Por etapa"
            descripcion="Cada etapa va hasta que se crea la siguiente, porque no se guarda la fecha en que se aprueba cada una."
          >
            <table className="w-full text-sm print:text-[11px]!">
              <thead>
                <tr className="border-border text-muted-foreground border-b text-left text-[11px] font-semibold uppercase">
                  <th className={celda}>Etapa</th>
                  <th className={cn(celda, "text-right")}>Media</th>
                  <th className={cn(celda, "text-right")}>Mediana</th>
                  <th className={cn(celda, "text-right")}>Máximo</th>
                </tr>
              </thead>
              <tbody>
                {ETAPAS.map((e) => (
                  <tr key={e.id} className="border-border border-b last:border-b-0">
                    <td className={celda}>
                      <div className="font-semibold">{e.nombre}</div>
                      <div className="text-muted-foreground text-[11px]">
                        {e.descripcion}
                      </div>
                    </td>
                    <td className={cn(celda, "text-right font-mono whitespace-nowrap")}>
                      {duracion(etapas[e.id].media)}
                    </td>
                    <td className={cn(celda, "text-right font-mono whitespace-nowrap")}>
                      {duracion(etapas[e.id].mediana)}
                    </td>
                    <td className={cn(celda, "text-right font-mono whitespace-nowrap")}>
                      {duracion(etapas[e.id].maximo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Seccion>

          <Seccion
            titulo={`Las ${lentas.length} ventas que más se tardaron`}
            descripcion="De la más lenta a la más rápida."
          >
            <table className="w-full text-sm print:text-[10.5px]!">
              <thead>
                <tr className="border-border text-muted-foreground border-b text-left text-[11px] font-semibold whitespace-nowrap uppercase">
                  <th className={celda}>Lote</th>
                  <th className={celda}>Cliente</th>
                  <th className={celda}>Asesor</th>
                  <th className={celda}>Abierto</th>
                  <th className={celda}>Venta completa</th>
                  <th className={cn(celda, "text-right")}>Total</th>
                  {ETAPAS.map((e) => (
                    <th key={e.id} className={cn(celda, "text-right")}>
                      {e.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lentas.map((v) => (
                  <tr key={v.id} className="border-border border-b last:border-b-0">
                    <td className={cn(celda, "font-mono whitespace-nowrap")}>
                      {v.lote ?? "—"}
                      {v.proyecto && (
                        <div className="text-muted-foreground font-sans text-[11px]">
                          {v.proyecto}
                        </div>
                      )}
                    </td>
                    <td className={celda}>{v.cliente ?? "—"}</td>
                    <td className={celda}>{v.asesor ?? "—"}</td>
                    <td className={cn(celda, "whitespace-nowrap")}>
                      {fechaHora(v.creado_at)}
                    </td>
                    <td className={cn(celda, "whitespace-nowrap")}>
                      {fechaHora(v.venta_at)}
                    </td>
                    <td
                      className={cn(
                        celda,
                        "text-right font-mono font-bold whitespace-nowrap"
                      )}
                    >
                      {duracion(v.dias)}
                    </td>
                    {ETAPAS.map((e) => (
                      <td
                        key={e.id}
                        className={cn(celda, "text-right font-mono whitespace-nowrap")}
                      >
                        {duracion(v.etapas[e.id])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Seccion>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 print:grid-cols-2">
            {[
              { titulo: "Por tipo de financiamiento", columna: "Tipo", filas: porTipo },
              { titulo: "Por lugar de venta", columna: "Lugar", filas: porLugar },
              { titulo: "Por asesor", columna: "Asesor", filas: porAsesor },
              { titulo: "Por proyecto", columna: "Proyecto", filas: porProyecto },
            ].map((bloque) => (
              <Seccion key={bloque.titulo} titulo={bloque.titulo}>
                <table className="w-full text-sm print:text-[10.5px]!">
                  <thead>
                    <tr className="border-border text-muted-foreground border-b text-left text-[11px] font-semibold uppercase">
                      <th className={celda}>{bloque.columna}</th>
                      <th className={cn(celda, "text-right")}>Ventas</th>
                      <th className={cn(celda, "text-right")}>Media</th>
                      <th className={cn(celda, "text-right")}>Mediana</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bloque.filas.map((g) => (
                      <tr
                        key={g.grupo}
                        className="border-border border-b last:border-b-0"
                      >
                        <td className={celda}>{g.grupo}</td>
                        <td className={cn(celda, "text-right font-mono")}>{g.ventas}</td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {duracion(g.media)}
                        </td>
                        <td
                          className={cn(celda, "text-right font-mono whitespace-nowrap")}
                        >
                          {duracion(g.mediana)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Seccion>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
