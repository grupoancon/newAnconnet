import { describe, expect, it } from "vitest"

import type { VentaConTiempos } from "@/lib/api/reportes-api"

import {
  construirCsvTiempos,
  duracion,
  histograma,
  masLentas,
  media,
  mediana,
  medir,
  porEtapa,
  porGrupo,
  reparto,
  type VentaMedida,
} from "./tiempos-venta"

function venta(parcial: Partial<VentaConTiempos>): VentaConTiempos {
  return {
    id: 1,
    lote: "PV-J-001",
    cliente: "CLIENTE",
    asesor: "Ana",
    proyecto: "Perla Verde",
    tipo_financiamiento: "Contado",
    lugar_venta: "Oficina",
    creado_at: "2026-11-01T15:00:00.000Z",
    oferta_at: "2026-11-01T15:10:00.000Z",
    financiamiento_at: "2026-11-02T15:00:00.000Z",
    pago_at: "2026-11-04T15:00:00.000Z",
    venta_at: "2026-11-05T15:00:00.000Z",
    ...parcial,
  }
}

const medida = (p: Partial<VentaConTiempos>) => medir(venta(p)) as VentaMedida

describe("medir", () => {
  it("calcula el total y cada etapa en días", () => {
    const v = medida({})
    expect(v.dias).toBe(4)
    expect(v.etapas).toEqual({ oferta: 1, financiamiento: 2, pago: 1 })
  })

  it("deja la etapa en null si falta una fecha y nunca da negativo", () => {
    const v = medida({ financiamiento_at: null, pago_at: "2026-10-30T15:00:00.000Z" })
    expect(v.etapas.oferta).toBeNull()
    expect(v.etapas.financiamiento).toBeNull()
    expect(v.etapas.pago).toBe(6)
    expect(medida({ venta_at: "2026-10-01T00:00:00.000Z" }).dias).toBe(0)
  })
})

describe("media y mediana", () => {
  it("calcula con cantidad par e impar", () => {
    expect(media([1, 2, 6])).toBe(3)
    expect(mediana([6, 1, 2])).toBe(2)
    expect(mediana([1, 2, 3, 10])).toBe(2.5)
    expect(media([])).toBeNull()
    expect(mediana([])).toBeNull()
  })
})

describe("agrupaciones", () => {
  const ventas = [
    medida({ id: 1, asesor: "Ana" }),
    medida({ id: 2, asesor: "Luis", venta_at: "2026-11-21T15:00:00.000Z" }),
    medida({ id: 3, asesor: "Ana", venta_at: "2026-11-03T15:00:00.000Z" }),
  ]

  it("ordena las más lentas primero", () => {
    expect(masLentas(ventas, 2).map((v) => v.id)).toEqual([2, 1])
  })

  it("agrupa por asesor con la media más alta primero", () => {
    const grupos = porGrupo(ventas, (v) => v.asesor)
    expect(grupos.map((g) => g.grupo)).toEqual(["Luis", "Ana"])
    expect(grupos[1]).toMatchObject({ ventas: 2, media: 3, mediana: 3 })
  })

  it("resume cada etapa", () => {
    expect(porEtapa(ventas).financiamiento).toMatchObject({ ventas: 3, media: 2 })
  })
})

describe("duracion", () => {
  it("muestra minutos, horas, días con decimal y días enteros", () => {
    expect(duracion(0)).toBe("0 min")
    expect(duracion(35 / 1440)).toBe("35 min")
    expect(duracion(135 / 1440)).toBe("2 h 15 min")
    expect(duracion(0.25)).toBe("6 h")
    expect(duracion(1)).toBe("1 día")
    expect(duracion(1.46)).toBe("1,5 días")
    expect(duracion(12.4)).toBe("12 días")
    expect(duracion(null)).toBe("—")
  })
})

describe("construirCsvTiempos", () => {
  it("incluye el resumen y las ventas de la más lenta a la más rápida", () => {
    const csv = construirCsvTiempos(
      [medida({ id: 1 }), medida({ id: 2, venta_at: "2026-11-11T15:00:00.000Z" })],
      ["Desde: 01/11/2026"]
    )
    expect(csv.startsWith("﻿")).toBe(true)
    expect(csv).toContain("Total;2;7,00;7,00;4,00;10,00")
    expect(csv.indexOf("\r\n2;")).toBeLessThan(csv.indexOf("\r\n1;"))
  })
})

describe("gráficos", () => {
  it("histograma cuenta cada venta en su rango", () => {
    const h = histograma([
      medida({ venta_at: "2026-11-01T15:30:00.000Z" }),
      medida({ venta_at: "2026-11-01T17:00:00.000Z" }),
      medida({}),
      medida({ venta_at: "2026-12-01T15:00:00.000Z" }),
    ])
    expect(h.map((r) => r.valor)).toEqual([1, 1, 0, 0, 0, 1, 1])
  })

  it("reparto junta en Otros lo que pasa del máximo", () => {
    const ventas = ["A", "A", "A", "B", "B", "C", "D", null].map((lugar, id) =>
      medida({ id, lugar_venta: lugar })
    )
    const partes = reparto(ventas, (v) => v.lugar_venta, 3)
    expect(partes.map((p) => [p.nombre, p.valor])).toEqual([
      ["A", 3],
      ["B", 2],
      ["Otros", 3],
    ])
    expect(partes[0].porcentaje).toBe(37.5)
  })
})
