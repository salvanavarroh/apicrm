import type { DueSource, DueStatus, MovementCategory, UnitOrigin, UnitStatus } from "./calc";

export const ORIGIN_LABEL: Record<UnitOrigin, string> = {
  purchase: "Compra",
  trade_in: "Toma en parte de pago",
  consignment: "Consignación",
};

/** Tenencia, como la nombra la spec: propio o consignado. */
export const HOLDING_LABEL = { own: "Propio", consignment: "Consignado" } as const;

export const STATUS_LABEL: Record<UnitStatus, string> = {
  preparing: "En revisión / preparación",
  available: "Disponible",
  reserved: "Reservada",
  sold: "Vendida",
  delivered: "Entregada",
  returned: "Devuelta al dueño",
  written_off: "Dada de baja",
};

export const STATUS_SHORT: Record<UnitStatus, string> = {
  preparing: "En revisión",
  available: "Disponible",
  reserved: "Reservada",
  sold: "Vendida",
  delivered: "Entregada",
  returned: "Devuelta",
  written_off: "De baja",
};

export const CONDITION_LABEL = { new: "0km", used: "Usado" } as const;

export const FUEL_LABEL = {
  nafta: "Nafta",
  diesel: "Diésel",
  gnc: "GNC",
  hibrido: "Híbrido",
  electrico: "Eléctrico",
} as const;

/** Gastos de una unidad (spec §2: "Gastos vinculados a cada unidad"). */
export const UNIT_EXPENSE_CATEGORIES = [
  "mecanico",
  "chapista",
  "reparacion",
  "aceite",
  "neumaticos",
  "detail",
  "traslado",
  "multas",
  "gestoria",
  "otros",
] as const;
export type UnitExpenseCategory = (typeof UNIT_EXPENSE_CATEGORIES)[number];

/** Rubros de proveedor (spec §5: rubros iniciales). */
export const SUPPLIER_CATEGORIES = [
  "chapista",
  "mecanico",
  "detail",
  "neumaticos",
  "gestoria",
  "otros",
] as const;
export type SupplierCategory = (typeof SUPPLIER_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<string, string> = {
  chapista: "Chapista",
  mecanico: "Mecánico",
  reparacion: "Reparación general",
  aceite: "Aceite / service",
  detail: "Detailing / lavado",
  neumaticos: "Neumáticos",
  traslado: "Traslado",
  multas: "Multas",
  gestoria: "Gestoría",
  otros: "Otros",
};

export function categoryLabel(c: string): string {
  return CATEGORY_LABEL[c] ?? c.charAt(0).toUpperCase() + c.slice(1);
}

/** Sugerencias para gastos generales; el campo es libre. */
export const GENERAL_CATEGORY_SUGGESTIONS = {
  fixed: ["Alquiler", "Sueldos", "Cargas sociales", "Servicios", "Seguros", "Contador", "Sistemas"],
  variable: ["Reparaciones", "Traslados", "Comisiones", "Publicidad", "Combustible", "Mantenimiento", "Librería", "Otros"],
} as const;

export const KIND_LABEL = { unit: "De unidad", fixed: "Fijo", variable: "Variable" } as const;

export const FREQUENCY_LABEL = {
  once: "Única vez",
  monthly: "Mensual",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  yearly: "Anual",
} as const;

export const MOVEMENT_CATEGORY_LABEL: Record<MovementCategory, string> = {
  sale: "Cobro de venta",
  deposit: "Seña",
  installment: "Cuota",
  paperwork: "Gestoría",
  commission: "Comisión",
  purchase: "Compra de unidad",
  expense: "Gasto / proveedor",
  consignor: "Liquidación a consignante",
  loan: "Crédito",
  capital: "Aporte de socios",
  withdrawal: "Retiro de socios",
  transfer: "Transferencia entre cajas",
  exchange: "Cambio de moneda",
  adjustment: "Ajuste",
  other: "Otro",
};

/** Etiqueta de la línea según el lado (un crédito entra o sale). */
export function movementLineLabel(c: MovementCategory, side: "in" | "out"): string {
  if (c === "loan") return side === "in" ? "Créditos: recibidos y cuotas cobradas" : "Créditos: cuotas pagadas y otorgados";
  if (c === "adjustment") return side === "in" ? "Ajustes (+)" : "Ajustes (−)";
  if (c === "other") return side === "in" ? "Otros ingresos" : "Otros egresos";
  if (c === "exchange") return side === "in" ? "Cambio de moneda (compra)" : "Cambio de moneda (venta)";
  if (c === "transfer") return side === "in" ? "Transferencias recibidas" : "Transferencias enviadas";
  return MOVEMENT_CATEGORY_LABEL[c];
}

/** Categorías que se cargan a mano en "Nuevo movimiento" (el resto nace de un cobro o pago). */
export const MANUAL_IN: MovementCategory[] = ["capital", "commission", "loan", "adjustment", "other"];
export const MANUAL_OUT: MovementCategory[] = ["expense", "withdrawal", "loan", "adjustment", "other"];

export const METHOD_LABEL = {
  cash: "Efectivo",
  transfer: "Transferencia",
  check: "Cheque / eCheq",
  card: "Tarjeta",
  trade_in: "Permuta (usado)",
  other: "Otro",
} as const;

export const ACCOUNT_KIND_LABEL = { cash: "Caja (efectivo)", bank: "Cuenta bancaria", other: "Otra" } as const;

export const DUE_SOURCE_LABEL: Record<DueSource | "expense", string> = {
  deposit: "Seña",
  sale: "Cobro de venta",
  paperwork: "Gestoría",
  commission: "Comisión de consignación",
  purchase: "Compra de unidad",
  consignor: "Liquidación a consignante",
  loan: "Cuota de crédito",
  other: "Otro",
  expense: "Gasto",
};

export const DUE_STATUS_LABEL: Record<DueStatus, string> = {
  pending: "Pendiente",
  partial: "Parcial",
  paid: "Pagado",
  overdue: "Vencido",
  cancelled: "Anulado",
};

export const COLLECTION_LABEL = {
  none: "—",
  unplanned: "Sin plan de cobro",
  pending: "Pendiente",
  partial: "Cobro parcial",
  overdue: "Vencido",
  paid: "Cobrado",
} as const;

export const PAYMENT_METHOD_LABEL = {
  contado: "Contado",
  financiado: "Financiado",
  mixto: "Mixto",
} as const;

export const FUEL_LEVEL = ["reserva", "1/4", "1/2", "3/4", "lleno"] as const;
export const GENERAL_STATE_LABEL = {
  excelente: "Excelente",
  bueno: "Bueno",
  regular: "Regular",
  malo: "Malo",
} as const;

export const DEFECT_AREA_LABEL = {
  exterior: "Exterior",
  interior: "Interior",
  mecanica: "Mecánica",
  neumaticos: "Neumáticos",
  documentacion: "Documentación",
  otro: "Otro",
} as const;

export const PRIORITY_LABEL = { low: "Baja", medium: "Media", high: "Alta" } as const;

export const DEFECT_STATUS_LABEL = {
  open: "Pendiente",
  in_progress: "En reparación",
  done: "Resuelto",
  discarded: "Descartado",
} as const;

export const DOC_TYPE_LABEL = {
  cedula: "Cédula",
  titulo: "Título",
  vtv: "VTV",
  informe: "Informe de dominio",
  seguro: "Seguro",
  boleto: "Boleto / contrato",
  factura: "Factura",
  recibo: "Recibo",
  otro: "Otro",
} as const;

/** Documentos que por defecto son sólo para administradores. */
export const RESTRICTED_DOC_TYPES = ["cedula", "titulo", "boleto"] as const;

/** Nombre legible de un campo de la ficha, para el historial. */
export const FIELD_LABEL: Record<string, string> = {
  branch_id: "Sucursal",
  condition: "0km / usado",
  origin: "Origen",
  status: "Estado",
  brand: "Marca",
  model: "Modelo",
  version: "Versión",
  year: "Año",
  km: "Kilometraje",
  plate: "Dominio",
  color: "Color",
  notes: "Notas internas",
  description: "Descripción",
  currency: "Moneda",
  entry_date: "Fecha de ingreso",
  purchase_price: "Valor de compra",
  purchased_from: "Comprado a",
  list_price: "Precio de lista",
  consignor_name: "Consignante",
  consignor_phone: "Teléfono consignante",
  consignor_price: "Pretende el dueño",
  commission_type: "Tipo de comisión",
  commission_value: "Comisión",
  consignment_terms: "Condiciones de consignación",
  consignment_until: "Vigencia de consignación",
  sold_at: "Fecha de venta",
  sale_price: "Precio de venta",
  paperwork_income: "Gestoría cobrada",
  paperwork_currency: "Moneda gestoría",
  vin: "Chasis / VIN",
  engine_number: "Número de motor",
  internal_code: "Código interno",
  location: "Ubicación física",
  fuel: "Combustible",
  responsible_id: "Responsable",
  delivered_at: "Fecha de entrega",
  written_off_reason: "Motivo de baja",
  buyer_name: "Comprador",
  buyer_doc: "Documento comprador",
  buyer_phone: "Teléfono comprador",
  seller_id: "Vendedor",
  payment_method: "Forma de pago",
  sale_notes: "Notas de la venta",
  sale_collected_by: "Quién cobra la venta",
  consignor_payout_override: "Liquidación pactada al dueño",
  lead_id: "Lead comprador",
  amount: "Importe",
  category: "Categoría",
  supplier_id: "Proveedor",
  expense_date: "Fecha",
  due_date: "Vencimiento",
  charged_to_owner: "A cargo del dueño",
  usd_rate: "Cotización",
  kind: "Tipo",
  frequency: "Frecuencia",
  reconciled_at: "Conciliado",
  cash_date: "Fecha de cobro/pago",
  op_date: "Fecha de operación",
  concept: "Concepto",
  counterparty: "Contraparte",
  cancelled_at: "Anulado",
  title: "Título",
  restricted: "Sólo administradores",
  is_cover: "Foto principal",
  general_state: "Estado general",
  fuel_level: "Combustible",
  exterior: "Exterior",
  interior: "Interior",
  mechanical: "Mecánica",
  tires: "Neumáticos",
  priority: "Prioridad",
  area: "Área",
  name: "Nombre",
  active: "Activo",
  locked_until: "Cerrada hasta",
};

export const AUDIT_TABLE_LABEL: Record<string, string> = {
  stock_units: "Ficha",
  fin_expenses: "Gasto",
  fin_files: "Archivo",
  unit_inspections: "Inspección",
  unit_defects: "Defecto",
  fin_movements: "Movimiento de caja",
  fin_dues: "Cobro / pago",
  fin_loans: "Crédito",
  fin_accounts: "Caja",
  fin_suppliers: "Proveedor",
};
