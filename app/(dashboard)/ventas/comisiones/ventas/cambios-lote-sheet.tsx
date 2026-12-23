"use client"

// Cambios de lote (botón "Cambios" de Ventas del mes), como en la intranet vieja
// (CambiosLoteModal): 1) asesor, 2) lote ya pagado, 3) lote nuevo y su precio; se ve el
// cálculo de lo ya cancelado contra la comisión nueva y se registra el cambio. Al
// procesar el mes solo se liquida la diferencia.

import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, ArrowLeftRight, History, Loader2, Search } from "lucide-react"

import { SelectField } from "@/components/shared/select-field"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import {
  ComisionesApiError,
  listarAsesoresCambios,
  listarCambios,
  listarLotesNuevos,
  listarLotesPagados,
  registrarCambioLote,
  type CambioRegistrado,
  type LoteNuevoCambio,
  type LotePagadoCambio,
} from "@/lib/api/comisiones-api"
import { calcularDiferenciaCambioLote } from "@/lib/comisiones-cambio-lote"
import { dinero } from "@/lib/comisiones-calculos"
import { cn } from "@/lib/utils"

function mensaje(err: unknown, porDefecto: string) {
  return err instanceof ComisionesApiError ? err.message : porDefecto
}

function fechaHora(v: unknown) {
  if (!v) return "—"
  const d = new Date(String(v))
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleString("es-EC", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const colorDiferencia = (n: number) =>
  n > 0 ? "text-orange-600 dark:text-orange-400" : n < 0 ? "text-destructive" : "text-muted-foreground"

export function CambiosLoteSheet({
  abierto,
  onCerrar,
  puedeEditar,
}: {
  abierto: boolean
  onCerrar: () => void
  puedeEditar: boolean
}) {
  const toast = useToast()
  const [vista, setVista] = useState<"form" | "historial">("form")
  const [asesores, setAsesores] = useState<string[] | null>(null)
  const [asesor, setAsesor] = useState("")

  const [filtroLote, setFiltroLote] = useState("")
  const [filtroCliente, setFiltroCliente] = useState("")
  const [pagados, setPagados] = useState<LotePagadoCambio[] | null>(null)
  const [lotePagado, setLotePagado] = useState<LotePagadoCambio | null>(null)

  const [qNuevo, setQNuevo] = useState("")
  const [nuevos, setNuevos] = useState<LoteNuevoCambio[] | null>(null)
  const [loteNuevo, setLoteNuevo] = useState<LoteNuevoCambio | null>(null)
  const [precioManual, setPrecioManual] = useState("")

  const [observaciones, setObservaciones] = useState("")
  const [guardando, setGuardando] = useState(false)
  const [historial, setHistorial] = useState<CambioRegistrado[] | null>(null)

  // Al abrir: vuelve al formulario limpio y carga los asesores.
  useEffect(() => {
    if (!abierto) return
    setVista("form")
    setAsesor("")
    setPagados(null)
    setNuevos(null)
    setLotePagado(null)
    setLoteNuevo(null)
    setAsesores(null)
    listarAsesoresCambios()
      .then(setAsesores)
      .catch((err) => {
        setAsesores([])
        toast({ variant: "error", description: mensaje(err, "No se pudieron cargar los asesores") })
      })
  }, [abierto, toast])

  // Al elegir asesor: sus lotes pagados y los lotes nuevos candidatos.
  useEffect(() => {
    if (!abierto || !asesor) return
    setLotePagado(null)
    setLoteNuevo(null)
    setPrecioManual("")
    setFiltroLote("")
    setFiltroCliente("")
    setQNuevo("")
    setObservaciones("")
    setPagados(null)
    setNuevos(null)
    Promise.all([listarLotesPagados(asesor), listarLotesNuevos(asesor)])
      .then(([p, n]) => {
        setPagados(p)
        setNuevos(n)
      })
      .catch((err) => {
        setPagados([])
        setNuevos([])
        toast({ variant: "error", description: mensaje(err, "No se pudieron cargar los lotes del asesor") })
      })
  }, [abierto, asesor, toast])

  useEffect(() => {
    if (!abierto || vista !== "historial") return
    setHistorial(null)
    listarCambios()
      .then(setHistorial)
      .catch((err) => {
        setHistorial([])
        toast({ variant: "error", description: mensaje(err, "No se pudo cargar el historial") })
      })
  }, [abierto, vista, toast])

  function buscarPagados() {
    if (!asesor) return
    setPagados(null)
    listarLotesPagados(asesor, filtroLote, filtroCliente)
      .then(setPagados)
      .catch((err) => {
        setPagados([])
        toast({ variant: "error", description: mensaje(err, "No se pudieron cargar los lotes") })
      })
  }

  function buscarNuevos() {
    if (!asesor) return
    setNuevos(null)
    listarLotesNuevos(asesor, qNuevo)
      .then(setNuevos)
      .catch((err) => {
        setNuevos([])
        toast({ variant: "error", description: mensaje(err, "No se pudieron cargar los lotes nuevos") })
      })
  }

  const precioNuevo = useMemo(() => {
    const manual = parseFloat(precioManual)
    if (Number.isFinite(manual) && manual > 0) return manual
    return loteNuevo?.precio ?? 0
  }, [precioManual, loteNuevo])

  const calculo = useMemo(
    () => (lotePagado && precioNuevo > 0 ? calcularDiferenciaCambioLote(lotePagado, precioNuevo) : null),
    [lotePagado, precioNuevo]
  )

  async function guardar() {
    if (!lotePagado || !loteNuevo) return
    if (lotePagado.inmueble.trim().toUpperCase() === loteNuevo.lote.trim().toUpperCase()) {
      toast({ variant: "error", description: "El lote nuevo debe ser distinto al lote anterior." })
      return
    }
    setGuardando(true)
    try {
      const r = await registrarCambioLote({ lotePagado, loteNuevo, precioNuevo, observaciones })
      toast({ variant: "success", description: r.mensaje })
      onCerrar()
    } catch (err) {
      toast({ variant: "error", description: mensaje(err, "No se pudo registrar el cambio") })
    } finally {
      setGuardando(false)
    }
  }

  const listo = Boolean(asesor && lotePagado && loteNuevo && precioNuevo > 0)

  return (
    <Sheet open={abierto} onOpenChange={(a) => !a && onCerrar()}>
      <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-5xl">
        <SheetHeader className="border-border border-b bg-orange-50/70 px-5 py-4 dark:bg-orange-950/30">
          <div className="flex items-center justify-between gap-3 pr-8">
            <div>
              <SheetTitle className="flex items-center gap-2">
                <ArrowLeftRight className="size-4 text-orange-600" strokeWidth={2} />
                {vista === "historial" ? "Historial de cambios" : "Cambios de lote"}
              </SheetTitle>
              <SheetDescription>
                {vista === "historial"
                  ? "Últimos 100 cambios registrados."
                  : "Solo se liquida la diferencia entre lo ya cancelado y la comisión del lote nuevo."}
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVista((v) => (v === "form" ? "historial" : "form"))}
            >
              {vista === "form" ? (
                <>
                  <History className="size-3.5" strokeWidth={1.8} />
                  Historial
                </>
              ) : (
                <>
                  <ArrowLeft className="size-3.5" strokeWidth={1.8} />
                  Nuevo cambio
                </>
              )}
            </Button>
          </div>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {vista === "historial" ? (
            historial === null ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : historial.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">No hay cambios registrados.</p>
            ) : (
              <div className="border-border overflow-x-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/60 text-muted-foreground text-[10.5px] tracking-wider">
                    <tr>
                      <th className="px-2.5 py-2 text-left">FECHA</th>
                      <th className="px-2.5 py-2 text-left">LOTE ANT.</th>
                      <th className="px-2.5 py-2 text-left">LOTE NUEVO</th>
                      <th className="px-2.5 py-2 text-left">CLIENTE</th>
                      <th className="px-2.5 py-2 text-left">ASESOR</th>
                      <th className="px-2.5 py-2 text-right">PRECIO ANT.</th>
                      <th className="px-2.5 py-2 text-right">PRECIO NUEVO</th>
                      <th className="px-2.5 py-2 text-right">DIF. PRECIO</th>
                      <th className="px-2.5 py-2 text-right">A CANCELAR</th>
                      <th className="px-2.5 py-2 text-left">USUARIO</th>
                      <th className="px-2.5 py-2 text-left">OBS.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historial.map((h) => (
                      <tr key={h.id} className="border-border border-t">
                        <td className="px-2.5 py-2 whitespace-nowrap">{fechaHora(h.fecha_registro)}</td>
                        <td className="px-2.5 py-2 font-mono">{h.lote_anterior}</td>
                        <td className="px-2.5 py-2 font-mono font-semibold">{h.lote_nuevo}</td>
                        <td className="px-2.5 py-2">{h.cliente || "—"}</td>
                        <td className="px-2.5 py-2">{h.asesor || "—"}</td>
                        <td className="px-2.5 py-2 text-right font-mono">{dinero(Number(h.precio_anterior))}</td>
                        <td className="px-2.5 py-2 text-right font-mono">{dinero(Number(h.precio_nuevo))}</td>
                        <td className="px-2.5 py-2 text-right font-mono">{dinero(Number(h.diferencia_precio))}</td>
                        <td
                          className={cn(
                            "px-2.5 py-2 text-right font-mono font-bold",
                            colorDiferencia(Number(h.total_diferencia))
                          )}
                        >
                          {dinero(Number(h.total_diferencia))}
                        </td>
                        <td className="px-2.5 py-2">{h.usuario || "—"}</td>
                        <td className="max-w-[180px] truncate px-2.5 py-2" title={h.observaciones ?? ""}>
                          {h.observaciones || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <>
              <section className="max-w-md">
                <h4 className="mb-2 text-[11px] font-bold tracking-wider">1. ASESOR</h4>
                <SelectField
                  placeholder={asesores === null ? "Cargando asesores…" : "Seleccione un asesor"}
                  options={asesores ?? []}
                  value={asesor}
                  onValueChange={setAsesor}
                />
              </section>

              {asesor ? (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <section className="min-w-0">
                    <h4 className="mb-2 text-[11px] font-bold tracking-wider">2. LOTE PAGADO (ANTERIOR)</h4>
                    <div className="mb-2 flex gap-2">
                      <Input
                        placeholder="Filtrar por lote"
                        value={filtroLote}
                        onChange={(e) => setFiltroLote(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && buscarPagados()}
                        className="h-8 text-xs"
                      />
                      <Input
                        placeholder="Filtrar por cliente"
                        value={filtroCliente}
                        onChange={(e) => setFiltroCliente(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && buscarPagados()}
                        className="h-8 text-xs"
                      />
                      <Button type="button" variant="outline" size="sm" onClick={buscarPagados} aria-label="Buscar">
                        <Search className="size-3.5" />
                      </Button>
                    </div>
                    <ListaLotes
                      cargando={pagados === null}
                      vacio="El asesor no tiene ventas guardadas."
                      filas={(pagados ?? []).map((p) => ({
                        clave: p.inmueble,
                        lote: p.inmueble,
                        cliente: p.cliente,
                        precio: p.precio_venta,
                        extra: `Cancelado ${dinero(p.total_pagado_lote)}`,
                        elegido: lotePagado?.inmueble === p.inmueble,
                        onClick: () => setLotePagado(p),
                      }))}
                    />
                  </section>

                  <section className="min-w-0">
                    <h4 className="mb-2 text-[11px] font-bold tracking-wider">3. LOTE NUEVO</h4>
                    <div className="mb-2 flex gap-2">
                      <Input
                        placeholder="Buscar por lote o cliente (todas las ventas)"
                        value={qNuevo}
                        onChange={(e) => setQNuevo(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && buscarNuevos()}
                        className="h-8 text-xs"
                      />
                      <Button type="button" variant="outline" size="sm" onClick={buscarNuevos} aria-label="Buscar">
                        <Search className="size-3.5" />
                      </Button>
                    </div>
                    <ListaLotes
                      cargando={nuevos === null}
                      vacio="Sin cambios de lote del asesor. Busque el lote nuevo por código o cliente."
                      filas={(nuevos ?? []).map((n) => ({
                        clave: n.id,
                        lote: n.lote,
                        cliente: n.cliente,
                        precio: n.precio,
                        extra: n.lote_origen ? `${n.origen} desde ${n.lote_origen}` : n.origen,
                        elegido: loteNuevo?.id === n.id,
                        onClick: () => {
                          setLoteNuevo(n)
                          setPrecioManual("")
                        },
                      }))}
                    />
                    {loteNuevo ? (
                      <div className="mt-3 max-w-[220px]">
                        <label className="text-muted-foreground mb-1 block text-xs">
                          Precio nuevo (vacío = {dinero(loteNuevo.precio)})
                        </label>
                        <Input
                          inputMode="decimal"
                          value={precioManual}
                          placeholder={String(loteNuevo.precio)}
                          onChange={(e) => setPrecioManual(e.target.value)}
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                    ) : null}
                  </section>
                </div>
              ) : null}

              {calculo && lotePagado && loteNuevo ? (
                <section className="space-y-4">
                  <h4 className="text-[11px] font-bold tracking-wider">
                    4. CÁLCULO: {lotePagado.inmueble} → {loteNuevo.lote}
                  </h4>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <Cifra titulo="Precio anterior" valor={dinero(calculo.precioAnterior)} />
                    <Cifra titulo="Precio nuevo" valor={dinero(calculo.precioNuevo)} />
                    <Cifra titulo="Diferencia de precio" valor={dinero(calculo.diferenciaPrecio)} />
                    <Cifra
                      titulo="Total a cancelar"
                      valor={dinero(calculo.totalDiferencia)}
                      className={colorDiferencia(calculo.totalDiferencia)}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {(
                      [
                        ["Asesores", calculo.resumen.asesores],
                        ["Empresa (IC / IG)", calculo.resumen.empresa],
                        ["Supervisor", calculo.resumen.supervisor],
                      ] as const
                    ).map(([titulo, g]) => (
                      <div key={titulo} className="border-border rounded-lg border p-3 text-xs">
                        <p className="mb-1.5 font-bold">{titulo}</p>
                        <p className="text-muted-foreground">Ya cancelado: {dinero(g.pagada)}</p>
                        <p className="text-muted-foreground">Comisión nueva: {dinero(g.comisionNueva)}</p>
                        <p className={cn("font-semibold", colorDiferencia(g.diferencia))}>
                          A cancelar: {dinero(g.diferencia)}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="border-border overflow-x-auto rounded-lg border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/60 text-muted-foreground text-[10.5px] tracking-wider">
                        <tr>
                          <th className="px-3 py-2 text-left">CONCEPTO</th>
                          <th className="px-3 py-2 text-center">EMP.</th>
                          <th className="px-3 py-2 text-right">%</th>
                          <th className="px-3 py-2 text-right">COMISIÓN LOTE ANT.</th>
                          <th className="px-3 py-2 text-right">YA CANCELADO</th>
                          <th className="px-3 py-2 text-right">COMISIÓN NUEVA</th>
                          <th className="px-3 py-2 text-right">A CANCELAR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {calculo.slots.map((s) => (
                          <tr key={s.key} className="border-border border-t">
                            <td className="px-3 py-2">{s.label}</td>
                            <td className="px-3 py-2 text-center">{s.empresa || "—"}</td>
                            <td className="px-3 py-2 text-right font-mono">{s.porcentaje}</td>
                            <td className="px-3 py-2 text-right font-mono">{dinero(s.comisionAntigua)}</td>
                            <td className="px-3 py-2 text-right font-mono">{dinero(s.pagada)}</td>
                            <td className="px-3 py-2 text-right font-mono">{dinero(s.comisionNueva)}</td>
                            <td
                              className={cn("px-3 py-2 text-right font-mono font-semibold", colorDiferencia(s.diferencia))}
                            >
                              {dinero(s.diferencia)}
                            </td>
                          </tr>
                        ))}
                        <tr className="border-border bg-muted/40 border-t font-bold">
                          <td className="px-3 py-2" colSpan={4}>
                            TOTAL
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{dinero(calculo.totalPagado)}</td>
                          <td className="px-3 py-2 text-right font-mono">{dinero(calculo.totalComisionNueva)}</td>
                          <td className={cn("px-3 py-2 text-right font-mono", colorDiferencia(calculo.totalDiferencia))}>
                            {dinero(calculo.totalDiferencia)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <label className="text-muted-foreground mb-1 block text-xs font-semibold">Observaciones</label>
                    <Textarea
                      rows={3}
                      maxLength={500}
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      placeholder="Motivo del cambio de lote…"
                    />
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>

        <SheetFooter className="border-border flex-row justify-end gap-2 border-t px-5 py-3">
          <Button type="button" variant="outline" size="sm" onClick={onCerrar}>
            Cerrar
          </Button>
          {vista === "form" && puedeEditar ? (
            <Button type="button" size="sm" disabled={!listo || guardando} onClick={guardar}>
              {guardando ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Registrar cambio
            </Button>
          ) : null}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function Cifra({ titulo, valor, className }: { titulo: string; valor: string; className?: string }) {
  return (
    <div className="border-border rounded-lg border p-3">
      <p className="text-muted-foreground text-[11px]">{titulo}</p>
      <p className={cn("font-mono text-[15px] font-bold", className)}>{valor}</p>
    </div>
  )
}

function ListaLotes({
  cargando,
  vacio,
  filas,
}: {
  cargando: boolean
  vacio: string
  filas: {
    clave: string
    lote: string
    cliente: string | null
    precio: number
    extra: string
    elegido: boolean
    onClick: () => void
  }[]
}) {
  if (cargando)
    return (
      <div className="border-border flex justify-center rounded-lg border py-8">
        <Spinner />
      </div>
    )
  if (!filas.length)
    return <p className="border-border text-muted-foreground rounded-lg border px-3 py-6 text-center text-xs">{vacio}</p>
  return (
    <ul className="border-border max-h-72 overflow-y-auto rounded-lg border">
      {filas.map((f) => (
        <li key={f.clave}>
          <button
            type="button"
            onClick={f.onClick}
            className={cn(
              "border-border hover:bg-muted/60 grid w-full grid-cols-[90px_minmax(0,1fr)_auto] items-center gap-2 border-b px-3 py-2 text-left text-xs last:border-b-0",
              f.elegido && "bg-orange-50 shadow-[inset_3px_0_0_var(--color-orange-500)] dark:bg-orange-950/40"
            )}
          >
            <span className="font-mono font-semibold">{f.lote}</span>
            <span className="min-w-0">
              <span className="block truncate">{f.cliente || "—"}</span>
              <span className="text-muted-foreground block truncate text-[10.5px]">{f.extra}</span>
            </span>
            <span className="font-mono">{dinero(f.precio)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
