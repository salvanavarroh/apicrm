import "server-only";

import {
  accountBalances,
  consolidate,
  CURRENCIES,
  obligations,
  panelSummary,
  type Balance,
  type Currency,
  type PanelSummary,
} from "./calc";
import {
  groupByUnit,
  loadAccounts,
  loadDues,
  loadExpenses,
  loadMovements,
  loadUnits,
  todayAR,
  type FinanceContext,
  type FinUnitFull,
  type FinExpenseFull,
  type FinDueFull,
} from "./data";

export type Overview = {
  today: string;
  units: FinUnitFull[];
  expenses: FinExpenseFull[];
  dues: FinDueFull[];
  summary: PanelSummary;
  /** Pendiente a cobrar/pagar por moneda. */
  pending: {
    currency: Currency;
    recCash: number;
    recCredit: number;
    recOverdue: number;
    pay: number;
    payOverdue: number;
  }[];
  balances: Balance[];
  accountsCount: number;
  unimputed: number;
  /** Ventas (unidades vendidas) con algo pendiente o sin plan de cobro. */
  pendingOps: number;
};

/**
 * Lo que muestra el Panel de Finanzas y el modo Usados del Inicio. Un solo
 * cálculo para los dos: los números tienen que coincidir.
 */
export async function loadOverview(
  ctx: FinanceContext,
  opts: { branchId?: string | null; condition?: "new" | "used" | ""; from?: string | null } = {},
): Promise<Overview> {
  const today = todayAR();
  const [unitsAll, expenses, dues, accounts] = await Promise.all([
    loadUnits(ctx.companyId, { branchId: opts.branchId }),
    loadExpenses(ctx.companyId, { branchId: opts.branchId }),
    loadDues(ctx.companyId, { branchId: opts.branchId }),
    loadAccounts(ctx.companyId),
  ]);
  const units = opts.condition ? unitsAll.filter((u) => u.condition === opts.condition) : unitsAll;
  const unitIds = new Set(units.map((u) => u.id));
  const scopedDues = opts.condition ? dues.filter((d) => !d.unit_id || unitIds.has(d.unit_id)) : dues;
  const scopedExpenses = opts.condition ? expenses.filter((e) => !e.unit_id || unitIds.has(e.unit_id)) : expenses;
  const summary = panelSummary(units, groupByUnit(expenses), today, opts.from ?? null, today);

  const obs = obligations(scopedDues, scopedExpenses, today);
  const pending = CURRENCIES.map((c) => {
    const open = obs.filter((o) => o.currency === c && o.balance > 0);
    const sum = (f: (o: (typeof open)[number]) => boolean) => open.filter(f).reduce((a, o) => a + o.balance, 0);
    return {
      currency: c,
      recCash: sum((o) => o.direction === "receivable" && !o.financed),
      recCredit: sum((o) => o.direction === "receivable" && o.financed),
      recOverdue: sum((o) => o.direction === "receivable" && o.status === "overdue"),
      pay: sum((o) => o.direction === "payable"),
      payOverdue: sum((o) => o.direction === "payable" && o.status === "overdue"),
    };
  }).filter((p) => p.recCash || p.recCredit || p.pay);

  const scopedAccounts = opts.branchId ? accounts.filter((a) => !a.branch_id || a.branch_id === opts.branchId) : accounts;
  const movements = await loadMovements(ctx.companyId, { accountIds: scopedAccounts.map((a) => a.id) });
  const balances = consolidate([...accountBalances(scopedAccounts, movements).values()]);
  const reversed = new Set(movements.map((m) => m.reverses_id).filter(Boolean));
  const unimputed = movements.filter(
    (m) => m.direction === "out" && m.category === "expense" && !m.expense_id && !m.reverses_id && !reversed.has(m.id),
  ).length;

  const soldIds = new Set(units.filter((u) => u.status === "sold" || u.status === "delivered").map((u) => u.id));
  const pendingOps = new Set(
    obs.filter((o) => o.direction === "receivable" && o.balance > 0 && o.unit_id && soldIds.has(o.unit_id)).map((o) => o.unit_id),
  ).size + units.filter((u) => u.status === "reserved").length;

  return {
    today,
    units,
    expenses,
    dues: scopedDues,
    summary,
    pending,
    balances: balances.filter((b) => b.balance !== 0 || b.currency === "ARS"),
    accountsCount: scopedAccounts.length,
    unimputed,
    pendingOps,
  };
}
