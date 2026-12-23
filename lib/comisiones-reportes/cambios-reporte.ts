import { resolveProyecto } from "./proyecto-desde-lote";

export type CambioReporteFila = {
  lote_anterior: string;
  lote_nuevo: string;
  proyecto: string;
  cliente: string;
  precio_anterior: number;
  precio_nuevo: number;
  diferencia_precio: number;
  total_a_pagar: number;
  asesores: string;
  empresas: string;
  estado: string;
  observaciones: string;
};

export function isFilaCambio(r: Record<string, unknown>): boolean {
  if (r.is_cambio === true || r.is_cambio === 1 || r.is_cambio === "1") return true;
  return String(r.observaciones || "")
    .trim()
    .toUpperCase()
    .startsWith("CAMBIO:");
}

/** Normaliza flechas unicode a ASCII (jsPDF/Helvetica no soporta →). */
export function asciiArrowText(s: string): string {
  return String(s || "")
    .replace(/[\u2192\u21D2\u2794\u27A1\u00BB]/g, "->")
    .replace(/→/g, "->")
    .replace(/…/g, "...")
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'");
}

export function parseCambioObservacion(obs: string): {
  lote_anterior: string;
  lote_nuevo: string;
  extra: string;
} {
  const raw = asciiArrowText(String(obs || "").trim());
  const m = raw.match(
    /^CAMBIO:\s*(.+?)\s*(?:->|=>)\s*([^|]+?)(?:\s*\|\s*(.*))?$/i
  );
  if (!m) {
    return { lote_anterior: "", lote_nuevo: "", extra: raw };
  }
  return {
    lote_anterior: m[1].trim(),
    lote_nuevo: m[2].trim(),
    extra: (m[3] || "").trim(),
  };
}

function n(v: unknown): number {
  const x = parseFloat(String(v ?? 0));
  return Number.isFinite(x) ? x : 0;
}

function asesoresDeFila(r: Record<string, unknown>): { nombres: string[]; empresas: string[] } {
  const nombres: string[] = [];
  const empresas: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const nom = String(r[`asesor${i}`] || r[`nombre_asesor${i}`] || "").trim();
    if (!nom || nom.toUpperCase() === "NA") continue;
    nombres.push(nom);
    const emp = String(r[`empresa${i}`] || r[`empresa_asesor${i}`] || "").trim();
    if (emp && emp.toUpperCase() !== "NA") empresas.push(emp);
  }
  return { nombres, empresas };
}

/** Extrae filas de cambio de lote para reportes preliminar / cierre. */
export function extractCambiosFromRows(
  rawRows: Record<string, unknown>[] | undefined | null
): CambioReporteFila[] {
  if (!rawRows?.length) return [];

  const out: CambioReporteFila[] = [];

  for (const r of rawRows) {
    if (!isFilaCambio(r)) continue;

    const obs = String(r.observaciones || "");
    const parsed = parseCambioObservacion(obs);
    const loteNuevo = String(r.inmueble || parsed.lote_nuevo || "").trim();
    const loteAnt = String(
      r.lote_anterior_cambio || parsed.lote_anterior || ""
    ).trim();
    const precioNuevo = n(r.precio_venta);
    const precioAnt = n(r.precio_anterior) || n(r.precioAnterior);
    const diffPrecio =
      n(r.diferencia_precio) ||
      (precioAnt > 0 ? precioNuevo - precioAnt : 0);

    const totalAPagar =
      n(r.total_diferencia_cambio) ||
      n(r.total_diferencia) ||
      n(r.por_pagar_asesor1) +
        n(r.por_pagar_asesor2) +
        n(r.por_pagar_asesor3) +
        n(r.por_pagar_asesor4) +
        n(r.por_pagar_ic) +
        n(r.por_pagar_ig) +
        n(r.por_pagar_superv) +
        n(r.por_pagar_supervisor);

    const { nombres, empresas } = asesoresDeFila(r);

    out.push({
      lote_anterior: loteAnt,
      lote_nuevo: loteNuevo,
      proyecto: resolveProyecto(r.proyecto, loteNuevo),
      cliente: String(r.cliente || ""),
      precio_anterior: precioAnt,
      precio_nuevo: precioNuevo,
      diferencia_precio: diffPrecio,
      total_a_pagar: totalAPagar,
      asesores: nombres.join(", "),
      empresas: Array.from(new Set(empresas)).join(", "),
      estado: String(r.estado || "").trim().toUpperCase() || "PAGO COMPLETO",
      observaciones: parsed.extra || obs,
    });
  }

  return out.sort((a, b) =>
    a.lote_nuevo.localeCompare(b.lote_nuevo, "es")
  );
}
