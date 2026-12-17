"use client"

import { useEffect, useRef, useState } from "react"
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  History,
  ListChecks,
  Loader2,
  Lock,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Spinner } from "@/components/shared/spinner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  EscriturasApiError,
  agregarPaso,
  editarEscritura,
  editarPaso,
  eliminarPaso,
  obtenerEscritura,
  reordenarPasos,
  type CambiosPaso,
  type EscrituraDetalle,
  type PasoEscritura,
} from "@/lib/api/escrituras-api"
import { cn } from "@/lib/utils"

import { LiquidacionEscritura } from "./liquidacion-escritura"
import { EditarEscrituraSheet } from "./nueva-escritura-sheet"
import {
  BarraProgreso,
  EtapaBadge,
  diasContraEstimado,
  dinero,
  fechaCorta,
  fechaHora,
  tramoPaso,
} from "./escrituras-comun"

type Pestana = "pasos" | "liquidacion" | "historial"

const ACCION_TEXTO: Record<string, string> = {
  CREAR: "Creación",
  EDITAR: "Datos",
  PASO: "Pasos",
  // Movimientos viejos, de cuando se podían adjuntar documentos.
  ADJUNTO: "Documentos",
  LIQUIDACION: "Liquidación",
}

function mensajeError(err: unknown, porDefecto = "No se pudo guardar el cambio"): string {
  return err instanceof EscriturasApiError ? err.message : porDefecto
}

// Los pasos avanzan en orden (el backend aplica la misma regla): no se completa un paso
// con anteriores pendientes ni se reabre uno con posteriores completos.
function bloqueoDe(pasos: PasoEscritura[], i: number): string | null {
  if (pasos[i].completado) {
    const posterior = pasos
      .slice(i + 1)
      .reverse()
      .find((p) => p.completado)
    return posterior ? `Para reabrirlo, primero reabre "${posterior.nombre}".` : null
  }
  const anterior = pasos.slice(0, i).find((p) => !p.completado)
  return anterior ? `Para completarlo, primero completa "${anterior.nombre}".` : null
}

// Rango permitido para la fecha de un paso: entre la del paso anterior con fecha y la
// del siguiente con fecha (el backend valida lo mismo).
function limitesFecha(pasos: PasoEscritura[], i: number) {
  const anterior = pasos
    .slice(0, i)
    .reverse()
    .find((p) => p.fecha)
  const siguiente = pasos.slice(i + 1).find((p) => p.fecha)
  return { min: anterior?.fecha ?? null, max: siguiente?.fecha ?? null }
}

function primerPendiente(d: EscrituraDetalle): number | null {
  return d.pasos.find((p) => !p.completado)?.id ?? null
}

export function EscrituraDetallePanel({
  id,
  puedeEditar,
  onCambio,
}: {
  id: number
  puedeEditar: boolean
  onCambio: (detalle: EscrituraDetalle) => void
}) {
  const [detalle, setDetalle] = useState<EscrituraDetalle | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [pestana, setPestana] = useState<Pestana>("pasos")
  const [editandoPasos, setEditandoPasos] = useState(false)
  const [editandoDatos, setEditandoDatos] = useState(false)
  // Paso desplegado: uno a la vez. Arranca en el paso actual (primer pendiente).
  const [abierto, setAbierto] = useState<number | null>(null)
  const [nuevoPaso, setNuevoPaso] = useState("")

  useEffect(() => {
    let vigente = true
    obtenerEscritura(id)
      .then((d) => {
        if (!vigente) return
        setDetalle(d)
        setAbierto(primerPendiente(d))
      })
      .catch((err) => vigente && setErrorCarga(mensajeError(err, "No se pudo cargar")))
    return () => {
      vigente = false
    }
  }, [id])

  async function guardar(
    accion: () => Promise<EscrituraDetalle>
  ): Promise<EscrituraDetalle | null> {
    setError(null)
    setGuardando(true)
    try {
      const actualizado = await accion()
      setDetalle(actualizado)
      onCambio(actualizado)
      return actualizado
    } catch (err) {
      setError(mensajeError(err))
      return null
    } finally {
      setGuardando(false)
    }
  }

  if (errorCarga) {
    return (
      <div className="p-5 pt-12">
        <EmptyState
          title="No se pudo cargar la escritura"
          description={errorCarga}
          dashed
        />
      </div>
    )
  }
  if (!detalle) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    )
  }

  const pasos = detalle.pasos

  async function cambiarPaso(paso: PasoEscritura, cambios: CambiosPaso) {
    const actualizado = await guardar(() => editarPaso(id, paso.id, cambios))
    // Al completar, se despliega solo el siguiente paso pendiente.
    if (actualizado && cambios.completado === true)
      setAbierto(primerPendiente(actualizado))
    return actualizado !== null
  }

  function mover(indice: number, delta: number) {
    const destino = indice + delta
    if (destino < 0 || destino >= pasos.length) return
    const ids = pasos.map((p) => p.id)
    ;[ids[indice], ids[destino]] = [ids[destino], ids[indice]]
    void guardar(() => reordenarPasos(id, ids))
  }

  function quitarPaso(paso: PasoEscritura) {
    const ok = window.confirm(`¿Quitar el paso "${paso.nombre}"? No se puede deshacer.`)
    if (ok) void guardar(() => eliminarPaso(id, paso.id))
  }

  // Si la escritura la hace el cliente no hay liquidación ni días estimados.
  const delCliente = detalle.tramita === "cliente"
  const pestanas: { id: Pestana; label: string }[] = [
    { id: "pasos", label: `Pasos ${detalle.pasosCompletos}/${detalle.pasosTotal}` },
    ...(delCliente ? [] : [{ id: "liquidacion" as const, label: "Liquidación" }]),
    { id: "historial", label: `Historial (${detalle.historial.length})` },
  ]
  const vista: Pestana = delCliente && pestana === "liquidacion" ? "pasos" : pestana

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Cabecera fija */}
      <div className="border-border shrink-0 border-b px-5 pt-4 pb-3.5 sm:px-6">
        <div className="flex items-center gap-2 pr-9">
          <span className="shrink-0 font-mono text-[15px] font-extrabold whitespace-nowrap">
            {detalle.lote}
          </span>
          <span className="text-muted-foreground min-w-0 truncate text-xs">
            {detalle.proyecto ?? "Sin proyecto"} ·{" "}
            {detalle.processId ? `Venta #${detalle.processId}` : "Ingreso manual"}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            {delCliente ? (
              <span
                className="bg-muted text-muted-foreground rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap"
                title="La escritura la hace el cliente: sin liquidación ni días estimados"
              >
                La hace el cliente
              </span>
            ) : null}
            <EtapaBadge etapa={detalle.etapa} />
          </span>
          {puedeEditar ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Más opciones"
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditandoDatos(true)}>
                  <Pencil className="size-3.5" strokeWidth={1.8} />
                  Editar datos
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    setPestana("pasos")
                    setEditandoPasos(true)
                  }}
                >
                  <ListChecks className="size-3.5" strokeWidth={1.8} />
                  Editar pasos
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <div className="mt-1 text-[15px] font-bold uppercase">{detalle.cliente}</div>
        {detalle.identificacion ? (
          <div className="text-muted-foreground font-mono text-[11.5px]">
            {detalle.identificacion}
          </div>
        ) : null}

        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
          <Cifra titulo="Cuantía" valor={dinero(detalle.valor)} />
          <Cifra
            titulo="Pagos"
            valor={detalle.numeroPagos === null ? "—" : String(detalle.numeroPagos)}
          />
          <Cifra titulo="Notaría" valor={detalle.numeroNotaria ?? "—"} />
          <Cifra titulo="Gastos" valor={dinero(detalle.gastos)} />
          <Cifra
            titulo="Días en trámite"
            valor={detalle.dias === null ? "—" : String(detalle.dias)}
          />
        </dl>
        <BarraProgreso
          completos={detalle.pasosCompletos}
          total={detalle.pasosTotal}
          className="mt-3"
        />
        {detalle.atraso ? (
          <button
            type="button"
            onClick={() => {
              setPestana("pasos")
              setEditandoPasos(false)
              setAbierto(detalle.atraso!.pasoId)
            }}
            className="bg-status-bloqueado-bg text-status-bloqueado-fg mt-2.5 flex w-full items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-[12px] font-semibold"
          >
            <TriangleAlert
              className="size-3.5 shrink-0"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">
              Atrasado en «{detalle.atraso.paso}»: {detalle.atraso.dias} días, se
              estimaban {detalle.atraso.estimados}
            </span>
            <span className="shrink-0 text-[11px] font-bold">Ver paso</span>
          </button>
        ) : null}
        {detalle.observacion ? (
          <p className="text-muted-foreground mt-2.5 line-clamp-2 text-xs whitespace-pre-line">
            {detalle.observacion}
          </p>
        ) : null}

        <div className="mt-3.5 -mb-3.5 flex items-end gap-4" role="tablist">
          {pestanas.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={vista === p.id}
              onClick={() => setPestana(p.id)}
              className={cn(
                "-mb-px border-b-2 pb-2.5 text-[12.5px] font-semibold transition-colors",
                vista === p.id
                  ? "border-foreground text-foreground"
                  : "text-muted-foreground hover:text-foreground border-transparent"
              )}
            >
              {p.label}
            </button>
          ))}
          {guardando ? (
            <span className="text-muted-foreground mb-2.5 ml-auto flex items-center gap-1.5 text-xs">
              <Loader2 className="size-3.5 animate-spin" /> Guardando…
            </span>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="bg-status-bloqueado-bg text-status-bloqueado-fg mx-5 mt-3 flex shrink-0 items-start justify-between gap-2 rounded-md px-3 py-2 text-xs font-semibold sm:mx-6"
        >
          <span>{error}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setError(null)}>
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Único scroll del panel */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3 sm:px-6">
        {vista === "pasos" ? (
          <>
            {editandoPasos ? (
              <div className="bg-muted/60 mb-2 flex items-center gap-2 rounded-md px-3 py-2 text-xs">
                <span className="text-muted-foreground flex-1">
                  Renombra, reordena o quita pasos. Los cambios se guardan al momento.
                </span>
                <Button
                  type="button"
                  size="sm"
                  className="h-7"
                  onClick={() => setEditandoPasos(false)}
                >
                  <Check className="size-3.5" strokeWidth={2.2} /> Listo
                </Button>
              </div>
            ) : null}

            {pasos.length === 0 ? (
              <EmptyState
                title="Sin pasos"
                description="Agrega los pasos del trámite desde «Editar pasos»."
                dashed
              />
            ) : (
              <ol className="flex flex-col">
                {pasos.map((paso, i) =>
                  editandoPasos ? (
                    <PasoEditable
                      key={paso.id}
                      paso={paso}
                      numero={i + 1}
                      guardando={guardando}
                      onRenombrar={(nombre) => void cambiarPaso(paso, { nombre })}
                      // Solo se mueve entre pasos del mismo estado: un pendiente no
                      // puede quedar antes de uno completado.
                      onArriba={
                        i > 0 && pasos[i - 1].completado === paso.completado
                          ? () => mover(i, -1)
                          : undefined
                      }
                      onAbajo={
                        i < pasos.length - 1 &&
                        pasos[i + 1].completado === paso.completado
                          ? () => mover(i, 1)
                          : undefined
                      }
                      onQuitar={() => quitarPaso(paso)}
                    />
                  ) : (
                    <PasoFila
                      key={paso.id}
                      paso={paso}
                      numero={i + 1}
                      esActual={paso.id === primerPendiente(detalle)}
                      bloqueo={bloqueoDe(pasos, i)}
                      limites={limitesFecha(pasos, i)}
                      sinPlazos={delCliente || i === pasos.length - 1}
                      abierto={abierto === paso.id}
                      onAlternar={() => setAbierto(abierto === paso.id ? null : paso.id)}
                      puedeEditar={puedeEditar}
                      guardando={guardando}
                      onCambiar={(cambios) => cambiarPaso(paso, cambios)}
                      onError={setError}
                    />
                  )
                )}
              </ol>
            )}

            {puedeEditar && editandoPasos ? (
              <form
                className="mt-3 flex gap-2"
                onSubmit={async (ev) => {
                  ev.preventDefault()
                  const nombre = nuevoPaso.trim()
                  if (!nombre) return
                  if (await guardar(() => agregarPaso(id, nombre))) setNuevoPaso("")
                }}
              >
                <Input
                  value={nuevoPaso}
                  onChange={(e) => setNuevoPaso(e.target.value)}
                  placeholder="Nombre del paso adicional"
                  aria-label="Nombre del paso adicional"
                  maxLength={150}
                  className="h-9 text-[13px]"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="h-9 shrink-0"
                  disabled={!nuevoPaso.trim() || guardando}
                >
                  <Plus className="size-3.5" strokeWidth={2} />
                  Agregar paso
                </Button>
              </form>
            ) : null}

            {editandoPasos ? null : (
              <ArchivoMuerto
                fecha={detalle.fechaArchivoMuerto}
                ultimaFecha={detalle.ultimaFecha}
                puedeEditar={puedeEditar}
                guardando={guardando}
                onCambiar={(fecha) =>
                  void guardar(() => editarEscritura(id, { fechaArchivoMuerto: fecha }))
                }
              />
            )}
          </>
        ) : vista === "liquidacion" ? (
          <LiquidacionEscritura
            escrituraId={id}
            cuantia={detalle.valor}
            puedeEditar={puedeEditar}
          />
        ) : (
          <Historial detalle={detalle} />
        )}
      </div>

      {puedeEditar ? (
        <EditarEscrituraSheet
          abierto={editandoDatos}
          detalle={detalle}
          onClose={() => setEditandoDatos(false)}
          onGuardada={(actualizado) => {
            setEditandoDatos(false)
            setDetalle(actualizado)
            onCambio(actualizado)
          }}
        />
      ) : null}
    </div>
  )
}

function Cifra({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-muted-foreground">{titulo}</dt>
      <dd className="font-mono font-bold">{valor}</dd>
    </div>
  )
}

function Circulo({
  paso,
  numero,
  esActual,
}: {
  paso: PasoEscritura
  numero: number
  esActual: boolean
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
        paso.completado
          ? "bg-status-disponible-fg text-white"
          : esActual
            ? "border-status-reservado-fg text-status-reservado-fg border-[1.5px]"
            : "border-border text-muted-foreground border"
      )}
    >
      {paso.completado ? <Check className="size-3.5" strokeWidth={3} /> : numero}
    </span>
  )
}

function PasoFila({
  paso,
  numero,
  esActual,
  bloqueo,
  limites,
  sinPlazos,
  abierto,
  onAlternar,
  puedeEditar,
  guardando,
  onCambiar,
  onError,
}: {
  paso: PasoEscritura
  numero: number
  esActual: boolean
  // Motivo por el que no se puede completar/reabrir (avance en orden), o null.
  bloqueo: string | null
  limites: { min: string | null; max: string | null }
  // Sin días estimados: la escritura la hace el cliente, o es el último paso (la
  // entrega es libre y nunca queda atrasada).
  sinPlazos: boolean
  abierto: boolean
  onAlternar: () => void
  puedeEditar: boolean
  guardando: boolean
  onCambiar: (cambios: CambiosPaso) => Promise<boolean>
  onError: (mensaje: string) => void
}) {
  // Valor y observación se guardan al salir del campo, no en cada tecla.
  const [valor, setValor] = useState(paso.valor === null ? "" : String(paso.valor))
  const [observacion, setObservacion] = useState(paso.observacion ?? "")
  const [estimados, setEstimados] = useState(
    paso.diasEstimados === null ? "" : String(paso.diasEstimados)
  )
  const soloLectura = !puedeEditar

  useEffect(() => setValor(paso.valor === null ? "" : String(paso.valor)), [paso.valor])
  useEffect(() => setObservacion(paso.observacion ?? ""), [paso.observacion])
  useEffect(
    () => setEstimados(paso.diasEstimados === null ? "" : String(paso.diasEstimados)),
    [paso.diasEstimados]
  )

  function guardarEstimados() {
    const limpio = estimados.trim()
    const actual = paso.diasEstimados === null ? "" : String(paso.diasEstimados)
    if (limpio === actual) return
    if (limpio !== "" && !/^\d+$/.test(limpio)) {
      onError("Los días estimados deben ser un número entero")
      setEstimados(actual)
      return
    }
    void onCambiar({ diasEstimados: limpio === "" ? null : Number(limpio) })
  }

  function guardarValor() {
    const limpio = valor.trim()
    const actual = paso.valor === null ? "" : String(paso.valor)
    if (limpio === actual) return
    if (limpio !== "" && !(Number(limpio.replace(",", ".")) >= 0)) {
      onError("El valor debe ser un número mayor o igual a 0")
      setValor(actual)
      return
    }
    void onCambiar({ valor: limpio === "" ? null : limpio })
  }

  function guardarObservacion() {
    const limpio = observacion.trim()
    if (limpio !== (paso.observacion ?? ""))
      void onCambiar({ observacion: limpio || null })
  }

  // "01/11/2026 → 05/12/2026 · 34 d / 2 est." (días desde la fecha del paso anterior).
  const tramo = tramoPaso(paso)
  const plazo = diasContraEstimado(paso.dias, paso.diasEstimados)
  const esPrimero = numero === 1
  // El paso 1 arranca el trámite; el último y las que hace el cliente no llevan plazo.
  const sinEstimado = esPrimero || sinPlazos

  // "inert" mientras está cerrado: los campos ocultos no reciben foco ni clics. Se pone
  // a mano porque los tipos de React 18 todavía no conocen el atributo.
  const contenidoRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = contenidoRef.current
    if (!el) return
    if (abierto) el.removeAttribute("inert")
    else el.setAttribute("inert", "")
  }, [abierto])

  return (
    <li
      className={cn(
        "rounded-lg transition-[margin,background-color,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        abierto
          ? "border-border bg-card my-1.5 border shadow-sm"
          : "border-border border-b"
      )}
    >
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={abierto}
        className={cn(
          "focus-visible:ring-primary/40 flex w-full items-center gap-3 rounded-lg py-2.5 text-left transition-[padding,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none",
          abierto ? "px-3" : "hover:bg-muted/50 px-1.5"
        )}
      >
        <Circulo paso={paso} numero={numero} esActual={esActual} />
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-[13px]",
            paso.completado || esActual || abierto
              ? "text-foreground font-semibold"
              : "text-muted-foreground"
          )}
        >
          {paso.nombre}
        </span>
        {tramo ? (
          <span className="text-muted-foreground hidden shrink-0 font-mono text-[11.5px] sm:inline">
            {tramo}
          </span>
        ) : null}
        {plazo ? (
          <span
            className={cn(
              "shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap",
              paso.atrasado
                ? "bg-status-bloqueado-bg text-status-bloqueado-fg"
                : "text-muted-foreground"
            )}
            title={
              paso.diasEstimados !== null
                ? `${paso.dias} días desde el paso anterior; se estimaban ${paso.diasEstimados}`
                : `${paso.dias} días desde el paso anterior`
            }
          >
            {plazo}
          </span>
        ) : null}
        {paso.observacion ? (
          <MessageSquareText
            className="text-muted-foreground size-3.5 shrink-0"
            strokeWidth={1.8}
            aria-label="Tiene observación"
          />
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "text-muted-foreground size-4 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
            abierto && "rotate-180"
          )}
        />
      </button>

      {/* Siempre montado para poder animar la altura (grid 0fr ↔ 1fr) al abrir y al
          cerrar. Cerrado queda "inert": sus campos no reciben foco ni clics. */}
      <div
        ref={contenidoRef}
        aria-hidden={!abierto}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          abierto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn(
              "flex flex-col gap-3 px-3 pt-1 pb-3.5 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none sm:pl-12",
              abierto ? "translate-y-0" : "-translate-y-1.5"
            )}
          >
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <CampoFecha
                etiqueta="Fecha"
                valor={paso.fecha}
                min={limites.min}
                max={limites.max}
                deshabilitado={soloLectura || guardando}
                onCambiar={(v) => {
                  if (v && limites.min && v < limites.min) {
                    onError(
                      `La fecha no puede ser anterior al ${fechaCorta(limites.min)} (paso anterior)`
                    )
                    return
                  }
                  if (v && limites.max && v > limites.max) {
                    onError(
                      `La fecha no puede ser posterior al ${fechaCorta(limites.max)} (paso siguiente)`
                    )
                    return
                  }
                  void onCambiar({ fecha: v })
                }}
              />
              {sinEstimado ? null : (
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-muted-foreground text-[11px] font-semibold">
                    Días estimados
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Sin plazo"
                    value={estimados}
                    readOnly={soloLectura}
                    onChange={(e) => setEstimados(e.target.value)}
                    onBlur={guardarEstimados}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur()
                    }}
                    title="Días que se esperan desde el paso anterior"
                    className="border-input bg-card text-foreground focus-visible:border-primary focus-visible:ring-primary/20 h-9 w-full min-w-0 rounded-md border px-2.5 font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none"
                  />
                </label>
              )}
              <label
                className={cn(
                  "flex min-w-0 flex-col gap-1",
                  sinEstimado && "col-span-1 sm:col-span-2"
                )}
              >
                <span className="text-muted-foreground text-[11px] font-semibold">
                  Valor
                </span>
                <span className="relative">
                  <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[13px]">
                    $
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={valor}
                    readOnly={soloLectura}
                    onChange={(e) => setValor(e.target.value)}
                    onBlur={guardarValor}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur()
                    }}
                    className="border-input bg-card text-foreground focus-visible:border-primary focus-visible:ring-primary/20 h-9 w-full min-w-0 rounded-md border pr-2.5 pl-6 font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none"
                  />
                </span>
              </label>
            </div>

            {tramo && !esPrimero ? (
              <p
                className={cn(
                  "-mt-1 text-[11.5px]",
                  paso.atrasado
                    ? "text-status-bloqueado-fg font-semibold"
                    : "text-muted-foreground"
                )}
              >
                {tramo}
                {paso.dias !== null
                  ? ` · ${paso.dias} ${paso.dias === 1 ? "día" : "días"} desde el paso anterior`
                  : ""}
                {paso.diasEstimados !== null
                  ? ` (se estimaban ${paso.diasEstimados})`
                  : ""}
              </p>
            ) : null}

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground text-[11px] font-semibold">
                Observación
              </span>
              <Textarea
                value={observacion}
                readOnly={soloLectura}
                onChange={(e) => setObservacion(e.target.value)}
                onBlur={guardarObservacion}
                placeholder="Notaría, número de trámite, lo que falta del cliente…"
                maxLength={5000}
                rows={2}
                className="min-h-14 text-[13px]"
              />
            </label>

            {puedeEditar ? (
              <div className="flex flex-wrap items-center gap-2">
                {paso.completado ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    disabled={guardando || bloqueo !== null}
                    onClick={() => void onCambiar({ completado: false })}
                  >
                    <RotateCcw className="size-3.5" strokeWidth={1.8} />
                    Reabrir paso
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="ml-auto"
                    disabled={guardando || bloqueo !== null}
                    onClick={() => void onCambiar({ completado: true })}
                  >
                    <Check className="size-3.5" strokeWidth={2.2} />
                    Completar paso
                  </Button>
                )}
              </div>
            ) : null}
            {puedeEditar && bloqueo ? (
              <p className="text-status-reservado-fg -mt-1 flex items-center gap-1.5 text-[11.5px] font-semibold">
                <Lock className="size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                {bloqueo}
              </p>
            ) : puedeEditar && !paso.completado && !paso.fecha ? (
              <p className="text-muted-foreground -mt-1 text-[11px]">
                Si no pones fecha, al completar se registra la de hoy.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  )
}

function CampoFecha({
  etiqueta,
  valor,
  min,
  max,
  deshabilitado,
  onCambiar,
}: {
  etiqueta: string
  valor: string | null
  min?: string | null
  max?: string | null
  deshabilitado: boolean
  onCambiar: (valor: string | null) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-[11px] font-semibold">{etiqueta}</span>
      <InputFecha
        valor={valor}
        min={min}
        max={max}
        deshabilitado={deshabilitado}
        onCambiar={onCambiar}
        className="w-full min-w-0"
      />
    </label>
  )
}

// Año con el que una fecha escrita a mano se da por completa. Mientras se escribe, el
// navegador ya manda la fecha con el año a medias (02/03/0020): no se guarda hasta que
// el año tenga sus 4 cifras.
const ANIO_MINIMO = 1900

function fechaCompleta(v: string) {
  const anio = Number(v.slice(0, 4))
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && anio >= ANIO_MINIMO && anio <= 9999
}

// Campo de fecha que guarda al instante: solo avisa con fechas completas (o al borrar),
// así se puede escribir 02032020 sin que se guarde 0020 y se borre lo escrito.
function InputFecha({
  valor,
  min,
  max,
  deshabilitado,
  onCambiar,
  className,
  ...resto
}: {
  valor: string | null
  min?: string | null
  max?: string | null
  deshabilitado: boolean
  onCambiar: (valor: string | null) => void
  className?: string
  "aria-label"?: string
}) {
  const [borrador, setBorrador] = useState(valor ?? "")
  useEffect(() => setBorrador(valor ?? ""), [valor])

  return (
    <input
      {...resto}
      type="date"
      value={borrador}
      min={min ?? undefined}
      max={max ?? "9999-12-31"}
      disabled={deshabilitado}
      onChange={(e) => {
        const v = e.target.value
        setBorrador(v)
        if (!v) {
          // Vacío al borrar del todo; a medio escribir el navegador también da "",
          // pero entonces el campo no queda vacío: no se borra la fecha guardada.
          if (!e.target.validity.badInput && valor) onCambiar(null)
          return
        }
        if (fechaCompleta(v) && v !== valor) onCambiar(v)
      }}
      onBlur={() => {
        // Si se sale con una fecha a medias, vuelve a la guardada.
        if (borrador && !fechaCompleta(borrador)) setBorrador(valor ?? "")
      }}
      className={cn(
        "border-input bg-card text-foreground focus-visible:border-primary focus-visible:ring-primary/20 h-9 rounded-md border px-2.5 text-[13px] focus-visible:ring-3 focus-visible:outline-none disabled:opacity-70",
        className
      )}
    />
  )
}

function PasoEditable({
  paso,
  numero,
  guardando,
  onRenombrar,
  onArriba,
  onAbajo,
  onQuitar,
}: {
  paso: PasoEscritura
  numero: number
  guardando: boolean
  onRenombrar: (nombre: string) => void
  onArriba?: () => void
  onAbajo?: () => void
  onQuitar: () => void
}) {
  const [nombre, setNombre] = useState(paso.nombre)
  useEffect(() => setNombre(paso.nombre), [paso.nombre])

  return (
    <li className="border-border flex items-center gap-2 border-b py-2">
      <Circulo paso={paso} numero={numero} esActual={false} />
      <Input
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        onBlur={() => {
          const limpio = nombre.trim()
          if (!limpio) setNombre(paso.nombre)
          else if (limpio !== paso.nombre) onRenombrar(limpio)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
        }}
        aria-label={`Nombre del paso ${numero}`}
        maxLength={150}
        className="h-8 flex-1 text-[13px]"
      />
      <IconoBoton
        etiqueta="Subir paso"
        onClick={onArriba}
        disabled={!onArriba || guardando}
      >
        <ArrowUp className="size-3.5" />
      </IconoBoton>
      <IconoBoton
        etiqueta="Bajar paso"
        onClick={onAbajo}
        disabled={!onAbajo || guardando}
      >
        <ArrowDown className="size-3.5" />
      </IconoBoton>
      <IconoBoton etiqueta="Quitar paso" onClick={onQuitar} disabled={guardando} peligro>
        <Trash2 className="size-3.5" />
      </IconoBoton>
    </li>
  )
}

// Cierre del trámite: el día en que la carpeta pasa a archivo muerto.
function ArchivoMuerto({
  fecha,
  ultimaFecha,
  puedeEditar,
  guardando,
  onCambiar,
}: {
  fecha: string | null
  ultimaFecha: string | null
  puedeEditar: boolean
  guardando: boolean
  onCambiar: (fecha: string | null) => void
}) {
  return (
    <div
      className={cn(
        "mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5",
        fecha ? "border-border bg-muted/50" : "border-border border-dashed"
      )}
    >
      <Archive
        className="text-muted-foreground size-4 shrink-0"
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">Archivo muerto</div>
        <div className="text-muted-foreground text-[11.5px]">
          {fecha
            ? `La carpeta pasó a archivo muerto el ${fechaCorta(fecha)}.`
            : "Fecha en que la carpeta se saca a archivo muerto."}
        </div>
      </div>
      {puedeEditar ? (
        <InputFecha
          valor={fecha}
          min={ultimaFecha}
          deshabilitado={guardando}
          aria-label="Fecha de archivo muerto"
          onCambiar={onCambiar}
        />
      ) : null}
    </div>
  )
}

function Historial({ detalle }: { detalle: EscrituraDetalle }) {
  if (detalle.historial.length === 0) {
    return <EmptyState title="Sin movimientos" dashed />
  }
  return (
    <ol className="flex flex-col">
      {detalle.historial.map((h) => (
        <li
          key={h.id}
          className="border-border flex gap-3 border-b py-2.5 text-[12.5px] last:border-b-0"
        >
          <History
            className="text-muted-foreground mt-0.5 size-3.5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{h.usuario ?? "Usuario"}</span>
              <span className="text-muted-foreground text-[11px]">
                {fechaHora(h.fecha)}
              </span>
              <span className="text-muted-foreground bg-muted rounded px-1.5 text-[10px] font-bold uppercase">
                {ACCION_TEXTO[h.accion] ?? h.accion}
              </span>
            </div>
            {h.detalle ? (
              <div className="text-muted-foreground mt-0.5 break-words">{h.detalle}</div>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

function IconoBoton({
  etiqueta,
  onClick,
  disabled,
  peligro,
  children,
}: {
  etiqueta: string
  onClick?: () => void
  disabled?: boolean
  peligro?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "border-border text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        peligro
          ? "hover:bg-status-bloqueado-bg hover:text-status-bloqueado-fg"
          : "hover:bg-muted hover:text-foreground"
      )}
    >
      {children}
    </button>
  )
}
