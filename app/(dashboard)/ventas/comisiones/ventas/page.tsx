import { requirePermiso } from "@/lib/auth/guard"

import { VentasMesContent } from "./ventas-mes-content"

export default async function VentasMesPage() {
  await requirePermiso("comisiones:ver", "Comisiones")

  return <VentasMesContent />
}
