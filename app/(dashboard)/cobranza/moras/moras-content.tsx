"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Percent,
  Download,
  History,
  Pencil,
  PhoneOff,
  RefreshCcw,
  Undo2,
  UserMinus,
  Users,
  Wallet,
} from "lucide-react"

import { Can, useCan } from "@/components/shared/can"
import { RowActionButton, RowActions } from "@/components/shared/row-actions"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar, FilterSearchInput } from "@/components/shared/filter-bar"
import { KpiCard } from "@/components/shared/kpi-card"
import { PageHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  CobranzaApiError,
  cobranzaApi,
  type CorteCartera,
  type FilaCartera,
  type RespuestaCartera,
  type TramoCobranza,
  celularEfectivo,
  interesMora,
  interesSap,
  valorVencidoEfectivo,
  valorVencidoSap,
  vencidoEfectivo,
} from "@/lib/api/cobranza-api"
import { descargarCarteraExcel } from "@/lib/cobranza-reporte"
import { cn } from "@/lib/utils"

import { AjusteCarteraSheet, type ModoAjuste } from "./ajuste-cartera-sheet"
import { HistorialLineaSheet } from "./historial-linea-sheet"

const POR_PAGINA = 20
const TODOS = "todos"

// Color por días de mora del tramo (no por su código, que se puede renombrar): de
// "por vencer" en azul a "más de 90" en rojo lleno.
function estiloTramo(diasDesde: number | null | undefined): string {
  if (diasDesde === null || diasDesde === undefined)
    return "bg-muted text-muted-foreground"
  if (diasDesde <= 0) return "bg-status-hipotecado-bg text-status-hipotecado-fg"
  if (diasDesde < 30) return "bg-status-reservado-bg text-status-reservado-fg"
  if (diasDesde <= 60) return "bg-status-reservado text-white"
  if (diasDesde <= 90) return "bg-status-bloqueado-bg text-status-bloqueado-fg"
  return "bg-status-bloqueado text-white"
}

function dinero(valor: string | number | null | undefined, decimales = 2) {
  const n = Number(valor)
  if (valor === null || valor === undefined || Number.isNaN(n)) return "—"
  return new Intl.NumberFormat("es-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(n)
}

function fechaCorta(valor: string | null) {
  if (!valor) return "—"
  const [a, m, d] = valor.slice(0, 10).split("-")
  return `${d}/${m}/${a}`
}

function hora(valor: string | null) {
  if (!valor) return ""
  const f = new Date(valor)
  return Number.isNaN(f.getTime())
    ? ""
    : f.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })
}

function rangoTramo(t: TramoCobranza) {
  if (t.dias_desde <= 0) return `cuota en ${-t.dias_desde} días o menos`
  return t.dias_hasta === null
    ? `${t.dias_desde} días o más`
    : `${t.dias_desde} a ${t.dias_hasta} días de mora`
}

function TramoBadge({
  diasDesde,
  nombre,
}: {
  // dias_desde del tramo; null = sin tramo (al día o quitado)
  diasDesde: number | null | undefined
  nombre: string
}) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap",
        estiloTramo(diasDesde)
      )}
    >
      {nombre}
    </span>
  )
}

// Celular al que se envía (el corregido a mano en color, con el de SAP en el título).
function Celular({ fila }: { fila: FilaCartera }) {
  const celular = celularEfectivo(fila)
  if (celular) {
    const editado = fila.telefono_ajustado !== null
    return (
      <span
        className={cn("font-mono text-[12px]", editado && "text-primary font-semibold")}
        title={
          editado
            ? `Editado (en SAP: ${fila.telefono ?? fila.telefono_sap ?? "sin teléfono"})`
            : undefined
        }
      >
        {celular}
      </span>
    )
  }
  return (
    <span
      className="text-status-bloqueado-fg inline-flex items-center gap-1 text-[11.5px] font-semibold"
      title={fila.telefono_sap ? `En SAP: ${fila.telefono_sap}` : "Sin teléfono en SAP"}
    >
      <PhoneOff className="size-3.5" strokeWidth={1.8} />
      Sin celular
    </span>
  )
}

// Un monto que se puede corregir a mano: el vigente (en color si se corrigió) y, si se
// corrigió, el de SAP tachado debajo.
function Monto({
  valor,
  sap,
  corregido,
  negrita = false,
  vacioSiCero = false,
  motivo,
}: {
  valor: number
  sap: number
  corregido: boolean
  negrita?: boolean
  vacioSiCero?: boolean
  motivo?: string | null
}) {
  return (
    <div className="text-right">
      <div
        className={cn(
          "font-mono",
          negrita ? "font-bold" : "",
          corregido && "text-primary font-semibold",
          !corregido && vacioSiCero && valor === 0 && "text-muted-foreground"
        )}
        title={corregido ? `Corregido: ${motivo ?? ""}` : undefined}
      >
        {vacioSiCero && valor === 0 && !corregido ? "—" : dinero(valor)}
      </div>
      {corregido ? (
        <div className="text-muted-foreground font-mono text-[11px] line-through">
          {dinero(sap)}
        </div>
      ) : null}
    </div>
  )
}

function CeldasValores({ fila }: { fila: FilaCartera }) {
  const corregidoVencido = fila.valor_vencido_ajustado !== null
  const corregidoInteres = fila.interes_ajustado !== null
  return (
    <>
      <Monto
        valor={vencidoEfectivo(fila)}
        sap={Number(fila.valor_vencido) || 0}
        corregido={corregidoVencido}
        motivo={fila.motivo_ajuste}
      />
      <Monto
        valor={interesMora(fila)}
        sap={interesSap(fila)}
        corregido={corregidoInteres}
        vacioSiCero
        motivo={fila.motivo_ajuste}
      />
      <Monto
        valor={valorVencidoEfectivo(fila)}
        sap={valorVencidoSap(fila)}
        corregido={corregidoVencido || corregidoInteres}
        negrita
        motivo={fila.motivo_ajuste}
      />
    </>
  )
}

export function MorasContent() {
  const toast = useToast()
  const [datos, setDatos] = useState<RespuestaCartera | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cortes, setCortes] = useState<CorteCartera[]>([])
  const [tramos, setTramos] = useState<TramoCobranza[]>([])
  const [corteElegido, setCorteElegido] = useState<number | null>(null)
  const [enCurso, setEnCurso] = useState<CorteCartera | null>(null)

  const [tramo, setTramo] = useState(TODOS)
  const [proyecto, setProyecto] = useState(TODOS)
  const [telefono, setTelefono] = useState(TODOS)
  const [busqueda, setBusqueda] = useState("")
  const [incluirAlDia, setIncluirAlDia] = useState(false)
  const [tipoCredito, setTipoCredito] = useState(TODOS)
  const [verQuitados, setVerQuitados] = useState(false)
  const [pagina, setPagina] = useState(1)
  // Último cliente quitado: se ofrece "Deshacer" unos segundos.
  const [recienQuitado, setRecienQuitado] = useState<FilaCartera | null>(null)
  const [historialDe, setHistorialDe] = useState<FilaCartera | null>(null)
  const [ajuste, setAjuste] = useState<{ fila: FilaCartera; modo: ModoAjuste } | null>(
    null
  )
  const puedePreparar = useCan("cobranza:preparar")

  const diasTramo = useCallback(
    (codigo: string | null) =>
      codigo ? (tramos.find((t) => t.codigo === codigo)?.dias_desde ?? null) : null,
    [tramos]
  )

  const nombreTramo = useCallback(
    (codigo: string | null) =>
      codigo ? (tramos.find((t) => t.codigo === codigo)?.nombre ?? codigo) : "Al día",
    [tramos]
  )

  const cargarCortes = useCallback(() => {
    cobranzaApi
      .cortes()
      .then((lista) => {
        setCortes(lista)
        setEnCurso(lista.find((c) => c.estado === "procesando") ?? null)
      })
      .catch(() => undefined)
  }, [])

  const cargar = useCallback(() => {
    setError(null)
    setDatos(null)
    // Se trae todo el corte (incluidos los clientes al día) y se filtra en pantalla.
    cobranzaApi
      .cartera({ corte: corteElegido, todos: true })
      .then(setDatos)
      .catch((err) =>
        setError(
          err instanceof CobranzaApiError ? err.message : "No se pudo cargar la cartera."
        )
      )
  }, [corteElegido])

  useEffect(() => {
    cobranzaApi
      .tramos()
      .then(setTramos)
      .catch(() => undefined)
    cargarCortes()
  }, [cargarCortes])

  useEffect(() => {
    cargar()
  }, [cargar])

  // Mientras SAP se está leyendo, se consulta el corte cada 5 s hasta que termina.
  useEffect(() => {
    if (!enCurso) return
    const id = window.setInterval(() => {
      cobranzaApi
        .corte(enCurso.id)
        .then((corte) => {
          if (corte.estado === "procesando") return
          setEnCurso(null)
          cargarCortes()
          if (corte.estado === "completo") {
            toast({ variant: "success", description: "Cartera actualizada desde SAP." })
            setCorteElegido(null)
            cargar()
          } else {
            toast({
              variant: "error",
              title: "No se pudo leer SAP",
              description: corte.error ?? "Intenta de nuevo más tarde.",
            })
          }
        })
        .catch(() => undefined)
    }, 5000)
    return () => window.clearInterval(id)
  }, [enCurso, cargar, cargarCortes, toast])

  async function actualizar() {
    try {
      const corte = await cobranzaApi.actualizar()
      if (corte?.estado === "procesando") {
        setEnCurso(corte)
        toast({
          variant: "info",
          description:
            "Leyendo SAP. Puede tardar unos minutos; la lista se actualiza sola.",
        })
      }
    } catch (err) {
      toast({
        variant: "error",
        title: "No se pudo iniciar la actualización",
        description: err instanceof CobranzaApiError ? err.message : "Intenta de nuevo.",
      })
    }
  }

  const filas = useMemo(() => datos?.filas ?? [], [datos])
  // Los quitados de la lista no cuentan en nada; se ven aparte con "Ver quitados".
  const activas = useMemo(() => filas.filter((f) => !f.excluido), [filas])
  const quitados = useMemo(() => filas.filter((f) => f.excluido), [filas])
  const cobrables = useMemo(() => activas.filter((f) => f.tramo), [activas])
  const tiposCredito = useMemo(
    () =>
      Array.from(
        new Set(filas.map((f) => f.tipo_credito).filter((t): t is string => Boolean(t)))
      ).sort(),
    [filas]
  )

  const filtradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase()
    const base = verQuitados ? quitados : incluirAlDia ? activas : cobrables
    return base.filter(
      (f) =>
        (verQuitados || tramo === TODOS || f.tramo === tramo) &&
        (proyecto === TODOS || f.proyecto === proyecto) &&
        (tipoCredito === TODOS || f.tipo_credito === tipoCredito) &&
        (telefono === TODOS ||
          (telefono === "valido" ? celularEfectivo(f) : !celularEfectivo(f))) &&
        (!termino ||
          f.lote.toLowerCase().includes(termino) ||
          (f.cliente ?? "").toLowerCase().includes(termino) ||
          (f.card_code ?? "").toLowerCase().includes(termino))
    )
  }, [
    activas,
    quitados,
    cobrables,
    verQuitados,
    incluirAlDia,
    tramo,
    proyecto,
    tipoCredito,
    telefono,
    busqueda,
  ])

  useEffect(
    () => setPagina(1),
    [tramo, proyecto, tipoCredito, telefono, busqueda, incluirAlDia, verQuitados, datos]
  )

  // Reemplaza la fila ajustada sin volver a cargar todo el corte.
  function actualizarFila(fila: FilaCartera) {
    setDatos((d) =>
      d
        ? { ...d, filas: d.filas.map((f) => (f.id === fila.id ? { ...f, ...fila } : f)) }
        : d
    )
  }

  useEffect(() => {
    if (!recienQuitado) return
    const id = window.setTimeout(() => setRecienQuitado(null), 15000)
    return () => window.clearTimeout(id)
  }, [recienQuitado])

  function despuesDeAjustar(fila: FilaCartera) {
    actualizarFila(fila)
    setRecienQuitado(fila.excluido ? fila : null)
  }

  async function volverAIncluir(fila: FilaCartera) {
    setRecienQuitado(null)
    try {
      actualizarFila(await cobranzaApi.ajustar(fila.id, { excluido: false }))
      toast({ variant: "success", description: "Cliente incluido de nuevo en la lista." })
    } catch (err) {
      toast({
        variant: "error",
        title: "No se pudo incluir",
        description: err instanceof CobranzaApiError ? err.message : "Intenta de nuevo.",
      })
    }
  }

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA))
  const paginaActual = Math.min(pagina, totalPaginas)
  const inicio = (paginaActual - 1) * POR_PAGINA
  const visibles = filtradas.slice(inicio, inicio + POR_PAGINA)

  const enMora = cobrables.filter((f) => f.dias_mora > 0)
  const valorVencido = enMora.reduce((s, f) => s + valorVencidoEfectivo(f), 0)
  const interesEnMora = enMora.reduce((s, f) => s + interesMora(f), 0)
  // Total de lo que se está viendo (todas las páginas, con los filtros aplicados).
  const totalFiltrado = filtradas.reduce((s, f) => s + valorVencidoEfectivo(f), 0)
  const vencidoFiltrado = filtradas.reduce((s, f) => s + vencidoEfectivo(f), 0)
  const interesFiltrado = filtradas.reduce((s, f) => s + interesMora(f), 0)
  const sinCelular = cobrables.filter((f) => !celularEfectivo(f)).length
  const porTramo = (codigo: string) => cobrables.filter((f) => f.tramo === codigo)

  const corte = datos?.corte ?? null
  const cortesCompletos = cortes.filter((c) => c.estado === "completo")
  // Solo el corte más reciente se puede ajustar; los anteriores son historial.
  const editable =
    puedePreparar && corte !== null && (cortesCompletos[0]?.id ?? corte.id) === corte.id

  // Historial: siempre. Editar, quitar y volver a incluir: solo en el corte más
  // reciente y con permiso para preparar.
  function acciones(f: FilaCartera) {
    const historial = (
      <RowActionButton
        icon={<History className="size-3.5" strokeWidth={1.8} />}
        label="Historial de cambios"
        onClick={() => setHistorialDe(f)}
      />
    )
    if (!editable) return <RowActions className="justify-end">{historial}</RowActions>
    return (
      <RowActions className="justify-end">
        {historial}
        {f.excluido ? (
          <RowActionButton
            icon={<Undo2 className="size-3.5" strokeWidth={1.8} />}
            label="Volver a incluir"
            onClick={() => void volverAIncluir(f)}
          />
        ) : (
          <>
            <RowActionButton
              icon={<Pencil className="size-3.5" strokeWidth={1.8} />}
              label="Editar valores y celular"
              onClick={() => setAjuste({ fila: f, modo: "editar" })}
            />
            <RowActionButton
              icon={<UserMinus className="size-3.5" strokeWidth={1.8} />}
              label="Quitar de la lista"
              variant="danger"
              onClick={() => setAjuste({ fila: f, modo: "quitar" })}
            />
          </>
        )}
      </RowActions>
    )
  }

  function exportar() {
    if (!corte) return
    descargarCarteraExcel({
      filas: filtradas,
      fechaCorte: corte.fecha,
      nombreTramo,
      filtros: [
        tramo !== TODOS ? `Tramo: ${nombreTramo(tramo)}` : "",
        proyecto !== TODOS ? `Proyecto: ${proyecto}` : "",
        tipoCredito !== TODOS ? `Tipo de crédito: ${tipoCredito}` : "",
        verQuitados ? "Solo quitados de la lista" : "",
        telefono === "valido" ? "Con celular" : telefono === "sin" ? "Sin celular" : "",
        busqueda.trim() ? `Búsqueda: ${busqueda.trim()}` : "",
        incluirAlDia ? "Incluye clientes al día" : "",
      ].filter(Boolean),
    })
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="mb-4 grid grid-cols-2 gap-3 sm:mb-5 sm:gap-3.5 lg:grid-cols-4">
          <KpiCard
            label="Clientes en mora"
            value={datos ? enMora.length.toLocaleString("es-EC") : "—"}
            icon={<Users className="text-primary size-[18px]" strokeWidth={1.7} />}
          />
          <KpiCard
            label="Total vencido"
            value={datos ? dinero(valorVencido, 0) : "—"}
            trendLabel="Vencido + interés de mora"
            icon={<Wallet className="text-primary size-[18px]" strokeWidth={1.7} />}
          />
          <KpiCard
            label="Interés de mora"
            value={datos ? dinero(interesEnMora, 0) : "—"}
            trendLabel="Incluido en el total vencido"
            icon={<Percent className="text-primary size-[18px]" strokeWidth={1.7} />}
          />
          <KpiCard
            label="Sin celular válido"
            value={datos ? sinCelular.toLocaleString("es-EC") : "—"}
            trendLabel={sinCelular > 0 ? "Corregir en SAP" : undefined}
            icon={<PhoneOff className="text-primary size-[18px]" strokeWidth={1.7} />}
          />
        </div>

        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Cobranza"
            title="Moras"
            actions={
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!corte || filtradas.length === 0}
                  onClick={exportar}
                >
                  <Download className="size-3.5" strokeWidth={1.8} />
                  Exportar a Excel
                </Button>
                <Can permiso="cobranza:preparar">
                  <Button
                    size="sm"
                    disabled={enCurso !== null}
                    onClick={() => void actualizar()}
                  >
                    <RefreshCcw
                      className={cn("size-3.5", enCurso && "animate-spin")}
                      strokeWidth={1.8}
                    />
                    {enCurso ? "Leyendo SAP…" : "Actualizar desde SAP"}
                  </Button>
                </Can>
              </div>
            }
          />

          <div className="border-border text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 text-[12px] sm:px-6.5">
            {corte ? (
              <span>
                Corte del <b className="text-foreground">{fechaCorta(corte.fecha)}</b>
                {corte.terminado_at ? ` · ${hora(corte.terminado_at)}` : ""} ·{" "}
                {corte.origen === "manual"
                  ? `actualizado por ${corte.iniciado_por ?? "un usuario"}`
                  : "automático"}{" "}
                · {corte.total_ordenes.toLocaleString("es-EC")} órdenes abiertas en SAP
              </span>
            ) : null}
            {cortesCompletos.length > 1 ? (
              <Select
                value={String(corteElegido ?? corte?.id ?? "")}
                onValueChange={(v) => setCorteElegido(Number(v) || null)}
              >
                <SelectTrigger className="bg-card h-8 w-44 text-[12px]">
                  <SelectValue placeholder="Fecha del corte" />
                </SelectTrigger>
                <SelectContent>
                  {cortesCompletos.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {fechaCorta(c.fecha)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {enCurso ? (
              <span className="text-status-hipotecado-fg inline-flex items-center gap-1.5 font-semibold">
                <Spinner />
                Leyendo SAP para el corte de hoy…
              </span>
            ) : null}
          </div>

          {tramos.length > 0 && datos ? (
            <div className="border-border flex gap-2 overflow-x-auto border-b px-4 py-3 sm:px-6.5">
              {[
                { codigo: TODOS, nombre: "Todos", detalle: "todos los tramos" },
                ...tramos
                  .filter((t) => t.activo)
                  .map((t) => ({
                    codigo: t.codigo,
                    nombre: t.nombre,
                    detalle: rangoTramo(t),
                  })),
              ].map((t) => {
                const lista = t.codigo === TODOS ? cobrables : porTramo(t.codigo)
                const valor = lista.reduce((s, f) => s + valorVencidoEfectivo(f), 0)
                const activo = tramo === t.codigo && !verQuitados
                return (
                  <button
                    key={t.codigo}
                    type="button"
                    onClick={() => {
                      setTramo(t.codigo)
                      setVerQuitados(false)
                    }}
                    aria-pressed={activo}
                    className={cn(
                      "flex min-w-34 shrink-0 flex-col items-start rounded-md border px-3 py-2 text-left transition-colors",
                      activo
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/60"
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      {t.codigo === TODOS ? (
                        <span className="text-[12px] font-bold">Todos</span>
                      ) : (
                        <TramoBadge diasDesde={diasTramo(t.codigo)} nombre={t.nombre} />
                      )}
                      <span className="text-[13px] font-bold tabular-nums">
                        {lista.length}
                      </span>
                    </span>
                    <span className="text-muted-foreground mt-0.5 text-[11px]">
                      {t.detalle}
                    </span>
                    {valor > 0 ? (
                      <span className="mt-0.5 font-mono text-[11.5px]">
                        {dinero(valor, 0)}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : null}

          <FilterBar className="flex-wrap">
            <FilterSearchInput
              placeholder="Buscar cliente, lote o código SAP…"
              value={busqueda}
              onChange={setBusqueda}
              className="w-full flex-none sm:w-72"
            />
            <Select value={proyecto} onValueChange={setProyecto}>
              <SelectTrigger className="bg-card w-full sm:w-52">
                <SelectValue placeholder="Todos los proyectos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos los proyectos</SelectItem>
                {(datos?.proyectos ?? []).map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={tipoCredito} onValueChange={setTipoCredito}>
              <SelectTrigger className="bg-card w-full sm:w-44">
                <SelectValue placeholder="Tipo de crédito" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos los créditos</SelectItem>
                {tiposCredito.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={telefono} onValueChange={setTelefono}>
              <SelectTrigger className="bg-card w-full sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos los teléfonos</SelectItem>
                <SelectItem value="valido">Con celular</SelectItem>
                <SelectItem value="sin">Sin celular válido</SelectItem>
              </SelectContent>
            </Select>
            <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
              <input
                type="checkbox"
                checked={incluirAlDia}
                onChange={(e) => setIncluirAlDia(e.target.checked)}
                className="accent-primary size-4"
              />
              Incluir clientes al día
            </label>
            {quitados.length > 0 || verQuitados ? (
              <button
                type="button"
                onClick={() => setVerQuitados((v) => !v)}
                aria-pressed={verQuitados}
                className={cn(
                  "rounded-md border px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors",
                  verQuitados
                    ? "border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg"
                    : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                {verQuitados ? "Volver a la lista" : `Ver quitados (${quitados.length})`}
              </button>
            ) : null}
            <span className="text-muted-foreground ml-auto text-xs">
              {datos ? (
                <>
                  {filtradas.length.toLocaleString("es-EC")} clientes ·{" "}
                  <b className="text-foreground font-mono">{dinero(totalFiltrado)}</b>
                </>
              ) : (
                "…"
              )}
            </span>
          </FilterBar>

          {recienQuitado ? (
            <div
              role="status"
              className="border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 text-[12.5px] sm:px-6.5"
            >
              <span>
                Quitaste a <b>{recienQuitado.cliente ?? recienQuitado.lote}</b> (
                <span className="font-mono">{recienQuitado.lote}</span>) de la lista.
              </span>
              <button
                type="button"
                onClick={() => void volverAIncluir(recienQuitado)}
                className="font-bold underline underline-offset-2 hover:no-underline"
              >
                Deshacer
              </button>
            </div>
          ) : null}

          {error ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="No se pudo cargar la cartera"
                description={error}
                dashed
              />
            </div>
          ) : !datos ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : !corte ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="Todavía no hay un corte de cartera"
                description="La cartera se toma de SAP todas las madrugadas. También puedes usar «Actualizar desde SAP»."
                dashed
              />
            </div>
          ) : filtradas.length === 0 ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="Sin resultados"
                description="Ningún cliente coincide con los filtros."
              />
            </div>
          ) : (
            <>
              {/* Teléfono: una tarjeta por cliente. */}
              <div className="flex flex-col md:hidden">
                {visibles.map((f, i) => (
                  <div
                    key={f.id}
                    className={cn(
                      "flex flex-col gap-1.5 px-4 py-3.5 text-[13px]",
                      i < visibles.length - 1 && "border-border border-b"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold [overflow-wrap:anywhere]">
                          {f.cliente || "—"}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          <span className="text-foreground font-mono font-bold">
                            {f.lote}
                          </span>
                          {f.proyecto ? ` · ${f.proyecto}` : ""}
                          {f.tipo_credito ? ` · ${f.tipo_credito}` : ""}
                        </div>
                      </div>
                      <TramoBadge
                        diasDesde={f.excluido ? null : diasTramo(f.tramo)}
                        nombre={f.excluido ? "Quitado" : nombreTramo(f.tramo)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span>
                        <b className="tabular-nums">{f.dias_mora}</b> días ·{" "}
                        {f.cuotas_vencidas} cuotas
                      </span>
                      <Celular fila={f} />
                    </div>
                    <dl className="bg-muted/50 grid grid-cols-3 gap-2 rounded-md px-2.5 py-2 text-[12px]">
                      <div>
                        <dt className="text-muted-foreground text-[10.5px]">Vencido</dt>
                        <dd>
                          <Monto
                            valor={vencidoEfectivo(f)}
                            sap={Number(f.valor_vencido) || 0}
                            corregido={f.valor_vencido_ajustado !== null}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground text-[10.5px]">Interés</dt>
                        <dd>
                          <Monto
                            valor={interesMora(f)}
                            sap={interesSap(f)}
                            corregido={f.interes_ajustado !== null}
                            vacioSiCero
                          />
                        </dd>
                      </div>
                      <div className="text-right">
                        <dt className="text-muted-foreground text-[10.5px]">Total</dt>
                        <dd>
                          <Monto
                            valor={valorVencidoEfectivo(f)}
                            sap={valorVencidoSap(f)}
                            corregido={
                              f.valor_vencido_ajustado !== null ||
                              f.interes_ajustado !== null
                            }
                            negrita
                          />
                        </dd>
                      </div>
                    </dl>
                    {f.excluido && f.motivo_exclusion ? (
                      <p className="text-status-bloqueado-fg text-[12px]">
                        Quitado: {f.motivo_exclusion}
                      </p>
                    ) : null}
                    <div className="flex justify-end">{acciones(f)}</div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <div className="text-muted-foreground bg-muted/60 border-border grid min-w-[1240px] grid-cols-[1.5fr_1.1fr_100px_100px_55px_55px_110px_95px_110px_135px_116px] gap-3 border-b px-6.5 py-2.75 text-[11px] font-bold tracking-wide">
                  <span>CLIENTE · LOTE</span>
                  <span>PROYECTO · ASESOR</span>
                  <span>CRÉDITO</span>
                  <span>TRAMO</span>
                  <span className="text-right">DÍAS</span>
                  <span className="text-right">CUOTAS</span>
                  <span className="text-right">VENCIDO</span>
                  <span className="text-right">INTERÉS</span>
                  <span className="text-right">TOTAL</span>
                  <span>CELULAR</span>
                  <span className="text-right">ACCIONES</span>
                </div>
                {visibles.map((f, i) => (
                  <div
                    key={f.id}
                    className={cn(
                      "hover:bg-muted/60 grid min-w-[1240px] grid-cols-[1.5fr_1.1fr_100px_100px_55px_55px_110px_95px_110px_135px_116px] items-center gap-3 px-6.5 py-3 text-[13px] transition-colors",
                      i < visibles.length - 1 && "border-border border-b"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold" title={f.cliente ?? ""}>
                        {f.cliente || "—"}
                      </div>
                      <div className="text-muted-foreground font-mono text-[11.5px]">
                        {f.lote}
                        {f.card_code ? ` · ${f.card_code}` : ""}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate">{f.proyecto || "—"}</div>
                      <div
                        className="text-muted-foreground truncate text-[11.5px]"
                        title={f.asesor ?? ""}
                      >
                        {f.asesor || "Sin asesor"}
                      </div>
                    </div>
                    <span className="truncate text-[12.5px]">
                      {f.tipo_credito || "—"}
                    </span>
                    <span
                      title={
                        f.excluido ? `Quitado: ${f.motivo_exclusion ?? ""}` : undefined
                      }
                    >
                      <TramoBadge
                        diasDesde={f.excluido ? null : diasTramo(f.tramo)}
                        nombre={f.excluido ? "Quitado" : nombreTramo(f.tramo)}
                      />
                    </span>
                    <span className="text-right font-bold tabular-nums">
                      {f.dias_mora}
                    </span>
                    <span className="text-right tabular-nums">{f.cuotas_vencidas}</span>
                    <CeldasValores fila={f} />
                    <Celular fila={f} />
                    {acciones(f) ?? <span />}
                  </div>
                ))}
                {/* Totales de toda la lista filtrada (todas las páginas). */}
                <div className="bg-muted/60 border-border grid min-w-[1240px] grid-cols-[1.5fr_1.1fr_100px_100px_55px_55px_110px_95px_110px_135px_116px] items-center gap-3 border-t px-6.5 py-3 text-[13px]">
                  <span className="col-span-6 text-[11px] font-bold tracking-wide">
                    TOTAL DE LA LISTA ·{" "}
                    <span className="text-muted-foreground font-semibold">
                      {filtradas.length.toLocaleString("es-EC")} clientes, todas las
                      páginas
                    </span>
                  </span>
                  <span className="text-right font-mono font-semibold">
                    {dinero(vencidoFiltrado)}
                  </span>
                  <span className="text-right font-mono font-semibold">
                    {dinero(interesFiltrado)}
                  </span>
                  <span className="text-right font-mono font-bold">
                    {dinero(totalFiltrado)}
                  </span>
                  <span className="col-span-2" />
                </div>
              </div>

              {/* Teléfono: totales de la lista. */}
              <dl className="border-border bg-muted/60 grid grid-cols-3 gap-2 border-t px-4 py-3 text-[12px] md:hidden">
                <div>
                  <dt className="text-muted-foreground text-[10.5px]">Vencido</dt>
                  <dd className="font-mono font-semibold">{dinero(vencidoFiltrado)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-[10.5px]">Interés</dt>
                  <dd className="font-mono font-semibold">{dinero(interesFiltrado)}</dd>
                </div>
                <div className="text-right">
                  <dt className="text-muted-foreground text-[10.5px]">Total</dt>
                  <dd className="font-mono font-bold">{dinero(totalFiltrado)}</dd>
                </div>
              </dl>

              <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3.5 sm:px-6.5">
                <span className="text-muted-foreground text-xs">
                  Mostrando {inicio + 1}–{Math.min(inicio + POR_PAGINA, filtradas.length)}{" "}
                  de {filtradas.length}
                </span>
                <Pagination
                  page={paginaActual}
                  totalPages={totalPaginas}
                  onPageChange={setPagina}
                />
              </div>
            </>
          )}
        </div>
      </div>

      <HistorialLineaSheet
        fila={historialDe}
        onOpenChange={(open) => {
          if (!open) setHistorialDe(null)
        }}
      />

      <AjusteCarteraSheet
        fila={ajuste?.fila ?? null}
        modo={ajuste?.modo ?? "editar"}
        onOpenChange={(open) => {
          if (!open) setAjuste(null)
        }}
        onGuardado={despuesDeAjustar}
      />
    </div>
  )
}
