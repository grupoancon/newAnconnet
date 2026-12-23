import type { AbonoCarga } from "@/lib/api/comisiones-api"

// Lectura de los abonos del mes (Comisiones → "Cargar abonos"): columnas Lote, Cliente y
// Valor (o los del reporte de SAP: U_ANC_LOTES, U_ANC_CARDNAME, Suma de Pagado). Acepta
// texto: un CSV, celdas copiadas desde Excel, o un .xlsx ya pasado a texto con
// xlsxATexto (lib/leer-xlsx.ts).

type Campo = keyof AbonoCarga

const ALIAS: Record<Campo, string[]> = {
  // U_ANC_LOTES / U_ANC_CARDNAME / "Suma de Pagado": encabezados del reporte de SAP.
  lote: ["lote", "lotes", "u_anc_lotes", "inmueble", "codigo", "codigolote", "cod", "mae_codinv"],
  cliente: ["cliente", "u_anc_cardname", "cardname", "nombre", "nombrecliente", "razonsocial"],
  valor: ["valor", "suma de pagado", "pagado", "abono", "monto", "total", "actual", "valorabono"],
}

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

function detectarSeparador(primeraLinea: string): string {
  if (primeraLinea.includes("\t")) return "\t"
  const puntoYComa = (primeraLinea.match(/;/g) ?? []).length
  const comas = (primeraLinea.match(/,/g) ?? []).length
  return puntoYComa >= comas && puntoYComa > 0 ? ";" : ","
}

function separarCampos(linea: string, separador: string): string[] {
  const campos: string[] = []
  let actual = ""
  let enComillas = false
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]
    if (enComillas) {
      if (c === '"' && linea[i + 1] === '"') {
        actual += '"'
        i++
      } else if (c === '"') {
        enComillas = false
      } else {
        actual += c
      }
    } else if (c === '"') {
      enComillas = true
    } else if (c === separador) {
      campos.push(actual)
      actual = ""
    } else {
      actual += c
    }
  }
  campos.push(actual)
  return campos.map((c) => c.trim())
}

// "1.234,56", "1,234.56", "$ 1234.5", "(150.00)" → número.
export function leerMonto(texto: string): number | null {
  let t = texto.replace(/[$\s]/g, "")
  if (!t) return null
  const negativo = /^\(.*\)$/.test(t) || t.startsWith("-")
  t = t.replace(/[()-]/g, "")
  const ultimaComa = t.lastIndexOf(",")
  const ultimoPunto = t.lastIndexOf(".")
  if (ultimaComa > -1 && ultimoPunto > -1) {
    // El último separador es el decimal.
    t =
      ultimaComa > ultimoPunto
        ? t.replace(/\./g, "").replace(",", ".")
        : t.replace(/,/g, "")
  } else if (ultimaComa > -1) {
    // Solo comas: decimal si tiene 1-2 dígitos al final, si no es separador de miles.
    t = /,\d{1,2}$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, "")
  }
  const n = Number(t)
  if (!Number.isFinite(n)) return null
  return negativo ? -n : n
}

export type LecturaAbonos = {
  filas: AbonoCarga[]
  // Líneas que no se pudieron leer (sin lote o sin valor numérico), con su número.
  descartadas: { linea: number; motivo: string }[]
  sinEncabezado: boolean
}

export function leerAbonos(texto: string): LecturaAbonos {
  const lineas = texto
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((contenido, i) => ({ contenido, numero: i + 1 }))
    .filter((l) => l.contenido.trim().length > 0)
  if (lineas.length === 0) return { filas: [], descartadas: [], sinEncabezado: false }

  const separador = detectarSeparador(lineas[0]!.contenido)
  const primera = separarCampos(lineas[0]!.contenido, separador)

  const indice = new Map<Campo, number>()
  primera.forEach((titulo, i) => {
    const n = normalizar(titulo)
    ;(Object.keys(ALIAS) as Campo[]).forEach((campo) => {
      if (!indice.has(campo) && ALIAS[campo].some((a) => normalizar(a) === n)) indice.set(campo, i)
    })
  })
  const sinEncabezado = indice.size === 0
  if (sinEncabezado) {
    // Sin encabezado: Lote | Cliente | Valor.
    indice.set("lote", 0)
    indice.set("cliente", 1)
    indice.set("valor", 2)
  }

  const filas: AbonoCarga[] = []
  const descartadas: LecturaAbonos["descartadas"] = []
  for (const l of lineas.slice(sinEncabezado ? 0 : 1)) {
    const celdas = separarCampos(l.contenido, separador)
    const lote = (celdas[indice.get("lote") ?? -1] ?? "").trim()
    const cliente = (celdas[indice.get("cliente") ?? -1] ?? "").trim()
    const valor = leerMonto(celdas[indice.get("valor") ?? -1] ?? "")
    if (!lote) {
      descartadas.push({ linea: l.numero, motivo: "Sin lote" })
    } else if (valor === null) {
      descartadas.push({ linea: l.numero, motivo: `Valor no numérico (${lote})` })
    } else {
      filas.push({ lote, cliente, valor })
    }
  }
  return { filas, descartadas, sinEncabezado }
}

// Plantilla CSV con «;» (el separador que usa Excel en español) y BOM UTF-8.
export function plantillaCsvAbonos(): Blob {
  const filas = ["Lote;Cliente;Valor", "PV-J-001;NOMBRE APELLIDO;3500.00", "EJ-M2-003;NOMBRE APELLIDO;12000.00"]
  return new Blob(["﻿" + filas.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" })
}
