"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import Link from "next/link"
import {
  BadgeDollarSign,
  BarChart3,
  FileCheck2,
  FileText,
  Plus,
  Search,
  type LucideIcon,
} from "lucide-react"

import { CampoSelect } from "@/components/shared/campo-select"
import { ComboboxField, type ComboboxOption } from "@/components/shared/combobox-field"
import { SelectField } from "@/components/shared/select-field"
import { ESTADOS_CIVILES, SEXOS } from "@/components/shared/select-options"
import { TextField } from "@/components/shared/text-field"
import { Can, useCan } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar, FilterSearchInput } from "@/components/shared/filter-bar"
import { PageHeader } from "@/components/shared/page-header"
import { PillTabs } from "@/components/shared/pill-tabs"
import { Spinner } from "@/components/shared/spinner"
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
  TIPOS_TRAMITE,
  TramitesApiError,
  tramitesApi,
  type DatosCesionario,
  type DestinoCambio,
  type LoteParaTramite,
  type TipoTramite,
  type Tramite,
} from "@/lib/api/tramites-api"
import { useRouter } from "@/lib/navigation"
import { ESTADO_TRAMITE, NOMBRE_TIPO, cambioLote, dinero, fecha } from "@/lib/tramites"
import { nacionalidades } from "@/lib/const/nacionalidades"
import { cn } from "@/lib/utils"
import { validarIdentificacion } from "@/lib/validations/identificacion"

const OPCIONES_NACIONALIDAD: ComboboxOption[] = nacionalidades.map((n) => ({
  value: n.nacionalidad,
  label: n.nacionalidad,
  keywords: n.pais,
}))

const CESIONARIO_VACIO: DatosCesionario = {
  nombre: "",
  identificacion: "",
  nacionalidad: "",
  sexo: "",
  estadoCivil: "",
  fechaNacimiento: "",
}

const claseCampo =
  "border-input bg-card focus:border-primary focus:ring-ring/15 w-full rounded-md border px-3.5 text-sm outline-none focus:ring-3"

function errorTexto(e: unknown) {
  return e instanceof TramitesApiError ? e.message : "Intenta de nuevo."
}

function NuevoRetiroSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const toast = useToast()
  const router = useRouter()
  const [codigo, setCodigo] = useState("")
  const [lote, setLote] = useState<LoteParaTramite | null>(null)
  const [tipo, setTipo] = useState<TipoTramite>("retiro_desistimiento")
  const [observacion, setObservacion] = useState("")
  // Cambio de lote: lote nuevo
  const [codigoDestino, setCodigoDestino] = useState("")
  const [destino, setDestino] = useState<DestinoCambio | null>(null)
  const [revisandoDestino, startRevisandoDestino] = useTransition()
  // Cesión de derechos: nuevo titular
  const [cesionario, setCesionario] = useState<DatosCesionario>(CESIONARIO_VACIO)
  const [buscando, startBuscando] = useTransition()
  const [creando, startCreando] = useTransition()

  useEffect(() => {
    if (!open) return
    setCodigo("")
    setLote(null)
    setTipo("retiro_desistimiento")
    setObservacion("")
    setCodigoDestino("")
    setDestino(null)
    setCesionario(CESIONARIO_VACIO)
  }, [open])

  function revisarDestino() {
    if (!lote) return
    startRevisandoDestino(async () => {
      try {
        setDestino(await tramitesApi.revisarDestino(codigoDestino.trim(), lote.lote))
      } catch (e) {
        setDestino(null)
        toast({
          variant: "error",
          title: "No se puede usar ese lote",
          description: errorTexto(e),
        })
      }
    })
  }

  function buscar() {
    startBuscando(async () => {
      try {
        setLote(await tramitesApi.buscarLote(codigo.trim()))
      } catch (e) {
        setLote(null)
        toast({
          variant: "error",
          title: "No se encontró el lote",
          description: errorTexto(e),
        })
      }
    })
  }

  function crear() {
    if (!lote) return
    startCreando(async () => {
      try {
        const d = await tramitesApi.crear({
          lote: lote.lote,
          tipo,
          observacion,
          loteDestino: esCambio ? (destino?.codigo ?? null) : null,
          cesionario: esCesion ? cesionario : null,
        })
        toast({ variant: "success", description: `Trámite #${d.tramite.id} creado.` })
        router.push(`/gestion/tramites/${d.tramite.id}`)
      } catch (e) {
        toast({ variant: "error", title: "No se pudo crear", description: errorTexto(e) })
      }
    })
  }

  const esCambio = tipo === "cambio_lote"
  const esCesion = tipo === "cesion_derechos"
  const errorIdentificacion = cesionario.identificacion
    ? validarIdentificacion(cesionario.identificacion)
    : null
  const cesionarioCompleto =
    Boolean(cesionario.nombre.trim()) &&
    Boolean(cesionario.identificacion.trim()) &&
    !errorIdentificacion &&
    Boolean(cesionario.nacionalidad) &&
    Boolean(cesionario.sexo) &&
    Boolean(cesionario.estadoCivil) &&
    Boolean(cesionario.fechaNacimiento)
  const setCes = (campo: keyof DatosCesionario, valor: string) =>
    setCesionario((c) => ({ ...c, [campo]: valor }))
  const totalAbonado = lote?.abonos
    ? lote.abonos.abonoCapital + lote.abonos.anticiposEscritura
    : 0
  const previa = destino ? cambioLote(totalAbonado, destino.precio) : null
  const bloqueo = lote?.tramiteAbierto
    ? `Este lote ya tiene el trámite #${lote.tramiteAbierto.id} abierto.`
    : lote?.libre
      ? "El lote está libre: no tiene una venta."
      : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-border border-b p-5">
          <SheetTitle>Nuevo trámite</SheetTitle>
          <SheetDescription>
            Busca el lote vendido. Lo pagado por el cliente se trae de SAP.
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 p-5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (codigo.trim()) buscar()
            }}
          >
            <input
              aria-label="Código del lote"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
              placeholder="Ej. PV-J-127"
              className={cn(claseCampo, "h-11 font-mono")}
            />
            <Button type="submit" variant="outline" disabled={!codigo.trim() || buscando}>
              <Search className="size-4" />
              {buscando ? "Buscando…" : "Buscar"}
            </Button>
          </form>

          {lote ? (
            <div className="border-border rounded-lg border p-3.5 text-[13px]">
              <p className="font-mono text-sm font-bold">{lote.lote}</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-muted-foreground">Cliente</dt>
                <dd className="font-semibold">{lote.cliente ?? "—"}</dd>
                <dt className="text-muted-foreground">Cédula</dt>
                <dd>{lote.cedula ?? "—"}</dd>
                <dt className="text-muted-foreground">Proyecto</dt>
                <dd>{lote.proyecto ?? "—"}</dd>
                <dt className="text-muted-foreground">Estado del lote</dt>
                <dd>{lote.estadoLote ?? "—"}</dd>
                <dt className="text-muted-foreground">Proceso de venta</dt>
                <dd>
                  {lote.procesoId ? `#${lote.procesoId}` : "Sin proceso en la intranet"}
                </dd>
              </dl>
              {lote.abonos ? (
                <dl className="border-border mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t pt-3">
                  <dt className="text-muted-foreground">Valor del inmueble</dt>
                  <dd className="text-right font-mono">
                    {dinero(lote.abonos.precioVenta)}
                  </dd>
                  <dt className="text-muted-foreground">Abono a capital</dt>
                  <dd className="text-right font-mono font-semibold">
                    {dinero(lote.abonos.abonoCapital)}
                  </dd>
                  {lote.abonos.interesesPagados != null ? (
                    <>
                      <dt className="text-muted-foreground">
                        Intereses pagados (no suman)
                      </dt>
                      <dd className="text-muted-foreground text-right font-mono">
                        {dinero(lote.abonos.interesesPagados)}
                      </dd>
                    </>
                  ) : null}
                  <dt className="text-muted-foreground">Anticipos de escrituras</dt>
                  <dd className="text-right font-mono">
                    {dinero(lote.abonos.anticiposEscritura)}
                  </dd>
                  <dt className="font-semibold">Total abonado</dt>
                  <dd className="text-right font-mono font-bold">
                    {dinero(lote.abonos.abonoCapital + lote.abonos.anticiposEscritura)}
                  </dd>
                  <dt className="text-muted-foreground">Días de mora</dt>
                  <dd className="text-right font-mono">{lote.abonos.diasMora}</dd>
                </dl>
              ) : lote.enSap ? (
                <p className="text-muted-foreground mt-2 text-[12px]">
                  SAP no devolvió los abonos de este lote.
                </p>
              ) : null}
              {!lote.enSap ? (
                <p className="text-status-reservado-fg mt-2 text-[12px]">
                  No se encontró la orden en SAP: los valores se podrán escribir a mano.
                </p>
              ) : null}
            </div>
          ) : null}

          {bloqueo ? (
            <p className="border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg rounded-md border px-3 py-2 text-[12.5px]">
              {bloqueo}
            </p>
          ) : null}

          {lote && !bloqueo ? (
            <>
              <CampoSelect
                label="Tipo de trámite"
                value={tipo}
                onChange={(v) => {
                  setTipo(v as TipoTramite)
                  setDestino(null)
                }}
                opciones={TIPOS_TRAMITE.map((t) => ({ ...t }))}
              />
              {esCambio ? (
                <div className="border-border rounded-lg border p-3.5">
                  <p className="mb-2 text-[12.5px] font-semibold">Lote nuevo</p>
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (codigoDestino.trim()) revisarDestino()
                    }}
                  >
                    <input
                      aria-label="Código del lote nuevo"
                      value={codigoDestino}
                      onChange={(e) => {
                        setCodigoDestino(e.target.value.toUpperCase())
                        setDestino(null)
                      }}
                      placeholder="Ej. PV-J-130"
                      className={cn(claseCampo, "h-10 font-mono")}
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={!codigoDestino.trim() || revisandoDestino}
                    >
                      {revisandoDestino ? "Revisando…" : "Revisar"}
                    </Button>
                  </form>
                  {destino && previa ? (
                    <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[13px]">
                      <dt className="text-muted-foreground">Lote nuevo</dt>
                      <dd className="text-right font-mono font-bold">{destino.codigo}</dd>
                      <dt className="text-muted-foreground">Proyecto</dt>
                      <dd className="text-right">{destino.proyecto ?? "—"}</dd>
                      <dt className="text-muted-foreground">Precio del lote nuevo</dt>
                      <dd className="text-right font-mono">{dinero(destino.precio)}</dd>
                      <dt className="text-muted-foreground">Pasa como abono</dt>
                      <dd className="text-right font-mono font-semibold">
                        {dinero(previa.abonoAplicado)}
                      </dd>
                      <dt className="font-semibold">Saldo por pagar</dt>
                      <dd className="text-right font-mono font-bold">
                        {dinero(previa.saldoDestino)}
                      </dd>
                      {previa.excedente > 0 ? (
                        <p className="text-status-reservado-fg col-span-2 mt-1 text-[12px]">
                          El lote nuevo es más barato: {dinero(previa.excedente)} quedan
                          como abono y no se devuelven.
                        </p>
                      ) : null}
                    </dl>
                  ) : (
                    <p className="text-muted-foreground mt-2 text-[12px]">
                      Tiene que estar libre. Todo lo pagado pasa al lote nuevo, sin
                      descuentos.
                    </p>
                  )}
                </div>
              ) : null}
              {esCesion ? (
                <div className="border-border flex flex-col gap-3 rounded-lg border p-3.5">
                  <div>
                    <p className="text-[12.5px] font-semibold">
                      Nuevo titular (cesionario)
                    </p>
                    <p className="text-muted-foreground text-[12px]">
                      Mismo lote. Todo lo pagado pasa al nuevo titular, sin cargo; su
                      oferta se llena desde cero.
                    </p>
                  </div>
                  <TextField
                    label="Apellidos y nombres"
                    value={cesionario.nombre}
                    onChange={(v) => setCes("nombre", v.toUpperCase())}
                  />
                  <TextField
                    label="Identificación"
                    placeholder="Cédula, RUC o pasaporte"
                    value={cesionario.identificacion}
                    onChange={(v) => setCes("identificacion", v)}
                    error={errorIdentificacion}
                  />
                  <SelectField
                    label="Estado civil"
                    placeholder="Estado civil"
                    options={ESTADOS_CIVILES}
                    value={cesionario.estadoCivil}
                    onValueChange={(v) => setCes("estadoCivil", v)}
                  />
                  <TextField
                    label="Fecha nacimiento"
                    type="date"
                    value={cesionario.fechaNacimiento}
                    onChange={(v) => setCes("fechaNacimiento", v)}
                  />
                  <SelectField
                    label="Sexo"
                    placeholder="Sexo"
                    options={SEXOS}
                    value={cesionario.sexo}
                    onValueChange={(v) => setCes("sexo", v)}
                  />
                  <ComboboxField
                    label="Nacionalidad"
                    placeholder="Seleccione nacionalidad"
                    searchPlaceholder="Buscar por nacionalidad o país…"
                    options={OPCIONES_NACIONALIDAD}
                    value={cesionario.nacionalidad}
                    onChange={(v) => setCes("nacionalidad", v)}
                  />
                </div>
              ) : null}
              <div>
                <label
                  htmlFor="nuevo-observacion"
                  className="text-muted-foreground mb-1.5 block text-xs font-semibold"
                >
                  Razón (opcional)
                </label>
                <textarea
                  id="nuevo-observacion"
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                  rows={3}
                  placeholder="Ej. El cliente pidió el retiro por motivos económicos."
                  className={cn(claseCampo, "resize-none py-2.5")}
                />
              </div>
            </>
          ) : null}
        </div>
        <SheetFooter className="border-border flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={
              !lote ||
              Boolean(bloqueo) ||
              creando ||
              (esCambio && !destino) ||
              (esCesion && !cesionarioCompleto)
            }
            onClick={crear}
          >
            {creando
              ? "Creando y leyendo SAP…"
              : esCambio
                ? "Crear cambio de lote"
                : esCesion
                  ? "Crear cesión"
                  : "Crear retiro"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

/** Ícono de acción de la tabla: enlace si aplica, gris si no (como en el módulo viejo). */
function IconoAccion({
  activo,
  href,
  icono: Icono,
  texto,
}: {
  activo: boolean
  href: string
  icono: LucideIcon
  texto: string
}) {
  if (!activo) {
    return (
      <span
        title={texto}
        aria-label={texto}
        className="text-muted-foreground/40 inline-flex size-8 cursor-not-allowed items-center justify-center"
      >
        <Icono className="size-[18px]" strokeWidth={1.6} />
      </span>
    )
  }
  return (
    <Link
      href={href}
      title={texto}
      aria-label={texto}
      onClick={(e) => e.stopPropagation()}
      className="text-primary hover:bg-primary/10 inline-flex size-8 items-center justify-center rounded-md transition-colors"
    >
      <Icono className="size-[18px]" strokeWidth={1.6} />
    </Link>
  )
}

export function TramitesContent() {
  const router = useRouter()
  const puedeAprobar = useCan("tramites:aprobar")
  const [tramites, setTramites] = useState<Tramite[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [estado, setEstado] = useState("abiertos")
  const [busqueda, setBusqueda] = useState("")
  const [nuevo, setNuevo] = useState(false)

  const cargar = useCallback(() => {
    setError(null)
    tramitesApi
      .listar({ q: busqueda.trim() || undefined })
      .then(setTramites)
      .catch((e) => setError(errorTexto(e)))
  }, [busqueda])

  useEffect(() => {
    const t = window.setTimeout(cargar, 300)
    return () => window.clearTimeout(t)
  }, [cargar])

  const filtrados = (tramites ?? []).filter((t) =>
    estado === "todos"
      ? true
      : estado === "abiertos"
        ? ["borrador", "en_revision", "aprobado"].includes(t.estado)
        : t.estado === estado
  )

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Gestión"
            title="Trámites del lote (Retiros, Cesión y Cambio de lote)"
            actions={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link href="/gestion/tramites/reporte">
                    <BarChart3 className="size-3.5" strokeWidth={2} />
                    Reporte
                  </Link>
                </Button>
                <Can permiso="tramites:crear">
                  <Button size="sm" onClick={() => setNuevo(true)}>
                    <Plus className="size-3.5" strokeWidth={2} />
                    Nuevo trámite
                  </Button>
                </Can>
              </div>
            }
          />
          <FilterBar className="flex-wrap">
            <PillTabs
              tabs={[
                { id: "abiertos", label: "Abiertos" },
                { id: "ejecutado", label: "Ejecutados" },
                { id: "todos", label: "Todos" },
              ]}
              value={estado}
              onChange={setEstado}
            />
            <FilterSearchInput
              placeholder="Buscar lote, cliente o cédula…"
              value={busqueda}
              onChange={setBusqueda}
              className="w-full flex-none sm:w-72"
            />
          </FilterBar>

          {error ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="No se pudieron cargar los trámites"
                description={error}
                dashed
              />
            </div>
          ) : !tramites ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : filtrados.length === 0 ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="Sin trámites"
                description="Los retiros, cambios de lote y cesiones se crean con «Nuevo trámite»."
              />
            </div>
          ) : (
            // Mismas columnas que «Retiros existentes» de la intranet vieja.
            <div className="overflow-x-auto">
              <table className="tabla-apilada w-full min-w-[860px] text-left text-[13px]">
                <thead className="text-muted-foreground border-border bg-muted/40 border-b text-[11.5px] font-semibold">
                  <tr>
                    <th className="px-4 py-2.5 sm:px-6">Fecha</th>
                    <th className="px-3 py-2.5">Nombre</th>
                    <th className="px-3 py-2.5">Lote</th>
                    <th className="px-3 py-2.5 text-right">Devolución / abono</th>
                    <th className="px-3 py-2.5">Estado</th>
                    <th className="px-3 py-2.5 text-center">Aprobar</th>
                    <th className="px-3 py-2.5 text-center">Ver reporte</th>
                    <th className="px-3 py-2.5 text-center sm:pr-6">Nota de crédito</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {filtrados.map((t) => {
                    const est = ESTADO_TRAMITE[t.estado]
                    const porAprobar = t.estado === "en_revision" && puedeAprobar
                    const conReporte =
                      t.estado !== "anulado" &&
                      t.tipo !== "cambio_lote" &&
                      t.tipo !== "cesion_derechos"
                    const conNota =
                      t.aplica_nota_credito &&
                      ["aprobado", "ejecutado"].includes(t.estado)
                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-muted/50 cursor-pointer transition-colors"
                        onClick={() => router.push(`/gestion/tramites/${t.id}`)}
                      >
                        <td
                          data-label="Fecha"
                          className="px-4 py-3 whitespace-nowrap sm:px-6"
                        >
                          {fecha(t.created_at)}
                          <span className="text-muted-foreground ml-1.5 font-mono text-[11px]">
                            #{t.id}
                          </span>
                        </td>
                        <td data-label="Nombre" className="px-3 py-3">
                          <p className="font-semibold">{t.cliente ?? "—"}</p>
                          <p className="text-muted-foreground text-[11.5px]">
                            {NOMBRE_TIPO[t.tipo]} · {t.proyecto ?? "—"}
                          </p>
                        </td>
                        <td
                          data-label="Lote"
                          className="px-3 py-3 font-mono font-bold whitespace-nowrap"
                        >
                          {t.lote}
                        </td>
                        <td
                          data-label="Devolución / abono"
                          className="px-3 py-3 text-right font-mono whitespace-nowrap"
                        >
                          {!t.precio_venta ? (
                            "Aún sin asignar"
                          ) : t.tipo === "cesion_derechos" ? (
                            <span title="Pasa como abono al nuevo titular">
                              → {t.cesionario_nombre}: {dinero(t.abono_aplicado)}
                            </span>
                          ) : t.tipo === "cambio_lote" ? (
                            <span title="Pasa como abono al lote nuevo">
                              → {t.lote_destino}: {dinero(t.abono_aplicado)}
                            </span>
                          ) : (
                            dinero(t.devolucion)
                          )}
                        </td>
                        <td data-label="Estado" className="px-3 py-3">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap",
                              est.clase
                            )}
                          >
                            {est.texto}
                          </span>
                        </td>
                        <td data-label="Aprobar" className="px-3 py-3 text-center">
                          <IconoAccion
                            activo={porAprobar}
                            href={`/gestion/tramites/${t.id}`}
                            icono={FileCheck2}
                            texto={
                              porAprobar ? "Revisar y aprobar" : "No está por aprobar"
                            }
                          />
                        </td>
                        <td data-label="Ver reporte" className="px-3 py-3 text-center">
                          <IconoAccion
                            activo={conReporte}
                            href={`/gestion/tramites/${t.id}/acta`}
                            icono={FileText}
                            texto="Acta de liquidación"
                          />
                        </td>
                        <td
                          data-label="Nota de crédito"
                          className="px-3 py-3 text-center sm:pr-6"
                        >
                          <IconoAccion
                            activo={conNota}
                            href={`/gestion/tramites/${t.id}/nota-credito`}
                            icono={BadgeDollarSign}
                            texto={
                              conNota
                                ? `Certificado de nota de crédito (${dinero(t.nota_credito)})`
                                : t.aplica_nota_credito
                                  ? "Disponible al aprobar"
                                  : "No aplica nota de crédito"
                            }
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <NuevoRetiroSheet open={nuevo} onOpenChange={setNuevo} />
    </div>
  )
}
