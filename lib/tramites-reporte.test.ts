import { describe, expect, it } from "vitest"

import type { TramiteReporte } from "@/lib/api/tramites-api"

import {
  construirCsvTramites,
  destino,
  montoPrincipal,
  multasYGastos,
  resumenPorMes,
  totales,
} from "./tramites-reporte"

function tramite(parcial: Partial<TramiteReporte>): TramiteReporte {
  return {
    id: 1,
    tipo: "retiro_desistimiento",
    estado: "ejecutado",
    lote: "PV-J-001",
    proyecto: "Perla Verde",
    cliente: "CLIENTE",
    cedula: "0900000000",
    created_at: "2026-11-10T15:00:00.000Z",
    ejecutado_at: null,
    precio_venta: "30000.00",
    total_abonado: "10000.00",
    multa: "3000.00",
    gastos_administrativos: "1000.00",
    total_otros: "500.00",
    devolucion: "5500.00",
    abono_aplicado: "0.00",
    lote_destino: null,
    cesionario_nombre: null,
    aplica_nota_credito: false,
    nota_credito: "0.00",
    creado_por: "Ana",
    revisado_por: "Luis",
    cuotas: 3,
    cuotasDevueltas: 1,
    devuelto: 1833.33,
    ...parcial,
  } as TramiteReporte
}

describe("montos por tipo", () => {
  it("retiro: devolución y multas + gastos", () => {
    const t = tramite({})
    expect(montoPrincipal(t)).toBe(5500)
    expect(multasYGastos(t)).toBe(4500)
    expect(destino(t)).toBe("")
  })

  it("cambio de lote y cesión: abono aplicado, sin multas", () => {
    const cambio = tramite({
      tipo: "cambio_lote",
      abono_aplicado: "9000",
      lote_destino: "PV-J-058",
    })
    expect(montoPrincipal(cambio)).toBe(9000)
    expect(multasYGastos(cambio)).toBe(0)
    expect(destino(cambio)).toBe("PV-J-058")
    const cesion = tramite({
      tipo: "cesion_derechos",
      cesionario_nombre: "NUEVO TITULAR",
    })
    expect(destino(cesion)).toBe("NUEVO TITULAR")
  })
})

describe("totales", () => {
  it("cuenta todos pero suma solo los que no están anulados ni rechazados", () => {
    const t = totales([
      tramite({}),
      tramite({ id: 2, estado: "anulado" }),
      tramite({ id: 3, tipo: "cambio_lote", abono_aplicado: "8000" }),
      tramite({
        id: 4,
        tipo: "cesion_derechos",
        abono_aplicado: "2000",
        estado: "rechazado",
      }),
    ])
    expect(t).toMatchObject({
      tramites: 4,
      retiros: 2,
      cambios: 1,
      cesiones: 1,
      devolucion: 5500,
      devuelto: 1833.33,
      porDevolver: 3666.67,
      multasYGastos: 4500,
      abonoTraspasado: 8000,
    })
  })
})

describe("resumenPorMes", () => {
  it("agrupa por mes (más reciente primero) y por proyecto, con total del mes", () => {
    const grupos = resumenPorMes([
      tramite({ created_at: "2026-10-05T15:00:00.000Z" }),
      tramite({ id: 2, created_at: "2026-11-02T15:00:00.000Z", proyecto: "Jade" }),
      tramite({
        id: 3,
        tipo: "cambio_lote",
        abono_aplicado: "7000",
        created_at: "2026-11-20T15:00:00.000Z",
      }),
    ])
    expect(grupos.map((g) => g.mes)).toEqual(["2026-11", "2026-10"])
    expect(grupos[0].filas.map((f) => f.proyecto)).toEqual(["Jade", "Perla Verde"])
    expect(grupos[0].total).toMatchObject({
      retiros: 1,
      cambios: 1,
      total: 2,
      devolucion: 5500,
      abonoTraspasado: 7000,
    })
  })
})

describe("construirCsvTramites", () => {
  it("arma el CSV con BOM, ; y coma decimal", () => {
    const csv = construirCsvTramites([tramite({})], ["Tipo: Retiros"])
    expect(csv.startsWith("﻿")).toBe(true)
    expect(csv).toContain("Filtros;Tipo: Retiros")
    expect(csv).toContain("Devolución total (retiros);5500,00")
    expect(csv).toContain("Noviembre 2026;Perla Verde;1;0;0;1;5500,00;4500,00;0,00")
    expect(csv).toContain("Retiro por desistimiento;Ejecutado;PV-J-001")
    expect(csv).toContain(";1833,33;1/3;")
  })
})
