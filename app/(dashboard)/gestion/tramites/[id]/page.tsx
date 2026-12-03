import { requirePermiso } from "@/lib/auth/guard"

import { TramiteDetalleContent } from "./tramite-detalle-content"

export default async function TramiteDetallePage({ params }: { params: { id: string } }) {
  await requirePermiso("tramites:ver", "Trámite del lote")

  return <TramiteDetalleContent id={Number(params.id)} />
}
