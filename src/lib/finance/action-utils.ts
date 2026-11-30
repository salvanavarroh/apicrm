// Utilidades compartidas por las server actions de Finanzas (no es "use server").
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; message: string };

export const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
// Opcionales: un campo ausente, vacío o null es null. (Con `.optional().or()`
// zod 4 exige la clave: la importación de Excel no la manda y fallaba.)
export const optYmd = z
  .union([ymd, z.literal(""), z.null()])
  .optional()
  .transform((v) => v || null);
export const money = z.coerce.number().nonnegative("Importe inválido");
export const positive = z.coerce.number().positive("El importe tiene que ser mayor a 0");
export const optMoney = z
  .union([z.literal(""), z.null(), z.coerce.number().nonnegative("Importe inválido")])
  .optional()
  .transform((v) => (v === "" || v == null ? null : Number(v)));
export const optText = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : null));
export const optUuid = z
  .union([z.string().uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => v || null);

/** Enum opcional: ausente, vacío o null → null. */
export function optEnum<T extends [string, ...string[]]>(values: T) {
  return z
    .union([z.enum(values), z.literal(""), z.null()])
    .optional()
    .transform((v) => (v || null) as T[number] | null);
}
export const currency = z.enum(["ARS", "USD"]);
export const method = z.enum(["cash", "transfer", "check", "card", "other"]);

export function revalidateFinance() {
  revalidatePath("/admin/finanzas", "layout");
  // El modo Usados del Inicio muestra los mismos números.
  revalidatePath("/admin");
  revalidatePath("/manager");
}

export function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Datos inválidos";
}

/** Mensaje legible de un error de Postgres/PostgREST. */
export function dbMessage(err: { message?: string; code?: string } | null | undefined): string {
  const m = err?.message ?? "Error inesperado";
  if (m.includes("stock_units_internal_code_uq")) return "Ya hay una unidad con ese código interno";
  if (m.includes("fin_accounts_name_uq")) return "Ya hay una caja con ese nombre";
  if (m.includes("fin_checklist_items_uq")) return "Ese ítem ya está en la lista";
  if (m.includes("fin_suppliers_company_name_uq")) return "Ya hay un proveedor con ese nombre";
  if (m.includes("fin_rates_company_id_rate_date_key")) return "Ya hay una cotización para esa fecha";
  if (m.includes("violates row-level security")) return "No tenés permiso para hacer eso";
  if (m.includes("fin_movements_reverses_id_key")) return "Ese movimiento ya está revertido";
  if (m.includes("violates foreign key constraint") && m.includes("fin_movements"))
    return "Tiene movimientos de caja asociados: revertilos primero";
  return m;
}
