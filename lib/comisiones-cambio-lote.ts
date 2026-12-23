/** Cálculo de diferencia de comisiones por cambio de lote (igual que la intranet vieja:
 *  utils/ventas/comisiones/cambioLote.ts). Lo usan el registro del cambio (backend) y la
 *  vista previa de la pantalla (newAnconnet/lib/comisiones-cambio-lote.ts, misma lógica). */

export type SlotComision = {
  key: string;
  label: string;
  grupo: "asesor" | "empresa" | "supervisor";
  /** IC / IG del asesor (solo slots de asesor). */
  empresa?: string;
  porcentaje: number;
  comisionAntigua: number;
  pagada: number;
  comisionNueva: number;
  diferencia: number;
};

export type ResumenGrupo = {
  pagada: number;
  comisionNueva: number;
  diferencia: number;
};

export type CambioLoteCalculo = {
  precioAnterior: number;
  precioNuevo: number;
  diferenciaPrecio: number;
  slots: SlotComision[];
  totalPagado: number;
  totalComisionNueva: number;
  totalDiferencia: number;
  resumen: {
    asesores: ResumenGrupo;
    empresa: ResumenGrupo;
    supervisor: ResumenGrupo;
  };
};

const round2 = (n: number) => {
  const res = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(res, -0) ? 0 : res;
};

const toNum = (v: unknown) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

/** Normaliza empresa del asesor a IC / IG cuando aplica. */
export function normalizeEmpresaAsesor(emp: unknown): string {
  const e = String(emp || "")
    .trim()
    .toUpperCase();
  if (!e || e === "NA" || e === "N/A" || e === "-") return "";
  if (e === "IC" || e.includes("INMOCONS")) return "IC";
  if (e === "IG" || e.includes("INMOG") || e.includes("GESTI")) return "IG";
  return String(emp || "").trim();
}

type LotePagadoLike = Record<string, unknown>;

function sumGrupo(slots: SlotComision[], grupo: SlotComision["grupo"]): ResumenGrupo {
  const filtered = slots.filter((s) => s.grupo === grupo);
  return {
    pagada: round2(filtered.reduce((s, x) => s + x.pagada, 0)),
    comisionNueva: round2(filtered.reduce((s, x) => s + x.comisionNueva, 0)),
    diferencia: round2(filtered.reduce((s, x) => s + x.diferencia, 0)),
  };
}

/**
 * Calcula comisiones del lote nuevo con los % ya establecidos del lote anterior.
 * Diferencia a cancelar = comisión nueva − lo ya cancelado del primer lote.
 *
 * `pagada_*` debe venir de comisiones_mes / comisiones_preliminar (montos reales cancelados).
 * Si no hubo pagos, pagada=0 y se cancela la comisión nueva completa.
 */
export function calcularDiferenciaCambioLote(
  lotePagado: LotePagadoLike,
  precioNuevo: number
): CambioLoteCalculo {
  const precioAnterior = toNum(lotePagado.precio_venta);
  const precio = toNum(precioNuevo);

  const share1 = toNum(lotePagado.participacion_emp1);
  const share2 = toNum(lotePagado.participacion_emp2);
  const partIC =
    (String(lotePagado.vta_empresa1 || "").toUpperCase() === "IC" ? share1 : 0) +
    (String(lotePagado.vta_empresa2 || "").toUpperCase() === "IC" ? share2 : 0);
  const partIG =
    (String(lotePagado.vta_empresa1 || "").toUpperCase() === "IG" ? share1 : 0) +
    (String(lotePagado.vta_empresa2 || "").toUpperCase() === "IG" ? share2 : 0);

  const defs: Array<{
    key: string;
    label: string;
    grupo: SlotComision["grupo"];
    empresa?: string;
    pct: number;
    comisionAntigua: number;
    pagada: number;
  }> = [
    {
      key: "asesor1",
      label: String(lotePagado.asesor1 || "Asesor 1"),
      grupo: "asesor",
      empresa: normalizeEmpresaAsesor(
        lotePagado.empresa1 || lotePagado.vta_ase1empresa
      ),
      pct: toNum(lotePagado.porcentaje_comision1),
      comisionAntigua: toNum(lotePagado.comision_asesor1),
      pagada: toNum(lotePagado.pagada_a1),
    },
    {
      key: "asesor2",
      label: String(lotePagado.asesor2 || "Asesor 2"),
      grupo: "asesor",
      empresa: normalizeEmpresaAsesor(
        lotePagado.empresa2 || lotePagado.vta_ase2empresa
      ),
      pct: toNum(lotePagado.porcentaje_comision2),
      comisionAntigua: toNum(lotePagado.comision_asesor2),
      pagada: toNum(lotePagado.pagada_a2),
    },
    {
      key: "asesor3",
      label: String(lotePagado.asesor3 || "Asesor 3"),
      grupo: "asesor",
      empresa: normalizeEmpresaAsesor(
        lotePagado.empresa3 || lotePagado.vta_ase3empresa
      ),
      pct: toNum(lotePagado.porcentaje_comision3),
      comisionAntigua: toNum(lotePagado.comision_asesor3),
      pagada: toNum(lotePagado.pagada_a3),
    },
    {
      key: "asesor4",
      label: String(lotePagado.asesor4 || "Asesor 4"),
      grupo: "asesor",
      empresa: normalizeEmpresaAsesor(
        lotePagado.empresa4 || lotePagado.vta_ase4empresa
      ),
      pct: toNum(lotePagado.porcentaje_comision4),
      comisionAntigua: toNum(lotePagado.comision_asesor4),
      pagada: toNum(lotePagado.pagada_a4),
    },
    {
      key: "ic",
      label: partIC > 0 ? `Empresa IC (${partIC}% de 6%)` : "Empresa IC",
      grupo: "empresa",
      empresa: "IC",
      pct: toNum(lotePagado.porcentaje_ic_x_lote),
      comisionAntigua: toNum(lotePagado.comision_ic),
      pagada: toNum(lotePagado.pagada_ic),
    },
    {
      key: "ig",
      label: partIG > 0 ? `Empresa IG (${partIG}% de 6%)` : "Empresa IG",
      grupo: "empresa",
      empresa: "IG",
      pct: toNum(lotePagado.porcentaje_ig_x_lote),
      comisionAntigua: toNum(lotePagado.comision_ig),
      pagada: toNum(lotePagado.pagada_ig),
    },
    {
      key: "supervisor",
      label: "Supervisor",
      grupo: "supervisor",
      pct: toNum(lotePagado.porcentaje_supervisor) || 0.25,
      comisionAntigua: toNum(lotePagado.comision_sup),
      pagada: toNum(lotePagado.pagada_sup),
    },
  ];

  const slots: SlotComision[] = defs
    .filter((d) => d.pct > 0 || d.comisionAntigua > 0 || d.pagada > 0)
    .map((d) => {
      const comisionNueva =
        d.pct > 0 ? round2((precio * d.pct) / 100) : round2(d.comisionAntigua);
      const pagada = round2(d.pagada);
      return {
        key: d.key,
        label: d.label,
        grupo: d.grupo,
        empresa: d.empresa || "",
        porcentaje: d.pct,
        comisionAntigua: round2(d.comisionAntigua),
        pagada,
        comisionNueva,
        diferencia: round2(comisionNueva - pagada),
      };
    });

  return {
    precioAnterior: round2(precioAnterior),
    precioNuevo: round2(precio),
    diferenciaPrecio: round2(precio - precioAnterior),
    slots,
    totalPagado: round2(slots.reduce((s, x) => s + x.pagada, 0)),
    totalComisionNueva: round2(slots.reduce((s, x) => s + x.comisionNueva, 0)),
    totalDiferencia: round2(slots.reduce((s, x) => s + x.diferencia, 0)),
    resumen: {
      asesores: sumGrupo(slots, "asesor"),
      empresa: sumGrupo(slots, "empresa"),
      supervisor: sumGrupo(slots, "supervisor"),
    },
  };
}
