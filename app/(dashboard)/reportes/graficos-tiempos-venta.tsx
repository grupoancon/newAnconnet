"use client"

import { useMemo, useRef, useState } from "react"
import { Download } from "lucide-react"

import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { descargarGraficoPng } from "@/lib/descargar-grafico"
import {
  ETAPAS,
  duracion,
  histograma,
  porEtapa,
  porGrupo,
  reparto,
  type VentaMedida,
} from "@/lib/tiempos-venta"

// Gráficos del reporte "Tiempos de venta". SVG hecho a mano (sin librería): cada
// gráfico lleva su título dentro del SVG para que la imagen descargada se entienda
// sola. Colores por variable CSS (claro/oscuro); la paleta categórica es la de
// referencia de la guía de visualización, validada para daltonismo en los dos modos.

const ANCHO = 640
const ALTO_TITULO = 52

const ESTILOS = `
.graficos-tv {
  --serie-1: #2a78d6; --serie-2: #eb6834; --serie-3: #1baf7a;
  --serie-4: #eda100; --serie-5: #e87ba4; --serie-6: #6250d6;
  --serie-unica: var(--primary);
  --serie-otros: #a3a7ae;
}
.dark .graficos-tv {
  --serie-1: #3987e5; --serie-2: #d95926; --serie-3: #199e70;
  --serie-4: #c98500; --serie-5: #d55181; --serie-6: #9085e9;
  --serie-otros: #6b7280;
}
`

const SERIES = [1, 2, 3, 4, 5, 6].map((n) => `var(--serie-${n})`)

type Agrupacion = "tipo" | "lugar" | "asesor" | "proyecto"

const AGRUPACIONES: {
  id: Agrupacion
  nombre: string
  clave: (v: VentaMedida) => string | null
}[] = [
  { id: "tipo", nombre: "Tipo de financiamiento", clave: (v) => v.tipo_financiamiento },
  { id: "lugar", nombre: "Lugar de venta", clave: (v) => v.lugar_venta },
  { id: "asesor", nombre: "Asesor", clave: (v) => v.asesor },
  { id: "proyecto", nombre: "Proyecto", clave: (v) => v.proyecto },
]

// ---------------------------------------------------------------- piezas comunes

type Tip = { x: number; y: number; lineas: string[] } | null

function useTooltip() {
  const contenedor = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<Tip>(null)
  const mostrar = (e: React.MouseEvent, lineas: string[]) => {
    const caja = contenedor.current?.getBoundingClientRect()
    if (!caja) return
    setTip({ x: e.clientX - caja.left, y: e.clientY - caja.top, lineas })
  }
  const ocultar = () => setTip(null)
  const globo = tip ? (
    <div
      className="bg-foreground text-background pointer-events-none absolute z-10 rounded-md px-2.5 py-1.5 text-[12px] shadow-md print:hidden"
      style={{ left: tip.x + 12, top: tip.y + 12 }}
    >
      {tip.lineas.map((l, i) => (
        <div key={i} className={i === 0 ? "font-semibold" : undefined}>
          {l}
        </div>
      ))}
    </div>
  ) : null
  return { contenedor, mostrar, ocultar, globo }
}

function TituloSvg({ titulo, subtitulo }: { titulo: string; subtitulo: string }) {
  return (
    <>
      <text x={0} y={18} fontSize={15} fontWeight={700} fill="var(--foreground)">
        {titulo}
      </text>
      <text x={0} y={38} fontSize={11.5} fill="var(--muted-foreground)">
        {subtitulo}
      </text>
    </>
  )
}

function Tarjeta({
  nombreArchivo,
  controles,
  children,
  className,
}: {
  nombreArchivo: string
  controles?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const toast = useToast()
  const caja = useRef<HTMLDivElement>(null)
  const [bajando, setBajando] = useState(false)

  async function descargar() {
    const svg = caja.current?.querySelector("svg")
    if (!svg) return
    setBajando(true)
    try {
      await descargarGraficoPng(svg, nombreArchivo)
    } catch (e) {
      toast({
        variant: "error",
        title: "No se pudo descargar",
        description: e instanceof Error ? e.message : "Intenta de nuevo.",
      })
    } finally {
      setBajando(false)
    }
  }

  return (
    <section
      className={`bg-card border-border rounded-lg border p-5 print:break-inside-avoid print:rounded-none print:border-0 print:p-0 ${className ?? ""}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2 print:hidden">
        {controles}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={descargar}
          disabled={bajando}
          aria-label="Descargar gráfico como imagen"
        >
          <Download className="size-3.5" />
          PNG
        </Button>
      </div>
      <div ref={caja}>{children}</div>
    </section>
  )
}

function Selector<T extends string>({
  valor,
  onChange,
  opciones,
  etiqueta,
}: {
  valor: T
  onChange: (v: T) => void
  opciones: { id: T; nombre: string }[]
  etiqueta: string
}) {
  return (
    <Select value={valor} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className="h-8 w-48 text-[13px]" aria-label={etiqueta}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {opciones.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.nombre}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// Barra horizontal: esquina redondeada (4px) solo en la punta, recta en la base.
function barraHorizontal(x: number, y: number, ancho: number, alto: number) {
  if (ancho <= 0) return ""
  const r = Math.min(4, ancho, alto / 2)
  const fin = x + ancho
  return `M${x},${y}H${fin - r}Q${fin},${y} ${fin},${y + r}V${y + alto - r}Q${fin},${y + alto} ${fin - r},${y + alto}H${x}Z`
}

// Columna: redondeada arriba, recta sobre la línea base.
function columna(x: number, base: number, ancho: number, alto: number) {
  if (alto <= 0) return ""
  const r = Math.min(4, alto, ancho / 2)
  const tope = base - alto
  return `M${x},${base}V${tope + r}Q${x},${tope} ${x + r},${tope}H${x + ancho - r}Q${x + ancho},${tope} ${x + ancho},${tope + r}V${base}Z`
}

// Marcas de eje "limpias" (0, 2, 4…) hasta cubrir el máximo.
function marcas(maximo: number, cuantas = 4): number[] {
  if (maximo <= 0) return [0, 1]
  const paso0 = maximo / cuantas
  const potencia = 10 ** Math.floor(Math.log10(paso0))
  const paso =
    [1, 2, 5, 10].map((m) => m * potencia).find((p) => p >= paso0) ?? potencia * 10
  const lista: number[] = []
  for (let v = 0; v < maximo + paso; v += paso) lista.push(Math.round(v * 1000) / 1000)
  return lista
}

// ---------------------------------------------------------------- 1. Histograma

function Histograma({ ventas }: { ventas: VentaMedida[] }) {
  const datos = useMemo(() => histograma(ventas), [ventas])
  const { contenedor, mostrar, ocultar, globo } = useTooltip()
  const alto = 300
  const izq = 34
  const base = alto - 30
  const altoUtil = base - ALTO_TITULO - 18
  const ticks = marcas(Math.max(...datos.map((d) => d.valor)))
  const tope = ticks[ticks.length - 1] || 1
  const banda = (ANCHO - izq) / datos.length
  const anchoCol = Math.min(48, banda * 0.6)

  return (
    <div ref={contenedor} className="relative">
      <svg viewBox={`0 0 ${ANCHO} ${alto}`} className="h-auto w-full" role="img">
        <TituloSvg
          titulo="¿Cuánto tardan las ventas?"
          subtitulo={`Número de ventas por rango de tiempo (${ventas.length} ventas)`}
        />
        {ticks.map((t) => {
          const y = base - (t / tope) * altoUtil
          return (
            <g key={t}>
              <line x1={izq} x2={ANCHO} y1={y} y2={y} stroke="var(--border)" />
              <text
                x={izq - 8}
                y={y}
                fontSize={11}
                textAnchor="end"
                dominantBaseline="middle"
                fill="var(--muted-foreground)"
              >
                {t}
              </text>
            </g>
          )
        })}
        {datos.map((d, i) => {
          const h = (d.valor / tope) * altoUtil
          const x = izq + i * banda + (banda - anchoCol) / 2
          const porcentaje = ventas.length
            ? Math.round((d.valor / ventas.length) * 100)
            : 0
          return (
            <g
              key={d.etiqueta}
              onMouseMove={(e) =>
                mostrar(e, [d.etiqueta, `${d.valor} ventas · ${porcentaje}%`])
              }
              onMouseLeave={ocultar}
            >
              <rect
                x={izq + i * banda}
                y={ALTO_TITULO}
                width={banda}
                height={base - ALTO_TITULO}
                fill="transparent"
              />
              <path d={columna(x, base, anchoCol, h)} fill="var(--serie-unica)" />
              {d.valor > 0 && (
                <text
                  x={x + anchoCol / 2}
                  y={base - h - 6}
                  fontSize={11.5}
                  fontWeight={600}
                  textAnchor="middle"
                  fill="var(--foreground)"
                >
                  {d.valor}
                </text>
              )}
              <text
                x={x + anchoCol / 2}
                y={base + 18}
                fontSize={11}
                textAnchor="middle"
                fill="var(--muted-foreground)"
              >
                {d.etiqueta}
              </text>
            </g>
          )
        })}
        <line x1={izq} x2={ANCHO} y1={base} y2={base} stroke="var(--muted-foreground)" />
      </svg>
      {globo}
    </div>
  )
}

// ---------------------------------------------------------------- 2. Pastel (dona)

function arco(
  cx: number,
  cy: number,
  rExt: number,
  rInt: number,
  a0: number,
  a1: number
): string {
  // Una parte que es el 100% se dibuja como dos mitades (un arco de 360° no se ve).
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    const medio = a0 + Math.PI
    return arco(cx, cy, rExt, rInt, a0, medio) + arco(cx, cy, rExt, rInt, medio, a1)
  }
  const p = (r: number, a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]
  const grande = a1 - a0 > Math.PI ? 1 : 0
  const [x0, y0] = p(rExt, a0)
  const [x1, y1] = p(rExt, a1)
  const [x2, y2] = p(rInt, a1)
  const [x3, y3] = p(rInt, a0)
  return `M${x0},${y0}A${rExt},${rExt} 0 ${grande} 1 ${x1},${y1}L${x2},${y2}A${rInt},${rInt} 0 ${grande} 0 ${x3},${y3}Z`
}

function Pastel({ ventas }: { ventas: VentaMedida[] }) {
  const [agrupar, setAgrupar] = useState<Agrupacion>("tipo")
  const grupo = AGRUPACIONES.find((a) => a.id === agrupar)!
  const partes = useMemo(() => reparto(ventas, grupo.clave, 6), [ventas, grupo])
  const { contenedor, mostrar, ocultar, globo } = useTooltip()

  const alto = 300
  const cx = 150
  const cy = ALTO_TITULO + (alto - ALTO_TITULO) / 2
  const rExt = 105
  const rInt = 62
  let angulo = 0
  const color = (nombre: string, i: number) =>
    nombre === "Otros" || nombre === "Sin asignar" ? "var(--serie-otros)" : SERIES[i]

  return (
    <Tarjeta
      nombreArchivo={`ventas-por-${agrupar}`}
      controles={
        <Selector
          valor={agrupar}
          onChange={setAgrupar}
          opciones={AGRUPACIONES}
          etiqueta="Repartir las ventas por"
        />
      }
    >
      <div ref={contenedor} className="relative">
        <svg viewBox={`0 0 ${ANCHO} ${alto}`} className="h-auto w-full" role="img">
          <TituloSvg
            titulo={`Ventas por ${grupo.nombre.toLowerCase()}`}
            subtitulo="Qué parte de las ventas completadas corresponde a cada uno"
          />
          {partes.map((p, i) => {
            const a0 = angulo
            const a1 = angulo + (p.valor / (ventas.length || 1)) * Math.PI * 2
            angulo = a1
            return (
              <path
                key={p.nombre}
                d={arco(cx, cy, rExt, rInt, a0, a1)}
                fill={color(p.nombre, i)}
                stroke="var(--card)"
                strokeWidth={2}
                onMouseMove={(e) =>
                  mostrar(e, [
                    p.nombre,
                    `${p.valor} ventas · ${p.porcentaje.toFixed(1).replace(".", ",")}%`,
                  ])
                }
                onMouseLeave={ocultar}
              />
            )
          })}
          <text
            x={cx}
            y={cy - 4}
            fontSize={22}
            fontWeight={700}
            textAnchor="middle"
            fill="var(--foreground)"
          >
            {ventas.length}
          </text>
          <text
            x={cx}
            y={cy + 16}
            fontSize={11}
            textAnchor="middle"
            fill="var(--muted-foreground)"
          >
            ventas
          </text>
          {/* Leyenda: nombre, cantidad y porcentaje (la identidad no queda solo en el color). */}
          {partes.map((p, i) => {
            const y = ALTO_TITULO + 30 + i * 30
            return (
              <g key={p.nombre}>
                <rect
                  x={300}
                  y={y - 6}
                  width={12}
                  height={12}
                  rx={3}
                  fill={color(p.nombre, i)}
                />
                <text
                  x={320}
                  y={y}
                  fontSize={12.5}
                  dominantBaseline="middle"
                  fill="var(--foreground)"
                >
                  {p.nombre.length > 30 ? `${p.nombre.slice(0, 29)}…` : p.nombre}
                </text>
                <text
                  x={ANCHO}
                  y={y}
                  fontSize={12.5}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="var(--muted-foreground)"
                >
                  {`${p.valor} · ${p.porcentaje.toFixed(1).replace(".", ",")}%`}
                </text>
              </g>
            )
          })}
        </svg>
        {globo}
      </div>
    </Tarjeta>
  )
}

// ---------------------------------------------------------------- 3. Barras

const MAX_BARRAS = 12

function BarrasHorizontales({
  titulo,
  subtitulo,
  filas,
  nota,
}: {
  titulo: string
  subtitulo: string
  filas: { nombre: string; valor: number; detalle: string[] }[]
  nota?: string
}) {
  const { contenedor, mostrar, ocultar, globo } = useTooltip()
  const fila = 30
  const grosor = 16
  const etiquetas = 200
  const derecha = 90
  const alto = ALTO_TITULO + 10 + filas.length * fila + (nota ? 24 : 6)
  const maximo = Math.max(...filas.map((f) => f.valor), 0) || 1
  const anchoUtil = ANCHO - etiquetas - derecha

  return (
    <div ref={contenedor} className="relative">
      <svg viewBox={`0 0 ${ANCHO} ${alto}`} className="h-auto w-full" role="img">
        <TituloSvg titulo={titulo} subtitulo={subtitulo} />
        <line
          x1={etiquetas}
          x2={etiquetas}
          y1={ALTO_TITULO + 4}
          y2={ALTO_TITULO + 10 + filas.length * fila - 4}
          stroke="var(--muted-foreground)"
        />
        {filas.map((f, i) => {
          const y = ALTO_TITULO + 10 + i * fila
          const w = (f.valor / maximo) * anchoUtil
          return (
            <g
              key={f.nombre}
              onMouseMove={(e) => mostrar(e, [f.nombre, ...f.detalle])}
              onMouseLeave={ocultar}
            >
              <rect x={0} y={y} width={ANCHO} height={fila} fill="transparent" />
              <text
                x={etiquetas - 10}
                y={y + fila / 2}
                fontSize={12}
                textAnchor="end"
                dominantBaseline="middle"
                fill="var(--foreground)"
              >
                {f.nombre.length > 30 ? `${f.nombre.slice(0, 29)}…` : f.nombre}
              </text>
              <path
                d={barraHorizontal(etiquetas, y + (fila - grosor) / 2, w, grosor)}
                fill="var(--serie-unica)"
              />
              <text
                x={etiquetas + w + 8}
                y={y + fila / 2}
                fontSize={12}
                fontWeight={600}
                dominantBaseline="middle"
                fill="var(--foreground)"
              >
                {duracion(f.valor)}
              </text>
            </g>
          )
        })}
        {nota && (
          <text x={0} y={alto - 6} fontSize={11} fill="var(--muted-foreground)">
            {nota}
          </text>
        )}
      </svg>
      {globo}
    </div>
  )
}

type Medida = "mediana" | "media"
const MEDIDAS: { id: Medida; nombre: string }[] = [
  { id: "mediana", nombre: "Mediana" },
  { id: "media", nombre: "Media (promedio)" },
]

function TiempoPorGrupo({ ventas }: { ventas: VentaMedida[] }) {
  const [agrupar, setAgrupar] = useState<Agrupacion>("tipo")
  const [medida, setMedida] = useState<Medida>("mediana")
  const grupo = AGRUPACIONES.find((a) => a.id === agrupar)!
  const todas = useMemo(
    () =>
      porGrupo(ventas, grupo.clave)
        .map((g) => ({
          nombre: g.grupo,
          valor: g[medida] ?? 0,
          detalle: [
            `${g.ventas} ventas`,
            `Mediana: ${duracion(g.mediana)}`,
            `Media: ${duracion(g.media)}`,
          ],
        }))
        .sort((a, b) => b.valor - a.valor),
    [ventas, grupo, medida]
  )
  const filas = todas.slice(0, MAX_BARRAS)
  const nombreMedida = medida === "mediana" ? "Mediana" : "Media"

  return (
    <Tarjeta
      nombreArchivo={`tiempo-${medida}-por-${agrupar}`}
      controles={
        <>
          <Selector
            valor={agrupar}
            onChange={setAgrupar}
            opciones={AGRUPACIONES}
            etiqueta="Agrupar por"
          />
          <Selector
            valor={medida}
            onChange={setMedida}
            opciones={MEDIDAS}
            etiqueta="Medida"
          />
        </>
      }
    >
      <BarrasHorizontales
        titulo={`${nombreMedida} del tiempo de venta por ${grupo.nombre.toLowerCase()}`}
        subtitulo="De abrir el proceso al pago aprobado; los más lentos arriba"
        filas={filas}
        nota={
          todas.length > MAX_BARRAS
            ? `Se muestran los ${MAX_BARRAS} más lentos de ${todas.length}; el resto está en las tablas.`
            : undefined
        }
      />
    </Tarjeta>
  )
}

function TiempoPorEtapa({ ventas }: { ventas: VentaMedida[] }) {
  const [medida, setMedida] = useState<Medida>("mediana")
  const etapas = useMemo(() => porEtapa(ventas), [ventas])
  const filas = ETAPAS.map((e) => ({
    nombre: e.nombre,
    valor: etapas[e.id][medida] ?? 0,
    detalle: [
      e.descripcion,
      `Mediana: ${duracion(etapas[e.id].mediana)}`,
      `Media: ${duracion(etapas[e.id].media)}`,
    ],
  }))
  const nombreMedida = medida === "mediana" ? "Mediana" : "Media"

  return (
    <Tarjeta
      nombreArchivo={`tiempo-${medida}-por-etapa`}
      controles={
        <Selector
          valor={medida}
          onChange={setMedida}
          opciones={MEDIDAS}
          etiqueta="Medida"
        />
      }
    >
      <BarrasHorizontales
        titulo={`${nombreMedida} del tiempo por etapa`}
        subtitulo="Cada etapa va hasta que se crea la siguiente"
        filas={filas}
      />
    </Tarjeta>
  )
}

// ---------------------------------------------------------------- conjunto

export function GraficosTiemposVenta({ ventas }: { ventas: VentaMedida[] }) {
  return (
    <div className="graficos-tv grid grid-cols-1 gap-4 xl:grid-cols-2 print:grid-cols-2">
      <style>{ESTILOS}</style>
      <Tarjeta nombreArchivo="distribucion-tiempos-venta">
        <Histograma ventas={ventas} />
      </Tarjeta>
      <Pastel ventas={ventas} />
      <TiempoPorGrupo ventas={ventas} />
      <TiempoPorEtapa ventas={ventas} />
    </div>
  )
}
