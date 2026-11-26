"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireFinance } from "@/lib/finance/data";
import { normalizeImportRow, type UnitImportRow } from "@/lib/finance/import";
import { UNIT_EXPENSE_CATEGORIES } from "@/lib/finance/labels";
import { createClient } from "@/lib/supabase/server";

type Result<T = unknown> = ({ ok: true } & T) | { ok: false; message: string };

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const optYmd = ymd.nullable().optional().or(z.literal("").transform(() => null));
const money = z.coerce.number().nonnegative("Importe inválido");
const optMoney = z
  .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().nonnegative("Importe inválido")])
  .transform((v) => (v === "" || v == null ? null : Number(v)));
const optText = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : null));
const currency = z.enum(["ARS", "USD"]);

function revalidateFinance() {
  revalidatePath("/admin/finanzas", "layout");
}

function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Datos inválidos";
}

// ---------------------------------------------------------------- Unidades --
const unitSchema = z
  .object({
    branch_id: z.string().uuid("Elegí una sucursal"),
    condition: z.enum(["new", "used"]),
    origin: z.enum(["purchase", "trade_in", "consignment"]),
    status: z.enum(["preparing", "available", "reserved", "sold", "returned"]),
    brand: z.string().trim().min(1, "Falta la marca"),
    model: z.string().trim().min(1, "Falta el modelo"),
    version: optText,
    year: z
      .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(1950).max(2100)])
      .transform((v) => (v === "" || v == null ? null : Number(v))),
    km: z
      .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0)])
      .transform((v) => (v === "" || v == null ? null : Number(v))),
    plate: optText,
    color: optText,
    notes: optText,
    currency,
    entry_date: ymd,
    purchase_price: optMoney,
    list_price: optMoney,
    consignor_name: optText,
    consignor_phone: optText,
    consignor_price: optMoney,
    commission_type: z.enum(["percent", "fixed"]).nullable().optional(),
    commission_value: optMoney,
    sold_at: optYmd,
    sale_price: optMoney,
    paperwork_income: optMoney,
    paperwork_currency: currency.default("ARS"),
  })
  .superRefine((d, ctx) => {
    if (d.origin === "consignment") {
      if (!d.commission_type || d.commission_value == null) {
        ctx.addIssue({ code: "custom", message: "Cargá la comisión pactada (% o monto fijo)" });
      }
    }
    if (d.status === "sold" && (!d.sold_at || d.sale_price == null)) {
      ctx.addIssue({ code: "custom", message: "Para marcarla vendida falta la fecha y el precio de venta" });
    }
    if (d.commission_type === "percent" && (d.commission_value ?? 0) > 100) {
      ctx.addIssue({ code: "custom", message: "La comisión no puede superar el 100%" });
    }
  });

export type UnitInput = z.input<typeof unitSchema>;

function unitRow(d: z.output<typeof unitSchema>) {
  const consignment = d.origin === "consignment";
  const sold = d.status === "sold";
  return {
    ...d,
    purchase_price: consignment ? null : d.purchase_price,
    consignor_name: consignment ? d.consignor_name : null,
    consignor_phone: consignment ? d.consignor_phone : null,
    consignor_price: consignment ? d.consignor_price : null,
    commission_type: consignment ? (d.commission_type ?? null) : null,
    commission_value: consignment ? d.commission_value : null,
    sold_at: sold ? d.sold_at : null,
    sale_price: sold ? d.sale_price : null,
    paperwork_income: sold ? d.paperwork_income : null,
  };
}

export async function saveUnit(
  input: UnitInput,
  id?: string,
): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = unitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  if (!ctx.branches.some((b) => b.id === parsed.data.branch_id)) {
    return { ok: false, message: "No tenés acceso a esa sucursal" };
  }
  const supabase = await createClient();
  const row = unitRow(parsed.data);

  if (id) {
    const { error } = await supabase.from("stock_units").update(row).eq("id", id);
    if (error) return { ok: false, message: error.message };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("stock_units")
    .insert({ ...row, company_id: ctx.companyId, created_by: ctx.profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: error?.message ?? "Error inesperado" };
  revalidateFinance();
  return { ok: true, id: data.id };
}

const sellSchema = z.object({
  sold_at: ymd,
  sale_price: money,
  paperwork_income: optMoney,
  paperwork_currency: currency.default("ARS"),
});

export async function sellUnit(
  id: string,
  input: z.input<typeof sellSchema>,
): Promise<Result> {
  await requireFinance();
  const parsed = sellSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("stock_units")
    .update({ ...parsed.data, status: "sold" })
    .eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateFinance();
  return { ok: true };
}

export async function deleteUnit(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase.from("stock_units").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------------------------ Gastos --
const expenseSchema = z
  .object({
    kind: z.enum(["unit", "fixed", "variable"]),
    unit_id: z.string().uuid().nullable().optional(),
    branch_id: z.string().uuid().nullable().optional().or(z.literal("").transform(() => null)),
    category: z.string().trim().min(1, "Elegí una categoría"),
    description: optText,
    supplier_id: z.string().uuid().nullable().optional().or(z.literal("").transform(() => null)),
    amount: z.coerce.number().positive("El importe tiene que ser mayor a 0"),
    currency,
    usd_rate: optMoney,
    expense_date: ymd,
    due_date: optYmd,
    paid_at: optYmd,
    charged_to_owner: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "unit" && !d.unit_id) {
      ctx.addIssue({ code: "custom", message: "Falta la unidad" });
    }
    if (d.kind === "unit" && !(UNIT_EXPENSE_CATEGORIES as readonly string[]).includes(d.category)) {
      ctx.addIssue({ code: "custom", message: "Categoría inválida" });
    }
  });

export type ExpenseInput = z.input<typeof expenseSchema>;

export async function saveExpense(
  input: ExpenseInput,
  id?: string,
): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const d = parsed.data;
  const branchId = d.kind === "unit" ? null : (d.branch_id ?? null);
  if (!ctx.isAdmin && d.kind !== "unit" && !branchId) {
    return { ok: false, message: "Elegí la sucursal del gasto" };
  }
  if (branchId && !ctx.branches.some((b) => b.id === branchId)) {
    return { ok: false, message: "No tenés acceso a esa sucursal" };
  }
  const row = {
    kind: d.kind,
    unit_id: d.kind === "unit" ? d.unit_id! : null,
    branch_id: branchId,
    category: d.category,
    description: d.description,
    supplier_id: d.supplier_id ?? null,
    amount: d.amount,
    currency: d.currency,
    usd_rate: d.usd_rate,
    expense_date: d.expense_date,
    due_date: d.due_date ?? null,
    paid_at: d.paid_at ?? null,
    charged_to_owner: d.kind === "unit" ? d.charged_to_owner : false,
  };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("fin_expenses").update(row).eq("id", id);
    if (error) return { ok: false, message: error.message };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("fin_expenses")
    .insert({ ...row, company_id: ctx.companyId, created_by: ctx.profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: error?.message ?? "Error inesperado" };
  revalidateFinance();
  return { ok: true, id: data.id };
}

export async function setExpensePaid(id: string, paidAt: string | null): Promise<Result> {
  await requireFinance();
  if (paidAt && !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) return { ok: false, message: "Fecha inválida" };
  const supabase = await createClient();
  const { error } = await supabase.from("fin_expenses").update({ paid_at: paidAt }).eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateFinance();
  return { ok: true };
}

export async function deleteExpense(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase.from("fin_expenses").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateFinance();
  return { ok: true };
}

/**
 * Copia los gastos FIJOS de un mes al siguiente, como adeudados. Es lo que se
 * hace todos los meses con el alquiler y los sueldos; no se automatiza con un
 * cron porque los importes cambian (paritarias, ajustes) y conviene revisarlos.
 */
export async function copyFixedExpenses(
  fromMonth: string,
  toMonth: string,
): Promise<Result<{ copied: number }>> {
  const ctx = await requireFinance();
  if (!/^\d{4}-\d{2}$/.test(fromMonth) || !/^\d{4}-\d{2}$/.test(toMonth)) {
    return { ok: false, message: "Mes inválido" };
  }
  const supabase = await createClient();
  const end = (m: string) => {
    const [y, mo] = m.split("-").map(Number);
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return `${m}-${String(last).padStart(2, "0")}`;
  };
  const { data: src, error } = await supabase
    .from("fin_expenses")
    .select("branch_id, category, description, supplier_id, amount, currency, expense_date, due_date")
    .eq("company_id", ctx.companyId)
    .eq("kind", "fixed")
    .gte("expense_date", `${fromMonth}-01`)
    .lte("expense_date", end(fromMonth));
  if (error) return { ok: false, message: error.message };
  if (!src?.length) return { ok: false, message: "No hay gastos fijos en el mes de origen" };

  const shift = (d: string | null) => {
    if (!d) return null;
    const day = Math.min(Number(d.slice(8, 10)), Number(end(toMonth).slice(8, 10)));
    return `${toMonth}-${String(day).padStart(2, "0")}`;
  };
  const rows = src.map((e) => ({
    ...e,
    company_id: ctx.companyId,
    kind: "fixed",
    expense_date: shift(e.expense_date)!,
    due_date: shift(e.due_date),
    paid_at: null,
    created_by: ctx.profile.id,
  }));
  const { error: insErr } = await supabase.from("fin_expenses").insert(rows);
  if (insErr) return { ok: false, message: insErr.message };
  revalidateFinance();
  return { ok: true, copied: rows.length };
}

// ------------------------------------------------------------- Proveedores --
const supplierSchema = z.object({
  name: z.string().trim().min(1, "Falta el nombre"),
  category: z.enum(UNIT_EXPENSE_CATEGORIES),
  phone: optText,
  tax_id: optText,
  notes: optText,
  active: z.boolean().default(true),
});

export type SupplierInput = z.input<typeof supplierSchema>;

export async function saveSupplier(
  input: SupplierInput,
  id?: string,
): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const dup = (msg?: string) =>
    msg?.includes("fin_suppliers_company_name_uq") ? "Ya hay un proveedor con ese nombre" : msg;
  if (id) {
    const { error } = await supabase.from("fin_suppliers").update(parsed.data).eq("id", id);
    if (error) return { ok: false, message: dup(error.message)! };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("fin_suppliers")
    .insert({ ...parsed.data, company_id: ctx.companyId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dup(error?.message) ?? "Error inesperado" };
  revalidateFinance();
  return { ok: true, id: data.id };
}

export async function deleteSupplier(id: string): Promise<Result<{ archived: boolean }>> {
  await requireFinance();
  const supabase = await createClient();
  const { count } = await supabase
    .from("fin_expenses")
    .select("id", { count: "exact", head: true })
    .eq("supplier_id", id);
  // Con gastos cargados se archiva: borrarlo dejaría esos gastos sin proveedor
  // y el "cuánto le pagué a X" dejaría de cerrar.
  if ((count ?? 0) > 0) {
    const { error } = await supabase.from("fin_suppliers").update({ active: false }).eq("id", id);
    if (error) return { ok: false, message: error.message };
    revalidateFinance();
    return { ok: true, archived: true };
  }
  const { error } = await supabase.from("fin_suppliers").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateFinance();
  return { ok: true, archived: false };
}

// --------------------------------------------------------------- Importar --


export async function importUnits(
  rows: UnitImportRow[],
  defaultBranchId: string,
): Promise<Result<{ inserted: number; failed: { row: number; message: string }[] }>> {
  const ctx = await requireFinance();
  if (!rows.length) return { ok: false, message: "No hay filas para importar" };
  if (rows.length > 3000) return { ok: false, message: "Máximo 3000 filas por archivo" };
  if (!ctx.branches.some((b) => b.id === defaultBranchId)) {
    return { ok: false, message: "Elegí una sucursal válida" };
  }

  const failed: { row: number; message: string }[] = [];
  const units: Record<string, unknown>[] = [];
  const repairs: { idx: number; amount: number }[] = [];

  rows.forEach((raw, i) => {
    const r = normalizeImportRow(raw, ctx.branches, defaultBranchId);
    if (!r.ok) {
      failed.push({ row: i + 2, message: r.message });
      return;
    }
    const parsed = unitSchema.safeParse(r.unit);
    if (!parsed.success) {
      failed.push({ row: i + 2, message: firstIssue(parsed.error) });
      return;
    }
    if (r.repairs) repairs.push({ idx: units.length, amount: r.repairs });
    units.push({ ...unitRow(parsed.data), company_id: ctx.companyId, created_by: ctx.profile.id });
  });

  if (!units.length) return { ok: true, inserted: 0, failed };

  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_units").insert(units as never).select("id, entry_date, currency");
  if (error || !data) return { ok: false, message: error?.message ?? "Error inesperado" };

  // Reparaciones ya hechas: entran como un gasto "otros" pagado, para que el
  // margen de lo importado cierre sin cargar gasto por gasto.
  if (repairs.length) {
    const rowsEx = repairs.map(({ idx, amount }) => ({
      company_id: ctx.companyId,
      unit_id: data[idx].id,
      kind: "unit",
      category: "otros",
      description: "Reparaciones (importado)",
      amount,
      currency: data[idx].currency,
      expense_date: data[idx].entry_date,
      paid_at: data[idx].entry_date,
      created_by: ctx.profile.id,
    }));
    await supabase.from("fin_expenses").insert(rowsEx);
  }

  revalidateFinance();
  return { ok: true, inserted: data.length, failed };
}
