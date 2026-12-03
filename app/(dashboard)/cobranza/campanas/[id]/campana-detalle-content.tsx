"use client"

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Circle,
  Clock,
  Send,
  Smartphone,
  Undo2,
  XCircle,
} from "lucide-react"

import { useCan } from "@/components/shared/can"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar, FilterSearchInput } from "@/components/shared/filter-bar"
import { Pagination } from "@/components/shared/pagination"
import { Spinner } from "@/components/shared/spinner"
import { Stepper } from "@/components/shared/stepper"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  CobranzaApiError,
  campanasApi,
  type DetalleCampana,
  type ItemCampana,
  type RevisionCampana,
} from "@/lib/api/cobranza-api"
import {
  ESTADO_CAMPANA,
  ESTADO_ENVIO,
  dinero,
  fechaHora,
  textoSemana,
} from "@/lib/cobranza-campanas"
import { cn } from "@/lib/utils"

const POR_PAGINA = 25
const PASOS = ["Borrador", "En revisión", "Aprobada", "Enviando", "Enviada"]
const INDICE_PASO: Record<string, number> = {
  borrador: 0,
  en_revision: 1,
  aprobada: 2,
  enviando: 3,
  terminada: 4,
  descartada: 0,
  detenida: 3,
}

function errorTexto(e: unknown) {
  return e instanceof CobranzaApiError ? e.message : "Intenta de nuevo."
}

const claseCampo =
  "border-input bg-card focus:border-primary focus:ring-ring/15 w-full rounded-md border px-3.5 text-sm outline-none focus:ring-3"

// Ventana con un texto (observación, motivo o número de prueba).
// Confirmación fuerte para iniciar el envío: hay que escribir el número de clientes.
function ConfirmarEnvio({
  abierta,
  clientes,
  valor,
  onCerrar,
  onConfirmar,
}: {
  abierta: boolean
  clientes: number
  valor: number
  onCerrar: () => void
  onConfirmar: (confirmacion: number) => Promise<void>
}) {
  const [texto, setTexto] = useState("")
  const [isSaving, startSaving] = useTransition()
  useEffect(() => {
    if (abierta) setTexto("")
  }, [abierta])
  const coincide = texto.trim() !== "" && Number(texto.trim()) === clientes

  return (
    <Sheet open={abierta} onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-sm">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>¿Seguro que quieres enviar las moras?</SheetTitle>
          <SheetDescription>
            Esto manda mensajes de cobranza por WhatsApp a clientes reales. Los mensajes
            que salen no se pueden anular.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 p-5">
          <div className="border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg rounded-md border p-4 text-center">
            <p className="text-3xl font-bold tabular-nums">{clientes}</p>
            <p className="text-[13px] font-semibold">
              {clientes === 1 ? "cliente recibirá" : "clientes recibirán"} el mensaje
            </p>
            <p className="mt-1 font-mono text-[13px]">{dinero(valor)} en mora</p>
          </div>
          <div>
            <label
              htmlFor="confirmar-envio"
              className="text-muted-foreground mb-1.5 block text-xs font-semibold"
            >
              Para confirmar, escribe el número de clientes ({clientes})
            </label>
            <input
              id="confirmar-envio"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={texto}
              onChange={(e) => setTexto(e.target.value.replace(/\D/g, ""))}
              placeholder={String(clientes)}
              className={`${claseCampo} h-11 text-center font-mono text-lg`}
            />
          </div>
        </div>
        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={!coincide || isSaving}
            onClick={() =>
              startSaving(async () => {
                await onConfirmar(Number(texto.trim()))
              })
            }
          >
            {isSaving ? "Iniciando…" : `Sí, enviar a ${clientes} clientes`}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function VentanaTexto({
  abierta,
  titulo,
  descripcion,
  etiqueta,
  placeholder,
  obligatorio,
  multilinea = true,
  textoBoton,
  destructivo,
  onCerrar,
  onConfirmar,
}: {
  abierta: boolean
  titulo: string
  descripcion?: string
  etiqueta: string
  placeholder?: string
  obligatorio: boolean
  multilinea?: boolean
  textoBoton: string
  destructivo?: boolean
  onCerrar: () => void
  onConfirmar: (texto: string) => Promise<void>
}) {
  const [texto, setTexto] = useState("")
  const [isSaving, startSaving] = useTransition()
  useEffect(() => {
    if (abierta) setTexto("")
  }, [abierta])

  return (
    <Sheet open={abierta} onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-sm">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>{titulo}</SheetTitle>
          {descripcion ? <SheetDescription>{descripcion}</SheetDescription> : null}
        </SheetHeader>
        <div className="p-5">
          <label
            htmlFor="ventana-texto"
            className="text-muted-foreground mb-1.5 block text-xs font-semibold"
          >
            {etiqueta}
            {obligatorio ? "" : " (opcional)"}
          </label>
          {multilinea ? (
            <textarea
              id="ventana-texto"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder={placeholder}
              className={`${claseCampo} resize-none py-2.5`}
            />
          ) : (
            <input
              id="ventana-texto"
              type="tel"
              inputMode="tel"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={placeholder}
              className={`${claseCampo} h-11 font-mono`}
            />
          )}
        </div>
        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant={destructivo ? "destructive" : "default"}
            disabled={(obligatorio && !texto.trim()) || isSaving}
            onClick={() =>
              startSaving(async () => {
                await onConfirmar(texto.trim())
              })
            }
          >
            {isSaving ? "Un momento…" : textoBoton}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function IconoRevision({ estado }: { estado: RevisionCampana["estado"] }) {
  if (estado === "aprobada")
    return <CheckCircle2 className="text-status-disponible-fg size-4" strokeWidth={2} />
  if (estado === "devuelta")
    return <XCircle className="text-status-bloqueado-fg size-4" strokeWidth={2} />
  if (estado === "omitida")
    return <Circle className="text-muted-foreground size-4" strokeWidth={2} />
  return <Clock className="text-status-reservado-fg size-4" strokeWidth={2} />
}

const TEXTO_REVISION: Record<RevisionCampana["estado"], string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobó",
  devuelta: "Devolvió",
  omitida: "No revisó",
}

function FilaMensaje({
  item,
  onCancelar,
  onQuitar,
  onIncluir,
}: {
  item: ItemCampana
  // Solo si el mensaje sigue en cola y quien mira puede cancelarlo.
  onCancelar?: () => void
  // Revisoras, durante la revisión: quitar de la lista o volver a incluir.
  onQuitar?: () => void
  onIncluir?: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const estado = ESTADO_ENVIO[item.estado] ?? ESTADO_ENVIO.pendiente
  return (
    <li className="px-4 py-3 sm:px-6.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{item.cliente ?? "—"}</div>
          <div className="text-muted-foreground font-mono text-[11.5px]">
            {item.lote} · {item.telefono}
          </div>
        </div>
        <span className="text-muted-foreground text-[12px] tabular-nums">
          {item.dias_mora} días ·{" "}
          <b className="text-foreground font-mono">{dinero(item.total)}</b>
        </span>
        <span
          className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", estado.clase)}
        >
          {estado.texto}
        </span>
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className="text-primary text-[12px] font-semibold hover:underline"
        >
          {abierto ? "Ocultar mensaje" : "Ver mensaje"}
        </button>
        {onCancelar ? (
          <button
            type="button"
            onClick={onCancelar}
            className="text-status-bloqueado-fg text-[12px] font-semibold hover:underline"
          >
            Cancelar
          </button>
        ) : null}
        {onQuitar ? (
          <button
            type="button"
            onClick={onQuitar}
            className="text-status-bloqueado-fg text-[12px] font-semibold hover:underline"
          >
            Quitar de la lista
          </button>
        ) : null}
        {onIncluir ? (
          <button
            type="button"
            onClick={onIncluir}
            className="text-primary text-[12px] font-semibold hover:underline"
          >
            Volver a incluir
          </button>
        ) : null}
      </div>
      {item.estado === "excluido" ? (
        <p className="text-status-bloqueado-fg mt-1 text-[12px]">
          Quitado por {item.excluido_por ?? "—"}
          {item.excluido_at ? ` el ${fechaHora(item.excluido_at)}` : ""}:{" "}
          {item.motivo_exclusion}
        </p>
      ) : null}
      {item.error ? (
        <p className="text-status-bloqueado-fg mt-1 text-[12px]">{item.error}</p>
      ) : null}
      {abierto ? (
        <div className="bg-muted mt-2 rounded-md p-3 text-[13px] whitespace-pre-line">
          {item.mensaje ??
            Object.entries(item.variables ?? {})
              .map(([n, v]) => `{{${n}}} = ${v}`)
              .join("\n")}
        </div>
      ) : null}
    </li>
  )
}

export function CampanaDetalleContent({ id }: { id: number }) {
  const toast = useToast()
  const puedePreparar = useCan("cobranza:preparar")
  const puedeRevisar = useCan("cobranza:revisar")
  const puedeDetener = puedePreparar || puedeRevisar
  const [porCancelar, setPorCancelar] = useState<ItemCampana | null>(null)
  const [porQuitar, setPorQuitar] = useState<ItemCampana | null>(null)
  const [detalle, setDetalle] = useState<DetalleCampana | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState("")
  const [estadoFiltro, setEstadoFiltro] = useState<string>("todos")
  const [pagina, setPagina] = useState(1)
  const [ventana, setVentana] = useState<
    | null
    | "confirmar-revision"
    | "aprobar"
    | "devolver"
    | "descartar"
    | "prueba"
    | "detener"
    | "enviar"
  >(null)
  const [enviando, startEnviando] = useTransition()

  const cargar = useCallback(() => {
    campanasApi
      .detalle(id)
      .then((d) => {
        setDetalle(d)
        setError(null)
      })
      .catch((e) => setError(errorTexto(e)))
  }, [id])

  useEffect(() => {
    cargar()
  }, [cargar])

  // Mientras se envía, los estados se actualizan cada 10 s.
  const estado = detalle?.campana.estado
  useEffect(() => {
    if (estado !== "enviando") return
    const t = window.setInterval(cargar, 10_000)
    return () => window.clearInterval(t)
  }, [estado, cargar])

  const items = useMemo(() => detalle?.items ?? [], [detalle])
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return items.filter(
      (i) =>
        (estadoFiltro === "todos" || i.estado === estadoFiltro) &&
        (!q ||
          i.lote.toLowerCase().includes(q) ||
          (i.cliente ?? "").toLowerCase().includes(q) ||
          i.telefono.includes(q))
    )
  }, [items, busqueda, estadoFiltro])
  useEffect(() => setPagina(1), [busqueda, estadoFiltro])
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const paginaActual = Math.min(pagina, totalPaginas)
  const visibles = filtrados.slice(
    (paginaActual - 1) * POR_PAGINA,
    paginaActual * POR_PAGINA
  )

  async function accion(fn: () => Promise<DetalleCampana>, mensaje: string) {
    try {
      setDetalle(await fn())
      toast({ variant: "success", description: mensaje })
      setVentana(null)
    } catch (e) {
      toast({
        variant: "error",
        title: "No se pudo completar",
        description: errorTexto(e),
      })
    }
  }

  if (error) {
    return (
      <div className="flex h-full flex-col">
        <DashboardTopbar />
        <div className="p-4 sm:p-6.5">
          <EmptyState title="No se pudo cargar la campaña" description={error} dashed />
        </div>
      </div>
    )
  }
  if (!detalle) {
    return (
      <div className="flex h-full flex-col">
        <DashboardTopbar />
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </div>
    )
  }

  const { campana, armado, revisiones, devoluciones } = detalle
  const est = ESTADO_CAMPANA[campana.estado]
  const borrador = campana.estado === "borrador"
  const enRevision = campana.estado === "en_revision"
  const envio = ["enviando", "terminada", "detenida"].includes(campana.estado)
  const aprobada = campana.estado === "aprobada"
  const porEnviar = items.filter((i) => i.estado === "pendiente")
  const valorPorEnviar = porEnviar.reduce((s, i) => s + (Number(i.total) || 0), 0)
  // Lo que sale: sin los quitados por las revisoras.
  const enLista = items.filter((i) => i.estado !== "excluido")
  const quitadosRevision = items.length - enLista.length
  const valorLista = enLista.reduce((s, i) => s + (Number(i.total) || 0), 0)
  const obligatoriasAprobadas = revisiones.filter(
    (r) => r.obligatoria && r.estado === "aprobada"
  ).length
  const obligatorias = revisiones.filter((r) => r.obligatoria).length
  const avance = campana.total
    ? Math.round(((campana.enviados + campana.fallidos) / campana.total) * 100)
    : 0

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="mx-auto flex max-w-5xl flex-col gap-4">
          <Link
            href="/cobranza/campanas"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 self-start text-[12.5px] font-semibold"
          >
            <ChevronLeft className="size-4" /> Campañas
          </Link>

          {/* Encabezado */}
          <div className="bg-card border-border rounded-lg border p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-wide uppercase">
                  Campaña de cobranza
                </p>
                <h1 className="text-lg font-bold">{textoSemana(campana.semana)}</h1>
                <p className="text-muted-foreground mt-0.5 text-[12.5px]">
                  {campana.preparada_por
                    ? `Preparada por ${campana.preparada_por} · enviada a revisión ${fechaHora(campana.enviada_revision_at)}`
                    : `Creada por ${campana.creada_por ?? "—"}`}
                </p>
              </div>
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-[12px] font-bold",
                  est.clase
                )}
              >
                {est.texto}
              </span>
            </div>

            {campana.estado === "detenida" ? (
              <p className="bg-status-bloqueado-bg text-status-bloqueado-fg mt-3 rounded-md px-3 py-2 text-[12.5px]">
                Envío detenido por {campana.descartada_por ?? "—"}
                {campana.terminada_at
                  ? ` el ${fechaHora(campana.terminada_at)}`
                  : ""}: {campana.motivo_descarte}. Lo que ya había salido no se puede
                anular.
              </p>
            ) : campana.estado !== "descartada" ? (
              <div className="mt-4">
                <Stepper steps={PASOS} currentIndex={INDICE_PASO[campana.estado] ?? 0} />
              </div>
            ) : (
              <p className="bg-status-bloqueado-bg text-status-bloqueado-fg mt-3 rounded-md px-3 py-2 text-[12.5px]">
                Descartada por {campana.descartada_por ?? "—"}: {campana.motivo_descarte}
              </p>
            )}

            {/* Acciones */}
            <div className="mt-4 flex flex-wrap gap-2">
              {borrador && puedePreparar ? (
                <>
                  <Button
                    size="sm"
                    disabled={
                      !items.length || (armado?.tramosSinPlantilla.length ?? 0) > 0
                    }
                    onClick={() => setVentana("confirmar-revision")}
                  >
                    <Send className="size-3.5" strokeWidth={1.8} />
                    Enviar a revisión
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/cobranza/moras">Ajustar la lista en Moras</Link>
                  </Button>
                </>
              ) : null}
              {(borrador || enRevision) && puedePreparar && items.length ? (
                <Button variant="outline" size="sm" onClick={() => setVentana("prueba")}>
                  <Smartphone className="size-3.5" strokeWidth={1.8} />
                  Enviarme una prueba
                </Button>
              ) : null}
              {aprobada && puedePreparar ? (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setVentana("enviar")}
                >
                  <Send className="size-3.5" strokeWidth={1.8} />
                  Iniciar envío
                </Button>
              ) : null}
              {detalle.puedoRevisar ? (
                <>
                  <Button size="sm" onClick={() => setVentana("aprobar")}>
                    <CheckCircle2 className="size-3.5" strokeWidth={1.8} />
                    Aprobar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setVentana("devolver")}
                  >
                    <Undo2 className="size-3.5" strokeWidth={1.8} />
                    Devolver
                  </Button>
                </>
              ) : null}
              {["aprobada", "enviando"].includes(campana.estado) && puedeDetener ? (
                <Button
                  variant="destructive"
                  size="sm"
                  className="ml-auto"
                  onClick={() => setVentana("detener")}
                >
                  Detener envío
                </Button>
              ) : null}
              {(borrador || enRevision) && puedePreparar ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-status-bloqueado-fg ml-auto"
                  onClick={() => setVentana("descartar")}
                >
                  Descartar campaña
                </Button>
              ) : null}
            </div>
          </div>

          {aprobada ? (
            <div className="border-status-reservado-border bg-status-reservado-bg text-status-reservado-fg flex flex-wrap items-center gap-3 rounded-lg border p-4 text-[13px]">
              <AlertTriangle className="size-5 shrink-0" />
              <p className="min-w-0 flex-1">
                <b>Aprobada el {fechaHora(campana.aprobada_at)}.</b> Todavía no salió
                ningún mensaje: el envío a {porEnviar.length} clientes se inicia a mano
                {puedePreparar
                  ? " con «Iniciar envío»"
                  : " (lo hace quien prepara la campaña)"}
                .
              </p>
            </div>
          ) : null}

          {/* Avisos del borrador */}
          {borrador && armado ? (
            <div className="bg-card border-border flex flex-col gap-2 rounded-lg border p-4 text-[12.5px] shadow-sm">
              <p>
                La lista sale de <b>Moras</b>
                {armado.corte
                  ? ` (corte del ${armado.corte.fecha.slice(8, 10)}/${armado.corte.fecha.slice(5, 7)})`
                  : ""}
                : <b>{items.length}</b> mensajes por <b>{dinero(valorLista)}</b>. Lo que
                quites o corrijas en Moras se refleja aquí hasta que la envíes a revisión.
              </p>
              {armado.quitados || armado.sinCelular ? (
                <p className="text-muted-foreground">
                  No entran: {armado.quitados} quitados de la lista
                  {armado.sinCelular ? ` · ${armado.sinCelular} sin celular válido` : ""}.
                </p>
              ) : null}
              {armado.tramosSinPlantilla.length ? (
                <p className="border-status-reservado-border bg-status-reservado-bg text-status-reservado-fg flex items-start gap-2 rounded-md border px-3 py-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Falta la plantilla de{" "}
                    {armado.tramosSinPlantilla
                      .map((t) => `${t.nombre} (${t.clientes} clientes)`)
                      .join(", ")}
                    . Configúrala en{" "}
                    <Link href="/cobranza/configuracion" className="font-bold underline">
                      Configuración de cobranza
                    </Link>{" "}
                    para poder enviar a revisión.
                  </span>
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Revisión */}
          {revisiones.length > 0 || devoluciones.length > 0 ? (
            <div className="bg-card border-border rounded-lg border p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold">Revisión</h2>
                {revisiones.length ? (
                  <span className="text-muted-foreground text-[12px]">
                    {obligatoriasAprobadas} de {obligatorias} obligatorias aprobaron
                  </span>
                ) : null}
              </div>
              {revisiones.length ? (
                <ul className="flex flex-col gap-2">
                  {revisiones.map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-start gap-x-3 gap-y-1 text-[13px]"
                    >
                      <IconoRevision estado={r.estado} />
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold">{r.nombre}</span>{" "}
                        <span className="text-muted-foreground text-[11.5px]">
                          {r.obligatoria ? "obligatoria" : "opcional"}
                        </span>
                        {r.observacion ? (
                          <p className="text-muted-foreground text-[12px] italic">
                            “{r.observacion}”
                          </p>
                        ) : null}
                      </div>
                      <span className="text-muted-foreground text-[12px]">
                        {TEXTO_REVISION[r.estado]}
                        {r.respondida_at ? ` · ${fechaHora(r.respondida_at)}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {borrador && devoluciones.length ? (
                <div className="border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg mt-3 rounded-md border px-3 py-2 text-[12.5px]">
                  <p className="font-semibold">Devuelta para corregir:</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {devoluciones.map((d) => (
                      <li key={d.id}>
                        {d.nombre} ({fechaHora(d.respondida_at)}): “{d.observacion}”
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Avance del envío */}
          {envio ? (
            <div className="bg-card border-border rounded-lg border p-4 shadow-sm">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold">Envío</h2>
                <span className="text-muted-foreground text-[12px]">
                  {campana.envio_iniciado_por
                    ? `Iniciado por ${campana.envio_iniciado_por} · `
                    : ""}
                  {campana.inicio_envio_at
                    ? `desde ${fechaHora(campana.inicio_envio_at)}`
                    : ""}
                  {campana.terminada_at
                    ? ` · terminó ${fechaHora(campana.terminada_at)}`
                    : ""}
                </span>
              </div>
              <div className="bg-muted h-2 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full transition-all"
                  style={{ width: `${avance}%` }}
                />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-[12.5px] sm:grid-cols-5">
                {[
                  ["Mensajes", campana.total],
                  ["Enviados", campana.enviados],
                  ["Entregados", campana.entregados],
                  ["Leídos", campana.leidos],
                  ["Fallidos", campana.fallidos],
                ].map(([t, n]) => (
                  <div key={t as string}>
                    <dt className="text-muted-foreground text-[11px]">{t}</dt>
                    <dd
                      className={cn(
                        "text-base font-bold tabular-nums",
                        t === "Fallidos" && Number(n) > 0 && "text-status-bloqueado-fg"
                      )}
                    >
                      {n}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          {/* Mensajes */}
          <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
            <div className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-6.5">
              <h2 className="text-sm font-bold">Mensajes</h2>
              <span className="text-muted-foreground text-[12px]">
                {enLista.length} · {dinero(valorLista)}
                {quitadosRevision ? ` · ${quitadosRevision} quitados en revisión` : ""}
              </span>
            </div>
            <FilterBar className="flex-wrap">
              <FilterSearchInput
                placeholder="Buscar cliente, lote o celular…"
                value={busqueda}
                onChange={setBusqueda}
                className="w-full flex-none sm:w-72"
              />
              {envio || quitadosRevision > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {(envio
                    ? [
                        "todos",
                        "en_cola",
                        "enviado",
                        "entregado",
                        "leido",
                        "fallido",
                        "cancelado",
                        "excluido",
                      ]
                    : ["todos", "pendiente", "excluido"]
                  ).map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => setEstadoFiltro(e)}
                      aria-pressed={estadoFiltro === e}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-[12px] font-semibold",
                        estadoFiltro === e
                          ? "border-primary bg-primary/5 text-foreground"
                          : "border-border text-muted-foreground"
                      )}
                    >
                      {e === "todos"
                        ? "Todos"
                        : ESTADO_ENVIO[e as keyof typeof ESTADO_ENVIO].texto}
                    </button>
                  ))}
                </div>
              ) : null}
            </FilterBar>
            {filtrados.length === 0 ? (
              <div className="p-4 sm:p-6.5">
                <EmptyState
                  title="Sin mensajes"
                  description={
                    items.length
                      ? "Ninguno coincide con la búsqueda."
                      : "No hay clientes para esta campaña."
                  }
                />
              </div>
            ) : (
              <>
                <ul className="divide-border divide-y">
                  {visibles.map((it) => (
                    <FilaMensaje
                      key={`${it.id ?? it.cartera_id}-${it.lote}`}
                      item={it}
                      onCancelar={
                        it.id &&
                        puedeDetener &&
                        ["aprobada", "enviando"].includes(campana.estado) &&
                        ["pendiente", "en_cola"].includes(it.estado)
                          ? () => setPorCancelar(it)
                          : undefined
                      }
                      onQuitar={
                        it.id && detalle.puedoExcluir && it.estado === "pendiente"
                          ? () => setPorQuitar(it)
                          : undefined
                      }
                      onIncluir={
                        it.id && detalle.puedoExcluir && it.estado === "excluido"
                          ? () =>
                              void accion(
                                () => campanasApi.incluirMensaje(id, it.id as number),
                                "Cliente incluido de nuevo."
                              )
                          : undefined
                      }
                    />
                  ))}
                </ul>
                <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-6.5">
                  <span className="text-muted-foreground text-xs">
                    {filtrados.length} mensajes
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
      </div>

      <ConfirmDialog
        abierto={ventana === "confirmar-revision"}
        titulo="¿Enviar la campaña a revisión?"
        descripcion={`Se congelan ${items.length} mensajes por ${dinero(valorLista)} y se avisa a las revisoras. Después ya no cambia con Moras.`}
        textoConfirmar="Enviar a revisión"
        onCancelar={() => setVentana(null)}
        onConfirmar={() =>
          startEnviando(async () => {
            await accion(
              () => campanasApi.enviarARevision(id),
              "Campaña enviada a revisión."
            )
          })
        }
      />
      {enviando ? <span className="sr-only">Enviando…</span> : null}

      <VentanaTexto
        abierta={ventana === "aprobar"}
        titulo="Aprobar campaña"
        descripcion="Cuando aprueben todas las revisoras obligatorias, los mensajes empiezan a salir."
        etiqueta="Comentario"
        obligatorio={false}
        textoBoton="Aprobar"
        onCerrar={() => setVentana(null)}
        onConfirmar={(t) =>
          accion(() => campanasApi.aprobar(id, t), "Aprobaste la campaña.")
        }
      />
      <VentanaTexto
        abierta={ventana === "devolver"}
        titulo="Devolver campaña"
        descripcion="Vuelve a borrador para que quien la preparó la corrija."
        etiqueta="Qué hay que corregir"
        obligatorio
        textoBoton="Devolver"
        destructivo
        onCerrar={() => setVentana(null)}
        onConfirmar={(t) =>
          accion(() => campanasApi.devolver(id, t), "Campaña devuelta.")
        }
      />
      <VentanaTexto
        abierta={porQuitar !== null}
        titulo="Quitar de la lista"
        descripcion={
          porQuitar
            ? `${porQuitar.cliente ?? porQuitar.lote} (${porQuitar.lote}) no recibirá el mensaje de esta campaña.`
            : undefined
        }
        etiqueta="Motivo"
        placeholder="Ej. Ya pagó; tiene acuerdo de pago; número equivocado…"
        obligatorio
        textoBoton="Quitar de la lista"
        destructivo
        onCerrar={() => setPorQuitar(null)}
        onConfirmar={async (t) => {
          const item = porQuitar
          if (!item?.id) return
          await accion(
            () => campanasApi.excluirMensaje(id, item.id as number, t),
            "Cliente quitado de la lista."
          )
          setPorQuitar(null)
        }}
      />
      <ConfirmarEnvio
        abierta={ventana === "enviar"}
        clientes={porEnviar.length}
        valor={valorPorEnviar}
        onCerrar={() => setVentana(null)}
        onConfirmar={(n) =>
          accion(() => campanasApi.iniciarEnvio(id, n), "Envío iniciado.")
        }
      />
      <VentanaTexto
        abierta={ventana === "detener"}
        titulo="Detener envío"
        descripcion="Los mensajes que siguen en cola se cancelan y no salen. Los que ya se enviaron no se pueden anular."
        etiqueta="Motivo"
        obligatorio
        textoBoton="Detener envío"
        destructivo
        onCerrar={() => setVentana(null)}
        onConfirmar={(t) => accion(() => campanasApi.detener(id, t), "Envío detenido.")}
      />
      <ConfirmDialog
        abierto={porCancelar !== null}
        titulo="¿Cancelar este mensaje?"
        descripcion={
          porCancelar
            ? `No se le enviará a ${porCancelar.cliente ?? porCancelar.lote} (${porCancelar.telefono}).`
            : null
        }
        textoConfirmar="Cancelar mensaje"
        destructivo
        onCancelar={() => setPorCancelar(null)}
        onConfirmar={() => {
          const item = porCancelar
          setPorCancelar(null)
          if (item?.id) {
            void accion(
              () => campanasApi.cancelarMensaje(id, item.id as number),
              "Mensaje cancelado."
            )
          }
        }}
      />
      <VentanaTexto
        abierta={ventana === "descartar"}
        titulo="Descartar campaña"
        descripcion="No se envía ningún mensaje. Se puede abrir otra para esta semana."
        etiqueta="Motivo"
        obligatorio
        textoBoton="Descartar"
        destructivo
        onCerrar={() => setVentana(null)}
        onConfirmar={(t) =>
          accion(() => campanasApi.descartar(id, t), "Campaña descartada.")
        }
      />
      <VentanaTexto
        abierta={ventana === "prueba"}
        titulo="Enviarme una prueba"
        descripcion="Manda el primer mensaje de la lista a tu celular, tal como le llegaría al cliente."
        etiqueta="Tu celular"
        placeholder="0991234567"
        obligatorio
        multilinea={false}
        textoBoton="Enviar prueba"
        onCerrar={() => setVentana(null)}
        onConfirmar={async (t) => {
          try {
            const r = await campanasApi.prueba(id, t)
            toast({
              variant: "success",
              description: `Prueba enviada a ${r.telefono} (mensaje de ${r.lote}).`,
            })
            setVentana(null)
          } catch (e) {
            toast({
              variant: "error",
              title: "No se pudo enviar la prueba",
              description: errorTexto(e),
            })
          }
        }}
      />
    </div>
  )
}
