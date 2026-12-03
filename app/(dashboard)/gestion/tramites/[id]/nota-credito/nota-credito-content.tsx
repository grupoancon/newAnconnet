"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronLeft } from "lucide-react"

import { BotonImprimir } from "@/components/shared/boton-imprimir"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { Spinner } from "@/components/shared/spinner"
import {
  TramitesApiError,
  tramitesApi,
  type DetalleTramite,
  type RepresentanteFirma,
} from "@/lib/api/tramites-api"
import { montoEnLetras } from "@/lib/tramites"

// Mismo texto del "Certificado" de nota de crédito de la intranet vieja.

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
]

function numero(v: string | number | null | undefined) {
  const n = Number(v)
  if (v === null || v === undefined || v === "" || Number.isNaN(n)) return "—"
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// "1 de diciembre de 2026"
function fechaTexto(iso: string | null | undefined) {
  const f = iso ? new Date(iso) : new Date()
  const d = Number.isNaN(f.getTime()) ? new Date() : f
  return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`
}

const RAZON: Record<string, string> = {
  retiro_desistimiento: "desistimiento",
  retiro_incumplimiento: "incumplimiento",
}

const CONSIDERACIONES = [
  "Para hacer efectiva la NC el comprador deberá cumplir el abono mínimo fijado para firma de convenio.",
  "Aplica con la presentación de este documento original.",
  "Este certificado puede ser endosado o utilizado por el beneficiario inicial.",
  "Este certificado tiene una duración de 3 años a partir de la fecha de emisión y es por el valor total de NC.",
]

/** Certificado de nota de crédito de un retiro, para imprimir y firmar. */
export function CertificadoNotaCreditoContent({ id }: { id: number }) {
  const [detalle, setDetalle] = useState<DetalleTramite | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [representantes, setRepresentantes] = useState<RepresentanteFirma[]>([])
  const [firmante, setFirmante] = useState("")
  const [cargo, setCargo] = useState("Jefe de Gestión y Crédito")
  const [tratamiento, setTratamiento] = useState("Señor(a)")

  useEffect(() => {
    tramitesApi
      .detalle(id)
      .then(setDetalle)
      .catch((e) =>
        setError(
          e instanceof TramitesApiError ? e.message : "No se pudo cargar el certificado."
        )
      )
    tramitesApi
      .representantes()
      .then((lista) => {
        setRepresentantes(lista)
        if (lista[0]) setFirmante(String(lista[0].id))
      })
      .catch(() => setRepresentantes([]))
  }, [id])

  if (error || !detalle) {
    return (
      <div className="flex h-full flex-col">
        <DashboardTopbar />
        {error ? (
          <div className="p-4 sm:p-6.5">
            <EmptyState
              title="No se pudo cargar el certificado"
              description={error}
              dashed
            />
          </div>
        ) : (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
      </div>
    )
  }

  const { tramite: t, asesor } = detalle
  const valido = t.aplica_nota_credito && ["aprobado", "ejecutado"].includes(t.estado)
  const representante = representantes.find((r) => String(r.id) === firmante) ?? null
  const claseControl = "border-input bg-card h-9 rounded-md border px-2 text-[13px]"

  return (
    <div className="flex h-full flex-col">
      {/* La barra de arriba no sale en la impresión. */}
      <div className="no-print print:hidden">
        <DashboardTopbar />
      </div>
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5 print:p-0">
        <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 print:hidden">
          <Link
            href={`/gestion/tramites/${id}`}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12.5px] font-semibold"
          >
            <ChevronLeft className="size-4" /> Volver al trámite
          </Link>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-[12.5px]">
            <select
              aria-label="Tratamiento del cliente"
              value={tratamiento}
              onChange={(e) => setTratamiento(e.target.value)}
              className={claseControl}
            >
              <option>Señor(a)</option>
              <option>Señora</option>
              <option>Señor</option>
            </select>
            <select
              aria-label="Firma por la empresa"
              value={firmante}
              onChange={(e) => setFirmante(e.target.value)}
              className={claseControl}
            >
              {representantes.length === 0 ? (
                <option value="">Sin representantes</option>
              ) : null}
              {representantes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
            <input
              aria-label="Cargo de quien firma"
              value={cargo}
              onChange={(e) => setCargo(e.target.value)}
              className={`${claseControl} w-52`}
            />
            <BotonImprimir
              type="button"
              size="sm"
              selector=".certificado-nc"
              nombreArchivo={`Nota de crédito ${t.lote}`}
            />
          </div>
        </div>

        {!valido ? (
          <p className="mx-auto mb-4 max-w-[210mm] rounded border border-amber-500 bg-amber-50 px-3 py-1.5 text-center text-[12px] font-bold text-amber-800 print:hidden">
            {t.aplica_nota_credito
              ? "El retiro todavía no está aprobado: este certificado es un borrador."
              : "Este retiro no tiene nota de crédito."}
          </p>
        ) : null}

        <div className="certificado-nc mx-auto max-w-[210mm] bg-white px-14 py-12 text-[13.5px] leading-relaxed text-black shadow-sm print:shadow-none">
          <p className="mb-10 text-right">Quito, {fechaTexto(t.revisado_at)}.</p>

          <h1 className="mb-8 text-center text-[18px] font-bold tracking-wide">
            CERTIFICADO
          </h1>

          <p className="mb-6 text-justify">
            Por medio de la presente certifico que, los valores descontados en la
            liquidación por {RAZON[t.tipo] ?? "retiro"} de compra del lote <b>{t.lote}</b>{" "}
            de la Urbanización <b>{t.proyecto ?? "—"}</b>, cliente {tratamiento}{" "}
            <b>{t.cliente ?? "—"}</b> con número de identificación{" "}
            <b>{t.cedula ?? "—"}</b> valor USD. <b>{numero(t.nota_credito)}</b> (
            {montoEnLetras(t.nota_credito)} dólares), serán acreditados en la compra de un
            nuevo inmueble propiedad de Inmoconstrucciones Cía. Ltda.
          </p>

          <table className="mx-auto mb-8 w-full max-w-[140mm] border-collapse text-[13px]">
            <thead>
              <tr className="bg-neutral-300">
                <th className="border border-black px-3 py-1.5 text-left font-bold">
                  Detalle de registros
                </th>
                <th className="border border-black px-3 py-1.5 font-bold">Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-3 py-1">MULTA {t.lote}</td>
                <td className="border border-black px-3 py-1 text-right">
                  {numero(t.nota_credito)}
                </td>
              </tr>
              <tr className="font-bold">
                <td className="border border-black px-3 py-1">
                  TOTAL NOTA DE CRÉDITO{" "}
                  <span className="font-normal">· A favor del cliente</span>
                </td>
                <td className="border border-black px-3 py-1 text-right">
                  {numero(t.nota_credito)}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mb-1">Sin otro particular,</p>
          <p className="mb-24">Atentamente,</p>

          <div className="mb-10 w-72">
            <div className="mb-2 border-t border-neutral-500" />
            <p className="font-semibold uppercase">
              {representante?.nombre ?? "________________"}
            </p>
            <p>{cargo}</p>
            <p className="font-bold">INMOCONSTRUCCIONES CIA. LTDA</p>
          </div>

          <h2 className="mb-2 font-bold">Consideraciones:</h2>
          <ul className="mb-8 list-disc pl-6 text-[12.5px]">
            {CONSIDERACIONES.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>

          <p className="text-[12.5px]">
            <b>Asesor:</b> {asesor ?? "—"}
          </p>
        </div>
      </div>
    </div>
  )
}
