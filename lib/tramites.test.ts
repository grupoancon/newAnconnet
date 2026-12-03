import { describe, expect, it } from "vitest"

import { liquidar, montoEnLetras } from "./tramites"

describe("montoEnLetras", () => {
  it.each([
    [0, "CERO CON 00/100"],
    [1, "UNO CON 00/100"],
    [21, "VEINTIUNO CON 00/100"],
    [100, "CIEN CON 00/100"],
    [101, "CIENTO UNO CON 00/100"],
    [850, "OCHOCIENTOS CINCUENTA CON 00/100"],
    [1000, "MIL CON 00/100"],
    [1850.5, "MIL OCHOCIENTOS CINCUENTA CON 50/100"],
    [21000, "VEINTIÚN MIL CON 00/100"],
    [33524.96, "TREINTA Y TRES MIL QUINIENTOS VEINTICUATRO CON 96/100"],
    [101000, "CIENTO UN MIL CON 00/100"],
    [1_000_000, "UN MILLÓN CON 00/100"],
    [2_500_000, "DOS MILLONES QUINIENTOS MIL CON 00/100"],
  ])("%s → %s", (n, texto) => {
    expect(montoEnLetras(n)).toBe(texto)
  })
})

describe("liquidar", () => {
  const base = {
    precioVenta: 33524.96,
    abonoCapital: 1000,
    anticiposEscritura: 0,
    porcentajeMulta: 10,
    porcentajeGastos: 15,
    otros: 0,
    aplicaNotaCredito: false,
    porcentajeNotaCredito: 0,
  }

  it("aplica el tope a la multa calculada", () => {
    const r = liquidar(base)
    expect(r.gastos).toBe(150)
    expect(r.multa).toBe(850)
    expect(r.devolucion).toBe(0)
  })

  it("los valores manuales ganan sobre el % y el tope", () => {
    const r = liquidar({ ...base, multaManual: 300, gastosManual: 100 })
    expect(r.multa).toBe(300)
    expect(r.gastos).toBe(100)
    expect(r.devolucion).toBe(600)
  })
})
