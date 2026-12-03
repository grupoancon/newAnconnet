import { requirePermiso } from "@/lib/auth/guard"

import { CampanasContent } from "./campanas-content"

export default async function CampanasPage() {
  await requirePermiso("cobranza:ver", "Campañas de cobranza")

  return <CampanasContent />
}
