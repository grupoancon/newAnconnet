type FinanciamientoGuardado = {
  total_financ: string | null
  discount: string | null
  extra_discount: string | null
  promo_discount: string | null
} | null

function numero(valor: string | number | null | undefined): number | null {
  if (valor == null || valor === "") return null
  const n = typeof valor === "string" ? parseFloat(valor) : valor
  return Number.isFinite(n) ? n : null
}

export function valorLoteFinanciamiento({
  pvpInventario,
  lotePriceProceso,
}: {
  financiamiento?: FinanciamientoGuardado | undefined
  finanStatus?: string | null | undefined
  pvpInventario: string | number | null | undefined
  lotePriceProceso: string | number | null | undefined
}): number | null {
  return numero(pvpInventario) ?? numero(lotePriceProceso)
}
