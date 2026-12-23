"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { ComboboxField } from "@/components/shared/combobox-field"
import { PillTabs } from "@/components/shared/pill-tabs"
import { SelectField } from "@/components/shared/select-field"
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
import { Textarea } from "@/components/ui/textarea"
import {
  ComisionesApiError,
  crearAjuste,
  type AjustesRespuesta,
  type TipoAjuste,
} from "@/lib/api/comisiones-api"
import { dinero, nombreMes, r2 } from "@/lib/comisiones-calculos"
import {
  MAX_CUOTAS_AJUSTE,
  dividirEnCuotas,
  sumarMeses,
} from "@/lib/comisiones-reportes/ajustes-asesor"

import { SelectorPeriodo } from "../comisiones-comun"

// Se monta al abrir: el formulario siempre empieza limpio.
export function NuevoAjusteSheet({
  asesores,
  inicio,
  onCerrar,
  onCreado,
}: {
  asesores: AjustesRespuesta["asesores"]
  inicio: AjustesRespuesta["inicio"]
  onCerrar: () => void
  onCreado: () => void
}) {
  const toast = useToast()
  const [asesor, setAsesor] = useState("")
  const [empresa, setEmpresa] = useState("")
  const [tipo, setTipo] = useState<TipoAjuste>("DESCUENTO")
  const [monto, setMonto] = useState("")
  const [numCuotas, setNumCuotas] = useState(1)
  const [periodo, setPeriodo] = useState(inicio)
  const [motivo, setMotivo] = useState("")
  // Montos escritos a mano; null = partes iguales.
  const [manual, setManual] = useState<string[] | null>(null)
  const [guardando, setGuardando] = useState(false)

  const total = r2(Number(monto) || 0)
  const iguales = total > 0 ? dividirEnCuotas(total, numCuotas) : []
  const montos = manual ? manual.map((m) => r2(Number(m) || 0)) : iguales
  const suma = r2(montos.reduce((s, m) => s + m, 0))
  const periodoCerrado =
    Number(periodo.anio + periodo.mes) < Number(inicio.anio + inicio.mes)

  const aviso = !asesor
    ? "Elige el asesor."
    : total <= 0
      ? "Escribe el monto total."
      : montos.some((m) => m <= 0)
        ? "Cada cuota debe ser mayor a cero."
        : suma !== total
          ? `Las cuotas suman ${dinero(suma)} y el total es ${dinero(total)}.`
          : periodoCerrado
            ? `Ese período ya está cerrado: empieza desde ${nombreMes(inicio.mes)} ${inicio.anio}.`
            : !motivo.trim()
              ? "Escribe el motivo."
              : null

  async function guardar() {
    setGuardando(true)
    try {
      await crearAjuste({
        asesor,
        empresa,
        tipo,
        montoTotal: total,
        numCuotas,
        ...periodo,
        motivo: motivo.trim(),
        montos: manual ? montos : undefined,
      })
      toast({ variant: "success", description: "Ajuste guardado." })
      onCreado()
    } catch (err) {
      toast({
        variant: "error",
        description:
          err instanceof ComisionesApiError
            ? err.message
            : "No se pudo guardar el ajuste",
      })
      setGuardando(false)
    }
  }

  return (
    <Sheet open onOpenChange={(a) => !a && onCerrar()}>
      <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-border border-b px-5 py-4">
          <SheetTitle>Nuevo ajuste</SheetTitle>
          <SheetDescription>
            Cada cuota sale en el reporte de su mes y se aplica con el cierre definitivo.
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <PillTabs
            value={tipo}
            onChange={(id) => setTipo(id as TipoAjuste)}
            tabs={[
              { id: "DESCUENTO", label: "Descuento (−)" },
              { id: "ADICIONAL", label: "Adicional (+)" },
            ]}
          />
          <ComboboxField
            label="Asesor"
            placeholder="Seleccione un asesor"
            searchPlaceholder="Buscar asesor…"
            options={asesores.map((a) => ({ value: a.nombre, label: a.nombre }))}
            value={asesor}
            onChange={(v) => {
              setAsesor(v)
              setEmpresa(asesores.find((a) => a.nombre === v)?.empresa ?? "")
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Empresa"
              placeholder="Opcional"
              options={["IC", "IG"]}
              opcionVacia="Sin empresa"
              value={empresa}
              onValueChange={setEmpresa}
            />
            <TextField
              label="Monto total"
              type="number"
              placeholder="0.00"
              value={monto}
              onChange={setMonto}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Número de cuotas"
              placeholder="Cuotas"
              opciones={Array.from({ length: MAX_CUOTAS_AJUSTE }, (_, i) => ({
                value: String(i + 1),
                label: i === 0 ? "1 cuota" : `${i + 1} cuotas`,
              }))}
              value={String(numCuotas)}
              onValueChange={(v) => {
                setNumCuotas(Number(v))
                setManual(null)
              }}
            />
            <div>
              <p className="text-muted-foreground mb-1.5 text-xs font-semibold">
                Primera cuota
              </p>
              <SelectorPeriodo
                mes={periodo.mes}
                anio={periodo.anio}
                onChange={(mes, anio) => setPeriodo({ mes, anio })}
              />
            </div>
          </div>
          <div>
            <p className="text-muted-foreground mb-1.5 text-xs font-semibold">Motivo</p>
            <Textarea
              rows={3}
              maxLength={1000}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej.: pago en exceso del lote G-M3-14, marzo 2026"
            />
          </div>

          {total > 0 ? (
            <div className="border-border rounded-lg border p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-bold">Cuotas</p>
                {numCuotas > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setManual(manual ? null : iguales.map((m) => m.toFixed(2)))
                    }
                  >
                    {manual ? "Partes iguales" : "Editar montos"}
                  </Button>
                ) : null}
              </div>
              <ul className="space-y-1.5 text-sm">
                {montos.map((m, i) => {
                  const p = sumarMeses(Number(periodo.mes), Number(periodo.anio), i)
                  return (
                    <li key={i} className="flex items-center justify-between gap-3">
                      <span>
                        {i + 1}/{numCuotas} · {nombreMes(p.mes)} {p.anio}
                      </span>
                      {manual ? (
                        <span className="w-32">
                          <TextField
                            type="number"
                            value={manual[i]}
                            onChange={(v) =>
                              setManual(manual.map((x, j) => (j === i ? v : x)))
                            }
                          />
                        </span>
                      ) : (
                        <span className="font-mono">{dinero(m)}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}
        </div>
        <SheetFooter className="border-border flex-row items-center justify-end gap-2 border-t px-5 py-3">
          {aviso ? (
            <p className="text-muted-foreground mr-auto text-xs">{aviso}</p>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={onCerrar}>
            Cerrar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={guardando || aviso !== null}
            onClick={() => void guardar()}
          >
            {guardando ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Guardar ajuste
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
