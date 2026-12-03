import { requirePermiso } from "@/lib/auth/guard"

import { EscriturasContent } from "./escrituras-content"

export default async function EscriturasPage() {
  await requirePermiso("escrituras:ver", "Escrituras")

  return <EscriturasContent />
}
