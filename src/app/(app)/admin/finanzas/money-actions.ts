"use server";

// ============================================================================
// Plata: cajas, movimientos, cobros y pagos, ventas, señas, créditos.
//
// Toda operación que toca varias tablas va por una función de la base
// (fin_register_sale, fin_transfer, fin_create_loan…): todo o nada, con la RLS
// del usuario. Acá se valida la forma y se traduce el error.
// ============================================================================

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
  positive,
  revalidateFinance,
  ymd,
  type Result,
} from "@/lib/finance/action-utils";
import { requireFinance } from "@/lib/finance/data";
import { MANUAL_IN, MANUAL_OUT } from "@/lib/finance/labels";
import { createClient } from "@/lib/supabase/server";

// ------------------------------------------------------------------- Cajas --
const accountSchema = z.object({
  name: z.string().trim().min(1, "Falta el nombre"),
  kind: z.enum(["cash", "bank", "other"]),
  branch_id: optUuid,
  responsible_id: optUuid,
  visibility: z.enum(["admins", "branch"]),
  opening_date: ymd,
  opening_ars: z.coerce.number().default(0),
  opening_usd: z.coerce.number().default(0),
  active: z.boolean().default(true),
  sort: z.coerce.number().int().default(0),
  notes: optText,
});
export type AccountInput = z.input<typeof accountSchema>;

export async function saveAccount(input: AccountInput, id?: string): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador configura cajas" };
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("fin_accounts").update(parsed.data).eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("fin_accounts")
    .insert({ ...parsed.data, company_id: ctx.companyId })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, id: data.id };
}

/** Cierre de caja: nada con fecha hasta ese día se carga ni se modifica. */
export async function setAccountLock(id: string, lockedUntil: string | null): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador cierra cajas" };
  if (lockedUntil && !/^\d{4}-\d{2}-\d{2}$/.test(lockedUntil)) return { ok: false, message: "Fecha inválida" };
  const supabase = await createClient();
  const { error } = await supabase.from("fin_accounts").update({ locked_until: lockedUntil }).eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------------------- Movimientos --
const manualSchema = z
  .object({
    account_id: z.string().uuid("Elegí la caja"),
    direction: z.enum(["in", "out"]),
    category: z.string(),
    amount: positive,
    currency,
    op_date: ymd,
    cash_date: ymd,
    method,
    concept: optText,
    counterparty: optText,
    unit_id: optUuid,
    supplier_id: optUuid,
    usd_rate: optMoney,
    notes: optText,
  })
  .superRefine((d, ctx) => {
    const allowed = (d.direction === "in" ? MANUAL_IN : MANUAL_OUT) as string[];
    if (!allowed.includes(d.category)) ctx.addIssue({ code: "custom", message: "Categoría inválida" });
    if (!d.concept) ctx.addIssue({ code: "custom", message: "Poné un concepto" });
  });
export type ManualMovementInput = z.input<typeof manualSchema>;

/**
 * Movimiento suelto: aportes y retiros de socios, ajustes, otros, y egresos de
 * gastos que todavía no se imputaron (quedan como "sin imputar").
 */
export async function createMovement(input: ManualMovementInput): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = manualSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_movements")
    .insert({
      ...parsed.data,
      category: parsed.data.category as never,
      company_id: ctx.companyId,
      created_by: ctx.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, id: data.id };
}

const editMovementSchema = z.object({
  op_date: ymd,
  cash_date: ymd,
  concept: optText,
  counterparty: optText,
  notes: optText,
  reason: z.string().trim().min(1, "Indicá el motivo del cambio"),
});

/** Sólo datos descriptivos y fechas. El importe/caja/destino se corrige con reversa. */
export async function editMovement(id: string, input: z.input<typeof editMovementSchema>): Promise<Result> {
  await requireFinance();
  const parsed = editMovementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const { reason, ...rest } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("fin_movements")
    .update({ ...rest, edit_reason: reason })
    .eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function reverseMovement(id: string, reason: string, date?: string | null): Promise<Result> {
  await requireFinance();
  if (!reason.trim()) return { ok: false, message: "Indicá el motivo de la reversa" };
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: "Fecha inválida" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_reverse_movement", {
    p_id: id,
    p_reason: reason.trim(),
    p_date: date || undefined,
  });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function setReconciled(ids: string[], reconciled: boolean): Promise<Result<{ count: number }>> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador concilia" };
  if (!ids.length) return { ok: false, message: "Elegí movimientos" };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("fin_movements")
    .update(
      reconciled
        ? { reconciled_at: new Date().toISOString(), reconciled_by: ctx.profile.id }
        : { reconciled_at: null, reconciled_by: null },
      { count: "exact" },
    )
    .in("id", ids);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, count: count ?? ids.length };
}

/** Imputa un egreso "sin imputar" a un gasto existente o a uno nuevo. */
export async function imputeMovement(
  movementId: string,
  target:
    | { expense_id: string }
    | {
        kind: "unit" | "fixed" | "variable";
        unit_id?: string | null;
        branch_id?: string | null;
        category: string;
        description?: string | null;
        supplier_id?: string | null;
      },
): Promise<Result> {
  const ctx = await requireFinance();
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("fin_movements")
    .select("id, amount, currency, op_date, concept, expense_id, branch_id")
    .eq("id", movementId)
    .single();
  if (!m) return { ok: false, message: "Movimiento no encontrado" };
  if (m.expense_id) return { ok: false, message: "Ya está imputado" };

  let expenseId: string;
  if ("expense_id" in target) {
    expenseId = target.expense_id;
  } else {
    if (!target.category?.trim()) return { ok: false, message: "Elegí la categoría" };
    if (target.kind === "unit" && !target.unit_id) return { ok: false, message: "Elegí la unidad" };
    const { data: e, error } = await supabase
      .from("fin_expenses")
      .insert({
        company_id: ctx.companyId,
        kind: target.kind,
        unit_id: target.kind === "unit" ? target.unit_id : null,
        branch_id: target.kind === "unit" ? null : (target.branch_id ?? m.branch_id ?? null),
        category: target.category.trim(),
        description: target.description?.trim() || m.concept,
        supplier_id: target.supplier_id || null,
        amount: Number(m.amount),
        currency: m.currency,
        expense_date: m.op_date,
        created_by: ctx.profile.id,
      })
      .select("id")
      .single();
    if (error || !e) return { ok: false, message: dbMessage(error) };
    expenseId = e.id;
  }
  const { error } = await supabase
    .from("fin_movements")
    .update({ expense_id: expenseId, edit_reason: "Imputado a un gasto" })
    .eq("id", movementId);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ---------------------------------------------------- Pagos y cobros parciales --
const paySchema = z.object({
  amount: positive,
  account_id: z.string().uuid("Elegí la caja"),
  method,
  date: ymd,
  notes: optText,
  usd_rate: optMoney,
});
export type PayInput = z.input<typeof paySchema>;

/** Pago (total o parcial) de un gasto. */
export async function payExpense(expenseId: string, input: PayInput): Promise<Result> {
  const ctx = await requireFinance();
  const parsed = paySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data: e } = await supabase
    .from("fin_expenses")
    .select("id, currency, amount, paid_amount, description, category, expense_date")
    .eq("id", expenseId)
    .single();
  if (!e) return { ok: false, message: "Gasto no encontrado" };
  const balance = Number(e.amount) - Number(e.paid_amount);
  if (parsed.data.amount > balance + 0.009) {
    return { ok: false, message: `Supera lo que falta pagar (${balance.toLocaleString("es-AR")})` };
  }
  const { error } = await supabase.from("fin_movements").insert({
    company_id: ctx.companyId,
    account_id: parsed.data.account_id,
    direction: "out",
    amount: parsed.data.amount,
    currency: e.currency,
    op_date: e.expense_date,
    cash_date: parsed.data.date,
    category: "expense",
    method: parsed.data.method,
    concept: e.description ?? e.category,
    notes: parsed.data.notes,
    usd_rate: parsed.data.usd_rate,
    expense_id: e.id,
    created_by: ctx.profile.id,
  });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

const DUE_CATEGORY: Record<string, string> = {
  deposit: "deposit",
  sale: "sale",
  paperwork: "paperwork",
  commission: "commission",
  purchase: "purchase",
  consignor: "consignor",
  loan: "loan",
  other: "other",
};

/** Cobro o pago (total o parcial) de una cuenta por cobrar/pagar. */
export async function settleDue(dueId: string, input: PayInput): Promise<Result> {
  const ctx = await requireFinance();
  const parsed = paySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data: d } = await supabase
    .from("fin_dues")
    .select("id, direction, source, currency, amount, paid_amount, description, counterparty, due_date, financed, cancelled_at")
    .eq("id", dueId)
    .single();
  if (!d) return { ok: false, message: "No encontrado" };
  if (d.cancelled_at) return { ok: false, message: "Está anulado" };
  const balance = Number(d.amount) - Number(d.paid_amount);
  if (parsed.data.amount > balance + 0.009) {
    return { ok: false, message: `Supera el saldo pendiente (${balance.toLocaleString("es-AR")})` };
  }
  // Una cuota de una venta a plazo entra como "Cuota"; el contado, como venta.
  const category = d.source === "sale" && d.financed ? "installment" : DUE_CATEGORY[d.source];
  const { error } = await supabase.from("fin_movements").insert({
    company_id: ctx.companyId,
    account_id: parsed.data.account_id,
    direction: d.direction === "receivable" ? "in" : "out",
    amount: parsed.data.amount,
    currency: d.currency,
    op_date: d.due_date ?? parsed.data.date,
    cash_date: parsed.data.date,
    category: category as never,
    method: parsed.data.method,
    concept: d.description,
    counterparty: d.counterparty,
    notes: parsed.data.notes,
    usd_rate: parsed.data.usd_rate,
    due_id: d.id,
    created_by: ctx.profile.id,
  });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

const dueSchema = z.object({
  direction: z.enum(["receivable", "payable"]),
  source: z.enum(["sale", "other"]),
  unit_id: optUuid,
  branch_id: optUuid,
  counterparty: optText,
  description: z.string().trim().min(1, "Poné una descripción"),
  currency,
  amount: positive,
  due_date: optYmd,
  financed: z.boolean().default(false),
});
export type DueInput = z.input<typeof dueSchema>;

/**
 * Deuda manual: una cuota más de una venta (cobrar) u otra deuda a cobrar o
 * pagar que no es un gasto. Las automáticas (compra, gestoría, consignante) las
 * mantiene la base desde la ficha.
 */
export async function createDue(input: DueInput): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = dueSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const d = parsed.data;
  if (d.source === "sale" && (!d.unit_id || d.direction !== "receivable")) {
    return { ok: false, message: "Una cuota de venta va en una unidad, a cobrar" };
  }
  if (!d.unit_id && !ctx.isAdmin && !d.branch_id) return { ok: false, message: "Elegí la sucursal" };
  const supabase = await createClient();
  if (d.unit_id) {
    const { data: u } = await supabase.from("stock_units").select("currency, status").eq("id", d.unit_id).single();
    if (!u) return { ok: false, message: "Unidad no encontrada" };
    if (d.source === "sale" && u.currency !== d.currency) {
      return { ok: false, message: `El cobro de la venta va en la moneda de la unidad (${u.currency})` };
    }
  }
  const { data, error } = await supabase
    .from("fin_dues")
    .insert({ ...d, company_id: ctx.companyId, created_by: ctx.profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, id: data.id };
}

const editDueSchema = z.object({
  amount: positive,
  due_date: optYmd,
  description: optText,
  counterparty: optText,
  reason: z.string().trim().min(1, "Indicá el motivo del cambio"),
});

export async function editDue(id: string, input: z.input<typeof editDueSchema>): Promise<Result> {
  await requireFinance();
  const parsed = editDueSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data: d } = await supabase.from("fin_dues").select("source, paid_amount").eq("id", id).single();
  if (!d) return { ok: false, message: "No encontrado" };
  if (["purchase", "paperwork", "consignor", "commission"].includes(d.source)) {
    // El importe de las automáticas sale de la ficha; acá sólo el vencimiento.
    const { error } = await supabase
      .from("fin_dues")
      .update({ due_date: parsed.data.due_date, edit_reason: parsed.data.reason })
      .eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true };
  }
  if (parsed.data.amount < Number(d.paid_amount)) {
    return { ok: false, message: "El importe no puede ser menor a lo ya cobrado/pagado" };
  }
  const { reason, ...rest } = parsed.data;
  const { error } = await supabase.from("fin_dues").update({ ...rest, edit_reason: reason }).eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/** Anular una cuenta sin movimientos (ej. una cuota que se renegoció). */
export async function cancelDue(id: string, reason: string): Promise<Result> {
  await requireFinance();
  if (!reason.trim()) return { ok: false, message: "Indicá el motivo" };
  const supabase = await createClient();
  const { data: d } = await supabase.from("fin_dues").select("source, paid_amount").eq("id", id).single();
  if (!d) return { ok: false, message: "No encontrado" };
  if (Number(d.paid_amount) > 0) return { ok: false, message: "Tiene cobros/pagos: revertilos antes de anular" };
  if (["purchase", "paperwork", "consignor", "commission"].includes(d.source)) {
    return { ok: false, message: "Se genera desde la ficha de la unidad: cambiala ahí" };
  }
  const { error } = await supabase
    .from("fin_dues")
    .update({ cancelled_at: new Date().toISOString(), edit_reason: reason.trim() })
    .eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

/**
 * Marcar (o desmarcar) como saldado ANTES de usar el sistema: cuenta como
 * pagado sin mover ninguna caja. Para lo que ya estaba pago al empezar.
 */
export async function setSettledOutside(
  kind: "expense" | "due",
  id: string,
  date: string | null,
  reason: string,
): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador" };
  if (!reason.trim()) return { ok: false, message: "Indicá el motivo" };
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: "Fecha inválida" };
  const supabase = await createClient();
  const table = kind === "expense" ? "fin_expenses" : "fin_dues";
  const { count } = await supabase
    .from("fin_movements")
    .select("id", { count: "exact", head: true })
    .eq(kind === "expense" ? "expense_id" : "due_id", id);
  if (date && (count ?? 0) > 0) {
    return { ok: false, message: "Ya tiene movimientos de caja: registrá el saldo como un pago" };
  }
  const { error } = await supabase
    .from(table)
    .update({ settled_outside_at: date, edit_reason: reason.trim() })
    .eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ---------------------------------------------------------- Transferencias --
const transferSchema = z
  .object({
    from_account: z.string().uuid("Elegí la caja de origen"),
    to_account: z.string().uuid("Elegí la caja de destino"),
    amount: positive,
    currency,
    to_amount: optMoney,
    to_currency: currency.optional(),
    usd_rate: optMoney,
    date: ymd,
    method,
    concept: optText,
  })
  .superRefine((d, ctx) => {
    const exch = d.to_currency && d.to_currency !== d.currency;
    if (!exch && d.from_account === d.to_account) {
      ctx.addIssue({ code: "custom", message: "Elegí dos cajas distintas" });
    }
    if (exch && !d.to_amount) ctx.addIssue({ code: "custom", message: "Falta cuánto entra en la otra moneda" });
  });

export async function transfer(input: z.input<typeof transferSchema>): Promise<Result> {
  await requireFinance();
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_transfer", { p: parsed.data });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------------------- Cotizaciones --
export async function saveRate(date: string, rate: number, source?: string | null): Promise<Result> {
  const ctx = await requireFinance();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: "Fecha inválida" };
  if (!(rate > 0)) return { ok: false, message: "Cotización inválida" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("fin_rates")
    .upsert(
      { company_id: ctx.companyId, rate_date: date, usd_rate: rate, source: source?.trim() || null, created_by: ctx.profile.id },
      { onConflict: "company_id,rate_date" },
    );
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function deleteRate(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase.from("fin_rates").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------------------------ Ventas --
const collectSchema = z
  .object({ account_id: optUuid, method: method.default("cash"), date: optYmd })
  .nullable()
  .optional();

const scheduleRow = z.object({
  installment_no: z.coerce.number().int().positive(),
  due_date: ymd,
  amount: positive,
  capital: z.coerce.number().nonnegative(),
  interest: z.coerce.number().nonnegative(),
});

const saleSchema = z.object({
  sold_at: ymd,
  sale_price: positive,
  delivered: z.boolean().default(false),
  delivered_at: optYmd,
  lead_id: optUuid,
  buyer_name: optText,
  buyer_doc: optText,
  buyer_phone: optText,
  seller_id: optUuid,
  payment_method: optEnum(["contado", "financiado", "mixto"]),
  sale_notes: optText,
  paperwork_income: optMoney,
  paperwork_currency: currency.default("ARS"),
  sale_collected_by: z.enum(["agency", "owner"]).default("agency"),
  consignor_payout_override: optMoney,
  lines: z
    .array(
      z.object({
        kind: z.enum(["cash", "installment", "trade_in", "loan"]),
        amount: positive,
        due_date: optYmd,
        description: optText,
        trade_in_unit_id: optUuid,
        collect: collectSchema,
        loan: z
          .object({ annual_rate: optMoney, schedule: z.array(scheduleRow).min(1, "El crédito no tiene cuotas") })
          .nullable()
          .optional(),
      }),
    )
    .default([]),
});
export type SaleInput = z.input<typeof saleSchema>;

export async function registerSale(unitId: string, input: SaleInput): Promise<Result> {
  await requireFinance();
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  for (const l of parsed.data.lines) {
    if (l.kind === "loan" && !l.loan) return { ok: false, message: "Generá las cuotas del crédito" };
    if (l.kind === "loan" && l.loan) {
      const cap = l.loan.schedule.reduce((a, s) => a + s.capital, 0);
      if (Math.abs(cap - l.amount) > 1) return { ok: false, message: "El capital de las cuotas no coincide con lo financiado" };
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_register_sale", { p_unit_id: unitId, p: parsed.data });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function unregisterSale(unitId: string, reason: string): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador deshace una venta" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_unregister_sale", { p_unit_id: unitId, p_reason: reason });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

const depositSchema = z.object({
  amount: positive,
  account_id: z.string().uuid("Elegí la caja"),
  method,
  date: ymd,
  counterparty: optText,
  lead_id: optUuid,
  reserve: z.boolean().default(true),
});

export async function registerDeposit(unitId: string, input: z.input<typeof depositSchema>): Promise<Result> {
  await requireFinance();
  const parsed = depositSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_register_deposit", { p_unit_id: unitId, p: parsed.data });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ---------------------------------------------------------------- Créditos --
const loanSchema = z.object({
  direction: z.enum(["received", "granted"]),
  counterparty: z.string().trim().min(1, "Falta la contraparte"),
  lead_id: optUuid,
  branch_id: optUuid,
  currency,
  principal: positive,
  annual_rate: optMoney,
  start_date: ymd,
  notes: optText,
  schedule: z.array(scheduleRow).min(1, "Cargá al menos una cuota"),
  disburse: collectSchema,
});
export type LoanInput = z.input<typeof loanSchema>;

export async function createLoan(input: LoanInput): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = loanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  if (!ctx.isAdmin && !parsed.data.branch_id) return { ok: false, message: "Elegí la sucursal" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_create_loan", { p: parsed.data });
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, id: data as string };
}

/** Anular un crédito sin cuotas pagadas (ni desembolso: revertilo antes). */
export async function cancelLoan(id: string, reason: string): Promise<Result> {
  await requireFinance();
  if (!reason.trim()) return { ok: false, message: "Indicá el motivo" };
  const supabase = await createClient();
  const [{ data: paid }, { data: mv }] = await Promise.all([
    supabase.from("fin_dues").select("id").eq("loan_id", id).gt("paid_amount", 0).limit(1),
    supabase.from("fin_movements").select("id, reverses_id").eq("loan_id", id),
  ]);
  if (paid?.length) return { ok: false, message: "Tiene cuotas pagadas: revertilas antes de anular" };
  const reversed = new Set((mv ?? []).map((m) => m.reverses_id).filter(Boolean));
  if ((mv ?? []).some((m) => !m.reverses_id && !reversed.has(m.id))) {
    return { ok: false, message: "Tiene el desembolso registrado en caja: revertilo antes de anular" };
  }
  const { error: e1 } = await supabase
    .from("fin_loans")
    .update({ status: "cancelled", edit_reason: reason.trim() })
    .eq("id", id);
  if (e1) return { ok: false, message: dbMessage(e1) };
  const { error } = await supabase
    .from("fin_dues")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("loan_id", id)
    .is("cancelled_at", null);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}
