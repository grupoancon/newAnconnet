import { requirePermiso } from "@/lib/auth/guard"

import { CampanaDetalleContent } from "./campana-detalle-content"

export default async function CampanaDetallePage({ params }: { params: { id: string } }) {
  await requirePermiso("cobranza:ver", "Campaña de cobranza")

  return <CampanaDetalleContent id={Number(params.id)} />
}
