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

// Mismo formato del "Anexo · Liquidación de retiro" de la intranet vieja.

const MESES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
]

// 33,524.96 (sin símbolo, como en el recuadro de datos)
function numero(v: string | number | null | undefined) {
  const n = Number(v)
  if (v === null || v === undefined || v === "" || Number.isNaN(n)) return "—"
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// $1,000.00
function dolares(v: string | number | null | undefined) {
  const t = numero(v)
  return t === "—" ? t : `$${t}`
}

// 2026-07-20 → "20 jul 2026"
function fechaLarga(iso: string | null | undefined) {
  if (!iso) return "—"
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number)
  return a && m && d ? `${d} ${MESES[m - 1]} ${a}` : "—"
}

// Fecha local AAAA-MM-DD de una fecha ISO con hora.
function fechaCorta(iso: string | null | undefined) {
  if (!iso) return "—"
  const f = new Date(iso)
  if (Number.isNaN(f.getTime())) return iso.slice(0, 10)
  const dos = (n: number) => String(n).padStart(2, "0")
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`
}

const RAZON: Record<string, string> = {
  retiro_desistimiento: "DESISTIMIENTO",
  retiro_incumplimiento: "INCUMPLIMIENTO",
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <>
      <dt className="font-bold">{etiqueta}</dt>
      <dd>{valor}</dd>
    </>
  )
}

function Linea({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="font-semibold">{etiqueta}</dt>
      <dd className="shrink-0 font-normal">{valor}</dd>
    </div>
  )
}

/** Anexo · Liquidación de retiro, para imprimir y firmar. */
export function ActaLiquidacionContent({ id }: { id: number }) {
  const [detalle, setDetalle] = useState<DetalleTramite | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [representantes, setRepresentantes] = useState<RepresentanteFirma[]>([])
  const [firmante, setFirmante] = useState<string>("")

  useEffect(() => {
    tramitesApi
      .detalle(id)
      .then(setDetalle)
      .catch((e) =>
        setError(e instanceof TramitesApiError ? e.message : "No se pudo cargar el acta.")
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
            <EmptyState title="No se pudo cargar el acta" description={error} dashed />
          </div>
        ) : (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
      </div>
    )
  }

  const { tramite: t, conceptos, cuotas } = detalle
  const borrador = !["aprobado", "ejecutado"].includes(t.estado)
  const representante = representantes.find((r) => String(r.id) === firmante) ?? null
  const totalDescontar =
    Number(t.multa) + Number(t.gastos_administrativos) + Number(t.total_otros)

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
          <label className="ml-auto flex items-center gap-2 text-[12.5px]">
            <span className="text-muted-foreground font-semibold">
              Firma por la empresa
            </span>
            <select
              value={firmante}
              onChange={(e) => setFirmante(e.target.value)}
              className="border-input bg-card h-9 rounded-md border px-2 text-[13px]"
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
          </label>
          <BotonImprimir
            type="button"
            size="sm"
            selector=".acta-liquidacion"
            nombreArchivo={`Liquidación de retiro ${t.lote}`}
          />
        </div>

        <div className="acta-liquidacion mx-auto max-w-[210mm] bg-white px-8 py-8 text-[10.5px] leading-snug text-black shadow-sm print:shadow-none">
          {borrador ? (
            <p className="mb-4 rounded border border-amber-500 bg-amber-50 px-3 py-1.5 text-center text-[10px] font-bold text-amber-800">
              BORRADOR — el retiro todavía no está aprobado.
            </p>
          ) : null}

          <h1 className="mb-6 text-center text-[14px] leading-tight font-bold">
            ANEXO
            <br />
            LIQUIDACIÓN DE RETIRO
          </h1>

          <dl className="mx-auto mb-6 grid max-w-[175mm] grid-cols-[150px_1fr_80px_1fr] gap-x-3 gap-y-0.5 rounded-lg border border-neutral-300 px-4 py-3 uppercase">
            <dt className="font-semibold">Fecha:</dt>
            <dd className="col-span-3">{fechaCorta(t.revisado_at ?? t.created_at)}</dd>
            <dt className="font-semibold">Cliente:</dt>
            <dd className="col-span-3">{t.cliente ?? "—"}</dd>
            <dt className="font-semibold">Proyecto:</dt>
            <dd className="col-span-3">{t.proyecto ?? "—"}</dd>
            <dt className="font-semibold">Inmueble:</dt>
            <dd className="col-span-3">{t.lote}</dd>
            <Dato etiqueta="Valor del lote:" valor={numero(t.precio_venta)} />
            <Dato etiqueta="Mts:" valor={t.superficie ? Number(t.superficie) : "—"} />
            <dt className="font-semibold">Razón:</dt>
            <dd className="col-span-3">{RAZON[t.tipo] ?? t.tipo}</dd>
            <dt className="font-semibold">Abono realizado:</dt>
            <dd className="col-span-3">{numero(t.total_abonado)}</dd>
            <dt className="font-semibold">Adicionales:</dt>
            <dd className="col-span-3">{numero(t.anticipos_escritura)}</dd>
            <dt className="font-semibold">Abono capital:</dt>
            <dd className="col-span-3">{numero(t.abono_capital)}</dd>
          </dl>

          <p className="mb-4 text-[11px]">
            Estimado cliente, a continuación presentamos la liquidación según convenio
            firmado con fecha: {fechaLarga(t.fecha_firma)}
          </p>

          <div className="mb-6 grid grid-cols-2 gap-5">
            <div className="rounded-lg border border-neutral-300 p-4">
              <h2 className="mb-3 text-[14px] font-bold">Detalle de ingresos</h2>
              <dl className="flex flex-col gap-1">
                <Linea
                  etiqueta="Abonos realizados al capital"
                  valor={dolares(t.abono_capital)}
                />
                <Linea
                  etiqueta="Anticipos escritura"
                  valor={dolares(t.anticipos_escritura)}
                />
                <div className="h-3" />
                <Linea etiqueta="Días en mora" valor={String(t.dias_mora ?? 0)} />
              </dl>
            </div>
            <div className="rounded-lg border border-neutral-300 p-4">
              <h2 className="mb-3 text-[14px] font-bold">Detalle de gastos</h2>
              <dl className="flex flex-col gap-1">
                <Linea etiqueta="Multa" valor={dolares(t.multa)} />
                <Linea
                  etiqueta="Gastos Administrativos, cobranza y manejo de cartera"
                  valor={dolares(t.gastos_administrativos)}
                />
                {conceptos.map((c) => (
                  <Linea key={c.id} etiqueta={c.concepto} valor={dolares(c.valor)} />
                ))}
                <Linea etiqueta="Total otros gastos" valor={dolares(t.total_otros)} />
                <Linea etiqueta="Total a descontar" valor={dolares(totalDescontar)} />
              </dl>
            </div>
          </div>

          <div className="mb-3 flex justify-center">
            <table className="border-collapse text-[10.5px]">
              <thead>
                <tr className="bg-neutral-300">
                  <th className="border border-black px-3 py-1.5 font-bold">Detalle</th>
                  <th className="border border-black px-3 py-1.5 font-bold">
                    Fecha Pago
                  </th>
                  <th className="border border-black px-3 py-1.5 font-bold">Valor</th>
                </tr>
              </thead>
              <tbody>
                {cuotas.map((c) => (
                  <tr key={c.id}>
                    <td className="border border-black px-3 py-1">Cuota {c.numero}</td>
                    <td className="border border-black px-3 py-1">
                      {c.fecha.slice(0, 10)}
                    </td>
                    <td className="border border-black px-3 py-1 text-right">
                      {dolares(c.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mb-2 pl-[52%] text-[11px] font-bold">
            TOTAL A DEVOLVER: {dolares(t.devolucion)}
          </p>
          {t.aplica_nota_credito ? (
            <p className="mb-2 pl-[52%] text-[10.5px] font-semibold">
              NOTA DE CRÉDITO: {dolares(t.nota_credito)}
            </p>
          ) : null}

          <p className="mt-8 mb-24 px-8 text-[10.5px] font-medium">
            *Por medio del presente yo {t.cliente ?? "________________"} acepto esta
            liquidación, con el compromiso de no realizar ningún reclamo posterior.
          </p>

          <div className="grid grid-cols-2 gap-16 px-10 text-[10.5px] uppercase">
            <div>
              <div className="mb-2 border-t border-neutral-400" />
              <p>{t.cliente ?? "—"}</p>
              <p className="font-bold">CC.{t.cedula ? ` ${t.cedula}` : ""}</p>
            </div>
            <div className="text-center">
              <div className="mb-2 border-t border-neutral-400" />
              <p>{representante?.nombre ?? "________________"}</p>
              <p className="font-bold">Inmoconstrucciones</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
