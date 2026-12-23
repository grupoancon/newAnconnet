// Tipos de los reportes de liquidación de comisiones (copiados de la intranet vieja,
// anconnet/types/comisiones.ts).

export type TipoAjusteAsesor = "ADICIONAL" | "DESCUENTO"

export interface AjustePeriodoLinea {
  cuota_id: number;
  ajuste_id: number;
  asesor_nombre: string;
  asesor_key: string;
  empresa: string | null;
  tipo: TipoAjusteAsesor;
  motivo: string | null;
  num_cuotas: number;
  numero_cuota: number;
  monto_cuota: number;
  monto_signed: number;
  etiqueta_cuota: string;
}
