"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ArrowRight,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Tag,
  Trash2,
  Unlock,
} from "lucide-react"

import { useCan } from "@/components/shared/can"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { AnunciosApiError, anunciosApi, type Anuncio } from "@/lib/api/anuncios-api"
import { cn } from "@/lib/utils"

import { AnuncioFormSheet } from "./anuncio-form-sheet"

const VISIBLES_DE_ENTRADA = 4
// Último momento en que este usuario vio los anuncios (solo en este navegador): lo que
// se publicó después se marca como "Nuevo".
const CLAVE_VISTO = "anconnet:anuncios-visto"

const ESTILO_TIPO: Record<
  Anuncio["tipo"],
  { etiqueta: string; icono: React.ReactNode; fondo: string }
> = {
  LIBERADO: {
    etiqueta: "Lote liberado",
    icono: <Unlock className="size-4" strokeWidth={1.9} />,
    fondo: "bg-status-disponible-bg text-status-disponible-fg",
  },
  PRECIO: {
    etiqueta: "Cambio de precio",
    icono: <Tag className="size-4" strokeWidth={1.9} />,
    fondo: "bg-status-hipotecado-bg text-status-hipotecado-fg",
  },
  NOVEDAD: {
    etiqueta: "Novedad",
    icono: <Megaphone className="size-4" strokeWidth={1.9} />,
    fondo: "bg-accent text-accent-foreground",
  },
}

function leerVisto(): number {
  try {
    return Number(window.localStorage.getItem(CLAVE_VISTO)) || 0
  } catch {
    return 0
  }
}

function guardarVisto() {
  try {
    window.localStorage.setItem(CLAVE_VISTO, String(Date.now()))
  } catch {
    // Sin almacenamiento (modo privado): simplemente no se marca nada como "Nuevo".
  }
}

function dinero(valor: string | null) {
  const n = Number(valor)
  if (valor === null || Number.isNaN(n)) return valor ?? "—"
  return new Intl.NumberFormat("es-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(n)
}

// "hace 5 min", "hace 3 h", "ayer", "12/11/2026"
function cuando(iso: string) {
  const fecha = new Date(iso)
  const ms = Date.now() - fecha.getTime()
  if (Number.isNaN(ms)) return ""
  const min = Math.round(ms / 60000)
  if (min < 1) return "ahora"
  if (min < 60) return `hace ${min} min`
  const horas = Math.round(min / 60)
  if (horas < 24) return `hace ${horas} h`
  const dias = Math.round(horas / 24)
  if (dias === 1) return "ayer"
  if (dias < 7) return `hace ${dias} días`
  return fecha.toLocaleDateString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
}

// Para quien gestiona: anuncios que hoy no se ven en la portada.
function estadoVigencia(a: Anuncio): "programado" | "vencido" | null {
  const ahora = Date.now()
  if (new Date(a.visible_desde).getTime() > ahora) return "programado"
  if (a.visible_hasta && new Date(a.visible_hasta).getTime() < ahora) return "vencido"
  return null
}

function CambioValor({ anuncio }: { anuncio: Anuncio }) {
  if (!anuncio.valor_anterior && !anuncio.valor_nuevo) return null
  const esPrecio = anuncio.tipo === "PRECIO"
  const formato = (v: string | null) => (esPrecio ? dinero(v) : (v ?? "—"))
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-[12px]">
      <span className="text-muted-foreground line-through decoration-1">
        {formato(anuncio.valor_anterior)}
      </span>
      <ArrowRight className="text-muted-foreground size-3 shrink-0" />
      <span className="font-semibold">{formato(anuncio.valor_nuevo)}</span>
    </span>
  )
}

function FilaAnuncio({
  anuncio,
  esNuevo,
  puedeGestionar,
  onEditar,
  onEliminar,
}: {
  anuncio: Anuncio
  esNuevo: boolean
  puedeGestionar: boolean
  onEditar: () => void
  onEliminar: () => void
}) {
  const estilo = ESTILO_TIPO[anuncio.tipo] ?? ESTILO_TIPO.NOVEDAD
  const vigencia = estadoVigencia(anuncio)
  return (
    <li
      className={cn(
        "flex gap-3 rounded-md border px-3 py-2.5",
        anuncio.fijado ? "border-primary/30 bg-primary/5" : "border-border",
        vigencia && "opacity-70"
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          estilo.fondo
        )}
        title={estilo.etiqueta}
      >
        {estilo.icono}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-[13px] leading-snug font-bold [overflow-wrap:anywhere]">
            {anuncio.titulo}
          </p>
          {anuncio.fijado ? (
            <Pin
              className="text-primary mt-0.5 size-3.5 shrink-0"
              strokeWidth={2}
              aria-label="Fijado"
            />
          ) : null}
          {vigencia ? (
            <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase">
              {vigencia}
            </span>
          ) : null}
          {esNuevo && !vigencia ? (
            <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold">
              Nuevo
            </span>
          ) : null}
        </div>

        {anuncio.tipo !== "NOVEDAD" || anuncio.lote_codigo ? (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {anuncio.lote_codigo ? (
              <span className="font-mono text-[12px] font-semibold">
                {anuncio.lote_codigo}
                {anuncio.proyecto ? (
                  <span className="text-muted-foreground font-sans font-normal">
                    {" "}
                    · {anuncio.proyecto}
                  </span>
                ) : null}
              </span>
            ) : null}
            <CambioValor anuncio={anuncio} />
          </div>
        ) : null}

        {anuncio.mensaje ? (
          <p className="text-muted-foreground mt-1 line-clamp-3 text-[12.5px] whitespace-pre-line [overflow-wrap:anywhere]">
            {anuncio.mensaje}
          </p>
        ) : null}

        <div className="text-muted-foreground mt-1.5 flex items-center gap-2 text-[11px]">
          <span>
            {cuando(anuncio.visible_desde)}
            {anuncio.creado_por_nombre ? ` · ${anuncio.creado_por_nombre}` : ""}
          </span>
          {puedeGestionar ? (
            <span className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={onEditar}
                aria-label="Editar anuncio"
                title="Editar"
                className="hover:bg-muted hover:text-foreground rounded p-1 transition-colors"
              >
                <Pencil className="size-3.5" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={onEliminar}
                aria-label="Eliminar anuncio"
                title="Eliminar"
                className="hover:bg-status-bloqueado-bg hover:text-status-bloqueado-fg rounded p-1 transition-colors"
              >
                <Trash2 className="size-3.5" strokeWidth={1.8} />
              </button>
            </span>
          ) : null}
        </div>
      </div>
    </li>
  )
}

/**
 * Anuncios de la portada: lotes liberados y cambios de precio (automáticos) y los
 * anuncios que se publiquen a mano. Si no hay ninguno y el usuario no puede publicar,
 * el panel no se muestra.
 */
export function AnunciosPanel() {
  const toast = useToast()
  const puedeGestionar = useCan("anuncios:gestionar")
  const [anuncios, setAnuncios] = useState<Anuncio[] | null>(null)
  const [error, setError] = useState(false)
  const [verTodos, setVerTodos] = useState(false)
  const [vistoAntes, setVistoAntes] = useState<number>(0)
  const [formulario, setFormulario] = useState<{ anuncio: Anuncio | null } | null>(null)
  const [porEliminar, setPorEliminar] = useState<Anuncio | null>(null)
  // Solo quien gestiona: incluir programados a futuro y vencidos.
  const [incluirInactivos, setIncluirInactivos] = useState(false)

  const cargar = useCallback(() => {
    setError(false)
    ;(incluirInactivos ? anunciosApi.todos() : anunciosApi.activos())
      .then(setAnuncios)
      .catch(() => setError(true))
  }, [incluirInactivos])

  useEffect(() => {
    setVistoAntes(leerVisto())
    cargar()
  }, [cargar])

  // Unos segundos después de mostrarlos, quedan como vistos para la próxima visita.
  useEffect(() => {
    if (!anuncios || anuncios.length === 0) return
    const id = window.setTimeout(guardarVisto, 3000)
    return () => window.clearTimeout(id)
  }, [anuncios])

  const filtrados = useMemo(() => anuncios ?? [], [anuncios])
  const visibles = verTodos ? filtrados : filtrados.slice(0, VISIBLES_DE_ENTRADA)
  const nuevos = (anuncios ?? []).filter(
    (a) => !estadoVigencia(a) && new Date(a.visible_desde).getTime() > vistoAntes
  ).length

  async function eliminar(anuncio: Anuncio) {
    setPorEliminar(null)
    try {
      await anunciosApi.eliminar(anuncio.id)
      setAnuncios((lista) => lista?.filter((a) => a.id !== anuncio.id) ?? null)
      toast({ variant: "success", description: "Anuncio eliminado." })
    } catch (err) {
      toast({
        variant: "error",
        title: "No se pudo eliminar el anuncio",
        description: err instanceof AnunciosApiError ? err.message : "Intenta de nuevo.",
      })
    }
  }

  // Sin anuncios (o sin poder cargarlos) y sin permiso para publicar: no ocupa lugar.
  if (!puedeGestionar && (error || !anuncios || anuncios.length === 0)) return null

  return (
    <section className="bg-card border-border shrink-0 rounded-lg border p-4 lg:p-4.5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Megaphone className="text-primary size-4.5" strokeWidth={1.8} />
        <h2 className="text-sm font-bold">Anuncios</h2>
        {nuevos > 0 ? (
          <span className="bg-primary text-primary-foreground rounded-full px-2 py-0.5 text-[10.5px] font-bold">
            {nuevos} {nuevos === 1 ? "nuevo" : "nuevos"}
          </span>
        ) : null}
        {puedeGestionar ? (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => setFormulario({ anuncio: null })}
          >
            <Plus className="size-3.5" strokeWidth={2} />
            Nuevo anuncio
          </Button>
        ) : null}
      </div>

      {error ? (
        <p className="text-status-bloqueado-fg text-[12px]">
          No se pudieron cargar los anuncios.
        </p>
      ) : !anuncios ? (
        <p className="text-muted-foreground text-[12px]">Cargando anuncios…</p>
      ) : filtrados.length === 0 ? (
        <p className="text-muted-foreground text-[12.5px]">
          No hay anuncios. Los lotes liberados y los cambios de precio aparecen aquí solos.
        </p>
      ) : (
        <ul
          className={cn(
            "flex flex-col gap-2",
            verTodos && "max-h-[28rem] overflow-y-auto pr-1"
          )}
        >
          {visibles.map((a) => (
            <FilaAnuncio
              key={a.id}
              anuncio={a}
              esNuevo={new Date(a.visible_desde).getTime() > vistoAntes}
              puedeGestionar={puedeGestionar}
              onEditar={() => setFormulario({ anuncio: a })}
              onEliminar={() => setPorEliminar(a)}
            />
          ))}
        </ul>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        {filtrados.length > VISIBLES_DE_ENTRADA ? (
          <button
            type="button"
            onClick={() => setVerTodos((v) => !v)}
            className="text-primary text-[12.5px] font-semibold hover:underline"
          >
            {verTodos ? "Ver menos" : `Ver todos (${filtrados.length})`}
          </button>
        ) : null}
        {puedeGestionar ? (
          <button
            type="button"
            onClick={() => {
              setAnuncios(null)
              setIncluirInactivos((v) => !v)
            }}
            className="text-muted-foreground hover:text-foreground text-[12px] font-semibold hover:underline"
          >
            {incluirInactivos ? "Ver solo los vigentes" : "Ver también programados y vencidos"}
          </button>
        ) : null}
      </div>

      <AnuncioFormSheet
        open={formulario !== null}
        anuncio={formulario?.anuncio ?? null}
        onOpenChange={(open) => {
          if (!open) setFormulario(null)
        }}
        onGuardado={cargar}
      />

      <ConfirmDialog
        abierto={porEliminar !== null}
        titulo="¿Eliminar este anuncio?"
        descripcion={porEliminar ? `«${porEliminar.titulo}» deja de verse en la portada.` : null}
        textoConfirmar="Eliminar"
        destructivo
        onConfirmar={() => porEliminar && void eliminar(porEliminar)}
        onCancelar={() => setPorEliminar(null)}
      />
    </section>
  )
}
