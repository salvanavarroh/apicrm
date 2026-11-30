"use server";

import { z } from "zod";

import {
  currency,
  dbMessage,
  firstIssue,
  method,
  optEnum,
  optMoney,
  optText,
  optUuid,
  optYmd,
  revalidateFinance,
  ymd,
  type Result,
} from "@/lib/finance/action-utils";
import { requireFinance } from "@/lib/finance/data";
import { normalizeImportRow, type UnitImportRow } from "@/lib/finance/import";
import { SUPPLIER_CATEGORIES, UNIT_EXPENSE_CATEGORIES } from "@/lib/finance/labels";
import { createClient } from "@/lib/supabase/server";

// ---------------------------------------------------------------- Unidades --
const optInt = (min: number, max: number) =>
  z
    .union([z.literal(""), z.null(), z.coerce.number().int().min(min).max(max)])
    .optional()
    .transform((v) => (v === "" || v == null ? null : Number(v)));

const unitSchema = z
  .object({
    branch_id: z.string().uuid("Elegí una sucursal"),
    condition: z.enum(["new", "used"]),
    origin: z.enum(["purchase", "trade_in", "consignment"]),
    status: z.enum(["preparing", "available", "reserved", "sold", "delivered", "returned", "written_off"]),
    brand: z.string().trim().min(1, "Falta la marca"),
    model: z.string().trim().min(1, "Falta el modelo"),
    version: optText,
    year: optInt(1950, 2100),
    km: optInt(0, 2_000_000),
    plate: optText.transform((v) => (v ? v.toUpperCase().replace(/\s+/g, "") : null)),
    color: optText,
    notes: optText,
    description: optText,
    vin: optText.transform((v) => (v ? v.toUpperCase() : null)),
    engine_number: optText.transform((v) => (v ? v.toUpperCase() : null)),
    internal_code: optText,
    location: optText,
    fuel: optEnum(["nafta", "diesel", "gnc", "hibrido", "electrico"]),
    responsible_id: optUuid,
    currency,
    entry_date: ymd,
    purchase_price: optMoney,
    purchased_from: optText,
    list_price: optMoney,
    consignor_name: optText,
    consignor_phone: optText,
    consignor_price: optMoney,
    commission_type: optEnum(["percent", "fixed"]),
    commission_value: optMoney,
    consignment_terms: optText,
    consignment_until: optYmd,
    written_off_reason: optText,
    // Venta: sólo se edita acá en una unidad ya vendida (Admin, con motivo).
    // Para vender se usa "Registrar venta".
    sold_at: optYmd,
    sale_price: optMoney,
    delivered_at: optYmd,
    paperwork_income: optMoney,
    paperwork_currency: currency.default("ARS"),
    buyer_name: optText,
    buyer_doc: optText,
    buyer_phone: optText,
    seller_id: optUuid,
    payment_method: optEnum(["contado", "financiado", "mixto"]),
    sale_notes: optText,
    sale_collected_by: z.enum(["agency", "owner"]).default("agency"),
    consignor_payout_override: optMoney,
  })
  .superRefine((d, ctx) => {
    if (d.origin === "consignment" && (!d.commission_type || d.commission_value == null)) {
      ctx.addIssue({ code: "custom", message: "Cargá la comisión pactada (% o monto fijo)" });
    }
    if (d.commission_type === "percent" && (d.commission_value ?? 0) > 100) {
      ctx.addIssue({ code: "custom", message: "La comisión no puede superar el 100%" });
    }
    if (d.origin === "purchase" && d.purchase_price == null) {
      ctx.addIssue({ code: "custom", message: "Falta el valor de compra" });
    }
    if ((d.status === "sold" || d.status === "delivered") && (!d.sold_at || d.sale_price == null)) {
      ctx.addIssue({ code: "custom", message: "Una unidad vendida necesita fecha y precio de venta" });
    }
    if (d.status === "delivered" && !d.delivered_at) {
      ctx.addIssue({ code: "custom", message: "Falta la fecha de entrega" });
    }
    if (d.status === "written_off" && !d.written_off_reason) {
      ctx.addIssue({ code: "custom", message: "Indicá el motivo de la baja" });
    }
    if (d.status === "returned" && d.origin !== "consignment") {
      ctx.addIssue({ code: "custom", message: "Sólo una consignación se devuelve al dueño" });
    }
  });

export type UnitInput = z.input<typeof unitSchema>;

function unitRow(d: z.output<typeof unitSchema>) {
  const consignment = d.origin === "consignment";
  const sold = d.status === "sold" || d.status === "delivered";
  return {
    ...d,
    purchase_price: consignment ? null : d.purchase_price,
    purchased_from: consignment ? null : d.purchased_from,
    consignor_name: consignment ? d.consignor_name : null,
    consignor_phone: consignment ? d.consignor_phone : null,
    consignor_price: consignment ? d.consignor_price : null,
    commission_type: consignment ? (d.commission_type ?? null) : null,
    commission_value: consignment ? d.commission_value : null,
    consignment_terms: consignment ? d.consignment_terms : null,
    consignment_until: consignment ? d.consignment_until : null,
    sale_collected_by: consignment ? d.sale_collected_by : "agency",
    consignor_payout_override: consignment && sold ? d.consignor_payout_override : null,
    written_off_reason: d.status === "written_off" ? d.written_off_reason : null,
    sold_at: sold ? d.sold_at : null,
    sale_price: sold ? d.sale_price : null,
    delivered_at: d.status === "delivered" ? d.delivered_at : null,
    paperwork_income: sold ? d.paperwork_income : null,
    buyer_name: sold ? d.buyer_name : d.status === "reserved" ? d.buyer_name : null,
    buyer_doc: sold ? d.buyer_doc : null,
    buyer_phone: sold ? d.buyer_phone : null,
    seller_id: sold ? d.seller_id : null,
    payment_method: sold ? d.payment_method : null,
    sale_notes: sold ? d.sale_notes : null,
  };
}

const purchasePaymentSchema = z
  .object({
    // paid = se paga ahora desde una caja; owed = queda a pagar; outside = ya
    // estaba pagada antes de usar el sistema (no mueve caja).
    mode: z.enum(["paid", "owed", "outside"]),
    account_id: optUuid,
    method: method.default("transfer"),
    date: optYmd,
    due_date: optYmd,
  })
  .nullable()
  .optional();

export async function saveUnit(
  input: UnitInput,
  id?: string,
  extra?: { reason?: string | null; purchasePayment?: z.input<typeof purchasePaymentSchema> },
): Promise<Result<{ id: string; warning?: string }>> {
  const ctx = await requireFinance();
  const parsed = unitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  if (!ctx.branches.some((b) => b.id === parsed.data.branch_id)) {
    return { ok: false, message: "No tenés acceso a esa sucursal" };
  }
  const supabase = await createClient();
  const row = unitRow(parsed.data);
  const sold = row.status === "sold" || row.status === "delivered";

  if (id) {
    const { data: cur } = await supabase.from("stock_units").select("status").eq("id", id).single();
    if (!cur) return { ok: false, message: "Unidad no encontrada" };
    const wasSold = cur.status === "sold" || cur.status === "delivered";
    if (sold && !wasSold) {
      return { ok: false, message: "Para vender la unidad usá \"Registrar venta\": ahí se carga el cobro" };
    }
    if (!sold && wasSold) {
      return { ok: false, message: "Para deshacer la venta usá \"Deshacer venta\" en la ficha" };
    }
    const { error } = await supabase
      .from("stock_units")
      .update({ ...row, edit_reason: extra?.reason?.trim() || null })
      .eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true, id };
  }

  if (sold) {
    return { ok: false, message: "Cargá la unidad y después registrá la venta desde su ficha" };
  }
  const { data, error } = await supabase
    .from("stock_units")
    .insert({ ...row, company_id: ctx.companyId, created_by: ctx.profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };

  // Pago de la compra: la deuda la crea la base; acá se paga o se le pone
  // vencimiento.
  let warning: string | undefined;
  const pp = purchasePaymentSchema.safeParse(extra?.purchasePayment);
  if (row.origin === "purchase" && (row.purchase_price ?? 0) > 0 && pp.success && pp.data) {
    const { data: due } = await supabase
      .from("fin_dues")
      .select("id, amount, currency")
      .eq("unit_id", data.id)
      .eq("source", "purchase")
      .is("cancelled_at", null)
      .maybeSingle();
    if (due && pp.data.mode === "paid" && pp.data.account_id) {
      const date = pp.data.date ?? row.entry_date;
      const { error: mErr } = await supabase.from("fin_movements").insert({
        company_id: ctx.companyId,
        account_id: pp.data.account_id,
        direction: "out",
        amount: Number(due.amount),
        currency: due.currency,
        op_date: row.entry_date,
        cash_date: date,
        category: "purchase",
        method: pp.data.method,
        concept: `Compra ${row.brand} ${row.model}${row.plate ? ` ${row.plate}` : ""}`,
        counterparty: row.purchased_from,
        due_id: due.id,
        created_by: ctx.profile.id,
      });
      if (mErr) warning = `La unidad se cargó, pero el pago de la compra no: ${dbMessage(mErr)}`;
    } else if (due && pp.data.mode === "owed" && pp.data.due_date) {
      await supabase.from("fin_dues").update({ due_date: pp.data.due_date }).eq("id", due.id);
    } else if (due && pp.data.mode === "outside") {
      await supabase
        .from("fin_dues")
        .update({ settled_outside_at: pp.data.date ?? row.entry_date, edit_reason: "Pagada antes de usar el sistema" })
        .eq("id", due.id);
    }
  }

  revalidateFinance();
  return { ok: true, id: data.id, warning };
}

export async function deleteUnit(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase.from("stock_units").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/** Cambio rápido de estado en stock (en revisión ↔ disponible ↔ reservada). */
export async function setUnitStatus(
  id: string,
  status: "preparing" | "available" | "reserved",
): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("stock_units").select("status").eq("id", id).single();
  if (!cur) return { ok: false, message: "Unidad no encontrada" };
  if (!["preparing", "available", "reserved"].includes(cur.status)) {
    return { ok: false, message: "La unidad no está en stock" };
  }
  const { error } = await supabase.from("stock_units").update({ status }).eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/** Entregar una unidad vendida (Gerente o Admin). */
export async function deliverUnit(id: string, deliveredAt: string): Promise<Result> {
  await requireFinance();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveredAt)) return { ok: false, message: "Fecha inválida" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("stock_units")
    .update({ status: "delivered", delivered_at: deliveredAt })
    .eq("id", id)
    .eq("status", "sold");
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/** Dar de baja (siniestro, robo, devolución a fábrica…) o devolver al dueño. */
export async function closeUnit(
  id: string,
  status: "written_off" | "returned",
  reason: string,
): Promise<Result> {
  await requireFinance();
  if (!reason.trim()) return { ok: false, message: "Indicá el motivo" };
  const supabase = await createClient();
  const { data: cur } = await supabase.from("stock_units").select("status, origin").eq("id", id).single();
  if (!cur) return { ok: false, message: "Unidad no encontrada" };
  if (!["preparing", "available", "reserved"].includes(cur.status)) {
    return { ok: false, message: "Sólo se da de baja una unidad en stock" };
  }
  if (status === "returned" && cur.origin !== "consignment") {
    return { ok: false, message: "Sólo una consignación se devuelve al dueño" };
  }
  const { error } = await supabase
    .from("stock_units")
    .update({
      status,
      written_off_reason: status === "written_off" ? reason.trim() : null,
      edit_reason: reason.trim(),
    })
    .eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/** Volver a stock una unidad dada de baja o devuelta (Admin). */
export async function reopenUnit(id: string, reason: string): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador" };
  if (!reason.trim()) return { ok: false, message: "Indicá el motivo" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("stock_units")
    .update({ status: "available", written_off_reason: null, edit_reason: reason.trim() })
    .eq("id", id)
    .in("status", ["written_off", "returned"]);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------------------------ Gastos --
const expenseSchema = z
  .object({
    kind: z.enum(["unit", "fixed", "variable"]),
    unit_id: z.string().uuid().nullable().optional(),
    branch_id: optUuid,
    category: z.string().trim().min(1, "Elegí una categoría"),
    description: optText,
    supplier_id: optUuid,
    amount: z.coerce.number().positive("El importe tiene que ser mayor a 0"),
    currency,
    usd_rate: optMoney,
    expense_date: ymd,
    due_date: optYmd,
    charged_to_owner: z.boolean().default(false),
    frequency: optEnum(["once", "monthly", "bimonthly", "quarterly", "yearly"]),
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

const payNowSchema = z
  .object({ account_id: z.string().uuid("Elegí la caja"), method: method.default("cash"), date: ymd })
  .nullable()
  .optional();

export async function saveExpense(
  input: ExpenseInput,
  id?: string,
  extra?: { reason?: string | null; payNow?: z.input<typeof payNowSchema> },
): Promise<Result<{ id: string; warning?: string }>> {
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
    charged_to_owner: d.kind === "unit" ? d.charged_to_owner : false,
    frequency: d.kind === "fixed" ? (d.frequency ?? "monthly") : (d.frequency ?? null),
  };
  const supabase = await createClient();
  if (id) {
    const { data: cur } = await supabase
      .from("fin_expenses")
      .select("currency, paid_amount")
      .eq("id", id)
      .single();
    if (cur && Number(cur.paid_amount) > 0 && cur.currency !== row.currency) {
      return { ok: false, message: "El gasto tiene pagos en " + cur.currency + ": revertilos antes de cambiar la moneda" };
    }
    const { error } = await supabase
      .from("fin_expenses")
      .update({ ...row, edit_reason: extra?.reason?.trim() || null })
      .eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("fin_expenses")
    .insert({ ...row, company_id: ctx.companyId, created_by: ctx.profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };

  let warning: string | undefined;
  const pn = payNowSchema.safeParse(extra?.payNow);
  if (pn.success && pn.data) {
    const { error: mErr } = await supabase.from("fin_movements").insert({
      company_id: ctx.companyId,
      account_id: pn.data.account_id,
      direction: "out",
      amount: row.amount,
      currency: row.currency,
      op_date: row.expense_date,
      cash_date: pn.data.date,
      category: "expense",
      method: pn.data.method,
      concept: row.description ?? row.category,
      expense_id: data.id,
      created_by: ctx.profile.id,
    });
    if (mErr) warning = `El gasto quedó cargado como adeudado: ${dbMessage(mErr)}`;
  }
  revalidateFinance();
  return { ok: true, id: data.id, warning };
}

export async function deleteExpense(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { count } = await supabase
    .from("fin_movements")
    .select("id", { count: "exact", head: true })
    .eq("expense_id", id);
  if ((count ?? 0) > 0) {
    return {
      ok: false,
      message: "El gasto tiene pagos en caja (aunque estén revertidos): no se borra. Corregí el importe o revertí los pagos.",
    };
  }
  const { error } = await supabase.from("fin_expenses").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/**
 * Copia los gastos FIJOS mensuales de un mes al siguiente, como adeudados. Es
 * lo que se hace todos los meses con el alquiler y los sueldos; no se
 * automatiza con un cron porque los importes cambian (paritarias, ajustes).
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
    .select("branch_id, category, description, supplier_id, amount, currency, expense_date, due_date, frequency")
    .eq("company_id", ctx.companyId)
    .eq("kind", "fixed")
    .or("frequency.is.null,frequency.eq.monthly")
    .gte("expense_date", `${fromMonth}-01`)
    .lte("expense_date", end(fromMonth));
  if (error) return { ok: false, message: dbMessage(error) };
  if (!src?.length) return { ok: false, message: "No hay gastos fijos mensuales en el mes de origen" };

  const shift = (d: string | null) => {
    if (!d) return null;
    const day = Math.min(Number(d.slice(8, 10)), Number(end(toMonth).slice(8, 10)));
    return `${toMonth}-${String(day).padStart(2, "0")}`;
  };
  const rows = src.map((e) => ({
    ...e,
    company_id: ctx.companyId,
    kind: "fixed",
    frequency: "monthly",
    expense_date: shift(e.expense_date)!,
    due_date: shift(e.due_date),
    created_by: ctx.profile.id,
  }));
  const { error: insErr } = await supabase.from("fin_expenses").insert(rows);
  if (insErr) return { ok: false, message: dbMessage(insErr) };
  revalidateFinance();
  return { ok: true, copied: rows.length };
}

// ------------------------------------------------------------- Proveedores --
const supplierSchema = z.object({
  name: z.string().trim().min(1, "Falta el nombre"),
  category: z.enum(SUPPLIER_CATEGORIES),
  contact_name: optText,
  phone: optText,
  email: optText,
  address: optText,
  bank_info: optText,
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
  if (id) {
    const { error } = await supabase.from("fin_suppliers").update(parsed.data).eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("fin_suppliers")
    .insert({ ...parsed.data, company_id: ctx.companyId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, id: data.id };
}

export async function deleteSupplier(id: string): Promise<Result<{ archived: boolean }>> {
  await requireFinance();
  const supabase = await createClient();
  const [{ count: ex }, { count: mv }] = await Promise.all([
    supabase.from("fin_expenses").select("id", { count: "exact", head: true }).eq("supplier_id", id),
    supabase.from("fin_movements").select("id", { count: "exact", head: true }).eq("supplier_id", id),
  ]);
  // Con gastos o pagos se archiva: borrarlo dejaría esos gastos sin proveedor
  // y el "cuánto le pagué a X" dejaría de cerrar.
  if ((ex ?? 0) + (mv ?? 0) > 0) {
    const { error } = await supabase.from("fin_suppliers").update({ active: false }).eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true, archived: true };
  }
  const { error } = await supabase.from("fin_suppliers").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, archived: false };
}

// --------------------------------------------------------------- Importar --
export async function importUnits(
  rows: UnitImportRow[],
  defaultBranchId: string,
  /** Stock que ya existía: compras, gastos y ventas se pagaron/cobraron antes del sistema. */
  historical = true,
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
      const issue = parsed.error.issues[0];
      const field = issue?.path?.[0] ? String(issue.path[0]) : null;
      failed.push({ row: i + 2, message: `${field ? `${field}: ` : ""}${firstIssue(parsed.error)}` });
      return;
    }
    if (r.repairs) repairs.push({ idx: units.length, amount: r.repairs });
    units.push({ ...unitRow(parsed.data), company_id: ctx.companyId, created_by: ctx.profile.id });
  });

  if (!units.length) return { ok: true, inserted: 0, failed };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_units")
    .insert(units as never)
    .select("id, entry_date, currency");
  if (error || !data) return { ok: false, message: dbMessage(error) };

  // Gastos ya hechos (reparaciones): entran como un gasto "otros" para que el
  // margen de lo importado cierre.
  if (repairs.length) {
    const rowsEx = repairs.map(({ idx, amount }) => ({
      company_id: ctx.companyId,
      unit_id: data[idx].id,
      kind: "unit",
      category: "otros",
      description: "Gastos previos (importado)",
      amount,
      currency: data[idx].currency,
      expense_date: data[idx].entry_date,
      // Histórico: ya se pagaron, fuera de las cajas del sistema.
      settled_outside_at: historical ? data[idx].entry_date : null,
      created_by: ctx.profile.id,
    }));
    await supabase.from("fin_expenses").insert(rowsEx);
  }

  // Histórico: lo que la base generó como deuda (compra, liquidación al dueño)
  // y el cobro de lo ya vendido quedan saldados antes del sistema. No es plata
  // que entre o salga de una caja hoy: ya está en el saldo inicial.
  if (historical) {
    const ids = data.map((x) => x.id);
    const { data: imported } = await supabase
      .from("stock_units")
      .select("id, status, origin, sale_price, sold_at, currency, entry_date, sale_collected_by, buyer_name, brand, model, plate")
      .in("id", ids);
    const saleDues = (imported ?? [])
      .filter(
        (u) =>
          (u.status === "sold" || u.status === "delivered") &&
          u.sale_price &&
          !(u.origin === "consignment" && u.sale_collected_by === "owner"),
      )
      .map((u) => ({
        company_id: ctx.companyId,
        direction: "receivable",
        source: "sale",
        unit_id: u.id,
        counterparty: u.buyer_name,
        description: `Venta ${u.brand} ${u.model}${u.plate ? ` ${u.plate}` : ""} (importado)`,
        currency: u.currency,
        amount: Number(u.sale_price),
        due_date: u.sold_at,
        settled_outside_at: u.sold_at,
        created_by: ctx.profile.id,
      }));
    if (saleDues.length) await supabase.from("fin_dues").insert(saleDues);
    const { data: auto } = await supabase
      .from("fin_dues")
      .select("id, due_date, unit_id")
      .in("unit_id", ids)
      .is("cancelled_at", null)
      .is("settled_outside_at", null);
    const entry = new Map((imported ?? []).map((u) => [u.id, u.entry_date]));
    // Agrupado por fecha: una actualización por fecha, no una por fila.
    const byDate = new Map<string, string[]>();
    for (const d of auto ?? []) {
      const date = d.due_date ?? entry.get(d.unit_id!) ?? null;
      if (!date) continue;
      byDate.set(date, [...(byDate.get(date) ?? []), d.id]);
    }
    for (const [date, dueIds] of byDate) {
      for (let i = 0; i < dueIds.length; i += 300) {
        await supabase.from("fin_dues").update({ settled_outside_at: date }).in("id", dueIds.slice(i, i + 300));
      }
    }
  }

  revalidateFinance();
  return { ok: true, inserted: data.length, failed };
}
