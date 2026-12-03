import { requirePermiso } from "@/lib/auth/guard"

import { ConfiguracionCobranzaContent } from "./configuracion-content"

export default async function ConfiguracionCobranzaPage() {
  await requirePermiso("cobranza:configurar", "Configuración de cobranza")

  return <ConfiguracionCobranzaContent />
}
