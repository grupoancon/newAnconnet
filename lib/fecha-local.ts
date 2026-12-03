// Fecha (YYYY-MM-DD) en la hora local del navegador. El backend manda los DATETIME
// como ISO en UTC ("2026-12-01T04:45:26.000Z" para una venta del 30-11 a las 23:45 en
// Ecuador), así que cortar el texto con slice(0, 10) corre al día siguiente las ventas
// hechas después de las 19:00. Un valor que ya es solo fecha se deja tal cual.
export function fechaLocal(valor: string | null | undefined): string {
  if (!valor) return ""
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return valor.slice(0, 10)
  const mes = String(fecha.getMonth() + 1).padStart(2, "0")
  const dia = String(fecha.getDate()).padStart(2, "0")
  return `${fecha.getFullYear()}-${mes}-${dia}`
}
