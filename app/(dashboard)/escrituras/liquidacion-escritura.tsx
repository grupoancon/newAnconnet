"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, Printer, Save } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { Spinner } from "@/components/shared/spinner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  EscriturasApiError,
  guardarLiquidacion,
  obtenerLiquidacion,
  type CalculoRegistrador,
  type Liquidacion,
  type ParametrosEscritura,
  type ReferenciaLiquidacion,
} from "@/lib/api/escrituras-api"
import { imprimirLiquidacion } from "@/lib/escrituras-liquidacion"
import { cn } from "@/lib/utils"

import { dinero, fechaHora } from "./escrituras-comun"

type Linea = { concepto: string; valor: string; observacion: string }

type Form = {
  para: string
  inmueble: string
  asunto: string
  fecha: string
  lineas: Linea[]
  anticipo: string
  observaciones: string
  titularCuenta: string
  cedulaCuenta: string
  bancoCuenta: string
  numeroCuenta: string
}

function aForm(l: Liquidacion): Form {
  return {
    para: l.para ?? "",
    inmueble: l.inmueble ?? "",
    asunto: l.asunto ?? "",
    fecha: l.fecha ?? "",
    lineas: l.lineas.map((x) => ({
      concepto: x.concepto,
      valor: x.valor === null ? "" : String(x.valor),
      observacion: x.observacion ?? "",
    })),
    anticipo: l.anticipo ? String(l.anticipo) : "",
    observaciones: l.observaciones ?? "",
    titularCuenta: l.titularCuenta ?? "",
    cedulaCuenta: l.cedulaCuenta ?? "",
    bancoCuenta: l.bancoCuenta ?? "",
    numeroCuenta: l.numeroCuenta ?? "",
  }
}

function aNumero(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".")
  if (limpio === "") return null
  const n = Number(limpio)
  return Number.isFinite(n) ? n : NaN
}

const redondear = (n: number) => Math.round(n * 100) / 100

// Igual que en el backend (consejoProvincialSugerido): porcentaje de la alcabala +
// valor base, según la configuración de escrituras.
function consejoSugerido(alcabala: string, p: ParametrosEscritura): number {
  const n = aNumero(alcabala)
  return redondear(
    ((n !== null && !Number.isNaN(n) ? n : 0) * p.porcentajeConsejo) / 100 + p.baseConsejo
  )
}

const pct = (n: number) => `${n.toLocaleString("es-EC")} %`

// Liquidación de gastos de escritura: rubros con su valor (minuta, honorarios y gastos
// administrativos vienen con su valor fijo), anticipo y saldo contra firma. Se guarda
// por escritura y se imprime con el formato de siempre.
export function LiquidacionEscritura({
  escrituraId,
  cuantia,
  puedeEditar,
}: {
  escrituraId: number
  // Cuantía de la escritura: la alcabala sugerida es el 1 %.
  cuantia: number
  puedeEditar: boolean
}) {
  const [liq, setLiq] = useState<Liquidacion | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    let vigente = true
    obtenerLiquidacion(escrituraId)
      .then((l) => {
        if (!vigente) return
        setLiq(l)
        setForm(aForm(l))
      })
      .catch(
        (err) =>
          vigente &&
          setErrorCarga(
            err instanceof EscriturasApiError ? err.message : "No se pudo cargar"
          )
      )
    return () => {
      vigente = false
    }
  }, [escrituraId])

  const totales = useMemo(() => {
    if (!form) return null
    const valores = form.lineas.map((l) => aNumero(l.valor))
    const anticipo = aNumero(form.anticipo)
    const invalido =
      valores.some((v) => v !== null && (Number.isNaN(v) || v < 0)) ||
      (anticipo !== null && (Number.isNaN(anticipo) || anticipo < 0))
    const total = redondear(valores.reduce<number>((a, v) => a + (v ?? 0), 0))
    const a = redondear(anticipo ?? 0)
    return { invalido, total, anticipo: a, saldo: redondear(total - a) }
  }, [form])

  if (errorCarga) {
    return (
      <EmptyState
        title="No se pudo cargar la liquidación"
        description={errorCarga}
        dashed
      />
    )
  }
  if (!form || !liq || !totales) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    )
  }

  const soloLectura = !puedeEditar
  const param = liq.referencia.parametros
  const alcabala =
    cuantia > 0 ? redondear((cuantia * param.porcentajeAlcabala) / 100) : null
  const cambiar = (c: Partial<Form>) => {
    setAviso(null)
    setForm((f) => (f ? { ...f, ...c } : f))
  }
  // Al cambiar la alcabala, el consejo provincial la sigue (10 % + $10) mientras no se
  // haya cambiado a mano, es decir, mientras siga vacío o en el valor sugerido.
  const cambiarLinea = (i: number, c: Partial<Linea>) => {
    const anterior = form.lineas[i]
    const lineas = form.lineas.map((l, j) => (j === i ? { ...l, ...c } : l))
    if (anterior.concepto === "Alcabala" && c.valor !== undefined) {
      const k = lineas.findIndex((l) => l.concepto === "Consejo provincial")
      if (k !== -1) {
        const actual = aNumero(lineas[k].valor)
        if (actual === null || actual === consejoSugerido(anterior.valor, param))
          lineas[k] = { ...lineas[k], valor: String(consejoSugerido(c.valor, param)) }
      }
    }
    cambiar({ lineas })
  }
  const alcabalaActual = form.lineas.find((l) => l.concepto === "Alcabala")?.valor ?? ""
  const consejo = consejoSugerido(alcabalaActual, param)
  // Derechos de notaría con la configuración vigente (null si falta el SBU o la
  // cuantía no cae en la tabla).
  const derechos = liq.referencia.notaria?.derechos ?? null
  const registrador = liq.referencia.registrador?.derechos ?? null

  async function guardar(): Promise<Liquidacion | null> {
    if (!form || totales?.invalido) {
      setError("Revisa los valores: deben ser números mayores o iguales a 0")
      return null
    }
    setGuardando(true)
    setError(null)
    try {
      const guardada = await guardarLiquidacion(escrituraId, {
        para: form.para.trim() || null,
        inmueble: form.inmueble.trim() || null,
        asunto: form.asunto.trim() || null,
        fecha: form.fecha || null,
        lineas: form.lineas.map((l) => ({
          concepto: l.concepto,
          valor: l.valor.trim() === "" ? null : l.valor.trim(),
          observacion: l.observacion.trim() || null,
        })),
        anticipo: form.anticipo.trim() || null,
        observaciones: form.observaciones.trim() || null,
        titularCuenta: form.titularCuenta.trim() || null,
        cedulaCuenta: form.cedulaCuenta.trim() || null,
        bancoCuenta: form.bancoCuenta.trim() || null,
        numeroCuenta: form.numeroCuenta.trim() || null,
      })
      setLiq(guardada)
      setForm(aForm(guardada))
      setAviso("Liquidación guardada")
      return guardada
    } catch (err) {
      setError(err instanceof EscriturasApiError ? err.message : "No se pudo guardar")
      return null
    } finally {
      setGuardando(false)
    }
  }

  async function imprimir() {
    // Quien puede editar imprime lo que está en pantalla (se guarda antes); quien solo
    // ve imprime la última versión guardada.
    const datos = puedeEditar ? await guardar() : liq
    if (datos && !imprimirLiquidacion(datos))
      setError(
        "El navegador bloqueó la ventana de impresión; permite las ventanas emergentes"
      )
  }

  return (
    <div className="flex flex-col gap-4 py-1">
      {!liq.guardada ? (
        <p className="bg-status-reservado-bg text-status-reservado-fg rounded-md px-3 py-2 text-xs font-semibold">
          Aún no se ha guardado. Los valores fijos, la alcabala y el consejo provincial
          vienen sugeridos según la configuración de escrituras; revisa los valores y
          completa los demás rubros y el anticipo.
        </p>
      ) : null}

      <Referencia
        vigente={liq.referencia}
        guardadaCon={liq.calculadoCon}
        cuantia={cuantia}
      />

      <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Campo etiqueta="Para">
          <Input
            value={form.para}
            readOnly={soloLectura}
            maxLength={200}
            onChange={(e) => cambiar({ para: e.target.value })}
            className="h-9 text-[13px]"
          />
        </Campo>
        <Campo etiqueta="Inmueble">
          <Input
            value={form.inmueble}
            readOnly={soloLectura}
            maxLength={200}
            onChange={(e) => cambiar({ inmueble: e.target.value })}
            className="h-9 text-[13px]"
          />
        </Campo>
        <Campo etiqueta="Asunto">
          <Input
            value={form.asunto}
            readOnly={soloLectura}
            maxLength={200}
            onChange={(e) => cambiar({ asunto: e.target.value })}
            className="h-9 text-[13px]"
          />
        </Campo>
        <Campo etiqueta="Fecha">
          <Input
            type="date"
            value={form.fecha}
            readOnly={soloLectura}
            onChange={(e) => cambiar({ fecha: e.target.value })}
            className="h-9 text-[13px]"
          />
        </Campo>
      </section>

      <section className="border-border overflow-hidden rounded-lg border">
        <div className="bg-muted/60 text-muted-foreground grid grid-cols-[minmax(0,1fr)_110px] gap-2 px-3 py-2 text-[10.5px] font-bold tracking-wider sm:grid-cols-[minmax(0,1fr)_110px_minmax(0,1fr)]">
          <span>DETALLE</span>
          <span className="text-right">VALOR</span>
          <span className="hidden sm:block">OBSERVACIÓN</span>
        </div>
        {form.lineas.map((l, i) => (
          <div
            key={i}
            className="border-border grid grid-cols-[minmax(0,1fr)_110px] items-center gap-2 border-t px-3 py-1.5 sm:grid-cols-[minmax(0,1fr)_110px_minmax(0,1fr)]"
          >
            <span className="flex min-w-0 flex-col">
              <span className="text-[12.5px] font-medium">{l.concepto}</span>
              {l.concepto === "Alcabala" && alcabala !== null ? (
                <span className="text-muted-foreground text-[11px]">
                  Sugerido ({pct(param.porcentajeAlcabala)} de la cuantía):{" "}
                  {dinero(alcabala)}
                  {puedeEditar && aNumero(l.valor) !== alcabala ? (
                    <button
                      type="button"
                      onClick={() => cambiarLinea(i, { valor: String(alcabala) })}
                      className="text-primary ml-1.5 font-semibold hover:underline"
                    >
                      Usar
                    </button>
                  ) : null}
                </span>
              ) : null}
              {l.concepto === "Consejo provincial" ? (
                <span className="text-muted-foreground text-[11px]">
                  Sugerido ({pct(param.porcentajeConsejo)} de la alcabala +{" "}
                  {dinero(param.baseConsejo)}): {dinero(consejo)}
                  {puedeEditar && aNumero(l.valor) !== consejo ? (
                    <button
                      type="button"
                      onClick={() => cambiarLinea(i, { valor: String(consejo) })}
                      className="text-primary ml-1.5 font-semibold hover:underline"
                    >
                      Usar
                    </button>
                  ) : null}
                </span>
              ) : null}
              {l.concepto === "Derechos de notaría" && derechos !== null ? (
                <span className="text-muted-foreground text-[11px]">
                  Calculado: {dinero(derechos)}
                  {puedeEditar && aNumero(l.valor) !== derechos ? (
                    <button
                      type="button"
                      onClick={() => cambiarLinea(i, { valor: String(derechos) })}
                      className="text-primary ml-1.5 font-semibold hover:underline"
                    >
                      Usar
                    </button>
                  ) : null}
                </span>
              ) : null}
              {l.concepto === "Derechos de registrador" && registrador !== null ? (
                <span className="text-muted-foreground text-[11px]">
                  Calculado: {dinero(registrador)}
                  {puedeEditar && aNumero(l.valor) !== registrador ? (
                    <button
                      type="button"
                      onClick={() => cambiarLinea(i, { valor: String(registrador) })}
                      className="text-primary ml-1.5 font-semibold hover:underline"
                    >
                      Usar
                    </button>
                  ) : null}
                </span>
              ) : null}
            </span>
            <span className="relative">
              <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[12px]">
                $
              </span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={l.valor}
                readOnly={soloLectura}
                aria-label={`Valor de ${l.concepto}`}
                onChange={(e) => cambiarLinea(i, { valor: e.target.value })}
                className="border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 h-8 w-full rounded-md border pr-2 pl-5 text-right font-mono text-[12.5px] focus-visible:ring-3 focus-visible:outline-none"
              />
            </span>
            <input
              type="text"
              value={l.observacion}
              readOnly={soloLectura}
              maxLength={300}
              placeholder="—"
              aria-label={`Observación de ${l.concepto}`}
              onChange={(e) => cambiarLinea(i, { observacion: e.target.value })}
              className="border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 col-span-2 h-8 w-full min-w-0 rounded-md border px-2 text-[12px] focus-visible:ring-3 focus-visible:outline-none sm:col-span-1"
            />
          </div>
        ))}
        <div className="bg-status-reservado-bg/40 border-border flex flex-col gap-1.5 border-t px-3 py-2.5">
          <Fila etiqueta="Total" sufijo="aproximado">
            <span className="font-mono font-bold">{dinero(totales.total)}</span>
          </Fila>
          <Fila etiqueta="Anticipo">
            <span className="relative w-[110px]">
              <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[12px]">
                $
              </span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={form.anticipo}
                readOnly={soloLectura}
                aria-label="Anticipo"
                onChange={(e) => cambiar({ anticipo: e.target.value })}
                className="border-input bg-card focus-visible:border-primary focus-visible:ring-primary/20 h-8 w-full rounded-md border pr-2 pl-5 text-right font-mono text-[12.5px] font-bold focus-visible:ring-3 focus-visible:outline-none"
              />
            </span>
          </Fila>
          <Fila etiqueta="Saldo contra firma de escritura">
            <span
              className={cn(
                "font-mono font-bold",
                totales.saldo < 0 && "text-status-bloqueado-fg"
              )}
            >
              {dinero(totales.saldo)}
            </span>
          </Fila>
        </div>
      </section>

      <Campo etiqueta="Observaciones">
        <Textarea
          value={form.observaciones}
          readOnly={soloLectura}
          maxLength={2000}
          rows={2}
          onChange={(e) => cambiar({ observaciones: e.target.value })}
          className="min-h-14 text-[13px]"
        />
      </Campo>

      <section className="flex flex-col gap-2">
        <h3 className="text-muted-foreground text-[11.5px] font-semibold">
          Cuenta para el depósito
        </h3>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Campo etiqueta="Titular de la cuenta">
            <Input
              value={form.titularCuenta}
              readOnly={soloLectura}
              maxLength={200}
              onChange={(e) => cambiar({ titularCuenta: e.target.value })}
              className="h-9 text-[13px]"
            />
          </Campo>
          <Campo etiqueta="# de cédula">
            <Input
              value={form.cedulaCuenta}
              readOnly={soloLectura}
              maxLength={20}
              inputMode="numeric"
              onChange={(e) => cambiar({ cedulaCuenta: e.target.value })}
              className="h-9 font-mono text-[13px]"
            />
          </Campo>
          <Campo etiqueta="Banco y tipo de cuenta">
            <Input
              value={form.bancoCuenta}
              readOnly={soloLectura}
              maxLength={100}
              placeholder="Ej. Banco Pichincha · Corriente"
              onChange={(e) => cambiar({ bancoCuenta: e.target.value })}
              className="h-9 text-[13px]"
            />
          </Campo>
          <Campo etiqueta="# de cuenta">
            <Input
              value={form.numeroCuenta}
              readOnly={soloLectura}
              maxLength={50}
              inputMode="numeric"
              onChange={(e) => cambiar({ numeroCuenta: e.target.value })}
              className="h-9 font-mono text-[13px]"
            />
          </Campo>
        </div>
      </section>

      {error ? (
        <p
          role="alert"
          className="bg-status-bloqueado-bg text-status-bloqueado-fg rounded-md px-3 py-2 text-xs font-semibold"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground min-w-0 flex-1 text-[11px]">
          {aviso ??
            (liq.actualizadoPor
              ? `Guardada por ${liq.actualizadoPor} · ${fechaHora(liq.actualizadoEn)}`
              : "")}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={guardando || (!puedeEditar && !liq.guardada)}
          onClick={() => void imprimir()}
        >
          <Printer className="size-3.5" strokeWidth={1.8} />
          Imprimir
        </Button>
        {puedeEditar ? (
          <Button
            type="button"
            size="sm"
            disabled={guardando}
            onClick={() => void guardar()}
          >
            {guardando ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" strokeWidth={1.8} />
            )}
            Guardar
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-[11px] font-semibold">{etiqueta}</span>
      {children}
    </label>
  )
}

function Fila({
  etiqueta,
  sufijo,
  children,
}: {
  etiqueta: string
  sufijo?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-2 text-[12.5px]">
      <span className="flex-1 font-bold uppercase">
        {etiqueta}
        {sufijo ? (
          <span className="text-muted-foreground ml-1.5 text-[11px] font-medium normal-case">
            ({sufijo})
          </span>
        ) : null}
      </span>
      {children}
    </div>
  )
}

// Cálculo de notaría con que se calcula (o se calculó) la liquidación:
//   subtotal = SBU × factor del rango de la cuantía (tabla de Escrituras → Configuración)
//   valor de notaría = subtotal × % (general o del proyecto); IVA = valor × %; total.
function Referencia({
  vigente,
  guardadaCon,
  cuantia,
}: {
  vigente: ReferenciaLiquidacion
  guardadaCon: ReferenciaLiquidacion | null
  cuantia: number
}) {
  // Las guardadas antes de existir este cálculo no lo traen: se muestra el vigente.
  const r =
    guardadaCon && guardadaCon.notaria?.derechos !== undefined ? guardadaCon : vigente
  const n = r.notaria ?? null
  const num = (f: number) => f.toLocaleString("es-EC", { maximumFractionDigits: 4 })
  const aviso = !r.sbu
    ? "Falta configurar el sueldo básico (SBU) en Escrituras → Configuración."
    : !n
      ? `La cuantía (${dinero(cuantia)}) no cae en ningún rango de la tabla de notaría.`
      : null

  return (
    <div className="border-border bg-muted/40 flex flex-col gap-1.5 rounded-md border px-3 py-2.5 text-[12px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">
          Cálculo de notaría{" "}
          <span className="text-muted-foreground font-normal">
            {r === guardadaCon ? "(con el que se guardó)" : "(vigente)"}
          </span>
        </span>
        <span className="text-muted-foreground">
          SBU{" "}
          <span className="text-foreground font-mono font-semibold">
            {r.sbu ? `${r.sbu.anio} · ${dinero(r.sbu.valor)}` : "sin configurar"}
          </span>
        </span>
      </div>
      {n && r.sbu && n.total !== undefined ? (
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
          <dt className="text-muted-foreground">
            Subtotal: SBU × {num(n.factor)}{" "}
            <span className="text-[11px]">
              (cuantía entre {dinero(n.desde)} y {dinero(n.hasta)})
            </span>
          </dt>
          <dd className="text-right font-mono">{dinero(n.subtotal)}</dd>
          <dt className="text-muted-foreground">
            Valor de notaría: subtotal × {num(n.porcentaje ?? 0)} %
            {r.notariaProyecto !== null ? (
              <span className="text-[11px]"> (% del proyecto)</span>
            ) : null}
          </dt>
          <dd className="text-right font-mono">{dinero(n.valor ?? 0)}</dd>
          <dt className="text-muted-foreground">IVA {num(n.porcentajeIva ?? 0)} %</dt>
          <dd className="text-right font-mono">{dinero(n.iva ?? 0)}</dd>
          <dt className="border-border border-t pt-0.5 font-semibold">Total notaría</dt>
          <dd className="border-border border-t pt-0.5 text-right font-mono font-semibold">
            {dinero(n.total)}
          </dd>
          {n.derechos !== undefined ? (
            <>
              <dt className="text-muted-foreground pt-1.5">
                Subtotal + IVA {num(n.porcentajeIva ?? 0)} % ({dinero(n.ivaSubtotal ?? 0)}
                )
              </dt>
              <dd className="pt-1.5 text-right font-mono">
                {dinero(n.subtotalConIva ?? 0)}
              </dd>
              <dt className="text-muted-foreground">
                Suma: subtotal + IVA + total notaría
              </dt>
              <dd className="text-right font-mono">{dinero(n.suma ?? 0)}</dd>
              <dt className="text-muted-foreground">Valor fijo</dt>
              <dd className="text-right font-mono">+ {dinero(n.cargoFijo ?? 0)}</dd>
              <dt className="border-foreground/30 border-t pt-0.5 font-bold">
                Derechos de notaría
              </dt>
              <dd className="border-foreground/30 border-t pt-0.5 text-right font-mono font-bold">
                {dinero(n.derechos)}
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {aviso ? (
        <span className="text-status-reservado-fg text-[11.5px] font-semibold">
          {aviso}
        </span>
      ) : null}
      <CalculoRegistradorDetalle
        calculo={
          (guardadaCon && guardadaCon.registrador !== undefined ? guardadaCon : vigente)
            .registrador ?? null
        }
      />
    </div>
  )
}

// cuantía × % + valor base + valor adicional = derechos de registrador.
function CalculoRegistradorDetalle({ calculo }: { calculo: CalculoRegistrador | null }) {
  if (!calculo) return null
  const num = (f: number) => f.toLocaleString("es-EC", { maximumFractionDigits: 4 })
  return (
    <div className="border-border mt-1 flex flex-col gap-1 border-t pt-2">
      <span className="font-semibold">Cálculo de registrador</span>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
        <dt className="text-muted-foreground">Cuantía × {num(calculo.porcentaje)} %</dt>
        <dd className="text-right font-mono">{dinero(calculo.subtotal)}</dd>
        <dt className="text-muted-foreground">Valor base</dt>
        <dd className="text-right font-mono">+ {dinero(calculo.base)}</dd>
        <dt className="text-muted-foreground">Valor adicional</dt>
        <dd className="text-right font-mono">+ {dinero(calculo.adicional)}</dd>
        <dt className="border-foreground/30 border-t pt-0.5 font-bold">
          Derechos de registrador
        </dt>
        <dd className="border-foreground/30 border-t pt-0.5 text-right font-mono font-bold">
          {dinero(calculo.derechos)}
        </dd>
      </dl>
    </div>
  )
}
