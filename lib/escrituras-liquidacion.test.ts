import { describe, expect, it } from "vitest"

import type { Liquidacion } from "@/lib/api/escrituras-api"
import { construirHtmlLiquidacion, fechaLarga } from "@/lib/escrituras-liquidacion"

const liq: Liquidacion = {
  guardada: true,
  para: "Paucar <Genny>",
  inmueble: "Lote G-M1-02 · PQ Garden",
  asunto: "Gastos de escritura - Proforma",
  fecha: "2026-11-27",
  lineas: [
    { concepto: "Derechos de notaría", valor: 360.87, observacion: null },
    { concepto: "Minuta", valor: 100, observacion: null },
    { concepto: "Alcabala", valor: null, observacion: null },
  ],
  total: 770.15,
  anticipo: 290,
  saldo: 480.15,
  observaciones: null,
  titularCuenta: "Inmoconstrucciones",
  cedulaCuenta: null,
  bancoCuenta: null,
  numeroCuenta: null,
  actualizadoPor: null,
  actualizadoEn: null,
  referencia: {
    parametros: {
      minuta: 100,
      honorariosTramitador: 130,
      gastosAdministrativos: 50,
      porcentajeAlcabala: 1,
      porcentajeConsejo: 10,
      baseConsejo: 10,
      porcentajeNotaria: 10,
      porcentajeIva: 15,
      cargoFijoNotaria: 56,
      porcentajeRegistrador: 0.5,
      baseRegistrador: 100,
      adicionalRegistrador: 19.28,
    },
    sbu: null,
    notariaProyecto: null,
    notaria: null,
  },
  calculadoCon: null,
}

describe("liquidación imprimible", () => {
  const html = construirHtmlLiquidacion(liq)
  it("escapa el HTML de los datos", () => {
    expect(html).toContain("Paucar &lt;Genny&gt;")
    expect(html).not.toContain("<Genny>")
  })
  it("muestra los montos, el total, el anticipo y el saldo", () => {
    expect(html).toContain("360,87")
    expect(html).toContain("770,15")
    expect(html).toContain("290,00")
    expect(html).toContain("480,15")
    expect(html).toContain("SALDO CONTRA FIRMA DE ESCRITURA")
  })
  it("miles con punto", () => {
    expect(construirHtmlLiquidacion({ ...liq, total: 1360.87 })).toContain("1.360,87")
  })
  it("fecha larga en español", () => {
    expect(fechaLarga("2026-11-27")).toBe("viernes, 27 de noviembre de 2026")
  })
})
