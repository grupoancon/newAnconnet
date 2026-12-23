import { requirePermiso } from "@/lib/auth/guard"

import { AjustesContent } from "./ajustes-content"

export default async function AjustesPage() {
  await requirePermiso("comisiones:ver", "Comisiones")

  return <AjustesContent />
}
