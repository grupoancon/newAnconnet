"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  ShoppingBag,
} from "lucide-react"

import { useCan } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar, FilterSearchInput } from "@/components/shared/filter-bar"
import { KpiCard } from "@/components/shared/kpi-card"
import { PageHeader } from "@/components/shared/page-header"
import { PillTabs } from "@/components/shared/pill-tabs"
import { SelectField } from "@/components/shared/select-field"
import { Spinner } from "@/components/shared/spinner"
import { TextField } from "@/components/shared/text-field"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  ComisionesApiError,
  guardarVentaComision,
  listarVentasMes,
  ventasSinRegistrarSap,
  type VentaComision,
  type VentaSap,
} from "@/lib/api/comisiones-api"
import { dinero, fechaCorta, nombreMes } from "@/lib/comisiones-calculos"
import { cn } from "@/lib/utils"

import {
  EstadoLoteBadge,
  SeccionesComisiones,
  SelectorPeriodo,
  hoyPeriodo,
} from "../comisiones-comun"
import { CambiosLoteSheet } from "./cambios-lote-sheet"

type Filtro = "todas" | "guardadas" | "sinGuardar"

const COLUMNAS =
  "md:grid-cols-[100px_100px_minmax(0,1.3fr)_minmax(0,1.2fr)_110px_110px_100px]"
const EMPRESAS = ["IC", "IG", "NA"]
const TIPOS_VENTA = ["CONTADO", "CREDITO DIRECTO", "BIESS", "MIXTO"]

type Formulario = {
  id: string
  fecha: string
  cliente: string
  lote: string
  precio: string
  lugar: string
  tipoVenta: string
  contacto: string
  estado: string
  compartida: string
  asesor1: string
  asesor1Empresa: string
  asesor1Porc: string
  asesor2: string
  asesor2Empresa: string
  asesor2Porc: string
  asesor3: string
  asesor3Empresa: string
  asesor3Porc: string
  asesor4: string
  asesor4Empresa: string
  asesor4Porc: string
  empresa1: string
  empresa1Porc: string
  empresa2: string
  empresa2Porc: string
}

function mensaje(err: unknown, porDefecto: string) {
  return err instanceof ComisionesApiError ? err.message : porDefecto
}

function aTexto(n: number): string {
  return n ? String(n) : "0"
}

function aFormulario(v: VentaComision | null): Formulario {
  if (!v) {
    return {
      id: "Nuevo",
      fecha: new Date().toISOString().slice(0, 10),
      cliente: "",
      lote: "",
      precio: "",
      lugar: "oficina",
      tipoVenta: "",
      contacto: "",
      estado: "PENDIENTE",
      compartida: "NO",
      asesor1: "",
      asesor1Empresa: "IC",
      asesor1Porc: "0",
      asesor2: "",
      asesor2Empresa: "NA",
      asesor2Porc: "0",
      asesor3: "",
      asesor3Empresa: "NA",
      asesor3Porc: "0",
      asesor4: "",
      asesor4Empresa: "NA",
      asesor4Porc: "0",
      empresa1: "IC",
      empresa1Porc: "100",
      empresa2: "NA",
      empresa2Porc: "0",
    }
  }
  return {
    id: v.id,
    fecha: (v.fecha ?? "").slice(0, 10),
    cliente: v.cliente.trim(),
    lote: v.lote,
    precio: String(v.precio || ""),
    lugar: v.lugar || "oficina",
    tipoVenta: v.tipoVenta,
    contacto: v.contacto,
    estado: v.estado,
    compartida: v.compartida || "NO",
    asesor1: v.asesor,
    asesor1Empresa: v.asesor1Empresa || "IC",
    asesor1Porc: aTexto(v.asesor1Porc),
    asesor2: v.asesor2,
    asesor2Empresa: v.asesor2Empresa || (v.asesor2 ? "IC" : "NA"),
    asesor2Porc: aTexto(v.asesor2Porc),
    asesor3: v.asesor3,
    asesor3Empresa: v.asesor3Empresa || (v.asesor3 ? "IC" : "NA"),
    asesor3Porc: aTexto(v.asesor3Porc),
    asesor4: v.asesor4,
    asesor4Empresa: v.asesor4Empresa || (v.asesor4 ? "IC" : "NA"),
    asesor4Porc: aTexto(v.asesor4Porc),
    empresa1: v.empresa1 || "IC",
    empresa1Porc: v.guardada ? aTexto(v.empresa1Porc) : "100",
    empresa2: v.empresa2 || "NA",
    empresa2Porc: aTexto(v.empresa2Porc),
  }
}

const dec = (t: string) => parseFloat(t.replace(",", ".")) || 0

export function VentasMesContent() {
  const toast = useToast()
  const params = useSearchParams()
  const puedeEditar = useCan("comisiones:editar")
  const inicial = hoyPeriodo()
  const [mes, setMes] = useState(params.get("mes") ?? inicial.mes)
  const [anio, setAnio] = useState(params.get("anio") ?? inicial.anio)
  const [ventas, setVentas] = useState<VentaComision[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [soloSap, setSoloSap] = useState<VentaSap[]>([])
  const [sap, setSap] = useState<"leyendo" | "listo" | "error">("listo")
  const [filtro, setFiltro] = useState<Filtro>("todas")
  const [busqueda, setBusqueda] = useState("")
  const [form, setForm] = useState<Formulario | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [cambiosAbierto, setCambiosAbierto] = useState(false)

  const cargar = useCallback(() => {
    setVentas(null)
    setError(null)
    listarVentasMes(mes, anio)
      .then(setVentas)
      .catch((err) => {
        setVentas([])
        setError(mensaje(err, "No se pudo conectar con el servidor"))
      })
  }, [mes, anio])

  useEffect(cargar, [cargar])

  // Aparte y después de la lista: SAP tarda unos segundos y puede no responder.
  useEffect(() => {
    if (!puedeEditar || ventas === null) return
    let vigente = true
    setSap("leyendo")
    ventasSinRegistrarSap(mes, anio)
      .then((v) => {
        if (!vigente) return
        setSoloSap(v)
        setSap("listo")
      })
      .catch(() => {
        if (!vigente) return
        setSoloSap([])
        setSap("error")
      })
    return () => {
      vigente = false
    }
  }, [mes, anio, ventas, puedeEditar])

  const buscadas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return (ventas ?? []).filter(
      (v) =>
        !q ||
        v.lote.toLowerCase().includes(q) ||
        v.cliente.toLowerCase().includes(q) ||
        v.asesor.toLowerCase().includes(q) ||
        v.proyecto.toLowerCase().includes(q)
    )
  }, [ventas, busqueda])

  const visibles = useMemo(
    () =>
      buscadas.filter((v) =>
        filtro === "todas" ? true : filtro === "guardadas" ? v.guardada : !v.guardada
      ),
    [buscadas, filtro]
  )

  const grupos = useMemo(() => {
    const mapa = new Map<string, VentaComision[]>()
    for (const v of visibles) mapa.set(v.proyecto, [...(mapa.get(v.proyecto) ?? []), v])
    return Array.from(mapa.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [visibles])

  const guardadas = (ventas ?? []).filter((v) => v.guardada).length
  const rezagadas = (ventas ?? []).filter((v) => v.rezagada).length
  const total = (ventas ?? []).length
  const cargando = ventas === null

  const suma = form ? dec(form.empresa1Porc) + dec(form.empresa2Porc) : 0

  function cambiar<K extends keyof Formulario>(campo: K, valor: Formulario[K]) {
    setForm((f) => (f ? { ...f, [campo]: valor } : f))
  }

  async function guardar() {
    if (!form) return
    if (!form.lote.trim()) {
      toast({ variant: "warning", description: "El lote es obligatorio." })
      return
    }
    if (Math.abs(suma - 100) > 0.001) {
      toast({
        variant: "warning",
        description: `La suma del % Imp Empresa 1 y % Imp Empresa 2 debe ser exactamente 100% (ahora ${suma}%).`,
      })
      return
    }
    setGuardando(true)
    try {
      await guardarVentaComision({
        vta_oferta: form.id,
        vta_fechacompra: form.fecha || null,
        vta_cliente: form.cliente.trim(),
        vta_lugar: form.lugar,
        vta_lote: form.lote.trim(),
        vta_precio: dec(form.precio),
        vta_tipoventa: form.tipoVenta,
        vta_contacto: form.contacto,
        vta_asesor1: form.asesor1.trim(),
        vta_estado: form.estado,
        vta_ase1empresa: form.asesor1Empresa,
        vta_ase1porc: dec(form.asesor1Porc),
        vta_asesor2: form.asesor2.trim(),
        vta_ase2empresa: form.asesor2Empresa,
        vta_ase2porc: dec(form.asesor2Porc),
        vta_asesor3: form.asesor3.trim(),
        vta_ase3empresa: form.asesor3Empresa,
        vta_ase3porc: dec(form.asesor3Porc),
        vta_asesor4: form.asesor4.trim(),
        vta_ase4empresa: form.asesor4Empresa,
        vta_ase4porc: dec(form.asesor4Porc),
        vta_empresa1: form.empresa1,
        vta_empporc1: dec(form.empresa1Porc),
        vta_empresa2: form.empresa2,
        vta_empporc2: dec(form.empresa2Porc),
        vta_compartida: form.compartida,
        mes,
        anio,
      })
      toast({ variant: "success", description: "Venta guardada correctamente." })
      setForm(null)
      cargar()
    } catch (err) {
      toast({
        variant: "error",
        description: mensaje(err, "No se pudo guardar la venta"),
      })
    } finally {
      setGuardando(false)
    }
  }

  const bloqueAsesor = (n: 1 | 2 | 3 | 4) => {
    if (!form) return null
    const k = (s: string) => `asesor${n}${s}` as keyof Formulario
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_96px_96px]">
        <TextField
          label={`Asesor ${n}`}
          value={form[`asesor${n}` as keyof Formulario]}
          onChange={(v) => cambiar(`asesor${n}` as keyof Formulario, v)}
          placeholder={n === 1 ? "Asesor principal" : "Opcional"}
        />
        <SelectField
          label="Empresa"
          placeholder="Empresa"
          options={EMPRESAS}
          value={form[k("Empresa")]}
          onValueChange={(v) => cambiar(k("Empresa"), v)}
        />
        <TextField
          label="% Comisión"
          value={form[k("Porc")]}
          onChange={(v) => cambiar(k("Porc"), v)}
        />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 sm:gap-3.5 sm:pb-5">
          <KpiCard
            label="Ventas del mes"
            value={cargando ? "—" : total}
            trendLabel={`${nombreMes(mes)} ${anio}`}
            icon={
              <ShoppingBag
                className="text-status-reservado-fg size-[17px]"
                strokeWidth={1.8}
              />
            }
          />
          <KpiCard
            label="Con comisión guardada"
            value={cargando ? "—" : guardadas}
            trendLabel="Entran al procesamiento"
            icon={
              <CheckCircle2
                className="text-status-disponible-fg size-[17px]"
                strokeWidth={1.8}
              />
            }
          />
          <KpiCard
            label="Por guardar"
            value={cargando ? "—" : total - guardadas}
            trendLabel="Falta definir asesores y %"
            icon={
              <Clock
                className="size-[17px] text-violet-600 dark:text-violet-300"
                strokeWidth={1.8}
              />
            }
          />
        </div>

        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Ventas · Comisiones"
            title="Ventas del mes"
            stackOnMobile
            actions={
              <>
                <SelectorPeriodo
                  mes={mes}
                  anio={anio}
                  onChange={(m, a) => {
                    setMes(m)
                    setAnio(a)
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border border-orange-400 bg-orange-50 text-orange-700 hover:bg-orange-100 hover:text-orange-800 dark:border-orange-700 dark:bg-orange-950/50 dark:text-orange-300"
                  onClick={() => setCambiosAbierto(true)}
                >
                  <ArrowLeftRight className="size-3.5" strokeWidth={2} />
                  Cambios
                </Button>
                {puedeEditar ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setForm(aFormulario(null))}
                  >
                    <Plus className="size-3.5" strokeWidth={2} />
                    Nueva venta
                  </Button>
                ) : null}
              </>
            }
          />

          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <SeccionesComisiones mes={mes} anio={anio} />
            <PillTabs
              value={filtro}
              onChange={(id) => setFiltro(id as Filtro)}
              tabs={[
                { id: "todas", label: `Todas (${buscadas.length})` },
                {
                  id: "guardadas",
                  label: `Guardadas (${buscadas.filter((v) => v.guardada).length})`,
                },
                {
                  id: "sinGuardar",
                  label: `Por guardar (${buscadas.filter((v) => !v.guardada).length})`,
                },
              ]}
            />
            <FilterSearchInput
              value={busqueda}
              onChange={setBusqueda}
              placeholder="Lote, cliente, asesor o proyecto…"
              className="w-full flex-none sm:ml-auto sm:w-64"
            />
          </FilterBar>

          {puedeEditar && !cargando && sap !== "listo" ? (
            <p className="text-muted-foreground border-border flex items-center gap-2 border-b px-5 py-2.5 text-[12.5px]">
              {sap === "leyendo" ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {sap === "leyendo"
                ? "Buscando en SAP ventas del mes sin registrar…"
                : "No se pudo consultar SAP: puede haber ventas del mes sin registrar."}
            </p>
          ) : null}
          {puedeEditar && !cargando && sap === "listo" && soloSap.length > 0 ? (
            <section className="border-border border-b">
              <h3 className="bg-status-reservado-bg text-status-reservado-fg px-5 py-2 text-[12px] font-bold">
                En SAP sin registrar · {soloSap.length}
              </h3>
              <ul>
                {soloSap.map((v) => (
                  <li
                    key={v.lote}
                    className="border-border flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-5 py-2.5"
                  >
                    <span className="text-primary font-mono text-[12.5px] font-bold">
                      {v.lote}
                    </span>
                    <span className="text-[12.5px]">{fechaCorta(v.fecha)}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                      {v.cliente}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setForm({
                          ...aFormulario(null),
                          lote: v.lote,
                          cliente: v.cliente,
                          fecha: v.fecha,
                        })
                      }
                    >
                      <Plus className="size-3.5" strokeWidth={2} />
                      Registrar venta
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {cargando ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : error ? (
            <div className="p-4">
              <EmptyState title="No se pudo cargar" description={error} dashed />
            </div>
          ) : visibles.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={total === 0 ? "No hay ventas en este mes" : "Sin resultados"}
                description={
                  total === 0
                    ? "Las ventas nuevas del mes aparecen aquí cuando se registran en Ventas."
                    : "Ajusta el filtro o la búsqueda."
                }
                dashed
              />
            </div>
          ) : (
            <>
              <div
                className={cn(
                  "text-muted-foreground border-border hidden gap-3 border-b px-5 py-2.5 text-[10.5px] font-bold tracking-wider md:grid",
                  COLUMNAS
                )}
              >
                <span>ESTADO</span>
                <span>FECHA</span>
                <span>CLIENTE</span>
                <span>ASESOR</span>
                <span>LOTE</span>
                <span className="text-right">PRECIO</span>
                <span>TIPO</span>
              </div>
              {rezagadas > 0 ? (
                <p className="border-border border-b px-5 py-2.5 text-[12.5px] text-amber-700">
                  {rezagadas} venta(s) de meses anteriores quedaron sin guardar antes del
                  cierre. Guárdalas aquí para que su comisión entre en {nombreMes(mes)}{" "}
                  {anio}.
                </p>
              ) : null}
              {grupos.map(([proyecto, items]) => (
                <section key={proyecto}>
                  <h3 className="bg-muted/60 border-border text-muted-foreground border-b px-5 py-2 text-[11px] font-bold tracking-wider uppercase">
                    {proyecto} · {items.length}
                  </h3>
                  <ul>
                    {items.map((v) => (
                      <li key={v.id}>
                        <button
                          type="button"
                          onClick={() => setForm(aFormulario(v))}
                          className={cn(
                            "border-border hover:bg-muted/50 grid w-full grid-cols-1 items-center gap-1 border-b px-5 py-3 text-left transition-colors md:gap-3",
                            COLUMNAS,
                            v.guardada && "bg-status-disponible-bg/30"
                          )}
                        >
                          <span>
                            <EstadoLoteBadge estado={v.estado} />
                          </span>
                          <span className="text-[12.5px]">
                            {fechaCorta(v.fecha)}
                            {v.rezagada ? (
                              <span className="block text-[11px] font-semibold text-amber-700">
                                Mes anterior sin guardar
                              </span>
                            ) : null}
                          </span>
                          <span className="truncate text-[13px] font-semibold uppercase">
                            {v.cliente}
                          </span>
                          <span className="text-muted-foreground truncate text-[12.5px]">
                            {v.asesor}
                          </span>
                          <span className="text-primary font-mono text-[12.5px] font-bold">
                            {v.lote}
                          </span>
                          <span className="font-mono text-[12.5px] md:text-right">
                            {dinero(v.precio)}
                          </span>
                          <span className="text-muted-foreground truncate text-[12px]">
                            {v.tipoVenta || "—"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      </div>

      <Sheet open={form !== null} onOpenChange={(abierto) => !abierto && setForm(null)}>
        <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          <SheetHeader className="border-border border-b px-5 py-4">
            <SheetTitle>
              {form?.id === "Nuevo" ? "Nueva venta" : `Venta ${form?.lote ?? ""}`}
            </SheetTitle>
            <SheetDescription>
              Asesores y porcentajes con los que se calcula la comisión de{" "}
              {nombreMes(mes)} {anio}.
            </SheetDescription>
          </SheetHeader>

          {form ? (
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField
                  label="Lote"
                  value={form.lote}
                  onChange={(v) => cambiar("lote", v)}
                />
                <TextField
                  label="Cliente"
                  value={form.cliente}
                  onChange={(v) => cambiar("cliente", v)}
                />
                <TextField
                  label="Fecha de compra"
                  type="date"
                  value={form.fecha}
                  onChange={(v) => cambiar("fecha", v)}
                />
                <TextField
                  label="Precio de venta"
                  value={form.precio}
                  onChange={(v) => cambiar("precio", v)}
                />
                <SelectField
                  label="Lugar de venta"
                  placeholder="Lugar"
                  opciones={[
                    { value: "oficina", label: "Oficina" },
                    { value: "pto_quito", label: "Puerto Quito" },
                  ]}
                  value={form.lugar}
                  onValueChange={(v) => cambiar("lugar", v)}
                />
                <SelectField
                  label="Tipo de venta"
                  placeholder="Tipo de venta"
                  options={TIPOS_VENTA}
                  value={form.tipoVenta}
                  onValueChange={(v) => cambiar("tipoVenta", v)}
                  opcionVacia="Sin definir"
                />
                <TextField
                  label="Contacto"
                  value={form.contacto}
                  onChange={(v) => cambiar("contacto", v)}
                />
                <SelectField
                  label="Estado"
                  placeholder="Estado"
                  options={["PENDIENTE", "APROBADO", "RETIRADO"]}
                  value={form.estado}
                  onValueChange={(v) => cambiar("estado", v)}
                />
                <SelectField
                  label="Comisión compartida"
                  placeholder="Compartida"
                  options={["NO", "SI"]}
                  value={form.compartida}
                  onValueChange={(v) => cambiar("compartida", v)}
                />
              </div>

              <section className="space-y-3">
                <h4 className="text-[11px] font-bold tracking-wider">ASESORES</h4>
                {bloqueAsesor(1)}
                {bloqueAsesor(2)}
                {bloqueAsesor(3)}
                {bloqueAsesor(4)}
              </section>

              <section className="space-y-3">
                <h4 className="text-[11px] font-bold tracking-wider">
                  IMPUESTO A LA EMPRESA (IC / IG) — debe sumar 100%
                </h4>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <SelectField
                    label="Empresa 1"
                    placeholder="Empresa"
                    options={EMPRESAS}
                    value={form.empresa1}
                    onValueChange={(v) => cambiar("empresa1", v)}
                  />
                  <TextField
                    label="% Empresa 1"
                    value={form.empresa1Porc}
                    onChange={(v) => cambiar("empresa1Porc", v)}
                  />
                  <SelectField
                    label="Empresa 2"
                    placeholder="Empresa"
                    options={EMPRESAS}
                    value={form.empresa2}
                    onValueChange={(v) => cambiar("empresa2", v)}
                  />
                  <TextField
                    label="% Empresa 2"
                    value={form.empresa2Porc}
                    onChange={(v) => cambiar("empresa2Porc", v)}
                  />
                </div>
                <p
                  className={cn(
                    "text-xs font-semibold",
                    Math.abs(suma - 100) > 0.001
                      ? "text-destructive"
                      : "text-muted-foreground"
                  )}
                >
                  Suma actual: {suma}%
                </p>
              </section>
            </div>
          ) : null}

          <SheetFooter className="border-border flex-row justify-end gap-2 border-t px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setForm(null)}
            >
              Cancelar
            </Button>
            {puedeEditar ? (
              <Button type="button" size="sm" disabled={guardando} onClick={guardar}>
                {guardando ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Guardar venta
              </Button>
            ) : null}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <CambiosLoteSheet
        abierto={cambiosAbierto}
        onCerrar={() => setCambiosAbierto(false)}
        puedeEditar={puedeEditar}
      />
    </div>
  )
}
