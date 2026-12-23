import { requirePermiso } from "@/lib/auth/guard"

import { ComisionesContent } from "./comisiones-content"

export default async function ComisionesPage() {
  await requirePermiso("comisiones:ver", "Comisiones")

  return <ComisionesContent />
}
