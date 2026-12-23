/** Utilidades puras (sin DB) para filtrar lotes en reportes de comisiones. */

export function esLoteRetirado(estado: unknown): boolean {
  return String(estado ?? "").toUpperCase().trim() === "RETIRADO";
}

export function excluirLotesRetirados<T extends { estado?: unknown }>(
  rows: T[]
): T[] {
  return rows.filter((r) => !esLoteRetirado(r.estado));
}

export const SQL_EXCLUIR_RETIRADOS =
  "AND UPPER(TRIM(COALESCE(estado, ''))) <> 'RETIRADO'";

const EPS = 0.005;

/**
 * Lotes que deben aparecer en el detalle “a pagar” del período
 * (asesor / proyectos / IC-IG).
 *
 * Incluye PAGO PARCIAL / PAGO COMPLETO / POR PAGAR, y SALDO con monto
 * por pagar. PENDIENTE nunca entra al detalle a pagar (aunque tenga un
 * monto calculado): va solo al reporte de pendientes/saldos y, en el
 * reporte por proyecto, se muestra resaltado.
 */
export function esLoteAPagarPeriodo(
  estado: unknown,
  montoAPagar: number = 0
): boolean {
  if (esLoteRetirado(estado)) return false;
  const tieneMonto = (Number(montoAPagar) || 0) > EPS;

  const e = String(estado ?? "")
    .trim()
    .toUpperCase();
  if (e === "PENDIENTE" || e === "") return false;
  if (tieneMonto && (
    e === "PAGO PARCIAL" ||
    e === "PAGO COMPLETO" ||
    e === "POR PAGAR"
  )) {
    return true;
  }
  // SALDO (u otro) solo si hay monto a cancelar en el período
  return (Number(montoAPagar) || 0) > EPS;
}

/** Suma de por_pagar de una fila cruda de comisión. */
export function totalPorPagarRaw(r: Record<string, unknown>): number {
  const n = (k: string) => parseFloat(String(r[k] ?? 0)) || 0;
  return (
    n("por_pagar_asesor1") +
    n("por_pagar_asesor2") +
    n("por_pagar_asesor3") +
    n("por_pagar_asesor4") +
    n("por_pagar_ic") +
    n("por_pagar_ig") +
    n("por_pagar_superv") +
    n("por_pagar_supervisor")
  );
}

export function esRawRowAPagarPeriodo(r: Record<string, unknown>): boolean {
  if (esLoteRetirado(r.estado)) return false;
  const saldo = [
    "saldo_asesor1", "saldo_asesor2", "saldo_asesor3", "saldo_asesor4",
    "saldo_a1", "saldo_a2", "saldo_a3", "saldo_a4",
    "saldo_ic", "saldo_ig", "saldo_sup", "saldo_supervisor",
  ].reduce((sum, key) => sum + (parseFloat(String(r[key] ?? 0)) || 0), 0);
  const estado = String(r.estado ?? "").trim().toUpperCase();
  return totalPorPagarRaw(r) > EPS || saldo > EPS || estado === "PENDIENTE" || estado === "SALDO";
}

/**
 * Fila cruda que se liquida efectivamente en el período, para los RESÚMENES
 * "a pagar" (comisión por proyecto / empresa, totales IC-IG): igual que
 * esRawRowAPagarPeriodo pero EXCLUYE los lotes PENDIENTE, que no se pagan.
 * Los detalles por proyecto sí muestran los pendientes (resaltados); estos
 * totales, no.
 */
export function esRawRowAPagarPeriodoEstricto(r: Record<string, unknown>): boolean {
  if (!esRawRowAPagarPeriodo(r)) return false;
  const estado = String(r.estado ?? "").trim().toUpperCase();
  return estado !== "PENDIENTE" && estado !== "";
}

/** Lotes que van al reporte de pendientes y saldos (no al detalle de asesores). */
export function esLotePendienteOSaldoReporte(
  estado: unknown,
  montoAPagar: number = 0
): boolean {
  if (esLoteRetirado(estado)) return false;
  const e = String(estado ?? "")
    .trim()
    .toUpperCase();
  if (e === "PENDIENTE" || e === "") return true;
  if (e === "SALDO") return !esLoteAPagarPeriodo(e, montoAPagar);
  return false;
}

/**
 * Fila (lote + asesor) que debe constar en el reporte de PENDIENTES Y SALDOS
 * (preliminar y cierre): todo lote que NO se liquida en el período —es decir,
 * que no entra al detalle "a pagar" por asesor— y que aún tiene algo
 * pendiente: trámite PENDIENTE o saldo por cobrar (> 0).
 */
export function esFilaPendienteOSaldoReporte(
  estado: unknown,
  montoAPagar: number = 0,
  saldo: number = 0
): boolean {
  if (esLoteRetirado(estado)) return false;
  // Si se le paga algo en el período va al detalle por asesor, no aquí.
  if (esLoteAPagarPeriodo(estado, montoAPagar)) return false;
  const e = String(estado ?? "")
    .trim()
    .toUpperCase();
  if (e === "PENDIENTE" || e === "") return true;
  return (Number(saldo) || 0) > EPS;
}

/**
 * Estado a mostrar en los reportes por asesor.
 * PENDIENTE y RETIRADO se conservan. Para los demás casos, el estado de
 * pago corresponde al saldo individual del asesor: saldo cero es pago
 * completo y cualquier saldo pendiente es pago parcial.
 */
export function estadoParaReporte(
  estado: unknown,
  saldo: number = 0
): string {
  const e = String(estado ?? "")
    .trim()
    .toUpperCase();
  if (esLoteRetirado(e)) return "RETIRADO";
  if (e === "PENDIENTE" || e === "") return "PENDIENTE";
  return Math.abs(Number(saldo) || 0) <= EPS
    ? "PAGO COMPLETO"
    : "PAGO PARCIAL";
}
