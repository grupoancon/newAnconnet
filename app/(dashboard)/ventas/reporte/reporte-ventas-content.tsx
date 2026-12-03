"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { Search } from "lucide-react"

import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { KpiCard } from "@/components/shared/kpi-card"
import { Spinner } from "@/components/shared/spinner"
import { Button } from "@/components/ui/button"
import { BotonImprimir } from "@/components/shared/boton-imprimir"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { seccionMedioContacto } from "@/components/shared/select-options"
import { fechaLocal } from "@/lib/fecha-local"
import { listarProyectos, type ProyectoInventario } from "@/lib/api/inventario-api"
import { VentasApiError, obtenerReporteVentas, type MiVenta } from "@/lib/api/ventas-api"

function formatearMoneda(valor: number | null | undefined): string {
  if (valor == null || isNaN(valor)) return "—"
  return new Intl.NumberFormat("es-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor)
}

// "2026-11-24" → "24/11/2026", como el reporte de la intranet anterior.
function formatearFecha(fecha: string | null): string {
  const iso = fechaLocal(fecha)
  if (!iso) return "—"
  const [a, m, d] = iso.split("-")
  return `${d}/${m}/${a}`
}

// "location" es "oficina" | "Puerto Quito" (ver LUGARES_VENTA_OPCIONES en
// select-options.ts) — acá se abrevia para que la columna no ocupe tanto espacio.
function formatearLugarVenta(location: string | null): string {
  const normalizado = location?.trim().toLowerCase()
  if (normalizado === "oficina") return "OF"
  if (normalizado === "puerto quito") return "PQ"
  return location || "—"
}

type VistaReporte = "completadas" | "falta-documentos"

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
]

// Vista agregada de TODA la empresa (a diferencia de "Mis ventas", que solo muestra las
// del asesor logueado) — el backend no filtra por ningún asesor salvo que se pida acá.
// `embebido`: se muestra dentro de la página /reportes, que ya trae su propio topbar.
export function ReporteVentasContent({ embebido = false }: { embebido?: boolean }) {
  const [proyectos, setProyectos] = useState<ProyectoInventario[]>([])
  const [proyectoId, setProyectoId] = useState<string>("")
  const [desde, setDesde] = useState("")
  const [hasta, setHasta] = useState("")
  const [vista, setVista] = useState<VistaReporte>("completadas")
  const [asesor, setAsesor] = useState("")
  const [anio, setAnio] = useState("")
  const [mes, setMes] = useState("")

  const [procesos, setProcesos] = useState<MiVenta[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listarProyectos()
      .then(setProyectos)
      .catch(() => setProyectos([]))
  }, [])

  const cargar = useCallback(() => {
    setCargando(true)
    setError(null)
    // La vista (Completadas / Falta documentos) se filtra en el cliente, no acá: ambas
    // conviven en el mismo dataset (aprobado + rechazado, el backend ya excluye
    // en-tramite), así que se trae todo una sola vez y se filtra abajo según `vista`.
    obtenerReporteVentas({
      proyectoId: proyectoId ? +proyectoId : undefined,
      desde: desde || undefined,
      hasta: hasta || undefined,
      asesor: asesor.trim() || undefined,
    })
      .then((data) => {
        setProcesos(data.procesos)
      })
      .catch((err) => {
        setError(
          err instanceof VentasApiError
            ? err.message
            : "No se pudo conectar con el servidor"
        )
      })
      .finally(() => setCargando(false))
  }, [proyectoId, desde, hasta, asesor])

  useEffect(() => {
    cargar()
  }, [cargar])

  const hayFiltros = Boolean(asesor || proyectoId || desde || hasta || anio || mes)
  function limpiarFiltros() {
    setAsesor("")
    setProyectoId("")
    setDesde("")
    setHasta("")
    setAnio("")
    setMes("")
  }

  // Años con ventas (por la fecha que muestra la tabla), del más reciente al más
  // antiguo, para el selector de año.
  const anios = useMemo(
    () =>
      Array.from(
        new Set(
          procesos.map((p) => fechaLocal(p.ventaNuevaAt).slice(0, 4)).filter(Boolean)
        )
      ).sort((a, b) => b.localeCompare(a)),
    [procesos]
  )

  // Año y mes se filtran en el cliente, sobre la misma fecha de la columna "Fecha".
  const procesosPeriodo = useMemo(
    () =>
      procesos.filter((p) => {
        const fecha = fechaLocal(p.ventaNuevaAt)
        if (anio && fecha.slice(0, 4) !== anio) return false
        if (mes && fecha.slice(5, 7) !== mes) return false
        return true
      }),
    [procesos, anio, mes]
  )

  // KPI "Ventas completadas + documentos": a diferencia de la tabla (que en la vista
  // "Completadas" muestra toda venta aprobada, tenga o no documentos pendientes), este
  // número solo cuenta las que además tienen los documentos 100% completos.
  const totalCompletadasConDocumentos = useMemo(
    () =>
      procesosPeriodo.filter(
        (p) => p.estadoGeneral === "aprobado" && p.documentosPendientes === 0
      ).length,
    [procesosPeriodo]
  )

  const procesosVista = useMemo(
    () =>
      vista === "completadas"
        ? procesosPeriodo.filter((p) => p.estadoGeneral === "aprobado")
        : procesosPeriodo.filter((p) => p.documentosPendientes > 0),
    [procesosPeriodo, vista]
  )

  // Agrupa los lotes por proyecto (juntos en vez de intercalados por fecha) para poder
  // mostrar el total de lotes al final de cada grupo. Las ventas van por fecha de la más
  // vieja a la más nueva (las sin fecha al final); los grupos salen en el orden de su
  // primera venta.
  const gruposPorProyecto = useMemo(() => {
    const tiempo = (p: MiVenta) =>
      p.ventaNuevaAt ? new Date(p.ventaNuevaAt).getTime() : Number.POSITIVE_INFINITY
    const ordenados = [...procesosVista].sort((a, b) => tiempo(a) - tiempo(b))
    const mapa = new Map<string, MiVenta[]>()
    for (const proceso of ordenados) {
      const clave = proceso.proyectoNombre || "Sin proyecto"
      const lista = mapa.get(clave) ?? []
      lista.push(proceso)
      mapa.set(clave, lista)
    }
    return Array.from(mapa.entries())
  }, [procesosVista])

  return (
    <div className="flex h-full flex-col">
      {!embebido && (
        <div className="no-print">
          <DashboardTopbar />
        </div>
      )}

      <div className="reporte-scroll flex-1 overflow-y-auto p-6.5 print:overflow-visible! print:p-0!">
        {/* Título de impresión, como el de la intranet anterior. */}
        <h1 className="mb-3 hidden text-center text-[26px] font-bold uppercase print:block">
          Reporte general de ventas
        </h1>

        <div className="no-print mb-4.5 flex items-start justify-between gap-3">
          <div>
            <div className="text-muted-foreground no-print mb-1.5 text-[11px] font-semibold">
              Ventas · Reporte general
            </div>
            <h1 className="no-print text-[23px] font-extrabold tracking-tight">
              Reporte de ventas
            </h1>
          </div>
          <BotonImprimir
            type="button"
            size="sm"
            className="no-print"
            selector=".reporte-scroll"
            nombreArchivo="Reporte de ventas"
            horizontal
          />
        </div>

        <div className="no-print mb-4.5 grid grid-cols-2 gap-3.5">
          <KpiCard
            label="Ventas (filtro actual)"
            value={cargando ? "—" : procesosVista.length}
          />
          <KpiCard
            label="Ventas completadas + documentos"
            value={cargando ? "—" : totalCompletadasConDocumentos}
          />
        </div>

        <div className="no-print mb-4 flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={asesor}
              onChange={(e) => setAsesor(e.target.value)}
              placeholder="Buscar por asesor..."
              className="w-48 pl-8"
            />
          </div>

          <Select
            value={proyectoId || "todos"}
            onValueChange={(v) => setProyectoId(v === "todos" ? "" : v)}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Proyecto" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los proyectos</SelectItem>
              {proyectos.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <input
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="border-input bg-card focus:border-primary focus:ring-ring/15 h-9 rounded-md border px-3 text-sm outline-none focus:ring-3"
          />
          <span className="text-muted-foreground text-xs">a</span>
          <input
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className="border-input bg-card focus:border-primary focus:ring-ring/15 h-9 rounded-md border px-3 text-sm outline-none focus:ring-3"
          />

          <Select
            value={anio || "todos"}
            onValueChange={(v) => setAnio(v === "todos" ? "" : v)}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Año" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los años</SelectItem>
              {anios.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={mes || "todos"}
            onValueChange={(v) => setMes(v === "todos" ? "" : v)}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Mes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los meses</SelectItem>
              {MESES.map((nombre, i) => (
                <SelectItem key={nombre} value={String(i + 1).padStart(2, "0")}>
                  {nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={vista === "completadas" ? "default" : "outline"}
              onClick={() => setVista("completadas")}
            >
              Completadas
            </Button>
            <Button
              type="button"
              size="sm"
              variant={vista === "falta-documentos" ? "default" : "outline"}
              onClick={() => setVista("falta-documentos")}
            >
              Falta documentos
            </Button>
          </div>

          {hayFiltros && (
            <button
              type="button"
              onClick={limpiarFiltros}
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
        ) : procesosVista.length === 0 ? (
          <EmptyState
            title="No hay ventas con estos filtros"
            description="Probá cambiando el proyecto, el asesor, las fechas, el año, el mes o la vista."
          />
        ) : (
          <div className="border-border bg-card overflow-x-auto rounded-lg border print:overflow-visible! print:rounded-none! print:border-0! print:bg-white!">
            {/* Mismo formato que el reporte general de la intranet anterior: un bloque
                por proyecto con su título, filas alternadas, total del proyecto y, al
                final, el total general. */}
            <table className="reporte-ventas w-full text-[12px] print:text-[13px]!">
              <thead>
                <tr className="bg-muted text-left font-semibold whitespace-nowrap print:bg-[#f3f4f6]!">
                  <th className="px-2 py-2">Fecha</th>
                  <th className="w-[19%] min-w-48 px-2 py-2 print:min-w-0!">Cliente</th>
                  <th className="w-px px-2 py-2">Asesor</th>
                  <th className="w-px px-2 py-2">Venta en</th>
                  <th className="w-px px-2 py-2">Inmueble</th>
                  <th className="w-px px-2 py-2">Precio</th>
                  <th className="w-px px-2 py-2">Tipo venta</th>
                  <th className="w-[19%] px-2 py-2">Dato de venta</th>
                </tr>
              </thead>
              <tbody>
                {gruposPorProyecto.map(([proyecto, filas]) => {
                  const titulo = `Lotes vendidos ${proyecto}`.toLocaleUpperCase("es")
                  return (
                    <Fragment key={proyecto}>
                      <tr className="fila-titulo">
                        <td
                          colSpan={8}
                          className="px-2 pt-3 pb-1.5 text-center text-[12px] font-bold print:text-[13px]!"
                        >
                          {titulo}
                        </td>
                      </tr>
                      {filas.map((proceso, i) => (
                        <tr
                          key={proceso.id}
                          className={
                            i % 2 === 0 ? "bg-muted/40 print:bg-[#f9fafb]!" : undefined
                          }
                        >
                          <td className="px-2 py-2 whitespace-nowrap">
                            {formatearFecha(proceso.ventaNuevaAt)}
                          </td>
                          <td className="px-2 py-2 uppercase">
                            {proceso.cliName || "—"}
                          </td>
                          <td className="px-2 py-2">
                            {/* Cada asesor en su propia línea, sin partir el nombre. */}
                            {separarAsesores(proceso.cliAsesor).map((nombre, n) => (
                              <div key={n} className="whitespace-nowrap">
                                {nombre}
                              </div>
                            ))}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            {formatearLugarVenta(proceso.location)}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            {proceso.cliLote || "—"}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap tabular-nums">
                            {formatearMoneda(proceso.precioVenta ?? proceso.lotePrice)}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            {proceso.tipoVenta || "—"}
                          </td>
                          <td className="px-2 py-2">{datoDeVenta(proceso)}</td>
                        </tr>
                      ))}
                      <tr>
                        <td
                          colSpan={8}
                          className="px-2 pt-1.5 pb-3 text-[13px] font-bold print:text-[14px]!"
                        >
                          Total {titulo}: {filas.length}
                        </td>
                      </tr>
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="bg-muted print:bg-[#f3f4f6]!">
                  <td
                    colSpan={8}
                    className="px-2 py-2.5 text-[16px] font-bold print:text-[17px]!"
                  >
                    TOTAL LOTES VENDIDOS GENERALES: {procesosVista.length}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }
          .reporte-scroll {
            height: auto !important;
          }
          .reporte-scroll * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          @page {
            size: A4 landscape;
            margin: 8mm;
          }
          .reporte-ventas {
            color: #1f2937 !important;
          }
          .reporte-ventas tfoot {
            display: table-row-group;
          }
          .reporte-ventas tr {
            break-inside: avoid;
          }
          .reporte-ventas .fila-titulo {
            break-after: avoid;
          }
        }
      `}</style>
    </div>
  )
}

// "ANA PEREZ,LUIS TORRES" → ["ANA PEREZ", "LUIS TORRES"]; sin asesor, una raya.
function separarAsesores(texto: string | null | undefined): string[] {
  const nombres = (texto ?? "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
  return nombres.length ? nombres : ["—"]
}

// "Dato de venta" del reporte anterior: cómo nos contactó, el prospectador y el apoyo
// del proyecto en una sola columna. Ej.: "REFERIDO EXTERNO - AARÓN ANDRADE / KARINA COVEÑA".
function datoDeVenta(proceso: MiVenta): string {
  let texto = [
    medioContacto(proceso.comoNosContacto),
    nombreProspectador(proceso.prospectador),
  ]
    .filter(Boolean)
    .join(" - ")
  if (proceso.apoyoProyecto) texto += texto ? " / KARINA COVEÑA" : "KARINA COVEÑA"
  return texto || "—"
}

// Solo las opciones que solas no se entienden llevan su sección delante: "EXTERNO" →
// "REFERIDO EXTERNO", "PROYECTO" → "RÓTULO PROYECTO". Las demás (FACEBOOK EMPRESA,
// TIKTOK, CLAVE MAYO…) quedan tal cual.
const PREFIJO_SECCION: Record<string, string> = {
  REFERIDOS: "REFERIDO",
  ROTULOS: "RÓTULO",
}
function medioContacto(opcion: string | null | undefined): string {
  const valor = opcion?.trim()
  if (!valor) return ""
  const prefijo = PREFIJO_SECCION[seccionMedioContacto(valor) ?? ""]
  return prefijo ? `${prefijo} ${valor}` : valor
}

// Prospectador en mayúsculas; "Aaron Andrade" se escribe con tilde (AARÓN).
function nombreProspectador(nombre: string | null | undefined): string {
  return (nombre ?? "")
    .trim()
    .toLocaleUpperCase("es")
    .replace(/\bAARON(\s+ANDRADE)\b/g, "AARÓN$1")
}
