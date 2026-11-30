import "server-only";

import { requireRole, type Profile } from "@/lib/auth";
import { fetchPaged } from "@/lib/leads-fetch";
import { createClient } from "@/lib/supabase/server";

import type {
  Currency,
  FinAccount,
  FinDue,
  FinExpense,
  FinMovement,
  FinUnit,
} from "./calc";

export const FINANCE_ROLES = ["admin", "manager"] as const;

export type FinBranch = { id: string; name: string };
export type FinSupplier = {
  id: string;
  name: string;
  category: string;
  phone: string | null;
  email: string | null;
  contact_name: string | null;
  address: string | null;
  bank_info: string | null;
  tax_id: string | null;
  notes: string | null;
  active: boolean;
};
export type FinPerson = { id: string; name: string; role: string; branch_id: string | null };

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

function toNum<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const out = { ...row };
  for (const k of keys) {
    const v = out[k];
    if (v != null) (out as Record<keyof T, unknown>)[k] = Number(v);
  }
  return out;
}

// ------------------------------------------------------------------ Unidades --
const UNIT_COLS =
  "id, branch_id, condition, origin, status, brand, model, version, year, km, plate, color, notes, description, currency, entry_date, purchase_price, purchased_from, list_price, consignor_name, consignor_phone, consignor_price, commission_type, commission_value, consignment_terms, consignment_until, sold_at, sale_price, paperwork_income, paperwork_currency, lead_id, vin, engine_number, internal_code, location, fuel, responsible_id, status_changed_at, status_changed_by, delivered_at, written_off_reason, buyer_name, buyer_doc, buyer_phone, seller_id, payment_method, sale_notes, sale_collected_by, consignor_payout_override, created_by, created_at";

export type FinUnitFull = FinUnit & {
  km: number | null;
  color: string | null;
  notes: string | null;
  description: string | null;
  purchased_from: string | null;
  consignor_name: string | null;
  consignor_phone: string | null;
  consignor_price: number | null;
  consignment_terms: string | null;
  consignment_until: string | null;
  lead_id: string | null;
  vin: string | null;
  engine_number: string | null;
  internal_code: string | null;
  location: string | null;
  fuel: string | null;
  responsible_id: string | null;
  status_changed_at: string;
  status_changed_by: string | null;
  delivered_at: string | null;
  written_off_reason: string | null;
  buyer_name: string | null;
  buyer_doc: string | null;
  buyer_phone: string | null;
  seller_id: string | null;
  payment_method: "contado" | "financiado" | "mixto" | null;
  sale_notes: string | null;
  sale_collected_by: "agency" | "owner";
  consignor_payout_override: number | null;
  created_by: string | null;
  created_at: string;
};

export async function loadUnits(
  companyId: string,
  opts: { branchId?: string | null; unitId?: string; ids?: string[] } = {},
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
    if (opts.ids) q = q.in("id", opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]);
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
        "consignor_payout_override",
      ]) as unknown as FinUnitFull,
  );
}

// -------------------------------------------------------------------- Gastos --
export type FinExpenseFull = FinExpense & {
  description: string | null;
  frequency: string | null;
  created_by: string | null;
  created_at: string;
};

const EXPENSE_COLS =
  "id, unit_id, branch_id, kind, category, description, supplier_id, amount, currency, usd_rate, expense_date, due_date, paid_at, paid_amount, charged_to_owner, frequency, created_by, created_at";

export async function loadExpenses(
  companyId: string,
  opts: { branchId?: string | null; unitId?: string; supplierId?: string; ids?: string[] } = {},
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
    if (opts.supplierId) q = q.eq("supplier_id", opts.supplierId);
    if (opts.ids) q = q.in("id", opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]);
    return q as never;
  }, 50000);
  return rows.map(
    (r) => toNum(r, ["amount", "usd_rate", "paid_amount"]) as unknown as FinExpenseFull,
  );
}

// --------------------------------------------------------------- Proveedores --
export async function loadSuppliers(companyId: string): Promise<FinSupplier[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_suppliers")
    .select("id, name, category, phone, email, contact_name, address, bank_info, tax_id, notes, active")
    .eq("company_id", companyId)
    .order("name");
  return (data ?? []) as FinSupplier[];
}

// --------------------------------------------------------------------- Cajas --
const ACCOUNT_COLS =
  "id, name, branch_id, kind, responsible_id, visibility, opening_date, opening_ars, opening_usd, locked_until, active, sort, notes";

export async function loadAccounts(companyId: string): Promise<FinAccount[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_accounts")
    .select(ACCOUNT_COLS)
    .eq("company_id", companyId)
    .order("sort")
    .order("name");
  return (data ?? []).map(
    (r) => toNum(r as Record<string, unknown>, ["opening_ars", "opening_usd"]) as unknown as FinAccount,
  );
}

/** Crea "Caja principal" la primera vez que entra un Admin (no hace nada si ya hay cajas). */
export async function ensureAccounts(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("fin_accounts_ensure");
}

const MOVEMENT_COLS =
  "id, account_id, branch_id, direction, amount, currency, op_date, cash_date, category, method, concept, counterparty, unit_id, expense_id, due_id, loan_id, supplier_id, trade_in_unit_id, transfer_group, reverses_id, usd_rate, reconciled_at, created_by, created_at, notes";

export async function loadMovements(
  companyId: string,
  opts: {
    accountIds?: string[];
    branchId?: string | null;
    unitId?: string;
    expenseIds?: string[];
    dueIds?: string[];
    loanId?: string;
    supplierId?: string;
    from?: string | null;
    to?: string | null;
  } = {},
): Promise<FinMovement[]> {
  const supabase = await createClient();
  const none = ["00000000-0000-0000-0000-000000000000"];
  const { rows } = await fetchPaged<Record<string, unknown>>((withCount) => {
    let q = supabase
      .from("fin_movements")
      .select(MOVEMENT_COLS, withCount ? { count: "exact" } : undefined)
      .eq("company_id", companyId)
      .order("cash_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (opts.accountIds) q = q.in("account_id", opts.accountIds.length ? opts.accountIds : none);
    if (opts.branchId) q = q.eq("branch_id", opts.branchId);
    if (opts.unitId) q = q.or(`unit_id.eq.${opts.unitId},trade_in_unit_id.eq.${opts.unitId}`);
    if (opts.expenseIds) q = q.in("expense_id", opts.expenseIds.length ? opts.expenseIds : none);
    if (opts.dueIds) q = q.in("due_id", opts.dueIds.length ? opts.dueIds : none);
    if (opts.loanId) q = q.eq("loan_id", opts.loanId);
    if (opts.supplierId) q = q.eq("supplier_id", opts.supplierId);
    if (opts.from) q = q.gte("cash_date", opts.from);
    if (opts.to) q = q.lte("cash_date", opts.to);
    return q as never;
  }, 100000);
  return rows.map((r) => toNum(r, ["amount", "usd_rate"]) as unknown as FinMovement);
}

// ------------------------------------------------- Cuentas por cobrar / pagar --
const DUE_COLS =
  "id, direction, source, unit_id, loan_id, branch_id, currency, amount, due_date, financed, installment_no, capital, interest, paid_amount, paid_at, cancelled_at, counterparty, description, created_at";

export type FinDueFull = FinDue & { created_at: string };

export async function loadDues(
  companyId: string,
  opts: { branchId?: string | null; unitId?: string; unitIds?: string[]; loanId?: string; includeCancelled?: boolean } = {},
): Promise<FinDueFull[]> {
  const supabase = await createClient();
  const none = ["00000000-0000-0000-0000-000000000000"];
  const { rows } = await fetchPaged<Record<string, unknown>>((withCount) => {
    let q = supabase
      .from("fin_dues")
      .select(DUE_COLS, withCount ? { count: "exact" } : undefined)
      .eq("company_id", companyId)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("installment_no", { ascending: true, nullsFirst: true })
      .order("id");
    if (!opts.includeCancelled) q = q.is("cancelled_at", null);
    if (opts.branchId) q = q.eq("branch_id", opts.branchId);
    if (opts.unitId) q = q.eq("unit_id", opts.unitId);
    if (opts.unitIds) q = q.in("unit_id", opts.unitIds.length ? opts.unitIds : none);
    if (opts.loanId) q = q.eq("loan_id", opts.loanId);
    return q as never;
  }, 50000);
  return rows.map(
    (r) => toNum(r, ["amount", "paid_amount", "capital", "interest"]) as unknown as FinDueFull,
  );
}

// ------------------------------------------------------------------ Créditos --
export type FinLoan = {
  id: string;
  branch_id: string | null;
  direction: "received" | "granted";
  counterparty: string;
  lead_id: string | null;
  unit_id: string | null;
  currency: Currency;
  principal: number;
  annual_rate: number | null;
  installments_count: number | null;
  start_date: string;
  status: "active" | "paid" | "cancelled";
  notes: string | null;
  created_at: string;
};

export async function loadLoans(
  companyId: string,
  opts: { branchId?: string | null; loanId?: string; unitId?: string } = {},
): Promise<FinLoan[]> {
  const supabase = await createClient();
  let q = supabase
    .from("fin_loans")
    .select("id, branch_id, direction, counterparty, lead_id, unit_id, currency, principal, annual_rate, installments_count, start_date, status, notes, created_at")
    .eq("company_id", companyId)
    .order("start_date", { ascending: false });
  if (opts.branchId) q = q.eq("branch_id", opts.branchId);
  if (opts.loanId) q = q.eq("id", opts.loanId);
  if (opts.unitId) q = q.eq("unit_id", opts.unitId);
  const { data } = await q;
  return (data ?? []).map(
    (r) => toNum(r as Record<string, unknown>, ["principal", "annual_rate"]) as unknown as FinLoan,
  );
}

// -------------------------------------------------------------- Cotizaciones --
export type FinRate = { id: string; rate_date: string; usd_rate: number; source: string | null };

export async function loadRates(companyId: string): Promise<FinRate[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_rates")
    .select("id, rate_date, usd_rate, source")
    .eq("company_id", companyId)
    .order("rate_date", { ascending: false })
    .limit(400);
  return (data ?? []).map((r) => ({ ...r, usd_rate: Number(r.usd_rate) }));
}

// ------------------------------------------------------------------ Personas --
export async function loadPeople(companyId: string): Promise<FinPerson[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, role, branch_id, status")
    .eq("company_id", companyId)
    .in("role", ["admin", "manager", "supervisor", "sales"])
    .order("first_name");
  return (data ?? [])
    .filter((p) => p.status !== "inactive")
    .map((p) => ({
      id: p.id,
      name: [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Sin nombre",
      role: p.role,
      branch_id: p.branch_id,
    }));
}

// ------------------------------------------------------------------ Archivos --
export type FinFile = {
  id: string;
  entity_type: string;
  entity_id: string;
  unit_id: string | null;
  kind: "photo" | "document" | "receipt";
  doc_type: string | null;
  title: string | null;
  path: string;
  mime_type: string | null;
  is_cover: boolean;
  sort: number;
  restricted: boolean;
  created_by: string | null;
  created_at: string;
  url: string | null;
};

async function sign(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const supabase = await createClient();
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await supabase.storage.from("finanzas").createSignedUrls(paths.slice(i, i + 100), 60 * 60);
    for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  }
  return out;
}

export async function loadFiles(opts: {
  unitId?: string;
  entityType?: string;
  entityIds?: string[];
}): Promise<FinFile[]> {
  const supabase = await createClient();
  let q = supabase
    .from("fin_files")
    .select("id, entity_type, entity_id, unit_id, kind, doc_type, title, path, mime_type, is_cover, sort, restricted, created_by, created_at")
    .order("is_cover", { ascending: false })
    .order("sort")
    .order("created_at");
  if (opts.unitId) q = q.eq("unit_id", opts.unitId);
  if (opts.entityType) q = q.eq("entity_type", opts.entityType);
  if (opts.entityIds) q = q.in("entity_id", opts.entityIds.length ? opts.entityIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data } = await q;
  const rows = (data ?? []) as Omit<FinFile, "url">[];
  const urls = await sign(rows.map((r) => r.path));
  return rows.map((r) => ({ ...r, url: urls.get(r.path) ?? null }));
}

/** Foto principal de cada unidad (o la primera foto), con URL firmada. */
export async function loadCovers(unitIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!unitIds.length) return out;
  const supabase = await createClient();
  const rows: { unit_id: string | null; path: string; is_cover: boolean }[] = [];
  for (let i = 0; i < unitIds.length; i += 300) {
    const { data } = await supabase
      .from("fin_files")
      .select("unit_id, path, is_cover, sort, created_at")
      .eq("kind", "photo")
      .in("unit_id", unitIds.slice(i, i + 300))
      .order("is_cover", { ascending: false })
      .order("sort")
      .order("created_at");
    rows.push(...(data ?? []));
  }
  const first = new Map<string, string>();
  for (const r of rows) if (r.unit_id && !first.has(r.unit_id)) first.set(r.unit_id, r.path);
  const urls = await sign([...first.values()]);
  for (const [u, p] of first) {
    const url = urls.get(p);
    if (url) out.set(u, url);
  }
  return out;
}

// ------------------------------------------------- Inspecciones y defectos --
export type FinInspection = {
  id: string;
  unit_id: string;
  status: "draft" | "completed";
  inspected_at: string;
  inspector_id: string | null;
  km: number | null;
  fuel_level: string | null;
  general_state: string | null;
  exterior: string | null;
  interior: string | null;
  mechanical: string | null;
  tires: string | null;
  notes: string | null;
  completed_at: string | null;
  created_at: string;
  items: { id: string; item_id: string | null; label: string; state: "present" | "absent" | "na" | null; note: string | null; sort: number }[];
};

export async function loadInspections(unitId: string): Promise<FinInspection[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("unit_inspections")
    .select("id, unit_id, status, inspected_at, inspector_id, km, fuel_level, general_state, exterior, interior, mechanical, tires, notes, completed_at, created_at, unit_inspection_items(id, item_id, label, state, note, sort)")
    .eq("unit_id", unitId)
    .order("inspected_at", { ascending: false })
    .order("created_at", { ascending: false });
  return (data ?? []).map((r) => {
    const { unit_inspection_items, ...rest } = r as typeof r & { unit_inspection_items: FinInspection["items"] };
    return { ...rest, items: [...(unit_inspection_items ?? [])].sort((a, b) => a.sort - b.sort) } as FinInspection;
  });
}

export type FinDefect = {
  id: string;
  unit_id: string;
  inspection_id: string | null;
  area: string;
  description: string;
  priority: "low" | "medium" | "high";
  repair_needed: boolean;
  responsible_id: string | null;
  supplier_id: string | null;
  due_date: string | null;
  status: "open" | "in_progress" | "done" | "discarded";
  expense_id: string | null;
  resolved_at: string | null;
  created_at: string;
};

export async function loadDefects(
  companyId: string,
  opts: { unitId?: string; openOnly?: boolean; branchId?: string | null } = {},
): Promise<FinDefect[]> {
  const supabase = await createClient();
  let q = supabase
    .from("unit_defects")
    .select("id, unit_id, inspection_id, area, description, priority, repair_needed, responsible_id, supplier_id, due_date, status, expense_id, resolved_at, created_at")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (opts.unitId) q = q.eq("unit_id", opts.unitId);
  if (opts.openOnly) q = q.in("status", ["open", "in_progress"]);
  if (opts.branchId) q = q.eq("branch_id", opts.branchId);
  const { data } = await q;
  return (data ?? []) as FinDefect[];
}

export type FinChecklistItem = { id: string; label: string; sort: number; active: boolean };

export async function loadChecklist(): Promise<FinChecklistItem[]> {
  const supabase = await createClient();
  await supabase.rpc("fin_checklist_ensure");
  const { data } = await supabase
    .from("fin_checklist_items")
    .select("id, label, sort, active")
    .order("sort")
    .order("label");
  return data ?? [];
}

// ----------------------------------------------------------------- Historial --
export type FinAuditEntry = {
  id: number;
  table_name: string;
  record_id: string;
  unit_id: string | null;
  action: "insert" | "update" | "delete";
  changes: Record<string, unknown> | null;
  reason: string | null;
  actor_id: string | null;
  created_at: string;
};

export async function loadAudit(opts: { unitId?: string; table?: string; recordId?: string; limit?: number }): Promise<FinAuditEntry[]> {
  const supabase = await createClient();
  let q = supabase
    .from("fin_audit_log")
    .select("id, table_name, record_id, unit_id, action, changes, reason, actor_id, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(opts.limit ?? 300);
  if (opts.unitId) q = q.eq("unit_id", opts.unitId);
  if (opts.table) q = q.eq("table_name", opts.table);
  if (opts.recordId) q = q.eq("record_id", opts.recordId);
  const { data } = await q;
  return (data ?? []) as FinAuditEntry[];
}

// ------------------------------------------------------------------- Helpers --
export function groupByUnit<T extends { unit_id: string | null }>(rows: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const e of rows) {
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
