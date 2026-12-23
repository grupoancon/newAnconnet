/** Prefijos de lote → nombre de proyecto (comisiones / reportes). */

function cleanLoteKey(inmueble: string | null | undefined): string {
  return String(inmueble || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toUpperCase();
}

export function getProyectoFromLote(inmueble: string | null | undefined): string {
  const lote = cleanLoteKey(inmueble);
  if (!lote) return "";
  if (lote.startsWith("BC")) return "BALCON DEL CAONY";
  if (lote.startsWith("ED")) return "EL EDEN";
  if (lote.startsWith("EJ")) return "EL JARDIN";
  if (lote.startsWith("EM")) return "EL MANANTIAL";
  if (lote.startsWith("F-") || lote.startsWith("F ")) return "LA FONTANA";
  if (lote.startsWith("ML")) return "MIRADOR DEL LAGO";
  if (lote.startsWith("G-") || lote.startsWith("G ")) return "PUERTO QUITO GARDEN";
  if (lote.startsWith("MR")) return "MI REFUGIO";
  // Perla Verde antes que PR* (Praderas)
  if (
    lote.startsWith("PV") ||
    lote.startsWith("PE-") ||
    lote.startsWith("PE ") ||
    /^PE\d/.test(lote) ||
    lote.includes("PERLA")
  ) {
    return "PERLA VERDE";
  }
  if (lote.startsWith("PR")) return "PRADERAS DE PUERTO QUITO";
  return "";
}

/** Normaliza alias / nombres parciales al catálogo oficial. */
export function normalizeProyectoNombre(nombre: string): string {
  const u = String(nombre || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (!u || u === "SIN PROYECTO") return "";
  if (u.includes("PERLA") || u === "PV" || u.startsWith("PV ")) return "PERLA VERDE";
  if (u.includes("PRADERA")) return "PRADERAS DE PUERTO QUITO";
  if (u.includes("GARDEN")) return "PUERTO QUITO GARDEN";
  if (u.includes("FONTANA")) return "LA FONTANA";
  if (u.includes("JARDIN")) return "EL JARDIN";
  if (u.includes("EDEN")) return "EL EDEN";
  if (u.includes("MANANTIAL")) return "EL MANANTIAL";
  if (u.includes("MIRADOR")) return "MIRADOR DEL LAGO";
  if (u.includes("REFUGIO")) return "MI REFUGIO";
  if (u.includes("BALCON") || u.includes("CAONY")) {
    return "BALCON DEL CAONY";
  }
  return String(nombre || "").trim();
}

/**
 * Resuelve el proyecto para reportes.
 * Prioriza Perla Verde si el lote o el nombre lo indican;
 * luego el prefijo del lote; luego el nombre guardado.
 */
export function resolveProyecto(
  proyecto: unknown,
  inmueble: unknown
): string {
  const fromLote = getProyectoFromLote(String(inmueble || ""));
  const fromName = normalizeProyectoNombre(String(proyecto || ""));
  if (fromLote === "PERLA VERDE" || fromName === "PERLA VERDE") {
    return "PERLA VERDE";
  }
  if (fromLote) return fromLote;
  return fromName || "SIN PROYECTO";
}

/** Completa `proyecto` en filas de comisión / cierre / preliminar. */
export function ensureProyectoOnRows<T extends Record<string, unknown>>(
  rows: T[]
): T[] {
  return rows.map((r) => ({
    ...r,
    proyecto: resolveProyecto(r.proyecto, r.inmueble),
  }));
}

/** Orden preferido en tablas resumen por proyecto. */
export const PROYECTO_ORDER = [
  "EL JARDIN",
  "EL EDEN",
  "EL MANANTIAL",
  "MIRADOR DEL LAGO",
  "LA FONTANA",
  "BALCON DEL CAONY",
  "PUERTO QUITO GARDEN",
  "PRADERAS DE PUERTO QUITO",
  "PERLA VERDE",
  "MI REFUGIO",
];

export function sortProyectosByOrder(nombres: string[]): string[] {
  const rank = (n: string) => {
    const i = PROYECTO_ORDER.indexOf(n);
    return i === -1 ? 1000 : i;
  };
  return [...nombres].sort((a, b) => {
    const d = rank(a) - rank(b);
    return d !== 0 ? d : a.localeCompare(b);
  });
}
