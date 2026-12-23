import { requirePermiso } from "@/lib/auth/guard"

import { ProcesamientoContent } from "./procesamiento-content"

export default async function ProcesamientoPage() {
  await requirePermiso("comisiones:ver", "Comisiones")

  return <ProcesamientoContent />
}
