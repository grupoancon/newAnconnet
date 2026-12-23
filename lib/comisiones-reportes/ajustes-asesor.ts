export type TipoAjusteAsesor = "ADICIONAL" | "DESCUENTO";
export type EstadoAjusteAsesor = "ACTIVO" | "COMPLETADO" | "CANCELADO";
export type EstadoCuotaAjuste = "PENDIENTE" | "APLICADO" | "OMITIDO";

/** Máximo de pagos/cuotas permitidos por ajuste de asesor. */
export const MAX_CUOTAS_AJUSTE = 6;

export function mesPad(mes: string | number): string {
  return mes.toString().padStart(2, "0");
}

export function normalizeAsesorKey(nombre: string): string {
  return (nombre || "").trim().toUpperCase().replace(/\s+/g, " ");
}

/** Suma n meses a partir de mes/año (mes 1-12). */
export function sumarMeses(
  mes: number,
  anio: number,
  offset: number
): { mes: string; anio: string } {
  let m = mes + offset;
  let a = anio;
  while (m > 12) {
    m -= 12;
    a += 1;
  }
  while (m < 1) {
    m += 12;
    a -= 1;
  }
  return { mes: mesPad(m), anio: String(a) };
}

/** Mes calendario anterior al de la fecha dada (por defecto hoy). */
export function getMesAnterior(fecha = new Date()): { mes: string; anio: string } {
  return sumarMeses(fecha.getMonth() + 1, fecha.getFullYear(), -1);
}

/** Divide monto_total en numCuotas partes (resto en la última). */
export function dividirEnCuotas(
  montoTotal: number,
  numCuotas: number,
  montosManuales?: number[]
): number[] {
  const n = Math.min(MAX_CUOTAS_AJUSTE, Math.max(1, numCuotas));
  const total = Math.round(montoTotal * 100) / 100;

  if (montosManuales && montosManuales.length === n) {
    const sum = montosManuales.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - total) > 0.02) {
      throw new Error(
        `La suma de cuotas (${sum.toFixed(2)}) debe coincidir con el monto total (${total.toFixed(2)}).`
      );
    }
    return montosManuales.map((m) => Math.round(m * 100) / 100);
  }

  const base = Math.floor((total * 100) / n) / 100;
  const cuotas = Array(n).fill(base);
  const asignado = base * (n - 1);
  cuotas[n - 1] = Math.round((total - asignado) * 100) / 100;
  return cuotas;
}

export function generarPlanCuotas(input: {
  monto_total: number;
  num_cuotas: number;
  mes_inicio: string | number;
  anio_inicio: string | number;
  montos_cuotas?: number[];
}): { numero_cuota: number; monto: number; mes_aplicar: string; anio_aplicar: string }[] {
  const mesIni = parseInt(mesPad(input.mes_inicio), 10);
  const anioIni = parseInt(String(input.anio_inicio), 10);
  const montos = dividirEnCuotas(
    input.monto_total,
    input.num_cuotas,
    input.montos_cuotas
  );

  return montos.map((monto, i) => {
    const { mes, anio } = sumarMeses(mesIni, anioIni, i);
    return {
      numero_cuota: i + 1,
      monto,
      mes_aplicar: mes,
      anio_aplicar: anio,
    };
  });
}

/** Monto con signo: positivo adicional, negativo descuento. */
export function montoConSigno(tipo: TipoAjusteAsesor, monto: number): number {
  const abs = Math.abs(monto);
  return tipo === "DESCUENTO" ? -abs : abs;
}

export interface ResumenAjustesAsesor {
  adicionales: number;
  descuentos: number;
  neto: number;
  detalle: import("./tipos").AjustePeriodoLinea[];
}

/** Agrupa líneas de ajuste del período por asesor_key. */
export function agruparAjustesPorAsesor(
  lineas: import("./tipos").AjustePeriodoLinea[]
): Record<string, ResumenAjustesAsesor> {
  const map: Record<string, ResumenAjustesAsesor> = {};

  for (const l of lineas) {
    const key = l.asesor_key;
    if (!map[key]) {
      map[key] = { adicionales: 0, descuentos: 0, neto: 0, detalle: [] };
    }
    map[key].detalle.push(l);
    if (l.monto_signed >= 0) map[key].adicionales += l.monto_signed;
    else map[key].descuentos += Math.abs(l.monto_signed);
    map[key].neto += l.monto_signed;
  }

  return map;
}
