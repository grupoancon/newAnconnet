"use client"

import { useCallback, useEffect, useMemo, useState, useTransition } from "react"
import { RefreshCcw } from "lucide-react"

import { CampoSelect } from "@/components/shared/campo-select"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  CobranzaApiError,
  campanasApi,
  type ConfigCobranza,
  type PlantillaTwilio,
  type TramoConfig,
  type UsuarioCandidato,
} from "@/lib/api/cobranza-api"
import { cn } from "@/lib/utils"

const DIAS = [
  { n: 1, corto: "Lun" },
  { n: 2, corto: "Mar" },
  { n: 3, corto: "Mié" },
  { n: 4, corto: "Jue" },
  { n: 5, corto: "Vie" },
  { n: 6, corto: "Sáb" },
  { n: 7, corto: "Dom" },
]

const FIJO = "fijo:"
const OPCION_FIJO = "__fijo__"

// Datos de ejemplo para la vista previa del mensaje.
const EJEMPLO: Record<string, string> = {
  cliente: "PÉREZ LÓPEZ MARÍA JOSÉ",
  lote: "PV-J-211",
  proyecto: "Perla Verde - Jade",
  dias_mora: "45",
  cuotas_vencidas: "2",
  valor_vencido: "$1,000.00",
  interes: "$12.50",
  total: "$1,012.50",
  tipo_credito: "Crédito directo",
  fecha_cuota_vencida: "15/10/2026",
  fecha_corte: "30/11/2026",
}

function mensajeEjemplo(cuerpo: string | null, variables: Record<string, string>) {
  return (cuerpo ?? "").replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n: string) => {
    const clave = variables[n]
    if (!clave) return `{{${n}}}`
    return clave.startsWith(FIJO)
      ? clave.slice(FIJO.length)
      : (EJEMPLO[clave] ?? `{{${n}}}`)
  })
}

function errorTexto(error: unknown) {
  return error instanceof CobranzaApiError ? error.message : "Intenta de nuevo."
}

const claseCampo =
  "border-input bg-card focus:border-primary focus:ring-ring/15 w-full rounded-md border px-3 text-sm outline-none focus:ring-3"

// ── Plantilla de un tramo ────────────────────────────────────────────────────────────

function TramoPlantilla({
  tramo,
  plantillas,
  campos,
  onGuardado,
}: {
  tramo: TramoConfig
  plantillas: PlantillaTwilio[]
  campos: { clave: string; etiqueta: string }[]
  onGuardado: (t: TramoConfig) => void
}) {
  const toast = useToast()
  const [sid, setSid] = useState(tramo.plantilla_sid ?? "")
  const [variables, setVariables] = useState<Record<string, string>>(
    tramo.variables ?? {}
  )
  const [isSaving, startSaving] = useTransition()

  const plantilla = plantillas.find((p) => p.sid === sid) ?? null
  const cambiado =
    sid !== (tramo.plantilla_sid ?? "") ||
    JSON.stringify(variables) !== JSON.stringify(tramo.variables ?? {})
  const faltan = plantilla ? plantilla.variables.filter((n) => !variables[n]?.trim()) : []
  const aprobadas = plantillas.filter((p) => p.estado === "approved" || p.sid === sid)

  function guardar() {
    startSaving(async () => {
      try {
        const guardado = await campanasApi.guardarTramo(tramo.id, {
          plantillaSid: sid || null,
          variables: sid ? variables : null,
        })
        onGuardado(guardado)
        toast({
          variant: "success",
          description: `Plantilla de ${tramo.nombre} guardada.`,
        })
      } catch (error) {
        toast({
          variant: "error",
          title: "No se pudo guardar",
          description: errorTexto(error),
        })
      }
    })
  }

  return (
    <div className="border-border flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold">{tramo.nombre}</h3>
        <span className="text-muted-foreground text-xs">
          {tramo.dias_hasta === null
            ? `${tramo.dias_desde} días o más`
            : `${tramo.dias_desde} a ${tramo.dias_hasta} días de mora`}
        </span>
        {!tramo.plantilla_sid ? (
          <span className="bg-status-reservado-bg text-status-reservado-fg ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold">
            Sin plantilla
          </span>
        ) : null}
      </div>

      <CampoSelect
        label="Plantilla aprobada de WhatsApp"
        value={sid}
        onChange={(v) => {
          setSid(v)
          const nueva = plantillas.find((p) => p.sid === v)
          // Conserva lo ya elegido para las variables que sigan existiendo.
          setVariables((actual) =>
            Object.fromEntries((nueva?.variables ?? []).map((n) => [n, actual[n] ?? ""]))
          )
        }}
        placeholder="Elegir plantilla…"
        opciones={[
          { value: "", label: "Sin plantilla" },
          ...aprobadas.map((p) => ({
            value: p.sid,
            label: `${p.nombre}${p.idioma ? ` (${p.idioma})` : ""}`,
          })),
        ]}
      />

      {plantilla ? (
        <>
          {plantilla.variables.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {plantilla.variables.map((n) => {
                const valor = variables[n] ?? ""
                const esFijo = valor.startsWith(FIJO)
                return (
                  <div key={n} className="flex flex-col gap-1.5">
                    <CampoSelect
                      label={`Variable {{${n}}}`}
                      value={esFijo ? OPCION_FIJO : valor}
                      onChange={(v) =>
                        setVariables((a) => ({ ...a, [n]: v === OPCION_FIJO ? FIJO : v }))
                      }
                      placeholder="Elegir dato…"
                      opciones={[
                        ...campos.map((c) => ({ value: c.clave, label: c.etiqueta })),
                        { value: OPCION_FIJO, label: "Texto fijo…" },
                      ]}
                    />
                    {esFijo ? (
                      <input
                        aria-label={`Texto fijo para {{${n}}}`}
                        value={valor.slice(FIJO.length)}
                        onChange={(e) =>
                          setVariables((a) => ({ ...a, [n]: `${FIJO}${e.target.value}` }))
                        }
                        placeholder="Texto que siempre va igual"
                        className={`${claseCampo} h-9`}
                      />
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}

          <div className="bg-muted rounded-md p-3">
            <p className="text-muted-foreground mb-1 text-[11px] font-semibold uppercase">
              Vista previa (datos de ejemplo)
            </p>
            <p className="text-[13px] whitespace-pre-line">
              {plantilla.cuerpo
                ? mensajeEjemplo(plantilla.cuerpo, variables)
                : "Esta plantilla no tiene texto para mostrar."}
            </p>
          </div>
        </>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        {faltan.length ? (
          <span className="text-status-bloqueado-fg mr-auto text-[12px]">
            Falta elegir: {faltan.map((n) => `{{${n}}}`).join(", ")}
          </span>
        ) : null}
        <Button
          size="sm"
          disabled={!cambiado || faltan.length > 0 || isSaving}
          onClick={guardar}
        >
          {isSaving ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </div>
  )
}

// ── Pantalla ─────────────────────────────────────────────────────────────────────────

export function ConfiguracionCobranzaContent() {
  const toast = useToast()
  const [config, setConfig] = useState<ConfigCobranza | null>(null)
  const [plantillas, setPlantillas] = useState<PlantillaTwilio[] | null>(null)
  const [errorPlantillas, setErrorPlantillas] = useState<string | null>(null)
  const [candidatas, setCandidatas] = useState<UsuarioCandidato[]>([])
  const [error, setError] = useState<string | null>(null)

  // Revisoras elegidas: usuarioId → obligatoria
  const [revisoras, setRevisoras] = useState<Map<string, boolean>>(new Map())
  const [horaInicio, setHoraInicio] = useState("08:00")
  const [horaFin, setHoraFin] = useState("19:00")
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5, 6])
  const [guardandoRevisoras, startRevisoras] = useTransition()
  const [guardandoHorario, startHorario] = useTransition()

  const cargarPlantillas = useCallback((recargar = false) => {
    setErrorPlantillas(null)
    campanasApi
      .plantillas(recargar)
      .then(setPlantillas)
      .catch((e) => {
        setPlantillas([])
        setErrorPlantillas(errorTexto(e))
      })
  }, [])

  useEffect(() => {
    campanasApi
      .config()
      .then((c) => {
        setConfig(c)
        setRevisoras(new Map(c.revisoras.map((r) => [r.usuario_id, r.obligatoria])))
        setHoraInicio(c.horario.horaInicio.slice(0, 5))
        setHoraFin(c.horario.horaFin.slice(0, 5))
        setDias(c.horario.dias)
      })
      .catch((e) => setError(errorTexto(e)))
    campanasApi
      .candidatas()
      .then(setCandidatas)
      .catch(() => setCandidatas([]))
    cargarPlantillas()
  }, [cargarPlantillas])

  const obligatorias = useMemo(
    () => Array.from(revisoras.values()).filter(Boolean).length,
    [revisoras]
  )

  function alternarRevisora(id: string) {
    setRevisoras((actual) => {
      const nuevo = new Map(actual)
      if (nuevo.has(id)) nuevo.delete(id)
      else nuevo.set(id, false)
      return nuevo
    })
  }

  function guardarRevisoras() {
    startRevisoras(async () => {
      try {
        const lista = candidatas
          .filter((c) => revisoras.has(c.id))
          .map((c) => ({ usuarioId: c.id, obligatoria: Boolean(revisoras.get(c.id)) }))
        const guardadas = await campanasApi.guardarRevisoras(lista)
        setConfig((c) => (c ? { ...c, revisoras: guardadas } : c))
        toast({ variant: "success", description: "Revisoras guardadas." })
      } catch (e) {
        toast({
          variant: "error",
          title: "No se pudo guardar",
          description: errorTexto(e),
        })
      }
    })
  }

  function guardarHorario() {
    startHorario(async () => {
      try {
        await campanasApi.guardarHorario({ horaInicio, horaFin, dias })
        toast({ variant: "success", description: "Horario guardado." })
      } catch (e) {
        toast({
          variant: "error",
          title: "No se pudo guardar",
          description: errorTexto(e),
        })
      }
    })
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="bg-card border-border mx-auto max-w-4xl overflow-hidden rounded-lg border shadow-sm">
          <PageHeader eyebrow="Cobranza" title="Configuración de cobranza" />

          {error ? (
            <div className="p-4 sm:p-6.5">
              <EmptyState
                title="No se pudo cargar la configuración"
                description={error}
                dashed
              />
            </div>
          ) : !config ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <div className="flex flex-col gap-8 p-4 sm:p-6.5">
              {/* Plantillas */}
              <section className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div>
                    <h2 className="text-base font-bold">Plantilla de cada tramo</h2>
                    <p className="text-muted-foreground text-[12.5px]">
                      Solo se listan las plantillas aprobadas por WhatsApp en Twilio. Cada{" "}
                      {"{{n}}"} se llena con el dato que elijas.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto"
                    onClick={() => {
                      setPlantillas(null)
                      cargarPlantillas(true)
                    }}
                  >
                    <RefreshCcw className="size-3.5" strokeWidth={1.8} />
                    Recargar de Twilio
                  </Button>
                </div>
                {errorPlantillas ? (
                  <p className="border-status-bloqueado-border bg-status-bloqueado-bg text-status-bloqueado-fg rounded-md border px-3 py-2 text-[12.5px]">
                    No se pudieron leer las plantillas de Twilio: {errorPlantillas}
                  </p>
                ) : null}
                {!plantillas ? (
                  <div className="flex justify-center py-6">
                    <Spinner />
                  </div>
                ) : (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {config.tramos.map((t) => (
                      <TramoPlantilla
                        key={t.id}
                        tramo={t}
                        plantillas={plantillas}
                        campos={config.campos}
                        onGuardado={(nuevo) =>
                          setConfig((c) =>
                            c
                              ? {
                                  ...c,
                                  tramos: c.tramos.map((x) =>
                                    x.id === nuevo.id ? nuevo : x
                                  ),
                                }
                              : c
                          )
                        }
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* Revisoras */}
              <section className="flex flex-col gap-3">
                <div>
                  <h2 className="text-base font-bold">Revisoras</h2>
                  <p className="text-muted-foreground text-[12.5px]">
                    Las obligatorias tienen que aprobar para que la campaña salga; las
                    demás pueden revisar mientras esté en revisión. Aparecen las personas
                    con el permiso cobranza:revisar.
                  </p>
                </div>
                {candidatas.length === 0 ? (
                  <EmptyState
                    title="Nadie tiene el permiso cobranza:revisar"
                    description="Asígnalo en Administración → Roles o en la ficha del usuario."
                    dashed
                  />
                ) : (
                  <ul className="border-border divide-border divide-y rounded-lg border">
                    {candidatas.map((c) => {
                      const elegida = revisoras.has(c.id)
                      const obligatoria = Boolean(revisoras.get(c.id))
                      return (
                        <li
                          key={c.id}
                          className="flex flex-wrap items-center gap-3 px-4 py-3"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={elegida}
                              onChange={() => alternarRevisora(c.id)}
                              className="accent-primary size-4"
                            />
                            <span className="min-w-0">
                              <span className="block truncate text-[13px] font-semibold">
                                {c.nombre}
                              </span>
                              <span className="text-muted-foreground block truncate text-[11.5px]">
                                {c.email}
                              </span>
                            </span>
                          </label>
                          {elegida ? (
                            <div className="bg-muted inline-flex rounded-md p-0.5">
                              {[
                                { v: true, t: "Obligatoria" },
                                { v: false, t: "Opcional" },
                              ].map((op) => (
                                <button
                                  key={op.t}
                                  type="button"
                                  onClick={() =>
                                    setRevisoras((a) => new Map(a).set(c.id, op.v))
                                  }
                                  className={cn(
                                    "rounded-[5px] px-2.5 py-1 text-[12px] font-semibold",
                                    obligatoria === op.v
                                      ? "bg-card text-foreground shadow-sm"
                                      : "text-muted-foreground"
                                  )}
                                >
                                  {op.t}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className="text-muted-foreground mr-auto text-[12px]">
                    {revisoras.size} revisoras · {obligatorias} obligatorias
                    {obligatorias === 0 ? " — tiene que haber al menos una" : ""}
                  </span>
                  <Button
                    size="sm"
                    disabled={obligatorias === 0 || guardandoRevisoras}
                    onClick={guardarRevisoras}
                  >
                    {guardandoRevisoras ? "Guardando…" : "Guardar revisoras"}
                  </Button>
                </div>
              </section>

              {/* Horario */}
              <section className="flex flex-col gap-3">
                <div>
                  <h2 className="text-base font-bold">Horario de envío</h2>
                  <p className="text-muted-foreground text-[12.5px]">
                    Hora de Ecuador. Lo que se aprueba fuera de horario sale cuando vuelve
                    a abrir.
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground text-xs font-semibold">
                      Desde
                    </span>
                    <input
                      type="time"
                      value={horaInicio}
                      onChange={(e) => setHoraInicio(e.target.value)}
                      className={`${claseCampo} h-10 w-32`}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground text-xs font-semibold">
                      Hasta
                    </span>
                    <input
                      type="time"
                      value={horaFin}
                      onChange={(e) => setHoraFin(e.target.value)}
                      className={`${claseCampo} h-10 w-32`}
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DIAS.map((d) => {
                      const activo = dias.includes(d.n)
                      return (
                        <button
                          key={d.n}
                          type="button"
                          aria-pressed={activo}
                          onClick={() =>
                            setDias((a) =>
                              activo ? a.filter((x) => x !== d.n) : [...a, d.n].sort()
                            )
                          }
                          className={cn(
                            "h-10 w-12 rounded-md border text-[12.5px] font-semibold transition-colors",
                            activo
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border text-muted-foreground hover:bg-muted"
                          )}
                        >
                          {d.corto}
                        </button>
                      )
                    })}
                  </div>
                  <Button
                    size="sm"
                    className="ml-auto"
                    disabled={!dias.length || horaInicio >= horaFin || guardandoHorario}
                    onClick={guardarHorario}
                  >
                    {guardandoHorario ? "Guardando…" : "Guardar horario"}
                  </Button>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
