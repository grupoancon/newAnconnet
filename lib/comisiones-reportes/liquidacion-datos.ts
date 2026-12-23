import type { AjustePeriodoLinea } from "./tipos";
import type { AsesorLiquidacion } from "./liquidacion-pdf";
import {
  agruparAjustesPorAsesor,
  normalizeAsesorKey,
} from "./ajustes-asesor";
import { porPagarInmobiliariaResumen } from "./comision-inmobiliaria";
import { ensureProyectoOnRows, resolveProyecto } from "./proyecto-desde-lote";
import {
  esLoteAPagarPeriodo,
  esLotePendienteOSaldoReporte,
  esFilaPendienteOSaldoReporte,
  estadoParaReporte,
} from "./filtros";

export { esLoteAPagarPeriodo, estadoParaReporte, esRawRowAPagarPeriodo, esRawRowAPagarPeriodoEstricto, esLotePendienteOSaldoReporte, esFilaPendienteOSaldoReporte } from "./filtros";
export const fmtNum = (n: number) =>
  n.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function getFechaCorteFromRows(rows: Record<string, unknown>[]): string | undefined {
  if (!rows.length) return undefined;
  const rawDate =
    rows[0].fecha_hasta || rows[0].fecha_carga || rows[0].fecha_creacion;
  if (!rawDate) return undefined;
  try {
    return new Date(String(rawDate)).toISOString().split("T")[0];
  } catch {
    return String(rawDate).split("T")[0];
  }
}

export function buildAsesoresFromCierreRows(
  rows: Record<string, unknown>[]
): AsesorLiquidacion[] {
  const asesoresMap: Record<string, AsesorLiquidacion["filas"]> = {};
  const rowsNorm = ensureProyectoOnRows(rows);

  rowsNorm.forEach((r) => {
    const slots = [
      {
        nombre: r.asesor1,
        empresa: r.empresa_asesor1 || r.empresa1,
        porcentaje: r.porcentaje_comision1,
        comision_asesor: r.comision_asesor1,
        pagada: r.pagada_a1 || 0,
        por_pagar: r.por_pagar_asesor1,
      },
      {
        nombre: r.asesor2,
        empresa: r.empresa_asesor2 || r.empresa2,
        porcentaje: r.porcentaje_comision2,
        comision_asesor: r.comision_asesor2,
        pagada: r.pagada_a2 || 0,
        por_pagar: r.por_pagar_asesor2,
      },
      {
        nombre: r.asesor3,
        empresa: r.empresa_asesor3 || r.empresa3,
        porcentaje: r.porcentaje_comision3,
        comision_asesor: r.comision_asesor3,
        pagada: r.pagada_a3 || 0,
        por_pagar: r.por_pagar_asesor3,
      },
      {
        nombre: r.asesor4,
        empresa: r.empresa_asesor4 || r.empresa4,
        porcentaje: r.porcentaje_comision4,
        comision_asesor: r.comision_asesor4,
        pagada: r.pagada_a4 || 0,
        por_pagar: r.por_pagar_asesor4,
      },
    ];

    slots.forEach((s) => {
      const nombre = String(s.nombre || "").trim();
      if (!nombre || nombre.toUpperCase() === "NA") return;
      if (!asesoresMap[nombre]) asesoresMap[nombre] = [];

      const comision_propia = parseFloat(String(s.comision_asesor)) || 0;
      const porcentaje = parseFloat(String(s.porcentaje)) || 0;
      const pagos_previos = parseFloat(String(s.pagada)) || 0;
      const monto_anticipo = parseFloat(String(s.por_pagar)) || 0;
      const saldo = comision_propia - pagos_previos - monto_anticipo;

      // Se conserva la fila si hay un monto a liquidar en el período o si el
      // lote queda con saldo por cobrar. Los que no se pagan en el período
      // (monto 0) pero siguen con saldo van al reporte de pendientes y saldos.
      if (monto_anticipo <= 0.005 && saldo <= 0.005) return;

      asesoresMap[nombre].push({
        inmueble: String(r.inmueble || ""),
        proyecto: resolveProyecto(r.proyecto, r.inmueble),
        cliente: String(r.cliente || ""),
        precio_venta: parseFloat(String(r.precio_venta)) || 0,
        actual: parseFloat(String(r.actual)) || 0,
        comision: comision_propia,
        abono_mes: parseFloat(String(r.abono_mes)) || 0,
        porcentaje,
        monto_anticipo,
        pagos_previos,
        saldo,
        empresa: String(s.empresa || "SIN EMPRESA"),
        observaciones: String(r.observaciones || ""),
        estado: estadoParaReporte(r.estado, saldo),
      });
    });
  });

  return Object.entries(asesoresMap).map(([nombre, filas]) => {
    const completos = filas.filter((r) => r.estado === "PAGO COMPLETO").length;
    const parciales = filas.filter((r) => r.estado === "PAGO PARCIAL").length;
    const saldos = filas.filter((r) => r.estado === "SALDO").length;
    const pendientes = filas.filter(
      (r) => r.estado === "PENDIENTE" || !r.estado || r.estado === ""
    ).length;

    let empresa = "";
    for (const r of filas) {
      const rawEmp = (r.empresa || "").toUpperCase();
      if (rawEmp === "IC" || rawEmp.includes("INMOCONS")) {
        empresa = "IC";
        break;
      }
      if (rawEmp === "IG" || rawEmp.includes("INMOG") || rawEmp.includes("GESTI")) {
        empresa = "IG";
        break;
      }
      if (rawEmp && rawEmp !== "SIN EMPRESA") empresa = rawEmp;
    }

    const total_pagar = filas
      .filter((f) => esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0))
      .reduce((sum, f) => sum + (f.monto_anticipo || 0), 0);

    return {
      nombre,
      empresa,
      filas,
      total_pagar,
      total_previos: 0,
      aprobadas: completos + parciales + saldos,
      completos,
      parciales,
      pendientes,
      saldos,
    };
  });
}

export function computeResumenTotales(
  asesores: AsesorLiquidacion[],
  rawRows: Record<string, unknown>[]
) {
  const totalGlobal = asesores.reduce((s, a) => s + a.total_pagar, 0);
  const totalAprobadas = asesores.reduce(
    (s, a) =>
      s +
      a.filas.filter((f) =>
        esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0)
      ).length,
    0
  );
  const totalParciales = asesores.reduce(
    (s, a) =>
      s +
      a.filas
        .filter((f) => f.estado === "PAGO PARCIAL")
        .reduce((sum, f) => sum + (f.monto_anticipo || 0), 0),
    0
  );
  const totalPendientes = asesores.reduce(
    (s, a) =>
      s +
      a.filas
        .filter((f) =>
          esLotePendienteOSaldoReporte(f.estado, f.monto_anticipo || 0)
        )
        .reduce((sum, f) => sum + (f.monto_anticipo || 0), 0),
    0
  );

  let totalIC = 0;
  let totalIG = 0;
  let totalSupervisor = 0;

  rawRows.forEach((r) => {
    const { ic, ig } = porPagarInmobiliariaResumen(r);
    totalIC += ic;
    totalIG += ig;
    const pSup =
      parseFloat(String(r.por_pagar_superv)) ||
      parseFloat(String(r.por_pagar_supervisor)) ||
      0;
    if (pSup <= 0) return;
    if (!esLoteAPagarPeriodo(r.estado, pSup)) return;
    totalSupervisor += pSup;
  });

  return {
    totalGlobal,
    totalGlobalSum: totalGlobal + totalSupervisor,
    totalAprobadas,
    totalParciales,
    totalPendientes,
    totalIC,
    totalIG,
    totalSupervisor,
  };
}

/** Incorpora adicionales/descuentos del período en cada asesor del reporte. */
export function mergeAjustesEnAsesores(
  asesores: AsesorLiquidacion[],
  lineas: AjustePeriodoLinea[]
): AsesorLiquidacion[] {
  const grouped = agruparAjustesPorAsesor(lineas);

  const result = asesores.map((a) => {
    const key = normalizeAsesorKey(a.nombre);
    const adj = grouped[key];
    const neto = adj?.neto ?? 0;
    return {
      ...a,
      ajustes: adj?.detalle ?? [],
      total_ajustes_neto: neto,
      total_neto: a.total_pagar + neto,
    };
  });

  const existingKeys = new Set(result.map((a) => normalizeAsesorKey(a.nombre)));
  for (const [key, adj] of Object.entries(grouped)) {
    if (existingKeys.has(key)) continue;
    const first = adj.detalle[0];
    if (!first) continue;
    // No crear hoja/fila de asesor solo por descuentos (sin valores a favor)
    const tieneAdicional = adj.detalle.some(
      (d) => d.tipo === "ADICIONAL" && (d.monto_signed || 0) > 0
    );
    if (!tieneAdicional && (adj.neto || 0) <= 0) continue;
    result.push({
      nombre: first.asesor_nombre,
      empresa: first.empresa || "",
      filas: [],
      total_pagar: 0,
      total_previos: 0,
      aprobadas: 0,
      completos: 0,
      parciales: 0,
      pendientes: 0,
      saldos: 0,
      ajustes: adj.detalle,
      total_ajustes_neto: adj.neto,
      total_neto: adj.neto,
    });
  }

  return result.sort(
    (a, b) => (b.total_neto ?? b.total_pagar) - (a.total_neto ?? a.total_pagar)
  );
}

/**
 * Incluye en reportes solo si hay comisiones a pagar o adicionales a favor.
 * Asesores solo con descuentos (sin lotes) no se contabilizan.
 */
export function asesorTieneReporte(a: AsesorLiquidacion): boolean {
  if ((a.total_pagar || 0) > 0) return true;
  return (a.ajustes || []).some(
    (aj) => aj.tipo === "ADICIONAL" && (aj.monto_signed || 0) > 0
  );
}
