"use client"

import { useEffect, useState } from "react"
import { Download } from "lucide-react"
import Link from "next/link"

import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  listarMisSolicitudesVacaciones,
  marcarReporteVacacionDescargado,
  type SolicitudVacacionBackend,
} from "@/lib/api/rrhh-api"
import { buscarMiSolicitante, descargarReporteVacaciones } from "@/lib/rrhh-reportes-pdf"

// "2026-12-09" -> "09/12/2026"
function formatearFecha(fecha: string | null): string {
  if (!fecha) return "—"
  const [anio, mes, dia] = fecha.slice(0, 10).split("-")
  return `${dia}/${mes}/${anio}`
}

// Aviso en el inicio para quien tiene vacaciones de diciembre asignadas por RRHH y
// todavía no descargó su reporte (para firmarlo y entregarlo físico). Desaparece apenas
// lo descarga. No muestra nada si no aplica o si la consulta falla.
export function AvisoVacacionesDiciembre() {
  const toast = useToast()
  const [pendiente, setPendiente] = useState<SolicitudVacacionBackend | null>(null)
  const [descargando, setDescargando] = useState(false)

  useEffect(() => {
    listarMisSolicitudesVacaciones()
      .then((solicitudes) =>
        setPendiente(
          solicitudes.find(
            (s) =>
              s.colectiva &&
              (s.state ?? "").trim().toLowerCase() === "aprobado" &&
              !s.reporte_descargado_at
          ) ?? null
        )
      )
      .catch(() => {
        // Silencioso: el aviso no debe romper el inicio.
      })
  }, [])

  if (!pendiente) return null

  async function manejarDescargar() {
    if (!pendiente) return
    setDescargando(true)
    try {
      const datos = await buscarMiSolicitante()
      await descargarReporteVacaciones(pendiente, datos)
      await marcarReporteVacacionDescargado(pendiente.id).catch(() => {})
      setPendiente(null)
    } catch (err) {
      toast({
        variant: "error",
        title: "No se pudo generar el reporte",
        description:
          err instanceof Error && err.message ? err.message : "Intenta de nuevo.",
      })
    } finally {
      setDescargando(false)
    }
  }

  return (
    <div className="bg-status-reservado-bg text-status-reservado-fg flex shrink-0 flex-col gap-4 rounded-lg p-5 sm:flex-row sm:items-center">
      <div className="flex flex-1 items-center gap-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/50">
          <Download className="size-5" strokeWidth={1.8} />
        </div>
        <div>
          <div className="text-[15px] font-extrabold">
            Descarga tu reporte de vacaciones de diciembre
          </div>
          <p className="mt-0.5 text-[13px]">
            Tus vacaciones son del {formatearFecha(pendiente.dateS)} al{" "}
            {formatearFecha(pendiente.dateE)}. Descarga el reporte, fírmalo y entrégalo
            físico a Recursos Humanos.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" asChild>
          <Link href="/rrhh?tab=vacaciones">Ver en RRHH</Link>
        </Button>
        <Button disabled={descargando} onClick={manejarDescargar}>
          {descargando ? "Generando…" : "Descargar reporte"}
        </Button>
      </div>
    </div>
  )
}
