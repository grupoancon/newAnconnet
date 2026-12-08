"use client"

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import Link from "next/link"
import {
  AlertTriangle,
  BadgeDollarSign,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ExternalLink,
  FileText,
  Gavel,
  History,
  House,
  MessageSquare,
  Plus,
  Receipt,
  RefreshCcw,
  Send,
  Trash2,
  Undo2,
  User,
  XCircle,
  type LucideIcon,
} from "lucide-react"

import { useCan } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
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
  TramitesApiError,
  tramitesApi,
  type CuotaTramite,
  type DetalleTramite,
} from "@/lib/api/tramites-api"
import {
  ESTADO_TRAMITE,
  NOMBRE_TIPO,
  cambioLote,
  dinero,
  fecha,
  fechaHora,
  liquidar,
  planCuotas,
} from "@/lib/tramites"
import { cn } from "@/lib/utils"

const PASOS = ["Borrador", "En revisión", "Aprobado", "Ejecutado"]
// Cambio de lote: después de aprobar se crea el proceso del lote nuevo, y se ejecuta
// cuando ese proceso tiene oferta, financiamiento y pago aprobados.
const PASOS_CAMBIO = ["Borrador", "En revisión", "Aprobado", "Proceso nuevo", "Ejecutado"]
const INDICE: Record<string, number> = {
  borrador: 0,
  en_revision: 1,
  aprobado: 2,
  ejecutado: 4, // = todos los pasos con ✓
  rechazado: 1,
  anulado: 0,
}

const ACCIONES: Record<string, string> = {
  CREAR: "Creó el trámite",
  LEER_SAP: "Leyó los datos de SAP",
  EDITAR_LIQUIDACION: "Editó la liquidación",
  CORREGIR_EN_REVISION: "Corrigió la liquidación en la revisión",
  ENVIAR_REVISION: "Envió a revisión",
  APROBAR: "Aprobó",
  DEVOLVER: "Devolvió para corregir",
  RECHAZAR: "Rechazó",
  EJECUTAR: "Ejecutó el retiro",
  ANULAR: "Anuló el trámite",
  CUOTA_DEVUELTA: "Registró una devolución",
  CUOTA_PENDIENTE: "Desmarcó una devolución",
}

const claseCampo =
  "border-input bg-card focus:border-primary focus:ring-ring/15 w-full rounded-md border px-3 text-sm outline-none focus:ring-3 disabled:bg-muted disabled:text-muted-foreground"

function errorTexto(e: unknown) {
  return e instanceof TramitesApiError ? e.message : "Intenta de nuevo."
}

const n = (v: string | number | null | undefined) =>
  Number(String(v ?? "").replace(",", ".")) || 0

type Formulario = {
  precioVenta: string
  abonoCapital: string
  anticiposEscritura: string
  porcentajeMulta: string
  porcentajeGastos: string
  // "" = se calcula con el %; con valor = escrito a mano (como en la intranet vieja).
  multaManual: string
  gastosManual: string
  // Multas adicionales (grupo «multa») y otros gastos (grupo «otro»).
  otros: FilaConcepto[]
  aplicaNotaCredito: boolean
  porcentajeNotaCredito: string
  notaCreditoManual: string
  diasMora: string
  fechaAbonoCapital: string
  fechaAnticipos: string
  comentarios: string[]
  documentoSap: string
  cuotas: { fecha: string; valor: string }[]
}

function formularioDesde(d: DetalleTramite): Formulario {
  const t = d.tramite
  return {
    precioVenta: t.precio_venta ?? "",
    abonoCapital: t.abono_capital ?? "",
    anticiposEscritura: t.anticipos_escritura ?? "",
    porcentajeMulta: String(Number(t.porcentaje_multa)),
    porcentajeGastos: String(Number(t.porcentaje_gastos)),
    multaManual: t.multa_manual != null ? String(Number(t.multa_manual)) : "",
    gastosManual: t.gastos_manual != null ? String(Number(t.gastos_manual)) : "",
    otros: d.conceptos.map((c) => ({
      concepto: c.concepto,
      valor: c.valor,
      grupo: c.grupo ?? "otro",
    })),
    aplicaNotaCredito: Boolean(t.aplica_nota_credito),
    porcentajeNotaCredito: String(Number(t.porcentaje_nota_credito)),
    notaCreditoManual:
      t.nota_credito_manual != null ? String(Number(t.nota_credito_manual)) : "",
    diasMora: t.dias_mora != null ? String(t.dias_mora) : "",
    fechaAbonoCapital: t.fecha_abono_capital?.slice(0, 10) ?? "",
    fechaAnticipos: t.fecha_anticipos?.slice(0, 10) ?? "",
    comentarios: t.comentarios ?? [],
    documentoSap: t.documento_sap ?? "",
    cuotas: d.cuotas.map((c) => ({ fecha: c.fecha.slice(0, 10), valor: c.valor })),
  }
}

type FilaConcepto = { concepto: string; valor: string; grupo: "multa" | "otro" }

const RAZON: Record<string, string> = {
  retiro_desistimiento: "Desistimiento",
  retiro_incumplimiento: "Incumplimiento",
}

/** Tarjeta con ícono y título, como las del módulo viejo. */
function Tarjeta({
  icono: Icono,
  titulo,
  extra,
  children,
}: {
  icono: LucideIcon
  titulo: string
  extra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="bg-card border-border rounded-lg border p-4 shadow-sm sm:p-5">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span className="bg-primary/10 text-primary flex size-7 items-center justify-center rounded-md">
          <Icono className="size-4" strokeWidth={1.8} />
        </span>
        <h2 className="text-sm font-bold">{titulo}</h2>
        {extra ? <div className="ml-auto">{extra}</div> : null}
      </header>
      {children}
    </section>
  )
}

function Dato({
  etiqueta,
  valor,
  ancho,
}: {
  etiqueta: string
  valor: React.ReactNode
  ancho?: boolean
}) {
  return (
    <div className={cn("min-w-0", ancho && "col-span-2 sm:col-span-1")}>
      <dt className="text-muted-foreground text-[11.5px] font-semibold">{etiqueta}</dt>
      <dd className="truncate font-semibold">{valor ?? "—"}</dd>
    </div>
  )
}

function Total({ valor }: { valor: number }) {
  return (
    <span className="border-border rounded-full border px-2 py-0.5 font-mono text-[11.5px] font-semibold">
      Total: {dinero(valor)}
    </span>
  )
}

function Linea({
  etiqueta,
  valor,
  fuerte,
  borde,
}: {
  etiqueta: string
  valor: number
  fuerte?: boolean
  borde?: boolean
}) {
  return (
    <div
      className={cn(
        "flex justify-between gap-3",
        borde && "border-border border-t pt-1.5",
        fuerte && "font-bold"
      )}
    >
      <dt className={fuerte ? undefined : "text-muted-foreground"}>{etiqueta}</dt>
      <dd className="font-mono">{dinero(valor)}</dd>
    </div>
  )
}

function Switch({
  checked,
  disabled,
  onCheckedChange,
}: {
  checked: boolean
  disabled?: boolean
  onCheckedChange: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-60",
        checked ? "bg-primary" : "bg-muted-foreground/30"
      )}
    >
      <span
        className={cn(
          "bg-card inline-block size-4 rounded-full shadow transition-transform",
          checked ? "translate-x-4.5" : "translate-x-0.5"
        )}
      />
    </button>
  )
}

/** Multa o gastos administrativos: % que la calcula y valor a mano que la reemplaza. */
function FilaMulta({
  concepto,
  porcentaje,
  base,
  calculado,
  ayuda,
  manual,
  editable,
  onPorcentaje,
  onManual,
}: {
  concepto: string
  porcentaje: string
  base: string
  calculado: number
  ayuda?: string
  manual: string
  editable: boolean
  onPorcentaje: (v: string) => void
  onManual: (v: string) => void
}) {
  return (
    <div className="border-border rounded-md border p-3">
      <p className="mb-2 text-[12.5px] font-semibold">{concepto}</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <input
            aria-label={`% de ${concepto}`}
            inputMode="decimal"
            value={porcentaje}
            disabled={!editable || manual !== ""}
            onChange={(e) => onPorcentaje(e.target.value)}
            className={cn(claseCampo, "h-9 w-16 font-mono")}
          />
          <span className="text-muted-foreground text-[12px]">% {base}</span>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <input
            aria-label={`Valor de ${concepto}`}
            inputMode="decimal"
            value={manual}
            placeholder={calculado.toFixed(2)}
            disabled={!editable}
            onChange={(e) => onManual(e.target.value)}
            className={cn(claseCampo, "h-9 w-32 font-mono")}
          />
          {editable && manual !== "" ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-9"
              onClick={() => onManual("")}
            >
              Usar %
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-muted-foreground mt-1 text-[11px]">
        {manual !== ""
          ? "Valor escrito a mano."
          : (ayuda ?? "Se calcula con el %; escribe un valor para cambiarlo.")}
      </p>
    </div>
  )
}

/** Filas concepto/valor de un grupo (multas adicionales u otros gastos). */
function FilasConceptos({
  grupo,
  filas,
  editable,
  onChange,
  textoAgregar,
  vacio,
}: {
  grupo: "multa" | "otro"
  filas: FilaConcepto[]
  editable: boolean
  onChange: (filas: FilaConcepto[]) => void
  textoAgregar: string
  vacio?: string
}) {
  const propias = filas
    .map((f, indice) => ({ f, indice }))
    .filter(({ f }) => f.grupo === grupo)
  const cambiar = (indice: number, cambio: Partial<FilaConcepto>) =>
    onChange(filas.map((x, j) => (j === indice ? { ...x, ...cambio } : x)))
  return (
    <div className="flex flex-col gap-2">
      {propias.length === 0 && vacio && !editable ? (
        <p className="text-muted-foreground text-[12.5px]">{vacio}</p>
      ) : null}
      {propias.map(({ f, indice }) => (
        <div key={indice} className="flex gap-2">
          <input
            aria-label="Concepto"
            value={f.concepto}
            disabled={!editable}
            placeholder="Concepto"
            onChange={(e) => cambiar(indice, { concepto: e.target.value })}
            className={cn(claseCampo, "h-9 min-w-0 flex-1")}
          />
          <input
            aria-label="Valor"
            inputMode="decimal"
            value={f.valor}
            disabled={!editable}
            placeholder="0.00"
            onChange={(e) => cambiar(indice, { valor: e.target.value })}
            className={cn(claseCampo, "h-9 w-32 font-mono")}
          />
          {editable ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label="Quitar"
              onClick={() => onChange(filas.filter((_, j) => j !== indice))}
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
        </div>
      ))}
      {editable ? (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...filas, { concepto: "", valor: "", grupo }])}
        >
          <Plus className="size-3.5" /> {textoAgregar}
        </Button>
      ) : null}
    </div>
  )
}

function Campo({
  etiqueta,
  children,
  ayuda,
}: {
  etiqueta: string
  children: React.ReactNode
  ayuda?: string
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-[11.5px] font-semibold">
        {etiqueta}
      </span>
      {children}
      {ayuda ? <span className="text-muted-foreground text-[11px]">{ayuda}</span> : null}
    </label>
  )
}

// Ventana con un texto (motivo u observación).
function VentanaTexto({
  abierta,
  titulo,
  descripcion,
  etiqueta,
  obligatorio,
  textoBoton,
  destructivo,
  onCerrar,
  onConfirmar,
}: {
  abierta: boolean
  titulo: string
  descripcion?: string
  etiqueta: string
  obligatorio: boolean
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
            htmlFor="tramite-texto"
            className="text-muted-foreground mb-1.5 block text-xs font-semibold"
          >
            {etiqueta}
            {obligatorio ? "" : " (opcional)"}
          </label>
          <textarea
            id="tramite-texto"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={4}
            maxLength={1000}
            className={cn(claseCampo, "resize-none py-2.5")}
          />
        </div>
        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant={destructivo ? "destructive" : "default"}
            disabled={(obligatorio && !texto.trim()) || isSaving}
            onClick={() => startSaving(async () => onConfirmar(texto.trim()))}
          >
            {isSaving ? "Un momento…" : textoBoton}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

// Confirmación fuerte para ejecutar: escribir el código del lote.
function ConfirmarEjecucion({
  abierta,
  lote,
  cliente,
  devolucion,
  loteDestino,
  cesionario,
  abonoAplicado,
  precioActual,
  avisos,
  onCerrar,
  onConfirmar,
}: {
  abierta: boolean
  lote: string
  cliente: string | null
  devolucion: string
  /** Solo en cambio de lote. */
  loteDestino?: string | null
  /** Solo en cesión de derechos: nuevo titular. */
  cesionario?: string | null
  abonoAplicado?: string
  /** Precio actual del lote que se libera (no aplica en la cesión). */
  precioActual?: number | null
  avisos: string[]
  onCerrar: () => void
  onConfirmar: (confirmacion: string, precio: number | null) => Promise<void>
}) {
  const [texto, setTexto] = useState("")
  // Retiro y cambio de lote: el lote se libera y hay que decir con qué precio queda.
  const liberaLote = !cesionario
  const [modoPrecio, setModoPrecio] = useState<"" | "mismo" | "nuevo">("")
  const [precioNuevo, setPrecioNuevo] = useState("")
  const [isSaving, startSaving] = useTransition()
  useEffect(() => {
    if (abierta) {
      setTexto("")
      setModoPrecio("")
      setPrecioNuevo("")
    }
  }, [abierta])
  const coincide = texto.trim().toUpperCase() === lote.toUpperCase()
  const tienePrecioActual = precioActual != null && precioActual > 0
  const precioElegido =
    modoPrecio === "mismo"
      ? (precioActual ?? null)
      : modoPrecio === "nuevo" &&
          /^\d+(\.\d{1,2})?$/.test(precioNuevo) &&
          Number(precioNuevo) > 0
        ? Number(precioNuevo)
        : null
  const precioListo = !liberaLote || precioElegido != null
  return (
    <Sheet open={abierta} onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-sm">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>
            {cesionario
              ? "¿Ejecutar la cesión?"
              : loteDestino
                ? "¿Ejecutar el cambio de lote?"
                : "¿Ejecutar el retiro?"}
          </SheetTitle>
          <SheetDescription>
            {cesionario
              ? `El proceso de ${cesionario} ya está aprobado. Se cierra el proceso de ${cliente ?? "el cliente anterior"} y el lote ${lote} sigue en convenio, ahora a nombre de ${cesionario}.`
              : loteDestino
                ? `El proceso de ${loteDestino} ya está aprobado. Se cierra el proceso anterior de ${cliente ?? "el cliente"} y el lote ${lote} vuelve a quedar Libre (sale en el historial del lote y como anuncio en la portada).`
                : `Se cierra el proceso de venta de ${cliente ?? "el cliente"} y el lote ${lote} vuelve a quedar Libre (sale en el historial del lote y como anuncio en la portada).`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 p-5 text-[13px]">
          {cesionario || loteDestino ? (
            <p>
              Abono que pasó a {cesionario ?? loteDestino}:{" "}
              <b className="font-mono">{dinero(abonoAplicado)}</b>
            </p>
          ) : (
            <p>
              Devolución acordada: <b className="font-mono">{dinero(devolucion)}</b>
            </p>
          )}
          {liberaLote ? (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-xs font-semibold">
                Precio con el que queda el lote {lote}{" "}
                <span className="text-destructive">*</span>
              </legend>
              <div
                className={cn("grid gap-2", tienePrecioActual && "grid-cols-2")}
                role="radiogroup"
              >
                {(
                  [
                    ...(tienePrecioActual
                      ? ([["mismo", "El mismo", dinero(String(precioActual))]] as const)
                      : []),
                    ["nuevo", "Precio nuevo", "Escribe otro valor"],
                  ] as const
                ).map(([valor, titulo, detalle]) => (
                  <button
                    key={valor}
                    type="button"
                    role="radio"
                    aria-checked={modoPrecio === valor}
                    onClick={() => setModoPrecio(valor)}
                    className={cn(
                      "flex flex-col rounded-md border px-3 py-2 text-left transition-colors",
                      modoPrecio === valor
                        ? "border-primary bg-primary/5 ring-primary/30 ring-1"
                        : "border-border hover:bg-muted/60"
                    )}
                  >
                    <span className="text-[13px] font-semibold">{titulo}</span>
                    <span
                      className={cn(
                        "text-muted-foreground text-[11px]",
                        valor === "mismo" && "font-mono"
                      )}
                    >
                      {detalle}
                    </span>
                  </button>
                ))}
              </div>
              {!tienePrecioActual ? (
                <p className="text-muted-foreground text-[11px]">
                  El lote no tiene precio en el inventario: pon uno.
                </p>
              ) : null}
              {modoPrecio === "nuevo" ? (
                <input
                  value={precioNuevo}
                  onChange={(e) =>
                    setPrecioNuevo(
                      e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1")
                    )
                  }
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  placeholder="Ej. 25000 o 25000.50"
                  aria-label="Precio nuevo del lote"
                  className={cn(claseCampo, "mt-1 h-10 font-mono")}
                />
              ) : null}
            </fieldset>
          ) : null}
          {avisos.map((a) => (
            <p
              key={a}
              className="border-status-reservado-border bg-status-reservado-bg text-status-reservado-fg rounded-md border px-3 py-2 text-[12px]"
            >
              {a}
            </p>
          ))}
          <label
            htmlFor="confirmar-lote"
            className="text-muted-foreground text-xs font-semibold"
          >
            Para confirmar, escribe el código del lote ({lote})
          </label>
          <input
            id="confirmar-lote"
            value={texto}
            onChange={(e) => setTexto(e.target.value.toUpperCase())}
            autoComplete="off"
            placeholder={lote}
            className={cn(claseCampo, "h-11 text-center font-mono text-base")}
          />
        </div>
        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={!coincide || !precioListo || isSaving}
            onClick={() =>
              startSaving(async () =>
                onConfirmar(texto.trim(), liberaLote ? precioElegido : null)
              )
            }
          >
            {isSaving
              ? "Ejecutando…"
              : cesionario
                ? "Sí, ejecutar la cesión"
                : loteDestino
                  ? "Sí, ejecutar el cambio"
                  : "Sí, ejecutar el retiro"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

// Registrar la devolución de una cuota.
function MarcarCuota({
  cuota,
  onCerrar,
  onConfirmar,
}: {
  cuota: CuotaTramite | null
  onCerrar: () => void
  onConfirmar: (datos: {
    fecha: string
    comprobante: string
    observacion: string
  }) => Promise<void>
}) {
  const [fechaDev, setFechaDev] = useState("")
  const [comprobante, setComprobante] = useState("")
  const [observacion, setObservacion] = useState("")
  const [isSaving, startSaving] = useTransition()
  useEffect(() => {
    if (!cuota) return
    setFechaDev(new Date().toISOString().slice(0, 10))
    setComprobante("")
    setObservacion("")
  }, [cuota])
  return (
    <Sheet open={Boolean(cuota)} onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-sm">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Registrar devolución</SheetTitle>
          <SheetDescription>
            Cuota {cuota?.numero} · {dinero(cuota?.valor)} · prevista para{" "}
            {fecha(cuota?.fecha)}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 p-5">
          <Campo etiqueta="Fecha en que se devolvió">
            <input
              type="date"
              value={fechaDev}
              onChange={(e) => setFechaDev(e.target.value)}
              className={cn(claseCampo, "h-10")}
            />
          </Campo>
          <Campo etiqueta="Comprobante (opcional)">
            <input
              value={comprobante}
              onChange={(e) => setComprobante(e.target.value)}
              placeholder="N.º de transferencia o cheque"
              className={cn(claseCampo, "h-10")}
            />
          </Campo>
          <Campo etiqueta="Observación (opcional)">
            <input
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              className={cn(claseCampo, "h-10")}
            />
          </Campo>
        </div>
        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={!fechaDev || isSaving}
            onClick={() =>
              startSaving(async () =>
                onConfirmar({ fecha: fechaDev, comprobante, observacion })
              )
            }
          >
            {isSaving ? "Guardando…" : "Registrar"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export function TramiteDetalleContent({ id }: { id: number }) {
  const toast = useToast()
  const puedeCrear = useCan("tramites:crear")
  const puedeAprobar = useCan("tramites:aprobar")
  const puedeDevoluciones = useCan("tramites:devoluciones")
  // Ejecutar (libera el lote / pasa el abono) es un permiso aparte de crear.
  const tienePermisoEjecutar = useCan("tramites:ejecutar")
  const [detalle, setDetalle] = useState<DetalleTramite | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<Formulario | null>(null)
  const [nCuotas, setNCuotas] = useState("3")
  const [primeraCuota, setPrimeraCuota] = useState("")
  const [ventana, setVentana] = useState<
    null | "devolver" | "rechazar" | "aprobar" | "anular" | "ejecutar"
  >(null)
  const [cuotaPorMarcar, setCuotaPorMarcar] = useState<CuotaTramite | null>(null)
  const [verHistorial, setVerHistorial] = useState(false)
  const [ocupado, startOcupado] = useTransition()

  const aplicar = useCallback((d: DetalleTramite) => {
    setDetalle(d)
    setForm(formularioDesde(d))
  }, [])

  useEffect(() => {
    tramitesApi
      .detalle(id)
      .then(aplicar)
      .catch((e) => setError(errorTexto(e)))
  }, [id, aplicar])

  useEffect(() => {
    if (primeraCuota) return
    const f = new Date()
    f.setMonth(f.getMonth() + 1)
    setPrimeraCuota(f.toISOString().slice(0, 10))
  }, [primeraCuota])

  const vista = useMemo(() => {
    if (!form) return null
    return liquidar({
      precioVenta: n(form.precioVenta),
      abonoCapital: n(form.abonoCapital),
      anticiposEscritura: n(form.anticiposEscritura),
      porcentajeMulta: n(form.porcentajeMulta),
      porcentajeGastos: n(form.porcentajeGastos),
      otros: form.otros
        .filter((o) => o.grupo === "otro")
        .reduce((s, o) => s + n(o.valor), 0),
      multasExtra: form.otros
        .filter((o) => o.grupo === "multa")
        .reduce((s, o) => s + n(o.valor), 0),
      aplicaNotaCredito: form.aplicaNotaCredito,
      porcentajeNotaCredito: n(form.porcentajeNotaCredito),
      notaCreditoManual: form.notaCreditoManual === "" ? null : n(form.notaCreditoManual),
      multaManual: form.multaManual === "" ? null : n(form.multaManual),
      gastosManual: form.gastosManual === "" ? null : n(form.gastosManual),
    })
  }, [form])

  async function accion(fn: () => Promise<DetalleTramite>, mensaje: string) {
    try {
      aplicar(await fn())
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

  if (error || !detalle || !form || !vista) {
    return (
      <div className="flex h-full flex-col">
        <DashboardTopbar />
        {error ? (
          <div className="p-4 sm:p-6.5">
            <EmptyState title="No se pudo cargar el trámite" description={error} dashed />
          </div>
        ) : (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
      </div>
    )
  }

  const { tramite: t, avisos, historial, cuotas } = detalle
  const est = ESTADO_TRAMITE[t.estado]
  const puedeRevisar = t.estado === "en_revision" && puedeAprobar && !detalle.esCreador
  const enBorrador = t.estado === "borrador" && puedeCrear
  // Quien revisa también puede corregir la liquidación antes de aprobarla.
  const editable = enBorrador || puedeRevisar
  // Cambio de lote: no hay multas, gastos, nota de crédito ni devolución; todo lo
  // pagado pasa al lote nuevo.
  const esCambio = t.tipo === "cambio_lote"
  // Cesión de derechos: mismo lote, otro titular. Igual que el cambio de lote, todo lo
  // pagado pasa al proceso nuevo y no hay multas ni devolución.
  const esCesion = t.tipo === "cesion_derechos"
  const esTraspaso = esCambio || esCesion
  const procesoNuevo = detalle.procesoNuevo
  const urlProcesoNuevo = t.lote_destino
    ? `/ventas/procesos?lote=${encodeURIComponent(t.lote_destino)}`
    : null
  const puedeEjecutar = !esTraspaso || Boolean(procesoNuevo?.ventaCompleta)
  const previaCambio = cambioLote(vista.totalAbonado, n(t.precio_destino))
  const guardado = formularioDesde(detalle)
  const sinGuardar = JSON.stringify(form) !== JSON.stringify(guardado)
  const sumaCuotas = form.cuotas.reduce((s, c) => s + n(c.valor), 0)
  // En cambio de lote no hay devolución ni plan de cuotas.
  const cuadra = esTraspaso || Math.abs(sumaCuotas - vista.devolucion) < 0.01
  const devueltas = cuotas.filter((c) => c.devuelta_at)
  const totalDevuelto = devueltas.reduce((s, c) => s + n(c.valor), 0)

  function set<K extends keyof Formulario>(clave: K, valor: Formulario[K]) {
    setForm((f) => (f ? { ...f, [clave]: valor } : f))
  }

  function guardar() {
    if (!form) return
    startOcupado(async () => {
      const guardarEn = puedeRevisar
        ? tramitesApi.corregirEnRevision
        : tramitesApi.guardarLiquidacion
      await accion(
        () =>
          guardarEn(id, {
            precioVenta: form.precioVenta === "" ? null : n(form.precioVenta),
            abonoCapital: form.abonoCapital === "" ? null : n(form.abonoCapital),
            anticiposEscritura:
              form.anticiposEscritura === "" ? null : n(form.anticiposEscritura),
            porcentajeMulta: n(form.porcentajeMulta),
            porcentajeGastos: n(form.porcentajeGastos),
            multaManual: form.multaManual === "" ? null : n(form.multaManual),
            gastosManual: form.gastosManual === "" ? null : n(form.gastosManual),
            otrosGastos: form.otros
              .filter((o) => o.concepto.trim() || n(o.valor))
              .map((o) => ({
                concepto: o.concepto.trim(),
                valor: n(o.valor),
                grupo: o.grupo,
              })),
            aplicaNotaCredito: form.aplicaNotaCredito,
            porcentajeNotaCredito: n(form.porcentajeNotaCredito),
            notaCreditoManual:
              form.notaCreditoManual === "" ? null : n(form.notaCreditoManual),
            diasMora: form.diasMora === "" ? null : Number(form.diasMora),
            fechaAbonoCapital: form.fechaAbonoCapital || null,
            fechaAnticipos: form.fechaAnticipos || null,
            comentarios: form.comentarios,
            documentoSap: form.documentoSap,
            cuotas: form.cuotas.map((c) => ({ fecha: c.fecha, valor: n(c.valor) })),
          }),
        puedeRevisar ? "Corrección guardada." : "Liquidación guardada."
      )
    })
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="mx-auto flex max-w-6xl flex-col gap-4">
          <Link
            href="/gestion/tramites"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 self-start text-[12.5px] font-semibold"
          >
            <ChevronLeft className="size-4" /> Trámites del lote
          </Link>

          {/* Encabezado */}
          <div className="bg-card border-border rounded-lg border p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-muted-foreground text-[11px] font-bold tracking-wide uppercase">
                  Trámite #{t.id} · {NOMBRE_TIPO[t.tipo]}
                </p>
                <h1 className="text-lg font-bold">
                  <span className="font-mono">{t.lote}</span> · {t.cliente ?? "—"}
                </h1>
                <p className="text-muted-foreground mt-0.5 text-[12.5px]">
                  {t.proyecto ?? "—"} · creado por {t.creado_por ?? "—"} el{" "}
                  {fechaHora(t.created_at)}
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

            {t.estado === "anulado" || t.estado === "rechazado" ? (
              <p className="bg-status-bloqueado-bg text-status-bloqueado-fg mt-3 rounded-md px-3 py-2 text-[12.5px]">
                {t.estado === "anulado"
                  ? `Anulado por ${t.anulado_por ?? "—"}: ${t.motivo_anulacion ?? ""}`
                  : `Rechazado por ${t.revisado_por ?? "—"} el ${fechaHora(t.revisado_at)}: ${t.observacion_revision ?? ""}`}
              </p>
            ) : (
              <div className="mt-4">
                <Stepper
                  steps={esTraspaso ? PASOS_CAMBIO : PASOS}
                  currentIndex={
                    esTraspaso
                      ? t.estado === "ejecutado"
                        ? 5
                        : t.estado === "aprobado" && procesoNuevo
                          ? 3
                          : (INDICE[t.estado] ?? 0)
                      : (INDICE[t.estado] ?? 0)
                  }
                />
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {enBorrador ? (
                <>
                  <Button size="sm" disabled={ocupado || !sinGuardar} onClick={guardar}>
                    Guardar liquidación
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ocupado || sinGuardar || !cuadra}
                    title={
                      sinGuardar
                        ? "Guarda los cambios primero"
                        : !cuadra
                          ? "El plan no suma la devolución"
                          : undefined
                    }
                    onClick={() =>
                      startOcupado(async () =>
                        accion(
                          () => tramitesApi.enviarARevision(id),
                          "Enviado a revisión."
                        )
                      )
                    }
                  >
                    <Send className="size-3.5" strokeWidth={1.8} />
                    Enviar a revisión
                  </Button>
                </>
              ) : null}
              {puedeRevisar ? (
                <>
                  {sinGuardar ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={ocupado}
                      onClick={guardar}
                    >
                      Guardar corrección
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    disabled={sinGuardar}
                    title={sinGuardar ? "Guarda la corrección primero" : undefined}
                    onClick={() => setVentana("aprobar")}
                  >
                    <CheckCircle2 className="size-3.5" strokeWidth={1.8} />
                    Aprobar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setVentana("devolver")}
                  >
                    <Undo2 className="size-3.5" strokeWidth={1.8} />
                    Devolver
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setVentana("rechazar")}
                  >
                    <XCircle className="size-3.5" strokeWidth={1.8} />
                    Rechazar
                  </Button>
                </>
              ) : null}
              {t.estado === "en_revision" && puedeAprobar && detalle.esCreador ? (
                <span className="text-muted-foreground self-center text-[12px]">
                  Lo tiene que aprobar otra persona.
                </span>
              ) : null}
              {esTraspaso && t.estado === "aprobado" && !procesoNuevo && puedeCrear ? (
                <Button
                  size="sm"
                  disabled={ocupado}
                  onClick={() =>
                    startOcupado(async () =>
                      accion(
                        () => tramitesApi.crearProcesoNuevo(id),
                        esCesion
                          ? `Proceso de venta creado para ${t.cesionario_nombre}.`
                          : `Proceso de venta creado en ${t.lote_destino}.`
                      )
                    )
                  }
                >
                  <Plus className="size-3.5" strokeWidth={2} />
                  {ocupado
                    ? "Creando…"
                    : esCesion
                      ? `Crear proceso para ${t.cesionario_nombre}`
                      : `Crear proceso en ${t.lote_destino}`}
                </Button>
              ) : null}
              {esTraspaso && procesoNuevo && urlProcesoNuevo ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href={urlProcesoNuevo}>
                    <ExternalLink className="size-3.5" strokeWidth={1.8} />
                    Ir al proceso #{procesoNuevo.id}
                  </Link>
                </Button>
              ) : null}
              {t.estado === "aprobado" &&
              tienePermisoEjecutar &&
              (!esTraspaso || procesoNuevo) ? (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!puedeEjecutar}
                  title={
                    puedeEjecutar
                      ? undefined
                      : "El proceso nuevo todavía no tiene oferta, financiamiento y pago aprobados"
                  }
                  onClick={() => setVentana("ejecutar")}
                >
                  {esCambio
                    ? "Ejecutar cambio de lote"
                    : esCesion
                      ? "Ejecutar cesión"
                      : "Ejecutar retiro"}
                </Button>
              ) : null}
              {t.estado === "aprobado" &&
              !tienePermisoEjecutar &&
              (!esTraspaso || procesoNuevo) ? (
                <span className="text-muted-foreground self-center text-xs">
                  Aprobado: lo ejecuta quien tiene el permiso de ejecutar trámites.
                </span>
              ) : null}
              {!esTraspaso ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/gestion/tramites/${id}/acta`}>
                    <FileText className="size-3.5" strokeWidth={1.8} />
                    Acta de liquidación
                  </Link>
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => setVerHistorial(true)}>
                <History className="size-3.5" strokeWidth={1.8} />
                Historial
              </Button>
              {t.aplica_nota_credito && ["aprobado", "ejecutado"].includes(t.estado) ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/gestion/tramites/${id}/nota-credito`}>
                    <FileText className="size-3.5" strokeWidth={1.8} />
                    Certificado de nota de crédito
                  </Link>
                </Button>
              ) : null}
              {["borrador", "en_revision", "aprobado"].includes(t.estado) &&
              puedeCrear ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-status-bloqueado-fg ml-auto"
                  onClick={() => setVentana("anular")}
                >
                  Anular trámite
                </Button>
              ) : null}
            </div>
          </div>

          {t.estado === "borrador" && t.observacion_revision && t.revisado_por ? (
            <p className="border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg rounded-lg border px-4 py-3 text-[13px]">
              <b>Devuelto por {t.revisado_por}</b> ({fechaHora(t.revisado_at)}):{" "}
              {t.observacion_revision}
            </p>
          ) : null}
          {puedeRevisar ? (
            <p className="border-border bg-muted/60 rounded-lg border px-4 py-3 text-[13px]">
              Revisa la liquidación. Si algo está mal puedes corregirlo aquí antes de
              aprobar (queda en el historial), o devolverlo a quien la armó.
            </p>
          ) : null}
          {t.estado === "aprobado" ? (
            <p className="border-status-reservado-border bg-status-reservado-bg text-status-reservado-fg flex items-start gap-2 rounded-lg border px-4 py-3 text-[13px]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                Aprobado por <b>{t.revisado_por}</b> el {fechaHora(t.revisado_at)}.{" "}
                {!esTraspaso
                  ? "El lote todavía no se liberó: se libera al ejecutar el retiro (después de firmar el acta)."
                  : esCesion
                    ? !procesoNuevo
                      ? `Siguiente paso: crea el proceso de venta de ${t.cesionario_nombre} en ${t.lote}. El proceso de ${t.cliente ?? "el cliente actual"} sigue igual hasta ejecutar.`
                      : procesoNuevo.ventaCompleta
                        ? `El proceso #${procesoNuevo.id} de ${t.cesionario_nombre} ya tiene oferta, financiamiento y pago aprobados: ya puedes ejecutar la cesión (cierra el proceso de ${t.cliente ?? "el cliente anterior"}; el lote sigue en convenio).`
                        : `Proceso #${procesoNuevo.id} creado para ${t.cesionario_nombre}. Completa su oferta, el financiamiento (con ${dinero(t.abono_aplicado)} de abono inicial) y el pago; cuando el pago esté aprobado podrás ejecutar la cesión.`
                    : !procesoNuevo
                      ? `Siguiente paso: crea el proceso de venta en ${t.lote_destino}. El lote ${t.lote} sigue igual hasta ejecutar.`
                      : procesoNuevo.ventaCompleta
                        ? `El proceso #${procesoNuevo.id} de ${t.lote_destino} ya tiene oferta, financiamiento y pago aprobados: ya puedes ejecutar el cambio (cierra el proceso anterior y deja ${t.lote} Libre).`
                        : `Proceso #${procesoNuevo.id} creado en ${t.lote_destino}. Completa la oferta, el financiamiento (con ${dinero(t.abono_aplicado)} de abono inicial) y el pago; cuando el pago esté aprobado podrás ejecutar el cambio.`}
              </span>
            </p>
          ) : null}
          {t.estado === "ejecutado" ? (
            <p className="border-status-disponible-border bg-status-disponible-bg text-status-disponible-fg rounded-lg border px-4 py-3 text-[13px]">
              Ejecutado por <b>{t.ejecutado_por}</b> el {fechaHora(t.ejecutado_at)}: el
              proceso de venta quedó cerrado
              {esCesion
                ? `. El lote ${t.lote} sigue en convenio, ahora a nombre de ${t.cesionario_nombre}${procesoNuevo ? ` (proceso #${procesoNuevo.id})` : ""}.`
                : ` y el lote ${t.lote} volvió a Libre.`}
              {esCambio && t.lote_destino ? (
                <>
                  {" "}
                  El cliente sigue con el proceso
                  {procesoNuevo ? ` #${procesoNuevo.id}` : ""} en {t.lote_destino}.
                </>
              ) : null}
            </p>
          ) : null}
          {avisos.length && t.estado !== "anulado" ? (
            <div className="border-status-reservado-border bg-status-reservado-bg text-status-reservado-fg rounded-lg border px-4 py-3 text-[12.5px]">
              {avisos.map((a) => (
                <p key={a}>{a}</p>
              ))}
            </div>
          ) : null}

          {/* Misma estructura que «Retiros y Liquidaciones» de la intranet vieja:
              tarjetas a la izquierda y el resumen con el plan de pago a la derecha. */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-w-0 flex-col gap-4">
              {/* Datos del usuario */}
              <Tarjeta
                icono={User}
                titulo="Datos del usuario"
                extra={
                  <span className="text-muted-foreground text-[11.5px]">
                    {t.sap_leido_at
                      ? `SAP leído el ${fechaHora(t.sap_leido_at)}`
                      : "Sin leer de SAP"}
                  </span>
                }
              >
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] sm:grid-cols-3">
                  <Dato etiqueta="Nombre completo" valor={t.cliente} ancho />
                  <Dato etiqueta="Cédula" valor={t.cedula} />
                  <Dato etiqueta="Proyecto" valor={t.proyecto} />
                  <Dato etiqueta="Fecha de creación" valor={fecha(t.created_at)} />
                  <Dato etiqueta="Razón" valor={RAZON[t.tipo]} />
                  <Dato
                    etiqueta="Código"
                    valor={<span className="font-mono">{t.lote}</span>}
                  />
                  <Dato
                    etiqueta="Área"
                    valor={t.superficie ? `${Number(t.superficie)} m²` : "0 m²"}
                  />
                  <Dato etiqueta="Fecha de firma" valor={fecha(t.fecha_firma)} />
                  <Campo etiqueta="Días de mora">
                    <input
                      inputMode="numeric"
                      value={form.diasMora}
                      disabled={!editable}
                      onChange={(e) => set("diasMora", e.target.value.replace(/\D/g, ""))}
                      className={cn(claseCampo, "h-9 font-mono")}
                    />
                  </Campo>
                  <Campo etiqueta="Valor del inmueble">
                    <input
                      inputMode="decimal"
                      value={form.precioVenta}
                      disabled={!editable}
                      onChange={(e) => set("precioVenta", e.target.value)}
                      className={cn(claseCampo, "h-9 font-mono")}
                    />
                  </Campo>
                </dl>
                {t.observacion ? (
                  <p className="bg-muted/60 mt-3 rounded-md px-3 py-2 text-[12.5px]">
                    <b>Motivo:</b> {t.observacion}
                  </p>
                ) : null}
                {enBorrador ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    disabled={ocupado}
                    onClick={() =>
                      startOcupado(async () =>
                        accion(
                          () => tramitesApi.leerSap(id),
                          "Datos de SAP actualizados."
                        )
                      )
                    }
                  >
                    <RefreshCcw className="size-3.5" strokeWidth={1.8} />
                    Volver a leer SAP
                  </Button>
                ) : null}
              </Tarjeta>

              {/* Datos del inmueble */}
              <Tarjeta icono={House} titulo="Datos del inmueble">
                <div className="flex flex-col gap-4">
                  {(
                    [
                      ["Abono realizado a capital", "fechaAbonoCapital", "abonoCapital"],
                      ["Anticipos de escrituras", "fechaAnticipos", "anticiposEscritura"],
                    ] as const
                  ).map(([titulo, campoFecha, campoValor]) => (
                    <div key={titulo}>
                      <p className="mb-1.5 text-[12.5px] font-semibold">{titulo}</p>
                      <div className="grid grid-cols-2 gap-3">
                        <Campo etiqueta="Fecha">
                          <input
                            type="date"
                            value={form[campoFecha]}
                            disabled={!editable}
                            onChange={(e) => set(campoFecha, e.target.value)}
                            className={cn(claseCampo, "h-9")}
                          />
                        </Campo>
                        <Campo etiqueta="Valor">
                          <input
                            inputMode="decimal"
                            placeholder="0.00"
                            value={form[campoValor]}
                            disabled={!editable}
                            onChange={(e) => set(campoValor, e.target.value)}
                            className={cn(claseCampo, "h-9 font-mono")}
                          />
                        </Campo>
                      </div>
                    </div>
                  ))}
                  <div className="border-border flex items-center justify-between border-t pt-3">
                    <span className="text-[13px] font-semibold">Total de abonos</span>
                    <span className="font-mono text-[15px] font-bold">
                      {dinero(vista.totalAbonado)}
                    </span>
                  </div>
                </div>
              </Tarjeta>

              {esCesion ? (
                <Tarjeta icono={User} titulo="Nuevo titular (cesionario)">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] sm:grid-cols-3">
                    <Dato
                      etiqueta="Apellidos y nombres"
                      valor={t.cesionario_nombre}
                      ancho
                    />
                    <Dato etiqueta="Identificación" valor={t.cesionario_identificacion} />
                    <Dato etiqueta="Nacionalidad" valor={t.cesionario_nacionalidad} />
                    <Dato etiqueta="Sexo" valor={t.cesionario_sexo} />
                    <Dato etiqueta="Estado civil" valor={t.cesionario_estado_civil} />
                    <Dato
                      etiqueta="Fecha de nacimiento"
                      valor={fecha(t.cesionario_fecha_nacimiento)}
                    />
                  </dl>
                  <p className="text-muted-foreground mt-3 text-[12px]">
                    Mismo lote, otro titular. No se cobra nada: todo lo pagado por{" "}
                    {t.cliente ?? "el cliente actual"} pasa como abono al nuevo titular.
                    Su oferta se llena desde cero en el proceso nuevo.
                  </p>
                </Tarjeta>
              ) : esCambio ? (
                <Tarjeta icono={House} titulo="Lote nuevo">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] sm:grid-cols-3">
                    <Dato
                      etiqueta="Código"
                      valor={<span className="font-mono">{t.lote_destino}</span>}
                    />
                    <Dato etiqueta="Proyecto" valor={t.proyecto_destino} />
                    <Dato etiqueta="Precio" valor={dinero(t.precio_destino)} />
                  </dl>
                  <p className="text-muted-foreground mt-3 text-[12px]">
                    No se descuenta nada: todo lo pagado en {t.lote} pasa como abono al
                    lote nuevo. Si el lote nuevo es más barato, lo que sobra queda como
                    abono y no se devuelve.
                  </p>
                </Tarjeta>
              ) : (
                <>
                  {/* Multas */}
                  <Tarjeta
                    icono={Gavel}
                    titulo="Multas"
                    extra={<Total valor={vista.totalMultas} />}
                  >
                    <div className="flex flex-col gap-3">
                      <FilaMulta
                        concepto="Multa"
                        porcentaje={form.porcentajeMulta}
                        base="del valor del inmueble"
                        calculado={vista.multa}
                        ayuda={
                          form.multaManual === "" && vista.multa < vista.multaCalculada
                            ? `El ${n(form.porcentajeMulta)} % da ${dinero(vista.multaCalculada)}; se topa en lo que queda del abono.`
                            : undefined
                        }
                        manual={form.multaManual}
                        editable={editable}
                        onPorcentaje={(v) => set("porcentajeMulta", v)}
                        onManual={(v) => set("multaManual", v)}
                      />
                      <FilaMulta
                        concepto="Gastos administrativos, cobranza y manejo de cartera"
                        porcentaje={form.porcentajeGastos}
                        base="del abono a capital"
                        calculado={vista.gastos}
                        manual={form.gastosManual}
                        editable={editable}
                        onPorcentaje={(v) => set("porcentajeGastos", v)}
                        onManual={(v) => set("gastosManual", v)}
                      />
                      <FilasConceptos
                        grupo="multa"
                        filas={form.otros}
                        editable={editable}
                        onChange={(otros) => set("otros", otros)}
                        textoAgregar="Añadir multa"
                      />
                    </div>
                  </Tarjeta>

                  {/* Otros gastos */}
                  <Tarjeta
                    icono={Receipt}
                    titulo="Otros gastos"
                    extra={<Total valor={vista.otros} />}
                  >
                    <FilasConceptos
                      grupo="otro"
                      filas={form.otros}
                      editable={editable}
                      onChange={(otros) => set("otros", otros)}
                      textoAgregar="Añadir gasto"
                      vacio="Ningún otro gasto."
                    />
                  </Tarjeta>

                  {/* Nota de crédito */}
                  <Tarjeta
                    icono={BadgeDollarSign}
                    titulo="Nota de crédito"
                    extra={
                      <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold">
                        ¿Aplica?
                        <Switch
                          checked={form.aplicaNotaCredito}
                          disabled={!editable}
                          onCheckedChange={(v) => set("aplicaNotaCredito", v)}
                        />
                      </label>
                    }
                  >
                    {!form.aplicaNotaCredito ? (
                      <p className="text-muted-foreground text-[12.5px]">
                        No aplica nota de crédito.
                      </p>
                    ) : (
                      // Como en la intranet vieja: solo el valor. Viene lleno con el 10 % del
                      // valor del inmueble y se puede cambiar.
                      <div className="sm:max-w-xs">
                        <Campo etiqueta="Valor">
                          <input
                            inputMode="decimal"
                            value={
                              form.notaCreditoManual !== ""
                                ? form.notaCreditoManual
                                : vista.notaCredito.toFixed(2)
                            }
                            disabled={!editable}
                            onChange={(e) => set("notaCreditoManual", e.target.value)}
                            className={cn(claseCampo, "h-9 font-mono")}
                          />
                        </Campo>
                      </div>
                    )}
                  </Tarjeta>
                </>
              )}

              {/* Comentarios */}
              <Tarjeta
                icono={MessageSquare}
                titulo="Comentarios"
                extra={
                  <span className="border-border rounded-full border px-2 py-0.5 text-[11.5px] font-semibold">
                    {form.comentarios.length}/3
                  </span>
                }
              >
                <div className="flex flex-col gap-3">
                  {form.comentarios.length === 0 ? (
                    <p className="text-muted-foreground text-[12.5px]">
                      No hay comentarios agregados.
                    </p>
                  ) : (
                    form.comentarios.map((c, i) => (
                      <div key={i}>
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-muted-foreground text-[11.5px] font-semibold">
                            Comentario {i + 1}
                          </span>
                          {editable ? (
                            <button
                              type="button"
                              aria-label={`Quitar comentario ${i + 1}`}
                              className="text-muted-foreground hover:text-status-bloqueado-fg"
                              onClick={() =>
                                set(
                                  "comentarios",
                                  form.comentarios.filter((_, j) => j !== i)
                                )
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          ) : null}
                        </div>
                        <textarea
                          value={c}
                          disabled={!editable}
                          maxLength={500}
                          rows={2}
                          placeholder="Escribe el comentario…"
                          onChange={(e) =>
                            set(
                              "comentarios",
                              form.comentarios.map((x, j) =>
                                j === i ? e.target.value : x
                              )
                            )
                          }
                          className={cn(claseCampo, "resize-none py-2")}
                        />
                        <p className="text-muted-foreground text-right text-[11px]">
                          {c.length}/500
                        </p>
                      </div>
                    ))
                  )}
                  {editable ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      disabled={form.comentarios.length >= 3}
                      onClick={() => set("comentarios", [...form.comentarios, ""])}
                    >
                      {form.comentarios.length >= 3 ? (
                        "Máximo de comentarios alcanzado"
                      ) : (
                        <>
                          <Plus className="size-3.5" /> Añadir comentario
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>
              </Tarjeta>
            </div>

            {/* Resumen de liquidación */}
            <div className="lg:sticky lg:top-4">
              <Tarjeta icono={Calculator} titulo="Resumen de liquidación">
                <dl className="flex flex-col gap-1.5 text-[13px]">
                  <Linea
                    etiqueta="Total abonos al capital"
                    valor={n(form.abonoCapital)}
                  />
                  <Linea
                    etiqueta="Total abono escrituras"
                    valor={n(form.anticiposEscritura)}
                  />
                  <Linea
                    etiqueta="Total abonos"
                    valor={vista.totalAbonado}
                    fuerte
                    borde
                  />
                  {esTraspaso ? (
                    <>
                      <div className="h-1.5" />
                      <Linea
                        etiqueta={
                          esCesion ? "Precio del lote" : `Precio de ${t.lote_destino}`
                        }
                        valor={n(t.precio_destino)}
                      />
                      <Linea
                        etiqueta="Pasa como abono"
                        valor={-previaCambio.abonoAplicado}
                      />
                      <Linea
                        etiqueta={
                          esCesion
                            ? "Saldo por pagar del nuevo titular"
                            : "Saldo por pagar del lote nuevo"
                        }
                        valor={previaCambio.saldoDestino}
                        fuerte
                        borde
                      />
                    </>
                  ) : (
                    <>
                      <div className="h-1.5" />
                      <Linea etiqueta="Total multas" valor={-vista.totalMultas} />
                      <Linea etiqueta="Total otros gastos" valor={-vista.otros} />
                      <Linea
                        etiqueta="Total descuentos"
                        valor={-vista.descuentos}
                        fuerte
                        borde
                      />
                    </>
                  )}
                </dl>
                {esTraspaso ? (
                  previaCambio.excedente > 0 ? (
                    <p className="bg-status-reservado-bg text-status-reservado-fg mt-3 rounded-lg px-3 py-2.5 text-[12.5px]">
                      {esCesion
                        ? `Lo pagado supera el precio: ${dinero(previaCambio.excedente)} quedan como abono y no se devuelven.`
                        : `El lote nuevo es más barato: ${dinero(previaCambio.excedente)} quedan como abono y no se devuelven.`}
                    </p>
                  ) : null
                ) : (
                  <>
                    <div className="bg-status-disponible-bg text-status-disponible-fg mt-3 flex items-center justify-between rounded-lg px-3 py-2.5">
                      <span className="text-[13px] font-bold">Monto a devolver</span>
                      <span className="font-mono text-lg font-bold">
                        {dinero(vista.devolucion)}
                      </span>
                    </div>
                    {form.aplicaNotaCredito ? (
                      <div className="mt-2 flex justify-between text-[13px]">
                        <span className="text-muted-foreground">Nota de crédito</span>
                        <span className="font-mono font-semibold">
                          {dinero(vista.notaCredito)}
                        </span>
                      </div>
                    ) : null}

                    {/* Plan de pago */}
                    <div className="border-border mt-4 border-t pt-3">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <h3 className="text-[13px] font-bold">Plan de pago</h3>
                        {t.estado === "ejecutado" && cuotas.length ? (
                          <span className="text-muted-foreground text-[11.5px]">
                            Devuelto {dinero(totalDevuelto)} de {dinero(t.devolucion)} (
                            {devueltas.length}/{cuotas.length})
                          </span>
                        ) : null}
                      </div>

                      {editable && vista.devolucion > 0 ? (
                        <div className="mb-3 flex flex-col gap-2">
                          <div className="grid grid-cols-[90px_1fr] gap-2">
                            <Campo etiqueta="N.º de meses">
                              <input
                                inputMode="numeric"
                                value={nCuotas}
                                onChange={(e) =>
                                  setNCuotas(e.target.value.replace(/\D/g, ""))
                                }
                                className={cn(claseCampo, "h-9 font-mono")}
                              />
                            </Campo>
                            <Campo etiqueta="Primera cuota">
                              <input
                                type="date"
                                value={primeraCuota}
                                onChange={(e) => setPrimeraCuota(e.target.value)}
                                className={cn(claseCampo, "h-9")}
                              />
                            </Campo>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              set(
                                "cuotas",
                                planCuotas(
                                  vista.devolucion,
                                  Number(nCuotas) || 0,
                                  primeraCuota
                                )
                              )
                            }
                          >
                            Generar cuotas
                          </Button>
                          {Number(nCuotas) > 0 ? (
                            <div className="bg-muted/60 flex justify-between rounded-md px-3 py-2 text-[12.5px]">
                              <span className="text-muted-foreground">
                                Cuota mensual sugerida
                              </span>
                              <b className="font-mono">
                                {dinero(
                                  Math.floor((vista.devolucion * 100) / Number(nCuotas)) /
                                    100
                                )}
                              </b>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {vista.devolucion <= 0 && form.cuotas.length === 0 ? (
                        <p className="text-muted-foreground text-[12.5px]">
                          No hay nada que devolver con esta liquidación.
                        </p>
                      ) : t.estado === "ejecutado" ? (
                        <ul className="divide-border divide-y text-[12.5px]">
                          {cuotas.map((c) => (
                            <li key={c.id} className="flex flex-col gap-1 py-2">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">Cuota {c.numero}</span>
                                <span className="text-muted-foreground">
                                  {fecha(c.fecha)}
                                </span>
                                <span className="ml-auto font-mono">
                                  {dinero(c.valor)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {c.devuelta_at ? (
                                  <span className="text-status-disponible-fg min-w-0 flex-1 text-[11.5px]">
                                    Devuelta el {fecha(c.devuelta_at)} ·{" "}
                                    {c.devuelta_por ?? "—"}
                                    {c.comprobante ? ` · comp. ${c.comprobante}` : ""}
                                  </span>
                                ) : (
                                  <span className="text-status-reservado-fg flex-1 text-[11.5px]">
                                    Pendiente
                                  </span>
                                )}
                                {puedeDevoluciones ? (
                                  c.devuelta_at ? (
                                    <button
                                      type="button"
                                      className="text-muted-foreground text-[11.5px] font-semibold hover:underline"
                                      onClick={() =>
                                        void accion(
                                          () =>
                                            tramitesApi.marcarCuota(id, c.id, {
                                              devuelta: false,
                                            }),
                                          "Cuota marcada como pendiente."
                                        )
                                      }
                                    >
                                      Desmarcar
                                    </button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setCuotaPorMarcar(c)}
                                    >
                                      Registrar devolución
                                    </Button>
                                  )
                                ) : null}
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {form.cuotas.length ? (
                            <p className="text-muted-foreground text-[11.5px] font-semibold">
                              Detalle de cuotas
                            </p>
                          ) : null}
                          {form.cuotas.map((c, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                              <span className="w-14 shrink-0 text-[12px] font-semibold">
                                Cuota {i + 1}
                              </span>
                              <input
                                type="date"
                                aria-label={`Fecha de la cuota ${i + 1}`}
                                value={c.fecha}
                                disabled={!editable}
                                onChange={(e) =>
                                  set(
                                    "cuotas",
                                    form.cuotas.map((x, j) =>
                                      j === i ? { ...x, fecha: e.target.value } : x
                                    )
                                  )
                                }
                                className={cn(
                                  claseCampo,
                                  "h-8 min-w-0 flex-1 px-2 text-[12.5px]"
                                )}
                              />
                              <input
                                inputMode="decimal"
                                aria-label={`Valor de la cuota ${i + 1}`}
                                value={c.valor}
                                disabled={!editable}
                                onChange={(e) =>
                                  set(
                                    "cuotas",
                                    form.cuotas.map((x, j) =>
                                      j === i ? { ...x, valor: e.target.value } : x
                                    )
                                  )
                                }
                                className={cn(
                                  claseCampo,
                                  "h-8 w-24 px-2 font-mono text-[12.5px]"
                                )}
                              />
                              {editable ? (
                                <button
                                  type="button"
                                  aria-label={`Quitar cuota ${i + 1}`}
                                  className="text-muted-foreground hover:text-status-bloqueado-fg"
                                  onClick={() =>
                                    set(
                                      "cuotas",
                                      form.cuotas.filter((_, j) => j !== i)
                                    )
                                  }
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              ) : null}
                            </div>
                          ))}
                          {editable ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="self-start"
                              onClick={() =>
                                set("cuotas", [
                                  ...form.cuotas,
                                  { fecha: primeraCuota, valor: "" },
                                ])
                              }
                            >
                              <Plus className="size-3.5" /> Agregar cuota
                            </Button>
                          ) : null}
                          <div
                            className={cn(
                              "flex justify-between rounded-md px-3 py-2 text-[12.5px]",
                              cuadra
                                ? "bg-muted/60"
                                : "bg-status-bloqueado-bg text-status-bloqueado-fg"
                            )}
                          >
                            <span>
                              Total cuotas
                              {cuadra ? "" : " · tiene que ser igual al monto a devolver"}
                            </span>
                            <b className="font-mono">{dinero(sumaCuotas)}</b>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
                <div className="border-border mt-4 flex flex-col gap-2 border-t pt-3">
                  <Campo
                    etiqueta="Documento en SAP (opcional)"
                    ayuda="N.º de la nota de crédito o devolución"
                  >
                    <input
                      value={form.documentoSap}
                      disabled={!editable}
                      onChange={(e) => set("documentoSap", e.target.value)}
                      className={cn(claseCampo, "h-9")}
                    />
                  </Campo>
                  {editable ? (
                    <Button disabled={ocupado || !sinGuardar} onClick={guardar}>
                      {ocupado
                        ? "Guardando…"
                        : puedeRevisar
                          ? "Guardar corrección"
                          : "Guardar liquidación"}
                    </Button>
                  ) : null}
                  {editable && sinGuardar ? (
                    <p className="text-status-reservado-fg text-center text-[11.5px]">
                      Hay cambios sin guardar.
                    </p>
                  ) : null}
                </div>
              </Tarjeta>
            </div>
          </div>
        </div>
      </div>

      {/* El historial se sigue guardando en cada acción; se consulta aquí. */}
      <Sheet open={verHistorial} onOpenChange={setVerHistorial}>
        <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
          <SheetHeader className="border-border border-b p-5">
            <SheetTitle>Historial del trámite #{t.id}</SheetTitle>
            <SheetDescription>
              Quién hizo cada cambio y cuándo, del más reciente al más antiguo.
            </SheetDescription>
          </SheetHeader>
          <div className="p-5">
            {historial.length === 0 ? (
              <p className="text-muted-foreground text-[12.5px]">Sin movimientos.</p>
            ) : (
              <ol className="border-border relative ml-1 border-l">
                {historial.map((h) => (
                  <li key={h.id} className="relative pb-3 pl-4 last:pb-0">
                    <span
                      aria-hidden
                      className="bg-primary absolute top-1.5 -left-[4.5px] size-2 rounded-full"
                    />
                    <p className="text-[13px] font-semibold">
                      {ACCIONES[h.accion] ?? h.accion}
                    </p>
                    <p className="text-muted-foreground text-[12px]">
                      {h.usuario ?? "—"} · {fechaHora(h.fecha)}
                      {typeof h.detalle?.observacion === "string" && h.detalle.observacion
                        ? ` · “${h.detalle.observacion}”`
                        : ""}
                      {typeof h.detalle?.motivo === "string" && h.detalle.motivo
                        ? ` · “${h.detalle.motivo}”`
                        : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <VentanaTexto
        abierta={ventana === "aprobar"}
        titulo="Aprobar retiro"
        descripcion="El lote no se libera todavía: eso pasa al ejecutar el retiro."
        etiqueta="Comentario"
        obligatorio={false}
        textoBoton="Aprobar"
        onCerrar={() => setVentana(null)}
        onConfirmar={(o) =>
          accion(() => tramitesApi.revisar(id, "aprobar", o), "Retiro aprobado.")
        }
      />
      <VentanaTexto
        abierta={ventana === "devolver"}
        titulo="Devolver para corregir"
        etiqueta="Qué hay que corregir"
        obligatorio
        textoBoton="Devolver"
        onCerrar={() => setVentana(null)}
        onConfirmar={(o) =>
          accion(() => tramitesApi.revisar(id, "devolver", o), "Trámite devuelto.")
        }
      />
      <VentanaTexto
        abierta={ventana === "rechazar"}
        titulo="Rechazar retiro"
        descripcion="El trámite se cierra sin cambios en el lote."
        etiqueta="Motivo"
        obligatorio
        textoBoton="Rechazar"
        destructivo
        onCerrar={() => setVentana(null)}
        onConfirmar={(o) =>
          accion(() => tramitesApi.revisar(id, "rechazar", o), "Trámite rechazado.")
        }
      />
      <VentanaTexto
        abierta={ventana === "anular"}
        titulo="Anular trámite"
        descripcion={
          esTraspaso && procesoNuevo
            ? `El trámite se cierra sin cambios en ${t.lote}. Ojo: el proceso #${procesoNuevo.id} ${esCesion ? `de ${t.cesionario_nombre}` : `de ${t.lote_destino}`} ya se creó y no se borra; anúlalo desde Ventas si no sigue.`
            : "El trámite se cierra sin cambios en el lote ni en el proceso de venta."
        }
        etiqueta="Motivo"
        obligatorio
        textoBoton="Anular"
        destructivo
        onCerrar={() => setVentana(null)}
        onConfirmar={(o) => accion(() => tramitesApi.anular(id, o), "Trámite anulado.")}
      />
      <ConfirmarEjecucion
        abierta={ventana === "ejecutar"}
        lote={t.lote}
        cliente={t.cliente}
        devolucion={t.devolucion}
        loteDestino={esCambio ? t.lote_destino : null}
        cesionario={esCesion ? t.cesionario_nombre : null}
        abonoAplicado={t.abono_aplicado}
        precioActual={detalle.precioLote ?? null}
        avisos={avisos}
        onCerrar={() => setVentana(null)}
        onConfirmar={(c, precio) =>
          accion(
            () => tramitesApi.ejecutar(id, c, precio),
            esCesion
              ? `Cesión ejecutada: el lote quedó a nombre de ${t.cesionario_nombre ?? "el nuevo titular"}.`
              : esCambio
                ? "Cambio de lote ejecutado: el lote anterior quedó libre."
                : "Retiro ejecutado: el lote quedó libre."
          )
        }
      />
      <MarcarCuota
        cuota={cuotaPorMarcar}
        onCerrar={() => setCuotaPorMarcar(null)}
        onConfirmar={async (d) => {
          const c = cuotaPorMarcar
          if (!c) return
          await accion(
            () => tramitesApi.marcarCuota(id, c.id, { devuelta: true, ...d }),
            "Devolución registrada."
          )
          setCuotaPorMarcar(null)
        }}
      />
    </div>
  )
}
