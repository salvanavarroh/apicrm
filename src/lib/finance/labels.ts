import type { CashflowLine, UnitOrigin, UnitStatus } from "./calc";

export const ORIGIN_LABEL: Record<UnitOrigin, string> = {
  purchase: "Compra",
  trade_in: "Toma en parte de pago",
  consignment: "Consignación",
};

export const STATUS_LABEL: Record<UnitStatus, string> = {
  preparing: "En preparación",
  available: "Disponible",
  reserved: "Reservada",
  sold: "Vendida",
  returned: "Devuelta al dueño",
};

export const CONDITION_LABEL = { new: "0km", used: "Usado" } as const;

export const UNIT_EXPENSE_CATEGORIES = [
  "chapista",
  "mecanico",
  "detail",
  "neumaticos",
  "gestoria",
  "otros",
] as const;
export type UnitExpenseCategory = (typeof UNIT_EXPENSE_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<string, string> = {
  chapista: "Chapista",
  mecanico: "Mecánico",
  detail: "Detail",
  neumaticos: "Neumáticos",
  gestoria: "Gestoría",
  otros: "Otros",
};

export function categoryLabel(c: string): string {
  return CATEGORY_LABEL[c] ?? c.charAt(0).toUpperCase() + c.slice(1);
}

/** Sugerencias para gastos generales; el campo es libre. */
export const GENERAL_CATEGORY_SUGGESTIONS = {
  fixed: ["Alquiler", "Sueldos", "Cargas sociales", "Servicios", "Seguros", "Contador", "Sistemas"],
  variable: ["Publicidad", "Comisiones", "Combustible", "Fletes", "Mantenimiento", "Librería", "Otros"],
} as const;

export const KIND_LABEL = { unit: "De unidad", fixed: "Fijo", variable: "Variable" } as const;

export const CASHFLOW_LABEL: Record<CashflowLine, string> = {
  sales: "Venta de stock propio",
  commissions: "Comisiones de consignación",
  paperwork: "Gestoría cobrada",
  recoveries: "Recupero de gastos (consignación)",
  purchases: "Compra de unidades",
  unitExpenses: "Gastos de unidades",
  fixed: "Gastos fijos",
  variable: "Gastos variables",
};
