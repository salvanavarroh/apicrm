// ============================================================================
// Finanzas: cálculos puros (sin server, sin React). Los usan las pantallas y
// `scripts/test-finance.ts`.
//
// Reglas del cliente (26/11/2026):
//   · Total invertido = valor de compra del stock propio que no se vendió.
//     Las consignaciones NO son stock invertido.
//   · Margen stock propio = precio de venta − (compra + reparaciones).
//     El % es sobre lo que costó (compra + reparaciones).
//   · Margen consignación = comisión − gastos que absorbió la agencia.
//   · Margen gestoría     = lo cobrado al cliente − lo pagado al gestor.
//
// Monedas: nada se suma entre monedas. Todo resumen se devuelve agrupado por
// moneda; un gasto en otra moneda que la unidad se convierte con la cotización
// cargada EN ESE GASTO, y si no tiene, queda afuera y se avisa (`missingRate`).
// ============================================================================

export type Currency = "ARS" | "USD";
export const CURRENCIES: Currency[] = ["ARS", "USD"];

export type UnitStatus = "preparing" | "available" | "reserved" | "sold" | "returned";
export type UnitOrigin = "purchase" | "trade_in" | "consignment";

export type FinUnit = {
  id: string;
  branch_id: string;
  condition: "new" | "used";
  origin: UnitOrigin;
  status: UnitStatus;
  brand: string;
  model: string;
  version: string | null;
  year: number | null;
  plate: string | null;
  currency: Currency;
  entry_date: string;
  purchase_price: number | null;
  list_price: number | null;
  commission_type: "percent" | "fixed" | null;
  commission_value: number | null;
  sold_at: string | null;
  sale_price: number | null;
  paperwork_income: number | null;
  paperwork_currency: Currency;
};

export type FinExpense = {
  id: string;
  unit_id: string | null;
  branch_id: string | null;
  kind: "unit" | "fixed" | "variable";
  category: string;
  supplier_id: string | null;
  amount: number;
  currency: Currency;
  usd_rate: number | null;
  expense_date: string;
  due_date: string | null;
  paid_at: string | null;
  charged_to_owner: boolean;
};

const IN_STOCK: UnitStatus[] = ["preparing", "available", "reserved"];
export function isInStock(u: Pick<FinUnit, "status">): boolean {
  return IN_STOCK.includes(u.status);
}

/** Convierte entre ARS y USD con la cotización dada (pesos por dólar). */
export function convert(
  amount: number,
  from: Currency,
  to: Currency,
  usdRate: number | null,
): number | null {
  if (from === to) return amount;
  if (!usdRate || usdRate <= 0) return null;
  return from === "USD" ? amount * usdRate : amount / usdRate;
}

function num(v: number | string | null | undefined): number {
  if (v == null || v === "") return 0;
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) ? n : 0;
}

export type UnitEconomics = {
  currency: Currency;
  /** Reparaciones y otros gastos que absorbe la agencia (sin gestoría). */
  repairs: number;
  /** compra + reparaciones (stock propio). */
  cost: number;
  /** Comisión de consignación, si vendida. */
  commission: number | null;
  /** Margen de la operación (sólo si está vendida). */
  margin: number | null;
  /** % sobre costo (propio) o sobre la comisión (consignación). */
  marginPct: number | null;
  paperworkIncome: number | null;
  paperworkCost: number;
  paperworkMargin: number | null;
  /** Gastos a cargo del dueño (consignación): no tocan el margen. */
  chargedToOwner: number;
  /** Hay gastos en otra moneda sin cotización: el número está incompleto. */
  missingRate: boolean;
  daysInStock: number | null;
};

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function commissionOf(u: FinUnit): number | null {
  if (u.origin !== "consignment") return null;
  if (u.commission_value == null || !u.commission_type) return null;
  if (u.commission_type === "fixed") return num(u.commission_value);
  if (u.sale_price == null) return null;
  return (num(u.sale_price) * num(u.commission_value)) / 100;
}

export function unitEconomics(
  u: FinUnit,
  expenses: FinExpense[],
  today: string,
): UnitEconomics {
  let repairs = 0;
  let paperworkCost = 0;
  let chargedToOwner = 0;
  let missingRate = false;

  for (const e of expenses) {
    if (e.category === "gestoria") {
      const v = convert(num(e.amount), e.currency, u.paperwork_currency, e.usd_rate);
      if (v == null) missingRate = true;
      else paperworkCost += v;
      continue;
    }
    const v = convert(num(e.amount), e.currency, u.currency, e.usd_rate);
    if (v == null) {
      missingRate = true;
      continue;
    }
    if (e.charged_to_owner) chargedToOwner += v;
    else repairs += v;
  }

  const own = u.origin !== "consignment";
  const cost = own ? num(u.purchase_price) + repairs : repairs;
  const sold = u.status === "sold" && u.sale_price != null;
  const commission = commissionOf(u);

  let margin: number | null = null;
  let marginPct: number | null = null;
  if (sold) {
    if (own) {
      margin = num(u.sale_price) - cost;
      marginPct = cost > 0 ? margin / cost : null;
    } else if (commission != null) {
      margin = commission - repairs;
      marginPct = commission > 0 ? margin / commission : null;
    }
  }

  const paperworkIncome = u.paperwork_income == null ? null : num(u.paperwork_income);
  const paperworkMargin =
    paperworkIncome == null && paperworkCost === 0
      ? null
      : (paperworkIncome ?? 0) - paperworkCost;

  const end = u.status === "sold" && u.sold_at ? u.sold_at : today;
  const daysInStock = u.status === "returned" ? null : daysBetween(u.entry_date, end);

  return {
    currency: u.currency,
    repairs,
    cost,
    commission,
    margin,
    marginPct,
    paperworkIncome,
    paperworkCost,
    paperworkMargin,
    chargedToOwner,
    missingRate,
    daysInStock,
  };
}

// ----------------------------------------------------------------------------
// Resumen del panel
// ----------------------------------------------------------------------------
export type CurrencySummary = {
  currency: Currency;
  /** Stock propio sin vender: valor de compra. */
  invested: number;
  /** Ídem + reparaciones ya cargadas. */
  investedWithRepairs: number;
  ownInStock: number;
  consignmentInStock: number;
  /** Precio de lista de las consignaciones en stock (valor de terceros). */
  consignmentListValue: number;
  ownSold: { count: number; revenue: number; cost: number; margin: number; avgMarginPct: number | null };
  consignmentSold: { count: number; commissions: number; margin: number; avgMarginPct: number | null };
  avgDaysInStock: number | null;
};

export type PaperworkSummary = {
  currency: Currency;
  count: number;
  income: number;
  cost: number;
  margin: number;
};

export type PanelSummary = {
  byCurrency: CurrencySummary[];
  paperwork: PaperworkSummary[];
  missingRateUnits: number;
};

function emptyCurrency(c: Currency): CurrencySummary {
  return {
    currency: c,
    invested: 0,
    investedWithRepairs: 0,
    ownInStock: 0,
    consignmentInStock: 0,
    consignmentListValue: 0,
    ownSold: { count: 0, revenue: 0, cost: 0, margin: 0, avgMarginPct: null },
    consignmentSold: { count: 0, commissions: 0, margin: 0, avgMarginPct: null },
    avgDaysInStock: null,
  };
}

/**
 * `soldFrom`/`soldTo` (YYYY-MM-DD, inclusive) acotan las VENTAS. El stock
 * invertido es una foto de hoy y no se filtra por fecha.
 */
export function panelSummary(
  units: FinUnit[],
  expensesByUnit: Map<string, FinExpense[]>,
  today: string,
  soldFrom?: string | null,
  soldTo?: string | null,
): PanelSummary {
  const map = new Map<Currency, CurrencySummary>();
  const ownPcts = new Map<Currency, number[]>();
  const consPcts = new Map<Currency, number[]>();
  const days = new Map<Currency, number[]>();
  const pw = new Map<Currency, PaperworkSummary>();
  let missingRateUnits = 0;

  const get = (c: Currency) => {
    if (!map.has(c)) map.set(c, emptyCurrency(c));
    return map.get(c)!;
  };
  const push = (m: Map<Currency, number[]>, c: Currency, v: number) => {
    if (!m.has(c)) m.set(c, []);
    m.get(c)!.push(v);
  };

  for (const u of units) {
    const ex = unitEconomics(u, expensesByUnit.get(u.id) ?? [], today);
    if (ex.missingRate) missingRateUnits++;
    const s = get(u.currency);
    const own = u.origin !== "consignment";

    if (isInStock(u)) {
      if (own) {
        s.ownInStock++;
        s.invested += num(u.purchase_price);
        s.investedWithRepairs += ex.cost;
      } else {
        s.consignmentInStock++;
        s.consignmentListValue += num(u.list_price);
      }
      if (ex.daysInStock != null) push(days, u.currency, ex.daysInStock);
      continue;
    }

    if (u.status !== "sold" || !u.sold_at) continue;
    if (soldFrom && u.sold_at < soldFrom) continue;
    if (soldTo && u.sold_at > soldTo) continue;

    if (ex.daysInStock != null) push(days, u.currency, ex.daysInStock);
    if (own) {
      s.ownSold.count++;
      s.ownSold.revenue += num(u.sale_price);
      s.ownSold.cost += ex.cost;
      s.ownSold.margin += ex.margin ?? 0;
      if (ex.marginPct != null) push(ownPcts, u.currency, ex.marginPct);
    } else {
      s.consignmentSold.count++;
      s.consignmentSold.commissions += ex.commission ?? 0;
      s.consignmentSold.margin += ex.margin ?? 0;
      if (ex.marginPct != null) push(consPcts, u.currency, ex.marginPct);
    }

    if (ex.paperworkMargin != null) {
      const c = u.paperwork_currency;
      if (!pw.has(c)) pw.set(c, { currency: c, count: 0, income: 0, cost: 0, margin: 0 });
      const p = pw.get(c)!;
      p.count++;
      p.income += ex.paperworkIncome ?? 0;
      p.cost += ex.paperworkCost;
      p.margin += ex.paperworkMargin;
    }
  }

  const avg = (xs: number[] | undefined) =>
    xs && xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

  for (const s of map.values()) {
    // Promedio ponderado por plata: un 0km y un usado de 3 palos no pesan igual.
    s.ownSold.avgMarginPct = s.ownSold.cost > 0 ? s.ownSold.margin / s.ownSold.cost : avg(ownPcts.get(s.currency));
    s.consignmentSold.avgMarginPct =
      s.consignmentSold.commissions > 0
        ? s.consignmentSold.margin / s.consignmentSold.commissions
        : avg(consPcts.get(s.currency));
    const d = avg(days.get(s.currency));
    s.avgDaysInStock = d == null ? null : Math.round(d);
  }

  return {
    byCurrency: CURRENCIES.filter((c) => map.has(c)).map((c) => map.get(c)!),
    paperwork: CURRENCIES.filter((c) => pw.has(c)).map((c) => pw.get(c)!),
    missingRateUnits,
  };
}

// ----------------------------------------------------------------------------
// Proveedores y gastos
// ----------------------------------------------------------------------------
export type Totals = { total: number; paid: number; owed: number };

export type ExpenseBreakdown = {
  currency: Currency;
  all: Totals;
  bySupplier: Map<string | null, Totals>;
  byCategory: Map<string, Totals>;
  byKind: Record<FinExpense["kind"], Totals>;
};

const zero = (): Totals => ({ total: 0, paid: 0, owed: 0 });

export function expenseBreakdown(expenses: FinExpense[]): ExpenseBreakdown[] {
  const out = new Map<Currency, ExpenseBreakdown>();
  for (const e of expenses) {
    if (!out.has(e.currency)) {
      out.set(e.currency, {
        currency: e.currency,
        all: zero(),
        bySupplier: new Map(),
        byCategory: new Map(),
        byKind: { unit: zero(), fixed: zero(), variable: zero() },
      });
    }
    const b = out.get(e.currency)!;
    const amt = num(e.amount);
    const add = (t: Totals) => {
      t.total += amt;
      if (e.paid_at) t.paid += amt;
      else t.owed += amt;
    };
    add(b.all);
    add(b.byKind[e.kind]);
    if (!b.bySupplier.has(e.supplier_id)) b.bySupplier.set(e.supplier_id, zero());
    add(b.bySupplier.get(e.supplier_id)!);
    if (!b.byCategory.has(e.category)) b.byCategory.set(e.category, zero());
    add(b.byCategory.get(e.category)!);
  }
  return CURRENCIES.filter((c) => out.has(c)).map((c) => out.get(c)!);
}

// ----------------------------------------------------------------------------
// Cashflow: cuándo entró y salió la plata, mes a mes y por moneda.
//
//   Entradas: venta de stock propio (a la fecha de venta), comisión de
//             consignación, gestoría cobrada y recupero de gastos a cargo del
//             dueño (todo a la fecha de venta).
//   Salidas:  compra de stock propio (a la fecha de ingreso; una toma en parte
//             de pago cuenta como salida porque es valor que la agencia
//             reconoce), gastos PAGADOS a su fecha de pago.
//   Pendiente: gastos adeudados (a pagar), por fecha de vencimiento o de carga.
// ----------------------------------------------------------------------------
export type CashflowLine =
  | "sales"
  | "commissions"
  | "paperwork"
  | "recoveries"
  | "purchases"
  | "unitExpenses"
  | "fixed"
  | "variable";

export const CASHFLOW_IN: CashflowLine[] = ["sales", "commissions", "paperwork", "recoveries"];
export const CASHFLOW_OUT: CashflowLine[] = ["purchases", "unitExpenses", "fixed", "variable"];

export type CashflowMonth = {
  month: string; // YYYY-MM
  lines: Record<CashflowLine, number>;
  inflow: number;
  outflow: number;
  net: number;
  cumulative: number;
  /** Adeudado con vencimiento (o carga) en ese mes. */
  payable: number;
};

export type CashflowByCurrency = {
  currency: Currency;
  months: CashflowMonth[];
  totals: { inflow: number; outflow: number; net: number; payable: number };
};

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  const [ty, tm] = to.slice(0, 7).split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

const emptyLines = (): Record<CashflowLine, number> => ({
  sales: 0,
  commissions: 0,
  paperwork: 0,
  recoveries: 0,
  purchases: 0,
  unitExpenses: 0,
  fixed: 0,
  variable: 0,
});

export function cashflow(
  units: FinUnit[],
  expenses: FinExpense[],
  fromMonth: string,
  toMonth: string,
): CashflowByCurrency[] {
  const months = monthsBetween(fromMonth, toMonth);
  const inRange = new Set(months);
  const data = new Map<Currency, Map<string, CashflowMonth>>();

  const cell = (c: Currency, month: string) => {
    if (!data.has(c)) {
      const m = new Map<string, CashflowMonth>();
      for (const k of months) {
        m.set(k, { month: k, lines: emptyLines(), inflow: 0, outflow: 0, net: 0, cumulative: 0, payable: 0 });
      }
      data.set(c, m);
    }
    return data.get(c)!.get(month)!;
  };
  const add = (c: Currency, date: string | null, line: CashflowLine, v: number) => {
    if (!date || !v) return;
    const k = monthKey(date);
    if (!inRange.has(k)) return;
    cell(c, k).lines[line] += v;
  };

  const unitById = new Map(units.map((u) => [u.id, u]));

  for (const u of units) {
    const own = u.origin !== "consignment";
    if (own) add(u.currency, u.entry_date, "purchases", num(u.purchase_price));
    if (u.status === "sold" && u.sold_at) {
      if (own) add(u.currency, u.sold_at, "sales", num(u.sale_price));
      else add(u.currency, u.sold_at, "commissions", commissionOf(u) ?? 0);
      add(u.paperwork_currency, u.sold_at, "paperwork", num(u.paperwork_income));
    }
  }

  for (const e of expenses) {
    const amt = num(e.amount);
    if (e.paid_at) {
      const line: CashflowLine =
        e.kind === "unit" ? "unitExpenses" : e.kind === "fixed" ? "fixed" : "variable";
      add(e.currency, e.paid_at, line, amt);
    } else {
      const d = e.due_date ?? e.expense_date;
      const k = monthKey(d);
      if (inRange.has(k)) cell(e.currency, k).payable += amt;
    }
    if (e.charged_to_owner && e.unit_id) {
      const u = unitById.get(e.unit_id);
      if (u?.status === "sold" && u.sold_at) add(e.currency, u.sold_at, "recoveries", amt);
    }
  }

  return CURRENCIES.filter((c) => data.has(c)).map((c) => {
    let running = 0;
    const totals = { inflow: 0, outflow: 0, net: 0, payable: 0 };
    const list = months.map((k) => {
      const m = data.get(c)!.get(k)!;
      m.inflow = CASHFLOW_IN.reduce((a, l) => a + m.lines[l], 0);
      m.outflow = CASHFLOW_OUT.reduce((a, l) => a + m.lines[l], 0);
      m.net = m.inflow - m.outflow;
      running += m.net;
      m.cumulative = running;
      totals.inflow += m.inflow;
      totals.outflow += m.outflow;
      totals.payable += m.payable;
      return m;
    });
    totals.net = totals.inflow - totals.outflow;
    return { currency: c, months: list, totals };
  });
}
