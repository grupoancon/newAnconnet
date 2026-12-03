import Script from "next/script"
import { ExternalLink } from "lucide-react"

import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"

// Formulario de ClickUp para mandar tickets / solicitudes. Lo puede usar cualquier
// usuario con sesión (no pide permiso). El script de ClickUp ajusta el alto del iframe
// al contenido (clase `clickup-dynamic-height`); el min-h es por si el script no carga.
const FORMULARIO_URL =
  "https://forms.clickup.com/90171463512/f/2kza6nur-1697/47G2NLFD4QZ8RZK2OX"

export default function SolicitudesPage() {
  return (
    <>
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <PageHeader
          eyebrow="Soporte"
          title="Solicitudes"
          actions={
            <Button asChild variant="outline" size="sm">
              <a href={FORMULARIO_URL} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-4" />
                Abrir en otra pestaña
              </a>
            </Button>
          }
        />

        <p className="text-muted-foreground mt-1 mb-4 text-sm">
          Envía un ticket con lo que necesitas o el problema que encontraste.
        </p>

        <div className="bg-card overflow-hidden rounded-xl border">
          <iframe
            title="Formulario de solicitudes"
            src={FORMULARIO_URL}
            className="clickup-embed clickup-dynamic-height block min-h-[900px] w-full border-0 bg-transparent"
            width="100%"
            height="100%"
          />
        </div>

        <Script
          src="https://app-cdn.clickup.com/assets/js/forms-embed/v1.js"
          strategy="afterInteractive"
        />
      </div>
    </>
  )
}
