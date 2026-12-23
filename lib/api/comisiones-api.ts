// Wrappers tipados sobre los endpoints de comisiones (`/comisiones/*` en el backend).
// Todas las llamadas van con `credentials: "include"`: el backend identifica al actor
// via la cookie de sesion.

import { avisarSiSesionVencida } from "@/lib/api/sesion-vencida"

const COMISIONES_BASE_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/comisiones`
const TIMEOUT_MS = 60_000

export class ComisionesApiError extends Error {
  status: number
  code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = "ComisionesApiError"
    this.status = status
    this.code = code
  }
}

export type EstadoPeriodo = "ABIERTO" | "CERRADO"

export type PeriodoComision = {
  id: number
  mes: string
  anio: string
  fechaCarga: string
  observaciones: string | null
  totalRegistros: number
  ultimoPreliminar: number | null
  estado: EstadoPeriodo
}

export type CierreComision = {
  mes: string
  anio: string
  totalRegistros: number
  totalComisiones: number
  fechaCierre: string | null
  observaciones: string | null
}

export type PeriodosRespuesta = {
  periodos: PeriodoComision[]
  cierres: CierreComision[]
}

export type VentaComision = {
  // offert_id del proceso de venta (o "A-<id>" si se cargó a mano).
  id: string
  guardada: boolean
  // Venta de un mes anterior (ya cerrado) que quedó sin guardar: se liquida en este.
  rezagada: boolean
  estado: string
  fecha: string | null
  cliente: string
  lote: string
  proyecto: string
  asesor: string
  precio: number
  lugar: "oficina" | "pto_quito" | ""
  tipoVenta: string
  contacto: string
  compartida: string
  asesor1Empresa: string
  asesor1Porc: number
  asesor2: string
  asesor2Empresa: string
  asesor2Porc: number
  asesor3: string
  asesor3Empresa: string
  asesor3Porc: number
  asesor4: string
  asesor4Empresa: string
  asesor4Porc: number
  empresa1: string
  empresa1Porc: number
  empresa2: string
  empresa2Porc: number
  mesPeriodo: string | null
  anioPeriodo: string | null
}

export type GuardarVentaDatos = {
  vta_oferta: string | null
  vta_fechacompra: string | null
  vta_cliente: string
  vta_lugar: string
  vta_lote: string
  vta_precio: number
  vta_tipoventa: string
  vta_contacto: string
  vta_asesor1: string
  vta_estado: string
  vta_ase1empresa: string
  vta_ase1porc: number
  vta_asesor2: string
  vta_ase2empresa: string
  vta_ase2porc: number
  vta_asesor3: string
  vta_ase3empresa: string
  vta_ase3porc: number
  vta_asesor4: string
  vta_ase4empresa: string
  vta_ase4porc: number
  vta_empresa1: string
  vta_empporc1: number
  vta_empresa2: string
  vta_empporc2: number
  vta_compartida: string
  mes: string
  anio: string
}

export type AbonoCarga = { lote: string; cliente: string; valor: number }

export type PreliminaresPeriodo = {
  periodoId: number | null
  preliminares: number[]
  cerrado: boolean
}

// Fila del grid de procesamiento: mismos nombres de campo que las tablas de comisiones.
export type FilaComision = {
  row_id?: string
  id?: number
  inmueble: string
  proyecto: string
  cliente: string
  precio_venta: number
  diez_porciento: number
  anterior: number
  actual: number
  abono_mes: number
  comision_ic: number
  porcentaje_ic_x_lote: number
  pagada_ic: number
  por_pagar_ic: number
  saldo_ic: number
  comision_ig: number
  porcentaje_ig_x_lote: number
  pagada_ig: number
  por_pagar_ig: number
  saldo_ig: number
  comision_asesor1: number
  porcentaje_comision1: number
  pagada_a1: number
  por_pagar_asesor1: number
  saldo_a1: number
  asesor1: string
  empresa1: string
  comision_asesor2: number
  porcentaje_comision2: number
  pagada_a2: number
  por_pagar_asesor2: number
  saldo_a2: number
  asesor2: string
  empresa2: string
  comision_asesor3: number
  porcentaje_comision3: number
  pagada_a3: number
  por_pagar_asesor3: number
  saldo_a3: number
  asesor3: string
  empresa3: string
  comision_asesor4: number
  porcentaje_comision4: number
  pagada_a4: number
  por_pagar_asesor4: number
  saldo_a4: number
  asesor4: string
  empresa4: string
  observaciones: string
  comision_sup: number
  porcentaje_supervisor: number
  pagada_sup: number
  por_pagar_superv: number
  saldo_sup: number
  estado: string
  fecha_desde?: string | null
  fecha_hasta?: string | null
  is_historico_pendiente?: boolean
  is_nueva_venta?: boolean
  is_cambio?: boolean
  skip_abono_calc?: boolean
}

export type GeneracionComisiones = {
  data: FilaComision[]
  abonosPreliminarUsado: number | null
  // Solo al generar desde cero: mes del que salen los saldos.
  base?: {
    mes: string
    anio: string
    cerrado: boolean
    hayPrevios: boolean
    lotes: number
  }
}

export type DatosCierre = {
  rows: FilaComision[]
  mes_comision: string
  anio_comision: string
  fecha_desde: string | null
  fecha_hasta: string | null
}

async function comisionesFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${COMISIONES_BASE_URL}${path}`, {
      ...options,
      credentials: "include",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ComisionesApiError("El servidor tardó demasiado en responder", 0)
    }
    throw new ComisionesApiError("No se pudo conectar con el servidor", 0)
  } finally {
    clearTimeout(timeoutId)
  }

  const esJson = response.headers.get("content-type")?.includes("application/json")
  const cuerpo = esJson ? await response.json().catch(() => null) : null
  if (!response.ok) {
    avisarSiSesionVencida(response.status)
    const mensaje = Array.isArray(cuerpo?.message)
      ? cuerpo.message.join(", ")
      : cuerpo?.message
    throw new ComisionesApiError(
      mensaje ?? cuerpo?.error ?? response.statusText ?? "Error desconocido",
      response.status,
      cuerpo?.code
    )
  }
  return cuerpo as T
}

function consulta(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") q.set(k, String(v))
  }
  return `?${q.toString()}`
}

// GET /comisiones/periodos
export function listarPeriodos() {
  return comisionesFetch<PeriodosRespuesta>("/periodos")
}

// PATCH /comisiones/periodos/:id/observaciones
export function guardarObservacionesPeriodo(id: number, observaciones: string) {
  return comisionesFetch<{ observaciones: string }>(`/periodos/${id}/observaciones`, {
    method: "PATCH",
    body: JSON.stringify({ observaciones }),
  })
}

// GET /comisiones/ventas?mes=&anio=
export function listarVentasMes(mes: string, anio: string) {
  return comisionesFetch<VentaComision[]>(`/ventas${consulta({ mes, anio })}`)
}

// POST /comisiones/ventas
export function guardarVentaComision(datos: GuardarVentaDatos) {
  return comisionesFetch<{ ok: boolean; mensaje: string }>("/ventas", {
    method: "POST",
    body: JSON.stringify(datos),
  })
}

// GET /comisiones/abonos/ultimo?mes=&anio=
export function ultimaCargaAbonos(mes: string, anio: string) {
  return comisionesFetch<{ max: number }>(`/abonos/ultimo${consulta({ mes, anio })}`)
}

// POST /comisiones/abonos
// "preliminar": número de carga. El siguiente (última + 1) es una carga nueva; uno que
// ya existe reemplaza esa carga.
export function cargarAbonos(
  mes: string,
  anio: string,
  abonos: AbonoCarga[],
  preliminar?: number
) {
  return comisionesFetch<{ preliminar: number; total: number }>("/abonos", {
    method: "POST",
    body: JSON.stringify({ mes, anio, abonos, preliminar }),
  })
}

// GET /comisiones/procesamiento/preliminares?mes=&anio=
export function listarPreliminares(mes: string, anio: string) {
  return comisionesFetch<PreliminaresPeriodo>(
    `/procesamiento/preliminares${consulta({ mes, anio })}`
  )
}

// GET /comisiones/procesamiento/generar?mes=&anio=&preliminar=
export function generarComisiones(
  mes: string,
  anio: string,
  preliminar: number | "todos"
) {
  return comisionesFetch<GeneracionComisiones>(
    `/procesamiento/generar${consulta({ mes, anio, preliminar })}`
  )
}

// POST /comisiones/procesamiento/preliminar
export function guardarPreliminar(datos: DatosCierre) {
  return comisionesFetch<{ preliminar: number; total: number }>(
    "/procesamiento/preliminar",
    {
      method: "POST",
      body: JSON.stringify(datos),
    }
  )
}

// POST /comisiones/procesamiento/cierre
export function cerrarComisiones(datos: DatosCierre) {
  return comisionesFetch<{
    periodoId: number
    totalCierre: number
    retiradosOmitidos: number
    totalMes: number
    /** Cuotas de descuentos / adicionales de asesores que quedaron aplicadas. */
    cuotasAplicadas: number
  }>("/procesamiento/cierre", {
    method: "POST",
    body: JSON.stringify(datos),
  })
}

// GET /comisiones/reportes/liquidacion?mes=&anio=&preliminar=CIERRE|N — filas del cierre
// definitivo o de un preliminar (sin retirados) y los ajustes del período, para los
// reportes PDF / Excel de liquidación (lib/comisiones-reportes).
export function obtenerReporteLiquidacion(
  mes: string,
  anio: string,
  preliminar: "CIERRE" | number
) {
  return comisionesFetch<{
    filas: Record<string, unknown>[]
    ajustes: import("@/lib/comisiones-reportes/tipos").AjustePeriodoLinea[]
  }>(`/reportes/liquidacion${consulta({ mes, anio, preliminar: String(preliminar) })}`)
}

// ── Cambios de lote ──────────────────────────────────────────────────────────
// Se registra el cambio del lote ya pagado de un asesor por el lote nuevo; al procesar
// el mes solo se liquida la diferencia de comisión (comisiones_cambios).

// Lote ya vendido del asesor, con lo cancelado por concepto (para el cálculo).
export type LotePagadoCambio = Record<string, unknown> & {
  inmueble: string
  cliente: string | null
  precio_venta: number
  estado: string
  fecha: string | null
  mes_comision: string | null
  anio_comision: string | null
  total_pagado_lote: number
}

export type LoteNuevoCambio = {
  id: string
  cliente: string | null
  lote: string
  asesor: string | null
  precio: number
  fecha: string | null
  origen: "Cambio de lote" | "Venta" | "En proceso"
  lote_origen: string | null
}

export type CambioRegistrado = {
  id: number
  lote_anterior: string
  lote_nuevo: string
  cliente: string | null
  asesor: string | null
  precio_anterior: string
  precio_nuevo: string
  diferencia_precio: string
  total_pagado: string
  total_comision_nueva: string
  total_diferencia: string
  observaciones: string | null
  usuario: string | null
  fecha_registro: string
}

export function listarAsesoresCambios() {
  return comisionesFetch<string[]>("/cambios/asesores")
}

export function listarLotesPagados(asesor: string, lote?: string, cliente?: string) {
  return comisionesFetch<LotePagadoCambio[]>(
    `/cambios/pagados${consulta({ asesor, lote, cliente })}`
  )
}

export function listarLotesNuevos(asesor: string, q?: string) {
  return comisionesFetch<LoteNuevoCambio[]>(`/cambios/nuevos${consulta({ asesor, q })}`)
}

export function listarCambios() {
  return comisionesFetch<CambioRegistrado[]>("/cambios")
}

export function registrarCambioLote(datos: {
  lotePagado: LotePagadoCambio
  loteNuevo: LoteNuevoCambio
  precioNuevo: number
  observaciones: string
}) {
  return comisionesFetch<{ id: number; mensaje: string }>("/cambios", {
    method: "POST",
    body: JSON.stringify(datos),
  })
}

// ── Saldos de asesores (antes "Pendientes asesores") ─────────────────────────

export type OrigenSaldoAsesor = "SALDO" | "PRELIMINAR" | "VENTA" | "CAMBIO"

export type SaldoAsesorLinea = {
  asesor: string
  empresa: string
  inmueble: string
  proyecto: string
  cliente: string
  precio_venta: number
  abono_realizado: number
  comision: number
  pagada: number
  saldo: number
  a_recibir: number
  porcentaje: number
  estado_lote: string
  mes_ultimo: string
  anio_ultimo: string
  observaciones: string
  origen: OrigenSaldoAsesor
}

export type SaldosAsesoresRespuesta = {
  lineas: SaldoAsesorLinea[]
  resumen: {
    asesor: string
    empresa: string
    lotes: number
    total_saldo: number
    total_a_recibir: number
  }[]
  asesores: string[]
  periodo: { mes: string; anio: string; etiqueta: string }
  periodoCierre: { mes: string; anio: string; etiqueta: string } | null
  ultimoPreliminar: number | null
  preliminarAbonos: number | null
  generado: string
}

// GET /comisiones/saldos-asesores — saldos del último cierre + lo que cada asesor recibe
// en el período abierto (preliminar, ventas sin preliminar y cambios de lote).
export function obtenerSaldosAsesores(mes?: string, anio?: string) {
  return comisionesFetch<SaldosAsesoresRespuesta>(
    `/saldos-asesores${consulta({ mes, anio })}`
  )
}

// ── Dashboard de comisiones (reporte de /reportes) ──────────────────────────

export type GrupoLiquidado = {
  clave: string
  etiqueta: string
  asesoresIC: number
  asesoresIG: number
  inmobiliariaIC: number
  inmobiliariaIG: number
  supervisor: number
  asesores: number
  inmobiliaria: number
  total: number
  lotes: number
}

export type ResumenVentasItem = {
  clave: string
  etiqueta: string
  cantidad: number
  monto: number
}

export type ReporteLiquidado = {
  kpis: {
    asesoresIC: number
    asesoresIG: number
    inmobiliariaIC: number
    inmobiliariaIG: number
    supervisor: number
    totalAsesores: number
    totalInmobiliaria: number
    totalPagado: number
    lotes: number
    mesesConCierre: number
    proyectos: number
    empresas: number
  }
  porMes: GrupoLiquidado[]
  porProyecto: GrupoLiquidado[]
  porEmpresa: GrupoLiquidado[]
  asesoresSeries: string[]
  porAsesorMes: { mes: string; valores: Record<string, number> }[]
  opciones: { proyectos: string[]; empresas: string[]; anios: number[] }
}

export type DashboardComisiones = {
  anio: number
  anios: number[]
  liquidado: ReporteLiquidado
  ventas: {
    porTipoVenta: ResumenVentasItem[]
    porDatoVenta: ResumenVentasItem[]
    porVentaEn: ResumenVentasItem[]
    porMes: ResumenVentasItem[]
    totales: { ventas: number; monto: number }
  }
}

// GET /comisiones/dashboard?anio= — liquidado en los cierres del año + resumen de ventas.
export function obtenerDashboardComisiones(anio: string) {
  return comisionesFetch<DashboardComisiones>(`/dashboard${consulta({ anio })}`)
}

export type FiltrosReportePagado = {
  mesDesde: string
  anioDesde: string
  mesHasta: string
  anioHasta: string
  proyecto?: string
  empresa?: string
}

// GET /comisiones/reportes/pagado — "Comisiones pagadas" (botón Reporte del dashboard).
export function obtenerReportePagado(filtros: FiltrosReportePagado) {
  return comisionesFetch<ReporteLiquidado>(`/reportes/pagado${consulta(filtros)}`)
}

export type AsesorLoteHistorial = {
  slot: number
  nombre: string
  empresa: string
  porcentaje: number
}

// Por qué un cliente dejó su lote.
export type MotivoSalidaLote = "RETIRADO" | "CAMBIO DE LOTE" | "CESIÓN"

export type VentaAnteriorLote = {
  cliente: string
  motivo: MotivoSalidaLote
  desde: string
  hasta: string
  asesores: AsesorLoteHistorial[]
  abono: number
  /** Comisión pagada con ese cliente. */
  pagado: number
}

export type LoteRetirado = VentaAnteriorLote & {
  lote: string
  proyecto: string
  /** null si no hay otra venta en los cierres. */
  clienteActual: string | null
}

export type HistorialLote = {
  encontrado: boolean
  lote: string
  message?: string
  resumen: {
    cliente: string
    proyecto: string
    precio_venta: number
    estado: string
    abono_actual: number
    periodos: number
    totalPagadoHistorico: number
    ventaCompartida: boolean
    asesores: AsesorLoteHistorial[]
    /** Con valor si el último cliente también dejó el lote. */
    motivoSalida: MotivoSalidaLote | null
    ventasAnteriores: VentaAnteriorLote[]
  } | null
  historial: {
    id: string
    mes: number
    anio: number
    periodoLabel: string
    preliminar: string
    estado: string
    cliente: string
    proyecto: string
    precio_venta: number
    actual: number
    abono_mes: number
    asesores: AsesorLoteHistorial[]
    ventaCompartida: boolean
    totalPagadoPeriodo: number
    /** Comisión que no se pagó en ese cierre por estar PENDIENTE. */
    retenido: number
    motivoSalida: MotivoSalidaLote | null
    pagos: {
      rol: string
      nombre: string
      empresa: string
      porcentaje: number
      comision: number
      pagada: number
      por_pagar: number
      /** Lo que se pagó en ese mes. */
      pagado_mes: number
      /** Suma de los pagos de cada mes hasta ese cierre. */
      pagado_acumulado: number
      saldo: number
    }[]
  }[]
}

// GET /comisiones/reportes/historial-lote?lote= — pagos de un lote en cada cierre.
export function obtenerHistorialLote(lote: string) {
  return comisionesFetch<HistorialLote>(`/reportes/historial-lote${consulta({ lote })}`)
}

// GET /comisiones/reportes/lotes-retirados — clientes que dejaron su lote.
export function listarLotesRetirados() {
  return comisionesFetch<LoteRetirado[]>("/reportes/lotes-retirados")
}

export function sugerirLotesHistorial(texto: string) {
  return comisionesFetch<string[]>(
    `/reportes/historial-lote${consulta({ lote: texto, sugerir: "1" })}`
  )
}

// ── Ajustes a asesores ───────────────────────────────────────────────────────

export type TipoAjuste = "ADICIONAL" | "DESCUENTO"

export type AjusteAsesor = {
  id: number
  asesor: string
  empresa: string | null
  tipo: TipoAjuste
  montoTotal: number
  numCuotas: number
  motivo: string | null
  estado: "ACTIVO" | "COMPLETADO" | "CANCELADO"
  creadoPor: string | null
  fechaCreacion: string
  cuotas: {
    numero: number
    monto: number
    mes: string
    anio: string
    estado: "PENDIENTE" | "APLICADO" | "OMITIDO"
    fechaAplicacion: string | null
  }[]
}

export type AjustesRespuesta = {
  ajustes: AjusteAsesor[]
  asesores: { nombre: string; empresa: string | null }[]
  /** Primer período sin cerrar: desde ahí puede empezar un ajuste. */
  inicio: { mes: string; anio: string }
}

// GET /comisiones/ajustes
export function listarAjustes() {
  return comisionesFetch<AjustesRespuesta>("/ajustes")
}

// POST /comisiones/ajustes — `montos` solo si las cuotas no son iguales.
export function crearAjuste(datos: {
  asesor: string
  empresa: string
  tipo: TipoAjuste
  montoTotal: number
  numCuotas: number
  mes: string
  anio: string
  motivo: string
  montos?: number[]
}) {
  return comisionesFetch<{ id: number }>("/ajustes", { method: "POST", body: JSON.stringify(datos) })
}

// PATCH /comisiones/ajustes/:id/cancelar — omite las cuotas que faltan.
export function cancelarAjuste(id: number) {
  return comisionesFetch<{ id: number; estado: string; cuotasOmitidas: number }>(
    `/ajustes/${id}/cancelar`,
    { method: "PATCH" }
  )
}

// ── Abonos directo de SAP ────────────────────────────────────────────────────

// "venta": guardada en Ventas del mes. No entran al cálculo hasta guardarse ahí:
// "por_guardar" (aparece, sin datos de comisión) y "solo_sap" (ni aparece).
// "pendiente": saldo de meses anteriores o cambio de lote.
export type OrigenLoteSap = "pendiente" | "venta" | "por_guardar" | "solo_sap"
export type LoteActivoSap = { lote: string; cliente: string; origen: OrigenLoteSap }

export type LotesAbonosSap = {
  // Lotes con comisión pendiente y ventas del mes activos en SAP, con su cliente actual.
  lotes: LoteActivoSap[]
  // Pendientes de comisión que SAP no tiene activos (retirados o con otro nombre).
  sinOrden: LoteActivoSap[]
  // Última carga hasta el período pedido, para comparar.
  anterior: {
    mes: string | null
    anio: string | null
    preliminar: number | null
    filas: AbonoCarga[]
  }
}

export type LoteSapLeido = LoteActivoSap & {
  valor: number
  // Pagos en el lote a nombre de otra persona: no se suman.
  otros: { cliente: string; valor: number }[]
  error?: string
}

// GET /comisiones/abonos/sap/lotes?mes=&anio=
export function obtenerLotesAbonosSap(mes: string, anio: string) {
  return comisionesFetch<LotesAbonosSap>(`/abonos/sap/lotes${consulta({ mes, anio })}`)
}

// GET /comisiones/abonos/sap/ventas?mes=&anio= — ventas del mes que solo están en SAP.
export type VentaSap = { lote: string; cliente: string; fecha: string }

export function ventasSinRegistrarSap(mes: string, anio: string) {
  return comisionesFetch<VentaSap[]>(`/abonos/sap/ventas${consulta({ mes, anio })}`)
}

// POST /comisiones/abonos/sap/leer — solo lee, hasta 20 lotes por llamada.
export function leerAbonosSap(lotes: LoteActivoSap[], hasta: string) {
  return comisionesFetch<Omit<LoteSapLeido, "origen">[]>("/abonos/sap/leer", {
    method: "POST",
    body: JSON.stringify({ lotes, hasta }),
  })
}
