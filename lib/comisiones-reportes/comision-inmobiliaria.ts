/** Cálculo unificado de la columna Comisión Inmobiliaria en reportes PDF/Excel. */

import { esRawRowAPagarPeriodoEstricto } from "./filtros";

export type ComisionInmobiliariaCols = {
  comision: number;
  pagada: number;
  porPagar: number;
  saldo: number;
  /** Resaltar fila en el reporte por proyecto: lote PENDIENTE, o SALDO sin montos a cancelar. */
  highlightPendiente: boolean;
};

const round2 = (n: number) => {
  const res = Math.round((n + Number.EPSILON) * 100) / 100;
  return res === 0 ? 0 : res;
};

const toNum = (v: unknown) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

/** Normaliza IC/IG al nombre de grupo usado en hojas por proyecto. */
export function normalizeEmpresaGrupo(emp: string): string {
  const e = (emp || "").toUpperCase().trim();
  if (!e) return "SIN EMPRESA";
  if (e === "IC" || e.includes("INMOCONS")) return "INMOCONSTRUCCIONES";
  if (e === "IG" || e.includes("INMOG") || e.includes("GESTI")) return "INMOGESTION";
  return e;
}

export function isEmpresaInmogestion(empresaGrupo: string): boolean {
  return normalizeEmpresaGrupo(empresaGrupo) === "INMOGESTION";
}

function pickInmobiliariaFields(
  row: Record<string, unknown>,
  useIG: boolean
) {
  if (useIG) {
    return {
      comision: toNum(row.comision_ig),
      pagada: toNum(row.pagada_ig),
      porPagar: toNum(row.por_pagar_ig),
      saldo: toNum(row.saldo_ig),
    };
  }
  return {
    comision: toNum(row.comision_ic),
    pagada: toNum(row.pagada_ic),
    porPagar: toNum(row.por_pagar_ic),
    saldo: toNum(row.saldo_ic),
  };
}

/**
 * Comisión inmobiliaria tomada de los campos guardados en BD (preliminar / cierre).
 * Usa comision_ic|ig, pagada_ic|ig, por_pagar_ic|ig y saldo_ic|ig tal cual.
 * El supervisor se reporta en su propia sección; no se descuenta aquí.
 */
export function calcComisionInmobiliaria(
  row: Record<string, unknown>,
  empresaGrupo: string
): ComisionInmobiliariaCols {
  const estado = String(row.estado || "").trim().toUpperCase();
  const ocultarPorPagar = estado === "PENDIENTE";
  const useIG = isEmpresaInmogestion(empresaGrupo);

  let { comision, pagada, porPagar, saldo } = pickInmobiliariaFields(row, useIG);

  if (comision <= 0) {
    const alt = pickInmobiliariaFields(row, !useIG);
    if (alt.comision > 0) {
      comision = alt.comision;
      pagada = alt.pagada;
      porPagar = alt.porPagar;
      saldo = alt.saldo;
    }
  }

  if (ocultarPorPagar) {
    porPagar = 0;
  }

  if (saldo === 0 && comision > 0) {
    saldo = comision - pagada - porPagar;
  }

  return {
    comision: round2(comision),
    pagada: round2(pagada),
    porPagar: round2(porPagar),
    saldo: round2(saldo),
    // El lote PENDIENTE se resalta siempre en el reporte por proyecto:
    // aunque tenga montos calculados, no se paga en este período y debe
    // quedar visualmente marcado.
    highlightPendiente: estado === "PENDIENTE",
  };
}

/**
 * Por pagar inmobiliaria para totales de resumen (valores directos de BD).
 * Excluye lotes PENDIENTE: no se pagan en el período, no van a estos totales.
 */
export function porPagarInmobiliariaResumen(
  row: Record<string, unknown>
): { ic: number; ig: number } {
  if (!esRawRowAPagarPeriodoEstricto(row)) {
    return { ic: 0, ig: 0 };
  }

  return {
    ic: round2(toNum(row.por_pagar_ic)),
    ig: round2(toNum(row.por_pagar_ig)),
  };
}
