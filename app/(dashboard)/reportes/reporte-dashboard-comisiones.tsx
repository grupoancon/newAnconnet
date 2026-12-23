"use client"

// Reporte "Dashboard de comisiones" de /reportes (antes ventas/comisiones/dashboard en la
// intranet vieja): lo liquidado en los cierres del año (asesores, inmobiliaria IC/IG y
// supervisor) y el resumen de las ventas del año (tipo, dato y lugar de venta).
// Gráficos en SVG hecho a mano, como el resto de reportes: sin librerías de gráficos.

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { FileSpreadsheet, FileText, RefreshCw } from "lucide-react"

import { BotonImprimir } from "@/components/shared/boton-imprimir"
import { SelectField } from "@/components/shared/select-field"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  ComisionesApiError,
  obtenerDashboardComisiones,
  type DashboardComisiones,
  type ResumenVentasItem,
} from "@/lib/api/comisiones-api"
import { dinero } from "@/lib/comisiones-calculos"
import { exportarDashboardExcel } from "@/lib/comisiones-reportes/comisiones-pagadas-export"
import { cn } from "@/lib/utils"

import { ReporteComisionesPagadas } from "./reporte-comisiones-pagadas"

// Paleta categórica (la misma de los gráficos de Tiempos de venta), por variable CSS
// para el modo claro/oscuro.
const ESTILOS = `
.dash-com {
  --s1: #2a78d6; --s2: #1baf7a; --s3: #6250d6; --s4: #e87ba4; --s5: #eda100;
  --s6: #eb6834; --s7: #14a3b8; --s8: #8a5a2b; --s9: #a3a7ae;
}
.dark .dash-com {
  --s1: #3987e5; --s2: #199e70; --s3: #9085e9; --s4: #d55181; --s5: #c98500;
  --s6: #d95926; --s7: #1fb6cc; --s8: #b07a45; --s9: #6b7280;
}
`
const COLORES = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `var(--s${n})`)

const cantidad = (n: number) => new Intl.NumberFormat("es-EC").format(n)
const pct = (parte: number, total: number) => (total > 0 ? `${((parte / total) * 100).toFixed(1)}%` : "0%")
const corto = (n: number) =>
  Math.abs(n) >= 1000 ? `$${new Intl.NumberFormat("es-EC", { maximumFractionDigits: 0 }).format(n / 1000)}k` : `$${Math.round(n)}`

function aniosPorDefecto(): number[] {
  const actual = new Date().getFullYear()
  return [actual, actual - 1, actual - 2]
}

// ───────────────────────────────────────────────────────────── piezas comunes

function useTooltip() {
  const contenedor = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; lineas: string[] } | null>(null)
  const mostrar = (e: React.MouseEvent, lineas: string[]) => {
    const caja = contenedor.current?.getBoundingClientRect()
    if (caja) setTip({ x: e.clientX - caja.left, y: e.clientY - caja.top, lineas })
  }
  const globo = tip ? (
    <div
      className="bg-foreground text-background pointer-events-none absolute z-10 max-w-[260px] rounded-md px-2.5 py-1.5 text-[12px] shadow-md"
      style={{ left: tip.x + 12, top: tip.y + 12 }}
    >
      {tip.lineas.map((l, i) => (
        <div key={i} className={i === 0 ? "font-semibold" : undefined}>
          {l}
        </div>
      ))}
    </div>
  ) : null
  return { contenedor, mostrar, ocultar: () => setTip(null), globo }
}

function Tarjeta({
  titulo,
  subtitulo,
  children,
  className,
}: {
  titulo: string
  subtitulo?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("bg-card border-border rounded-lg border p-5 print:break-inside-avoid", className)}>
      <h3 className="text-[14px] font-bold">{titulo}</h3>
      {subtitulo ? <p className="text-muted-foreground mb-3 text-[12px]">{subtitulo}</p> : null}
      {children}
    </section>
  )
}

function Vacio({ texto }: { texto: string }) {
  return <div className="text-muted-foreground flex h-40 items-center justify-center text-sm">{texto}</div>
}

function Kpi({
  titulo,
  valor,
  nota,
  color,
}: {
  titulo: string
  valor: string
  nota?: string
  color: string
}) {
  return (
    <div className="bg-card border-border rounded-lg border border-t-[3px] p-4" style={{ borderTopColor: color }}>
      <p className="text-muted-foreground text-[12px] font-medium">{titulo}</p>
      <p className="mt-1 font-mono text-[16px] font-bold" style={{ color }}>
        {valor}
      </p>
      {nota ? <p className="text-muted-foreground mt-1 text-[10.5px]">{nota}</p> : null}
    </div>
  )
}

/** Lista con barra: etiqueta, cantidad · monto (%), como en la intranet vieja. */
function ListaResumen({ items, maximo = 8 }: { items: ResumenVentasItem[]; maximo?: number }) {
  const mayor = Math.max(1, ...items.map((i) => i.cantidad))
  const total = items.reduce((s, i) => s + i.cantidad, 0)
  return (
    <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
      {items.slice(0, maximo).map((it) => (
        <li key={it.clave}>
          <div className="mb-0.5 flex justify-between gap-2 text-[12px]">
            <span className="text-muted-foreground truncate font-medium" title={it.etiqueta}>
              {it.etiqueta}
            </span>
            <span className="shrink-0 text-right font-semibold">
              {it.cantidad} · {dinero(it.monto)}
              <span className="text-muted-foreground ml-1 font-normal">({pct(it.cantidad, total)})</span>
            </span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.max(4, (it.cantidad / mayor) * 100)}%`, background: "var(--s1)" }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Lista con barra de montos (distribución / proyectos). */
function ListaMontos({ items }: { items: { nombre: string; valor: number; color?: string }[] }) {
  const mayor = Math.max(1, ...items.map((i) => i.valor))
  const total = items.reduce((s, i) => s + i.valor, 0)
  return (
    <ul className="w-full flex-1 space-y-2">
      {items.map((it, i) => (
        <li key={it.nombre}>
          <div className="mb-0.5 flex justify-between gap-2 text-[12px]">
            <span className="text-muted-foreground truncate font-medium">{it.nombre}</span>
            <span className="shrink-0 font-semibold">
              {dinero(it.valor)}
              <span className="text-muted-foreground ml-1 font-normal">({pct(it.valor, total)})</span>
            </span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(4, (it.valor / mayor) * 100)}%`,
                background: it.color ?? COLORES[i % COLORES.length],
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

// ───────────────────────────────────────────────────────────── gráficos SVG

function Dona({
  datos,
  centro,
  formato,
  tamano = 176,
}: {
  datos: { nombre: string; valor: number }[]
  centro?: string
  formato: (n: number) => string
  tamano?: number
}) {
  const { contenedor, mostrar, ocultar, globo } = useTooltip()
  const total = datos.reduce((s, d) => s + d.valor, 0)
  const r = 42
  const c = 2 * Math.PI * r
  let acumulado = 0
  return (
    <div ref={contenedor} className="relative mx-auto" style={{ width: tamano, height: tamano }}>
      <svg viewBox="0 0 100 100" width={tamano} height={tamano} role="img" aria-label="Gráfico de dona">
        <circle cx={50} cy={50} r={r} fill="none" stroke="var(--muted)" strokeWidth={12} />
        {total > 0 &&
          datos.map((d, i) => {
            const largo = (d.valor / total) * c
            const segmento = (
              <circle
                key={d.nombre}
                cx={50}
                cy={50}
                r={r}
                fill="none"
                stroke={COLORES[i % COLORES.length]}
                strokeWidth={12}
                strokeDasharray={`${Math.max(0, largo - 0.6)} ${c}`}
                strokeDashoffset={-acumulado}
                transform="rotate(-90 50 50)"
                onMouseMove={(e) => mostrar(e, [d.nombre, `${formato(d.valor)} (${pct(d.valor, total)})`])}
                onMouseLeave={ocultar}
              />
            )
            acumulado += largo
            return segmento
          })}
        {centro ? (
          <text x={50} y={50} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700} fill="var(--foreground)">
            {centro}
          </text>
        ) : null}
      </svg>
      {globo}
    </div>
  )
}

function Leyenda({ nombres }: { nombres: string[] }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11.5px]">
      {nombres.map((n, i) => (
        <span key={n} className="text-muted-foreground inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: COLORES[i % COLORES.length] }} />
          {n}
        </span>
      ))}
    </div>
  )
}

/** Barras horizontales (cantidad) con la etiqueta a la izquierda. */
function BarrasHorizontales({ datos }: { datos: { nombre: string; valor: number }[] }) {
  const { contenedor, mostrar, ocultar, globo } = useTooltip()
  const ancho = 360
  const izq = 118
  const fila = 20
  const alto = datos.length * fila + 20
  const mayor = Math.max(1, ...datos.map((d) => d.valor))
  const escala = (v: number) => (v / mayor) * (ancho - izq - 30)
  return (
    <div ref={contenedor} className="relative">
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full" role="img" aria-label="Gráfico de barras">
        {datos.map((d, i) => (
          <g key={d.nombre} onMouseMove={(e) => mostrar(e, [d.nombre, `${cantidad(d.valor)} ventas`])} onMouseLeave={ocultar}>
            <text x={izq - 6} y={i * fila + 13} textAnchor="end" fontSize={9.5} fill="var(--muted-foreground)">
              {d.nombre.length > 22 ? `${d.nombre.slice(0, 21)}…` : d.nombre}
            </text>
            <rect x={izq} y={i * fila + 4} width={Math.max(2, escala(d.valor))} height={fila - 8} rx={2} fill="var(--s7)" />
            <text x={izq + escala(d.valor) + 4} y={i * fila + 13} fontSize={9.5} fill="var(--foreground)">
              {d.valor}
            </text>
          </g>
        ))}
      </svg>
      {globo}
    </div>
  )
}

type Serie = { nombre: string; valores: number[] }

/** Barras verticales; con varias series se apilan. */
function BarrasVerticales({
  etiquetas,
  series,
  formato,
  formatoEje,
  alto = 260,
  abreviar = true,
}: {
  etiquetas: string[]
  series: Serie[]
  formato: (n: number) => string
  formatoEje: (n: number) => string
  alto?: number
  /** Etiquetas del eje en 3 letras (meses). */
  abreviar?: boolean
}) {
  const { contenedor, mostrar, ocultar, globo } = useTooltip()
  const ancho = 760
  const izq = 56
  const abajo = 26
  const arriba = 10
  const totales = etiquetas.map((_, i) => series.reduce((s, se) => s + (se.valores[i] ?? 0), 0))
  const mayor = Math.max(1, ...totales)
  const util = alto - abajo - arriba
  const paso = (ancho - izq) / Math.max(1, etiquetas.length)
  const barra = Math.min(46, paso * 0.6)
  const marcas = [0, 0.25, 0.5, 0.75, 1]
  return (
    <div ref={contenedor} className="relative">
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full" role="img" aria-label="Gráfico de barras">
        {marcas.map((m) => {
          const y = arriba + util - m * util
          return (
            <g key={m}>
              <line x1={izq} x2={ancho} y1={y} y2={y} stroke="var(--border)" strokeDasharray={m ? "3 3" : undefined} />
              <text x={izq - 6} y={y + 3} textAnchor="end" fontSize={9.5} fill="var(--muted-foreground)">
                {formatoEje(mayor * m)}
              </text>
            </g>
          )
        })}
        {etiquetas.map((et, i) => {
          const x = izq + i * paso + (paso - barra) / 2
          let base = arriba + util
          return (
            <g
              key={et}
              onMouseMove={(e) =>
                mostrar(e, [
                  et,
                  ...series.filter((s) => (s.valores[i] ?? 0) > 0).map((s) => `${s.nombre}: ${formato(s.valores[i] ?? 0)}`),
                  ...(series.length > 1 ? [`Total: ${formato(totales[i] ?? 0)}`] : []),
                ])
              }
              onMouseLeave={ocultar}
            >
              {series.map((s, j) => {
                const h = ((s.valores[i] ?? 0) / mayor) * util
                base -= h
                return <rect key={s.nombre} x={x} y={base} width={barra} height={Math.max(0, h)} fill={series.length > 1 ? COLORES[j % COLORES.length] : "var(--s7)"} />
              })}
              <rect x={izq + i * paso} y={arriba} width={paso} height={util} fill="transparent" />
              <text x={izq + i * paso + paso / 2} y={alto - 8} textAnchor="middle" fontSize={9.5} fill="var(--muted-foreground)">
                {abreviar ? et.slice(0, 3) : et.length > 22 ? `${et.slice(0, 21)}…` : et}
              </text>
            </g>
          )
        })}
      </svg>
      {globo}
    </div>
  )
}

/** Áreas apiladas por mes (evolución de lo liquidado). */
function AreasApiladas({ etiquetas, series }: { etiquetas: string[]; series: Serie[] }) {
  const { contenedor, mostrar, ocultar, globo } = useTooltip()
  const ancho = 760
  const alto = 280
  const izq = 60
  const der = 12
  const abajo = 26
  const arriba = 10
  const util = alto - abajo - arriba
  const totales = etiquetas.map((_, i) => series.reduce((s, se) => s + (se.valores[i] ?? 0), 0))
  const mayor = Math.max(1, ...totales)
  const x = (i: number) => (etiquetas.length <= 1 ? izq + (ancho - izq - der) / 2 : izq + (i / (etiquetas.length - 1)) * (ancho - izq - der))
  const y = (v: number) => arriba + util - (v / mayor) * util
  const acumulados = series.map((_, j) => etiquetas.map((__, i) => series.slice(0, j + 1).reduce((s, se) => s + (se.valores[i] ?? 0), 0)))
  return (
    <div ref={contenedor} className="relative">
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full" role="img" aria-label="Gráfico de áreas">
        {[0, 0.25, 0.5, 0.75, 1].map((m) => (
          <g key={m}>
            <line x1={izq} x2={ancho - der} y1={y(mayor * m)} y2={y(mayor * m)} stroke="var(--border)" strokeDasharray={m ? "3 3" : undefined} />
            <text x={izq - 6} y={y(mayor * m) + 3} textAnchor="end" fontSize={9.5} fill="var(--muted-foreground)">
              {corto(mayor * m)}
            </text>
          </g>
        ))}
        {series
          .map((s, j) => {
            const superior = acumulados[j]!
            const inferior = j === 0 ? etiquetas.map(() => 0) : acumulados[j - 1]!
            const puntos = [
              ...superior.map((v, i) => `${x(i)},${y(v)}`),
              ...inferior.map((v, i) => `${x(i)},${y(v)}`).reverse(),
            ].join(" ")
            return (
              <g key={s.nombre}>
                <polygon points={puntos} fill={COLORES[j % COLORES.length]} fillOpacity={0.28} />
                <polyline points={superior.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={COLORES[j % COLORES.length]} strokeWidth={1.8} />
              </g>
            )
          })
          .reverse()}
        {etiquetas.map((et, i) => {
          const ancho_ = etiquetas.length <= 1 ? ancho - izq - der : (ancho - izq - der) / (etiquetas.length - 1)
          return (
            <g key={et}>
              <rect
                x={x(i) - ancho_ / 2}
                y={arriba}
                width={ancho_}
                height={util}
                fill="transparent"
                onMouseMove={(e) =>
                  mostrar(e, [et, ...series.map((s) => `${s.nombre}: ${dinero(s.valores[i] ?? 0)}`), `Total: ${dinero(totales[i] ?? 0)}`])
                }
                onMouseLeave={ocultar}
              />
              <text x={x(i)} y={alto - 8} textAnchor="middle" fontSize={9.5} fill="var(--muted-foreground)">
                {et.slice(0, 3)}
              </text>
            </g>
          )
        })}
      </svg>
      {globo}
    </div>
  )
}

// ───────────────────────────────────────────────────────────── reporte

export function ReporteDashboardComisiones() {
  const [anio, setAnio] = useState(String(new Date().getFullYear()))
  const [datos, setDatos] = useState<DashboardComisiones | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // "reporte" = vista Comisiones pagadas (botón Reporte).
  const [vista, setVista] = useState<"dashboard" | "reporte">("dashboard")
  const [exportando, setExportando] = useState(false)
  const toast = useToast()

  async function descargarExcel() {
    if (!datos) return
    setExportando(true)
    try {
      await exportarDashboardExcel(datos)
    } catch (e) {
      toast({ variant: "error", title: "No se pudo generar el Excel", description: e instanceof Error ? e.message : "Intenta de nuevo." })
    } finally {
      setExportando(false)
    }
  }

  const cargar = useCallback(() => {
    setCargando(true)
    setError(null)
    obtenerDashboardComisiones(anio)
      .then(setDatos)
      .catch((err) =>
        setError(err instanceof ComisionesApiError ? err.message : "No se pudo cargar el dashboard")
      )
      .finally(() => setCargando(false))
  }, [anio])

  useEffect(cargar, [cargar])

  const anios = useMemo(
    () => Array.from(new Set([...(datos?.anios ?? []), ...aniosPorDefecto()])).sort((a, b) => b - a),
    [datos?.anios]
  )

  const liq = datos?.liquidado
  const ventas = datos?.ventas
  const k = liq?.kpis

  const distribucion = useMemo(
    () =>
      k
        ? [
            { nombre: "Asesores IC", valor: k.asesoresIC },
            { nombre: "Asesores IG", valor: k.asesoresIG },
            { nombre: "Inmob. IC", valor: k.inmobiliariaIC },
            { nombre: "Inmob. IG", valor: k.inmobiliariaIG },
            { nombre: "Supervisor", valor: k.supervisor },
          ]
            .filter((x) => x.valor > 0)
            .sort((a, b) => b.valor - a.valor)
        : [],
    [k]
  )
  const proyectos = useMemo(
    () => (liq?.porProyecto ?? []).map((p) => ({ nombre: p.etiqueta, valor: p.total })),
    [liq?.porProyecto]
  )
  const topProyectos = useMemo(() => [...proyectos].sort((a, b) => b.valor - a.valor).slice(0, 5), [proyectos])
  const empresas = (liq?.porEmpresa ?? []).filter((e) => e.clave !== "SUPERVISOR")

  if (vista === "reporte") {
    return <ReporteComisionesPagadas anios={anios} onVolver={() => setVista("dashboard")} />
  }

  return (
    <div className="dash-com h-full overflow-y-auto p-6.5 print:overflow-visible! print:p-0!">
      <style>{ESTILOS}</style>
      <h1 className="mb-1 hidden text-[20px] font-extrabold tracking-tight print:block">
        Dashboard de comisiones {datos?.anio ?? anio}
      </h1>

      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 print:hidden">
        <p className="text-muted-foreground text-[13px]">
          Liquidaciones (cierres de mes) y ventas del año: tipo, dato y lugar de venta.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <SelectField
            label="Año"
            placeholder="Año"
            options={anios.map(String)}
            value={anio}
            onValueChange={setAnio}
            className="w-28"
          />
          <Button type="button" variant="outline" onClick={cargar} disabled={cargando}>
            <RefreshCw className={cn("size-4", cargando && "animate-spin")} strokeWidth={1.8} />
            Actualizar
          </Button>
          <Button type="button" variant="outline" onClick={descargarExcel} disabled={!datos || cargando || exportando}>
            <FileSpreadsheet className="size-4" strokeWidth={1.8} />
            Excel
          </Button>
          <BotonImprimir
            type="button"
            selector=".dash-com"
            nombreArchivo={`Dashboard de comisiones ${datos?.anio ?? anio}`}
            horizontal
            disabled={!datos || cargando}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => setVista("reporte")}
            className="border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            <FileText className="size-4" strokeWidth={1.8} />
            Reporte
          </Button>
        </div>
      </div>

      {error ? (
        <p className="text-destructive py-10 text-center text-sm">{error}</p>
      ) : !datos || !liq || !ventas || !k ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : (
        <div className={cn("space-y-6", cargando && "opacity-60")}>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Kpi
              titulo={`Total liquidado ${datos.anio}`}
              valor={dinero(k.inmobiliariaIC + k.inmobiliariaIG + k.supervisor)}
              nota="Inmob. IC/IG + Supervisor"
              color="var(--s3)"
            />
            <Kpi titulo="Asesores IC / IG" valor={`${dinero(k.asesoresIC)} / ${dinero(k.asesoresIG)}`} color="var(--s2)" />
            <Kpi titulo="Inmobiliaria IC / IG" valor={`${dinero(k.inmobiliariaIC)} / ${dinero(k.inmobiliariaIG)}`} color="var(--s4)" />
            <Kpi titulo="Supervisor · Lotes" valor={`${dinero(k.supervisor)} · ${cantidad(k.lotes)}`} color="var(--s5)" />
            <Kpi
              titulo={`Ventas registradas ${datos.anio}`}
              valor={`${cantidad(ventas.totales.ventas)} · ${dinero(ventas.totales.monto)}`}
              color="var(--s1)"
            />
          </div>

          <h2 className="text-[12px] font-bold tracking-wider">VENTAS DEL PERÍODO</h2>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Tarjeta titulo="Por tipo de venta" subtitulo="Contado, crédito, BIESS, etc.">
              {ventas.porTipoVenta.length ? (
                <>
                  <Dona
                    datos={ventas.porTipoVenta.map((v) => ({ nombre: v.etiqueta, valor: v.cantidad }))}
                    centro={cantidad(ventas.totales.ventas)}
                    formato={cantidad}
                  />
                  <div className="mt-3">
                    <ListaResumen items={ventas.porTipoVenta} />
                  </div>
                </>
              ) : (
                <Vacio texto={`Sin ventas en ${datos.anio}`} />
              )}
            </Tarjeta>
            <Tarjeta titulo="Por dato de venta" subtitulo="Origen / contacto de la venta">
              {ventas.porDatoVenta.length ? (
                <>
                  <BarrasHorizontales datos={ventas.porDatoVenta.slice(0, 10).map((v) => ({ nombre: v.etiqueta, valor: v.cantidad }))} />
                  <div className="mt-3">
                    <ListaResumen items={ventas.porDatoVenta} maximo={20} />
                  </div>
                </>
              ) : (
                <Vacio texto={`Sin datos en ${datos.anio}`} />
              )}
            </Tarjeta>
            <Tarjeta titulo="Por venta en" subtitulo="Oficina (OF) vs Puerto Quito (PQ)">
              {ventas.porVentaEn.length ? (
                <div className="flex flex-col items-center gap-3">
                  <Dona
                    datos={ventas.porVentaEn.map((v) => ({ nombre: v.etiqueta, valor: v.cantidad }))}
                    centro={cantidad(ventas.totales.ventas)}
                    formato={cantidad}
                  />
                  <Leyenda nombres={ventas.porVentaEn.map((v) => v.etiqueta)} />
                  <div className="w-full">
                    <ListaResumen items={ventas.porVentaEn} />
                  </div>
                </div>
              ) : (
                <Vacio texto={`Sin datos en ${datos.anio}`} />
              )}
            </Tarjeta>
          </div>

          <Tarjeta titulo={`Ventas por mes ${datos.anio}`} subtitulo="Cantidad de ventas registradas por período">
            {ventas.porMes.length ? (
              <>
                <BarrasVerticales
                  etiquetas={ventas.porMes.map((m) => m.etiqueta)}
                  series={[{ nombre: "Ventas", valores: ventas.porMes.map((m) => m.cantidad) }]}
                  formato={(n) => `${cantidad(n)} ventas`}
                  formatoEje={(n) => cantidad(Math.round(n))}
                />
                <div className="mt-4">
                  <ListaResumen items={ventas.porMes} maximo={12} />
                </div>
              </>
            ) : (
              <Vacio texto={`Sin ventas en ${datos.anio}`} />
            )}
          </Tarjeta>

          <h2 className="text-[12px] font-bold tracking-wider">COMISIONES LIQUIDADAS</h2>
          <Tarjeta titulo={`Evolución mensual ${datos.anio}`} subtitulo="Comisiones liquidadas por mes (IC / IG / Supervisor)">
            {liq.porMes.length ? (
              <>
                <AreasApiladas
                  etiquetas={liq.porMes.map((m) => m.etiqueta)}
                  series={[
                    { nombre: "Asesores IC", valores: liq.porMes.map((m) => m.asesoresIC) },
                    { nombre: "Asesores IG", valores: liq.porMes.map((m) => m.asesoresIG) },
                    { nombre: "Inmobiliaria IC", valores: liq.porMes.map((m) => m.inmobiliariaIC) },
                    { nombre: "Inmobiliaria IG", valores: liq.porMes.map((m) => m.inmobiliariaIG) },
                    { nombre: "Supervisor", valores: liq.porMes.map((m) => m.supervisor) },
                  ]}
                />
                <div className="mt-2">
                  <Leyenda nombres={["Asesores IC", "Asesores IG", "Inmobiliaria IC", "Inmobiliaria IG", "Supervisor"]} />
                </div>
              </>
            ) : (
              <Vacio texto={`Sin cierres en ${datos.anio}`} />
            )}
          </Tarjeta>

          <Tarjeta titulo={`Por asesor y mes ${datos.anio}`} subtitulo="Comisiones liquidadas a asesores por mes (top 8 + Otros)">
            {liq.porAsesorMes.length && liq.asesoresSeries.length ? (
              <>
                <BarrasVerticales
                  alto={300}
                  etiquetas={liq.porAsesorMes.map((m) => m.mes)}
                  series={liq.asesoresSeries.map((a) => ({
                    nombre: a,
                    valores: liq.porAsesorMes.map((m) => m.valores[a] ?? 0),
                  }))}
                  formato={dinero}
                  formatoEje={corto}
                />
                <div className="mt-2">
                  <Leyenda nombres={liq.asesoresSeries} />
                </div>
              </>
            ) : (
              <Vacio texto={`Sin pagos a asesores en ${datos.anio}`} />
            )}
          </Tarjeta>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Tarjeta titulo="Distribución del año" subtitulo="Participación asesores / inmobiliaria / supervisor">
              {distribucion.length ? (
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                  <Dona datos={distribucion} formato={dinero} tamano={168} />
                  <ListaMontos items={distribucion} />
                </div>
              ) : (
                <Vacio texto="Sin datos" />
              )}
            </Tarjeta>
            <Tarjeta titulo="Por proyecto" subtitulo={`Total liquidado por proyecto en ${datos.anio}`}>
              {proyectos.length ? (
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                  <Dona datos={proyectos} formato={dinero} tamano={168} />
                  <ListaMontos
                    items={topProyectos.map((p) => ({
                      ...p,
                      color: COLORES[proyectos.findIndex((x) => x.nombre === p.nombre) % COLORES.length],
                    }))}
                  />
                </div>
              ) : (
                <Vacio texto="Sin datos" />
              )}
            </Tarjeta>
          </div>

          <Tarjeta titulo="Por empresa" subtitulo="Asesores vs inmobiliaria por empresa">
            {empresas.length ? (
              <>
                <BarrasVerticales
                  alto={260}
                  abreviar={false}
                  etiquetas={empresas.map((e) => e.etiqueta)}
                  series={[
                    { nombre: "Asesores", valores: empresas.map((e) => e.asesores) },
                    { nombre: "Inmobiliaria", valores: empresas.map((e) => e.inmobiliaria) },
                  ]}
                  formato={dinero}
                  formatoEje={corto}
                />
                <div className="mt-2">
                  <Leyenda nombres={["Asesores", "Inmobiliaria"]} />
                </div>
              </>
            ) : (
              <Vacio texto="Sin datos de empresa" />
            )}
          </Tarjeta>

          <p className="text-muted-foreground text-[12px]">
            Comisiones: cierres de mes (sin lotes retirados ni pendientes). Ventas: ventas
            guardadas en Comisiones del año {datos.anio}, sin retiradas.
          </p>
        </div>
      )}
    </div>
  )
}
