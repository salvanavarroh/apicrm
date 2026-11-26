import "server-only";

import { requireRole, type Profile } from "@/lib/auth";
import { fetchPaged } from "@/lib/leads-fetch";
import { createClient } from "@/lib/supabase/server";

import type { Currency, FinExpense, FinUnit } from "./calc";

export const FINANCE_ROLES = ["admin", "manager"] as const;

export type FinBranch = { id: string; name: string };
export type FinSupplier = {
  id: string;
  name: string;
  category: string;
  phone: string | null;
  tax_id: string | null;
  notes: string | null;
  active: boolean;
};

export type FinanceContext = {
  profile: Profile;
  companyId: string;
  isAdmin: boolean;
  branches: FinBranch[];
};

/** Guard de todo el módulo: Admin y Gerente, con las sucursales que ve. */
export async function requireFinance(): Promise<FinanceContext> {
  const profile = await requireRole([...FINANCE_ROLES]);
  const supabase = await createClient();
  const isAdmin = profile.role !== "manager";

  const [{ data: ids }, { data: branches }] = await Promise.all([
    supabase.rpc("fin_branch_ids"),
    supabase
      .from("branches")
      .select("id, name")
      .eq("company_id", profile.company_id!)
      .order("name"),
  ]);
  const visible = new Set((ids as string[] | null) ?? []);
  return {
    profile,
    companyId: profile.company_id!,
    isAdmin,
    branches: (branches ?? []).filter((b) => visible.has(b.id)),
  };
}

const UNIT_COLS =
  "id, branch_id, condition, origin, status, brand, model, version, year, km, plate, color, notes, currency, entry_date, purchase_price, list_price, consignor_name, consignor_phone, consignor_price, commission_type, commission_value, sold_at, sale_price, paperwork_income, paperwork_currency, lead_id, created_at";

export type FinUnitFull = FinUnit & {
  km: number | null;
  color: string | null;
  notes: string | null;
  consignor_name: string | null;
  consignor_phone: string | null;
  consignor_price: number | null;
  lead_id: string | null;
  created_at: string;
};

export type FinExpenseFull = FinExpense & {
  description: string | null;
  created_at: string;
};

const EXPENSE_COLS =
  "id, unit_id, branch_id, kind, category, description, supplier_id, amount, currency, usd_rate, expense_date, due_date, paid_at, charged_to_owner, created_at";

function toNum<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const out = { ...row };
  for (const k of keys) {
    const v = out[k];
    if (v != null) (out as Record<keyof T, unknown>)[k] = Number(v);
  }
  return out;
}

export async function loadUnits(
  companyId: string,
  opts: { branchId?: string | null; unitId?: string } = {},
): Promise<FinUnitFull[]> {
  const supabase = await createClient();
  const { rows } = await fetchPaged<Record<string, unknown>>((withCount) => {
    let q = supabase
      .from("stock_units")
      .select(UNIT_COLS, withCount ? { count: "exact" } : undefined)
      .eq("company_id", companyId)
      .order("entry_date", { ascending: false })
      .order("id");
    if (opts.branchId) q = q.eq("branch_id", opts.branchId);
    if (opts.unitId) q = q.eq("id", opts.unitId);
    return q as never;
  }, 20000);
  return rows.map(
    (r) =>
      toNum(r, [
        "purchase_price",
        "list_price",
        "consignor_price",
        "commission_value",
        "sale_price",
        "paperwork_income",
      ]) as unknown as FinUnitFull,
  );
}

export async function loadExpenses(
  companyId: string,
  opts: { branchId?: string | null; unitId?: string } = {},
): Promise<FinExpenseFull[]> {
  const supabase = await createClient();
  const { rows } = await fetchPaged<Record<string, unknown>>((withCount) => {
    let q = supabase
      .from("fin_expenses")
      .select(EXPENSE_COLS, withCount ? { count: "exact" } : undefined)
      .eq("company_id", companyId)
      .order("expense_date", { ascending: false })
      .order("id");
    if (opts.branchId) q = q.eq("branch_id", opts.branchId);
    if (opts.unitId) q = q.eq("unit_id", opts.unitId);
    return q as never;
  }, 50000);
  return rows.map(
    (r) => toNum(r, ["amount", "usd_rate"]) as unknown as FinExpenseFull,
  );
}

export async function loadSuppliers(companyId: string): Promise<FinSupplier[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_suppliers")
    .select("id, name, category, phone, tax_id, notes, active")
    .eq("company_id", companyId)
    .order("name");
  return data ?? [];
}

export function groupByUnit(expenses: FinExpense[]): Map<string, FinExpense[]> {
  const m = new Map<string, FinExpense[]>();
  for (const e of expenses) {
    if (!e.unit_id) continue;
    if (!m.has(e.unit_id)) m.set(e.unit_id, []);
    m.get(e.unit_id)!.push(e);
  }
  return m;
}

/** Hoy en Argentina, YYYY-MM-DD. */
export function todayAR(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

export function isCurrency(v: unknown): v is Currency {
  return v === "ARS" || v === "USD";
}
