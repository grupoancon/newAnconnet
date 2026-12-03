"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowRight, Download } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Spinner } from "@/components/shared/spinner"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  InventarioApiError,
  obtenerHistorialLote,
  obtenerHistorialProyecto,
  type CambioHistorial,
  type EventoHistorial,
  type HistorialCambios,
} from "@/lib/api/inventario-api"
import {
  CAMPOS_DINERO,
  CAMPOS_URL,
  ETIQUETAS,
  IMPORTANTES,
  cambiosVisibles,
  descargarHistorialExcel,
  esEventoRelevante,
  esImportante,
  formatearFechaHora,
  lineasComponentes,
} from "@/lib/inventario-historial"
import { cn } from "@/lib/utils"

function ValorCampo({
  campo,
  valor,
  nombreProyecto,
}: {
  campo: string
  valor: string | null
  nombreProyecto?: (id: number) => string | null | undefined
}) {
  if (valor === null || valor === "") {
    return <span className="text-muted-foreground italic">vacío</span>
  }
  if (CAMPOS_DINERO.has(campo) && !Number.isNaN(Number(valor))) {
    return (
      <span className="font-mono">
        {new Intl.NumberFormat("es-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 2,
        }).format(Number(valor))}
      </span>
    )
  }
  if (CAMPOS_URL.has(campo)) {
    return (
      <a
        href={valor}
        target="_blank"
        rel="noreferrer"
        className="text-primary underline underline-offset-2"
      >
        ver imagen
      </a>
    )
  }
  if (campo === "componentesAlicuota") {
    const lineas = lineasComponentes(valor)
    return (
      <span className="flex flex-col gap-0.5">
        {lineas.map((linea, i) => (
          <span key={i}>{linea}</span>
        ))}
      </span>
    )
  }
  if (campo === "id_proyecto") {
    const nombre = nombreProyecto?.(Number(valor))
    return <span>{nombre || `#${valor}`}</span>
  }
  return <span className="break-words">{valor}</span>
}

function CambioImportante({
  cambio,
  accion,
}: {
  cambio: CambioHistorial
  accion: string
}) {
  const soloNuevo = accion === "CREATE" || cambio.sinAnterior
  const soloAnterior = accion === "DELETE"
  const esEstado = cambio.campo === "estado"
  const valor = (v: string | null, destacado: boolean) =>
    esEstado ? (
      <span
        className={cn(
          "rounded px-1.5 py-0.5 text-[11px] font-bold uppercase",
          destacado ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"
        )}
      >
        {v?.trim() || "—"}
      </span>
    ) : (
      <span className={destacado ? "font-semibold" : "text-muted-foreground line-through"}>
        <ValorCampo campo={cambio.campo} valor={v} />
      </span>
    )

  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] [overflow-wrap:anywhere]">
      <span className="text-muted-foreground w-16 shrink-0 text-[11.5px] font-semibold">
        {IMPORTANTES[cambio.campo]}
      </span>
      {soloAnterior ? (
        valor(cambio.antes, false)
      ) : soloNuevo ? (
        valor(cambio.despues, true)
      ) : (
        <>
          {valor(cambio.antes, false)}
          <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
          {valor(cambio.despues, true)}
        </>
      )}
    </li>
  )
}

function DetalleOtros({
  cambios,
  accion,
  nombreProyecto,
}: {
  cambios: CambioHistorial[]
  accion: string
  nombreProyecto?: (id: number) => string | null | undefined
}) {
  const [abierto, setAbierto] = useState(false)
  if (cambios.length === 0) return null
  const nombres = cambios.map((c) => ETIQUETAS[c.campo] ?? c.campo).join(", ")
  const verbo = accion === "CREATE" ? "Datos" : "También cambió"
  return (
    <div className="text-muted-foreground mt-1.5 text-[12px]">
      <span>
        {verbo}: {nombres}.{" "}
      </span>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="text-primary font-semibold hover:underline"
      >
        {abierto ? "Ocultar" : "Ver detalle"}
      </button>
      {abierto ? (
        <ul className="border-border mt-1.5 space-y-1 border-l-2 pl-2.5">
          {cambios.map((c) => (
            <li key={c.campo} className="flex min-w-0 flex-wrap gap-x-1.5 [overflow-wrap:anywhere]">
              <span className="font-semibold">{ETIQUETAS[c.campo] ?? c.campo}:</span>
              {accion !== "CREATE" && !c.sinAnterior ? (
                <>
                  <ValorCampo campo={c.campo} valor={c.antes} nombreProyecto={nombreProyecto} />
                  <span>→</span>
                </>
              ) : null}
              <span className="text-foreground">
                <ValorCampo
                  campo={c.campo}
                  valor={accion === "DELETE" ? c.antes : c.despues}
                  nombreProyecto={nombreProyecto}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function titulo(evento: EventoHistorial, tipo: "lote" | "proyecto", importantes: CambioHistorial[]) {
  const objeto = tipo === "lote" ? "el lote" : "el proyecto"
  if (evento.accion === "CREATE") return `Creó ${objeto}`
  if (evento.accion === "DELETE") return `Eliminó ${objeto}`
  const campos = importantes.map((c) => c.campo)
  const cambioEstado = campos.includes("estado")
  const cambioValor = campos.some((c) => c !== "estado")
  if (cambioEstado && cambioValor) return "Cambió valores y estado"
  if (cambioEstado) return "Cambió el estado"
  if (cambioValor) return campos.length === 1 && campos[0] === "pvp" ? "Cambió el precio" : "Cambió valores"
  return `Editó ${objeto}`
}

function EventoFila({
  evento,
  tipo,
  nombreProyecto,
}: {
  evento: EventoHistorial
  tipo: "lote" | "proyecto"
  nombreProyecto?: (id: number) => string | null | undefined
}) {
  const usuario =
    evento.usuario ?? (evento.origen === "intranet-vieja" ? "Sin usuario" : "Sistema")
  const cambios = cambiosVisibles(evento)
  const importantes = cambios.filter(esImportante)
  const otros = cambios.filter((c) => !esImportante(c))

  return (
    <li className="relative min-w-0 pb-5 pl-5 last:pb-0">
      <span
        aria-hidden
        className={cn(
          "absolute top-1.5 -left-[5px] size-2.5 rounded-full",
          importantes.length > 0 ? "bg-primary" : "bg-border"
        )}
      />
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[13px] font-bold">{titulo(evento, tipo, importantes)}</span>
        {evento.origen === "intranet-vieja" ? (
          <span className="text-muted-foreground text-[10.5px] font-semibold uppercase">
            · intranet vieja
          </span>
        ) : null}
      </div>
      <p className="text-muted-foreground mb-1.5 text-[11.5px]">
        {usuario} · {formatearFechaHora(evento.fecha)}
      </p>

      {importantes.length > 0 ? (
        <ul className="space-y-1">
          {importantes.map((c) => (
            <CambioImportante key={c.campo} cambio={c} accion={evento.accion} />
          ))}
        </ul>
      ) : cambios.length === 0 && evento.descripcion ? (
        <p className="text-[12.5px]">{evento.descripcion}</p>
      ) : null}

      <DetalleOtros cambios={otros} accion={evento.accion} nombreProyecto={nombreProyecto} />

      {evento.motivo ? (
        <p className="mt-1.5 text-[12px] italic">“{evento.motivo}”</p>
      ) : null}
    </li>
  )
}

/**
 * Historial de cambios de un lote o de un proyecto. Por defecto muestra solo los
 * cambios de valores y de estado (lo que importa); el resto se puede ver con
 * "Mostrar todos". En lotes incluye lo registrado en la intranet vieja.
 */
export function HistorialCambiosSheet({
  objetivo,
  onOpenChange,
  nombreProyecto,
}: {
  objetivo: {
    tipo: "lote" | "proyecto"
    id: number
    titulo: string
    // Solo lotes: nombre del proyecto, para la columna "Proyecto" del Excel.
    proyecto?: string | null
  } | null
  onOpenChange: (open: boolean) => void
  nombreProyecto?: (id: number) => string | null | undefined
}) {
  const proyectoDelLote = objetivo?.proyecto
  const [datos, setDatos] = useState<HistorialCambios | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [verTodos, setVerTodos] = useState(false)

  useEffect(() => {
    if (!objetivo) return
    let cancelado = false
    setDatos(null)
    setError(null)
    setVerTodos(false)
    const pedido =
      objetivo.tipo === "lote"
        ? obtenerHistorialLote(objetivo.id)
        : obtenerHistorialProyecto(objetivo.id)
    pedido
      .then((respuesta) => {
        if (!cancelado) setDatos(respuesta)
      })
      .catch((err) => {
        if (!cancelado) {
          setError(
            err instanceof InventarioApiError ? err.message : "No se pudo cargar el historial."
          )
        }
      })
    return () => {
      cancelado = true
    }
  }, [objetivo])

  const todos = useMemo(() => datos?.eventos ?? [], [datos])
  const relevantes = useMemo(() => todos.filter(esEventoRelevante), [todos])
  const eventos = verTodos ? todos : relevantes
  const ocultos = todos.length - relevantes.length

  return (
    <Sheet open={Boolean(objetivo)} onOpenChange={(value) => !value && onOpenChange(false)}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Historial de cambios</SheetTitle>
          <SheetDescription>
            {objetivo?.tipo === "lote" ? "Lote " : "Proyecto "}
            <span className="text-foreground font-mono font-bold">{objetivo?.titulo}</span>
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 p-5">
          {datos?.legado && !datos.legado.disponible ? (
            <p className="border-status-reservado-border bg-status-reservado-bg text-status-reservado-fg rounded-md border px-3 py-2 text-[12px]">
              {datos.legado.mensaje ?? "No se pudo leer el historial de la intranet vieja."}{" "}
              Se muestran solo los cambios de este sistema.
            </p>
          ) : null}

          {error ? (
            <EmptyState title="No se pudo cargar el historial" description={error} dashed />
          ) : !datos ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : eventos.length === 0 ? (
            <EmptyState
              title="Sin cambios de valores ni de estado"
              description={
                ocultos > 0
                  ? "Solo hay otros cambios (áreas, plano, datos del proyecto…)."
                  : "Todavía no hay cambios registrados."
              }
              dashed
            />
          ) : (
            <ol className="border-border relative ml-1 border-l">
              {eventos.map((evento) => (
                <EventoFila
                  key={evento.id}
                  evento={evento}
                  tipo={objetivo?.tipo ?? "lote"}
                  nombreProyecto={nombreProyecto}
                />
              ))}
            </ol>
          )}

          {datos && todos.length > 0 && objetivo ? (
            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  descargarHistorialExcel({
                    tipo: objetivo.tipo,
                    eventos: todos.map((e) => ({
                      ...e,
                      lote: objetivo.tipo === "lote" ? objetivo.titulo : null,
                      proyecto:
                        objetivo.tipo === "proyecto" ? objetivo.titulo : (proyectoDelLote ?? null),
                    })),
                    soloImportantes: !verTodos,
                    filtros: [
                      `${objetivo.tipo === "lote" ? "Lote" : "Proyecto"}: ${objetivo.titulo}`,
                    ],
                    nombreArchivo: `historial-${objetivo.tipo}-${objetivo.titulo}`
                      .toLowerCase()
                      .replace(/[^a-z0-9-]+/g, "-"),
                    nombreProyecto,
                  })
                }
              >
                <Download className="size-3.5" />
                Exportar a Excel
              </Button>
            </div>
          ) : null}

          {datos && ocultos > 0 ? (
            <button
              type="button"
              onClick={() => setVerTodos((v) => !v)}
              className="text-primary text-[12.5px] font-semibold hover:underline"
            >
              {verTodos
                ? "Mostrar solo valores y estado"
                : `Mostrar también otros cambios (${ocultos})`}
            </button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
