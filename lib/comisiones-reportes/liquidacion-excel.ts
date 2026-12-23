import * as XLSXStyle from "./xlsx-mini";
import type { AsesorLiquidacion } from "./liquidacion-pdf";
import {
  fmtNum,
  computeResumenTotales,
  asesorTieneReporte,
  esLoteAPagarPeriodo,
  esRawRowAPagarPeriodo,
  esRawRowAPagarPeriodoEstricto,
  esFilaPendienteOSaldoReporte,
} from "./liquidacion-datos";
import {
  calcComisionInmobiliaria,
  porPagarInmobiliariaResumen,
} from "./comision-inmobiliaria";
import {
  ensureProyectoOnRows,
  resolveProyecto,
  sortProyectosByOrder,
} from "./proyecto-desde-lote";
import {
  extractCambiosFromRows,
  parseCambioObservacion,
  asciiArrowText,
} from "./cambios-reporte";

function sortProyectoEmpresaKeys(keys: string[]): string[] {
  const byProy = new Map<string, string[]>();
  keys.forEach((k) => {
    const p = k.split("|")[0] || "SIN PROYECTO";
    if (!byProy.has(p)) byProy.set(p, []);
    byProy.get(p)!.push(k);
  });
  const result: string[] = [];
  sortProyectosByOrder(Array.from(byProy.keys())).forEach((p) => {
    const group = (byProy.get(p) || []).sort((a, b) =>
      String(a.split("|")[1] || "").localeCompare(String(b.split("|")[1] || ""))
    );
    result.push(...group);
  });
  return result;
}

export type LiquidacionExcelProps = {
  periodo: string;
  asesores: AsesorLiquidacion[];
  rawRows: Record<string, unknown>[];
  fechaCorte?: string;
  fileName: string;
};

const headerStyle = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10 },
  fill: { fgColor: { rgb: "2980B9" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: {
    top: { style: "thin" },
    bottom: { style: "thin" },
    left: { style: "thin" },
    right: { style: "thin" },
  },
};

const titleStyle = {
  font: { bold: true, sz: 12, color: { rgb: "1E293B" } },
};

const subTitleStyle = {
  font: { bold: true, sz: 10, color: { rgb: "475569" } },
};

function safeSheetName(name: string, used: Set<string>): string {
  let base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28);
  if (!base) base = "Hoja";
  let finalName = base;
  let n = 1;
  while (used.has(finalName.toLowerCase())) {
    finalName = `${base.slice(0, 24)}_${n++}`;
  }
  used.add(finalName.toLowerCase());
  return finalName;
}

function styleHeaderRow(ws: XLSXStyle.WorkSheet, rowIndex: number, colCount: number) {
  for (let c = 0; c < colCount; c++) {
    const addr = XLSXStyle.utils.encode_cell({ r: rowIndex, c });
    if (ws[addr]) ws[addr].s = headerStyle;
  }
}

const pendienteRowStyle = {
  fill: { fgColor: { rgb: "FFE0B2" } },
  font: { color: { rgb: "7C2D12" } },
};

function appendSheet(
  wb: XLSXStyle.WorkBook,
  sheetName: string,
  rows: (string | number)[][],
  headerRowIndex?: number,
  used?: Set<string>,
  asteriskCells?: { r: number; c: number }[],
  highlightRows?: number[]
) {
  const name = used ? safeSheetName(sheetName, used) : sheetName.slice(0, 31);
  const ws = XLSXStyle.utils.aoa_to_sheet(rows);
  if (headerRowIndex != null) {
    styleHeaderRow(ws, headerRowIndex, rows[headerRowIndex]?.length || 0);
  }
  if (rows[0]?.[0]) {
    const a1 = ws.A1;
    if (a1) a1.s = titleStyle;
  }
  (highlightRows || []).forEach((r) => {
    const colCount = rows[r]?.length || 0;
    for (let c = 0; c < colCount; c++) {
      const addr = XLSXStyle.utils.encode_cell({ r, c });
      if (!ws[addr]) continue;
      ws[addr].s = { ...(ws[addr].s || {}), ...pendienteRowStyle };
    }
  });
  (asteriskCells || []).forEach(({ r, c }) => {
    const addr = XLSXStyle.utils.encode_cell({ r, c });
    if (!ws[addr]) return;
    ws[addr].s = {
      ...(ws[addr].s || {}),
      font: { bold: true, color: { rgb: "DC2626" }, sz: 10 },
    };
  });
  ws["!cols"] = rows[headerRowIndex ?? 0]?.map(() => ({ wch: 16 })) || [];
  XLSXStyle.utils.book_append_sheet(wb, ws, name);
}

function buildProyectoGroups(rawRows: Record<string, unknown>[]) {
  const grupos: Record<string, { r: Record<string, unknown>; asesores: Record<string, unknown>[] }[]> =
    {};

  rawRows
    .filter((r) => esRawRowAPagarPeriodo(r))
    .forEach((r) => {
    const proy = resolveProyecto(r.proyecto, r.inmueble);
    const asesoresValidos = [1, 2, 3, 4]
      .map((n) => ({
        emp: String(r[`empresa_asesor${n}`] || r[`empresa${n}`] || "").toUpperCase(),
        n: r[`asesor${n}`] || r[`nombre_asesor${n}`],
        c: r[`comision_asesor${n}`],
        p: r[`pagada_a${n}`] || r[`pagada_asesor${n}`],
        pp: r[`por_pagar_asesor${n}`],
      }))
      .filter(
        (a) =>
          a.n &&
          String(a.n).trim() !== "" &&
          String(a.n).toUpperCase() !== "NA" &&
          parseFloat(String(a.c)) > 0
      );

    const porEmpresa: Record<string, typeof asesoresValidos> = {};
    if (asesoresValidos.length === 0) {
      let eMain = String(
        r.empresa_asesor1 || r.empresa1 || r.empresa || "SIN EMPRESA"
      ).toUpperCase();
      if (eMain === "IC") eMain = "INMOCONSTRUCCIONES";
      if (eMain === "IG") eMain = "INMOGESTION";
      porEmpresa[eMain] = [];
    } else {
      asesoresValidos.forEach((a) => {
        let e = a.emp || String(r.empresa_asesor1 || r.empresa1 || "SIN EMPRESA").toUpperCase();
        if (e === "IC") e = "INMOCONSTRUCCIONES";
        if (e === "IG") e = "INMOGESTION";
        if (!porEmpresa[e]) porEmpresa[e] = [];
        porEmpresa[e].push(a);
      });
    }

    Object.entries(porEmpresa).forEach(([emp, asesoresDeEmpresa]) => {
      const key = `${proy}|${emp}`;
      if (!grupos[key]) grupos[key] = [];
      grupos[key].push({ r, asesores: asesoresDeEmpresa });
    });
  });

  return grupos;
}

function buildResumenSheet(
  periodo: string,
  fechaCorte: string | undefined,
  asesores: AsesorLiquidacion[],
  rawRows: Record<string, unknown>[]
): (string | number)[][] {
  const asesoresReporte = asesores.filter(asesorTieneReporte);
  // Totales sobre TODOS los asesores: los "Trámites Pendientes" deben cuadrar
  // con la hoja de pendientes y saldos, que también recorre todos los asesores.
  const t = computeResumenTotales(asesores, rawRows);
  const now = new Date();
  const rows: (string | number)[][] = [
    ["GRUPO ANCON — RESUMEN DE COMISIONES (CIERRE)"],
    [`PERIODO: ${periodo}`, "", `FECHA CORTE: ${fechaCorte || "—"}`, "", `EMISIÓN: ${now.toLocaleString("es-EC")}`],
    [],
    ["RESUMEN GENERAL"],
    ["Pago a Asesores", fmtNum(t.totalGlobalSum)],
    ["Lotes a Pagar", String(t.totalAprobadas)],
    ["Abonos Parciales", fmtNum(t.totalParciales)],
    ["Trámites Pendientes", fmtNum(t.totalPendientes)],
    ["Asesores", String(asesoresReporte.length)],
    ["INMOCONSTRUCCIONES (IC)", fmtNum(t.totalIC)],
    ["INMOGESTION (IG)", fmtNum(t.totalIG)],
    ["Comisión Supervisor", fmtNum(t.totalSupervisor)],
    [],
    ["ASESOR", "VENTAS", "COMPLETOS", "PARCIALES", "PENDIENTES", "SALDOS", "COMISIONES", "AJUSTES", "SUPERVISOR", "TOTAL NETO"],
  ];

  const totalAjustesGlobal = asesoresReporte.reduce((s, a) => s + (a.total_ajustes_neto ?? 0), 0);

  asesoresReporte.forEach((a) => {
    const cCount = a.filas.filter((f) => f.estado === "PAGO COMPLETO").length;
    const pCount = a.filas.filter((f) => f.estado === "PAGO PARCIAL").length;
    const pendCount = a.filas.filter(
      (f) => f.estado === "PENDIENTE" || !f.estado || f.estado.trim() === ""
    ).length;
    const salCount = a.filas.filter((f) => f.estado === "SALDO").length;
    const isSupervisor = a.nombre.toUpperCase().includes("ALCAZAR SANTOS JHOANNA");
    const valorSupervisor = isSupervisor ? t.totalSupervisor : 0;
    const ajusteNeto = a.total_ajustes_neto ?? 0;
    rows.push([
      a.empresa ? `${a.nombre} - (${a.empresa})` : a.nombre,
      a.filas.length,
      cCount,
      pCount,
      pendCount,
      salCount,
      fmtNum(a.total_pagar),
      ajusteNeto !== 0 ? fmtNum(ajusteNeto) : "-",
      isSupervisor ? fmtNum(valorSupervisor) : "-",
      fmtNum(a.total_pagar + valorSupervisor + ajusteNeto),
    ]);
  });

  rows.push([
    "TOTAL",
    asesoresReporte.reduce((s, a) => s + a.filas.length, 0),
    asesoresReporte.reduce((s, a) => s + a.filas.filter((f) => f.estado === "PAGO COMPLETO").length, 0),
    asesoresReporte.reduce((s, a) => s + a.filas.filter((f) => f.estado === "PAGO PARCIAL").length, 0),
    asesoresReporte.reduce(
      (s, a) =>
        s +
        a.filas.filter(
          (f) => f.estado === "PENDIENTE" || !f.estado || f.estado.trim() === ""
        ).length,
      0
    ),
    asesoresReporte.reduce((s, a) => s + a.filas.filter((f) => f.estado === "SALDO").length, 0),
    fmtNum(t.totalGlobal),
    totalAjustesGlobal !== 0 ? fmtNum(totalAjustesGlobal) : "-",
    fmtNum(t.totalSupervisor),
    fmtNum(t.totalGlobalSum + totalAjustesGlobal),
  ]);

  const proyICIG: Record<
    string,
    { ic: number; ig: number; ventas: number; asesorIC: number; asesorIG: number }
  > = {};

  // Solo lotes que se pagan en este período; se excluyen los pendientes
  rawRows.forEach((r) => {
    if (!esRawRowAPagarPeriodoEstricto(r)) return;
    const proy = resolveProyecto(r.proyecto, r.inmueble);
    if (!proyICIG[proy]) proyICIG[proy] = { ic: 0, ig: 0, ventas: 0, asesorIC: 0, asesorIG: 0 };

    const { ic, ig } = porPagarInmobiliariaResumen(r);
    proyICIG[proy].ic += ic;
    proyICIG[proy].ig += ig;
    proyICIG[proy].ventas += 1;

    [1, 2, 3, 4].forEach((n) => {
      const empA = String(r[`empresa_asesor${n}`] || r[`empresa${n}`] || "").toUpperCase();
      const ppA = parseFloat(String(r[`por_pagar_asesor${n}`])) || 0;
      const nomA = String(r[`asesor${n}`] || r[`nombre_asesor${n}`] || "").trim();
      if (!nomA || nomA.toUpperCase() === "NA" || ppA <= 0) return;
      if (empA === "IC" || empA === "INMOCONSTRUCCIONES") proyICIG[proy].asesorIC += ppA;
      else if (empA === "IG" || empA === "INMOGESTION") proyICIG[proy].asesorIG += ppA;
    });
  });

  rows.push([]);
  rows.push([
    "PROYECTO",
    "LOTES",
    "COMISIÓN IC",
    "COMISIÓN IG",
    "ASESORES IC",
    "ASESORES IG",
    "TOTAL",
  ]);

  sortProyectosByOrder(Object.keys(proyICIG)).forEach((nombre) => {
    const p = proyICIG[nombre];
    rows.push([
      nombre,
      p.ventas,
      fmtNum(p.ic),
      fmtNum(p.ig),
      fmtNum(p.asesorIC),
      fmtNum(p.asesorIG),
      fmtNum(p.ic + p.ig + p.asesorIC + p.asesorIG),
    ]);
  });

  return rows;
}

function buildAsesorSheet(asesor: AsesorLiquidacion, periodo: string): {
  rows: (string | number)[][];
  asteriskCells: { r: number; c: number }[];
} {
  const filasAprobadas = asesor.filas.filter((f) =>
    esLoteAPagarPeriodo(f.estado, f.monto_anticipo || 0)
  );

  const asteriskCells: { r: number; c: number }[] = [];
  const observacionesCambio: string[] = [];

  const rows: (string | number)[][] = [
    [`ASESOR: ${asesor.nombre}${asesor.empresa ? ` (${asesor.empresa})` : ""}`],
    [
      `PERIODO: ${periodo}`,
      "",
      `TOTAL NETO: ${fmtNum(asesor.total_neto ?? asesor.total_pagar)}`,
      "",
      `Comisiones: ${fmtNum(asesor.total_pagar)}`,
    ],
    [],
  ];

  if (filasAprobadas.length > 0) {
    rows.push([
      "#",
      "LOTE",
      "PROYECTO",
      "CLIENTE",
      "P.VENTA",
      "ABONO",
      "% AB.",
      "COMISIÓN",
      "% COM.",
      "COM.CANCEL.",
      "% PAG.",
      "A PAGAR",
      "SALDO",
      "ESTADO",
    ]);

  filasAprobadas.forEach((f, i) => {
    const abono = f.actual || 0;
    const pVenta = f.precio_venta || 0;
    const pctAbonos = pVenta > 0 ? (abono / pVenta) * 100 : 0;
    const comision = f.comision || 0;
    const pagado = f.pagos_previos || 0;
    const pctPagado = comision > 0 ? (pagado / comision) * 100 : 0;
    const obs = asciiArrowText(String(f.observaciones || ""));
    const isCambio = obs.toUpperCase().startsWith("CAMBIO:");
    let loteTxt = f.inmueble || "";
    if (isCambio) {
      loteTxt = `* ${f.inmueble || ""}`;
      asteriskCells.push({ r: rows.length, c: 1 });
      const p = parseCambioObservacion(obs);
      const ant = p.lote_anterior || "";
      const neu = p.lote_nuevo || String(f.inmueble || "");
      observacionesCambio.push(
        ant && neu
          ? `OBSERVACIONES CAMBIO DEL LOTE ${ant} -> ${neu}`
          : `OBSERVACIONES CAMBIO DEL LOTE ${neu || f.inmueble || ""}`
      );
    }
    rows.push([
      i + 1,
      loteTxt,
      resolveProyecto(f.proyecto, f.inmueble) || f.proyecto || "",
      f.cliente || "",
      fmtNum(pVenta),
      fmtNum(abono),
      `${pctAbonos.toFixed(1)}%`,
      fmtNum(comision),
      `${(f.porcentaje || 0).toFixed(2)}%`,
      fmtNum(pagado),
      `${pctPagado.toFixed(1)}%`,
      fmtNum(f.monto_anticipo || 0),
      fmtNum(f.saldo || 0),
      f.estado || "",
    ]);
  });

  rows.push([
    "TOTAL",
    "",
    "",
    "",
    "",
    fmtNum(filasAprobadas.reduce((s, f) => s + (f.actual || 0), 0)),
    "",
    fmtNum(filasAprobadas.reduce((s, f) => s + (f.comision || 0), 0)),
    "",
    "",
    "",
    fmtNum(filasAprobadas.reduce((s, f) => s + (f.monto_anticipo || 0), 0)),
    fmtNum(filasAprobadas.reduce((s, f) => s + (f.saldo || 0), 0)),
    "",
  ]);

  if (observacionesCambio.length > 0) {
    rows.push([]);
    rows.push(["* Observaciones"]);
    observacionesCambio.forEach((nota) => {
      rows.push([`* ${nota}`]);
    });
  }
  }

  if (asesor.ajustes?.length) {
    rows.push([]);
    rows.push(["AJUSTES DEL PERÍODO"]);
    rows.push(["TIPO", "MOTIVO", "CUOTA", "MONTO"]);
    asesor.ajustes.forEach((aj) => {
      rows.push([
        aj.tipo === "ADICIONAL" ? "Adicional" : "Descuento",
        aj.motivo || "Ajuste",
        aj.etiqueta_cuota,
        fmtNum(aj.monto_signed),
      ]);
    });
    rows.push(["", "", "Subtotal comisiones", fmtNum(asesor.total_pagar)]);
    rows.push(["", "", "Neto ajustes", fmtNum(asesor.total_ajustes_neto ?? 0)]);
    rows.push(["", "", "TOTAL NETO A PAGAR", fmtNum(asesor.total_neto ?? asesor.total_pagar)]);
  } else if (filasAprobadas.length === 0) {
    rows.push(["Sin lotes de comisión en este período."]);
  }

  return { rows, asteriskCells };
}

function buildPendientesSheet(
  asesores: AsesorLiquidacion[],
  periodo: string
): (string | number)[][] | null {
  const allPendientes = asesores.flatMap((a) =>
    a.filas
      .filter((f) =>
        esFilaPendienteOSaldoReporte(f.estado, f.monto_anticipo || 0, f.saldo || 0)
      )
      .map((f) => ({ ...f, asesorNombre: a.nombre, empresaA: a.empresa }))
  );
  if (!allPendientes.length) return null;

  const rows: (string | number)[][] = [
    ["LOTES CON PENDIENTES Y SALDOS"],
    [`PERIODO: ${periodo}`],
    [],
    [
      "#",
      "LOTE",
      "PROYECTO",
      "CLIENTE",
      "P.VENTA",
      "ABONO",
      "% AB.",
      "COMISIÓN",
      "% COM.",
      "COM.CANCEL.",
      "% PAG.",
      "A PAGAR",
      "SALDO",
      "ESTADO",
      "ASESOR",
    ],
  ];

  allPendientes.forEach((f, i) => {
    const abono = f.actual || 0;
    const pVenta = f.precio_venta || 0;
    const pctAbonos = pVenta > 0 ? (abono / pVenta) * 100 : 0;
    const comision = f.comision || 0;
    const pagado = f.pagos_previos || 0;
    const pctPagado = comision > 0 ? (pagado / comision) * 100 : 0;
    rows.push([
      i + 1,
      f.inmueble || "",
      f.proyecto || "",
      f.cliente || "",
      fmtNum(pVenta),
      fmtNum(abono),
      `${pctAbonos.toFixed(1)}%`,
      fmtNum(comision),
      `${(f.porcentaje || 0).toFixed(2)}%`,
      fmtNum(pagado),
      `${pctPagado.toFixed(1)}%`,
      fmtNum(f.monto_anticipo || 0),
      fmtNum(f.saldo || 0),
      f.estado === "PAGO PARCIAL" ? "SALDO" : f.estado || "",
      `${(f as { asesorNombre?: string }).asesorNombre || ""}${(f as { empresaA?: string }).empresaA ? ` - ${(f as { empresaA?: string }).empresaA}` : ""}`,
    ]);
  });

  const sum = (k: "actual" | "comision" | "pagos_previos" | "monto_anticipo" | "saldo") =>
    allPendientes.reduce((s, f) => s + (Number(f[k]) || 0), 0);

  // TOTAL: COMISIÓN = COM.CANCEL. + A PAGAR + SALDO
  rows.push([
    "TOTAL",
    "",
    "",
    "",
    "",
    fmtNum(sum("actual")),
    "",
    fmtNum(sum("comision")),
    "",
    fmtNum(sum("pagos_previos")),
    "",
    fmtNum(sum("monto_anticipo")),
    fmtNum(sum("saldo")),
    "",
    "",
  ]);

  return rows;
}

function buildCambiosSheet(
  rawRows: Record<string, unknown>[],
  periodo: string
): (string | number)[][] | null {
  const cambios = extractCambiosFromRows(rawRows);
  if (!cambios.length) return null;

  const rows: (string | number)[][] = [
    ["CAMBIOS DE LOTE"],
    [`PERIODO: ${periodo}`],
    [`TOTAL CAMBIOS: ${cambios.length}`],
    [],
    [
      "#",
      "LOTE ANTERIOR",
      "LOTE NUEVO",
      "PROYECTO",
      "CLIENTE",
      "PRECIO ANTERIOR",
      "PRECIO NUEVO",
      "DIFERENCIA PRECIO",
      "TOTAL A PAGAR",
      "ASESORES",
      "EMPRESAS",
      "ESTADO",
      "OBSERVACIONES",
    ],
  ];

  cambios.forEach((c, i) => {
    rows.push([
      i + 1,
      c.lote_anterior,
      c.lote_nuevo,
      c.proyecto,
      c.cliente,
      fmtNum(c.precio_anterior),
      fmtNum(c.precio_nuevo),
      fmtNum(c.diferencia_precio),
      fmtNum(c.total_a_pagar),
      c.asesores,
      c.empresas,
      c.estado,
      c.observaciones,
    ]);
  });

  rows.push([
    "TOTAL",
    "",
    "",
    "",
    "",
    fmtNum(cambios.reduce((s, c) => s + c.precio_anterior, 0)),
    fmtNum(cambios.reduce((s, c) => s + c.precio_nuevo, 0)),
    fmtNum(cambios.reduce((s, c) => s + c.diferencia_precio, 0)),
    fmtNum(cambios.reduce((s, c) => s + c.total_a_pagar, 0)),
    "",
    "",
    "",
    "",
  ]);

  return rows;
}

function buildSupervisorSheet(
  rawRows: Record<string, unknown>[],
  periodo: string
): (string | number)[][] | null {
  const supervisorRows = rawRows
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((r): Record<string, any> => ({
      ...r,
      proyecto: resolveProyecto(r.proyecto, r.inmueble),
      por_pagar_superv:
        parseFloat(String(r.por_pagar_superv ?? r.por_pagar_supervisor ?? 0)) || 0,
      comision_sup:
        parseFloat(String(r.comision_sup ?? r.comision_supervisor ?? 0)) || 0,
      pagada_sup:
        parseFloat(String(r.pagada_sup ?? r.pagada_supervisor ?? 0)) || 0,
      saldo_sup:
        parseFloat(String(r.saldo_sup ?? r.saldo_supervisor ?? 0)) || 0,
      asesor1: String(r.asesor1 || r.nombre_asesor1 || ""),
      asesor2: String(r.asesor2 || r.nombre_asesor2 || ""),
      asesor3: String(r.asesor3 || r.nombre_asesor3 || ""),
    }))
    .filter((r) => {
      const pSup = r.por_pagar_superv || 0;
      if (pSup <= 0) return false;
      return esLoteAPagarPeriodo(r.estado, pSup);
    })
    .sort((a, b) => {
      const pa = String(a.proyecto || "");
      const pb = String(b.proyecto || "");
      if (pa !== pb) {
        const ordered = sortProyectosByOrder([pa, pb]);
        return ordered[0] === pa ? -1 : 1;
      }
      return String(a.inmueble || "").localeCompare(String(b.inmueble || ""));
    });
  if (!supervisorRows.length) return null;

  const tieneAsesor3 = supervisorRows.some((r) => {
    const n = String(r.asesor3 || "")
      .trim()
      .toUpperCase();
    return n !== "" && n !== "NA" && n !== "-";
  });

  const headers = [
    "PROYECTO",
    "INMUEBLE",
    "CLIENTE",
    "PRECIO VENTA",
    "ABONOS",
    "% SUPERVISOR",
    "COMISION SUPERVISOR",
    "COMISION PAGADA",
    "VALOR A PAGAR",
    "SALDO PENDIENTE",
    "ASESOR 1",
    "ASESOR 2",
    ...(tieneAsesor3 ? ["ASESOR 3"] : []),
  ];

  const rows: (string | number)[][] = [
    ["COMISIONES SUPERVISOR — JHOANNA ALCAZAR"],
    [`PERIODO: ${periodo}`],
    [],
    headers,
  ];

  supervisorRows.forEach((r) => {
    const row: (string | number)[] = [
      String(r.proyecto || ""),
      String(r.inmueble || ""),
      String(r.cliente || ""),
      fmtNum(parseFloat(String(r.precio_venta)) || 0),
      fmtNum(parseFloat(String(r.actual)) || 0),
      (parseFloat(String(r.porcentaje_supervisor)) || 0).toFixed(2),
      fmtNum(parseFloat(String(r.comision_sup)) || 0),
      fmtNum(parseFloat(String(r.pagada_sup)) || 0),
      fmtNum(parseFloat(String(r.por_pagar_superv)) || 0),
      (parseFloat(String(r.saldo_sup)) || 0) > 0
        ? fmtNum(parseFloat(String(r.saldo_sup)) || 0)
        : "-",
      String(r.asesor1 || ""),
      String(r.asesor2 || ""),
    ];
    if (tieneAsesor3) row.push(String(r.asesor3 || ""));
    rows.push(row);
  });

  return rows;
}

function buildProyectoSheet(
  key: string,
  data: { r: Record<string, unknown>; asesores: Record<string, unknown>[] }[],
  periodo: string
): { rows: (string | number)[][]; pendienteRows: number[] } {
  const [proy, emp] = key.split("|");
  const pendienteRows: number[] = [];
  const rows: (string | number)[][] = [
    [`PROYECTO ${proy.toUpperCase()} (${emp.toUpperCase()})`],
    [`PERIODO: ${periodo}`],
    [],
    [
      "#",
      "INMUEBLE",
      "CLIENTE",
      "PRECIO VENTA",
      "ANTERIOR",
      "ACTUAL",
      "COM.INMOB.",
      "PAG.INMOB.",
      "POR PAG.INMOB.",
      "SALDO INMOB.",
      "COM.VEND",
      "PAG.VEND",
      "POR PAG.VEND",
      "SALDO VEND",
      "OBSERVACION",
      "ASESOR",
    ],
  ];

  let rowIndex = 0;

  data.forEach(({ r, asesores }) => {
    rowIndex++;
    const pVenta = parseFloat(String(r.precio_venta)) || 0;
    const oAnt = parseFloat(String(r.anterior)) || 0;
    const oAct = parseFloat(String(r.actual)) || 0;

    const inmo = calcComisionInmobiliaria(r, emp);
    const ocultarVendedorPp =
      String(r.estado || "").trim().toUpperCase() === "PENDIENTE";
    const esPendiente = inmo.highlightPendiente;
    const obsTexto = (base: string) =>
      esPendiente ? `PENDIENTE${base ? ` - ${base}` : ""}` : base;

    if (asesores.length === 0) {
      if (esPendiente) pendienteRows.push(rows.length);
      rows.push([
        rowIndex,
        String(r.inmueble || ""),
        String(r.cliente || ""),
        fmtNum(pVenta),
        fmtNum(oAnt),
        fmtNum(oAct),
        fmtNum(inmo.comision),
        fmtNum(inmo.pagada),
        fmtNum(inmo.porPagar),
        fmtNum(inmo.saldo),
        fmtNum(0),
        fmtNum(0),
        fmtNum(0),
        fmtNum(0),
        obsTexto(String(r.observaciones || "")),
        "",
      ]);
      return;
    }

    let first = true;
    asesores.forEach((as) => {
      const cVend = parseFloat(String(as.c)) || 0;
      const pVend = parseFloat(String(as.p)) || 0;
      const ppVend = ocultarVendedorPp ? 0 : parseFloat(String(as.pp)) || 0;
      const nVend = String(as.n || "");
      const sVend = cVend - pVend - ppVend;

      if (esPendiente) pendienteRows.push(rows.length);
      rows.push([
        first ? rowIndex : "",
        first ? String(r.inmueble || "") : "",
        first ? String(r.cliente || "") : "",
        first ? fmtNum(pVenta) : "",
        first ? fmtNum(oAnt) : "",
        first ? fmtNum(oAct) : "",
        first ? fmtNum(inmo.comision) : "",
        first ? fmtNum(inmo.pagada) : "",
        first ? fmtNum(inmo.porPagar) : "",
        first ? fmtNum(inmo.saldo) : "",
        fmtNum(cVend),
        fmtNum(pVend),
        fmtNum(ppVend),
        fmtNum(sVend),
        first ? obsTexto(String(r.observaciones || "")) : "",
        nVend,
      ]);
      first = false;
    });
  });

  return { rows, pendienteRows };
}

export function generarLiquidacionExcel({
  periodo,
  asesores,
  rawRows,
  fechaCorte,
  fileName,
}: LiquidacionExcelProps): Promise<void> {
  const wb = XLSXStyle.utils.book_new();
  const usedNames = new Set<string>();

  asesores.forEach((a) => {
    a.filas.forEach((f) => {
      f.proyecto = resolveProyecto(f.proyecto, f.inmueble);
    });
    a.filas.sort((x, y) => {
      const px = x.proyecto || "";
      const py = y.proyecto || "";
      if (px !== py) {
        const ordered = sortProyectosByOrder([px, py]);
        return ordered[0] === px ? -1 : 1;
      }
      return String(x.inmueble || "").localeCompare(String(y.inmueble || ""));
    });
  });
  const rowsNorm = ensureProyectoOnRows(rawRows);

  const resumenRows = buildResumenSheet(periodo, fechaCorte, asesores, rowsNorm);
  appendSheet(wb, "Resumen", resumenRows, 13, usedNames);

  const pendientesRows = buildPendientesSheet(asesores, periodo);
  if (pendientesRows) appendSheet(wb, "Pendientes y Saldos", pendientesRows, 3, usedNames);

  asesores
    .filter(asesorTieneReporte)
    .forEach((asesor) => {
      const { rows: sheetRows, asteriskCells } = buildAsesorSheet(asesor, periodo);
      appendSheet(wb, asesor.nombre, sheetRows, 3, usedNames, asteriskCells);
    });

  const grupos = buildProyectoGroups(rowsNorm);
  sortProyectoEmpresaKeys(Object.keys(grupos)).forEach((key) => {
    const [proy, emp] = key.split("|");
    const { rows: sheetRows, pendienteRows } = buildProyectoSheet(
      key,
      grupos[key],
      periodo
    );
    appendSheet(
      wb,
      `${proy} ${emp}`.slice(0, 28),
      sheetRows,
      3,
      usedNames,
      undefined,
      pendienteRows
    );
  });

  const cambiosRows = buildCambiosSheet(rowsNorm, periodo);
  if (cambiosRows) appendSheet(wb, "Cambios de lote", cambiosRows, 4, usedNames);

  const supervisorRows = buildSupervisorSheet(rowsNorm, periodo);
  if (supervisorRows) appendSheet(wb, "Supervisor", supervisorRows, 3, usedNames);

  return XLSXStyle.writeFile(wb, fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`);
}
