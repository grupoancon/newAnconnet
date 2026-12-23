import { requirePermiso } from "@/lib/auth/guard"

import { AbonosContent } from "./abonos-content"

export default async function AbonosPage() {
  await requirePermiso("comisiones:editar", "Comisiones")

  return <AbonosContent />
}
