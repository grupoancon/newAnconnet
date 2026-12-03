import { requirePermiso } from "@/lib/auth/guard"

import { TramitesContent } from "./tramites-content"

export default async function TramitesPage() {
  await requirePermiso("tramites:ver", "Trámites del lote")

  return <TramitesContent />
}
