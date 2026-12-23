"use client"

import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  ChevronDown,
  ChevronRight,
  Coins,
  Layers,
  Loader2,
  Lock,
  Save,
  Wallet,
  Zap,
} from "lucide-react"

import { AlertBanner } from "@/components/shared/alert-banner"
import { useCan } from "@/components/shared/can"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar, FilterSearchInput } from "@/components/shared/filter-bar"
import { KpiCard } from "@/components/shared/kpi-card"
import { PageHeader } from "@/components/shared/page-header"
import { PillTabs } from "@/components/shared/pill-tabs"
import { Spinner } from "@/components/shared/spinner"
import { StatusBadge } from "@/components/shared/status-badge"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import {
  ComisionesApiError,
  cerrarComisiones,
  generarComisiones,
  guardarPreliminar,
  listarPreliminares,
  listarVentasMes,
  type FilaComision,
  type GeneracionComisiones,
  type VentaComision,
} from "@/lib/api/comisiones-api"
import {
  aNumero,
  comisionTotal,
  dinero,
  esRetirado,
  nombreMes,
  pagadaTotal,
  porPagarTotal,
  r2,
  recalcularFila,
  saldoTotal,
} from "@/lib/comisiones-calculos"
import { cn } from "@/lib/utils"

import {
  EstadoLoteBadge,
  SeccionesComisiones,
  SelectorPeriodo,
  hoyPeriodo,
} from "../comisiones-comun"

type Filtro =
  | "todos"
  | "PAGO COMPLETO"
  | "PAGO PARCIAL"
  | "SALDO"
  | "PENDIENTE"
  | "RETIRADO"
  | "DIFERENCIAS"

// Lote con diferencia: lo abonado a la fecha («Actual», de la carga de abonos) quedó por
// debajo de lo que ya tenía abonado el mes anterior. Pasa, por ejemplo, cuando el lote
// se retiró y ya no viene en el archivo de abonos, o cuando el archivo trae otro valor.
// Los lotes ya marcados como retirados no se señalan.
function tieneDiferencia(f: FilaComision): boolean {
  return !esRetirado(f.estado) && aNumero(f.actual) < aNumero(f.anterior) - 0.005
}

const COLUMNAS =
  "md:grid-cols-[28px_128px_92px_minmax(0,1.4fr)_104px_96px_96px_112px_104px_104px_104px]"

function mensaje(err: unknown, porDefecto: string) {
  return err instanceof ComisionesApiError ? err.message : porDefecto
}

function fechaInput(valor: string | null | undefined): string {
  if (!valor) return ""
  const d = new Date(valor)
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10)
}

type Beneficiario = {
  clave: string
  titulo: string
  nombre: (f: FilaComision) => string
  empresa: (f: FilaComision) => string
  pct: keyof FilaComision
  comision: keyof FilaComision
  pagada: keyof FilaComision
  porPagar: keyof FilaComision
  saldo: keyof FilaComision
  // Se puede editar la comisión (asesores y supervisor); IC e IG se calculan por su %.
  editaComision: boolean
}

const BENEFICIARIOS: Beneficiario[] = [
  {
    clave: "ic",
    titulo: "Inmobiliaria IC",
    nombre: () => "IC",
    empresa: () => "IC",
    pct: "porcentaje_ic_x_lote",
    comision: "comision_ic",
    pagada: "pagada_ic",
    porPagar: "por_pagar_ic",
    saldo: "saldo_ic",
    editaComision: false,
  },
  {
    clave: "ig",
    titulo: "Inmobiliaria IG",
    nombre: () => "IG",
    empresa: () => "IG",
    pct: "porcentaje_ig_x_lote",
    comision: "comision_ig",
    pagada: "pagada_ig",
    porPagar: "por_pagar_ig",
    saldo: "saldo_ig",
    editaComision: false,
  },
  ...([1, 2, 3, 4] as const).map<Beneficiario>((n) => ({
    clave: `a${n}`,
    titulo: `Asesor ${n}`,
    nombre: (f) => String(f[`asesor${n}`] ?? ""),
    empresa: (f) => String(f[`empresa${n}`] ?? ""),
    pct: `porcentaje_comision${n}`,
    comision: `comision_asesor${n}`,
    pagada: `pagada_a${n}`,
    porPagar: `por_pagar_asesor${n}`,
    saldo: `saldo_a${n}`,
    editaComision: true,
  })),
  {
    clave: "sup",
    titulo: "Supervisor",
    nombre: () => "Supervisor",
    empresa: () => "",
    pct: "porcentaje_supervisor",
    comision: "comision_sup",
    pagada: "pagada_sup",
    porPagar: "por_pagar_superv",
    saldo: "saldo_sup",
    editaComision: true,
  },
]

export function ProcesamientoContent() {
  const toast = useToast()
  const params = useSearchParams()
  const puedeEditar = useCan("comisiones:editar")
  const puedeCerrar = useCan("comisiones:cerrar")
  const inicial = hoyPeriodo()

  const [mes, setMes] = useState(params.get("mes") ?? inicial.mes)
  const [anio, setAnio] = useState(params.get("anio") ?? inicial.anio)
  const [preliminares, setPreliminares] = useState<number[]>([])
  const [cerrado, setCerrado] = useState(false)
  const [porGuardar, setPorGuardar] = useState<VentaComision[]>([])
  const [seleccion, setSeleccion] = useState<string>(params.get("preliminar") ?? "todos")
  const [fechaDesde, setFechaDesde] = useState("")
  const [fechaHasta, setFechaHasta] = useState("")

  const [filas, setFilas] = useState<FilaComision[]>([])
  const [generado, setGenerado] = useState(false)
  const [abonosUsado, setAbonosUsado] = useState<number | null>(null)
  const [base, setBase] = useState<GeneracionComisiones["base"]>()
  const [generando, setGenerando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [cerrando, setCerrando] = useState(false)
  const [confirmarCierre, setConfirmarCierre] = useState(false)

  const [filtro, setFiltro] = useState<Filtro>("todos")
  const [busqueda, setBusqueda] = useState("")
  const [abierta, setAbierta] = useState<string | null>(null)
  const autoCarga = useRef(false)

  // Preliminares ya guardados del período (y si el período está cerrado).
  useEffect(() => {
    listarPreliminares(mes, anio)
      .then((r) => {
        setPreliminares(r.preliminares)
        setCerrado(r.cerrado)
        setSeleccion((s) =>
          s !== "todos" && !r.preliminares.includes(Number(s)) ? "todos" : s
        )
      })
      .catch(() => {
        setPreliminares([])
        setCerrado(false)
      })
  }, [mes, anio])

  // Ventas del período sin guardar en Ventas del mes: no entran al cálculo.
  useEffect(() => {
    let vigente = true
    setPorGuardar([])
    listarVentasMes(mes, anio)
      .then((v) => vigente && setPorGuardar(v.filter((x) => !x.guardada)))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [mes, anio])

  async function procesar(objetivo?: string) {
    const sel = objetivo ?? seleccion
    if (sel === "todos" && (!fechaDesde || !fechaHasta)) {
      toast({
        variant: "warning",
        description:
          "Las fechas «Desde» y «Hasta» son obligatorias para generar un preliminar nuevo.",
      })
      return
    }
    setGenerando(true)
    try {
      const r = await generarComisiones(
        mes,
        anio,
        sel === "todos" ? "todos" : Number(sel)
      )
      const lista = r.data.map((f, i) => ({ ...f, row_id: `gen_${i}_${Date.now()}` }))
      setFilas(lista)
      setGenerado(true)
      setAbonosUsado(r.abonosPreliminarUsado)
      setBase(r.base)
      setAbierta(null)
      setFiltro("todos")
      if (lista[0]?.fecha_desde) setFechaDesde(fechaInput(lista[0].fecha_desde))
      if (lista[0]?.fecha_hasta) setFechaHasta(fechaInput(lista[0].fecha_hasta))
      toast({
        variant: "success",
        description: `${lista.length} registros obtenidos. ${
          r.abonosPreliminarUsado != null
            ? `Abonos de la carga #${r.abonosPreliminarUsado}.`
            : "Sin abonos cargados para este período."
        }`,
      })
    } catch (err) {
      toast({ variant: "error", description: mensaje(err, "Error al procesar") })
    } finally {
      setGenerando(false)
    }
  }

  // Si se llega con ?preliminar=N (desde otra pantalla), se carga ese borrador.
  useEffect(() => {
    const p = params.get("preliminar")
    if (p && !autoCarga.current && preliminares.includes(Number(p))) {
      autoCarga.current = true
      void procesar(p)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preliminares])

  function editar(rowId: string, cambios: Partial<FilaComision>) {
    setFilas((lista) =>
      lista.map((f) => (f.row_id === rowId ? recalcularFila({ ...f, ...cambios }) : f))
    )
  }

  const conteos = useMemo(() => {
    const c: Record<Filtro, number> = {
      todos: filas.length,
      "PAGO COMPLETO": 0,
      "PAGO PARCIAL": 0,
      SALDO: 0,
      PENDIENTE: 0,
      RETIRADO: 0,
      DIFERENCIAS: 0,
    }
    for (const f of filas) {
      const e = f.estado.toUpperCase().trim() as Filtro
      if (e in c) c[e] += 1
      if (tieneDiferencia(f)) c.DIFERENCIAS += 1
    }
    return c
  }, [filas])

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return filas.filter(
      (f) =>
        (filtro === "todos" ||
          (filtro === "DIFERENCIAS"
            ? tieneDiferencia(f)
            : f.estado.toUpperCase().trim() === filtro)) &&
        (!q ||
          f.inmueble.toLowerCase().includes(q) ||
          f.cliente.toLowerCase().includes(q) ||
          f.proyecto.toLowerCase().includes(q) ||
          [f.asesor1, f.asesor2, f.asesor3, f.asesor4].some((a) =>
            (a ?? "").toLowerCase().includes(q)
          ))
    )
  }, [filas, filtro, busqueda])

  const totales = useMemo(() => {
    const activas = filas.filter((f) => !esRetirado(f.estado))
    const suma = (fn: (f: FilaComision) => number) =>
      r2(activas.reduce((s, f) => s + fn(f), 0))
    return {
      lotes: activas.length,
      porPagar: suma(porPagarTotal),
      saldo: suma(saldoTotal),
      comision: suma(comisionTotal),
      pagada: suma(pagadaTotal),
      precio: suma((f) => aNumero(f.precio_venta)),
      actual: suma((f) => aNumero(f.actual)),
    }
  }, [filas])

  function datosEnvio() {
    return {
      rows: filas,
      mes_comision: mes,
      anio_comision: anio,
      fecha_desde: fechaDesde || null,
      fecha_hasta: fechaHasta || null,
    }
  }

  async function guardar() {
    if (!fechaDesde || !fechaHasta) {
      toast({
        variant: "warning",
        description:
          "Las fechas «Desde» y «Hasta» son obligatorias para guardar el preliminar.",
      })
      return
    }
    if (filas.length === 0) {
      toast({ variant: "warning", description: "No hay datos en el grid para guardar." })
      return
    }
    setGuardando(true)
    try {
      const r = await guardarPreliminar(datosEnvio())
      setPreliminares((p) => [...p, r.preliminar])
      setSeleccion(String(r.preliminar))
      toast({
        variant: "success",
        description: `Preliminar #${r.preliminar} guardado con ${r.total} registros.`,
      })
    } catch (err) {
      toast({
        variant: "error",
        description: mensaje(err, "No se pudo guardar el preliminar"),
      })
    } finally {
      setGuardando(false)
    }
  }

  async function cerrar() {
    setConfirmarCierre(false)
    setCerrando(true)
    try {
      const r = await cerrarComisiones(datosEnvio())
      setCerrado(true)
      toast({
        variant: "success",
        description: `Cierre ejecutado: ${r.totalCierre} registros en el cierre (${r.retiradosOmitidos} retirados omitidos), ${r.totalMes} pasan al mes siguiente.${
          r.cuotasAplicadas
            ? ` ${r.cuotasAplicadas} cuota(s) de descuentos o adicionales de asesores aplicada(s).`
            : ""
        }`,
      })
    } catch (err) {
      toast({
        variant: "error",
        description: mensaje(err, "No se pudo ejecutar el cierre"),
      })
    } finally {
      setCerrando(false)
    }
  }

  const editable = puedeEditar && !cerrado

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="grid grid-cols-1 gap-3 pb-4 sm:grid-cols-2 sm:gap-3.5 sm:pb-5 lg:grid-cols-4">
          <KpiCard
            label="Lotes"
            value={generado ? totales.lotes : "—"}
            trendLabel={`${nombreMes(mes)} ${anio}`}
            icon={
              <Layers
                className="text-status-reservado-fg size-[17px]"
                strokeWidth={1.8}
              />
            }
          />
          <KpiCard
            label="Comisión total"
            value={generado ? dinero(totales.comision) : "—"}
            trendLabel={`Pagada antes: ${generado ? dinero(totales.pagada) : "—"}`}
            icon={
              <Coins
                className="size-[17px] text-violet-600 dark:text-violet-300"
                strokeWidth={1.8}
              />
            }
          />
          <KpiCard
            label="A pagar este período"
            value={generado ? dinero(totales.porPagar) : "—"}
            trendLabel="Suma de por pagar"
            icon={
              <Wallet
                className="text-status-disponible-fg size-[17px]"
                strokeWidth={1.8}
              />
            }
          />
          <KpiCard
            label="Saldo pendiente"
            value={generado ? dinero(totales.saldo) : "—"}
            trendLabel="Queda para el mes siguiente"
          />
        </div>

        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Ventas · Comisiones"
            title="Procesamiento de comisiones"
            stackOnMobile
            actions={
              <SelectorPeriodo
                mes={mes}
                anio={anio}
                onChange={(m, a) => {
                  setMes(m)
                  setAnio(a)
                  setFilas([])
                  setGenerado(false)
                  setSeleccion("todos")
                }}
              />
            }
          />

          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <SeccionesComisiones mes={mes} anio={anio} />
          </FilterBar>

          {cerrado ? (
            <div className="bg-status-reservado-bg text-status-reservado-fg border-border flex items-center gap-2 border-b px-5 py-2.5 text-[12.5px] font-semibold">
              <Lock className="size-3.5" strokeWidth={2} />
              Este período ya tiene el cierre definitivo: solo se puede consultar.
            </div>
          ) : null}

          {generado && base ? (
            base.cerrado || !base.hayPrevios ? (
              <p className="text-muted-foreground border-border border-b px-5 py-2.5 text-[12.5px]">
                Saldos tomados del cierre de {nombreMes(base.mes)} {base.anio}:{" "}
                {base.lotes} lotes.
              </p>
            ) : (
              <div className="border-border border-b px-5 py-3">
                <AlertBanner
                  variant="warning"
                  title={`${nombreMes(base.mes)} ${base.anio} no tiene cierre definitivo`}
                >
                  {base.lotes > 0
                    ? `Los ${base.lotes} saldos son una estimación con su último preliminar.`
                    : "No hay saldos anteriores en este cálculo."}{" "}
                  Cierra ese mes y vuelve a generar: hasta entonces no podrás cerrar este
                  período.
                </AlertBanner>
              </div>
            )
          ) : null}

          {!cerrado && porGuardar.length > 0 ? (
            <div className="border-border border-b px-5 py-3">
              <AlertBanner
                variant="warning"
                title={`${porGuardar.length} venta(s) no entran al cálculo: faltan guardar`}
              >
                {porGuardar
                  .map((v) => `${v.lote} (${v.asesor || "sin asesor"})`)
                  .join(", ")}
                .{" "}
                <Link
                  href={`/ventas/comisiones/ventas?mes=${mes}&anio=${anio}`}
                  className="font-bold underline"
                >
                  Guárdalas en Ventas del mes
                </Link>{" "}
                y genera un preliminar nuevo: los ya guardados no cambian.
              </AlertBanner>
            </div>
          ) : null}

          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
            <label className="text-muted-foreground flex flex-col gap-1 text-[11px] font-semibold">
              Preliminar
              <Select value={seleccion} onValueChange={setSeleccion}>
                <SelectTrigger className="bg-card h-[38px] w-full min-w-[11rem] text-[12.5px] sm:w-auto">
                  <SelectValue placeholder="Preliminar" />
                </SelectTrigger>
                <SelectContent>
                  {cerrado ? null : <SelectItem value="todos">Generar nuevo</SelectItem>}
                  {preliminares.map((p) => (
                    <SelectItem key={p} value={String(p)}>
                      Preliminar #{p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="text-muted-foreground flex flex-col gap-1 text-[11px] font-semibold">
              Desde
              <input
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                disabled={cerrado}
                className="border-input bg-card h-[38px] rounded-md border px-3 text-[12.5px] outline-none disabled:opacity-50"
              />
            </label>
            <label className="text-muted-foreground flex flex-col gap-1 text-[11px] font-semibold">
              Hasta
              <input
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                disabled={cerrado}
                className="border-input bg-card h-[38px] rounded-md border px-3 text-[12.5px] outline-none disabled:opacity-50"
              />
            </label>
            <div className="flex flex-wrap gap-2.5 sm:ml-auto">
              <Button
                type="button"
                size="sm"
                disabled={generando}
                onClick={() => void procesar()}
              >
                {generando ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Zap className="size-3.5" strokeWidth={2} />
                )}
                Procesar y generar datos
              </Button>
              {editable ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={guardando || filas.length === 0}
                  onClick={guardar}
                >
                  {guardando ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Save className="size-3.5" strokeWidth={1.8} />
                  )}
                  Guardar preliminar
                </Button>
              ) : null}
              {puedeCerrar && !cerrado ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={cerrando || filas.length === 0}
                  onClick={() => setConfirmarCierre(true)}
                >
                  {cerrando ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Lock className="size-3.5" strokeWidth={1.8} />
                  )}
                  Cierre de comisiones
                </Button>
              ) : null}
            </div>
          </FilterBar>

          {generando ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : !generado ? (
            <div className="p-4">
              <EmptyState
                title="Aún no hay datos procesados"
                description={
                  cerrado
                    ? "Elige un preliminar y pulsa «Procesar y generar datos» para consultarlo."
                    : "Elige las fechas del período y pulsa «Procesar y generar datos»: se toman los saldos del mes anterior, las ventas nuevas, los cambios de lote y la última carga de abonos."
                }
                dashed
              />
            </div>
          ) : (
            <>
              <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <PillTabs
                  value={filtro}
                  onChange={(id) => setFiltro(id as Filtro)}
                  tabs={[
                    { id: "todos", label: `Todos (${conteos.todos})` },
                    {
                      id: "PAGO COMPLETO",
                      label: `Completo (${conteos["PAGO COMPLETO"]})`,
                    },
                    { id: "PAGO PARCIAL", label: `Parcial (${conteos["PAGO PARCIAL"]})` },
                    { id: "SALDO", label: `Saldo (${conteos.SALDO})` },
                    { id: "PENDIENTE", label: `Pendiente (${conteos.PENDIENTE})` },
                    { id: "RETIRADO", label: `Retirado (${conteos.RETIRADO})` },
                    {
                      id: "DIFERENCIAS",
                      label: `Con diferencias (${conteos.DIFERENCIAS})`,
                    },
                  ]}
                />
                <FilterSearchInput
                  value={busqueda}
                  onChange={setBusqueda}
                  placeholder="Lote, cliente, asesor o proyecto…"
                  className="w-full flex-none sm:ml-auto sm:w-64"
                />
              </FilterBar>

              <p className="text-muted-foreground border-border border-b px-5 py-2 text-[12px]">
                {abonosUsado != null
                  ? `«Actual» tomado de la carga de abonos #${abonosUsado} del período.`
                  : "Este período no tiene abonos cargados: «Actual» queda en cero."}
                {conteos.DIFERENCIAS > 0 ? (
                  <span className="text-destructive font-semibold">
                    {" "}
                    {conteos.DIFERENCIAS} lote(s) con «Actual» menor que «Anterior»:
                    revisa si están retirados o si el archivo de abonos trae otro valor.
                  </span>
                ) : null}
              </p>

              {visibles.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title="Sin resultados"
                    description="Ajusta el filtro o la búsqueda."
                    dashed
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-[1180px]">
                    <div
                      className={cn(
                        "text-muted-foreground border-border hidden gap-3 border-b px-5 py-2.5 text-[10.5px] font-bold tracking-wider md:grid",
                        COLUMNAS
                      )}
                    >
                      <span />
                      <span>ESTADO</span>
                      <span>LOTE</span>
                      <span>CLIENTE</span>
                      <span className="text-right">PRECIO</span>
                      <span className="text-right">10%</span>
                      <span className="text-right">ANTERIOR</span>
                      <span className="text-right">ACTUAL</span>
                      <span className="text-right">COMISIÓN</span>
                      <span className="text-right">A PAGAR</span>
                      <span className="text-right">SALDO</span>
                    </div>
                    <ul>
                      {visibles.map((f) => {
                        const id = f.row_id!
                        const expandida = abierta === id
                        const pendiente = f.estado.toUpperCase().trim() === "PENDIENTE"
                        const diferencia = tieneDiferencia(f)
                        return (
                          <Fragment key={id}>
                            <li
                              className={cn(
                                "border-border grid grid-cols-1 items-center gap-1 border-b px-5 py-2.5 md:gap-3",
                                COLUMNAS,
                                pendiente && "bg-status-reservado-bg/40",
                                diferencia &&
                                  "bg-destructive/5 shadow-[inset_3px_0_0_var(--destructive)]",
                                esRetirado(f.estado) && "text-muted-foreground opacity-60"
                              )}
                            >
                              <button
                                type="button"
                                aria-label={expandida ? "Contraer" : "Ver detalle"}
                                onClick={() => setAbierta(expandida ? null : id)}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                {expandida ? (
                                  <ChevronDown className="size-4" />
                                ) : (
                                  <ChevronRight className="size-4" />
                                )}
                              </button>
                              <span className="flex flex-col items-start gap-1">
                                <EstadoLoteBadge estado={f.estado} />
                                {f.is_cambio ? (
                                  <StatusBadge variant="hipotecado">Cambio</StatusBadge>
                                ) : f.is_nueva_venta ? (
                                  <StatusBadge variant="nuevo">Nueva</StatusBadge>
                                ) : null}
                                {diferencia ? (
                                  <span
                                    className="text-destructive text-[11px] font-bold"
                                    title={`Abonado a la fecha (${dinero(aNumero(f.actual))}) menor que el del mes anterior (${dinero(aNumero(f.anterior))}). ¿Lote retirado o falta en el archivo de abonos?`}
                                  >
                                    ⚠ Revisar
                                  </span>
                                ) : null}
                              </span>
                              <span className="font-mono text-[12.5px] font-bold">
                                {f.inmueble}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-[13px] font-semibold uppercase">
                                  {f.cliente}
                                </span>
                                <span className="text-muted-foreground block truncate text-[11.5px]">
                                  {f.proyecto}
                                </span>
                              </span>
                              <span className="font-mono text-[12.5px] md:text-right">
                                {dinero(aNumero(f.precio_venta))}
                              </span>
                              <span className="font-mono text-[12.5px] md:text-right">
                                {dinero(aNumero(f.diez_porciento))}
                              </span>
                              <span className="font-mono text-[12.5px] md:text-right">
                                {dinero(aNumero(f.anterior))}
                              </span>
                              <span className="md:text-right">
                                {editable ? (
                                  <NumeroEditable
                                    valor={aNumero(f.actual)}
                                    onCambio={(v) => editar(id, { actual: v })}
                                    ancho="w-[104px]"
                                    etiqueta="Actual"
                                  />
                                ) : (
                                  <span className="font-mono text-[12.5px]">
                                    {dinero(aNumero(f.actual))}
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-[12.5px] md:text-right">
                                {dinero(comisionTotal(f))}
                              </span>
                              <span className="font-mono text-[12.5px] font-bold md:text-right">
                                {dinero(porPagarTotal(f))}
                              </span>
                              <span className="font-mono text-[12.5px] md:text-right">
                                {dinero(saldoTotal(f))}
                              </span>
                            </li>
                            {expandida ? (
                              <li className="bg-muted/40 border-border border-b px-5 py-4">
                                <DetalleFila
                                  fila={f}
                                  editable={editable}
                                  onEditar={(c) => editar(id, c)}
                                />
                              </li>
                            ) : null}
                          </Fragment>
                        )
                      })}
                      <li
                        className={cn(
                          "bg-muted/60 grid grid-cols-1 items-center gap-1 px-5 py-3 text-[12.5px] font-bold md:gap-3",
                          COLUMNAS
                        )}
                      >
                        <span />
                        <span />
                        <span />
                        <span>TOTAL ({totales.lotes} lotes)</span>
                        <span className="font-mono md:text-right">
                          {dinero(totales.precio)}
                        </span>
                        <span />
                        <span />
                        <span className="font-mono md:text-right">
                          {dinero(totales.actual)}
                        </span>
                        <span className="font-mono md:text-right">
                          {dinero(totales.comision)}
                        </span>
                        <span className="font-mono md:text-right">
                          {dinero(totales.porPagar)}
                        </span>
                        <span className="font-mono md:text-right">
                          {dinero(totales.saldo)}
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        abierto={confirmarCierre}
        titulo={`¿Cerrar las comisiones de ${nombreMes(mes)} ${anio}?`}
        descripcion={`Se guardarán ${filas.filter((f) => !esRetirado(f.estado)).length} registros en el cierre definitivo y los lotes con saldo o pendientes pasarán al mes siguiente. Esta acción no se puede deshacer.`}
        textoConfirmar="Cerrar período"
        destructivo
        onConfirmar={cerrar}
        onCancelar={() => setConfirmarCierre(false)}
      />
    </div>
  )
}

// Input numérico que solo confirma el valor al salir del campo / pulsar Enter, para no
// recalcular la fila (y perder el foco) en cada tecla.
function NumeroEditable({
  valor,
  onCambio,
  ancho = "w-24",
  etiqueta,
}: {
  valor: number
  onCambio: (n: number) => void
  ancho?: string
  etiqueta: string
}) {
  const [texto, setTexto] = useState(String(valor))
  useEffect(() => setTexto(String(valor)), [valor])

  function confirmar() {
    const n = aNumero(texto.replace(",", "."))
    if (n !== valor) onCambio(n)
    else setTexto(String(valor))
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={etiqueta}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur()
      }}
      className={cn(
        "border-input bg-card focus:border-primary focus:ring-ring/15 h-8 rounded-md border px-2 text-right font-mono text-[12.5px] outline-none focus:ring-3",
        ancho
      )}
    />
  )
}

function DetalleFila({
  fila,
  editable,
  onEditar,
}: {
  fila: FilaComision
  editable: boolean
  onEditar: (c: Partial<FilaComision>) => void
}) {
  const estado = fila.estado.toUpperCase().trim()
  const manual = estado === "PENDIENTE" || estado === "RETIRADO" ? estado : "AUTO"

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <label className="text-muted-foreground flex flex-col gap-1 text-[11px] font-semibold">
          Estado del lote
          <Select
            value={manual}
            disabled={!editable}
            onValueChange={(v) =>
              onEditar(
                v === "AUTO"
                  ? { estado: "SALDO", is_historico_pendiente: false }
                  : { estado: v, is_historico_pendiente: false }
              )
            }
          >
            <SelectTrigger className="bg-card h-[38px] w-full text-[12.5px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="AUTO">Automático (según saldos)</SelectItem>
              <SelectItem value="PENDIENTE">Pendiente (no se paga)</SelectItem>
              <SelectItem value="RETIRADO">Retirado (excluir)</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="text-muted-foreground flex flex-col gap-1 text-[11px] font-semibold">
          Observaciones
          <Input
            value={fila.observaciones ?? ""}
            disabled={!editable}
            onChange={(e) => onEditar({ observaciones: e.target.value })}
            className="h-[38px] text-[12.5px]"
          />
        </label>
      </div>

      <div className="border-border overflow-x-auto rounded-md border">
        <table className="w-full min-w-[760px] text-[12.5px]">
          <thead>
            <tr className="bg-muted/60 text-muted-foreground text-left text-[10.5px] font-bold tracking-wider">
              <th className="px-3 py-2">BENEFICIARIO</th>
              <th className="px-3 py-2">EMPRESA</th>
              <th className="px-3 py-2 text-right">%</th>
              <th className="px-3 py-2 text-right">COMISIÓN</th>
              <th className="px-3 py-2 text-right">PAGADA</th>
              <th className="px-3 py-2 text-right">A PAGAR</th>
              <th className="px-3 py-2 text-right">SALDO</th>
            </tr>
          </thead>
          <tbody>
            {BENEFICIARIOS.map((b) => {
              const comision = aNumero(fila[b.comision])
              const nombre = b.nombre(fila)
              // Asesores sin nombre y sin comisión: no aportan filas vacías.
              if (b.clave.startsWith("a") && !nombre && comision === 0) return null
              return (
                <tr key={b.clave} className="border-border border-t">
                  <td className="px-3 py-1.5">
                    <span className="block font-semibold">{nombre || b.titulo}</span>
                    <span className="text-muted-foreground text-[11px]">{b.titulo}</span>
                  </td>
                  <td className="px-3 py-1.5">{b.empresa(fila) || "—"}</td>
                  <td className="px-3 py-1.5 text-right font-mono">
                    {aNumero(fila[b.pct])}%
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {editable && b.editaComision ? (
                      <NumeroEditable
                        valor={comision}
                        etiqueta={`Comisión ${b.titulo}`}
                        onCambio={(v) =>
                          onEditar({ [b.comision]: v } as Partial<FilaComision>)
                        }
                      />
                    ) : (
                      <span className="font-mono">{dinero(comision)}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {editable ? (
                      <NumeroEditable
                        valor={aNumero(fila[b.pagada])}
                        etiqueta={`Pagada ${b.titulo}`}
                        onCambio={(v) =>
                          onEditar({ [b.pagada]: v } as Partial<FilaComision>)
                        }
                      />
                    ) : (
                      <span className="font-mono">{dinero(aNumero(fila[b.pagada]))}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono font-bold">
                    {dinero(aNumero(fila[b.porPagar]))}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono">
                    {dinero(aNumero(fila[b.saldo]))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
