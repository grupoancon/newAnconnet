import { requirePermiso } from "@/lib/auth/guard"

import { CertificadoNotaCreditoContent } from "./nota-credito-content"

export default async function CertificadoNotaCreditoPage({
  params,
}: {
  params: { id: string }
}) {
  await requirePermiso("tramites:ver", "Certificado de nota de crédito")

  return <CertificadoNotaCreditoContent id={Number(params.id)} />
}
