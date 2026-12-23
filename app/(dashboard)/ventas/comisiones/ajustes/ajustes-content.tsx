"use client"

// Ajustes a asesores: descuentos y adicionales en 1 a 6 cuotas mensuales. Cada cuota sale
// en el reporte de su mes y queda aplicada con el cierre definitivo de ese período.

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { Ban, ChevronDown, ChevronUp, Plus } from "lucide-react"

import { useCan } from "@/components/shared/can"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar } from "@/components/shared/filter-bar"
import { PageHeader } from "@/components/shared/page-header"
import { Spinner } from "@/components/shared/spinner"
import { StatusBadge } from "@/components/shared/status-badge"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ComisionesApiError,
  cancelarAjuste,
  listarAjustes,
  type AjusteAsesor,
  type AjustesRespuesta,
} from "@/lib/api/comisiones-api"
import { dinero, fechaCorta, nombreMes } from "@/lib/comisiones-calculos"
import { cn } from "@/lib/utils"

import { SeccionesComisiones } from "../comisiones-comun"
import { NuevoAjusteSheet } from "./nuevo-ajuste-sheet"

const TODOS = "__todos__"
const TIPOS = [
  { value: "DESCUENTO", label: "Descuentos" },
  { value: "ADICIONAL", label: "Adicionales" },
]
const ESTADOS = [
  { value: "ACTIVO", label: "Activos" },
  { value: "COMPLETADO", label: "Completados" },
  { value: "CANCELADO", label: "Cancelados" },
]

const VARIANTE = {
  ACTIVO: { variante: "reservado", texto: "Activo" },
  COMPLETADO: { variante: "disponible", texto: "Completado" },
  CANCELADO: { variante: "bloqueado", texto: "Cancelado" },
  PENDIENTE: { variante: "reservado", texto: "Pendiente" },
  APLICADO: { variante: "disponible", texto: "Aplicada" },
  OMITIDO: { variante: "bloqueado", texto: "Omitida" },
} as const

function Filtro({
  valor,
  onChange,
  todos,
  opciones,
  className,
}: {
  valor: string
  onChange: (v: string) => void
  todos: string
  opciones: { value: string; label: string }[]
  className?: string
}) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger
        className={cn("bg-card h-[38px] w-auto min-w-[9rem] text-[12.5px]", className)}
        aria-label={todos}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{todos}</SelectItem>
        {opciones.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const th = "px-3 py-2.5 text-[10.5px] font-bold tracking-wider whitespace-nowrap"
const td = "px-3 py-2.5 align-top"

export function AjustesContent() {
  const toast = useToast()
  const puedeEditar = useCan("comisiones:editar")
  const [datos, setDatos] = useState<AjustesRespuesta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asesor, setAsesor] = useState(TODOS)
  const [tipo, setTipo] = useState(TODOS)
  const [estado, setEstado] = useState(TODOS)
  const [abierto, setAbierto] = useState<number | null>(null)
  const [creando, setCreando] = useState(false)
  const [porCancelar, setPorCancelar] = useState<AjusteAsesor | null>(null)
  const [cancelando, setCancelando] = useState(false)

  const cargar = useCallback(
    () =>
      listarAjustes()
        .then((r) => {
          setDatos(r)
          setError(null)
        })
        .catch((err) =>
          setError(
            err instanceof ComisionesApiError
              ? err.message
              : "No se pudieron cargar los ajustes"
          )
        ),
    []
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  const asesoresConAjuste = useMemo(
    () =>
      Array.from(new Set((datos?.ajustes ?? []).map((a) => a.asesor))).sort((a, b) =>
        a.localeCompare(b, "es")
      ),
    [datos]
  )
  const filas = (datos?.ajustes ?? []).filter(
    (a) =>
      (asesor === TODOS || a.asesor === asesor) &&
      (tipo === TODOS || a.tipo === tipo) &&
      (estado === TODOS || a.estado === estado)
  )

  async function confirmarCancelar() {
    if (!porCancelar) return
    const { id } = porCancelar
    setPorCancelar(null)
    setCancelando(true)
    try {
      const r = await cancelarAjuste(id)
      toast({
        variant: "success",
        description: `Ajuste cancelado: ${r.cuotasOmitidas} cuota(s) ya no se aplicarán.`,
      })
      await cargar()
    } catch (err) {
      toast({
        variant: "error",
        description:
          err instanceof ComisionesApiError
            ? err.message
            : "No se pudo cancelar el ajuste",
      })
    } finally {
      setCancelando(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Ventas · Comisiones"
            title="Ajustes a asesores"
            stackOnMobile
            actions={
              puedeEditar ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={!datos}
                  onClick={() => setCreando(true)}
                >
                  <Plus className="size-3.5" strokeWidth={2} />
                  Nuevo ajuste
                </Button>
              ) : null
            }
          />
          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <SeccionesComisiones />
            <Filtro
              className="sm:ml-auto"
              valor={asesor}
              onChange={setAsesor}
              todos="Todos los asesores"
              opciones={asesoresConAjuste.map((a) => ({ value: a, label: a }))}
            />
            <Filtro
              valor={tipo}
              onChange={setTipo}
              todos="Todos los tipos"
              opciones={TIPOS}
            />
            <Filtro
              valor={estado}
              onChange={setEstado}
              todos="Todos los estados"
              opciones={ESTADOS}
            />
          </FilterBar>

          {error && !datos ? (
            <div className="p-4">
              <EmptyState title="No se pudo cargar" description={error} dashed />
            </div>
          ) : !datos ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : filas.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No hay ajustes"
                description={
                  datos.ajustes.length
                    ? "Ningún ajuste coincide con los filtros."
                    : "Registra aquí los descuentos y adicionales de los asesores."
                }
                dashed
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-muted-foreground">
                  <tr>
                    <th className={cn(th, "text-left")}>ASESOR</th>
                    <th className={cn(th, "text-left")}>TIPO</th>
                    <th className={cn(th, "text-right")}>TOTAL</th>
                    <th className={cn(th, "text-right")}>POR APLICAR</th>
                    <th className={cn(th, "text-center")}>CUOTAS</th>
                    <th className={cn(th, "text-left")}>INICIO</th>
                    <th className={cn(th, "text-left")}>ESTADO</th>
                    <th className={cn(th, "text-left")}>MOTIVO</th>
                    <th className={th} />
                  </tr>
                </thead>
                <tbody>
                  {filas.map((a) => {
                    const pendientes = a.cuotas.filter((c) => c.estado === "PENDIENTE")
                    const aplicadas = a.cuotas.filter(
                      (c) => c.estado === "APLICADO"
                    ).length
                    const primera = a.cuotas[0]
                    return (
                      <Fragment key={a.id}>
                        <tr className="border-border border-t">
                          <td className={cn(td, "text-xs font-semibold")}>
                            {a.asesor}
                            {a.empresa ? (
                              <span className="text-muted-foreground font-normal">
                                {" "}
                                · {a.empresa}
                              </span>
                            ) : null}
                          </td>
                          <td className={td}>
                            <StatusBadge
                              variant={
                                a.tipo === "DESCUENTO" ? "bloqueado" : "disponible"
                              }
                            >
                              {a.tipo === "DESCUENTO" ? "Descuento" : "Adicional"}
                            </StatusBadge>
                          </td>
                          <td
                            className={cn(
                              td,
                              "text-right font-mono text-[13px] font-semibold"
                            )}
                          >
                            {dinero(a.montoTotal)}
                          </td>
                          <td className={cn(td, "text-right font-mono text-[13px]")}>
                            {dinero(pendientes.reduce((s, c) => s + c.monto, 0))}
                          </td>
                          <td className={cn(td, "text-center font-mono text-[13px]")}>
                            {aplicadas}/{a.numCuotas}
                          </td>
                          <td className={cn(td, "text-xs whitespace-nowrap")}>
                            {primera ? `${nombreMes(primera.mes)} ${primera.anio}` : "—"}
                          </td>
                          <td className={td}>
                            <StatusBadge variant={VARIANTE[a.estado].variante}>
                              {VARIANTE[a.estado].texto}
                            </StatusBadge>
                          </td>
                          <td
                            className={cn(
                              td,
                              "text-muted-foreground max-w-[260px] truncate text-xs"
                            )}
                            title={a.motivo ?? ""}
                          >
                            {a.motivo || "—"}
                          </td>
                          <td className={cn(td, "whitespace-nowrap")}>
                            <span className="flex justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setAbierto((x) => (x === a.id ? null : a.id))
                                }
                              >
                                {abierto === a.id ? (
                                  <ChevronUp className="size-3.5" />
                                ) : (
                                  <ChevronDown className="size-3.5" />
                                )}
                                Cuotas
                              </Button>
                              {puedeEditar && a.estado === "ACTIVO" ? (
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  disabled={cancelando}
                                  onClick={() => setPorCancelar(a)}
                                >
                                  <Ban className="size-3.5" strokeWidth={1.8} />
                                  Cancelar
                                </Button>
                              ) : null}
                            </span>
                          </td>
                        </tr>
                        {abierto === a.id ? (
                          <tr className="bg-muted/30">
                            <td colSpan={9} className="px-3 py-3">
                              {a.motivo ? (
                                <p className="mb-2 text-xs">{a.motivo}</p>
                              ) : null}
                              <table className="text-xs">
                                <thead className="text-muted-foreground">
                                  <tr>
                                    <th className="py-1 pr-6 text-left">Cuota</th>
                                    <th className="py-1 pr-6 text-left">Período</th>
                                    <th className="py-1 pr-6 text-right">Monto</th>
                                    <th className="py-1 pr-6 text-left">Estado</th>
                                    <th className="py-1 text-left">
                                      Fecha de aplicación
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {a.cuotas.map((c) => (
                                    <tr key={c.numero}>
                                      <td className="py-1 pr-6">
                                        {c.numero}/{a.numCuotas}
                                      </td>
                                      <td className="py-1 pr-6">
                                        {nombreMes(c.mes)} {c.anio}
                                      </td>
                                      <td className="py-1 pr-6 text-right font-mono">
                                        {dinero(c.monto)}
                                      </td>
                                      <td className="py-1 pr-6">
                                        <StatusBadge
                                          variant={VARIANTE[c.estado].variante}
                                        >
                                          {VARIANTE[c.estado].texto}
                                        </StatusBadge>
                                      </td>
                                      <td className="py-1">
                                        {c.fechaAplicacion
                                          ? fechaCorta(c.fechaAplicacion)
                                          : "—"}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {a.creadoPor ? (
                                <p className="text-muted-foreground mt-2 text-xs">
                                  Registrado por {a.creadoPor} el{" "}
                                  {fechaCorta(a.fechaCreacion)}
                                </p>
                              ) : null}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {creando && datos ? (
        <NuevoAjusteSheet
          asesores={datos.asesores}
          inicio={datos.inicio}
          onCerrar={() => setCreando(false)}
          onCreado={() => {
            setCreando(false)
            void cargar()
          }}
        />
      ) : null}

      <ConfirmDialog
        abierto={porCancelar !== null}
        titulo="¿Cancelar este ajuste?"
        descripcion={
          porCancelar
            ? `${porCancelar.asesor}: las cuotas pendientes ya no se aplicarán. Las que ya se aplicaron no cambian. No se puede deshacer.`
            : undefined
        }
        textoConfirmar="Sí, cancelar ajuste"
        destructivo
        onConfirmar={() => void confirmarCancelar()}
        onCancelar={() => setPorCancelar(null)}
      />
    </div>
  )
}
