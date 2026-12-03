import { requirePermiso } from "@/lib/auth/guard"

import { ActaLiquidacionContent } from "./acta-content"

export default async function ActaLiquidacionPage({
  params,
}: {
  params: { id: string }
}) {
  await requirePermiso("tramites:ver", "Acta de liquidación")

  return <ActaLiquidacionContent id={Number(params.id)} />
}
