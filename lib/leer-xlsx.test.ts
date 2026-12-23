import JSZip from "jszip"
import { describe, expect, it } from "vitest"

import { leerAbonos } from "@/lib/comisiones-abonos"
import { xlsxATexto } from "@/lib/leer-xlsx"

// .xlsx mínimo como el reporte de SAP: U_ANC_LOTES | U_ANC_CARDNAME | Suma de Pagado.
async function xlsxDePrueba(): Promise<ArrayBuffer> {
  const zip = new JSZip()
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Hoja1" sheetId="1" r:id="rId1"/></sheets></workbook>`
  )
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
  )
  zip.file(
    "xl/sharedStrings.xml",
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>U_ANC_LOTES</t></si><si><t>U_ANC_CARDNAME</t></si><si><t>Suma de Pagado</t></si><si><t>BC-43A</t></si><si><t>GRANDA GARCIA JONATAN ALCIZAR</t></si><si><t>ED-021_1</t></si><si><r><t>SANTOS MASACHE </t></r><r><t>IVIS IRLANDA</t></r></si></sst>`
  )
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><v>21599.5</v></c></row>
<row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3" t="s"><v>6</v></c><c r="C3"><v>27075</v></c></row>
</sheetData></worksheet>`
  )
  return zip.generateAsync({ type: "arraybuffer" })
}

describe("xlsxATexto + leerAbonos", () => {
  it("lee el Excel de SAP con sus encabezados", async () => {
    const texto = await xlsxATexto(await xlsxDePrueba())
    const lectura = leerAbonos(texto)
    expect(lectura.sinEncabezado).toBe(false)
    expect(lectura.descartadas).toEqual([])
    expect(lectura.filas).toEqual([
      { lote: "BC-43A", cliente: "GRANDA GARCIA JONATAN ALCIZAR", valor: 21599.5 },
      { lote: "ED-021_1", cliente: "SANTOS MASACHE IVIS IRLANDA", valor: 27075 },
    ])
  })
})
