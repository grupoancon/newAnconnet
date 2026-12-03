import { requirePermiso } from "@/lib/auth/guard"

import { ReporteTramitesContent } from "./reporte-tramites-content"

export default async function ReporteTramitesPage() {
  await requirePermiso("tramites:ver", "Reporte de trámites del lote")

  return <ReporteTramitesContent />
}
