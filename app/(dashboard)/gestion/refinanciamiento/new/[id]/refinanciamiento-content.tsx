"use client"

import {
  CREDITO_DIRECTO_SIN_INTERES,
  avisoSinInteres,
  errorSinInteres,
  esTipoContado,
  tiposFinanciamientoParaProyecto,
} from "@/lib/tipos-financiamiento"
import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "@/lib/navigation"
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react"

import { Can, useCan } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { SelectField, StaticField } from "@/components/shared/select-field"
import {
  FORMAS_PAGO_ENTRADA,
  OFRECIMIENTOS_FINANCIAMIENTO,
  TIPOS_FINANCIAMIENTO,
} from "@/components/shared/select-options"
import { MultiSelectField } from "@/components/shared/multi-select-field"
import { Spinner } from "@/components/shared/spinner"
import { TextField } from "@/components/shared/text-field"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  InventarioApiError,
  obtenerLote,
  type ComponenteAlicuota,
  type LoteInventario,
} from "@/lib/api/inventario-api"
import {
  abonoInicialDeTabla,
  filasAbonoInicialDeTabla,
  motivoPromocionNoAplica,
  partesCondicionesPromocion,
  primerAbonoInicialDeTabla,
  primerAbonoInicialRepartido,
  textoSinRepartir,
  promocionesAnulanDescuentoTipo,
} from "@/lib/promociones"
import { cn } from "@/lib/utils"
import {
  VentasApiError,
  actualizarCuotaRefinanciamiento,
  crearRefinanciamiento,
  listarPromocionesActivas,
  obtenerRefinanciamientoActivo,
  obtenerProceso,
  regenerarRefinanciamiento,
  type CuotaAmortizacion,
  type EntradaPagoInput,
  type RefinanciamientoBackend,
  type ProcesoBackend,
  type PromocionBackend,
} from "@/lib/api/ventas-api"
import { PromocionesSheet } from "./promociones-sheet"

// Solo Refinanciamiento tiene este tipo adicional — no se agrega a
// TIPOS_FINANCIAMIENTO (components/shared/select-options.ts) porque ese selector es
// compartido con financiamiento-content.tsx, y Financiamiento no lo ofrece. Ver
// esBiessLike más abajo: "Crédito BIESS (Sin Interés)" sigue exactamente las mismas
// reglas que "Crédito BIESS" (misma estructura de tabla, mismo 3% de descuento) —
// solo cambia el nombre que ve el asesor.
const TIPOS_REFINANCIAMIENTO = [...TIPOS_FINANCIAMIENTO, "Crédito BIESS (Sin Interés)"]

// Tasa fija de la empresa — mismo valor que TASA_INTERES_ANUAL_FIJA en
// anconAPI/apps/intranet/financiamiento/amortizacion.util.ts (compartido con
// Financiamiento). A diferencia de Financiamiento, acá el asesor SÍ puede ajustar la
// tasa por refinanciamiento (ver el campo "Tasa de interés anual" más abajo) — esta
// constante es solo el valor por defecto que trae el campo, y el fallback si se deja
// vacío o en 0; el backend aplica el mismo fallback (ver RefinanciamientoService).
const TASA_INTERES_ANUAL_FIJA = 10.6

// "Contado" siempre lleva este descuento fijo sobre el valor del lote — no es
// editable, debe coincidir con DESCUENTO_CONTADO_PORCENTAJE en
// anconAPI/apps/intranet/refinanciamiento/refinanciamiento.service.ts (que es quien
// realmente lo calcula y guarda; esto solo es para mostrarlo en vivo aquí).
const DESCUENTO_CONTADO_PORCENTAJE = 0.05

// "Crédito BIESS" tiene su propio descuento fijo, más bajo que el de "Contado" — 3%
// en vez de 5%, mismo criterio de "no editable, solo se muestra en vivo aquí".
const DESCUENTO_BIESS_PORCENTAJE = 0.03

// "Crédito BIESS" no genera cronograma, así que no tiene dónde cobrar la escritura
// como las últimas 6 cuotas de Crédito directo — se cobra de una sola vez, sumada a
// su fila de cierre ("Desembolso BIESS"), con este monto fijo, sin importar la
// escritura configurada en el proyecto. "Contado" también cobra su escritura de una
// sola vez en su fila de cierre ("Pago total"), pero usa directamente la escritura
// configurada en el proyecto (ver escrituraProyecto/calcularFilasEntradaGeneradas),
// no este fijo.
const ESCRITURA_CONTADO = 250

// Fila fija de la tabla de entrada que sale del campo "Abono capital" (ver
// filaAbonoCapital) — mismo nombre que usa el backend (conFilaAbonoCapital).
const FORMA_PAGO_ABONO_CAPITAL = "Abono capital"

// "Crédito BIESS (Sin Interés)" — solo existe en Refinanciamiento, no en
// Financiamiento (ver TIPOS_REFINANCIAMIENTO más abajo) — es exactamente igual que
// "Crédito BIESS" en todas sus reglas (misma estructura de tabla, mismo 3% de
// descuento, misma fila de cierre "Desembolso BIESS"); la única diferencia es el
// nombre/producto bancario que ve el asesor. Esta función centraliza esa
// equivalencia — todo el resto del código que antes comparaba contra
// `tipo === "Crédito BIESS"` ahora llama a esta función, así ambos tipos siempre se
// tratan igual sin tener que tocar cada comparación por separado.
function esBiessLike(tipo: string): boolean {
  return tipo === "Crédito BIESS" || tipo === "Crédito BIESS (Sin Interés)"
}

// "Crédito BIESS" usa la misma estructura de tabla que "Contado" (abono inicial +
// hasta 12 cuotas + una fila de cierre), pero con reglas propias: 3% de descuento en
// vez de 5%, y su fila de cierre no es un remanente calculado ("Pago total") sino el
// valor y la fecha de desembolso que fija el asesor ("Desembolso BIESS") — el
// remanente para completar el total a financiar lo absorben las cuotas, no esa fila.
// Ver etiquetaFilaCierre/filaCierreFija más abajo para el detalle de cada tipo.
function esContadoLike(tipo: string): boolean {
  return esTipoContado(tipo) || esBiessLike(tipo)
}

// Etiqueta de la fila que cierra la tabla de cada tipo — null si ese tipo no tiene
// fila de cierre (Crédito directo/Mixto, que siguen con cronograma).
function etiquetaFilaCierre(tipo: string): string | null {
  if (esTipoContado(tipo)) return "Pago total"
  if (esBiessLike(tipo)) return "Desembolso BIESS"
  return null
}

// "Mixto" es igual a "Crédito directo" (cronograma con interés, N.º de meses, cuota
// sugerida) salvo que también lleva un desembolso BIESS fijo — no como fila de cierre
// que reemplaza el remanente (eso es "Crédito BIESS", ver esContadoLike), sino como
// una fila EXTRA que se suma a la tabla de entrada de siempre y resta del total a
// financiar como cualquier otra entrada — el cronograma financia lo que sobra.
function usaDesembolsoBiess(tipo: string): boolean {
  return esBiessLike(tipo) || tipo === "Mixto"
}

// "Mixto" pide valor y fecha de desembolso (CONFIGURACIÓN DE FINANCIAMIENTO) pero ya
// no lo pone en la tabla de entrada: va como última fila del cronograma, con su
// interés y la escritura fija de Mixto (lo arma el backend,
// agregarDesembolsoAlCronograma). Solo Crédito BIESS lo lleva en la tabla de entrada.
function desembolsoEnEntradas(tipo: string): boolean {
  return usaDesembolsoBiess(tipo) && tipo !== "Mixto"
}

// "Mixto": escritura fija, cobrada completa en la fila del desembolso BIESS.
const ESCRITURA_MIXTO = 250

function filaDesembolsoDe<T extends { desembolso?: boolean }>(
  detalle: T[] | null | undefined
): T | null {
  return detalle?.find((c) => c.desembolso) ?? null
}

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100
}

// Compara dos montos escritos como texto por su valor numérico (al centavo), no por
// el texto exacto: "100.1" y "100.10" son el mismo monto. Sin esto, el efecto que
// sincroniza los campos del generador con la tabla pisaba lo que el asesor estaba
// escribiendo en cada tecla.
// Aviso del botón "Regenerar entradas"/"Regenerar tabla" cuando la tabla ya no
// coincide con el N.º de cuotas o el abono inicial (ver entradasDesactualizadas).
const AVISO_REGENERAR =
  "Cambiaste el N.º de cuotas o el abono inicial: dale a Regenerar para actualizar la tabla."

function mismoMonto(a: string, b: string): boolean {
  if (a.trim() === "" || b.trim() === "") return a.trim() === b.trim()
  return Math.abs(Number(a) - Number(b)) < 0.005
}

// Componente de alícuota tal como vive en una fila editable de la tabla — mismo
// concepto que ComponenteAlicuota (inventario-api.ts), pero con `valor` en texto para
// que el input pueda quedar vacío mientras se edita. `fechaInicio` viaja junto (no se
// edita acá, viene del proyecto) para poder mandarla tal cual al guardar.
type ComponenteAlicuotaFila = {
  nombre: string
  valor: string
  fechaInicio: string | null
}

// Valor inicial de la alícuota de una fila nueva — en la TABLA DE ENTRADA (a
// diferencia del cronograma, que sí muestra una columna por componente) siempre se
// ve como un solo monto: la suma de los componentes configurados en el proyecto del
// lote (uno o varios, ver ProyectoAlicuotaComponente en el backend), ya con la fecha
// de inicio de cada componente aplicada (ej. "parques comunales" recién arranca el
// 2027-06-01 — para una fila anterior a esa fecha, ese componente aporta $0 a la
// suma). Siempre devuelve un solo elemento, con nombre genérico "Alicuota".
function alicuotasIniciales(
  componentes: ComponenteAlicuota[],
  fechaFila: string
): ComponenteAlicuotaFila[] {
  if (componentes.length === 0) return []
  const suma = componentes.reduce((acc, c) => {
    const aplica = !c.fechaInicio || fechaFila >= c.fechaInicio
    return acc + (aplica ? c.valor : 0)
  }, 0)
  return [{ nombre: "Alicuota", valor: suma ? suma.toFixed(2) : "", fechaInicio: null }]
}

// Una fila de la tabla de entrada (abono inicial + cuotas de entrada, sin interés) —
// reemplaza el campo suelto "Entrada": para Crédito directo la suma tiene que calzar
// con el 5% del valor del lote (se valida también en el backend).
type FilaEntradaTabla = {
  formaPago: string
  fechaPago: string
  abonoLote: string
  // Uno o varios componentes con nombre propio (ver ComponenteAlicuotaFila) — la
  // mayoría de los proyectos tienen uno solo, algunos (ej. Perla Verde) varios.
  alicuotas: ComponenteAlicuotaFila[]
  // Solo Contado/Crédito BIESS: los $250 fijos de escritura, cargados en la fila
  // "Pago total" — cargo aparte igual que alicuotas, no se suma a "abono lote" (ese
  // sigue sumando exacto el total a financiar, sin la escritura).
  escritura: string
  observaciones: string
  // true si el asesor escribió este monto a mano — al reajustar otras filas
  // "Entrada" para conservar el total, las filas fijadas así no se tocan.
  montoEditado?: boolean
}

// Cuota base (capital + interés) de la amortización francesa estándar — misma
// fórmula que calcularCuotaBase en el backend.
function calcularCuotaMensualSugerida(
  totalFinanciar: number,
  meses: number,
  tasaAnual: number,
  // "Mixto": desembolso BIESS pendiente — paga interés cada mes, así que la cuota
  // suma ese interés (mismo criterio que calcularCuotaBase en el backend).
  saldoDiferido = 0
): number | null {
  if (!meses || meses <= 0 || !totalFinanciar || totalFinanciar <= 0) return null
  const tasaMensual = tasaAnual / 100 / 12
  // Sin interés (tasa 0): la fórmula francesa da 0/0 — la cuota es el saldo
  // repartido en partes iguales (mismo criterio que calcularCuotaBase en el backend).
  if (tasaMensual === 0) return totalFinanciar / meses
  const factor = Math.pow(1 + tasaMensual, -meses)
  return (totalFinanciar * tasaMensual) / (1 - factor) + saldoDiferido * tasaMensual
}

function formatearMoneda(valor: string | number | null | undefined): string {
  const numero = typeof valor === "string" ? parseFloat(valor) : valor
  if (numero == null || isNaN(numero)) return "—"
  return new Intl.NumberFormat("es-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numero)
}

function formatearFecha(fecha: string | null | undefined): string {
  if (!fecha) return "—"
  const [anio, mes, dia] = fecha.slice(0, 10).split("-")
  return `${dia}/${mes}/${anio}`
}

function formatearMetraje(valor: string | number | null | undefined): string {
  const numero = typeof valor === "string" ? parseFloat(valor) : valor
  if (numero == null || isNaN(numero)) return "—"
  return `${new Intl.NumberFormat("es-US", { maximumFractionDigits: 2 }).format(numero)} m²`
}

// La fecha de inicio de refinanciamiento solo puede caer el día 5 o el día 20, y solo
// desde el mes actual en adelante (no meses ya pasados) — se elige con
// CalendarioFechaInicioRefinanciamiento más abajo, un calendario visual propio (no un
// <input type="date"> nativo, que no permite restringir a días específicos del mes).
const MESES_NOMBRES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
]

function formatearAnioMes(anio: number, mesIndex: number): string {
  return `${anio}-${String(mesIndex + 1).padStart(2, "0")}`
}

const DIAS_SEMANA = ["D", "L", "M", "M", "J", "V", "S"]
// Hasta 36 meses adelante — mismo horizonte que tenía el select de mes anterior.
const MESES_ADELANTE_CALENDARIO = 36

// Calendario visual (no un <input type="date"> nativo, que no permite restringir a
// días específicos del mes) — no deja navegar a un mes anterior al actual y qué días
// se pueden elegir lo decide "esDiaElegible" (cada calendario que lo usa trae su
// propia regla). Usa getUTCDay/getUTCDate (como calcularFechaEntrada) para que la
// cuadrícula no se corra de día según la zona horaria del navegador.
function CalendarioFecha({
  value,
  onSelect,
  esDiaElegible,
  textoAyuda,
}: {
  value: string
  onSelect: (fecha: string) => void
  esDiaElegible: (dia: number) => boolean
  textoAyuda?: string
}) {
  const hoy = new Date()
  const mesMinimo = formatearAnioMes(hoy.getFullYear(), hoy.getMonth())
  const mesMaximo = (() => {
    const fecha = new Date(
      hoy.getFullYear(),
      hoy.getMonth() + MESES_ADELANTE_CALENDARIO - 1,
      1
    )
    return formatearAnioMes(fecha.getFullYear(), fecha.getMonth())
  })()

  const [mesMostrado, setMesMostrado] = useState(value ? value.slice(0, 7) : mesMinimo)

  // Si la fecha seleccionada cambia desde afuera (ej. se carga un refinanciamiento
  // guardado), el calendario salta solo al mes correspondiente.
  useEffect(() => {
    if (value) setMesMostrado(value.slice(0, 7))
  }, [value])

  const [anioTexto, mesTexto] = mesMostrado.split("-")
  const anio = Number(anioTexto)
  const mesIndice = Number(mesTexto) - 1
  const primerDiaSemana = new Date(Date.UTC(anio, mesIndice, 1)).getUTCDay()
  const diasEnMes = new Date(Date.UTC(anio, mesIndice + 1, 0)).getUTCDate()

  function irAMesAdyacente(delta: number) {
    const fecha = new Date(anio, mesIndice + delta, 1)
    const nuevoMes = formatearAnioMes(fecha.getFullYear(), fecha.getMonth())
    if (nuevoMes < mesMinimo || nuevoMes > mesMaximo) return
    setMesMostrado(nuevoMes)
  }

  return (
    <div className="flex w-64 flex-col p-4.5">
      <div className="mb-3.5 flex items-center justify-between">
        <div className="text-sm font-bold">
          {MESES_NOMBRES[mesIndice]} {anio}
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={mesMostrado <= mesMinimo}
            onClick={() => irAMesAdyacente(-1)}
            className="border-border flex size-[26px] items-center justify-center rounded-md border disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Mes anterior"
          >
            <ChevronLeft className="text-muted-foreground size-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            disabled={mesMostrado >= mesMaximo}
            onClick={() => irAMesAdyacente(1)}
            className="border-border flex size-[26px] items-center justify-center rounded-md border disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Mes siguiente"
          >
            <ChevronRight className="text-muted-foreground size-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>
      <div className="text-muted-foreground mb-1.5 grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold">
        {DIAS_SEMANA.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="text-foreground grid grid-cols-7 gap-1 text-center text-xs">
        {Array.from({ length: primerDiaSemana }).map((_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: diasEnMes }, (_, i) => i + 1).map((dia) => {
          const fechaDelDia = `${mesMostrado}-${String(dia).padStart(2, "0")}`
          const esElegible = esDiaElegible(dia)
          const esPasado = mesMostrado === mesMinimo && dia < hoy.getDate()
          const esSeleccionado = value === fechaDelDia

          if (!esElegible) {
            return (
              <span
                key={dia}
                className="text-muted-foreground/40 flex items-center justify-center py-1.5"
              >
                {dia}
              </span>
            )
          }
          return (
            <button
              key={dia}
              type="button"
              disabled={esPasado}
              onClick={() => onSelect(fechaDelDia)}
              className="relative flex items-center justify-center py-1.5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span
                className={cn(
                  "flex size-[26px] items-center justify-center rounded-full font-bold transition-colors",
                  esSeleccionado
                    ? "bg-brand-gradient text-white"
                    : "border-primary text-primary hover:bg-muted border"
                )}
              >
                {dia}
              </span>
            </button>
          )
        })}
      </div>
      {textoAyuda && <p className="text-muted-foreground mt-3 text-xs">{textoAyuda}</p>}
    </div>
  )
}

function CalendarioFechaInicioRefinanciamiento({
  value,
  onSelect,
}: {
  value: string
  onSelect: (fecha: string) => void
}) {
  return (
    <CalendarioFecha
      value={value}
      onSelect={onSelect}
      esDiaElegible={(dia) => dia === 5 || dia === 20}
      textoAyuda="Solo se puede iniciar el refinanciamiento el día 5 o el día 20."
    />
  )
}

// Filas "Cuota" (las "Entrada" de Contado/Crédito BIESS): solo el día 5 o el 20, igual
// que la fecha de inicio de refinanciamiento.
function CalendarioFechaCuota({
  value,
  onSelect,
}: {
  value: string
  onSelect: (fecha: string) => void
}) {
  return (
    <CalendarioFecha
      value={value}
      onSelect={onSelect}
      esDiaElegible={(dia) => dia === 5 || dia === 20}
      textoAyuda="Las cuotas solo se pueden pagar el día 5 o el día 20."
    />
  )
}

// "Crédito BIESS": la fecha de desembolso la fija el banco, cualquier día desde hoy —
// a diferencia de la fecha de inicio de refinanciamiento, no está restringida al 5/20.
function CalendarioFechaDesembolso({
  value,
  onSelect,
}: {
  value: string
  onSelect: (fecha: string) => void
}) {
  return <CalendarioFecha value={value} onSelect={onSelect} esDiaElegible={() => true} />
}

// Arma las filas de la tabla de entrada (abono inicial + N cuotas repartidas en
// partes iguales, + fila de cierre si el tipo tiene una) a partir de los 3 campos
// generadores — usada tanto por el botón "Regenerar entradas" (con validación y
// toasts) como por el auto-generado silencioso en cuanto esos 3 campos quedan
// completos.
function calcularFilasEntradaGeneradas(
  abonoInicial: number,
  // Monto a repartir entre las cuotas — para Crédito BIESS el llamador ya lo pasa SIN
  // el valor de desembolso (ver valorEntradaTotalEfectivo más abajo), porque esa fila
  // no participa del reparto, es fija.
  valorEntradaTotal: number,
  numero: number,
  fechaInicioRefinanciamiento: string,
  componentesAlicuotaProyecto: ComponenteAlicuota[],
  // Fila de cierre, si el tipo tiene una: "Contado" pasa solo la etiqueta ("Pago
  // total") y esa fila sale de las mismas "numero" cuotas (la última se relabela y
  // absorbe el residuo del reparto). "Crédito BIESS" pasa además "fijo" (el valor y
  // la fecha de desembolso que fijó el asesor): esa fila se agrega APARTE de las
  // "numero" cuotas, con su propio monto/fecha, sin participar del reparto.
  filaCierre: { etiqueta: string; fijo?: { monto: number; fecha: string } } | null = null,
  // Solo se usa en la fila de cierre de "Contado" ("Pago total", el branch sin
  // `filaCierre.fijo` más abajo) — la de "Crédito BIESS" sigue con el fijo
  // ESCRITURA_CONTADO. Ver escrituraProyecto donde se llama a esta función.
  escrituraCierreContado: number = ESCRITURA_CONTADO
) {
  const fechaAbonoInicial = new Date().toISOString().slice(0, 10)
  // Sin abono inicial (campo vacío o 0) no se agrega la fila "Abono inicial".
  const filasAbonoInicial = () => (abonoInicial > 0 ? [abonoInicialFila] : [])
  const abonoInicialFila = {
    // El abono inicial tiene fecha libre (la del día en que se hace, hoy) — no
    // sigue la fecha de inicio de refinanciamiento, esa solo aplica a las cuotas.
    formaPago: "Abono inicial",
    fechaPago: fechaAbonoInicial,
    abonoLote: abonoInicial.toFixed(2),
    alicuotas: alicuotasIniciales(componentesAlicuotaProyecto, fechaAbonoInicial).map(
      (c) => ({
        ...c,
        valor: "",
      })
    ),
    escritura: "",
    observaciones: "",
  }

  // "Crédito BIESS": la fila de cierre ya trae su monto/fecha fijos — se agrega
  // aparte, y las "numero" cuotas se reparten solo entre ellas el remanente.
  if (filaCierre?.fijo) {
    const numeroCuotas = Math.max(0, numero - 1)
    const valorPorEntrada =
      numeroCuotas > 0 ? Math.round((valorEntradaTotal / numeroCuotas) * 100) / 100 : 0
    const cuotas = Array.from({ length: numeroCuotas }, (_, indice) => {
      const esUltima = indice === numeroCuotas - 1
      // La última cuota absorbe el residuo de redondeo para que la suma calce exacto
      // con el valor a repartir.
      const monto = esUltima
        ? Math.round((valorEntradaTotal - valorPorEntrada * (numeroCuotas - 1)) * 100) /
          100
        : valorPorEntrada
      const fechaPago = calcularFechaEntrada(fechaInicioRefinanciamiento, indice)
      return {
        formaPago: "Entrada",
        fechaPago,
        abonoLote: monto.toFixed(2),
        alicuotas: alicuotasIniciales(componentesAlicuotaProyecto, fechaPago),
        escritura: "",
        observaciones: "",
      }
    })
    return [
      ...filasAbonoInicial(),
      ...cuotas,
      {
        formaPago: filaCierre.etiqueta,
        fechaPago: filaCierre.fijo.fecha,
        abonoLote: filaCierre.fijo.monto.toFixed(2),
        alicuotas: alicuotasIniciales(componentesAlicuotaProyecto, filaCierre.fijo.fecha),
        // Este branch (filaCierre.fijo) es exclusivo de "Crédito BIESS" — su
        // escritura sigue siendo el monto fijo ESCRITURA_CONTADO.
        escritura: ESCRITURA_CONTADO.toFixed(2),
        observaciones: "",
      },
    ]
  }

  // Crédito directo (sin fila de cierre) o "Contado" ("Pago total" = la última de las
  // "numero" cuotas, relabeled, absorbiendo el residuo del reparto).
  const valorPorEntrada =
    numero > 0 ? Math.round((valorEntradaTotal / numero) * 100) / 100 : 0
  const cuotas = Array.from({ length: numero }, (_, indice) => {
    const esUltima = indice === numero - 1
    const esCierre = esUltima && filaCierre != null
    // La última cuota absorbe el residuo de redondeo para que la suma calce exacto
    // con el valor de entrada total.
    const monto = esUltima
      ? Math.round((valorEntradaTotal - valorPorEntrada * (numero - 1)) * 100) / 100
      : valorPorEntrada
    const fechaPago = calcularFechaEntrada(fechaInicioRefinanciamiento, indice)
    return {
      formaPago: esCierre ? filaCierre!.etiqueta : "Entrada",
      fechaPago,
      abonoLote: monto.toFixed(2),
      alicuotas: alicuotasIniciales(componentesAlicuotaProyecto, fechaPago),
      // Este branch (sin filaCierre.fijo) es exclusivo de "Contado" cuando hay fila
      // de cierre — su escritura es la configurada en el proyecto (escrituraCierreContado),
      // no un fijo. Queda editable a mano después de inicializarse acá (ver el
      // comentario en el useEffect que recalcula "abono lote" para esta misma fila).
      escritura: esCierre ? escrituraCierreContado.toFixed(2) : "",
      observaciones: "",
    }
  })
  return [...filasAbonoInicial(), ...cuotas]
}

// Fecha de la N-ésima fila "Entrada" (0-indexed): la primera cae exacto en
// fechaInicio, cada una siguiente un mes después, mismo día. Usa getters/setters UTC
// (no locales) porque fechaInicio es un string "YYYY-MM-DD" — new Date(str) lo
// interpreta como medianoche UTC, y getMonth()/setMonth() (hora local) podrían correr
// el día según la zona horaria del navegador.
function calcularFechaEntrada(fechaInicio: string, indiceEntrada: number): string {
  const fecha = new Date(fechaInicio)
  fecha.setUTCMonth(fecha.getUTCMonth() + indiceEntrada)
  return fecha.toISOString().slice(0, 10)
}

// Próximo día 5 o 20 disponible desde hoy (nunca en el pasado).
function calcularFechaInicioPorDefecto(): string {
  const hoy = new Date()
  const anio = hoy.getFullYear()
  const mes = hoy.getMonth()
  const dia = hoy.getDate()
  if (dia <= 5) return `${formatearAnioMes(anio, mes)}-05`
  if (dia <= 20) return `${formatearAnioMes(anio, mes)}-20`
  const siguiente = new Date(anio, mes + 1, 1)
  return `${formatearAnioMes(siguiente.getFullYear(), siguiente.getMonth())}-05`
}

// Fecha de hoy — default de "Fecha de desembolso" ("Crédito BIESS"): a diferencia de
// la fecha de inicio de refinanciamiento, cualquier día sirve, así que hoy es válido.
function calcularFechaDesembolsoPorDefecto(): string {
  return new Date().toISOString().slice(0, 10)
}

export function RefinanciamientoContent({ id }: { id: string }) {
  const router = useRouter()
  const toast = useToast()
  const searchParams = useSearchParams()
  // ?nuevo=1 — viene del botón "Nuevo refinanciamiento" del historial (ver
  // historial-content.tsx): fuerza arrancar en blanco aunque el proceso tenga un
  // refinanciamiento activo en borrador (nunca se confirmó, así que se puede
  // abandonar sin aprobarlo ni terminarlo — ver mismo criterio en
  // RefinanciamientoService.crearRefinanciamiento, que solo bloquea con "ingresado").
  const forzarNuevo = searchParams.get("nuevo") === "1"
  const idNumero = Number(id)
  // Esta misma pantalla sirve tanto para crear el refinanciamiento por primera vez
  // ("refinanciamiento:crear", ya alcanza) como para volver a tocar uno que ya existe
  // ("refinanciamiento:editar" — permiso aparte, ver refinanciamiento.controller.ts). Cuál
  // de los dos aplica depende de si el proceso ya tiene refinanciamiento o no, así que se
  // decide más abajo una vez que carga `refinanciamiento` (ver puedeUsarPantalla).
  const puedeCrear = useCan("refinanciamiento:crear")
  const puedeEditarExistente = useCan("refinanciamiento:editar")

  const [proceso, setProceso] = useState<ProcesoBackend | null>(null)
  const [loteInfo, setLoteInfo] = useState<LoteInventario | null>(null)
  const [refinanciamiento, setRefinanciamiento] =
    useState<RefinanciamientoBackend | null>(null)
  const [promocionesActivas, setPromocionesActivas] = useState<PromocionBackend[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [generando, setGenerando] = useState(false)

  const [financType, setFinancType] = useState("Crédito directo")
  // A diferencia de Financiamiento (tasa siempre fija), acá el asesor puede ajustar la
  // tasa anual de interés — arranca en la tasa fija de la empresa, editable (0 = sin interés). Vacío
  // se interpreta como "usar la tasa fija" (mismo fallback que aplica el backend).
  const [tasaInteres, setTasaInteres] = useState(String(TASA_INTERES_ANUAL_FIJA))
  // Los tres ajustes propios de refinanciamiento sobre el valor del lote — se digitan
  // a mano, sin cálculo automático. "Realizado" puede incluir cualquier concepto ya
  // pagado (interés, extras, capital); "capital" es específicamente la porción que fue
  // solo a capital — ambos restan igual del valor del lote antes del resto del cálculo
  // (promociones, descuento por tipo, tabla de entrada). "Adicionales" suma. Ver
  // valorLoteNumero más abajo, donde se aplican los tres sobre el PVP bruto del lote.
  const [abonoRealizado, setAbonoRealizado] = useState("")
  const [abonoCapital, setAbonoCapital] = useState("")
  // El abono capital va como su propia fila ("Abono capital") en la tabla de entrada
  // — no se guarda en entradasTabla (las regeneraciones de esa tabla la pisarían),
  // se arma aparte en filaAbonoCapital. Esta es su fecha (hoy, o la guardada).
  const [fechaAbonoCapital, setFechaAbonoCapital] = useState(() =>
    new Date().toISOString().slice(0, 10)
  )
  const [observacionesAbonoCapital, setObservacionesAbonoCapital] = useState("")
  // Alícuota opcional de la fila "Abono capital" — por defecto $0, el asesor la
  // escribe si quiere cobrarla junto con el abono.
  const [alicuotaAbonoCapital, setAlicuotaAbonoCapital] = useState("")
  const [adicionales, setAdicionales] = useState("")
  const [discount, setDiscount] = useState("")
  // Solo "Mixto": a diferencia de Contado/Crédito BIESS, el 3% no es obligatorio —
  // el asesor decide si aplica o no. Si está desmarcado, "discount" queda en "" igual
  // que en Crédito directo (ver el useEffect de descuento fijo más abajo).
  const [aplicarDescuentoMixto, setAplicarDescuentoMixto] = useState(false)
  const [extraDiscount, setExtraDiscount] = useState("")
  const [meses, setMeses] = useState("48")
  // Fecha desde la que arrancan las fechas de pago: primero la tabla de entrada,
  // luego el cronograma continúa justo después de la última fila de esa tabla. Solo
  // puede caer el día 5 o 20, desde el mes actual en adelante.
  const [fechaInicioRefinanciamiento, setFechaInicioRefinanciamiento] = useState(
    calcularFechaInicioPorDefecto()
  )
  // Cuota fija que el asesor quiere pagar cada mes (capital + interés = "abono
  // lote") — si se define, reemplaza la cuota calculada por la fórmula estándar; la
  // última cuota siempre ajusta para saldar el préstamo, así que no tiene por qué
  // coincidir con este valor.
  const [cuotaSugerida, setCuotaSugerida] = useState("")

  // "Crédito BIESS"/"Mixto": el banco desembolsa el préstamo por un valor y en una
  // fecha propios (no coinciden necesariamente con el valor del lote ni con la fecha
  // de inicio de refinanciamiento) — sin estos dos datos no se puede armar la tabla.
  const [desembolsoValor, setDesembolsoValor] = useState("")
  const [desembolsoFecha, setDesembolsoFecha] = useState(
    calcularFechaDesembolsoPorDefecto()
  )
  const [calendarioDesembolsoAbierto, setCalendarioDesembolsoAbierto] = useState(false)
  // Índice de la fila "Cuota" cuyo calendario (5/20) está abierto.
  const [calendarioCuotaAbierto, setCalendarioCuotaAbierto] = useState<number | null>(
    null
  )

  // El cronograma ya generado (si existe) se reajusta en vista previa a partir de las
  // filas "Entrada" actuales: la cuota 1 cae un mes después de la última entrada, o
  // EXACTO en la fecha de inicio si no hay entradas — sigue haciendo falta Guardar/
  // Regenerar cuotas para persistirlo en el backend. Mismo criterio que
  // resolverFechaInicioCronograma en refinanciamiento.service.ts (anconAPI).
  function sincronizarCronogramaConEntradas(
    nuevasEntradas: typeof entradasTabla,
    fechaInicioRespaldo: string
  ) {
    if (!refinanciamiento?.detalle?.length) return
    const filasEntrada = nuevasEntradas.filter((fila) => fila.formaPago === "Entrada")
    // calcularFechaEntrada(base, cuota.mes) le suma "cuota.mes" meses a la base
    // (mes 1 = +1 mes) — cuando no hay entradas y el mes 1 tiene que caer EXACTO en
    // fechaInicioRespaldo, ese +1 mes se neutraliza restando un mes de antemano acá
    // (calcularFechaEntrada admite índices negativos).
    const baseCronograma =
      filasEntrada.length > 0
        ? filasEntrada[filasEntrada.length - 1].fechaPago
        : calcularFechaEntrada(fechaInicioRespaldo, -1)
    setRefinanciamiento({
      ...refinanciamiento,
      detalle: refinanciamiento.detalle.map((cuota) =>
        // La fila del desembolso BIESS (Mixto) también sigue el calendario: va un mes
        // después de la última cuota (su "mes" ya es el siguiente).
        ({ ...cuota, fecha: calcularFechaEntrada(baseCronograma, cuota.mes) })
      ),
    })
  }

  // Al cambiar el mes o el día de inicio, las filas "Entrada" ya generadas se
  // reajustan solas a las fechas correctas (sin tener que volver a darle a "Regenerar
  // entradas") — se conservan sus montos/observaciones, solo cambia la fecha. El
  // abono inicial no se toca: su fecha es libre.
  function resincronizarFechasPago(nuevaFechaInicio: string) {
    let indiceEntrada = 0
    const nuevasEntradas = entradasTabla.map((fila) => {
      if (fila.formaPago !== "Entrada") return fila
      const fechaPago = calcularFechaEntrada(nuevaFechaInicio, indiceEntrada)
      indiceEntrada += 1
      return { ...fila, fechaPago }
    })
    setEntradasTabla(nuevasEntradas)
    sincronizarCronogramaConEntradas(nuevasEntradas, nuevaFechaInicio)
  }

  function manejarSeleccionarFechaInicio(nuevaFecha: string) {
    setFechaInicioRefinanciamiento(nuevaFecha)
    resincronizarFechasPago(nuevaFecha)
  }
  // Tabla de entrada (abono inicial + cuotas de entrada, sin interés) — reemplaza el
  // campo suelto "Entrada": para Crédito directo la suma tiene que calzar con el 5%
  // del valor del lote (se valida también en el backend).
  const [entradasTabla, setEntradasTabla] = useState<FilaEntradaTabla[]>([])
  // "Crédito directo sin interés" deshabilitado en el proyecto, o con un pago después
  // de su fecha límite: se muestra bajo el selector y bloquea generar/guardar.
  const errorTipoSinInteres = errorSinInteres(
    financType,
    loteInfo?.proyecto,
    entradasTabla.map((fila) => fila.fechaPago)
  )
  const [promocionesSeleccionadas, setPromocionesSeleccionadas] = useState<number[]>([])
  const [gestionarPromocionesAbierto, setGestionarPromocionesAbierto] = useState(false)
  const [desgloseCalculoAbierto, setDesgloseCalculoAbierto] = useState(false)
  const [calendarioInicioAbierto, setCalendarioInicioAbierto] = useState(false)
  const [verificacionAbierta, setVerificacionAbierta] = useState(false)
  const [problemasVerificacion, setProblemasVerificacion] = useState<
    {
      mensaje: string
      accion?: { etiqueta: string; ejecutar: () => void }
      // true solo para el cronograma desactualizado — a diferencia del resto de
      // advertencias (que se pueden ignorar con "Guardar de todas formas"), esta
      // bloquea el guardado: la vista previa no coincide con la configuración
      // actual, así que guardar así guardaría un cronograma que ni el asesor vio.
      bloqueante?: boolean
    }[]
  >([])
  // Generador rápido de la tabla de entrada: el asesor pone el abono inicial (el
  // valor que quiera) y el valor total de las entradas + en cuántas cuotas repartirlo
  // — sin ninguna regla de porcentaje sobre el valor del lote.
  const [abonoInicialGenerar, setAbonoInicialGenerar] = useState("")
  const [valorEntradaTotalGenerar, setValorEntradaTotalGenerar] = useState("")
  // Vacío por defecto (no "2"): un valor precargado se contaría como "el asesor sí
  // quiere cuotas", bloqueando el caso de generar solo con abono inicial (ver
  // generarFilasEntrada / el useEffect de auto-generación más abajo).
  const [numeroEntradasGenerar, setNumeroEntradasGenerar] = useState("")
  // true justo después de rellenar los 3 campos de arriba a partir de un refinanciamiento
  // ya guardado (ver cargar() más abajo) — evita que el useEffect de auto-generación
  // regenere entradasTabla desde cero y pise filas reales con fechas/montos desiguales,
  // alícuota puntual u observaciones que no se pueden reconstruir solo con esos 3 números.
  const saltarAutoGeneracionRef = useRef(false)
  // Último valor visto de "Abono inicial" por la auto-generación — para distinguir un
  // campo que el asesor acaba de borrar de uno que nunca se llenó.
  const abonoInicialAnteriorRef = useRef("")
  // Hasta 3 comentarios libres sobre el refinanciamiento.
  const [comentarios, setComentarios] = useState<string[]>([])
  // Ofrecimientos adicionales del lote (ej. Huerto, Tanque biodigestor) — selección múltiple.
  const [ofrecimientos, setOfrecimientos] = useState<string[]>([])

  async function recargarPromocionesActivas() {
    try {
      setPromocionesActivas(await listarPromocionesActivas())
    } catch {
      // Silencioso: el checklist de promociones simplemente no se actualiza si falla.
    }
  }

  useEffect(() => {
    if (!idNumero || Number.isNaN(idNumero)) {
      setCargando(false)
      setError("Proceso inválido.")
      return
    }
    let cancelado = false

    async function cargar() {
      setCargando(true)
      setError(null)
      try {
        const procesoData = await obtenerProceso(idNumero)
        if (cancelado) return
        if (!procesoData) {
          setError("No se encontró el proceso.")
          return
        }
        setProceso(procesoData)

        const [lote, refinanciamientoActivo, promociones] = await Promise.all([
          procesoData.cli_lote
            ? obtenerLote(procesoData.cli_lote)
            : Promise.resolve(null),
          obtenerRefinanciamientoActivo(idNumero),
          listarPromocionesActivas(),
        ])
        if (cancelado) return
        setLoteInfo(lote)
        setPromocionesActivas(promociones)

        // Un lote puede refinanciarse más de una vez — si el activo ya está
        // "aprobado" (historial cerrado) esta pantalla arranca en blanco para crear
        // uno NUEVO; si viene ?nuevo=1 (botón "Nuevo refinanciamiento" del
        // historial) arranca en blanco IGUAL aunque el activo sea un borrador sin
        // confirmar — se abandona sin aprobarlo ni terminarlo (ver mismo criterio en
        // RefinanciamientoService.crearRefinanciamiento, que solo bloquea con
        // "ingresado"). Solo se retoma como borrador si sigue "borrador"/"ingresado"
        // Y no vino ese query param.
        const refinanciamientoExistente =
          refinanciamientoActivo &&
          refinanciamientoActivo.status !== "aprobado" &&
          !forzarNuevo
            ? refinanciamientoActivo
            : null
        if (refinanciamientoExistente) {
          const tipoCargado = refinanciamientoExistente.financ_type ?? "Crédito directo"
          setRefinanciamiento(refinanciamientoExistente)
          setFinancType(tipoCargado)
          setDiscount(refinanciamientoExistente.discount ?? "")
          // "Mixto" cargado con un descuento ya guardado (>0): el checkbox arranca
          // marcado para reflejarlo — si no, el useEffect de descuento fijo lo
          // limpiaría a "" apenas carga la pantalla (ver más abajo).
          if (tipoCargado === "Mixto") {
            setAplicarDescuentoMixto(Number(refinanciamientoExistente.discount) > 0)
          }
          setExtraDiscount(refinanciamientoExistente.extra_discount ?? "")
          // Los cuatro campos propios de refinanciamiento — si el registro es viejo
          // (guardado antes de tener anual_interes propio, poco probable pero por las
          // dudas) se cae a la tasa fija, igual que hace tasaAnualEfectiva en vivo.
          setTasaInteres(
            refinanciamientoExistente.anual_interes ?? String(TASA_INTERES_ANUAL_FIJA)
          )
          setAbonoRealizado(refinanciamientoExistente.abono_realizado ?? "")
          setAbonoCapital(refinanciamientoExistente.abono_capital ?? "")
          setAdicionales(refinanciamientoExistente.adicionales ?? "")
          // "||" (no "??"): 0 nunca es válido acá — Contado/Crédito BIESS siempre
          // guardan no_cuotas = 0 (no usan cronograma), así que si el registro
          // fue/pasó por uno de esos dos tipos y luego se cambia a Crédito directo,
          // "N.º de meses" no debe quedar en 0 (eso hace que generarCronogramaFrances
          // no produzca ninguna fila).
          setMeses(String(refinanciamientoExistente.no_cuotas || 48))
          if (refinanciamientoExistente.init_date) {
            setFechaInicioRefinanciamiento(refinanciamientoExistente.init_date)
          }
          setCuotaSugerida(refinanciamientoExistente.cuota_sugerida ?? "")
          setComentarios(refinanciamientoExistente.comentarios ?? [])
          setOfrecimientos(
            refinanciamientoExistente.ofrecimientos
              ? refinanciamientoExistente.ofrecimientos.split(",")
              : []
          )
          if (refinanciamientoExistente.entradas?.length) {
            // Compatibilidad: registros viejos guardaron concepto/fecha/monto.
            // "Pago total"/"Desembolso BIESS" solo aplican a Contado/Crédito BIESS —
            // si el registro quedó con una fila así guardada para otro tipo (ej. de
            // una prueba anterior), se descarta al cargar para que no infle "entrada"
            // y deje el total a financiar en $0.
            // Solo la PRIMERA fila "Abono capital" es la fija del campo "Abono capital"
            // (y solo si ese campo tiene monto); las demás son filas que el asesor
            // agregó a mano con esa forma de pago y se cargan como cualquier fila.
            let filaFijaAbonoCapitalPendiente =
              Number(refinanciamientoExistente.abono_capital) > 0
            const filasCargadas = refinanciamientoExistente.entradas
              .map((fila) => ({
                formaPago: fila.forma_pago ?? fila.concepto ?? "Abono inicial",
                fechaPago: fila.fecha_pago ?? fila.fecha ?? "",
                abonoLote: String(fila.abono_lote ?? fila.monto ?? ""),
                // En la tabla de entrada la alícuota siempre se ve como un solo monto
                // (a diferencia del cronograma, que sí desglosa por componente) — si el
                // registro guardado tiene varios componentes (backend/cronograma), se
                // suman en uno solo acá; si es del formato legado (un único escalar
                // "alicuota_comunal"), se usa tal cual.
                alicuotas: fila.alicuotas?.length
                  ? [
                      {
                        nombre: "Alicuota",
                        valor: String(
                          fila.alicuotas.reduce(
                            (acc, c) => acc + (Number(c.valor) || 0),
                            0
                          )
                        ),
                        fechaInicio: null,
                      },
                    ]
                  : fila.alicuota_comunal != null
                    ? [
                        {
                          nombre: "Alicuota",
                          valor: String(fila.alicuota_comunal),
                          fechaInicio: null,
                        },
                      ]
                    : [],
                escritura: fila.escritura != null ? String(fila.escritura) : "",
                observaciones: fila.observaciones ?? "",
              }))
              .filter((fila) => {
                // "Abono capital" se arma aparte (filaAbonoCapital), a partir del
                // campo abono capital — acá solo se recuperan su fecha/observaciones.
                if (
                  fila.formaPago === FORMA_PAGO_ABONO_CAPITAL &&
                  filaFijaAbonoCapitalPendiente
                ) {
                  filaFijaAbonoCapitalPendiente = false
                  if (fila.fechaPago) setFechaAbonoCapital(fila.fechaPago.slice(0, 10))
                  setObservacionesAbonoCapital(fila.observaciones)
                  const alicuotaGuardada = fila.alicuotas.reduce(
                    (acc, c) => acc + (Number(c.valor) || 0),
                    0
                  )
                  setAlicuotaAbonoCapital(
                    alicuotaGuardada > 0 ? String(alicuotaGuardada) : ""
                  )
                  return false
                }
                if (fila.formaPago === "Pago total") return esTipoContado(tipoCargado)
                if (fila.formaPago === "Desembolso BIESS") {
                  return usaDesembolsoBiess(tipoCargado)
                }
                return true
              })

            // "Contado" siempre cierra con una fila "Pago total" — si el registro se
            // guardó sin ella (ej. de antes de que existiera esta regla), se agrega
            // acá con un monto provisional: el useEffect que ya recalcula "Pago total"
            // en cuanto cambia entradasTabla/totalAFinanciar la corrige sola al toque.
            // "Crédito BIESS" no se autocompleta: su fila de cierre depende del
            // valor/fecha de desembolso que ingrese el asesor, no hay un monto
            // provisional razonable que fabricar acá.
            if (
              esTipoContado(tipoCargado) &&
              filasCargadas.length > 0 &&
              !filasCargadas.some((fila) => fila.formaPago === "Pago total")
            ) {
              const ultimaFecha = filasCargadas[filasCargadas.length - 1].fechaPago
              filasCargadas.push({
                formaPago: "Pago total",
                fechaPago: ultimaFecha
                  ? calcularFechaEntrada(ultimaFecha, 1)
                  : (refinanciamientoExistente.init_date ?? ""),
                abonoLote: "0.00",
                alicuotas: [],
                escritura: Number(lote?.proyecto?.escritura ?? 0).toFixed(2),
                observaciones: "",
              })
            }
            // "Crédito BIESS"/"Mixto": si el registro cargado ya trae su fila
            // "Desembolso BIESS", los campos "Valor de desembolso"/"Fecha de
            // desembolso" de arriba se rellenan con esos mismos valores — si no se
            // hace esto ANTES de setEntradasTabla, el useEffect que sincroniza esa
            // fila con esos dos campos (que arrancan vacíos) la pisaría con "" apenas
            // carga la pantalla.
            if (usaDesembolsoBiess(tipoCargado)) {
              const filaDesembolso = filasCargadas.find(
                (f) => f.formaPago === "Desembolso BIESS"
              )
              if (filaDesembolso) {
                setDesembolsoValor(filaDesembolso.abonoLote)
                setDesembolsoFecha(filaDesembolso.fechaPago)
              }
            }
            // "Mixto": el desembolso ahora vive en la última fila del cronograma.
            const filaDesembolsoCronograma = filaDesembolsoDe(
              refinanciamientoExistente.detalle
            )
            if (filaDesembolsoCronograma) {
              setDesembolsoValor(String(filaDesembolsoCronograma.capital))
              setDesembolsoFecha(filaDesembolsoCronograma.fecha)
            }
            setEntradasTabla(filasCargadas)

            // Rellena los 3 campos del generador (abono inicial / valor de entrada /
            // N.º de entradas) solo para que se vean en pantalla lo que ya se guardó —
            // saltarAutoGeneracionRef evita que esto dispare la auto-generación de más
            // abajo y pise las filas reales recién cargadas.
            const filasAbonoInicial = filasCargadas.filter(
              (f) => f.formaPago === "Abono inicial"
            )
            // Solo "Entrada" cuenta como entrada para estos 3 campos — "Desembolso
            // BIESS" (Mixto/Crédito BIESS) y "Pago total" (Contado) son filas fijas
            // aparte, no reparto de "valor de entrada"/"N.º de entradas".
            const filasEntrada = filasCargadas.filter((f) => f.formaPago === "Entrada")
            const sumaAbonoInicial = filasAbonoInicial.reduce(
              (acc, f) => acc + (Number(f.abonoLote) || 0),
              0
            )
            const sumaEntradas = filasEntrada.reduce(
              (acc, f) => acc + (Number(f.abonoLote) || 0),
              0
            )

            saltarAutoGeneracionRef.current = true
            setAbonoInicialGenerar(
              filasAbonoInicial.length ? String(redondear(sumaAbonoInicial)) : ""
            )
            // "Valor de entrada" = total de la tabla (abono inicial + entradas).
            setValorEntradaTotalGenerar(
              filasEntrada.length
                ? String(redondear(sumaEntradas + sumaAbonoInicial))
                : ""
            )
            setNumeroEntradasGenerar(
              filasEntrada.length ? String(filasEntrada.length) : ""
            )
          }
        }
      } catch (err) {
        if (cancelado) return
        setError(
          err instanceof VentasApiError || err instanceof InventarioApiError
            ? err.message
            : "No se pudo conectar con el servidor"
        )
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    cargar()
    return () => {
      cancelado = true
    }
  }, [idNumero, forzarNuevo])

  const titular = proceso?.titular ?? null
  // PVP bruto del lote, sin ningún ajuste — se muestra tal cual en el campo estático
  // "VALOR DEL LOTE" más abajo, para que el asesor siga viendo el valor original del
  // lote aunque haya ajustes de refinanciamiento aplicados.
  const valorLote = loteInfo?.pvp ?? proceso?.lote_price ?? null
  const valorLoteBruto =
    typeof valorLote === "string" ? parseFloat(valorLote) : (valorLote ?? 0)
  const abonoRealizadoNumero = Number(abonoRealizado) || 0
  const abonoCapitalNumero = Number(abonoCapital) || 0
  const adicionalesNumero = Number(adicionales) || 0
  // Base real de todo el cálculo de refinanciamiento (promociones, descuento por
  // tipo, tabla de entrada, total a financiar) — el PVP bruto del lote más
  // adicionales, menos lo ya abonado (realizado y capital). Nunca negativo. A partir
  // de acá el resto de la pantalla es idéntico a financiamiento-content.tsx: todas las
  // fórmulas que ya usaban "valorLoteNumero" siguen igual, solo cambia de qué valor
  // parten.
  // El abono capital NO resta acá: va como fila "Abono capital" en la tabla de
  // entrada (ver filaAbonoCapital) y resta del saldo como cualquier otra entrada.
  const valorLoteNumero = Math.max(
    0,
    valorLoteBruto + adicionalesNumero - abonoRealizadoNumero
  )
  // Tasa que efectivamente se usa para calcular/mostrar el cronograma — la que
  // digitó el asesor, o la tasa fija de la empresa si la dejó vacía o en 0 (mismo
  // fallback que aplica el backend, ver RefinanciamientoService).
  // 0 es válido (refinanciamiento sin interés): solo el campo vacío/inválido cae a
  // la tasa fija.
  const tasaAnualEfectiva =
    tasaInteres.trim() !== "" &&
    Number.isFinite(Number(tasaInteres)) &&
    Number(tasaInteres) >= 0
      ? Number(tasaInteres)
      : TASA_INTERES_ANUAL_FIJA
  // Escritura configurada en el proyecto del lote — "Contado" la usa tal cual en su
  // fila de cierre ("Pago total", ver calcularFilasEntradaGeneradas/agregarFilaEntrada);
  // "Crédito BIESS" no, sigue con el monto fijo ESCRITURA_CONTADO en la suya.
  const escrituraProyecto = Number(loteInfo?.proyecto?.escritura ?? 0)
  // Componentes de alícuota del proyecto (uno o varios, ej. Perla Verde tiene 2 con
  // nombre propio) — se aplican a cada "Entrada" generada, pero NO al abono inicial
  // (ese es un depósito único, no una cuota periódica). Memoizado (no "?? []" suelto)
  // para que sea una referencia estable mientras loteInfo no cambie — si no, el efecto
  // de abajo que corrige filas desalineadas se dispararía en cada render sin necesidad
  // mientras loteInfo todavía es null (antes de que cargue obtenerLote).
  const componentesAlicuotaProyecto = useMemo(
    () => loteInfo?.proyecto?.componentesAlicuota ?? [],
    [loteInfo]
  )

  // Descuento total que aportan las promociones seleccionadas, sobre el PVP bruto del
  // lote — es el primero de la cadena de descuentos (Promoción → Tipo de
  // Refinanciamiento → Descuento adicional). Se extrae a su propio memo porque el
  // descuento por Tipo de Refinanciamiento (más abajo) necesita este valor: su % se
  // calcula sobre el subtotal que queda después de la promoción, no sobre el PVP
  // bruto.
  // Orden de refinanciamiento: 1) descuento extra, 2) promociones y descuento por tipo
  // (5% Contado / 3% BIESS), 3) abono realizado, 4) adicionales. Los % se calculan
  // sobre el valor del lote menos el descuento extra (no sobre valorLoteNumero, que ya
  // trae abono/adicionales); el backend usa la misma base (RefinanciamientoService).
  const baseDescuentos = Math.max(0, valorLoteBruto - (Number(extraDiscount) || 0))
  const promoDescuentoTotal = useMemo(
    () =>
      promocionesSeleccionadas.reduce((acc, id) => {
        const promo = promocionesActivas.find((p) => p.id === id)
        if (!promo) return acc
        const valorEfecto = Number(promo.valor_efecto ?? 0)
        const monto =
          promo.tipo_efecto === "porcentaje"
            ? (baseDescuentos * valorEfecto) / 100
            : valorEfecto
        return acc + monto
      }, 0),
    [baseDescuentos, promocionesSeleccionadas, promocionesActivas]
  )

  // Si alguna promoción marcada "no se acumula" con el descuento por tipo de
  // financiamiento (Configuración → Promociones), ese descuento (5% Contado, 3% BIESS,
  // 3% Mixto) no va: queda en $0 para el cálculo y se muestra tachado. El backend
  // aplica la misma regla al guardar (promocionesAnulanDescuentoTipo).
  const descuentoTipoAnulado = useMemo(
    () =>
      (esContadoLike(financType) || financType === "Mixto") &&
      promocionesAnulanDescuentoTipo(
        promocionesActivas.filter((p) => promocionesSeleccionadas.includes(p.id))
      ),
    [financType, promocionesActivas, promocionesSeleccionadas]
  )
  const discountEfectivo = descuentoTipoAnulado ? 0 : Number(discount) || 0

  // Contado/Crédito BIESS siempre llevan un descuento fijo, no editable (5% Contado,
  // 3% Crédito BIESS) — el backend lo recalcula igual al guardar (nunca confía en lo
  // que mande este campo), esto solo mantiene el campo mostrando ese mismo valor
  // mientras el tipo sea uno de esos dos. "Mixto" también lleva el 3%, pero es
  // opcional — solo se aplica si el asesor marca "aplicarDescuentoMixto"; si lo
  // desmarca (o cambia a un tipo sin descuento fijo, ej. Crédito directo), el campo se
  // limpia — es manual desde ahí, igual que en Crédito directo.
  // Orden de descuentos: Promoción → Tipo de Refinanciamiento → Descuento adicional —
  // este % se calcula sobre el subtotal que ya resta la promoción, no sobre el PVP
  // bruto (ver promoDescuentoTotal arriba).
  useEffect(() => {
    const subtotalTrasPromocion = Math.max(0, baseDescuentos - promoDescuentoTotal)
    if (financType === "Contado" && baseDescuentos > 0) {
      setDiscount(
        redondear(subtotalTrasPromocion * DESCUENTO_CONTADO_PORCENTAJE).toFixed(2)
      )
    } else if (esBiessLike(financType) && baseDescuentos > 0) {
      setDiscount(
        redondear(subtotalTrasPromocion * DESCUENTO_BIESS_PORCENTAJE).toFixed(2)
      )
    } else if (financType === CREDITO_DIRECTO_SIN_INTERES) {
      // Sin descuento por tipo de financiamiento.
      setDiscount("")
    } else if (financType === "Mixto") {
      if (aplicarDescuentoMixto && baseDescuentos > 0) {
        setDiscount(
          redondear(subtotalTrasPromocion * DESCUENTO_BIESS_PORCENTAJE).toFixed(2)
        )
      } else if (!aplicarDescuentoMixto) {
        setDiscount("")
      }
    }
  }, [financType, baseDescuentos, promoDescuentoTotal, aplicarDescuentoMixto])

  // Si el tipo deja de ser el dueño de una fila de cierre — "Pago total" solo existe
  // en "Contado"; "Desembolso BIESS" solo en "Crédito BIESS"/"Mixto" (ej. el asesor
  // prueba un tipo y luego vuelve a "Crédito directo") — esa fila se quita sola: si se
  // queda, se suma dentro de "entrada" y deja el total a financiar de los demás tipos
  // en prácticamente $0 (por eso generarCronogramaFrances no producía cronograma: no
  // había nada que financiar).
  useEffect(() => {
    setEntradasTabla((anterior) => {
      const filtrado = anterior.filter((fila) => {
        if (fila.formaPago === "Pago total") return esTipoContado(financType)
        if (fila.formaPago === "Desembolso BIESS") return desembolsoEnEntradas(financType)
        return true
      })
      return filtrado.length === anterior.length ? anterior : filtrado
    })
  }, [financType, entradasTabla])

  // Contado/Crédito BIESS son una sola tabla: abono inicial + hasta 12 cuotas
  // ("Entrada") + una fila final de cierre — "Pago total" (Contado) o "Desembolso
  // BIESS" (Crédito BIESS). Esa etiqueta es exclusiva de esos tipos: para los demás se
  // saca de las opciones (el resto de "Entrada" ahí se financia vía el cronograma, no
  // con una fila que liquide todo de una). "Mixto" tampoco: su desembolso va al final
  // del cronograma (ver desembolsoEnEntradas).
  const etiquetaCierreActual = etiquetaFilaCierre(financType)
  const formasPagoDisponibles = etiquetaCierreActual
    ? ["Abono inicial", "Entrada", FORMA_PAGO_ABONO_CAPITAL, etiquetaCierreActual]
    : [
        ...FORMAS_PAGO_ENTRADA.filter(
          (opcion) => opcion !== "Pago total" && opcion !== "Desembolso BIESS"
        ),
        FORMA_PAGO_ABONO_CAPITAL,
      ]

  // La "entrada" que reduce el saldo a financiar es solo la suma de "abono lote"
  // (la alícuota comunal es un cargo aparte, no se aplica al lote).
  const entradaTotal = useMemo(
    () =>
      abonoCapitalNumero +
      entradasTabla.reduce((acc, fila) => acc + (Number(fila.abonoLote) || 0), 0),
    [entradasTabla, abonoCapitalNumero]
  )

  // Fila fija "Abono capital" de la tabla de entrada — sale del campo "Abono capital"
  // de arriba (solo lectura en la tabla) y se manda al backend como una fila más.
  const filaAbonoCapital: FilaEntradaTabla | null =
    abonoCapitalNumero > 0
      ? {
          formaPago: FORMA_PAGO_ABONO_CAPITAL,
          fechaPago: fechaAbonoCapital,
          abonoLote: abonoCapitalNumero.toFixed(2),
          alicuotas: [
            { nombre: "Alicuota", valor: alicuotaAbonoCapital, fechaInicio: null },
          ],
          escritura: "",
          observaciones: observacionesAbonoCapital,
        }
      : null

  const alicuotaComunalTotal = useMemo(
    () =>
      (abonoCapitalNumero > 0 ? Number(alicuotaAbonoCapital) || 0 : 0) +
      entradasTabla.reduce(
        (acc, fila) =>
          acc + fila.alicuotas.reduce((subacc, c) => subacc + (Number(c.valor) || 0), 0),
        0
      ),
    [entradasTabla, abonoCapitalNumero, alicuotaAbonoCapital]
  )

  // Nombres de las columnas de alícuota a mostrar en la tabla de entrada — de la
  // primera fila que tenga componentes (todas las filas de un mismo refinanciamiento
  // comparten la misma estructura, vienen del mismo proyecto).
  // La tabla de ENTRADA muestra la alícuota como UNA sola columna — a diferencia del
  // cronograma, que sí desglosa por componente (ver columnasAlicuotaCronograma), acá
  // no interesa el detalle: solo si corresponde mostrarla (el proyecto tiene algún
  // componente configurado, o el refinanciamiento ya traía algo guardado) y, si es así,
  // se muestra un total (ver alicuotasIniciales, que ya suma los componentes). La
  // fuente de verdad es la configuración VIVA del proyecto (no depende de que alguna
  // fila ya tenga el dato bien armado) — solo cae a mirar las filas para
  // refinanciamientos cargados de un proyecto que ya no tiene componentes configurados.
  const columnasAlicuota = useMemo(
    () =>
      componentesAlicuotaProyecto.length > 0 ||
      entradasTabla.some((fila) => fila.alicuotas.length > 0)
        ? [{ nombre: "Alicuota" }]
        : [],
    [componentesAlicuotaProyecto, entradasTabla]
  )

  // Total por columna de alícuota (para la fila "Total" de la tabla) — alineado por
  // índice con columnasAlicuota.
  const alicuotaComunalTotalPorColumna = useMemo(
    () =>
      columnasAlicuota.map(
        (_, indice) =>
          (indice === 0 && abonoCapitalNumero > 0
            ? Number(alicuotaAbonoCapital) || 0
            : 0) +
          entradasTabla.reduce(
            (acc, fila) => acc + (Number(fila.alicuotas[indice]?.valor) || 0),
            0
          )
      ),
    [entradasTabla, columnasAlicuota, abonoCapitalNumero, alicuotaAbonoCapital]
  )

  // Solo trae algo en la fila de cierre de Contado/Crédito BIESS ("Pago
  // total"/"Desembolso BIESS") — el resto de tipos siempre suma $0 acá.
  const escrituraTotal = useMemo(
    () => entradasTabla.reduce((acc, fila) => acc + (Number(fila.escritura) || 0), 0),
    [entradasTabla]
  )

  // Total a cancelar = suma de (abono lote + alícuota comunal + escritura) de todas
  // las filas.
  const totalCancelarTabla = useMemo(
    () => entradaTotal + alicuotaComunalTotal + escrituraTotal,
    [entradaTotal, alicuotaComunalTotal, escrituraTotal]
  )

  function totalFila(fila: {
    abonoLote: string
    alicuotas: ComponenteAlicuotaFila[]
    escritura?: string
  }): number {
    return (
      (Number(fila.abonoLote) || 0) +
      fila.alicuotas.reduce((acc, c) => acc + (Number(c.valor) || 0), 0) +
      (Number(fila.escritura) || 0)
    )
  }

  // Total a financiar = valor del lote − todos los descuentos (es lo que guarda el
  // backend en total_financ, para todos los tipos). La entrada NO se resta acá.
  const totalAFinanciar = useMemo(
    () =>
      Math.max(
        0,
        valorLoteNumero -
          promoDescuentoTotal -
          discountEfectivo -
          (Number(extraDiscount) || 0)
      ),
    [valorLoteNumero, discountEfectivo, extraDiscount, promoDescuentoTotal]
  )
  // Lo que amortiza el cronograma (Crédito directo/Mixto): total − entrada.
  // Contado/Crédito BIESS no tienen cronograma: su tabla de entrada cubre todo el total.
  const saldoAFinanciar = esContadoLike(financType)
    ? totalAFinanciar
    : Math.max(
        0,
        redondear(
          totalAFinanciar -
            entradaTotal -
            // "Mixto": el desembolso va aparte, en la última fila del cronograma.
            (financType === "Mixto" ? Number(desembolsoValor) || 0 : 0)
        )
      )

  // Si el asesor edita la tabla de entrada (o el descuento, promociones, N.º de
  // meses) después de haber generado el cronograma, lo que se ve en pantalla
  // (interés/capital por cuota) queda desactualizado respecto al nuevo total a
  // financiar — hace falta "Regenerar cuotas" para que el backend lo vuelva a
  // calcular. Solo aplica a tipos con cronograma propio (Contado/Crédito BIESS no
  // tienen) y cuando ya existe un cronograma generado para el tipo actual (si el tipo
  // cambió, ese botón ni se muestra — ver el pill de abajo, ahí ya se trata como
  // "Generar tabla" de nuevo).
  const cronogramaDesactualizado =
    !esContadoLike(financType) &&
    !!refinanciamiento &&
    refinanciamiento.financ_type === financType &&
    (refinanciamiento.detalle?.length ?? 0) > 0 &&
    (Math.abs(totalAFinanciar - Number(refinanciamiento.total_financ ?? 0)) > 0.01 ||
      Math.abs(entradaTotal - Number(refinanciamiento.entrada ?? 0)) > 0.01 ||
      (financType === "Mixto" &&
        Math.abs(
          (Number(desembolsoValor) || 0) -
            (filaDesembolsoDe(refinanciamiento.detalle)?.capital ?? 0)
        ) > 0.01) ||
      Number(meses) !== (refinanciamiento.no_cuotas ?? 0) ||
      // Cambió la tasa de interés: el interés de cada cuota ya no corresponde.
      Math.abs(
        tasaAnualEfectiva -
          (refinanciamiento.anual_interes != null && refinanciamiento.anual_interes !== ""
            ? Number(refinanciamiento.anual_interes)
            : TASA_INTERES_ANUAL_FIJA)
      ) > 0.0001)

  // Contado/Crédito BIESS no piden el valor de las cuotas a mano — se deriva solo del
  // total a financiar menos el abono inicial (ya no tiene sentido pedirlo aparte, es
  // una resta que el sistema ya sabe hacer). Crédito directo conserva el campo "Valor
  // de entrada" tal cual, sin ningún cambio. Memorizado para que la auto-generación de
  // abajo solo reaccione cuando este valor REALMENTE cambia — no en cada recálculo de
  // totalAFinanciar que no afecta a Crédito directo (evita pisar ediciones manuales de
  // la tabla por un cambio no relacionado, ej. una promoción).
  const valorEntradaTotalEfectivo = useMemo(() => {
    const abonoInicial = Number(abonoInicialGenerar)
    // El abono capital ya está en la tabla (fila propia): las cuotas reparten lo que
    // queda después de él.
    if (esTipoContado(financType)) {
      return redondear(totalAFinanciar - abonoCapitalNumero - abonoInicial)
    }
    // "Crédito BIESS": el valor de desembolso tampoco lo reparten las cuotas — sale
    // aparte, fijo — así que también se resta acá antes de repartir el remanente.
    if (esBiessLike(financType)) {
      return redondear(
        totalAFinanciar -
          abonoCapitalNumero -
          abonoInicial -
          (Number(desembolsoValor) || 0)
      )
    }
    // Crédito directo/Mixto: "Valor de entrada" es el TOTAL de la tabla de entrada,
    // abono inicial incluido — las cuotas reparten solo lo que queda tras restarlo
    // (ej. entrada 1.000 y abono 200 → 800 entre las N entradas).
    return redondear(Math.max(0, Number(valorEntradaTotalGenerar) - (abonoInicial || 0)))
  }, [
    financType,
    totalAFinanciar,
    abonoInicialGenerar,
    valorEntradaTotalGenerar,
    desembolsoValor,
    abonoCapitalNumero,
  ])

  // Genera de una la tabla de entrada: el abono inicial es el valor que el asesor
  // ponga (libre, sin ninguna regla de porcentaje), y el "valor de entrada" total se
  // reparte en partes iguales entre el número de entradas — reemplaza cualquier fila
  // que ya hubiera. Además del botón "Regenerar entradas" (con toasts si faltan
  // datos), esto mismo se dispara solo en cuanto los campos quedan completos (ver el
  // useEffect más abajo).
  function generarFilasEntrada() {
    const abonoInicial = Number(abonoInicialGenerar)
    const valorEntradaTotal = valorEntradaTotalEfectivo
    const numero = parseInt(numeroEntradasGenerar, 10)

    // Contado/Crédito BIESS siempre necesitan los dos datos — sin cuotas la tabla
    // queda incompleta (no habría de dónde sacar la fila "Pago total" que cierra el
    // refinanciamiento). Crédito directo sí puede generarse solo con abono inicial (ver
    // abajo).
    if (esContadoLike(financType)) {
      const esBiess = esBiessLike(financType)
      // Abono inicial vacío = sin abono inicial (0): la tabla se arma sin esa fila.
      // Solo se avisa si lo escrito no es un monto válido.
      const faltaAbono = isNaN(abonoInicial) || abonoInicial < 0
      const faltaCuotas = numeroEntradasGenerar.trim() === "" || !numero || numero < 1
      // "Crédito BIESS" además necesita el valor y la fecha de desembolso — sin eso no
      // hay cómo armar su fila de cierre (ver CONFIGURACIÓN DE REFINANCIAMIENTO más
      // arriba, donde se piden esos dos campos solo para este tipo).
      const faltaDesembolso =
        esBiess &&
        (desembolsoValor.trim() === "" ||
          isNaN(Number(desembolsoValor)) ||
          Number(desembolsoValor) <= 0)
      if (faltaAbono || faltaCuotas || faltaDesembolso) {
        toast({
          variant: "error",
          title: "Faltan datos",
          description: faltaAbono
            ? "El abono inicial no es un monto válido."
            : faltaDesembolso
              ? "Ingresa el valor de desembolso."
              : "Ingresa el número de cuotas.",
        })
        return
      }
      const desembolso = Number(desembolsoValor) || 0
      if (valorEntradaTotal <= 0) {
        toast({
          variant: "error",
          title: esBiess
            ? "Abono inicial + desembolso demasiado alto"
            : "Abono inicial demasiado alto",
          description: esBiess
            ? "El abono inicial más el valor de desembolso no puede ser mayor o igual al total a financiar."
            : "El abono inicial no puede ser mayor o igual al total a financiar.",
        })
        return
      }
      if (numero > 12) {
        toast({
          variant: "error",
          title: "Demasiadas cuotas",
          description: `"${financType}" permite máximo 12 cuotas.`,
        })
        return
      }
      // "Crédito BIESS" necesita al menos una cuota además de su fila de cierre — sin
      // eso no habría dónde repartir el remanente (abono inicial + desembolso no
      // cubren solos el total a financiar).
      if (esBiess && numero < 2) {
        toast({
          variant: "error",
          title: "Faltan cuotas",
          description: `"${financType}" necesita al menos 1 cuota además del desembolso para repartir el remanente.`,
        })
        return
      }
      setEntradasTabla(
        calcularFilasEntradaGeneradas(
          abonoInicial,
          valorEntradaTotal,
          numero,
          fechaInicioRefinanciamiento,
          componentesAlicuotaProyecto,
          {
            etiqueta: etiquetaFilaCierre(financType)!,
            fijo: esBiess ? { monto: desembolso, fecha: desembolsoFecha } : undefined,
          },
          escrituraProyecto
        )
      )
      return
    }

    if (isNaN(abonoInicial) || abonoInicial < 0) {
      toast({
        variant: "error",
        title: "Falta el abono inicial",
        description: "Ingresa el valor del abono inicial (puede ser 0).",
      })
      return
    }

    // "Mixto" es Crédito directo con un desembolso BIESS extra en la tabla — sin el
    // valor de desembolso no hay con qué armar esa fila (ver CONFIGURACIÓN DE
    // REFINANCIAMIENTO más arriba, donde se pide ese campo solo para este tipo).
    const esMixto = financType === "Mixto"
    if (
      esMixto &&
      (desembolsoValor.trim() === "" ||
        isNaN(Number(desembolsoValor)) ||
        Number(desembolsoValor) <= 0)
    ) {
      toast({
        variant: "error",
        title: "Faltan datos",
        description: "Ingresa el valor de desembolso.",
      })
      return
    }

    // Sin cuotas/entradas indicadas (campos vacíos), la tabla queda solo con el
    // abono inicial (+ desembolso, si es "Mixto") — no hace falta forzar también una
    // entrada/cuota para generar.
    const seIndicaronCuotas =
      numeroEntradasGenerar.trim() !== "" || valorEntradaTotalGenerar.trim() !== ""

    if (!seIndicaronCuotas) {
      setEntradasTabla(
        calcularFilasEntradaGeneradas(
          abonoInicial,
          0,
          0,
          fechaInicioRefinanciamiento,
          componentesAlicuotaProyecto,
          null
        )
      )
      return
    }
    if (!numero || numero < 1 || !valorEntradaTotal || valorEntradaTotal <= 0) {
      toast({
        variant: "error",
        title: "Faltan datos",
        description:
          "El valor de entrada tiene que ser mayor que el abono inicial, e indica en cuántas cuotas repartir el resto (o déjalos vacíos para solo abono inicial).",
      })
      return
    }

    setEntradasTabla(
      calcularFilasEntradaGeneradas(
        abonoInicial,
        valorEntradaTotal,
        numero,
        fechaInicioRefinanciamiento,
        componentesAlicuotaProyecto,
        null
      )
    )
  }

  // Auto-generación silenciosa: en cuanto los campos necesarios quedan completos, la
  // tabla se arma sola — no hace falta darle a "Regenerar entradas" para verla por
  // primera vez. Reacciona a valorEntradaTotalEfectivo (no a totalAFinanciar
  // directo) para que, en Crédito directo, un recálculo de totalAFinanciar que
  // no le afecta (ese valor ahí sigue siendo el campo a mano) no dispare una
  // regeneración que pise ediciones manuales de la tabla. No reacciona a la fecha de
  // inicio ni a la alícuota del proyecto: esos otros cambios ya los maneja
  // resincronizarFechasPago sin pisar filas que el asesor haya fijado a mano.
  useEffect(() => {
    if (saltarAutoGeneracionRef.current) {
      saltarAutoGeneracionRef.current = false
      abonoInicialAnteriorRef.current = abonoInicialGenerar
      return
    }
    // Sin nada escrito en abono inicial todavía (formulario recién reseteado/vacío),
    // no se genera nada solo — hace falta que el asesor escriba algo primero. Si en
    // cambio el asesor BORRÓ un abono inicial que ya tenía, cuenta como 0 y la tabla
    // se regenera sin la fila "Abono inicial" (si no, quedaba la fila vieja).
    const abonoAnterior = abonoInicialAnteriorRef.current
    abonoInicialAnteriorRef.current = abonoInicialGenerar
    const seBorroAbono = abonoInicialGenerar.trim() === "" && abonoAnterior.trim() !== ""
    if (abonoInicialGenerar.trim() === "" && !seBorroAbono) return
    const abonoInicial = Number(abonoInicialGenerar)
    const valorEntradaTotal = valorEntradaTotalEfectivo
    const numero = parseInt(numeroEntradasGenerar, 10)
    if (isNaN(abonoInicial) || abonoInicial < 0) return

    // Contado/Crédito BIESS siempre necesitan también el número de cuotas — sin eso
    // no se genera nada solo (mismo criterio que "Regenerar entradas": ahí se ve el
    // error explicando qué falta). Crédito directo sí arma la tabla solo con abono
    // inicial si se dejó todo lo demás vacío.
    if (esContadoLike(financType)) {
      const esBiess = esBiessLike(financType)
      if (
        esBiess &&
        (desembolsoValor.trim() === "" ||
          isNaN(Number(desembolsoValor)) ||
          Number(desembolsoValor) <= 0)
      ) {
        return
      }
      if (numeroEntradasGenerar.trim() === "" || !numero || numero < 1) return
      if (esBiess && numero < 2) return
      if (valorEntradaTotal <= 0 || numero > 12) return
      setEntradasTabla(
        calcularFilasEntradaGeneradas(
          abonoInicial,
          valorEntradaTotal,
          numero,
          fechaInicioRefinanciamiento,
          componentesAlicuotaProyecto,
          {
            etiqueta: etiquetaFilaCierre(financType)!,
            fijo: esBiess
              ? { monto: Number(desembolsoValor) || 0, fecha: desembolsoFecha }
              : undefined,
          },
          escrituraProyecto
        )
      )
      return
    }

    // "Mixto" es Crédito directo con un desembolso BIESS extra — sin ese valor no se
    // genera nada solo, igual que "Regenerar entradas".
    const esMixto = financType === "Mixto"
    if (
      esMixto &&
      (desembolsoValor.trim() === "" ||
        isNaN(Number(desembolsoValor)) ||
        Number(desembolsoValor) <= 0)
    ) {
      return
    }

    const seIndicaronCuotas =
      numeroEntradasGenerar.trim() !== "" || valorEntradaTotalGenerar.trim() !== ""
    if (!seIndicaronCuotas) {
      setEntradasTabla(
        calcularFilasEntradaGeneradas(
          abonoInicial,
          0,
          0,
          fechaInicioRefinanciamiento,
          componentesAlicuotaProyecto,
          null
        )
      )
      return
    }

    if (!valorEntradaTotal || valorEntradaTotal <= 0 || !numero || numero < 1) return
    setEntradasTabla(
      calcularFilasEntradaGeneradas(
        abonoInicial,
        valorEntradaTotal,
        numero,
        fechaInicioRefinanciamiento,
        componentesAlicuotaProyecto,
        null
      )
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    abonoInicialGenerar,
    valorEntradaTotalEfectivo,
    numeroEntradasGenerar,
    desembolsoValor,
    desembolsoFecha,
  ])

  // Si el asesor agrega/quita/edita filas directamente en la tabla (sin pasar por
  // "Regenerar entradas" — ej. "Agregar fila", o editando un monto a mano), los
  // campos del generador (abono inicial / valor de entrada / N.º de entradas) se
  // quedaban mostrando lo que había antes, sin reflejar la tabla real. Este efecto los
  // mantiene siempre sincronizados con la tabla actual — mismo cálculo que ya usa la
  // carga inicial de un refinanciamiento existente más arriba (solo "Entrada" cuenta
  // para "Valor de entrada"; "Desembolso BIESS" de Mixto/Crédito BIESS y "Pago total"
  // de Contado son filas fijas aparte, si se contaran ahí "Valor de entrada" se
  // pisaría solo con el valor de desembolso apenas se genera esa fila). saltarAutoGeneracionRef
  // evita que esto dispare la auto-generación de arriba y regenere la tabla, pisando
  // los montos a mano que el asesor puso.
  useEffect(() => {
    const filasAbonoInicial = entradasTabla.filter((f) => f.formaPago === "Abono inicial")
    const filasEntrada = entradasTabla.filter((f) => f.formaPago === "Entrada")
    const sumaAbonoInicial = filasAbonoInicial.reduce(
      (acc, f) => acc + (Number(f.abonoLote) || 0),
      0
    )
    const sumaEntradas = filasEntrada.reduce(
      (acc, f) => acc + (Number(f.abonoLote) || 0),
      0
    )

    // A diferencia de "Valor de entrada", "N.º de cuotas" en Contado/Crédito BIESS SÍ
    // incluye su fila de cierre ("Pago total"/"Desembolso BIESS") — así se le explica
    // al asesor bajo el campo ("la última fila se agrega siempre como..."), y así la
    // arma calcularFilasEntradaGeneradas. Sin sumarla acá, cada "Regenerar tabla"
    // perdía una cuota: se generaban N cuotas (N-1 "Entrada" + 1 cierre), este efecto
    // releía solo las N-1 "Entrada" como el nuevo N.º de cuotas, y la siguiente
    // regeneración ya partía de N-1.
    const tieneFilaCierre =
      esContadoLike(financType) &&
      entradasTabla.some((f) => f.formaPago === etiquetaFilaCierre(financType))

    const nuevoAbonoInicial = filasAbonoInicial.length
      ? String(redondear(sumaAbonoInicial))
      : ""
    // "Valor de entrada" = total de la tabla (abono inicial + entradas).
    const nuevoValorEntrada = filasEntrada.length
      ? String(redondear(sumaEntradas + sumaAbonoInicial))
      : ""
    const nuevoNumeroEntradas =
      filasEntrada.length || tieneFilaCierre
        ? String(filasEntrada.length + (tieneFilaCierre ? 1 : 0))
        : ""

    const abonoIgual = mismoMonto(nuevoAbonoInicial, abonoInicialGenerar)
    const valorIgual = mismoMonto(nuevoValorEntrada, valorEntradaTotalGenerar)
    const numeroIgual = nuevoNumeroEntradas === numeroEntradasGenerar
    if (abonoIgual && valorIgual && numeroIgual) return

    saltarAutoGeneracionRef.current = true
    if (!abonoIgual) setAbonoInicialGenerar(nuevoAbonoInicial)
    if (!valorIgual) setValorEntradaTotalGenerar(nuevoValorEntrada)
    if (!numeroIgual) setNumeroEntradasGenerar(nuevoNumeroEntradas)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entradasTabla, financType])

  // La tabla quedó desactualizada respecto a lo que pide el generador: el asesor
  // cambió "N.º de cuotas" o "Abono inicial" y la tabla no se volvió a armar (ej. a la
  // auto-generación le falta algún dato, o el valor no pasa sus reglas). Mismo
  // cálculo que el efecto de arriba — se usa para avisar en "Regenerar entradas".
  const entradasDesactualizadas = useMemo(() => {
    if (entradasTabla.length === 0) return false
    const filasAbonoInicial = entradasTabla.filter((f) => f.formaPago === "Abono inicial")
    const filasEntrada = entradasTabla.filter((f) => f.formaPago === "Entrada")
    const tieneFilaCierre =
      esContadoLike(financType) &&
      entradasTabla.some((f) => f.formaPago === etiquetaFilaCierre(financType))
    const abonoTabla = filasAbonoInicial.length
      ? String(
          redondear(
            filasAbonoInicial.reduce((acc, f) => acc + (Number(f.abonoLote) || 0), 0)
          )
        )
      : ""
    const numeroTabla =
      filasEntrada.length || tieneFilaCierre
        ? String(filasEntrada.length + (tieneFilaCierre ? 1 : 0))
        : ""
    const abonoCampo = Number(abonoInicialGenerar) > 0 ? abonoInicialGenerar : ""
    return (
      !mismoMonto(abonoTabla, abonoCampo) || numeroTabla !== numeroEntradasGenerar.trim()
    )
  }, [entradasTabla, financType, abonoInicialGenerar, numeroEntradasGenerar])

  // Si la tabla se armó (auto-generación o "Regenerar entradas") antes de que
  // terminara de cargar el lote/proyecto (ej. obtenerLote todavía en vuelo), las filas
  // quedaban sin columnas de alícuota para siempre — ninguna acción posterior las
  // vuelve a generar solas, ni siquiera cuando el proyecto sí tiene componentes
  // configurados. Este efecto corrige eso apenas componentesAlicuotaProyecto está
  // disponible: si el N.º de componentes de una fila no coincide con el del proyecto,
  // le vuelve a copiar los nombres (y valores por defecto según la fecha de esa fila,
  // igual que alicuotasIniciales) — solo toca filas desalineadas, nunca pisa valores
  // que ya coincidan en cantidad de componentes.
  useEffect(() => {
    if (componentesAlicuotaProyecto.length === 0) return
    setEntradasTabla((anterior) => {
      const desalineada = anterior.some((fila) => fila.alicuotas.length === 0)
      if (!desalineada) return anterior
      return anterior.map((fila) =>
        fila.alicuotas.length > 0
          ? fila
          : {
              ...fila,
              alicuotas: alicuotasIniciales(componentesAlicuotaProyecto, fila.fechaPago),
            }
      )
    })
  }, [componentesAlicuotaProyecto])

  // La nueva fila se agrega como "Entrada" (no "Abono inicial"): el total que ya
  // estaba repartido entre las entradas existentes se vuelve a repartir en partes
  // iguales entre todas (incluida la nueva), y las fechas se recorren desde la fecha
  // de inicio de refinanciamiento — igual que "Regenerar entradas". El cronograma ya
  // generado (si existe) también se reajusta en vista previa.
  function agregarFilaEntrada() {
    // Contado/Crédito BIESS son abono inicial -> hasta 12 cuotas ("Entrada") -> una
    // fila final de cierre ("Pago total"/"Desembolso BIESS", agregada sola al llegar
    // al tope, ver formaPagoNuevaFila más abajo). Una vez que ya existe esa fila no se
    // agregan más: siempre tiene que quedar al final.
    const cierreEtiqueta = etiquetaFilaCierre(financType)
    if (
      cierreEtiqueta &&
      entradasTabla.some((fila) => fila.formaPago === cierreEtiqueta)
    ) {
      toast({
        variant: "error",
        title: "Ya está completa",
        description: `"${cierreEtiqueta}" siempre va al final — no se pueden agregar más filas.`,
      })
      return
    }

    const entradasExistentes = entradasTabla.filter(
      (fila) => fila.formaPago === "Entrada"
    )
    const totalEntradaActual = entradasExistentes.reduce(
      (acc, fila) => acc + (Number(fila.abonoLote) || 0),
      0
    )
    // Las filas "Entrada" fijadas a mano (montoEditado) no se tocan — el total que
    // queda se reparte solo entre las filas libres, incluida la nueva.
    const sumaFilasFijadas = entradasExistentes.reduce(
      (acc, fila) => acc + (fila.montoEditado ? Number(fila.abonoLote) || 0 : 0),
      0
    )
    const conteoLibres =
      entradasExistentes.filter((fila) => !fila.montoEditado).length + 1
    const restante = Math.max(
      0,
      Math.round((totalEntradaActual - sumaFilasFijadas) * 100) / 100
    )
    const valorPorEntrada = Math.round((restante / conteoLibres) * 100) / 100

    // Secuencia para Contado/Crédito BIESS: Abono inicial -> Entrada (cuota, hasta 12)
    // -> fila de cierre (una vez alcanzado el tope).
    const formaPagoNuevaFila = cierreEtiqueta
      ? !entradasTabla.some((fila) => fila.formaPago === "Abono inicial")
        ? "Abono inicial"
        : entradasTabla.filter((fila) => fila.formaPago === "Entrada").length < 12
          ? "Entrada"
          : cierreEtiqueta
      : "Entrada"
    const esNuevaFilaCierre = formaPagoNuevaFila === cierreEtiqueta

    // "Desembolso BIESS" nace ya con el valor/fecha de desembolso fijados por el
    // asesor (no con placeholders vacíos) — "Pago total" sí queda vacío: el useEffect
    // correspondiente lo recalcula solo.
    const fechaNuevaFila =
      esNuevaFilaCierre && esBiessLike(financType) ? desembolsoFecha : ""
    const conNuevaFila = [
      ...entradasTabla,
      {
        formaPago: formaPagoNuevaFila,
        fechaPago: fechaNuevaFila,
        abonoLote: esNuevaFilaCierre && esBiessLike(financType) ? desembolsoValor : "",
        alicuotas: alicuotasIniciales(componentesAlicuotaProyecto, fechaNuevaFila),
        // "Pago total" (Contado) usa la escritura del proyecto; "Desembolso BIESS"
        // sigue con el fijo ESCRITURA_CONTADO — ver mismo criterio en
        // calcularFilasEntradaGeneradas.
        escritura: esNuevaFilaCierre
          ? esTipoContado(financType)
            ? escrituraProyecto.toFixed(2)
            : ESCRITURA_CONTADO.toFixed(2)
          : "",
        observaciones: "",
      },
    ]

    let indiceEntrada = 0
    let indiceLibre = 0
    const nuevasEntradas = conNuevaFila.map((fila) => {
      if (fila.formaPago !== "Entrada") return fila
      const fechaPago = calcularFechaEntrada(fechaInicioRefinanciamiento, indiceEntrada)
      indiceEntrada += 1
      if (fila.montoEditado) return { ...fila, fechaPago }
      const esUltimaLibre = indiceLibre === conteoLibres - 1
      const monto = esUltimaLibre
        ? Math.round((restante - valorPorEntrada * (conteoLibres - 1)) * 100) / 100
        : valorPorEntrada
      indiceLibre += 1
      return { ...fila, fechaPago, abonoLote: monto.toFixed(2) }
    })

    setEntradasTabla(nuevasEntradas)
    sincronizarCronogramaConEntradas(nuevasEntradas, fechaInicioRefinanciamiento)
  }

  // Al borrar una fila "Entrada" (Crédito directo/Crédito BIESS): su monto se reparte
  // entre las demás filas "Entrada" libres (no fijadas a mano) — mismo criterio que al
  // editar una a mano (reajustarAbonoLoteEntradas), para que el total de la tabla no
  // cambie solo por quitar una fila — y además las fechas de las "Entrada" que quedan
  // se recorren para volver a quedar consecutivas (sin el hueco que deja la fila
  // eliminada), igual que hace agregarFilaEntrada al agregar una. El cronograma ya
  // generado (si existe) se reajusta en vista previa a partir de esa nueva fecha base,
  // igual que en agregarFilaEntrada. "Contado" no necesita nada de esto — "Pago total"
  // ya absorbe la diferencia solo (ver useEffect de totalAFinanciar) y no tiene
  // cronograma. "Crédito BIESS" sí redistribuye: su fila de cierre está fija al valor
  // de desembolso, así que son las cuotas las que tienen que absorber la diferencia.
  function quitarFilaEntrada(indice: number) {
    const filaEliminada = entradasTabla[indice]
    const restante = entradasTabla.filter((_, i) => i !== indice)
    if (esTipoContado(financType) || filaEliminada?.formaPago !== "Entrada") {
      setEntradasTabla(restante)
      return
    }

    const montoEliminado = Number(filaEliminada.abonoLote) || 0
    const filasLibres = restante
      .map((fila, i) => ({ fila, i }))
      .filter(({ fila }) => fila.formaPago === "Entrada" && !fila.montoEditado)

    const sumaLibresActual = filasLibres.reduce(
      (acc, { fila }) => acc + (Number(fila.abonoLote) || 0),
      0
    )
    const nuevoTotalLibres = Math.max(
      0,
      Math.round((sumaLibresActual + montoEliminado) * 100) / 100
    )
    const valorPorFila =
      filasLibres.length > 0
        ? Math.round((nuevoTotalLibres / filasLibres.length) * 100) / 100
        : 0

    let indiceEntrada = 0
    const nuevasEntradas = restante.map((fila, i) => {
      if (fila.formaPago !== "Entrada") return fila
      const fechaPago = calcularFechaEntrada(fechaInicioRefinanciamiento, indiceEntrada)
      indiceEntrada += 1

      const posicion = filasLibres.findIndex((o) => o.i === i)
      if (posicion === -1 || montoEliminado <= 0) return { ...fila, fechaPago }
      const esUltima = posicion === filasLibres.length - 1
      const monto = esUltima
        ? Math.round((nuevoTotalLibres - valorPorFila * (filasLibres.length - 1)) * 100) /
          100
        : valorPorFila
      return { ...fila, fechaPago, abonoLote: monto.toFixed(2) }
    })

    setEntradasTabla(nuevasEntradas)
    sincronizarCronogramaConEntradas(nuevasEntradas, fechaInicioRefinanciamiento)
  }

  // Al editar el abono lote de una fila "Entrada", el resto de filas "Entrada"
  // (nunca el abono inicial) se reparte lo que falta para conservar el mismo total
  // que había antes de esta edición — así el total de entradas nunca cambia solo por
  // mover valores entre filas.
  function reajustarAbonoLoteEntradas(
    filas: typeof entradasTabla,
    indiceEditado: number,
    nuevoValorTexto: string
  ): typeof entradasTabla {
    const totalOriginal = filas.reduce(
      (acc, fila) =>
        acc + (fila.formaPago === "Entrada" ? Number(fila.abonoLote) || 0 : 0),
      0
    )
    const nuevoValor = Math.max(0, Number(nuevoValorTexto) || 0)

    // Filas libres para absorber el ajuste: "Entrada", no la que se está editando
    // ahora, y que no hayan sido fijadas a mano antes — esas se respetan tal cual.
    const filasLibres = filas
      .map((fila, indice) => ({ fila, indice }))
      .filter(
        ({ fila, indice }) =>
          fila.formaPago === "Entrada" && indice !== indiceEditado && !fila.montoEditado
      )
    const sumaFilasFijadas = filas.reduce((acc, fila, indice) => {
      if (
        fila.formaPago !== "Entrada" ||
        indice === indiceEditado ||
        !fila.montoEditado
      ) {
        return acc
      }
      return acc + (Number(fila.abonoLote) || 0)
    }, 0)

    const restante = Math.max(
      0,
      Math.round((totalOriginal - nuevoValor - sumaFilasFijadas) * 100) / 100
    )
    const valorPorFila =
      filasLibres.length > 0 ? Math.round((restante / filasLibres.length) * 100) / 100 : 0

    return filas.map((fila, indice) => {
      if (indice === indiceEditado) {
        return { ...fila, abonoLote: nuevoValorTexto, montoEditado: true }
      }
      const posicion = filasLibres.findIndex((o) => o.indice === indice)
      if (posicion === -1) return fila
      const esUltima = posicion === filasLibres.length - 1
      const monto = esUltima
        ? Math.round((restante - valorPorFila * (filasLibres.length - 1)) * 100) / 100
        : valorPorFila
      return { ...fila, abonoLote: monto.toFixed(2) }
    })
  }

  function actualizarFilaEntrada(
    indice: number,
    campo: "formaPago" | "fechaPago" | "abonoLote" | "escritura" | "observaciones",
    valor: string
  ) {
    setEntradasTabla((anterior) => {
      // Para "Contado" no se redistribuye entre cuotas al editar una: acá el total no
      // es un valor fijo a repartir, "Pago total" absorbe la diferencia solo (ver
      // useEffect de totalAFinanciar más arriba). Crédito directo/Crédito BIESS sí
      // redistribuyen entre las demás cuotas — en BIESS la fila de cierre está fija al
      // valor de desembolso, así que las cuotas son las que absorben la diferencia.
      if (
        campo === "abonoLote" &&
        anterior[indice]?.formaPago === "Entrada" &&
        !esTipoContado(financType)
      ) {
        return reajustarAbonoLoteEntradas(anterior, indice, valor)
      }
      // Al cambiar la fecha de una "Cuota"/"Entrada", las cuotas siguientes y el
      // "Pago total" se corren mes a mes desde esa fecha (ej. 20/12 → 20/01, 20/02…).
      // "Desembolso BIESS" no: su fecha la fija el banco.
      if (campo === "fechaPago" && valor && anterior[indice]?.formaPago === "Entrada") {
        let meses = 0
        return anterior.map((fila, i) => {
          if (i === indice) return { ...fila, fechaPago: valor }
          if (i < indice) return fila
          if (fila.formaPago !== "Entrada" && fila.formaPago !== "Pago total") return fila
          meses += 1
          return { ...fila, fechaPago: calcularFechaEntrada(valor, meses) }
        })
      }
      return anterior.map((fila, i) =>
        i === indice ? { ...fila, [campo]: valor } : fila
      )
    })
  }

  // Edita un componente de alícuota puntual (por índice de columna) de una fila —
  // aparte de actualizarFilaEntrada porque necesita ubicar el componente dentro del
  // array `alicuotas`, no solo reemplazar un campo escalar.
  function actualizarAlicuotaFila(
    indice: number,
    indiceComponente: number,
    valor: string
  ) {
    setEntradasTabla((anterior) =>
      anterior.map((fila, i) => {
        if (i !== indice) return fila
        // Si esta fila quedó con un array de alícuotas desalineado (ej. se generó un
        // instante antes de que cargara la configuración del proyecto), se rearma acá
        // mismo antes de aplicar la edición — si no, escribir en la columna que "no
        // existe" en esta fila se perdía en silencio, sin guardar nada.
        const alicuotas =
          fila.alicuotas.length === columnasAlicuota.length
            ? fila.alicuotas
            : alicuotasIniciales(componentesAlicuotaProyecto, fila.fechaPago)
        return {
          ...fila,
          alicuotas: alicuotas.map((c, ci) =>
            ci === indiceComponente ? { ...c, valor } : c
          ),
        }
      })
    )
  }

  // "Contado": la fila "Pago total" siempre es el restante — abono inicial + cuotas +
  // pago total (columna ABONO LOTE) tienen que sumar exacto el total a financiar. La
  // escritura (tomada de la configuración del proyecto, ver escrituraProyecto) es un
  // cargo aparte, igual que la alícuota comunal: se cobra en esa misma fila pero en
  // su propia columna, sin sumarse a "abono lote" — Contado no genera cronograma, así
  // que no tiene las últimas 6 cuotas de Crédito directo donde repartirla, se cobra
  // de una sola vez al cierre. "abono lote" no es un valor que el asesor escriba a
  // mano en esa fila (por eso queda deshabilitado más abajo);
  // se recalcula solo cada vez que cambia alguna otra fila o el total a financiar. La
  // escritura SÍ se puede editar a mano — este efecto solo le pone el valor por
  // defecto al crear la fila (ver calcularFilasEntradaGeneradas/agregarFilaEntrada),
  // nunca la vuelve a tocar. "Crédito BIESS" no usa este mecanismo — su fila de
  // cierre ("Desembolso BIESS") es fija, ver el useEffect siguiente.
  useEffect(() => {
    if (!esTipoContado(financType)) return
    const sumaSinPagoTotal = entradasTabla.reduce(
      (acc, fila) =>
        acc + (fila.formaPago === "Pago total" ? 0 : Number(fila.abonoLote) || 0),
      0
    )
    const pagoTotalCalculado = redondear(
      totalAFinanciar - abonoCapitalNumero - sumaSinPagoTotal
    ).toFixed(2)
    setEntradasTabla((anterior) => {
      let cambio = false
      const actualizado = anterior.map((fila) => {
        if (fila.formaPago !== "Pago total" || fila.abonoLote === pagoTotalCalculado)
          return fila
        cambio = true
        return { ...fila, abonoLote: pagoTotalCalculado }
      })
      return cambio ? actualizado : anterior
    })
  }, [financType, entradasTabla, totalAFinanciar, abonoCapitalNumero])

  // "Crédito BIESS"/"Mixto": la fila "Desembolso BIESS" no es un remanente
  // calculado — es el valor y la fecha de desembolso que fija el asesor arriba, en
  // CONFIGURACIÓN DE REFINANCIAMIENTO. Este efecto solo mantiene esa fila sincronizada
  // con esos dos campos (por eso también queda deshabilitada para edición directa más
  // abajo); el remanente para completar el total a financiar lo absorben las cuotas
  // (ver reajustarAbonoLoteEntradas/valorEntradaTotalEfectivo), no esta fila.
  useEffect(() => {
    if (!desembolsoEnEntradas(financType)) return
    setEntradasTabla((anterior) => {
      let cambio = false
      const actualizado = anterior.map((fila) => {
        if (fila.formaPago !== "Desembolso BIESS") return fila
        if (fila.abonoLote === desembolsoValor && fila.fechaPago === desembolsoFecha)
          return fila
        cambio = true
        return { ...fila, abonoLote: desembolsoValor, fechaPago: desembolsoFecha }
      })
      return cambio ? actualizado : anterior
    })
  }, [financType, entradasTabla, desembolsoValor, desembolsoFecha])

  // Desglose paso a paso de cómo se llega al total a financiar, en el mismo orden en
  // que se aplican las restas (mismo cálculo que totalAFinanciar arriba, pero
  // mostrando el subtotal después de cada resta).
  const desgloseCalculo = useMemo(() => {
    // Arranca del PVP BRUTO del lote y sigue el orden de refinanciamiento: descuento
    // extra → promociones → descuento por tipo → abono realizado → adicionales.
    const lineas: {
      etiqueta: string
      monto: number
      tipo: "base" | "resta" | "suma" | "subtotal" | "total"
    }[] = [{ etiqueta: "Valor del lote", monto: valorLoteBruto, tipo: "base" }]
    let corriente = valorLoteBruto

    function aplicarResta(etiqueta: string, monto: number) {
      if (monto <= 0) return
      lineas.push({ etiqueta: `− ${etiqueta}`, monto, tipo: "resta" })
      corriente = Math.max(0, corriente - monto)
      lineas.push({ etiqueta: "Subtotal", monto: corriente, tipo: "subtotal" })
    }

    function aplicarSuma(etiqueta: string, monto: number) {
      if (monto <= 0) return
      lineas.push({ etiqueta: `+ ${etiqueta}`, monto, tipo: "suma" })
      corriente = corriente + monto
      lineas.push({ etiqueta: "Subtotal", monto: corriente, tipo: "subtotal" })
    }

    // Orden: descuento extra → promociones → descuento por tipo → abono realizado →
    // adicionales (ver baseDescuentos arriba).
    aplicarResta("Descuento extra", Number(extraDiscount) || 0)

    // Valor del lote − descuento extra (coincide con baseDescuentos) — sobre este se
    // calculan los porcentajes de promoción/descuento por tipo.
    const valor = corriente

    promocionesSeleccionadas.forEach((id) => {
      const promo = promocionesActivas.find((p) => p.id === id)
      if (!promo) return
      const valorEfecto = Number(promo.valor_efecto ?? 0)
      const monto =
        promo.tipo_efecto === "porcentaje" ? (valor * valorEfecto) / 100 : valorEfecto
      const etiqueta =
        promo.tipo_efecto === "porcentaje"
          ? `Descuento de promoción — ${promo.nombre} (${valorEfecto}%)`
          : `Descuento de promoción — ${promo.nombre}`
      aplicarResta(etiqueta, monto)
    })
    aplicarResta("Descuento", discountEfectivo)
    aplicarResta("Abono realizado", abonoRealizadoNumero)
    aplicarSuma("Adicionales", adicionalesNumero)

    const ultima = lineas[lineas.length - 1]
    if (lineas.length > 1 && ultima.tipo === "subtotal") {
      lineas[lineas.length - 1] = {
        ...ultima,
        etiqueta: "Total a financiar",
        tipo: "total",
      }
    }
    return lineas
  }, [
    valorLoteBruto,
    adicionalesNumero,
    abonoRealizadoNumero,
    discountEfectivo,
    extraDiscount,
    promocionesSeleccionadas,
    promocionesActivas,
  ])

  // Cuota mensual sugerida por el sistema (fórmula estándar sobre el total a
  // financiar y el N.º de meses) — solo informativa, no se aplica sola; el botón
  // "Aplicar" la copia al campo "Cuota sugerida" para usarla como cuota fija.
  // "Mixto": el desembolso BIESS sigue pendiente todo el plazo y paga interés cada mes.
  const desembolsoPendienteMixto =
    financType === "Mixto" ? Number(desembolsoValor) || 0 : 0
  const cuotaMensualSugerida = useMemo(
    () =>
      calcularCuotaMensualSugerida(
        saldoAFinanciar,
        Number(meses),
        tasaAnualEfectiva,
        desembolsoPendienteMixto
      ),
    [saldoAFinanciar, meses, tasaAnualEfectiva, desembolsoPendienteMixto]
  )

  function agregarComentario() {
    setComentarios((anterior) => (anterior.length >= 3 ? anterior : [...anterior, ""]))
  }

  function actualizarComentario(indice: number, valor: string) {
    setComentarios((anterior) => anterior.map((c, i) => (i === indice ? valor : c)))
  }

  function quitarComentario(indice: number) {
    setComentarios((anterior) => anterior.filter((_, i) => i !== indice))
  }

  // Abono inicial con el que se evalúan las condiciones de las promociones: el de la
  // tabla de entrada si ya se generó; si no, el que está escrito en el generador.
  const abonoInicialActual = entradasTabla.length
    ? abonoInicialDeTabla(entradasTabla)
    : Number(abonoInicialGenerar) || 0
  // Cuántas fechas de abono inicial hay (más de una = repartido); sin tabla todavía,
  // se toma como una sola.
  const filasAbonoInicialActual = entradasTabla.length
    ? filasAbonoInicialDeTabla(entradasTabla)
    : 1
  // Primera cuota del abono inicial (ver motivoPromocionNoAplica): sin tabla todavía,
  // el abono escrito repartido en partes iguales como lo hará repartirMonto.
  const primerAbonoInicialActual = entradasTabla.length
    ? primerAbonoInicialDeTabla(entradasTabla)
    : primerAbonoInicialRepartido(Number(abonoInicialGenerar) || 0, 1)

  function alternarPromocion(idPromo: number) {
    setPromocionesSeleccionadas((anterior) =>
      anterior.includes(idPromo)
        ? anterior.filter((p) => p !== idPromo)
        : [...anterior, idPromo]
    )
  }

  // confirmar=false (Generar/Regenerar cuotas): guarda todo pero deja el
  // refinanciamiento en "borrador" — el asesor sigue editando. confirmar=true
  // (Guardar): lo mismo, pero además lo deja en "ingresado". descartarEdiciones=true
  // (solo "Regenerar cuotas"): arma el cronograma desde cero como si fuera la primera
  // vez, sin arrastrar cuotas editadas a mano del cronograma anterior — "Guardar" en
  // cambio sigue conservándolas (ver reaplicarCuotasEditadas en el backend).
  async function manejarGenerarTabla(
    confirmar = false,
    descartarEdiciones = false
  ): Promise<RefinanciamientoBackend | null> {
    if (!proceso) return null
    // Crédito directo (y sin interés) se puede refinanciar sin abono inicial ni
    // entradas: todo el saldo va al cronograma. Contado/BIESS necesitan su tabla (fila
    // de cierre) y Mixto su desembolso, que también va en la tabla.
    const tablaObligatoria = esContadoLike(financType) || financType === "Mixto"
    if (
      entradasTabla.length === 0 &&
      tablaObligatoria &&
      !(filaAbonoCapital && !esContadoLike(financType))
    ) {
      // Contado/Crédito BIESS necesitan abono inicial + N.º de cuotas para armar la tabla sola
      // (ver generarFilasEntrada) — si todavía no hay filas es porque falta uno de
      // esos datos (o, en BIESS, el valor de desembolso) en el generador rápido; el
      // mensaje dice cuál exactamente en vez del genérico "falta la tabla de entrada".
      if (esContadoLike(financType)) {
        // Abono inicial vacío ya no bloquea (cuenta como 0, ver generarFilasEntrada).
        const faltaAbono = false
        const faltaCuotas = numeroEntradasGenerar.trim() === ""
        // Solo BIESS (incluido "Sin Interés"): sin el valor de desembolso tampoco se
        // arma la tabla sola, aunque abono/cuotas ya estén completos — ver
        // generarFilasEntrada/el useEffect de auto-generación, donde faltaDesembolso
        // bloquea igual que faltaAbono/faltaCuotas.
        const faltaDesembolso =
          esBiessLike(financType) &&
          (desembolsoValor.trim() === "" ||
            isNaN(Number(desembolsoValor)) ||
            Number(desembolsoValor) <= 0)
        toast({
          variant: "error",
          title: "Faltan datos",
          description:
            faltaAbono && faltaCuotas
              ? "Ingresa el valor de abono inicial y el número de cuotas."
              : faltaAbono
                ? "Ingresa el valor de abono inicial."
                : faltaCuotas
                  ? "Ingresa el número de cuotas."
                  : faltaDesembolso
                    ? "Ingresa el valor de desembolso."
                    : 'Dale a "Regenerar tabla" para armar las cuotas antes de guardar.',
        })
        return null
      }
      toast({
        variant: "error",
        title: "Faltan datos",
        description: "Ingresa el valor de desembolso.",
      })
      return null
    }
    const diaInicio = fechaInicioRefinanciamiento.slice(8, 10)
    if (!fechaInicioRefinanciamiento || (diaInicio !== "05" && diaInicio !== "20")) {
      toast({
        variant: "error",
        title: "Falta la fecha de inicio",
        description:
          "Elige una fecha de inicio de refinanciamiento (solo día 5 o 20) antes de generar.",
      })
      return null
    }
    // "Crédito directo sin interés": el proyecto lo tiene que tener habilitado y ningún
    // pago puede caer después de su fecha límite (el backend lo valida igual).
    if (errorTipoSinInteres) {
      toast({
        variant: "error",
        title: "No se puede usar este tipo de financiamiento",
        description: errorTipoSinInteres,
      })
      return null
    }
    if (!esContadoLike(financType) && (!Number(meses) || Number(meses) <= 0)) {
      toast({
        variant: "error",
        title: "Falta el N.º de meses",
        description:
          "Este tipo de refinanciamiento necesita un N.º de meses mayor a 0 para generar el cronograma de amortización.",
      })
      return null
    }
    // Si la cuota sugerida no alcanza a cubrir ni el interés del primer mes (el más
    // alto: el saldo todavía no bajó nada), el capital de esa fila da negativo — la
    // deuda no se reduce, crece — y arrastra el mismo problema (cada vez peor) en las
    // filas siguientes. No tiene sentido generar un cronograma así: se bloquea acá en
    // vez de dejar que salga con "CAPITAL" en rojo/negativo.
    if (!esContadoLike(financType) && cuotaSugerida.trim() !== "") {
      const tasaMensual = tasaAnualEfectiva / 100 / 12
      const interesPrimerMes = redondear(
        (saldoAFinanciar + desembolsoPendienteMixto) * tasaMensual
      )
      if (Number(cuotaSugerida) <= interesPrimerMes) {
        toast({
          variant: "error",
          title: "La cuota sugerida es demasiado baja",
          description: `Con $${saldoAFinanciar.toFixed(2)} a financiar en cuotas, el interés del primer mes ya es ${formatearMoneda(interesPrimerMes)} — una cuota de ${formatearMoneda(Number(cuotaSugerida))} nunca alcanzaría a cubrirlo y la deuda crecería en vez de bajar. Subí la cuota sugerida o dejá el campo vacío para usar la cuota calculada automáticamente.`,
        })
        return null
      }
    }
    setGenerando(true)
    try {
      const filasAEnviar = filaAbonoCapital
        ? [filaAbonoCapital, ...entradasTabla]
        : entradasTabla
      const entradas: EntradaPagoInput[] = filasAEnviar.map((fila) => ({
        formaPago: fila.formaPago,
        fechaPago: fila.fechaPago,
        abonoLote: Number(fila.abonoLote) || 0,
        alicuotas: fila.alicuotas.map((c) => ({
          nombre: c.nombre,
          valor: Number(c.valor) || 0,
          fechaInicio: c.fechaInicio,
        })),
        escritura: Number(fila.escritura) || 0,
        observaciones: fila.observaciones || undefined,
      }))
      const payload = {
        financType,
        tasaInteres: tasaAnualEfectiva,
        abonoRealizado: abonoRealizadoNumero || undefined,
        abonoCapital: abonoCapitalNumero || undefined,
        adicionales: adicionalesNumero || undefined,
        discount: descuentoTipoAnulado ? 0 : discount ? Number(discount) : undefined,
        extraDiscount: extraDiscount ? Number(extraDiscount) : undefined,
        promocionesIds: promocionesSeleccionadas,
        entradas,
        // "Mixto": la fecha del desembolso no se manda — el backend la pone un mes
        // después de la última cuota (fechaDesembolsoMixto).
        desembolso:
          financType === "Mixto" ? { monto: Number(desembolsoValor) || 0 } : undefined,
        meses: esContadoLike(financType) ? 0 : Number(meses),
        comentarios: comentarios.map((c) => c.trim()).filter((c) => c.length > 0),
        ofrecimientos,
        fechaInicio: fechaInicioRefinanciamiento || undefined,
        cuotaSugerida: cuotaSugerida ? Number(cuotaSugerida) : undefined,
        confirmar,
        descartarEdiciones,
      }
      const resultado = refinanciamiento
        ? await regenerarRefinanciamiento(refinanciamiento.id, payload)
        : await crearRefinanciamiento(idNumero, payload)
      setRefinanciamiento(resultado)
      toast({
        variant: "success",
        description: confirmar
          ? "Refinanciamiento guardado como ingresado."
          : "Tabla de amortización generada (borrador).",
      })
      return resultado
    } catch (err) {
      toast({
        variant: "error",
        title: "No se pudo generar la tabla",
        description: err instanceof VentasApiError ? err.message : "Intenta de nuevo.",
      })
      return null
    } finally {
      setGenerando(false)
    }
  }

  // Al quitar cuotas "de más" hay que fijar la cuota mensual con la que se armó el
  // cronograma. Si solo se bajara el N.º de meses, al guardar el backend recalcula la
  // cuota base con menos meses (sale más alta), el préstamo se termina de pagar antes
  // y vuelven a aparecer cuotas "de más". Si ya había una cuota sugerida, esa es la
  // que se usó y no se toca.
  function fijarCuotaDelCronograma() {
    if (!refinanciamiento || esContadoLike(financType) || cuotaSugerida.trim() !== "")
      return
    // Con la tasa con la que se armó ESE cronograma (refinanciamiento tiene tasa propia).
    const cuota = calcularCuotaMensualSugerida(
      Math.max(
        0,
        (Number(refinanciamiento.total_financ) || 0) -
          (Number(refinanciamiento.entrada) || 0) -
          (filaDesembolsoDe(refinanciamiento.detalle)?.capital ?? 0)
      ),
      refinanciamiento.no_cuotas ?? 0,
      refinanciamiento.anual_interes != null && refinanciamiento.anual_interes !== ""
        ? Number(refinanciamiento.anual_interes)
        : TASA_INTERES_ANUAL_FIJA,
      filaDesembolsoDe(refinanciamiento.detalle)?.capital ?? 0
    )
    if (cuota != null) setCuotaSugerida(cuota.toFixed(2))
  }

  // Quita una fila "de más" (sobrante) del cronograma, una por una, y ajusta el N.º
  // de meses de la configuración al número real de cuotas que quedan — sigue
  // haciendo falta Guardar/Regenerar cuotas para persistirlo en el backend.
  function quitarFilaSobranteCronograma(mes: number) {
    if (!refinanciamiento?.detalle) return
    fijarCuotaDelCronograma()
    const nuevoDetalle = refinanciamiento.detalle.filter((fila) => fila.mes !== mes)
    setRefinanciamiento({
      ...refinanciamiento,
      detalle: nuevoDetalle,
      no_cuotas: nuevoDetalle.filter((f) => !f.desembolso).length,
    })
    if (!esContadoLike(financType))
      setMeses(String(nuevoDetalle.filter((f) => !f.desembolso).length))
  }

  // Igual que quitarFilaSobranteCronograma pero de una sola vez — la usa el botón
  // "Arreglar" de la verificación antes de guardar.
  function quitarTodasFilasSobrantes() {
    if (!refinanciamiento?.detalle) return
    fijarCuotaDelCronograma()
    const nuevoDetalle = refinanciamiento.detalle.filter((fila) => !fila.sobrante)
    setRefinanciamiento({
      ...refinanciamiento,
      detalle: nuevoDetalle,
      no_cuotas: nuevoDetalle.filter((f) => !f.desembolso).length,
    })
    if (!esContadoLike(financType))
      setMeses(String(nuevoDetalle.filter((f) => !f.desembolso).length))
  }

  // Última verificación antes de guardar como "ingresado": fechas repetidas entre la
  // tabla de entrada y el cronograma, escritura repartida que no coincide con la del
  // proyecto, y cuotas "de más" que todavía no se quitaron.
  function verificarRefinanciamiento(): {
    mensaje: string
    accion?: { etiqueta: string; ejecutar: () => void }
    bloqueante?: boolean
  }[] {
    const problemas: {
      mensaje: string
      accion?: { etiqueta: string; ejecutar: () => void }
      bloqueante?: boolean
    }[] = []

    // El cronograma que se ve en pantalla ya no corresponde a la tabla de
    // entrada/configuración actual — bloquea el guardado hasta que se regenere (ver
    // cronogramaDesactualizado más arriba, mismo criterio que pinta el botón
    // "Regenerar cuotas" del pill de abajo).
    if (cronogramaDesactualizado) {
      problemas.push({
        mensaje:
          'La tabla de entrada (o la configuración) cambió después de generar el cronograma — lo que ves en pantalla no es lo que se va a guardar. Dale a "Regenerar cuotas" antes de guardar.',
        accion: {
          etiqueta: "Regenerar cuotas",
          ejecutar: () => manejarGenerarTabla(false, true),
        },
        bloqueante: true,
      })
    }

    // El capital de una cuota real (no "sobrante") nunca debería dar negativo — si da,
    // significa que la cuota (fija o calculada) no alcanza a cubrir ni el interés del
    // mes: la deuda crece en vez de bajar. Bloqueante: guardar así deja un cronograma
    // que nunca amortiza el préstamo.
    const cuotasConCapitalNegativo = cronograma.filter(
      (fila) => !fila.sobrante && fila.capital < 0
    )
    if (cuotasConCapitalNegativo.length > 0) {
      problemas.push({
        mensaje: `Hay ${cuotasConCapitalNegativo.length} cuota${cuotasConCapitalNegativo.length > 1 ? "s" : ""} en el cronograma con "Capital" negativo (ej. mes ${cuotasConCapitalNegativo[0].mes}) — la cuota no alcanza a cubrir el interés y la deuda crece en vez de bajar. Revisá la cuota sugerida (o alguna fila editada a mano) y regenerá las cuotas.`,
        bloqueante: true,
      })
    }

    const fechasEntrada = entradasTabla.map((fila) => fila.fechaPago).filter(Boolean)
    const fechasCronograma = cronograma
      .filter((fila) => !fila.sobrante)
      .map((fila) => fila.fecha)
    const vistas = new Set<string>()
    const repetidas = new Set<string>()
    for (const fecha of [...fechasEntrada, ...fechasCronograma]) {
      if (vistas.has(fecha)) repetidas.add(fecha)
      vistas.add(fecha)
    }
    if (repetidas.size > 0) {
      problemas.push({
        mensaje: `Hay ${repetidas.size} fecha${repetidas.size > 1 ? "s" : ""} repetida${repetidas.size > 1 ? "s" : ""} entre la tabla de entrada y el cronograma (ej. ${formatearFecha(Array.from(repetidas)[0])}).`,
      })
    }

    // Contado/Crédito BIESS no tienen cronograma — "Contado" ya carga la escritura
    // del proyecto directo en su fila de cierre (ver escrituraProyecto más arriba) y
    // "Crédito BIESS" usa el monto fijo ESCRITURA_CONTADO en la suya, así que esta
    // comparación (pensada para el reparto en las últimas 6 cuotas de Crédito
    // directo/Mixto) no les aplica a ninguno de los dos.
    if (!esContadoLike(financType)) {
      const escrituraCronograma = redondear(
        cronograma.reduce((acc, fila) => acc + fila.escritura, 0)
      )
      // "Mixto": la escritura es fija y va completa en la fila del desembolso.
      const escrituraEsperada =
        financType === "Mixto" ? ESCRITURA_MIXTO : escrituraProyecto
      if (
        escrituraEsperada > 0 &&
        Math.abs(escrituraCronograma - escrituraEsperada) > 0.01
      ) {
        problemas.push({
          mensaje: `La escritura repartida en el cronograma (${formatearMoneda(escrituraCronograma)}) no coincide con la del proyecto (${formatearMoneda(escrituraEsperada)}).`,
        })
      }
    }

    const filasSobrante = cronograma.filter((fila) => fila.sobrante)
    if (filasSobrante.length > 0) {
      problemas.push({
        mensaje: `Hay ${filasSobrante.length} cuota${filasSobrante.length > 1 ? "s" : ""} "de más" en el cronograma — el N.º de meses tiene más meses de los que el préstamo realmente necesita.`,
        accion: { etiqueta: "Quitar todas", ejecutar: quitarTodasFilasSobrantes },
      })
    }

    // Continuidad de fechas en la tabla de entrada: solo las filas "Entrada" (cuotas
    // reales, "Cuota" en pantalla para Contado/BIESS/Mixto) siguen la secuencia
    // mensual — "Abono inicial", "Pago total" y "Desembolso BIESS" tienen fecha libre
    // (no la fija la secuencia, la fija el asesor) y quedan fuera de esta revisión a
    // propósito. Si el asesor editó a mano la fecha de una cuota y quedó fuera de
    // secuencia (no exactamente un mes después de la anterior), se avisa acá.
    const fechasCuotasEntrada = entradasTabla
      .filter((fila) => fila.formaPago === "Entrada" && fila.fechaPago)
      .map((fila) => fila.fechaPago)
      .sort()
    const cuotasFueraDeSecuencia: string[] = []
    for (let indice = 1; indice < fechasCuotasEntrada.length; indice++) {
      const esperada = calcularFechaEntrada(fechasCuotasEntrada[indice - 1], 1)
      if (fechasCuotasEntrada[indice] !== esperada) {
        cuotasFueraDeSecuencia.push(fechasCuotasEntrada[indice])
      }
    }
    if (cuotasFueraDeSecuencia.length > 0) {
      problemas.push({
        mensaje: `Hay ${cuotasFueraDeSecuencia.length} cuota${cuotasFueraDeSecuencia.length > 1 ? "s" : ""} en la tabla de entrada que no sigue la secuencia mensual esperada (ej. ${formatearFecha(cuotasFueraDeSecuencia[0])}) — revisa si alguna fecha se editó a mano.`,
      })
    }

    // Filas con un valor que no se puede leer como número (ej. un typo en "abono
    // lote"/"alícuota comunal"/"escritura") — esos campos se suman como $0 sin avisar
    // en ningún otro lado de la pantalla, así que la fila queda con un "total a
    // cancelar" más bajo de lo que debería sin que se note a simple vista.
    const filasConValorInvalido = entradasTabla.filter((fila) =>
      [fila.abonoLote, ...fila.alicuotas.map((c) => c.valor), fila.escritura].some(
        (valor) => valor != null && valor.trim() !== "" && isNaN(Number(valor))
      )
    )
    if (filasConValorInvalido.length > 0) {
      problemas.push({
        mensaje: `Hay ${filasConValorInvalido.length} fila${filasConValorInvalido.length > 1 ? "s" : ""} en la tabla de entrada con un valor que no es un número válido — esa fila se está sumando como $0 en "abono lote"/"alícuota"/"escritura" sin avisar, y el total a cancelar de esa fila queda incompleto.`,
      })
    }

    // Contado/Crédito BIESS no tienen cronograma que cubra el resto — abono inicial +
    // cuotas + fila de cierre ("Pago total"/"Desembolso BIESS") tienen que sumar
    // EXACTO el total a financiar. Un desfase acá (ej. redondeo acumulado en muchas
    // filas, o una fila de cierre que quedó desincronizada) deja el refinanciamiento
    // cobrando de más o de menos sin que se note en la tabla.
    if (esContadoLike(financType)) {
      const diferenciaTotalEntrada = redondear(entradaTotal - totalAFinanciar)
      if (Math.abs(diferenciaTotalEntrada) > 0.01) {
        problemas.push({
          mensaje: `La suma de "abono lote" en la tabla de entrada (${formatearMoneda(entradaTotal)}) no coincide con el total a financiar (${formatearMoneda(totalAFinanciar)}) — diferencia de ${formatearMoneda(Math.abs(diferenciaTotalEntrada))}.`,
          bloqueante: true,
        })
      }
    }

    return problemas
  }

  function abrirVerificacionGuardar() {
    setProblemasVerificacion(verificarRefinanciamiento())
    setVerificacionAbierta(true)
  }

  // Después de un "Arreglar"/"Quitar todas" del diálogo hay que volver a verificar,
  // pero recién en el render siguiente: llamarlo en el mismo clic leía el cronograma
  // de antes del arreglo y el aviso seguía apareciendo aunque ya se había corregido.
  const [reverificar, setReverificar] = useState(0)
  useEffect(() => {
    if (reverificar > 0) setProblemasVerificacion(verificarRefinanciamiento())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reverificar])

  async function confirmarGuardadoFinal() {
    const resultado = await manejarGenerarTabla(true)
    if (!resultado) return
    setVerificacionAbierta(false)
    // Al reporte DE ESTE refinanciamiento puntual (resultado.id), no del proceso —
    // un lote puede tener varios refinanciamientos, cada uno con su propia URL.
    router.push(`/gestion/refinanciamiento/reporte/${resultado.id}`)
  }

  // Se dispara en el onBlur de cada celda — solo manda la edición si el valor
  // realmente cambió. Sin esto, recorrer las celdas con Tab marcaba cada fila como
  // editada a mano (editado/escrituraEditada) en el backend, y esas filas dejaban de
  // recalcularse en cascada. Un campo vacío o negativo se descarta y la celda vuelve
  // a su valor (Number("") es 0: borrar el campo dejaba la cuota en $0).
  async function manejarEditarCuota(
    mes: number,
    campo: "abonoLote" | "escritura",
    input: HTMLInputElement,
    valorActual: number
  ) {
    const texto = input.value.trim()
    const numero = Number(texto)
    if (texto === "" || !Number.isFinite(numero) || numero < 0) {
      input.value = String(valorActual)
      if (texto !== "") {
        toast({
          variant: "error",
          title: "Valor no válido",
          description: "Ingresa un monto mayor o igual a 0.",
        })
      }
      return
    }
    if (Math.abs(numero - valorActual) < 0.005) return
    if (!refinanciamiento) return
    try {
      const actualizado = await actualizarCuotaRefinanciamiento(
        refinanciamiento.id,
        mes,
        {
          [campo]: numero,
        }
      )
      setRefinanciamiento(actualizado)
    } catch (err) {
      input.value = String(valorActual)
      toast({
        variant: "error",
        title: "No se pudo actualizar la cuota",
        description: err instanceof VentasApiError ? err.message : "Intenta de nuevo.",
      })
    }
  }

  const cronograma: CuotaAmortizacion[] = refinanciamiento?.detalle ?? []

  const totalesCronograma = useMemo(
    () =>
      cronograma.reduce(
        (acc, fila) => ({
          interes: acc.interes + fila.interes,
          capital: acc.capital + fila.capital,
          abono: acc.abono + fila.abono,
          alicuota: acc.alicuota + fila.alicuota,
          escritura: acc.escritura + fila.escritura,
          cuota: acc.cuota + fila.cuota,
        }),
        { interes: 0, capital: 0, abono: 0, alicuota: 0, escritura: 0, cuota: 0 }
      ),
    [cronograma]
  )

  // Nombres de las columnas de alícuota del cronograma — de la primera fila con
  // componentes (formato nuevo); si el refinanciamiento se guardó antes de este cambio
  // (sin `alicuotas`), se muestra 1 sola columna genérica con el escalar legado.
  const columnasAlicuotaCronograma = useMemo(() => {
    const conComponentes = cronograma.find((fila) => fila.alicuotas?.length)
    if (conComponentes?.alicuotas) return conComponentes.alicuotas.map((c) => c.nombre)
    return cronograma.length > 0 ? ["Alícuota"] : []
  }, [cronograma])

  // Valores de alícuota de una fila del cronograma, alineados por índice con
  // columnasAlicuotaCronograma.
  function alicuotasDeFilaCronograma(fila: CuotaAmortizacion): number[] {
    return fila.alicuotas?.length ? fila.alicuotas.map((c) => c.valor) : [fila.alicuota]
  }

  const alicuotaTotalPorColumnaCronograma = useMemo(
    () =>
      columnasAlicuotaCronograma.map((_, indice) =>
        cronograma.reduce(
          (acc, fila) => acc + (alicuotasDeFilaCronograma(fila)[indice] ?? 0),
          0
        )
      ),
    [cronograma, columnasAlicuotaCronograma]
  )

  // Al cambiar el tipo de refinanciamiento a mano, se resetea todo lo relacionado a la
  // tabla de entrada — abono inicial, N.º de cuotas/entradas y las filas ya generadas
  // — para que no queden valores pensados para el tipo anterior (ej. el 5% de
  // descuento fijo de Contado/Crédito BIESS, o cuotas armadas para otro tipo) al configurar o
  // generar la tabla de nuevo. El cronograma ya generado (si había) también se limpia
  // en vista previa — vuelve a aparecer recién al generar la tabla para el tipo
  // nuevo. No toca promociones/comentarios/ofrecimientos/fecha de inicio: esos no son
  // específicos del tipo de refinanciamiento.
  function manejarCambioFinancType(nuevoTipo: string) {
    setFinancType(nuevoTipo)
    setEntradasTabla([])
    setAbonoInicialGenerar("")
    setValorEntradaTotalGenerar("")
    setNumeroEntradasGenerar("")
    setDiscount("")
    setAplicarDescuentoMixto(false)
    setRefinanciamiento((anterior) =>
      anterior ? { ...anterior, detalle: [] } : anterior
    )
  }

  return (
    <div className="relative flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 pb-28 sm:p-5 sm:pb-24 lg:p-6.5 lg:pb-24">
        <div className="bg-card border-border overflow-hidden rounded-lg border">
          <div className="border-border flex items-center gap-3.5 border-b px-4 py-4 sm:px-7.5 sm:py-5">
            <button
              type="button"
              className="border-border flex size-8 items-center justify-center rounded-md border"
              aria-label="Volver"
              onClick={() => router.back()}
            >
              <ArrowLeft className="text-muted-foreground size-3.5" strokeWidth={1.8} />
            </button>
            <h1 className="text-xl font-extrabold tracking-tight">Tabla de pagos</h1>
          </div>

          <div className="flex flex-col gap-4.5 px-4 py-5 sm:gap-5.5 sm:px-7.5 sm:py-6.5">
            {cargando ? (
              <div className="flex items-center justify-center py-16">
                <Spinner />
              </div>
            ) : error || !proceso ? (
              <EmptyState
                title="No se puede abrir el refinanciamiento"
                description={error ?? "No se encontró el proceso."}
                dashed
              />
            ) : // Igual que en el backend (RefinanciamientoService.assertPuedeEditar): mientras
            // sigue en "borrador" alcanza con "refinanciamiento:crear" (todavía es la misma
            // sesión de armado inicial); recién exige "refinanciamiento:editar" una vez
            // "ingresado".
            !(refinanciamiento && refinanciamiento.status !== "borrador"
                ? puedeEditarExistente
                : puedeCrear) ? (
              <EmptyState
                title="No tienes permiso para esta sección"
                description={
                  refinanciamiento && refinanciamiento.status !== "borrador"
                    ? "No tenés el permiso necesario para editar un refinanciamiento ya ingresado."
                    : "No tenés el permiso necesario para crear refinanciamientos."
                }
                dashed
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[1.8fr_1fr]">
                  <StaticField label="CLIENTE" value={titular?.nombre ?? "—"} emphasis />
                  <StaticField
                    label="FECHA"
                    value={new Date().toLocaleDateString("es-EC")}
                    mono
                  />
                </div>
                <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                  <StaticField
                    label="PROYECTO"
                    value={loteInfo?.proyecto?.nombre ?? "—"}
                  />
                  <StaticField
                    label="INMUEBLE"
                    value={loteInfo?.codigo ?? proceso.cli_lote ?? "—"}
                    mono
                    emphasis
                  />
                  <StaticField
                    label="VALOR DEL LOTE"
                    value={formatearMoneda(valorLote)}
                    mono
                  />
                  <StaticField
                    label="MTS. LOTE"
                    value={formatearMetraje(loteInfo?.areaUtil ?? proceso.lote_mts)}
                    mono
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.6fr]">
                  <div className="border-border flex flex-col gap-3.5 rounded-lg border p-4 sm:p-5">
                    <div className="text-muted-foreground text-xs font-bold tracking-wide">
                      CONFIGURACIÓN DE REFINANCIAMIENTO
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2">
                        <SelectField
                          label="Tipo refinanciamiento"
                          placeholder="Seleccione"
                          options={tiposFinanciamientoParaProyecto(
                            TIPOS_REFINANCIAMIENTO,
                            loteInfo?.proyecto,
                            financType
                          )}
                          value={financType}
                          onValueChange={manejarCambioFinancType}
                        />
                        {financType === CREDITO_DIRECTO_SIN_INTERES &&
                          (errorTipoSinInteres ? (
                            <p className="text-destructive mt-1.5 text-xs font-medium">
                              {errorTipoSinInteres}
                            </p>
                          ) : avisoSinInteres(loteInfo?.proyecto) ? (
                            <p className="text-muted-foreground mt-1.5 text-xs">
                              {avisoSinInteres(loteInfo?.proyecto)}
                            </p>
                          ) : null)}
                      </div>
                      <div className="col-span-2">
                        <div className="text-muted-foreground mb-1.5 text-xs font-bold tracking-wide">
                          Fecha de inicio de refinanciamiento
                        </div>
                        <Popover
                          open={calendarioInicioAbierto}
                          onOpenChange={setCalendarioInicioAbierto}
                        >
                          <PopoverTrigger asChild>
                            <button
                              type="button"
                              className="border-input bg-card focus:border-primary focus:ring-ring/15 flex h-11 w-full items-center justify-between rounded-md border px-3.5 text-sm outline-none focus:ring-3"
                            >
                              <span
                                className={cn(
                                  !fechaInicioRefinanciamiento && "text-muted-foreground"
                                )}
                              >
                                {fechaInicioRefinanciamiento
                                  ? formatearFecha(fechaInicioRefinanciamiento)
                                  : "Seleccione una fecha"}
                              </span>
                              <CalendarIcon
                                className="text-muted-foreground size-4 shrink-0"
                                strokeWidth={1.8}
                              />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent align="start" className="w-auto">
                            <CalendarioFechaInicioRefinanciamiento
                              value={fechaInicioRefinanciamiento}
                              onSelect={(fecha) => {
                                manejarSeleccionarFechaInicio(fecha)
                                setCalendarioInicioAbierto(false)
                              }}
                            />
                          </PopoverContent>
                        </Popover>
                      </div>

                      {/* Los cuatro campos propios de refinanciamiento — no existen en
                          financiamiento-content.tsx. Tasa editable (a diferencia de la
                          tasa fija de siempre); abono realizado/capital y adicionales se
                          aplican sobre el PVP bruto del lote antes del resto del cálculo
                          (ver valorLoteNumero y el desglose "CÁLCULO DEL TOTAL A
                          FINANCIAR" más abajo). */}
                      <TextField
                        label="Tasa de interés anual (%)"
                        type="number"
                        value={tasaInteres}
                        onChange={setTasaInteres}
                      />
                      <TextField
                        label="Descuento extra ($)"
                        type="number"
                        value={extraDiscount}
                        onChange={setExtraDiscount}
                      />
                      <TextField
                        label="Abono realizado ($)"
                        type="number"
                        value={abonoRealizado}
                        onChange={setAbonoRealizado}
                      />
                      <TextField
                        label="Abono capital ($)"
                        type="number"
                        value={abonoCapital}
                        onChange={setAbonoCapital}
                      />

                      {usaDesembolsoBiess(financType) && (
                        <>
                          <TextField
                            label="Valor de desembolso ($)"
                            type="number"
                            value={desembolsoValor}
                            onChange={setDesembolsoValor}
                          />
                          {esBiessLike(financType) && (
                            <div>
                              <div className="text-muted-foreground mb-1.5 text-xs font-bold tracking-wide">
                                Fecha de desembolso
                              </div>
                              <Popover
                                open={calendarioDesembolsoAbierto}
                                onOpenChange={setCalendarioDesembolsoAbierto}
                              >
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    className="border-input bg-card focus:border-primary focus:ring-ring/15 flex h-11 w-full items-center justify-between rounded-md border px-3.5 text-sm outline-none focus:ring-3"
                                  >
                                    <span
                                      className={cn(
                                        !desembolsoFecha && "text-muted-foreground"
                                      )}
                                    >
                                      {desembolsoFecha
                                        ? formatearFecha(desembolsoFecha)
                                        : "Seleccione una fecha"}
                                    </span>
                                    <CalendarIcon
                                      className="text-muted-foreground size-4 shrink-0"
                                      strokeWidth={1.8}
                                    />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent align="start" className="w-auto">
                                  <CalendarioFechaDesembolso
                                    value={desembolsoFecha}
                                    onSelect={(fecha) => {
                                      setDesembolsoFecha(fecha)
                                      setCalendarioDesembolsoAbierto(false)
                                    }}
                                  />
                                </PopoverContent>
                              </Popover>
                            </div>
                          )}
                        </>
                      )}
                      {!esContadoLike(financType) && cuotaMensualSugerida != null && (
                        <div className="bg-foreground text-background col-span-2 flex items-center justify-between rounded-lg px-4.5 py-3.5">
                          <div>
                            <div className="text-background/60 text-xs font-bold tracking-wide">
                              CUOTA MENSUAL SUGERIDA
                            </div>
                            <div className="font-mono text-xl font-extrabold">
                              {formatearMoneda(cuotaMensualSugerida)}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-background/30 text-background hover:bg-background/15 bg-transparent"
                            onClick={() =>
                              setCuotaSugerida(cuotaMensualSugerida.toFixed(2))
                            }
                          >
                            Aplicar
                          </Button>
                        </div>
                      )}
                      {!esContadoLike(financType) && (
                        <TextField
                          label="Cuota sugerida ($)"
                          type="number"
                          value={cuotaSugerida}
                          onChange={setCuotaSugerida}
                        />
                      )}
                      {financType === "Mixto" && (
                        <label className="col-span-2 flex cursor-pointer items-center gap-2 text-sm">
                          <Checkbox
                            checked={aplicarDescuentoMixto}
                            onCheckedChange={(marcado) =>
                              setAplicarDescuentoMixto(marcado === true)
                            }
                          />
                          Aplicar descuento del 3%
                        </label>
                      )}
                      {((esContadoLike(financType) &&
                        financType !== CREDITO_DIRECTO_SIN_INTERES) ||
                        (financType === "Mixto" && aplicarDescuentoMixto)) && (
                        <StaticField
                          label="Descuento ($)"
                          value={
                            descuentoTipoAnulado ? (
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="text-muted-foreground line-through">
                                  {`${financType === "Contado" ? "5%" : "3%"} · ${formatearMoneda(discount)}`}
                                </span>
                                <span className="text-destructive truncate font-sans text-xs">
                                  No aplica con la promoción
                                </span>
                              </span>
                            ) : (
                              `${financType === "Contado" ? "5%" : "3%"} · ${formatearMoneda(discount)}`
                            )
                          }
                          mono
                        />
                      )}
                      <TextField
                        label="Adicionales ($)"
                        type="number"
                        value={adicionales}
                        onChange={setAdicionales}
                      />
                      {!esContadoLike(financType) && (
                        <TextField
                          label="N.º de meses"
                          type="number"
                          value={meses}
                          onChange={setMeses}
                        />
                      )}
                    </div>

                    <div className="border-border rounded-md border p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <div className="text-muted-foreground text-xs font-bold tracking-wide">
                          PROMOCIONES VIGENTES
                        </div>
                        <Can permiso="promociones:gestionar">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setGestionarPromocionesAbierto(true)}
                          >
                            <Settings2 className="size-3.5" strokeWidth={1.8} />
                            Gestionar
                          </Button>
                        </Can>
                      </div>
                      {promocionesActivas.length === 0 ? (
                        <div className="text-muted-foreground text-xs">
                          No hay promociones vigentes hoy.
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {promocionesActivas.map((promo) => {
                            const seleccionada = promocionesSeleccionadas.includes(
                              promo.id
                            )
                            // Condiciones de la promoción (tipo de financiamiento y
                            // abono inicial mínimo, ver lib/promociones.ts): si no se
                            // cumplen no se puede marcar; si ya estaba marcada se avisa
                            // (el backend la rechaza al guardar).
                            const motivo = motivoPromocionNoAplica(
                              promo,
                              financType,
                              abonoInicialActual,
                              filasAbonoInicialActual,
                              primerAbonoInicialActual
                            )
                            const condiciones = partesCondicionesPromocion(promo)
                            return (
                              <label
                                key={promo.id}
                                className={cn(
                                  "flex items-start gap-2 text-sm",
                                  motivo && !seleccionada
                                    ? "cursor-not-allowed opacity-60"
                                    : "cursor-pointer"
                                )}
                              >
                                <Checkbox
                                  className="mt-0.5"
                                  checked={seleccionada}
                                  disabled={!!motivo && !seleccionada}
                                  onCheckedChange={() => alternarPromocion(promo.id)}
                                />
                                <span>
                                  {promo.nombre} (
                                  {promo.tipo_efecto === "porcentaje"
                                    ? `${promo.valor_efecto}%`
                                    : formatearMoneda(promo.valor_efecto)}
                                  )
                                  {(condiciones.tipos ||
                                    condiciones.abonoMinimo ||
                                    condiciones.sinRepartir) && (
                                    <span className="text-muted-foreground block text-xs">
                                      {condiciones.tipos}
                                      {condiciones.tipos &&
                                        condiciones.abonoMinimo &&
                                        " · "}
                                      {condiciones.abonoMinimo && (
                                        <>
                                          Abono inicial ≥{" "}
                                          <span className="text-foreground font-bold">
                                            {condiciones.abonoMinimo}
                                          </span>
                                        </>
                                      )}
                                      {condiciones.sinRepartir &&
                                        (condiciones.tipos || condiciones.abonoMinimo) &&
                                        " · "}
                                      {condiciones.sinRepartir &&
                                        textoSinRepartir(
                                          Boolean(condiciones.abonoMinimo)
                                        )}
                                    </span>
                                  )}
                                  {motivo && seleccionada && (
                                    <span className="text-destructive block text-xs">
                                      Ya no aplica ({motivo}). Quítala o ajusta el
                                      financiamiento.
                                    </span>
                                  )}
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    <div className="border-border rounded-md border p-3">
                      <div className="text-muted-foreground mb-2 text-xs font-bold tracking-wide">
                        OFRECIMIENTOS
                      </div>
                      <MultiSelectField
                        placeholder="Seleccione ofrecimiento(s)"
                        options={OFRECIMIENTOS_FINANCIAMIENTO}
                        value={ofrecimientos}
                        onChange={setOfrecimientos}
                      />
                    </div>

                    <div className="border-border rounded-md border p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <div className="text-muted-foreground text-xs font-bold tracking-wide">
                          COMENTARIOS
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={comentarios.length >= 3}
                          onClick={agregarComentario}
                        >
                          <Plus className="size-3.5" strokeWidth={1.8} />
                          Agregar
                        </Button>
                      </div>
                      {comentarios.length === 0 ? (
                        <div className="text-muted-foreground text-xs">
                          Sin comentarios (máximo 3).
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {comentarios.map((comentario, indice) => (
                            <div key={indice} className="flex items-center gap-2">
                              <div className="flex-1">
                                <TextField
                                  value={comentario}
                                  onChange={(valor) =>
                                    actualizarComentario(indice, valor)
                                  }
                                  placeholder={`Comentario ${indice + 1}`}
                                />
                              </div>
                              <button
                                type="button"
                                className="border-border text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md border"
                                aria-label="Quitar comentario"
                                onClick={() => quitarComentario(indice)}
                              >
                                <Trash2 className="size-3.5" strokeWidth={1.8} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="border-border overflow-hidden rounded-lg border">
                      <div className="border-border text-muted-foreground border-b px-4.5 py-3.5 text-xs font-bold tracking-wide">
                        RESUMEN
                      </div>
                      <div className="grid grid-cols-1 gap-3 p-4.5 text-sm">
                        <StaticField
                          label="Estado"
                          value={refinanciamiento?.status ?? "Sin generar"}
                        />
                        <StaticField
                          label="Tasa de interés anual"
                          value={
                            refinanciamiento?.anual_interes
                              ? `${refinanciamiento.anual_interes}%`
                              : "—"
                          }
                          mono
                        />
                        <StaticField
                          label="N.º de cuotas"
                          value={String(refinanciamiento?.no_cuotas ?? "—")}
                          mono
                        />
                        <StaticField
                          label="Total a financiar"
                          value={formatearMoneda(totalAFinanciar)}
                          mono
                          emphasis
                        />
                      </div>

                      <div className="border-border border-t px-4.5 py-3.5">
                        <button
                          type="button"
                          onClick={() =>
                            setDesgloseCalculoAbierto((anterior) => !anterior)
                          }
                          className="flex w-full items-center justify-between"
                          aria-expanded={desgloseCalculoAbierto}
                        >
                          <span className="text-muted-foreground text-xs font-bold tracking-wide">
                            CÁLCULO DEL TOTAL A FINANCIAR
                          </span>
                          <ChevronDown
                            className={cn(
                              "text-muted-foreground size-3.5 transition-transform duration-150",
                              desgloseCalculoAbierto && "rotate-180"
                            )}
                            strokeWidth={1.8}
                          />
                        </button>
                        {desgloseCalculoAbierto && (
                          <div className="mt-2 flex flex-col gap-1">
                            {desgloseCalculo.map((linea, indice) => (
                              <div
                                key={indice}
                                className={cn(
                                  "flex items-center justify-between gap-3 font-mono text-sm",
                                  linea.tipo === "subtotal" &&
                                    "text-muted-foreground border-border border-t pt-1 text-xs",
                                  linea.tipo === "total" &&
                                    "border-border mt-1 border-t pt-1.5 text-base font-extrabold"
                                )}
                              >
                                <span className="truncate">{linea.etiqueta}</span>
                                <span className="shrink-0">
                                  {linea.tipo === "resta" ? "-" : ""}
                                  {formatearMoneda(linea.monto)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="border-border rounded-md border p-3">
                      <div className="text-muted-foreground mb-2 text-xs font-bold tracking-wide">
                        {esContadoLike(financType)
                          ? "ABONO INICIAL + CUOTAS (máx. 12)"
                          : "TABLA DE ENTRADA — abono inicial + entradas"}
                      </div>
                      <div className="grid grid-cols-1 gap-3">
                        <TextField
                          label="Abono inicial ($)"
                          type="number"
                          value={abonoInicialGenerar}
                          onChange={setAbonoInicialGenerar}
                        />
                        {!esContadoLike(financType) && (
                          <TextField
                            label="Valor de entrada ($)"
                            type="number"
                            value={valorEntradaTotalGenerar}
                            onChange={setValorEntradaTotalGenerar}
                            hint={
                              Number(valorEntradaTotalGenerar) > 0 &&
                              Number(abonoInicialGenerar) > 0
                                ? `Incluye el abono inicial — se reparten ${formatearMoneda(valorEntradaTotalEfectivo)} en las entradas.`
                                : undefined
                            }
                          />
                        )}
                        <TextField
                          label={
                            esContadoLike(financType)
                              ? "N.º de cuotas (máx. 12)"
                              : "N.º de entradas"
                          }
                          type="number"
                          value={numeroEntradasGenerar}
                          onChange={setNumeroEntradasGenerar}
                        />
                      </div>
                      <p className="text-muted-foreground mt-2 text-xs">
                        {esTipoContado(financType)
                          ? `El valor de las cuotas se calcula solo: total a financiar (${formatearMoneda(totalAFinanciar)}) menos el abono inicial, repartido en partes iguales; la última fila se agrega siempre como "Pago total". Usa "Regenerar entradas" en la barra inferior para generarlas.`
                          : esBiessLike(financType)
                            ? `La última fila se agrega siempre como "Desembolso BIESS", con el valor y la fecha de desembolso que fijaste arriba. El resto — total a financiar (${formatearMoneda(totalAFinanciar)}) menos abono inicial menos desembolso — se reparte en partes iguales entre las demás cuotas. Usa "Regenerar entradas" en la barra inferior para generarlas.`
                            : financType === "Mixto"
                              ? 'El valor de entrada se reparte en partes iguales entre el N.º de entradas — más una fila extra "Desembolso BIESS" con el valor y la fecha que fijaste arriba, que también resta del total a financiar (el cronograma financia el resto). Usa "Regenerar entradas" en la barra inferior para generarlas.'
                              : 'El valor de entrada se reparte en partes iguales entre el N.º de entradas. Usa "Regenerar entradas" en la barra inferior para generarlas.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-border overflow-hidden rounded-lg border">
                  <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-4.5">
                    <div className="text-muted-foreground text-xs font-bold tracking-wide">
                      {esTipoContado(financType)
                        ? "TABLA DE REFINANCIAMIENTO — abono inicial, cuotas y pago total"
                        : esBiessLike(financType)
                          ? "TABLA DE REFINANCIAMIENTO — abono inicial, cuotas y desembolso BIESS"
                          : financType === "Mixto"
                            ? "TABLA DE ENTRADA — abono inicial, entradas y desembolso BIESS"
                            : "TABLA DE ENTRADA — abono inicial y cuotas de entrada, sin interés"}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={agregarFilaEntrada}
                    >
                      <Plus className="size-3.5" strokeWidth={1.8} />
                      Agregar fila
                    </Button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="bg-muted/60 text-muted-foreground text-[10.5px] font-bold tracking-wide">
                          <th className="px-4.5 py-2.5 text-left">FORMA DE PAGO</th>
                          <th className="px-4.5 py-2.5 text-left">FECHA DE PAGO</th>
                          <th className="px-4.5 py-2.5 text-right">ABONO LOTE</th>
                          {columnasAlicuota.map((componente, indice) => (
                            <th
                              key={indice}
                              className="px-4.5 py-2.5 text-right uppercase"
                            >
                              {componente.nombre}
                            </th>
                          ))}
                          {esContadoLike(financType) && (
                            <th className="px-4.5 py-2.5 text-right">ESCRITURA</th>
                          )}
                          <th className="px-4.5 py-2.5 text-right">TOTAL A CANCELAR</th>
                          <th className="px-4.5 py-2.5 text-left">OBSERVACIONES</th>
                          <th className="px-2 py-2.5" />
                        </tr>
                      </thead>
                      <tbody>
                        {filaAbonoCapital && (
                          <tr className="border-border bg-muted/30 border-b">
                            <td className="px-4.5 py-1.5 text-sm font-semibold">
                              {FORMA_PAGO_ABONO_CAPITAL}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="date"
                                value={fechaAbonoCapital}
                                onChange={(e) => setFechaAbonoCapital(e.target.value)}
                                className="border-input bg-card w-full rounded-sm border px-2 py-1 text-sm outline-none"
                              />
                            </td>
                            <td
                              className="px-4.5 py-1.5 text-right font-mono text-sm"
                              title='Se edita en el campo "Abono capital" de arriba'
                            >
                              {formatearMoneda(abonoCapitalNumero)}
                            </td>
                            {columnasAlicuota.map((_, indiceComponente) => (
                              <td key={indiceComponente} className="px-2 py-1.5">
                                {indiceComponente === 0 && (
                                  <input
                                    type="number"
                                    value={alicuotaAbonoCapital}
                                    placeholder="0.00"
                                    onChange={(e) =>
                                      setAlicuotaAbonoCapital(e.target.value)
                                    }
                                    className="border-input bg-card w-full rounded-sm border px-2 py-1 text-right font-mono text-sm outline-none"
                                  />
                                )}
                              </td>
                            ))}
                            {esContadoLike(financType) && (
                              <td className="px-4.5 py-1.5 text-right font-mono text-sm">
                                {formatearMoneda(0)}
                              </td>
                            )}
                            <td className="px-4.5 py-1.5 text-right font-mono text-sm font-bold">
                              {formatearMoneda(totalFila(filaAbonoCapital))}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={observacionesAbonoCapital}
                                placeholder="Opcional"
                                onChange={(e) =>
                                  setObservacionesAbonoCapital(e.target.value)
                                }
                                className="border-input bg-card w-full rounded-sm border px-2 py-1 text-sm outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5" />
                          </tr>
                        )}
                        {entradasTabla.map((fila, indice) => (
                          <tr key={indice} className="border-border border-b">
                            <td className="px-2 py-1.5">
                              <select
                                value={fila.formaPago}
                                onChange={(e) =>
                                  actualizarFilaEntrada(
                                    indice,
                                    "formaPago",
                                    e.target.value
                                  )
                                }
                                className="border-input bg-card w-full rounded-sm border px-2 py-1 text-sm outline-none"
                              >
                                {formasPagoDisponibles.map((opcion) => (
                                  <option key={opcion} value={opcion}>
                                    {/* Contado/Crédito BIESS no financian con interés,
                                        así que sus filas intermedias se muestran como
                                        "Cuota" en vez de "Entrada" — mismo valor
                                        guardado ("Entrada"), solo cambia la etiqueta. */}
                                    {esContadoLike(financType) && opcion === "Entrada"
                                      ? "Cuota"
                                      : opcion}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-2 py-1.5">
                              {esContadoLike(financType) &&
                              fila.formaPago === "Entrada" ? (
                                <Popover
                                  open={calendarioCuotaAbierto === indice}
                                  onOpenChange={(abierto) =>
                                    setCalendarioCuotaAbierto(abierto ? indice : null)
                                  }
                                >
                                  <PopoverTrigger asChild>
                                    <button
                                      type="button"
                                      className="border-input bg-card flex w-full items-center justify-between gap-2 rounded-sm border px-2 py-1 text-sm outline-none"
                                    >
                                      <span
                                        className={cn(
                                          !fila.fechaPago && "text-muted-foreground"
                                        )}
                                      >
                                        {fila.fechaPago
                                          ? formatearFecha(fila.fechaPago)
                                          : "Seleccione"}
                                      </span>
                                      <CalendarIcon
                                        className="text-muted-foreground size-3.5 shrink-0"
                                        strokeWidth={1.8}
                                      />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent align="start" className="w-auto">
                                    <CalendarioFechaCuota
                                      value={fila.fechaPago}
                                      onSelect={(fecha) => {
                                        actualizarFilaEntrada(indice, "fechaPago", fecha)
                                        setCalendarioCuotaAbierto(null)
                                      }}
                                    />
                                  </PopoverContent>
                                </Popover>
                              ) : (
                                <input
                                  type="date"
                                  value={fila.fechaPago}
                                  disabled={
                                    ((financType === "Crédito directo" ||
                                      financType === "Mixto") &&
                                      fila.formaPago !== "Abono inicial") ||
                                    (usaDesembolsoBiess(financType) &&
                                      fila.formaPago === "Desembolso BIESS")
                                  }
                                  onChange={(e) =>
                                    actualizarFilaEntrada(
                                      indice,
                                      "fechaPago",
                                      e.target.value
                                    )
                                  }
                                  className="border-input bg-card w-full rounded-sm border px-2 py-1 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-50"
                                />
                              )}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="number"
                                value={fila.abonoLote}
                                disabled={
                                  (etiquetaCierreActual != null &&
                                    fila.formaPago === etiquetaCierreActual) ||
                                  (usaDesembolsoBiess(financType) &&
                                    fila.formaPago === "Desembolso BIESS")
                                }
                                onChange={(e) =>
                                  actualizarFilaEntrada(
                                    indice,
                                    "abonoLote",
                                    e.target.value
                                  )
                                }
                                className="border-input bg-card w-full rounded-sm border px-2 py-1 text-right font-mono text-sm outline-none disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </td>
                            {columnasAlicuota.map((_, indiceComponente) => (
                              <td key={indiceComponente} className="px-2 py-1.5">
                                <input
                                  type="number"
                                  value={fila.alicuotas[indiceComponente]?.valor ?? ""}
                                  onChange={(e) =>
                                    actualizarAlicuotaFila(
                                      indice,
                                      indiceComponente,
                                      e.target.value
                                    )
                                  }
                                  className="border-input bg-card w-full rounded-sm border px-2 py-1 text-right font-mono text-sm outline-none"
                                />
                              </td>
                            ))}
                            {esContadoLike(financType) && (
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  value={fila.escritura}
                                  onChange={(e) =>
                                    actualizarFilaEntrada(
                                      indice,
                                      "escritura",
                                      e.target.value
                                    )
                                  }
                                  className="border-input bg-card w-full rounded-sm border px-2 py-1 text-right font-mono text-sm outline-none"
                                />
                              </td>
                            )}
                            <td className="px-4.5 py-1.5 text-right font-mono text-sm font-bold">
                              {formatearMoneda(totalFila(fila))}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                value={fila.observaciones}
                                placeholder="Opcional"
                                onChange={(e) =>
                                  actualizarFilaEntrada(
                                    indice,
                                    "observaciones",
                                    e.target.value
                                  )
                                }
                                className="border-input bg-card w-full rounded-sm border px-2 py-1 text-sm outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Quitar fila ${indice + 1}`}
                                onClick={() => quitarFilaEntrada(indice)}
                              >
                                <Trash2
                                  className="text-destructive size-4"
                                  strokeWidth={1.8}
                                />
                              </Button>
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-muted/60">
                          <td className="px-4.5 py-2.75 font-extrabold">Total</td>
                          <td />
                          <td className="px-4.5 py-2.75 text-right font-mono font-extrabold">
                            {formatearMoneda(entradaTotal)}
                          </td>
                          {alicuotaComunalTotalPorColumna.map((total, indice) => (
                            <td
                              key={indice}
                              className="px-4.5 py-2.75 text-right font-mono font-extrabold"
                            >
                              {formatearMoneda(total)}
                            </td>
                          ))}
                          {esContadoLike(financType) && (
                            <td className="px-4.5 py-2.75 text-right font-mono font-extrabold">
                              {formatearMoneda(escrituraTotal)}
                            </td>
                          )}
                          <td className="text-accent-foreground px-4.5 py-2.75 text-right font-mono font-extrabold">
                            {formatearMoneda(totalCancelarTabla)}
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {cronograma.length > 0 && (
                  <div className="border-border overflow-hidden rounded-lg border">
                    <div className="border-border text-muted-foreground border-b px-4.5 py-3.5 text-xs font-bold tracking-wide">
                      CRONOGRAMA DE PAGOS — puedes editar el abono lote y la escritura (se
                      reparte sola entre las últimas 6 cuotas reales, a menos que fijes
                      una fila a mano); la fecha, el interés, el capital y la alícuota se
                      calculan automáticamente
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-sm">
                        <thead>
                          <tr className="bg-muted/60 text-muted-foreground text-[10.5px] font-bold tracking-wide">
                            <th className="px-4.5 py-2.75 text-left">MES</th>
                            <th className="px-4.5 py-2.75 text-left">FECHA</th>
                            <th className="px-4.5 py-2.75 text-left">INTERÉS</th>
                            <th className="px-4.5 py-2.75 text-left">CAPITAL</th>
                            <th className="px-4.5 py-2.75 text-left">ABONO LOTE</th>
                            {columnasAlicuotaCronograma.map((nombre, indice) => (
                              <th
                                key={indice}
                                className="px-4.5 py-2.75 text-left uppercase"
                              >
                                {nombre}
                              </th>
                            ))}
                            <th className="px-4.5 py-2.75 text-left">ESCRIT.</th>
                            <th className="px-4.5 py-2.75 text-left">CUOTA A CANCELAR</th>
                            <th className="px-4.5 py-2.75 text-left">SALDO</th>
                            <th className="px-2 py-2.75" />
                          </tr>
                        </thead>
                        <tbody className="font-mono text-[12.5px]">
                          {cronograma.map((fila, index) => (
                            <tr
                              // Incluye update_at en la key: los inputs de abono
                              // lote/alícuota/escritura son no controlados
                              // (defaultValue) — al regenerar, remonta la fila para
                              // que muestren los valores nuevos en vez de quedarse
                              // con lo último que el navegador tenía en pantalla.
                              key={`${fila.mes}-${refinanciamiento?.update_at ?? ""}`}
                              className={cn(
                                index < cronograma.length - 1 && "border-border border-b",
                                fila.sobrante && "bg-destructive/10 text-destructive"
                              )}
                            >
                              <td className="px-4.5 py-1.5 font-bold">
                                {fila.mes}
                                {fila.desembolso && (
                                  <span className="text-primary ml-1.5 text-[10px] font-bold tracking-wide">
                                    DESEMBOLSO BIESS
                                  </span>
                                )}
                                {fila.sobrante && (
                                  <span className="ml-1.5 text-[10px] font-bold tracking-wide">
                                    DE MÁS
                                  </span>
                                )}
                              </td>
                              <td
                                className={cn(
                                  "px-4.5 py-1.5",
                                  !fila.sobrante && "text-muted-foreground"
                                )}
                              >
                                {formatearFecha(fila.fecha)}
                              </td>
                              <td
                                className={cn(
                                  "px-4.5 py-1.5",
                                  !fila.sobrante && "text-muted-foreground"
                                )}
                              >
                                {formatearMoneda(fila.interes)}
                              </td>
                              <td
                                className={cn(
                                  "px-4.5 py-1.5",
                                  !fila.sobrante && "text-muted-foreground"
                                )}
                              >
                                {formatearMoneda(fila.capital)}
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  defaultValue={fila.abono}
                                  disabled={fila.sobrante || fila.desembolso}
                                  onBlur={(e) =>
                                    manejarEditarCuota(
                                      fila.mes,
                                      "abonoLote",
                                      e.currentTarget,
                                      fila.abono
                                    )
                                  }
                                  className="border-input bg-card w-24 rounded-sm border px-1.5 py-1 text-right font-mono text-xs outline-none disabled:cursor-not-allowed disabled:opacity-50"
                                />
                              </td>
                              {alicuotasDeFilaCronograma(fila).map(
                                (valor, indiceComponente) => (
                                  <td
                                    key={indiceComponente}
                                    className={cn(
                                      "px-4.5 py-1.5 text-right",
                                      !fila.sobrante && "text-muted-foreground"
                                    )}
                                  >
                                    {formatearMoneda(valor)}
                                  </td>
                                )
                              )}
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  defaultValue={fila.escritura}
                                  disabled={fila.sobrante || fila.desembolso}
                                  onBlur={(e) =>
                                    manejarEditarCuota(
                                      fila.mes,
                                      "escritura",
                                      e.currentTarget,
                                      fila.escritura
                                    )
                                  }
                                  className={cn(
                                    "border-input bg-card w-20 rounded-sm border px-1.5 py-1 text-right font-mono text-xs outline-none disabled:cursor-not-allowed disabled:opacity-50",
                                    fila.escrituraEditada && "border-primary"
                                  )}
                                />
                              </td>
                              <td className="px-4.5 py-1.5 font-bold">
                                {formatearMoneda(fila.cuota)}
                              </td>
                              <td className="px-4.5 py-1.5">
                                {formatearMoneda(fila.saldo)}
                              </td>
                              <td className="px-2 py-1.5">
                                {fila.sobrante && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Quitar fila de más — mes ${fila.mes}`}
                                    onClick={() => quitarFilaSobranteCronograma(fila.mes)}
                                  >
                                    <Trash2
                                      className="text-destructive size-4"
                                      strokeWidth={1.8}
                                    />
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-muted/60">
                            <td className="px-4.5 py-2.75 font-extrabold" colSpan={2}>
                              Total
                            </td>
                            <td className="px-4.5 py-2.75 text-left font-extrabold">
                              {formatearMoneda(totalesCronograma.interes)}
                            </td>
                            <td className="px-4.5 py-2.75 text-left font-extrabold">
                              {formatearMoneda(totalesCronograma.capital)}
                            </td>
                            <td className="px-4.5 py-2.75 text-left font-extrabold">
                              {formatearMoneda(totalesCronograma.abono)}
                            </td>
                            {alicuotaTotalPorColumnaCronograma.map((total, indice) => (
                              <td
                                key={indice}
                                className="px-4.5 py-2.75 text-left font-extrabold"
                              >
                                {formatearMoneda(total)}
                              </td>
                            ))}
                            <td className="px-4.5 py-2.75 text-left font-extrabold">
                              {formatearMoneda(totalesCronograma.escritura)}
                            </td>
                            <td className="text-accent-foreground px-4.5 py-2.75 text-left font-extrabold">
                              {formatearMoneda(totalesCronograma.cuota)}
                            </td>
                            <td colSpan={2} />
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {!cargando && !error && proceso && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4 sm:bottom-6 sm:px-6.5">
          <div className="bg-foreground text-background pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-3xl px-2 py-1.5 text-sm shadow-lg sm:flex-nowrap sm:gap-1.5 sm:rounded-full sm:px-3 sm:py-2">
            {/* Si el asesor cambia el tipo de refinanciamiento después de ya haber
                generado uno (ej. de "Crédito directo" a "Contado"), la tabla guardada
                pertenece al tipo anterior — cada tipo tiene reglas propias (Contado:
                5% fijo, sin cronograma, solo abono inicial + pago total), así que hay
                que tratarlo como si no se hubiera generado nada todavía y mostrar
                "Generar tabla" de nuevo, no "Regenerar". */}
            {refinanciamiento && refinanciamiento.financ_type === financType ? (
              <>
                {/* Contado/Crédito BIESS tienen una sola tabla (no hay una "entrada" y
                    un "cronograma" separados como en Crédito directo/Mixto) — mostrar
                    "Regenerar entradas" (reconstruye las filas desde abono inicial/N.º
                    de cuotas) y "Regenerar cuotas" (guarda lo que ya está en pantalla
                    en el backend) ahí es redundante y confuso, porque ahí no hay un
                    cronograma aparte que regenerar. Un solo botón "Regenerar tabla"
                    alcanza — y tiene que ser el que SÍ reconstruye las filas
                    (generarFilasEntrada), no el que solo guarda; "Guardar" ya se
                    encarga de persistir. */}
                {esContadoLike(financType) ? (
                  <button
                    type="button"
                    disabled={generando}
                    onClick={generarFilasEntrada}
                    title={entradasDesactualizadas ? AVISO_REGENERAR : undefined}
                    className={cn(
                      "hover:bg-background/15 relative flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold whitespace-nowrap transition-all duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 disabled:hover:bg-transparent sm:px-3.5 sm:text-sm",
                      entradasDesactualizadas && "bg-amber-500/25 text-amber-300"
                    )}
                  >
                    <RefreshCw className="size-3.5" strokeWidth={1.8} />
                    {entradasDesactualizadas && (
                      <span className="absolute -top-0.5 -right-0.5 size-2.5 animate-pulse rounded-full bg-amber-400" />
                    )}
                    Regenerar tabla
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={generando}
                      onClick={generarFilasEntrada}
                      title={entradasDesactualizadas ? AVISO_REGENERAR : undefined}
                      className={cn(
                        "hover:bg-background/15 relative flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold whitespace-nowrap transition-all duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 disabled:hover:bg-transparent sm:px-3.5 sm:text-sm",
                        entradasDesactualizadas && "bg-amber-500/25 text-amber-300"
                      )}
                    >
                      <RefreshCw className="size-3.5" strokeWidth={1.8} />
                      {entradasDesactualizadas && (
                        <span className="absolute -top-0.5 -right-0.5 size-2.5 animate-pulse rounded-full bg-amber-400" />
                      )}
                      Regenerar entradas
                    </button>
                    <span className="text-background/30 hidden sm:inline">|</span>
                    <button
                      type="button"
                      disabled={generando}
                      onClick={() => manejarGenerarTabla(false, true)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold whitespace-nowrap transition-all duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 sm:px-3.5 sm:text-sm",
                        cronogramaDesactualizado
                          ? "bg-brand-gradient animate-pulse text-white hover:opacity-90"
                          : "hover:bg-background/15 disabled:hover:bg-transparent"
                      )}
                    >
                      <Sparkles className="size-3.5" strokeWidth={1.8} />
                      {generando
                        ? "Regenerando…"
                        : cronogramaDesactualizado
                          ? "Regenerar cuotas (cambió la tabla)"
                          : "Regenerar cuotas"}
                    </button>
                  </>
                )}
                <span className="text-background/30 hidden sm:inline">|</span>
                <button
                  type="button"
                  disabled={generando}
                  onClick={abrirVerificacionGuardar}
                  className="hover:bg-background/15 flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-bold whitespace-nowrap transition-all duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 disabled:hover:bg-transparent sm:px-3.5 sm:text-sm"
                >
                  <Save className="size-3.5" strokeWidth={1.8} />
                  Guardar
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={generando}
                  onClick={() => manejarGenerarTabla(false, true)}
                  className="hover:bg-background/15 flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-bold whitespace-nowrap transition-all duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 disabled:hover:bg-transparent sm:px-3.5 sm:text-sm"
                >
                  <Sparkles className="size-3.5" strokeWidth={1.8} />
                  {generando ? "Generando…" : "Generar tabla"}
                </button>
                {/* Contado/Crédito BIESS no tienen cronograma con interés que revisar
                    (la tabla de entrada ya se arma sola apenas se completan los campos
                    del generador) — no hace falta forzar a pasar por "Generar tabla"
                    antes de "Guardar", que ya sabe crear el refinanciamiento si todavía
                    no existe (ver manejarGenerarTabla). Crédito directo/Mixto sí
                    generan un cronograma real (interés, cuotas) — ahí conviene que el
                    asesor lo vea/revise generándolo primero, antes de poder guardar. */}
                {esContadoLike(financType) && (
                  <>
                    <span className="text-background/30 hidden sm:inline">|</span>
                    <button
                      type="button"
                      disabled={generando}
                      onClick={abrirVerificacionGuardar}
                      className="hover:bg-background/15 flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-bold whitespace-nowrap transition-all duration-150 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 disabled:hover:bg-transparent sm:px-3.5 sm:text-sm"
                    >
                      <Save className="size-3.5" strokeWidth={1.8} />
                      Guardar
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <PromocionesSheet
        abierto={gestionarPromocionesAbierto}
        onCerrar={() => setGestionarPromocionesAbierto(false)}
        onCambio={recargarPromocionesActivas}
      />

      <Sheet
        open={verificacionAbierta}
        onOpenChange={(valor) => !valor && setVerificacionAbierta(false)}
      >
        <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
          <SheetHeader className="border-border border-b p-5">
            <SheetTitle>Verificación antes de guardar</SheetTitle>
            <SheetDescription>
              {problemasVerificacion.length > 0
                ? `Se encontraron ${problemasVerificacion.length} punto${problemasVerificacion.length > 1 ? "s" : ""} a revisar antes de guardar como ingresado.`
                : "No se encontró nada raro — el refinanciamiento está listo para guardarse."}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-3 p-5">
            {problemasVerificacion.length > 0 ? (
              problemasVerificacion.map((problema, indice) => (
                <div
                  key={indice}
                  className={cn(
                    "flex flex-col gap-2.5 rounded-md border p-3.5",
                    problema.bloqueante
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-border bg-destructive/5"
                  )}
                >
                  <p className="text-sm">{problema.mensaje}</p>
                  {problema.accion && (
                    <Button
                      type="button"
                      variant={problema.bloqueante ? "default" : "outline"}
                      size="sm"
                      className={cn(problema.bloqueante && "self-start")}
                      onClick={() => {
                        problema.accion!.ejecutar()
                        setReverificar((n) => n + 1)
                      }}
                    >
                      {problema.accion.etiqueta}
                    </Button>
                  )}
                </div>
              ))
            ) : (
              <div className="border-border flex items-center gap-2.5 rounded-md border p-3.5 text-sm">
                <CheckCircle2
                  className="text-status-disponible-fg size-4 shrink-0"
                  strokeWidth={1.8}
                />
                Todo correcto.
              </div>
            )}
          </div>

          <SheetFooter className="border-border border-t p-5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVerificacionAbierta(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={generando || problemasVerificacion.some((p) => p.bloqueante)}
              onClick={confirmarGuardadoFinal}
            >
              {generando
                ? "Guardando…"
                : problemasVerificacion.some((p) => p.bloqueante)
                  ? "Regenera las cuotas primero"
                  : problemasVerificacion.length > 0
                    ? "Guardar de todas formas"
                    : "Guardar"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
