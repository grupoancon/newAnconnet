"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, Loader2, Plus, Trash2 } from "lucide-react"

import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterSearchInput } from "@/components/shared/filter-bar"
import { PageHeader } from "@/components/shared/page-header"
import { Spinner } from "@/components/shared/spinner"
import { Button } from "@/components/ui/button"
import {
  EscriturasApiError,
  eliminarSbu,
  guardarNotariaProyecto,
  guardarParametros,
  guardarSbu,
  guardarTablaNotaria,
  obtenerConfiguracion,
  type ConfiguracionEscrituras,
  type ParametrosEscritura,
  type ProyectoNotaria,
  type RangoNotaria,
  type SbuAnio,
} from "@/lib/api/escrituras-api"
import { cn } from "@/lib/utils"

import { dinero, fechaHora } from "../escrituras-comun"

function mensaje(err: unknown, porDefecto = "No se pudo guardar") {
  return err instanceof EscriturasApiError ? err.message : porDefecto
}

function texto(n: number | null | undefined): string {
  return n === null || n === undefined ? "" : String(n)
}

// Monto >= 0 escrito por el usuario (acepta coma decimal).
function esMonto(valor: string): boolean {
  const n = Number(valor.trim().replace(",", "."))
  return valor.trim() !== "" && Number.isFinite(n) && n >= 0
}

export function ConfiguracionEscriturasContent() {
  const [config, setConfig] = useState<ConfiguracionEscrituras | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  useEffect(() => {
    obtenerConfiguracion()
      .then(setConfig)
      .catch((err) => setErrorCarga(mensaje(err, "No se pudo cargar la configuración")))
  }, [])

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
            <PageHeader
              eyebrow="Administrativo · Escrituras"
              title="Configuración de escrituras"
              actions={
                <Button asChild variant="outline" size="sm">
                  <Link href="/escrituras">
                    <ArrowLeft className="size-3.5" strokeWidth={1.8} />
                    Volver a escrituras
                  </Link>
                </Button>
              }
            />
            <p className="text-muted-foreground border-border border-t px-5 py-3 text-[12.5px]">
              Estos valores se usan para sugerir los montos de cada liquidación nueva. Una
              liquidación ya guardada no cambia si después modificas algo aquí.
            </p>
          </div>

          {errorCarga ? (
            <EmptyState title="No se pudo cargar" description={errorCarga} dashed />
          ) : !config ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <>
              <ValoresLiquidacion parametros={config.parametros} onGuardado={setConfig} />
              <SueldoBasico lista={config.sbu} onGuardado={setConfig} />
              <TablaNotaria
                tabla={config.tablaNotaria}
                sbu={config.sbu}
                onGuardado={setConfig}
              />
              <NotariaPorProyecto
                proyectos={config.proyectos}
                porcentajeGeneral={config.parametros.porcentajeNotaria}
                onGuardado={setConfig}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Tarjeta({
  titulo,
  descripcion,
  children,
}: {
  titulo: string
  descripcion: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-card border-border rounded-lg border shadow-sm">
      <div className="border-border border-b px-5 py-3.5">
        <h2 className="text-sm font-bold">{titulo}</h2>
        <p className="text-muted-foreground mt-0.5 text-xs">{descripcion}</p>
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

function Aviso({ tono, children }: { tono: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p
      role={tono === "error" ? "alert" : "status"}
      className={cn(
        "rounded-md px-3 py-2 text-xs font-semibold",
        tono === "error"
          ? "bg-status-bloqueado-bg text-status-bloqueado-fg"
          : "bg-status-disponible-bg text-status-disponible-fg"
      )}
    >
      {children}
    </p>
  )
}

// Campo numérico con prefijo ($) o sufijo (%).
function CampoNumero({
  etiqueta,
  ayuda,
  valor,
  onChange,
  prefijo,
  sufijo,
}: {
  etiqueta: string
  ayuda?: string
  valor: string
  onChange: (v: string) => void
  prefijo?: string
  sufijo?: string
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] font-semibold">{etiqueta}</span>
      <span className="relative">
        {prefijo ? (
          <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[13px]">
            {prefijo}
          </span>
        ) : null}
        <input
          type="text"
          inputMode="decimal"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 h-9 w-full rounded-md border font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none",
            prefijo ? "pl-6" : "pl-2.5",
            sufijo ? "pr-7" : "pr-2.5"
          )}
        />
        {sufijo ? (
          <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[13px]">
            {sufijo}
          </span>
        ) : null}
      </span>
      {ayuda ? <span className="text-muted-foreground text-[11px]">{ayuda}</span> : null}
    </label>
  )
}

type FormParametros = Record<keyof ParametrosEscritura, string>

function aFormParametros(p: ParametrosEscritura): FormParametros {
  return {
    minuta: texto(p.minuta),
    honorariosTramitador: texto(p.honorariosTramitador),
    gastosAdministrativos: texto(p.gastosAdministrativos),
    porcentajeAlcabala: texto(p.porcentajeAlcabala),
    porcentajeConsejo: texto(p.porcentajeConsejo),
    baseConsejo: texto(p.baseConsejo),
    porcentajeNotaria: texto(p.porcentajeNotaria),
    porcentajeIva: texto(p.porcentajeIva),
    cargoFijoNotaria: texto(p.cargoFijoNotaria),
    porcentajeRegistrador: texto(p.porcentajeRegistrador),
    baseRegistrador: texto(p.baseRegistrador),
    adicionalRegistrador: texto(p.adicionalRegistrador),
  }
}

function ValoresLiquidacion({
  parametros,
  onGuardado,
}: {
  parametros: ParametrosEscritura
  onGuardado: (c: ConfiguracionEscrituras) => void
}) {
  const [form, setForm] = useState(() => aFormParametros(parametros))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState(false)

  useEffect(() => setForm(aFormParametros(parametros)), [parametros])

  const original = aFormParametros(parametros)
  const cambiado = (Object.keys(form) as (keyof FormParametros)[]).some(
    (k) => form[k].trim() !== original[k]
  )
  const cambiar = (k: keyof FormParametros) => (v: string) => {
    setOk(false)
    setForm((f) => ({ ...f, [k]: v }))
  }

  async function guardar() {
    const claves = Object.keys(form) as (keyof FormParametros)[]
    if (claves.some((k) => !esMonto(form[k]))) {
      setError(
        "Todos los valores son obligatorios y deben ser números mayores o iguales a 0"
      )
      return
    }
    if (
      [
        form.porcentajeAlcabala,
        form.porcentajeConsejo,
        form.porcentajeNotaria,
        form.porcentajeIva,
        form.porcentajeRegistrador,
      ].some((v) => Number(v.replace(",", ".")) > 100)
    ) {
      setError("Un porcentaje no puede ser mayor a 100")
      return
    }
    setGuardando(true)
    setError(null)
    try {
      onGuardado(await guardarParametros(form))
      setOk(true)
    } catch (err) {
      setError(mensaje(err))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Tarjeta
      titulo="Valores de la liquidación"
      descripcion="Valores fijos y fórmulas con que se sugieren los rubros de la liquidación de gastos."
    >
      <div className="flex flex-col gap-4">
        <div>
          <h3 className="text-muted-foreground mb-2 text-[11px] font-bold tracking-wider">
            VALORES FIJOS
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CampoNumero
              etiqueta="Minuta"
              prefijo="$"
              valor={form.minuta}
              onChange={cambiar("minuta")}
            />
            <CampoNumero
              etiqueta="Honorarios tramitador"
              prefijo="$"
              valor={form.honorariosTramitador}
              onChange={cambiar("honorariosTramitador")}
            />
            <CampoNumero
              etiqueta="Gastos administrativos"
              prefijo="$"
              valor={form.gastosAdministrativos}
              onChange={cambiar("gastosAdministrativos")}
            />
          </div>
        </div>
        <div>
          <h3 className="text-muted-foreground mb-2 text-[11px] font-bold tracking-wider">
            FÓRMULAS
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CampoNumero
              etiqueta="Alcabala"
              sufijo="%"
              ayuda="De la cuantía"
              valor={form.porcentajeAlcabala}
              onChange={cambiar("porcentajeAlcabala")}
            />
            <CampoNumero
              etiqueta="Consejo provincial"
              sufijo="%"
              ayuda="De la alcabala…"
              valor={form.porcentajeConsejo}
              onChange={cambiar("porcentajeConsejo")}
            />
            <CampoNumero
              etiqueta="Consejo provincial: valor base"
              prefijo="$"
              ayuda="…más este valor"
              valor={form.baseConsejo}
              onChange={cambiar("baseConsejo")}
            />
          </div>
        </div>
        <div>
          <h3 className="text-muted-foreground mb-2 text-[11px] font-bold tracking-wider">
            NOTARÍA
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CampoNumero
              etiqueta="Valor de notaría"
              sufijo="%"
              ayuda="Del subtotal (SBU × factor). Cada proyecto puede tener el suyo."
              valor={form.porcentajeNotaria}
              onChange={cambiar("porcentajeNotaria")}
            />
            <CampoNumero
              etiqueta="IVA"
              sufijo="%"
              ayuda="Sobre el valor de notaría y sobre el subtotal"
              valor={form.porcentajeIva}
              onChange={cambiar("porcentajeIva")}
            />
            <CampoNumero
              etiqueta="Valor fijo de derechos de notaría"
              prefijo="$"
              ayuda="Se suma al final: derechos = suma + este valor"
              valor={form.cargoFijoNotaria}
              onChange={cambiar("cargoFijoNotaria")}
            />
          </div>
        </div>
        <div>
          <h3 className="text-muted-foreground mb-2 text-[11px] font-bold tracking-wider">
            REGISTRADOR
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CampoNumero
              etiqueta="Derechos de registrador"
              sufijo="%"
              ayuda="De la cuantía…"
              valor={form.porcentajeRegistrador}
              onChange={cambiar("porcentajeRegistrador")}
            />
            <CampoNumero
              etiqueta="Valor base"
              prefijo="$"
              ayuda="…más este valor…"
              valor={form.baseRegistrador}
              onChange={cambiar("baseRegistrador")}
            />
            <CampoNumero
              etiqueta="Valor adicional"
              prefijo="$"
              ayuda="…más este valor"
              valor={form.adicionalRegistrador}
              onChange={cambiar("adicionalRegistrador")}
            />
          </div>
        </div>
        {error ? <Aviso tono="error">{error}</Aviso> : null}
        {ok && !cambiado ? <Aviso tono="ok">Valores guardados</Aviso> : null}
        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            disabled={!cambiado || guardando}
            onClick={() => void guardar()}
          >
            {guardando ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Check className="size-3.5" strokeWidth={2.2} />
            )}
            Guardar valores
          </Button>
        </div>
      </div>
    </Tarjeta>
  )
}

type FilaRango = { clave: number; desde: string; hasta: string; factor: string }

let siguienteClave = 1
const aFilas = (t: RangoNotaria[]): FilaRango[] =>
  t.map((r) => ({
    clave: siguienteClave++,
    desde: String(r.desde),
    hasta: String(r.hasta),
    factor: String(r.factor),
  }))
const firma = (filas: { desde: string; hasta: string; factor: string }[]) =>
  filas.map((f) => `${f.desde.trim()}|${f.hasta.trim()}|${f.factor.trim()}`).join(";")
const num = (v: string) => Number(v.trim().replace(",", "."))

// Rangos de cuantía y su factor: subtotal de notaría = SBU × factor.
function TablaNotaria({
  tabla,
  sbu,
  onGuardado,
}: {
  tabla: RangoNotaria[]
  sbu: SbuAnio[]
  onGuardado: (c: ConfiguracionEscrituras) => void
}) {
  const [filas, setFilas] = useState(() => aFilas(tabla))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState(false)

  useEffect(() => setFilas(aFilas(tabla)), [tabla])

  // Vista previa con el SBU del año en curso (o el más reciente anterior).
  const anio = new Date().getFullYear()
  const sbuVigente = [...sbu]
    .filter((s) => s.anio <= anio)
    .sort((a, b) => b.anio - a.anio)[0]
  const original = firma(
    tabla.map((r) => ({
      desde: String(r.desde),
      hasta: String(r.hasta),
      factor: String(r.factor),
    }))
  )
  const cambiado = firma(filas) !== original

  const cambiar = (clave: number, c: Partial<FilaRango>) => {
    setOk(false)
    setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, ...c } : f)))
  }

  async function guardar() {
    if (filas.length === 0) {
      setError("La tabla necesita al menos un rango")
      return
    }
    if (filas.some((f) => !esMonto(f.desde) || !esMonto(f.hasta) || !esMonto(f.factor))) {
      setError("Completa todos los valores con números mayores o iguales a 0")
      return
    }
    setGuardando(true)
    setError(null)
    try {
      onGuardado(
        await guardarTablaNotaria(
          filas.map((f) => ({
            desde: f.desde.trim(),
            hasta: f.hasta.trim(),
            factor: f.factor.trim(),
          }))
        )
      )
      setOk(true)
    } catch (err) {
      setError(mensaje(err))
    } finally {
      setGuardando(false)
    }
  }

  const ultima = filas[filas.length - 1]
  return (
    <Tarjeta
      titulo="Tabla de derechos de notaría"
      descripcion="Según el rango en que cae la cuantía se toma un factor: subtotal = SBU × factor. Si la cuantía cae justo en el límite entre dos rangos, se toma el de abajo."
    >
      <div className="flex flex-col gap-3">
        <div className="border-border overflow-x-auto rounded-md border">
          <table className="w-full min-w-[480px] text-[13px]">
            <thead>
              <tr className="bg-muted/60 text-muted-foreground text-left text-[10.5px] font-bold tracking-wider">
                <th className="px-3 py-2">CUANTÍA DESDE</th>
                <th className="px-3 py-2">HASTA</th>
                <th className="px-3 py-2">FACTOR</th>
                <th className="px-3 py-2 text-right">
                  {sbuVigente ? `SUBTOTAL (SBU ${sbuVigente.anio})` : "SUBTOTAL"}
                </th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const sub =
                  sbuVigente && esMonto(f.factor)
                    ? Math.round(sbuVigente.valor * num(f.factor) * 100) / 100
                    : null
                return (
                  <tr key={f.clave} className="border-border border-t">
                    <td className="px-2 py-1.5">
                      <CeldaNumero
                        valor={f.desde}
                        prefijo="$"
                        etiqueta="Desde"
                        onChange={(v) => cambiar(f.clave, { desde: v })}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <CeldaNumero
                        valor={f.hasta}
                        prefijo="$"
                        etiqueta="Hasta"
                        onChange={(v) => cambiar(f.clave, { hasta: v })}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <CeldaNumero
                        valor={f.factor}
                        etiqueta="Factor"
                        onChange={(v) => cambiar(f.clave, { factor: v })}
                      />
                    </td>
                    <td className="text-muted-foreground px-3 py-1.5 text-right font-mono">
                      {sub === null ? "—" : dinero(sub)}
                    </td>
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        aria-label="Quitar rango"
                        title="Quitar rango"
                        onClick={() => {
                          setOk(false)
                          setFilas((fs) => fs.filter((x) => x.clave !== f.clave))
                        }}
                        className="border-border text-muted-foreground hover:bg-status-bloqueado-bg hover:text-status-bloqueado-fg flex size-7 items-center justify-center rounded-md border transition-colors"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!sbuVigente ? (
          <p className="text-muted-foreground text-[11.5px]">
            Carga el SBU del año para ver el subtotal de cada rango.
          </p>
        ) : null}
        {error ? <Aviso tono="error">{error}</Aviso> : null}
        {ok && !cambiado ? <Aviso tono="ok">Tabla guardada</Aviso> : null}
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setOk(false)
              setFilas((fs) => [
                ...fs,
                {
                  clave: siguienteClave++,
                  desde: ultima ? ultima.hasta : "",
                  hasta: "",
                  factor: "",
                },
              ])
            }}
          >
            <Plus className="size-3.5" strokeWidth={2} />
            Agregar rango
          </Button>
          <div className="flex gap-2">
            {cambiado ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setFilas(aFilas(tabla))}
              >
                Descartar cambios
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={!cambiado || guardando}
              onClick={() => void guardar()}
            >
              {guardando ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" strokeWidth={2.2} />
              )}
              Guardar tabla
            </Button>
          </div>
        </div>
      </div>
    </Tarjeta>
  )
}

function CeldaNumero({
  valor,
  etiqueta,
  prefijo,
  onChange,
}: {
  valor: string
  etiqueta: string
  prefijo?: string
  onChange: (v: string) => void
}) {
  return (
    <span className="relative block">
      {prefijo ? (
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[13px]">
          {prefijo}
        </span>
      ) : null}
      <input
        type="text"
        inputMode="decimal"
        value={valor}
        aria-label={etiqueta}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 h-8 w-full rounded-md border pr-2.5 font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none",
          prefijo ? "pl-6" : "pl-2.5"
        )}
      />
    </span>
  )
}

function SueldoBasico({
  lista,
  onGuardado,
}: {
  lista: SbuAnio[]
  onGuardado: (c: ConfiguracionEscrituras) => void
}) {
  const [anio, setAnio] = useState(String(new Date().getFullYear()))
  const [valor, setValor] = useState("")
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aEliminar, setAEliminar] = useState<SbuAnio | null>(null)

  async function ejecutar(accion: () => Promise<ConfiguracionEscrituras>) {
    setGuardando(true)
    setError(null)
    try {
      onGuardado(await accion())
      return true
    } catch (err) {
      setError(mensaje(err))
      return false
    } finally {
      setGuardando(false)
    }
  }

  async function agregar(ev: React.FormEvent) {
    ev.preventDefault()
    const a = Number(anio)
    if (!Number.isInteger(a) || a < 2000 || a > 2100) {
      setError("Escribe un año válido")
      return
    }
    if (!esMonto(valor) || Number(valor.replace(",", ".")) <= 0) {
      setError("El sueldo básico debe ser mayor a 0")
      return
    }
    if (await ejecutar(() => guardarSbu(a, valor.trim()))) setValor("")
  }

  return (
    <Tarjeta
      titulo="Sueldo básico unificado (SBU)"
      descripcion="Base para los derechos de notaría. Cada liquidación usa el SBU del año de su fecha (o el más reciente anterior)."
    >
      <div className="flex flex-col gap-3">
        {lista.length === 0 ? (
          <p className="text-muted-foreground text-[12.5px]">
            Aún no hay ningún año cargado.
          </p>
        ) : (
          <ul className="border-border divide-border divide-y rounded-md border">
            {lista.map((s) => (
              <FilaSbu
                key={s.anio}
                sbu={s}
                guardando={guardando}
                onGuardar={(v) => ejecutar(() => guardarSbu(s.anio, v))}
                onEliminar={() => setAEliminar(s)}
              />
            ))}
          </ul>
        )}
        <form onSubmit={agregar} className="flex flex-wrap items-end gap-2">
          <label className="flex w-24 flex-col gap-1">
            <span className="text-[12px] font-semibold">Año</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={anio}
              onChange={(e) => setAnio(e.target.value)}
              className="border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 h-9 rounded-md border px-2.5 font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none"
            />
          </label>
          <div className="w-36">
            <CampoNumero etiqueta="Valor" prefijo="$" valor={valor} onChange={setValor} />
          </div>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-9"
            disabled={guardando}
          >
            <Plus className="size-3.5" strokeWidth={2} />
            Agregar / actualizar año
          </Button>
        </form>
        {error ? <Aviso tono="error">{error}</Aviso> : null}
      </div>
      <ConfirmDialog
        abierto={aEliminar !== null}
        titulo={`¿Quitar el SBU ${aEliminar?.anio ?? ""}?`}
        descripcion="Las liquidaciones ya guardadas no cambian."
        textoConfirmar="Quitar"
        destructivo
        onCancelar={() => setAEliminar(null)}
        onConfirmar={() => {
          const s = aEliminar
          setAEliminar(null)
          if (s) void ejecutar(() => eliminarSbu(s.anio))
        }}
      />
    </Tarjeta>
  )
}

function FilaSbu({
  sbu,
  guardando,
  onGuardar,
  onEliminar,
}: {
  sbu: SbuAnio
  guardando: boolean
  onGuardar: (valor: string) => Promise<boolean>
  onEliminar: () => void
}) {
  const [valor, setValor] = useState(String(sbu.valor))
  useEffect(() => setValor(String(sbu.valor)), [sbu.valor])

  function guardar() {
    const limpio = valor.trim()
    if (limpio === String(sbu.valor)) return
    if (!esMonto(limpio) || Number(limpio.replace(",", ".")) <= 0) {
      setValor(String(sbu.valor))
      return
    }
    void onGuardar(limpio)
  }

  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span className="w-14 font-mono text-[13px] font-bold">{sbu.anio}</span>
      <span className="relative w-36">
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[13px]">
          $
        </span>
        <input
          type="text"
          inputMode="decimal"
          value={valor}
          aria-label={`SBU ${sbu.anio}`}
          onChange={(e) => setValor(e.target.value)}
          onBlur={guardar}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur()
          }}
          className="border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 h-8 w-full rounded-md border pr-2.5 pl-6 font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none"
        />
      </span>
      <span className="text-muted-foreground min-w-0 flex-1 truncate text-[11px]">
        {sbu.actualizadoPor
          ? `${sbu.actualizadoPor} · ${fechaHora(sbu.actualizadoEn)}`
          : ""}
      </span>
      <button
        type="button"
        aria-label={`Quitar SBU ${sbu.anio}`}
        title="Quitar"
        disabled={guardando}
        onClick={onEliminar}
        className="border-border text-muted-foreground hover:bg-status-bloqueado-bg hover:text-status-bloqueado-fg flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors disabled:opacity-40"
      >
        <Trash2 className="size-3.5" />
      </button>
    </li>
  )
}

function NotariaPorProyecto({
  proyectos,
  porcentajeGeneral,
  onGuardado,
}: {
  proyectos: ProyectoNotaria[]
  porcentajeGeneral: number
  onGuardado: (c: ConfiguracionEscrituras) => void
}) {
  const [busqueda, setBusqueda] = useState("")
  const [guardando, setGuardando] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return q ? proyectos.filter((p) => p.nombre.toLowerCase().includes(q)) : proyectos
  }, [proyectos, busqueda])
  const configurados = proyectos.filter((p) => p.porcentajeNotaria !== null).length

  async function guardar(p: ProyectoNotaria, valor: string) {
    setGuardando(p.id)
    setError(null)
    try {
      onGuardado(
        await guardarNotariaProyecto(p.id, valor.trim() === "" ? null : valor.trim())
      )
    } catch (err) {
      setError(mensaje(err))
    } finally {
      setGuardando(null)
    }
  }

  return (
    <Tarjeta
      titulo="% de notaría por proyecto"
      descripcion={`Solo para los proyectos que no usan el ${porcentajeGeneral} % general. ${configurados} de ${proyectos.length} con un % propio; vacío = el general.`}
    >
      <div className="flex flex-col gap-3">
        <FilterSearchInput
          value={busqueda}
          onChange={setBusqueda}
          placeholder="Buscar proyecto…"
          className="w-full sm:w-64"
        />
        {error ? <Aviso tono="error">{error}</Aviso> : null}
        {visibles.length === 0 ? (
          <p className="text-muted-foreground text-[12.5px]">
            Sin proyectos que coincidan.
          </p>
        ) : (
          <ul className="border-border divide-border divide-y rounded-md border">
            {visibles.map((p) => (
              <FilaNotaria
                key={p.id}
                proyecto={p}
                porcentajeGeneral={porcentajeGeneral}
                guardando={guardando === p.id}
                onGuardar={(v) => void guardar(p, v)}
              />
            ))}
          </ul>
        )}
      </div>
    </Tarjeta>
  )
}

function FilaNotaria({
  proyecto,
  porcentajeGeneral,
  guardando,
  onGuardar,
}: {
  proyecto: ProyectoNotaria
  porcentajeGeneral: number
  guardando: boolean
  onGuardar: (valor: string) => void
}) {
  const [valor, setValor] = useState(texto(proyecto.porcentajeNotaria))
  useEffect(
    () => setValor(texto(proyecto.porcentajeNotaria)),
    [proyecto.porcentajeNotaria]
  )

  function guardar() {
    const limpio = valor.trim()
    if (limpio === texto(proyecto.porcentajeNotaria)) return
    if (limpio !== "" && (!esMonto(limpio) || Number(limpio.replace(",", ".")) > 100)) {
      setValor(texto(proyecto.porcentajeNotaria))
      return
    }
    onGuardar(limpio)
  }

  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
        {proyecto.nombre}
      </span>
      {guardando ? (
        <Loader2 className="text-muted-foreground size-3.5 animate-spin" />
      ) : null}
      <span className="relative w-36 shrink-0">
        <input
          type="text"
          inputMode="decimal"
          value={valor}
          placeholder={`General (${porcentajeGeneral} %)`}
          aria-label={`% de notaría de ${proyecto.nombre}`}
          onChange={(e) => setValor(e.target.value)}
          onBlur={guardar}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur()
          }}
          className="border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 placeholder:text-muted-foreground/70 h-8 w-full rounded-md border pr-7 pl-2.5 text-right font-mono text-[13px] focus-visible:ring-3 focus-visible:outline-none"
        />
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[13px]">
          %
        </span>
      </span>
    </li>
  )
}
