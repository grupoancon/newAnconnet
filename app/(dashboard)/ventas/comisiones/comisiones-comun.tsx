"use client"

import { usePathname, useRouter } from "@/lib/navigation"

import { PillTabs } from "@/components/shared/pill-tabs"
import { StatusBadge } from "@/components/shared/status-badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { MESES } from "@/lib/comisiones-calculos"
import { cn } from "@/lib/utils"

const SECCIONES = [
  { id: "/ventas/comisiones", label: "Períodos" },
  { id: "/ventas/comisiones/ventas", label: "Ventas del mes" },
  { id: "/ventas/comisiones/abonos", label: "Cargar abonos" },
  { id: "/ventas/comisiones/procesamiento", label: "Procesamiento" },
  { id: "/ventas/comisiones/ajustes", label: "Ajustes" },
]

// Pestañas entre las pantallas del módulo (se conserva el período elegido en la URL).
export function SeccionesComisiones({ mes, anio }: { mes?: string; anio?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const actual =
    SECCIONES.slice()
      .reverse()
      .find((s) => pathname === s.id || pathname.startsWith(`${s.id}/`))?.id ??
    SECCIONES[0]!.id

  return (
    <PillTabs
      value={actual}
      onChange={(id) => {
        const q = id !== SECCIONES[0]!.id && mes && anio ? `?mes=${mes}&anio=${anio}` : ""
        router.push(`${id}${q}`)
      }}
      tabs={SECCIONES}
    />
  )
}

const CLASE_SELECT = "h-[38px] w-auto min-w-[8.5rem] bg-card text-[12.5px]"

// Mes + año del período con el que se trabaja.
export function SelectorPeriodo({
  mes,
  anio,
  onChange,
  className,
}: {
  mes: string
  anio: string
  onChange: (mes: string, anio: string) => void
  className?: string
}) {
  const anioActual = new Date().getFullYear()
  const anios = Array.from({ length: 6 }, (_, i) => String(anioActual + 1 - i))
  if (anio && !anios.includes(anio)) anios.push(anio)

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Select value={mes} onValueChange={(v) => onChange(v, anio)}>
        <SelectTrigger className={CLASE_SELECT} aria-label="Mes">
          <SelectValue placeholder="Mes" />
        </SelectTrigger>
        <SelectContent>
          {MESES.map((nombre, i) => (
            <SelectItem key={nombre} value={String(i + 1).padStart(2, "0")}>
              {nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={anio} onValueChange={(v) => onChange(mes, v)}>
        <SelectTrigger className={cn(CLASE_SELECT, "min-w-[6rem]")} aria-label="Año">
          <SelectValue placeholder="Año" />
        </SelectTrigger>
        <SelectContent>
          {anios.sort().reverse().map((a) => (
            <SelectItem key={a} value={a}>
              {a}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// Estado de un lote en el grid / reportes.
export function EstadoLoteBadge({ estado }: { estado: string }) {
  const e = estado.toUpperCase().trim()
  if (e === "PAGO COMPLETO") return <StatusBadge variant="disponible">Pago completo</StatusBadge>
  if (e === "PAGO PARCIAL") return <StatusBadge variant="reservado">Pago parcial</StatusBadge>
  if (e === "SALDO") return <StatusBadge variant="reservado">Saldo</StatusBadge>
  if (e === "RETIRADO") return <StatusBadge variant="bloqueado">Retirado</StatusBadge>
  if (e === "APROBADO") return <StatusBadge variant="disponible">Aprobado</StatusBadge>
  return <StatusBadge variant="pendiente">{e || "Pendiente"}</StatusBadge>
}

export function hoyPeriodo(): { mes: string; anio: string } {
  const f = new Date()
  return { mes: String(f.getMonth() + 1).padStart(2, "0"), anio: String(f.getFullYear()) }
}
