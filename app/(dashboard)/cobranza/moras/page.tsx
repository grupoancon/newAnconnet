import { requirePermiso } from "@/lib/auth/guard"

import { MorasContent } from "./moras-content"

export default async function MorasPage() {
  await requirePermiso("cobranza:ver", "Moras")

  return <MorasContent />
}
