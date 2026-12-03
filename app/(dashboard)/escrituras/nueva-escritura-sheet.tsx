"use client"

import { useEffect, useState } from "react"
import { Loader2, Search } from "lucide-react"

import { PillTabs } from "@/components/shared/pill-tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import {
  EscriturasApiError,
  buscarVentasParaEscritura,
  crearEscritura,
  editarEscritura,
  listarProyectosEscritura,
  type EscrituraDetalle,
  type Tramita,
  type VentaParaEscritura,
} from "@/lib/api/escrituras-api"
import { cn } from "@/lib/utils"

import { dinero, fechaCorta } from "./escrituras-comun"

type Formulario = {
  tramita: Tramita
  lote: string
  cliente: string
  identificacion: string
  // id del proyecto como texto ("" = sin proyecto).
  proyectoId: string
  valor: string
  numeroPagos: string
  numeroNotaria: string
  observacion: string
}

const VACIO: Formulario = {
  tramita: "empresa",
  lote: "",
  cliente: "",
  identificacion: "",
  proyectoId: "",
  valor: "",
  numeroPagos: "",
  numeroNotaria: "",
  observacion: "",
}

function mensaje(err: unknown, porDefecto: string) {
  return err instanceof EscriturasApiError ? err.message : porDefecto
}

function aDatos(f: Formulario) {
  return {
    tramita: f.tramita,
    lote: f.lote.trim(),
    cliente: f.cliente.trim(),
    identificacion: f.identificacion.trim() || null,
    proyectoId: f.proyectoId ? Number(f.proyectoId) : null,
    valor: f.valor.trim(),
    numeroPagos: f.numeroPagos.trim() === "" ? null : Number(f.numeroPagos.trim()),
    numeroNotaria: f.numeroNotaria.trim() || null,
    observacion: f.observacion.trim() || null,
  }
}

type Proyecto = { id: number; nombre: string }

// Lista de proyectos para el selector (se pide una vez por visita a la página).
let proyectosCache: Promise<Proyecto[]> | null = null

function useProyectos(): Proyecto[] | null {
  const [lista, setLista] = useState<Proyecto[] | null>(null)
  useEffect(() => {
    let vigente = true
    proyectosCache ??= listarProyectosEscritura().catch((err) => {
      proyectosCache = null
      throw err
    })
    proyectosCache
      .then((l) => vigente && setLista(l))
      .catch(() => vigente && setLista([]))
    return () => {
      vigente = false
    }
  }, [])
  return lista
}

const SIN_PROYECTO = "ninguno"

function validarFormulario(f: Formulario): string | null {
  if (!f.lote.trim()) return "El lote es obligatorio"
  if (!f.cliente.trim()) return "El cliente es obligatorio"
  if (!f.valor.trim()) return "La cuantía es obligatoria"
  if (!(Number(f.valor.trim().replace(",", ".")) > 0))
    return "La cuantía debe ser un número mayor a 0"
  const pagos = f.numeroPagos.trim()
  if (pagos !== "" && !/^[1-9]\d{0,2}$/.test(pagos))
    return "El número de pagos debe ser un entero entre 1 y 999"
  return null
}

function CamposEscritura({
  valores,
  onChange,
  loteBloqueado,
  proyectoBloqueado,
  proyectoAnterior,
}: {
  valores: Formulario
  onChange: (cambios: Partial<Formulario>) => void
  loteBloqueado?: boolean
  // Desde una venta el proyecto es el de la venta.
  proyectoBloqueado?: boolean
  // Nombre escrito a mano en escrituras viejas que aún no tienen proyecto elegido.
  proyectoAnterior?: string | null
}) {
  const proyectos = useProyectos()
  return (
    <div className="grid gap-3.5 sm:grid-cols-2">
      <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
        <legend className="mb-1.5 text-xs font-semibold">
          ¿Quién hace la escritura? *
        </legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {(
            [
              ["empresa", "Nosotros", "Con liquidación de gastos y días estimados"],
              ["cliente", "El cliente", "Sin liquidación ni días estimados"],
            ] as const
          ).map(([valor, titulo, detalle]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={valores.tramita === valor}
              onClick={() => onChange({ tramita: valor })}
              className={cn(
                "flex flex-col rounded-md border px-3 py-2 text-left transition-colors",
                valores.tramita === valor
                  ? "border-primary bg-primary/5 ring-primary/30 ring-1"
                  : "border-border hover:bg-muted/60"
              )}
            >
              <span className="text-[13px] font-semibold">{titulo}</span>
              <span className="text-muted-foreground text-[11px]">{detalle}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <Campo id="esc-lote" etiqueta="Lote *">
        <Input
          id="esc-lote"
          value={valores.lote}
          onChange={(e) => onChange({ lote: e.target.value })}
          readOnly={loteBloqueado}
          maxLength={30}
          className="font-mono"
        />
      </Campo>
      <Campo id="esc-proyecto" etiqueta="Proyecto">
        <Select
          value={valores.proyectoId || SIN_PROYECTO}
          onValueChange={(v) => onChange({ proyectoId: v === SIN_PROYECTO ? "" : v })}
          disabled={proyectoBloqueado || proyectos === null}
        >
          <SelectTrigger id="esc-proyecto" className="w-full">
            <SelectValue
              placeholder={proyectos === null ? "Cargando…" : "Elige el proyecto"}
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SIN_PROYECTO}>Sin proyecto</SelectItem>
            {(proyectos ?? []).map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>
                {p.nombre}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {proyectoAnterior && !valores.proyectoId ? (
          <span className="text-status-reservado-fg text-[11px] font-semibold">
            Escrito antes como «{proyectoAnterior}»: elígelo de la lista.
          </span>
        ) : null}
      </Campo>
      <Campo id="esc-cliente" etiqueta="Cliente *" className="sm:col-span-2">
        <Input
          id="esc-cliente"
          value={valores.cliente}
          onChange={(e) => onChange({ cliente: e.target.value })}
          maxLength={200}
        />
      </Campo>
      <Campo id="esc-identificacion" etiqueta="Cédula / RUC">
        <Input
          id="esc-identificacion"
          value={valores.identificacion}
          onChange={(e) => onChange({ identificacion: e.target.value })}
          maxLength={20}
          inputMode="numeric"
        />
      </Campo>
      <Campo id="esc-valor" etiqueta="Cuantía ($) *">
        <Input
          id="esc-valor"
          value={valores.valor}
          onChange={(e) => onChange({ valor: e.target.value })}
          inputMode="decimal"
          placeholder="0.00"
          className="font-mono"
        />
      </Campo>
      <Campo id="esc-pagos" etiqueta="Número de pagos">
        <Input
          id="esc-pagos"
          value={valores.numeroPagos}
          onChange={(e) => onChange({ numeroPagos: e.target.value })}
          inputMode="numeric"
          placeholder="Ej. 12"
          maxLength={3}
          className="font-mono"
        />
      </Campo>
      <Campo id="esc-notaria" etiqueta="Número de notaría">
        <Input
          id="esc-notaria"
          value={valores.numeroNotaria}
          onChange={(e) => onChange({ numeroNotaria: e.target.value })}
          placeholder="Ej. 5"
          maxLength={50}
        />
      </Campo>
      <Campo id="esc-observacion" etiqueta="Observación" className="sm:col-span-2">
        <Textarea
          id="esc-observacion"
          value={valores.observacion}
          onChange={(e) => onChange({ observacion: e.target.value })}
          rows={3}
          maxLength={5000}
        />
      </Campo>
    </div>
  )
}

function Campo({
  id,
  etiqueta,
  className,
  children,
}: {
  id: string
  etiqueta: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-xs font-semibold">
        {etiqueta}
      </Label>
      {children}
    </div>
  )
}

function Aviso({
  children,
  tono = "error",
}: {
  children: React.ReactNode
  tono?: "error" | "info"
}) {
  return (
    <div
      role={tono === "error" ? "alert" : "status"}
      className={cn(
        "rounded-md px-3 py-2 text-xs font-semibold",
        tono === "error"
          ? "bg-status-bloqueado-bg text-status-bloqueado-fg"
          : "bg-status-reservado-bg text-status-reservado-fg"
      )}
    >
      {children}
    </div>
  )
}

export function NuevaEscrituraSheet({
  abierto,
  onClose,
  onCreada,
  onAbrirExistente,
  tramitaInicial = "empresa",
}: {
  abierto: boolean
  onClose: () => void
  onCreada: (detalle: EscrituraDetalle) => void
  onAbrirExistente: (id: number) => void
  // Opción ya marcada en "¿Quién hace la escritura?" (según la pestaña de la lista).
  tramitaInicial?: Tramita
}) {
  const [modo, setModo] = useState<"venta" | "manual">("venta")
  const [loteBuscado, setLoteBuscado] = useState("")
  const [buscando, setBuscando] = useState(false)
  const [resultado, setResultado] = useState<{
    lote: string
    escrituraExistenteId: number | null
    ventas: VentaParaEscritura[]
  } | null>(null)
  const [venta, setVenta] = useState<VentaParaEscritura | null>(null)
  const [form, setForm] = useState<Formulario>(VACIO)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  // Cada vez que se abre arranca limpio.
  useEffect(() => {
    if (!abierto) return
    setModo("venta")
    setLoteBuscado("")
    setResultado(null)
    setVenta(null)
    setForm({ ...VACIO, tramita: tramitaInicial })
    setError(null)
  }, [abierto, tramitaInicial])

  async function buscar() {
    const lote = loteBuscado.trim()
    if (!lote) return
    setBuscando(true)
    setError(null)
    setVenta(null)
    try {
      const r = await buscarVentasParaEscritura(lote)
      setResultado({ lote, ...r })
      if (r.ventas.length === 1 && !r.escrituraExistenteId) elegir(r.ventas[0])
    } catch (err) {
      setError(mensaje(err, "No se pudo buscar el lote"))
    } finally {
      setBuscando(false)
    }
  }

  function elegir(v: VentaParaEscritura) {
    setVenta(v)
    setForm((f) => ({
      tramita: f.tramita,
      lote: v.lote,
      cliente: v.cliente,
      identificacion: v.identificacion ?? "",
      proyectoId: v.proyectoId ? String(v.proyectoId) : "",
      // La cuantía se digita a mano: no se toma el precio de la venta.
      valor: "",
      numeroPagos: "",
      numeroNotaria: "",
      observacion: "",
    }))
  }

  function pasarAManual() {
    setModo("manual")
    setVenta(null)
    setForm((f) => ({
      ...VACIO,
      tramita: f.tramita,
      lote: resultado?.lote ?? loteBuscado.trim(),
    }))
  }

  async function guardar() {
    const invalido = validarFormulario(form)
    if (invalido) {
      setError(invalido)
      return
    }
    setGuardando(true)
    setError(null)
    try {
      const creada = await crearEscritura({
        ...aDatos(form),
        processId: modo === "venta" ? (venta?.processId ?? null) : null,
      })
      onCreada(creada)
    } catch (err) {
      setError(mensaje(err, "No se pudo crear la escritura"))
    } finally {
      setGuardando(false)
    }
  }

  const mostrarFormulario = modo === "manual" || venta !== null

  return (
    <Sheet open={abierto} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Nueva escritura</SheetTitle>
          <SheetDescription>
            Se crea con los 12 pasos estándar; después puedes renombrarlos, agregar o
            quitar.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 p-5">
          <PillTabs
            value={modo}
            onChange={(m) => {
              if (m === "manual") pasarAManual()
              else {
                setModo("venta")
                setVenta(null)
              }
              setError(null)
            }}
            tabs={[
              { id: "venta", label: "Desde una venta" },
              { id: "manual", label: "Ingreso manual" },
            ]}
          />

          {modo === "venta" ? (
            <>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void buscar()
                }}
              >
                <Input
                  value={loteBuscado}
                  onChange={(e) => setLoteBuscado(e.target.value)}
                  placeholder="Lote, ej. G-M1-02"
                  aria-label="Lote a buscar"
                  className="font-mono"
                  autoFocus
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!loteBuscado.trim() || buscando}
                  className="shrink-0"
                >
                  {buscando ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Search className="size-3.5" />
                  )}
                  Buscar
                </Button>
              </form>

              {resultado?.escrituraExistenteId ? (
                <Aviso tono="info">
                  El lote {resultado.lote} ya tiene una escritura.{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => onAbrirExistente(resultado.escrituraExistenteId!)}
                  >
                    Abrirla
                  </button>
                </Aviso>
              ) : null}

              {resultado && !resultado.escrituraExistenteId ? (
                resultado.ventas.length === 0 ? (
                  <Aviso tono="info">
                    No hay ventas registradas con el lote {resultado.lote}.{" "}
                    <button type="button" className="underline" onClick={pasarAManual}>
                      Ingresarla a mano
                    </button>
                  </Aviso>
                ) : resultado.ventas.length > 1 || !venta ? (
                  <div className="flex flex-col gap-2">
                    <span className="text-muted-foreground text-xs font-semibold">
                      Elige la venta ({resultado.ventas.length})
                    </span>
                    {resultado.ventas.map((v) => (
                      <button
                        key={v.processId}
                        type="button"
                        onClick={() => elegir(v)}
                        aria-pressed={venta?.processId === v.processId}
                        className={cn(
                          "border-border flex flex-col rounded-md border px-3 py-2.5 text-left text-[12.5px] transition-colors",
                          venta?.processId === v.processId
                            ? "border-primary bg-primary/5"
                            : "hover:bg-muted/60"
                        )}
                      >
                        <span className="font-semibold uppercase">{v.cliente}</span>
                        <span className="text-muted-foreground text-[11.5px]">
                          Venta #{v.processId} · {v.proyecto ?? "Sin proyecto"} ·{" "}
                          {dinero(v.valor)} · {fechaCorta(v.fecha)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null
              ) : null}
            </>
          ) : null}

          {mostrarFormulario ? (
            <CamposEscritura
              valores={form}
              onChange={(c) => setForm((f) => ({ ...f, ...c }))}
              loteBloqueado={modo === "venta"}
              proyectoBloqueado={modo === "venta"}
            />
          ) : null}

          {error ? <Aviso>{error}</Aviso> : null}
        </div>

        <SheetFooter className="border-border mt-auto border-t p-5">
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void guardar()}
              disabled={!mostrarFormulario || guardando}
            >
              {guardando ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Crear escritura
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export function EditarEscrituraSheet({
  abierto,
  detalle,
  onClose,
  onGuardada,
}: {
  abierto: boolean
  detalle: EscrituraDetalle
  onClose: () => void
  onGuardada: (detalle: EscrituraDetalle) => void
}) {
  const [form, setForm] = useState<Formulario>(VACIO)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setForm({
      tramita: detalle.tramita,
      lote: detalle.lote,
      cliente: detalle.cliente,
      identificacion: detalle.identificacion ?? "",
      proyectoId: detalle.proyectoId ? String(detalle.proyectoId) : "",
      valor: detalle.valor ? String(detalle.valor) : "",
      numeroPagos: detalle.numeroPagos === null ? "" : String(detalle.numeroPagos),
      numeroNotaria: detalle.numeroNotaria ?? "",
      observacion: detalle.observacion ?? "",
    })
    setError(null)
  }, [abierto, detalle])

  async function guardar() {
    const invalido = validarFormulario(form)
    if (invalido) {
      setError(invalido)
      return
    }
    setGuardando(true)
    setError(null)
    try {
      onGuardada(await editarEscritura(detalle.id, aDatos(form)))
    } catch (err) {
      setError(mensaje(err, "No se pudieron guardar los datos"))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Sheet open={abierto} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Editar datos de la escritura</SheetTitle>
          <SheetDescription>
            {detalle.processId
              ? `Vinculada a la venta #${detalle.processId}.`
              : "Escritura ingresada a mano."}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 p-5">
          <CamposEscritura
            valores={form}
            onChange={(c) => setForm((f) => ({ ...f, ...c }))}
            proyectoAnterior={detalle.proyectoId ? null : detalle.proyecto}
          />
          {error ? <Aviso>{error}</Aviso> : null}
        </div>
        <SheetFooter className="border-border mt-auto border-t p-5">
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void guardar()} disabled={guardando}>
              {guardando ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Guardar
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
