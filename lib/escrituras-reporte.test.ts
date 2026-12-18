import { describe, expect, it } from "vitest"

import type { EscrituraListado } from "@/lib/api/escrituras-api"
import { construirCsvEscrituras } from "@/lib/escrituras-reporte"

const base: EscrituraListado = {
  id: 1,
  processId: 42,
  tramita: "empresa",
  lote: "G-M1-02",
  cliente: "Paucar Loya; Genny",
  identificacion: "1712345678",
  proyectoId: 3,
  proyecto: "PQ Garden",
  valor: 30258.76,
  numeroPagos: 12,
  numeroNotaria: "5",
  fechaArchivoMuerto: null,
  etapa: "firmada",
  pasosTotal: 2,
  pasosCompletos: 1,
  gastos: 600.5,
  dias: 12,
  atraso: null,
  ultimaFecha: "2026-07-15",
  creadoEn: null,
  ordenManual: null,
  pasos: [
    {
      id: 10,
      orden: 0,
      nombre: "Firma de escritura",
      hito: "FIRMA",
      fecha: "2026-07-15",
      diasEstimados: 2,
      desde: "2026-07-10",
      dias: 5,
      enCurso: false,
      atrasado: true,
      valor: 600.5,
      completado: true,
      observacion: "Notaría 5\nfirmó",
    },
    {
      id: 11,
      orden: 1,
      nombre: "Entrega",
      hito: null,
      fecha: null,
      diasEstimados: null,
      desde: null,
      dias: null,
      enCurso: false,
      atrasado: false,
      valor: null,
      completado: false,
      observacion: null,
    },
  ],
}

describe("construirCsvEscrituras", () => {
  const lineas = construirCsvEscrituras([base], ["Etapa: Firmada"]).split("\r\n")

  it("empieza con BOM para que Excel lea las tildes", () => {
    expect(lineas[0].charCodeAt(0)).toBe(0xfeff)
  })

  it("escapa ; en el cliente y usa coma decimal", () => {
    const fila = lineas.find((l) => l.startsWith("G-M1-02;"))!
    expect(fila).toContain('"Paucar Loya; Genny"')
    expect(fila).toContain("30258,76;12;5;")
    expect(fila).toContain("Firmada")
    expect(fila).toContain("1/2")
    expect(fila).toContain("Venta #42")
  })

  it("agrega una fila por paso con la observación en una línea", () => {
    const detalle = lineas.filter((l) => l.includes(";Firma de escritura;"))
    expect(detalle).toHaveLength(1)
    expect(detalle[0]).toContain("Notaría 5 firmó")
    expect(detalle[0]).toContain(";15/07/2026;5;2;Sí;600,50;")
  })
})
