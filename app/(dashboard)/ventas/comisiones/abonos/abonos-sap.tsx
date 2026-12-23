"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { CloudDownload, Loader2, RotateCcw, X } from "lucide-react"

import { AlertBanner } from "@/components/shared/alert-banner"
import { PillTabs } from "@/components/shared/pill-tabs"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import {
  ComisionesApiError,
  leerAbonosSap,
  obtenerLotesAbonosSap,
  type LoteActivoSap,
  type LoteSapLeido,
  type LotesAbonosSap,
} from "@/lib/api/comisiones-api"
import {
  compararAbonos,
  esVentaNueva,
  fechaHoy,
  porRevisar,
  type LoteComparado,
  type SituacionAbono,
} from "@/lib/comisiones-abonos-sap"
import { dinero, nombreMes } from "@/lib/comisiones-calculos"
import { cn } from "@/lib/utils"

const LOTES_POR_GRUPO = 10
const VISTA_PREVIA = 200

const SITUACION: Record<SituacionAbono, { texto: string; clase: string }> = {
  igual: { texto: "Sin cambio", clase: "text-muted-foreground" },
  subio: { texto: "Nuevo pago", clase: "text-emerald-700" },
  lote_nuevo: { texto: "Lote nuevo", clase: "text-blue-700" },
  cliente_nuevo: { texto: "Cliente nuevo", clase: "text-blue-700" },
  bajo: { texto: "Bajó", clase: "text-destructive" },
  sin_pagos: { texto: "Sin pagos en SAP", clase: "text-destructive" },
}

type Filtro = "cambios" | "ventas" | "revisar" | "todos"

const FILTROS: Record<Filtro, (f: LoteComparado) => boolean> = {
  cambios: (f) => f.situacion !== "igual",
  ventas: esVentaNueva,
  revisar: porRevisar,
  todos: () => true,
}

// Lectura de los abonos en SAP por grupos de lotes, con avance. No guarda: entrega lo
// leído a la pantalla (`onLeido`) y se guarda con el mismo botón "Guardar abonos".
// Se monta con `key` por período, así cambiar de mes descarta lo leído.
export function AbonosSap({
  mes,
  anio,
  deshabilitado,
  onLeido,
}: {
  mes: string
  anio: string
  deshabilitado: boolean
  onLeido: (leidos: LoteSapLeido[] | null) => void
}) {
  const [leyendo, setLeyendo] = useState(false)
  const [avance, setAvance] = useState({ hechos: 0, total: 0 })
  const [error, setError] = useState("")
  const [anterior, setAnterior] = useState<LotesAbonosSap["anterior"] | null>(null)
  const [sinOrden, setSinOrden] = useState<LoteActivoSap[]>([])
  const [leidos, setLeidos] = useState<LoteSapLeido[] | null>(null)
  const [filtro, setFiltro] = useState<Filtro>("cambios")
  // Cada lectura tiene su número: cancelar o salir de la pantalla invalida la actual.
  const lecturaActual = useRef(0)
  useEffect(
    () => () => {
      lecturaActual.current++
    },
    []
  )

  const filas = useMemo(
    () => (leidos && anterior ? compararAbonos(leidos, anterior.filas) : []),
    [leidos, anterior]
  )
  const visibles = filas.filter(FILTROS[filtro])
  const soloSap = filas.filter((f) => f.origen === "solo_sap")
  const porGuardar = filas.filter((f) => f.origen === "por_guardar")
  const fallidos = leidos?.filter((l) => l.error) ?? []

  function descartar() {
    lecturaActual.current++
    setLeyendo(false)
    setLeidos(null)
    setError("")
    onLeido(null)
  }

  // Siempre con los pagos hasta hoy. null si se canceló a mitad de camino.
  async function leerGrupos(lotes: LoteActivoSap[], numero: number) {
    const hasta = fechaHoy()
    const resultado: LoteSapLeido[] = []
    let gruposFallidos = 0
    setAvance({ hechos: 0, total: lotes.length })
    for (let i = 0; i < lotes.length; i += LOTES_POR_GRUPO) {
      const grupo = lotes.slice(i, i + LOTES_POR_GRUPO)
      // Con dos grupos seguidos sin respuesta, SAP no está disponible: no se insiste.
      const r =
        gruposFallidos < 2 ? await leerAbonosSap(grupo, hasta).catch(() => null) : null
      if (lecturaActual.current !== numero) return null
      gruposFallidos = r ? 0 : gruposFallidos + 1
      resultado.push(
        ...(r
          ? r.map((l, j) => ({ ...l, origen: grupo[j]!.origen }))
          : grupo.map((l) => ({ ...l, valor: 0, otros: [], error: "SAP no respondió" })))
      )
      setAvance({ hechos: resultado.length, total: lotes.length })
    }
    return resultado
  }

  async function obtener() {
    descartar()
    const numero = lecturaActual.current
    setLeyendo(true)
    setAvance({ hechos: 0, total: 0 })
    try {
      const r = await obtenerLotesAbonosSap(mes, anio)
      if (lecturaActual.current !== numero) return
      setAnterior(r.anterior)
      setSinOrden(r.sinOrden)
      const resultado = await leerGrupos(r.lotes, numero)
      if (!resultado) return
      setFiltro("cambios")
      setLeidos(resultado)
      onLeido(resultado)
    } catch (err) {
      if (lecturaActual.current !== numero) return
      setError(
        err instanceof ComisionesApiError
          ? err.message
          : "No se pudieron obtener los abonos de SAP."
      )
    } finally {
      if (lecturaActual.current === numero) setLeyendo(false)
    }
  }

  async function reintentar() {
    if (!leidos) return
    const numero = ++lecturaActual.current
    setLeyendo(true)
    const nuevos = await leerGrupos(
      fallidos.map(({ lote, cliente, origen }) => ({ lote, cliente, origen })),
      numero
    )
    if (!nuevos) return
    const porLote = new Map(nuevos.map((l) => [l.lote, l]))
    const resultado = leidos.map((l) => porLote.get(l.lote) ?? l)
    setLeidos(resultado)
    onLeido(resultado)
    setLeyendo(false)
  }

  return (
    <div className="border-border space-y-3 rounded-md border p-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          type="button"
          className="h-11"
          disabled={leyendo || deshabilitado}
          onClick={obtener}
        >
          {leyendo ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <CloudDownload className="size-4" strokeWidth={1.8} />
          )}
          Obtener abonos de SAP
        </Button>
        {leyendo || leidos ? (
          <Button type="button" variant="ghost" className="h-11" onClick={descartar}>
            <X className="size-4" strokeWidth={1.8} />
            {leyendo ? "Cancelar" : "Descartar"}
          </Button>
        ) : null}
        <p className="text-muted-foreground text-[12.5px] sm:flex-1">
          Trae de SAP los lotes con comisión pendiente, más las ventas nuevas del mes, y
          lo que cada cliente ha pagado (entrada, capital e intereses) hasta hoy. No
          guarda nada hasta que presiones Guardar abonos.
        </p>
      </div>

      {leyendo ? (
        <div className="space-y-1.5" role="status">
          <Progress
            className="h-2"
            value={avance.total ? (avance.hechos / avance.total) * 100 : 0}
          />
          <p className="text-muted-foreground text-[12.5px]">
            {avance.total
              ? `Leyendo SAP: ${avance.hechos} de ${avance.total} lotes. No cierres esta pantalla.`
              : "Buscando los lotes con comisión pendiente…"}
          </p>
        </div>
      ) : null}

      {error ? <AlertBanner variant="error">{error}</AlertBanner> : null}

      {fallidos.length > 0 && !leyendo ? (
        <div className="space-y-2">
          <AlertBanner variant="warning">
            SAP no respondió para {fallidos.length} lote(s):{" "}
            {fallidos
              .slice(0, 8)
              .map((l) => l.lote)
              .join(", ")}
            {fallidos.length > 8 ? "…" : ""}. Reintenta para poder guardar.
          </AlertBanner>
          <Button type="button" variant="outline" size="sm" onClick={reintentar}>
            <RotateCcw className="size-3.5" strokeWidth={1.8} />
            Reintentar esos lotes
          </Button>
        </div>
      ) : null}

      {leidos && !leyendo ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <PillTabs
              value={filtro}
              onChange={(id) => setFiltro(id as Filtro)}
              tabs={[
                {
                  id: "cambios",
                  label: `Con cambios (${filas.filter(FILTROS.cambios).length})`,
                },
                {
                  id: "ventas",
                  label: `Ventas nuevas (${filas.filter(FILTROS.ventas).length})`,
                },
                {
                  id: "revisar",
                  label: `Por revisar (${filas.filter(FILTROS.revisar).length})`,
                },
                { id: "todos", label: `Todos (${filas.length})` },
              ]}
            />
            <span className="text-muted-foreground text-[12.5px]">
              {anterior?.preliminar
                ? `Comparado con ${nombreMes(anterior.mes ?? "")} ${anterior.anio}, preliminar #${anterior.preliminar}`
                : "No hay una carga anterior para comparar"}
            </span>
          </div>
          {porGuardar.length > 0 ? (
            <AlertBanner variant="warning" title="Ventas por guardar en Ventas del mes">
              {porGuardar.map((f) => `${f.lote} (${f.cliente})`).join(", ")}. Su abono se
              guarda, pero no entran al cálculo de comisiones hasta que completes y
              guardes su venta.
            </AlertBanner>
          ) : null}
          {soloSap.length > 0 ? (
            <AlertBanner variant="info" title="Ventas del mes que solo están en SAP">
              {soloSap.map((f) => `${f.lote} (${f.cliente})`).join(", ")}. Su abono se
              guarda, pero no entran al cálculo de comisiones hasta registrarlas en Ventas
              del mes.
            </AlertBanner>
          ) : null}
          {sinOrden.length > 0 ? (
            <AlertBanner variant="warning" title="Pendientes sin orden activa en SAP">
              {sinOrden
                .map((l) => `${l.lote} (${l.cliente || "sin cliente"})`)
                .join(", ")}
              . No se actualizará su abono: si es una venta nueva, falta crear su orden;
              si está retirado, márcalo así en Procesamiento.
            </AlertBanner>
          ) : null}
          {filtro === "revisar" ? (
            <p className="text-muted-foreground text-[12.5px]">
              Lotes cuyo valor bajó, que ya no tienen pagos en SAP, que cambiaron de
              cliente o con pagos a nombre de otra persona (no se suman al cliente
              actual).
            </p>
          ) : null}
          <div className="border-border overflow-x-auto rounded-md border">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="bg-muted/60 text-muted-foreground text-left text-[10.5px] font-bold tracking-wider">
                  <th className="px-3 py-2">LOTE</th>
                  <th className="px-3 py-2">CLIENTE</th>
                  <th className="px-3 py-2 text-right">CARGA ANTERIOR</th>
                  <th className="px-3 py-2 text-right">SAP</th>
                  <th className="px-3 py-2 text-right">DIFERENCIA</th>
                  <th className="px-3 py-2">SITUACIÓN</th>
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, VISTA_PREVIA).map((f) => (
                  <tr key={f.lote} className="border-border border-t">
                    <td className="px-3 py-1.5">
                      <span className="font-mono font-bold">{f.lote}</span>
                      {esVentaNueva(f) ? (
                        <span
                          className={cn(
                            "block text-[11px] font-semibold",
                            f.origen === "venta" ? "text-emerald-700" : "text-amber-700"
                          )}
                        >
                          {f.origen === "venta"
                            ? "Venta del mes"
                            : f.origen === "por_guardar"
                              ? "Venta por guardar"
                              : "Venta solo en SAP"}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-1.5">
                      {f.cliente || "—"}
                      {f.otros.length > 0 ? (
                        <span className="text-muted-foreground block text-[11.5px]">
                          No se suma:{" "}
                          {f.otros
                            .map((o) => `${o.cliente || "Sin nombre"} ${dinero(o.valor)}`)
                            .join(", ")}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono">
                      {f.anterior === null ? "—" : dinero(f.anterior)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">
                      {dinero(f.valor)}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-1.5 text-right font-mono",
                        f.diferencia < 0 && "text-destructive"
                      )}
                    >
                      {f.diferencia === 0 ? "—" : dinero(f.diferencia)}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-1.5 font-semibold",
                        SITUACION[f.situacion].clase
                      )}
                    >
                      {SITUACION[f.situacion].texto}
                      {f.otros.length > 0 ? " · Pagos de otro cliente" : ""}
                    </td>
                  </tr>
                ))}
                {visibles.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="text-muted-foreground px-3 py-6 text-center"
                    >
                      No hay lotes en este filtro.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            {visibles.length > VISTA_PREVIA ? (
              <p className="text-muted-foreground border-border border-t px-3 py-2 text-[12px]">
                Vista previa de {VISTA_PREVIA} de {visibles.length} lotes.
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  )
}
