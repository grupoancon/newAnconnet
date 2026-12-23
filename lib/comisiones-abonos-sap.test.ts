import { describe, expect, it } from "vitest"

import {
  abonosParaGuardar,
  compararAbonos,
  esVentaNueva,
  fechaHoy,
  porRevisar,
} from "@/lib/comisiones-abonos-sap"

const anterior = [
  { lote: "A-1", cliente: "ANA MUÑOZ", valor: 100 },
  { lote: "A-2", cliente: "LUIS", valor: 200 },
  { lote: "EJ-M1-167", cliente: "CARRANZA", valor: 1000 },
  { lote: "A-4", cliente: "IVAN", valor: 50 },
  { lote: "A-9_1", cliente: "RETIRADO", valor: 70 },
]
const leido = (lote: string, cliente: string, valor: number) => ({
  lote,
  cliente,
  origen: "pendiente" as const,
  valor,
  otros: [] as { cliente: string; valor: number }[],
})

describe("abonos de SAP", () => {
  it("clasifica cada lote frente a la carga anterior del mismo cliente", () => {
    const filas = compararAbonos(
      [
        leido("a-1", "Ana Munoz", 150),
        leido("A-2", "LUIS", 190),
        leido("EJ-M1-167", "TACO", 0),
        leido("A-4", "IVAN", 0),
        leido("A-5", "ROSA", 0),
      ],
      anterior
    )
    expect(filas.map((f) => f.situacion)).toEqual([
      "subio",
      "bajo",
      "cliente_nuevo",
      "sin_pagos",
      "lote_nuevo",
    ])
    // El cliente nuevo no hereda los $1.000 del anterior.
    expect(filas[2]).toMatchObject({ anterior: null, valor: 0, diferencia: 0 })
    expect(filas.filter(porRevisar).map((f) => f.lote)).toEqual([
      "A-2",
      "EJ-M1-167",
      "A-4",
    ])
  })

  it("reconoce las ventas del mes, estén o no registradas en la intranet", () => {
    const filas = compararAbonos(
      [
        leido("A-1", "ANA MUÑOZ", 100),
        { ...leido("V-1", "EVA", 10), origen: "venta" as const },
        { ...leido("V-2", "IVAN", 0), origen: "solo_sap" as const },
      ],
      anterior
    )
    expect(filas.filter(esVentaNueva).map((f) => f.lote)).toEqual(["V-1", "V-2"])
  })

  it("no marca como cambio una diferencia de centavos", () => {
    const [f] = compararAbonos([leido("A-1", "ANA MUÑOZ", 99.95)], anterior)
    expect(f!.situacion).toBe("igual")
  })

  it("guarda también los clientes en cero, pero no los lotes con error", () => {
    expect(
      abonosParaGuardar([
        leido("EJ-M1-167", "TACO", 0),
        { ...leido("A-1", "ANA", 0), error: "SAP no respondió" },
      ])
    ).toEqual([{ lote: "EJ-M1-167", cliente: "TACO", valor: 0 }])
  })

  it("usa la fecha local de hoy, también de noche", () => {
    expect(fechaHoy(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05")
  })
})
