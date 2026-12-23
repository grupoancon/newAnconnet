"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { FileDown, Loader2, Upload } from "lucide-react"

import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { FilterBar } from "@/components/shared/filter-bar"
import { KpiCard } from "@/components/shared/kpi-card"
import { PageHeader } from "@/components/shared/page-header"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  ComisionesApiError,
  cargarAbonos,
  ultimaCargaAbonos,
  type LoteSapLeido,
} from "@/lib/api/comisiones-api"
import { MESES, dinero, nombreMes } from "@/lib/comisiones-calculos"
import { xlsxATexto } from "@/lib/leer-xlsx"
import { leerAbonos, plantillaCsvAbonos } from "@/lib/comisiones-abonos"
import { abonosParaGuardar } from "@/lib/comisiones-abonos-sap"
import { cn } from "@/lib/utils"

import { AbonosSap } from "./abonos-sap"
import { SeccionesComisiones, hoyPeriodo } from "../comisiones-comun"

const VISTA_PREVIA = 200

function Campo({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-muted-foreground text-xs font-bold tracking-wide">
        {etiqueta}
      </span>
      {children}
    </div>
  )
}

function mensaje(err: unknown, porDefecto: string) {
  return err instanceof ComisionesApiError ? err.message : porDefecto
}

export function AbonosContent() {
  const toast = useToast()
  const params = useSearchParams()
  const inicial = hoyPeriodo()
  const [mes, setMes] = useState(params.get("mes") ?? inicial.mes)
  const [anio, setAnio] = useState(params.get("anio") ?? inicial.anio)
  const [ultima, setUltima] = useState<number | null>(null)
  const [texto, setTexto] = useState("")
  const [archivo, setArchivo] = useState("")
  const [arrastrando, setArrastrando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [cargado, setCargado] = useState<{ preliminar: number; total: number } | null>(
    null
  )
  // Número de carga: por defecto la siguiente (carga nueva); uno anterior reemplaza esa
  // carga. El procesamiento usa siempre la de número más alto.
  const [preliminar, setPreliminar] = useState("1")

  useEffect(() => {
    setUltima(null)
    ultimaCargaAbonos(mes, anio)
      .then((r) => {
        setUltima(r.max)
        setPreliminar(String(r.max + 1))
      })
      .catch(() => {
        setUltima(0)
        setPreliminar("1")
      })
  }, [mes, anio, cargado])

  const anios = useMemo(() => {
    const actual = new Date().getFullYear()
    const lista = Array.from({ length: 6 }, (_, i) => String(actual + 1 - i))
    if (anio && !lista.includes(anio)) lista.push(anio)
    return lista.sort().reverse()
  }, [anio])
  const opcionesPreliminar = Array.from({ length: (ultima ?? 0) + 1 }, (_, i) =>
    String(i + 1)
  )
  const reemplaza = ultima != null && Number(preliminar) <= ultima

  const lectura = useMemo(() => leerAbonos(texto), [texto])
  // Lo leído de SAP (si hay) reemplaza al archivo; elegir un archivo lo descarta.
  const [sap, setSap] = useState<LoteSapLeido[] | null>(null)
  const [versionSap, setVersionSap] = useState(0)
  const filas = useMemo(
    () => (sap ? abonosParaGuardar(sap) : lectura.filas),
    [sap, lectura]
  )
  const sapIncompleto = sap?.some((l) => l.error) ?? false
  const total = useMemo(() => filas.reduce((s, f) => s + f.valor, 0), [filas])

  function descartarSap() {
    setSap(null)
    setVersionSap((v) => v + 1)
  }

  function alLeerSap(leidos: LoteSapLeido[] | null) {
    setSap(leidos)
    if (leidos) {
      setTexto("")
      setArchivo("")
      setCargado(null)
    }
  }

  function leerArchivo(f: File | undefined) {
    if (!f) return
    if (/\.xls$/i.test(f.name)) {
      toast({
        variant: "error",
        title: "Formato .xls antiguo",
        description: 'Ábrelo en Excel y guárdalo como "Libro de Excel (.xlsx)".',
      })
      return
    }
    const lectura = /\.xlsx$/i.test(f.name) ? f.arrayBuffer().then(xlsxATexto) : f.text()
    lectura
      .then((contenido) => {
        descartarSap()
        setTexto(contenido)
        setArchivo(f.name)
        setCargado(null)
      })
      .catch(() =>
        toast({ variant: "error", description: "No se pudo leer el archivo de Excel." })
      )
  }

  function descargarPlantilla() {
    const url = URL.createObjectURL(plantillaCsvAbonos())
    const enlace = document.createElement("a")
    enlace.href = url
    enlace.download = "plantilla-abonos.csv"
    enlace.click()
    URL.revokeObjectURL(url)
  }

  async function guardar() {
    if (filas.length === 0 || sapIncompleto) return
    setGuardando(true)
    try {
      const r = await cargarAbonos(mes, anio, filas, Number(preliminar))
      setCargado(r)
      descartarSap()
      setTexto("")
      setArchivo("")
      toast({
        variant: "success",
        description: `Preliminar #${r.preliminar} guardado con ${r.total} abonos.`,
      })
    } catch (err) {
      toast({
        variant: "error",
        description: mensaje(err, "No se pudieron cargar los abonos"),
      })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 sm:gap-3.5 sm:pb-5">
          <KpiCard
            label="Última carga del período"
            value={ultima === null ? "—" : ultima > 0 ? `#${ultima}` : "Ninguna"}
            trendLabel={`${nombreMes(mes)} ${anio}`}
          />
          <KpiCard
            label="Abonos leídos"
            value={filas.length}
            trendLabel={
              sapIncompleto
                ? "Faltan lotes por leer de SAP"
                : lectura.descartadas.length > 0
                  ? `${lectura.descartadas.length} línea(s) descartada(s)`
                  : "Listos para cargar"
            }
          />
          <KpiCard
            label={sap ? "Total en SAP" : "Total del archivo"}
            value={dinero(total)}
            trendLabel="Suma de los valores"
          />
        </div>

        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Ventas · Comisiones"
            title="Cargar abonos"
            stackOnMobile
            actions={
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={descargarPlantilla}
                >
                  <FileDown className="size-3.5" strokeWidth={1.8} />
                  Descargar plantilla
                </Button>
              </>
            }
          />

          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <SeccionesComisiones mes={mes} anio={anio} />
          </FilterBar>

          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.7fr_1.6fr_auto]">
              <Campo etiqueta="Asignar al año">
                <Select
                  value={anio}
                  onValueChange={(v) => {
                    setAnio(v)
                    setSap(null)
                    setCargado(null)
                  }}
                >
                  <SelectTrigger className="bg-card h-10 w-full" aria-label="Año">
                    <SelectValue placeholder="Seleccione…" />
                  </SelectTrigger>
                  <SelectContent>
                    {anios.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo etiqueta="Asignar al mes">
                <Select
                  value={mes}
                  onValueChange={(v) => {
                    setMes(v)
                    setSap(null)
                    setCargado(null)
                  }}
                >
                  <SelectTrigger className="bg-card h-10 w-full" aria-label="Mes">
                    <SelectValue placeholder="Seleccione…" />
                  </SelectTrigger>
                  <SelectContent>
                    {MESES.map((nombre, i) => (
                      <SelectItem key={nombre} value={String(i + 1).padStart(2, "0")}>
                        {nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo etiqueta="Preliminar">
                <Select value={preliminar} onValueChange={setPreliminar}>
                  <SelectTrigger className="bg-card h-10 w-full" aria-label="Preliminar">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {opcionesPreliminar.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                        {ultima != null && Number(p) <= ultima
                          ? " (reemplaza)"
                          : " (nueva)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo etiqueta="Archivo Excel">
                <label
                  onDragOver={(e) => {
                    e.preventDefault()
                    setArrastrando(true)
                  }}
                  onDragLeave={() => setArrastrando(false)}
                  onDrop={(e) => {
                    e.preventDefault()
                    setArrastrando(false)
                    leerArchivo(e.dataTransfer.files?.[0])
                  }}
                  className={cn(
                    "border-input bg-card hover:bg-muted/40 flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-[13px] transition-colors",
                    arrastrando && "border-primary bg-primary/5"
                  )}
                >
                  <Upload
                    className="text-muted-foreground size-4 shrink-0"
                    strokeWidth={1.7}
                  />
                  <span className={cn("truncate", !archivo && "text-muted-foreground")}>
                    {archivo || "Seleccionar archivo (.xlsx o .csv)"}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt,text/csv,text/plain"
                    className="sr-only"
                    onChange={(e) => {
                      leerArchivo(e.target.files?.[0])
                      e.target.value = ""
                    }}
                  />
                </label>
              </Campo>
              <Button
                type="button"
                className="h-10"
                disabled={guardando || filas.length === 0 || sapIncompleto}
                onClick={guardar}
              >
                {guardando ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Guardar abonos
              </Button>
            </div>

            <AbonosSap
              key={`${anio}-${mes}-${versionSap}`}
              mes={mes}
              anio={anio}
              deshabilitado={guardando}
              onLeido={alLeerSap}
            />

            <p className="text-muted-foreground text-[12.5px]">
              Columnas del Excel: <strong>U_ANC_LOTES</strong> (lote),{" "}
              <strong>U_ANC_CARDNAME</strong> (cliente) y <strong>Suma de Pagado</strong>{" "}
              (acumulado abonado por el cliente a la fecha, no un pago a sumar). También
              sirve Lote, Cliente, Valor. El procesamiento usa siempre el preliminar más
              alto del período
              {reemplaza ? (
                <span className="text-destructive font-semibold">
                  {" "}
                  — el preliminar #{preliminar} ya existe y se reemplazará.
                </span>
              ) : (
                "."
              )}
            </p>

            <Textarea
              value={texto}
              onChange={(e) => {
                descartarSap()
                setTexto(e.target.value)
                setArchivo("")
                setCargado(null)
              }}
              rows={5}
              placeholder="…o pega aquí las celdas copiadas desde Excel (lote, cliente, valor)"
            />

            {lectura.descartadas.length > 0 ? (
              <ul className="text-destructive space-y-0.5 text-[12px]">
                {lectura.descartadas.slice(0, 5).map((d) => (
                  <li key={d.linea}>
                    Línea {d.linea}: {d.motivo}
                  </li>
                ))}
                {lectura.descartadas.length > 5 ? (
                  <li>…y {lectura.descartadas.length - 5} más.</li>
                ) : null}
              </ul>
            ) : null}

            {lectura.filas.length > 0 ? (
              <div className="border-border overflow-x-auto rounded-md border">
                <table className="w-full min-w-[480px] text-[13px]">
                  <thead>
                    <tr className="bg-muted/60 text-muted-foreground text-left text-[10.5px] font-bold tracking-wider">
                      <th className="px-3 py-2">LOTE</th>
                      <th className="px-3 py-2">CLIENTE</th>
                      <th className="px-3 py-2 text-right">VALOR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lectura.filas.slice(0, VISTA_PREVIA).map((f, i) => (
                      <tr key={`${f.lote}-${i}`} className="border-border border-t">
                        <td className="px-3 py-1.5 font-mono font-bold">{f.lote}</td>
                        <td className="px-3 py-1.5">{f.cliente || "—"}</td>
                        <td className="px-3 py-1.5 text-right font-mono">
                          {dinero(f.valor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {lectura.filas.length > VISTA_PREVIA ? (
                  <p className="text-muted-foreground border-border border-t px-3 py-2 text-[12px]">
                    Vista previa de {VISTA_PREVIA} de {lectura.filas.length} filas.
                  </p>
                ) : null}
              </div>
            ) : null}

            {cargado ? (
              <div className="flex justify-end">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/ventas/comisiones/procesamiento?mes=${mes}&anio=${anio}`}>
                    Ir a procesamiento
                  </Link>
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
