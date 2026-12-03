import { requirePermiso } from "@/lib/auth/guard"

import { ConfiguracionEscriturasContent } from "./configuracion-content"

export default async function ConfiguracionEscriturasPage() {
  await requirePermiso("escrituras:configurar", "Configuración de escrituras")

  return <ConfiguracionEscriturasContent />
}
