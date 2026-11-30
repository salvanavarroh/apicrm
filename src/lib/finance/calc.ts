// ============================================================================
// Finanzas: cálculos puros (sin server, sin React). Los usan las pantallas y
// `scripts/test-finance.ts`.
//
// Reglas del cliente (26/11/2026, confirmadas en la spec de Usados):
//   · Capital invertido = valor de compra del stock propio vigente.
//     Las consignaciones NO son capital invertido.
//   · Margen stock propio = precio de venta − (compra + gastos directos).
//     El % es sobre lo que costó (compra + gastos directos).
//   · Margen consignación = comisión − gastos que absorbió la agencia.
//   · Margen gestoría     = lo cobrado al cliente − lo pagado al gestor.
//
// LA PLATA. Lo cobrado y lo pagado salen del libro de caja (`fin_movements`):
// la base mantiene `paid_amount` de cada gasto y cada deuda a partir de sus
// movimientos. Acá no se infiere nada de fechas de venta o de compra: el
// cashflow es lo que entró y salió de las cajas.
//
// Monedas: nada se suma entre monedas. Todo resumen se devuelve por moneda; un
// gasto en otra moneda que la unidad se convierte con la cotización cargada EN
// ESE GASTO, y si no tiene, queda afuera y se avisa (`missingRate`).
// ============================================================================

export type Currency = "ARS" | "USD";
export const CURRENCIES: Currency[] = ["ARS", "USD"];

export type UnitStatus =
  | "preparing"
  | "available"
  | "reserved"
  | "sold"
  | "delivered"
  | "returned"
  | "written_off";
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
  /** Fecha en que quedó saldado (lo mantiene la base). NULL = debe algo. */
  paid_at: string | null;
  /** Lo pagado, de los movimientos de caja. */
  paid_amount: number;
  charged_to_owner: boolean;
};

const IN_STOCK: UnitStatus[] = ["preparing", "available", "reserved"];
export function isInStock(u: Pick<FinUnit, "status">): boolean {
  return IN_STOCK.includes(u.status);
}

/** Vendida (entregada o no). */
export function isSold(u: Pick<FinUnit, "status">): boolean {
  return u.status === "sold" || u.status === "delivered";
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

const round2 = (n: number) => Math.round(n * 100) / 100;

// ----------------------------------------------------------------------------
// Economía de una unidad
// ----------------------------------------------------------------------------
export type UnitEconomics = {
  currency: Currency;
  /** Gastos directos que absorbe la agencia (sin gestoría ni lo del dueño). */
  repairs: number;
  /** compra + gastos directos (stock propio). En consignación, los gastos. */
  cost: number;
  /** Comisión de consignación, si vendida (o si es fija). */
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
  /** Consignación vendida: lo que le corresponde al dueño. */
  consignorPayout: number | null;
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
  return round2((num(u.sale_price) * num(u.commission_value)) / 100);
}

export function unitEconomics(
  u: FinUnit & { consignor_payout_override?: number | null },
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
  const sold = isSold(u) && u.sale_price != null;
  const commission = commissionOf(u);

  let margin: number | null = null;
  let marginPct: number | null = null;
  let consignorPayout: number | null = null;
  if (sold) {
    if (own) {
      margin = num(u.sale_price) - cost;
      marginPct = cost > 0 ? margin / cost : null;
    } else if (commission != null) {
      margin = commission - repairs;
      marginPct = commission > 0 ? margin / commission : null;
      consignorPayout =
        u.consignor_payout_override != null
          ? num(u.consignor_payout_override)
          : Math.max(0, round2(num(u.sale_price) - commission - chargedToOwner));
    }
  }

  const paperworkIncome = u.paperwork_income == null ? null : num(u.paperwork_income);
  const paperworkMargin =
    paperworkIncome == null && paperworkCost === 0
      ? null
      : (paperworkIncome ?? 0) - paperworkCost;

  const end = isSold(u) && u.sold_at ? u.sold_at : today;
  const daysInStock =
    u.status === "returned" || u.status === "written_off" ? null : daysBetween(u.entry_date, end);

  return {
    currency: u.currency,
    repairs: round2(repairs),
    cost: round2(cost),
    commission,
    margin: margin == null ? null : round2(margin),
    marginPct,
    paperworkIncome,
    paperworkCost: round2(paperworkCost),
    paperworkMargin: paperworkMargin == null ? null : round2(paperworkMargin),
    chargedToOwner: round2(chargedToOwner),
    consignorPayout,
    missingRate,
    daysInStock,
  };
}

/**
 * Margen esperado de una unidad en stock, si se vende al precio de lista.
 * Propio: lista − costo. Consignación: la comisión al precio de lista − gastos.
 */
export function expectedMargin(u: FinUnit, ex: UnitEconomics): number | null {
  if (isSold(u) || u.list_price == null) return null;
  if (u.origin !== "consignment") return round2(u.list_price - ex.cost);
  const c = commissionOf({ ...u, sale_price: u.list_price });
  return c == null ? null : round2(c - ex.repairs);
}

// ----------------------------------------------------------------------------
// Resumen del panel
// ----------------------------------------------------------------------------
export type CurrencySummary = {
  currency: Currency;
  /** Stock propio vigente: valor de compra. */
  invested: number;
  /** Ídem + gastos directos ya cargados. */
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

export type StatusCounts = Record<"preparing" | "available" | "reserved" | "soldInPeriod", number>;

export type PanelSummary = {
  byCurrency: CurrencySummary[];
  paperwork: PaperworkSummary[];
  counts: StatusCounts & { own: number; consignment: number };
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
  const counts = { preparing: 0, available: 0, reserved: 0, soldInPeriod: 0, own: 0, consignment: 0 };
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
    const own = u.origin !== "consignment";

    if (isInStock(u)) {
      const s = get(u.currency);
      counts[u.status as "preparing" | "available" | "reserved"]++;
      if (own) {
        counts.own++;
        s.ownInStock++;
        s.invested += num(u.purchase_price);
        s.investedWithRepairs += ex.cost;
      } else {
        counts.consignment++;
        s.consignmentInStock++;
        s.consignmentListValue += num(u.list_price);
      }
      if (ex.daysInStock != null) push(days, u.currency, ex.daysInStock);
      continue;
    }

    if (!isSold(u) || !u.sold_at) continue;
    if (soldFrom && u.sold_at < soldFrom) continue;
    if (soldTo && u.sold_at > soldTo) continue;

    const s = get(u.currency);
    counts.soldInPeriod++;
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
    counts,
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

/** Lo que falta pagar de un gasto (nunca negativo). */
export function expenseBalance(e: Pick<FinExpense, "amount" | "paid_amount">): number {
  return Math.max(0, round2(num(e.amount) - num(e.paid_amount)));
}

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
    const paid = Math.min(num(e.paid_amount), amt);
    const add = (t: Totals) => {
      t.total += amt;
      t.paid += paid;
      t.owed += amt - paid;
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
// Cuentas por cobrar y por pagar
// ----------------------------------------------------------------------------
export type DueSource =
  | "deposit"
  | "sale"
  | "paperwork"
  | "commission"
  | "purchase"
  | "consignor"
  | "loan"
  | "other";

export type FinDue = {
  id: string;
  direction: "receivable" | "payable";
  source: DueSource;
  unit_id: string | null;
  loan_id: string | null;
  branch_id: string | null;
  currency: Currency;
  amount: number;
  due_date: string | null;
  financed: boolean;
  installment_no: number | null;
  capital: number | null;
  interest: number | null;
  paid_amount: number;
  paid_at: string | null;
  cancelled_at: string | null;
  counterparty: string | null;
  description: string | null;
};

export type DueStatus = "pending" | "partial" | "paid" | "overdue" | "cancelled";

export function dueBalance(d: Pick<FinDue, "amount" | "paid_amount" | "cancelled_at">): number {
  if (d.cancelled_at) return 0;
  return Math.max(0, round2(num(d.amount) - num(d.paid_amount)));
}

export function dueStatus(
  d: Pick<FinDue, "amount" | "paid_amount" | "cancelled_at" | "due_date">,
  today: string,
): DueStatus {
  if (d.cancelled_at) return "cancelled";
  const bal = dueBalance(d);
  if (bal <= 0) return "paid";
  if (d.due_date && d.due_date < today) return "overdue";
  return num(d.paid_amount) > 0 ? "partial" : "pending";
}

/** Estado de una deuda cualquiera (gasto o fin_due) con su saldo. */
export type Obligation = {
  key: string;
  kind: "expense" | "due";
  id: string;
  direction: "receivable" | "payable";
  source: DueSource | "expense";
  currency: Currency;
  amount: number;
  paid: number;
  balance: number;
  date: string | null;
  status: DueStatus;
  financed: boolean;
  unit_id: string | null;
  branch_id: string | null;
  counterparty: string | null;
  description: string | null;
  supplier_id: string | null;
};

export function obligations(
  dues: FinDue[],
  expenses: (FinExpense & { description?: string | null })[],
  today: string,
): Obligation[] {
  const out: Obligation[] = [];
  for (const d of dues) {
    if (d.cancelled_at) continue;
    out.push({
      key: `due:${d.id}`,
      kind: "due",
      id: d.id,
      direction: d.direction,
      source: d.source,
      currency: d.currency,
      amount: num(d.amount),
      paid: num(d.paid_amount),
      balance: dueBalance(d),
      date: d.due_date,
      status: dueStatus(d, today),
      financed: d.financed || d.source === "loan",
      unit_id: d.unit_id,
      branch_id: d.branch_id,
      counterparty: d.counterparty,
      description: d.description,
      supplier_id: null,
    });
  }
  for (const e of expenses) {
    const date = e.due_date ?? e.expense_date;
    const bal = expenseBalance(e);
    out.push({
      key: `exp:${e.id}`,
      kind: "expense",
      id: e.id,
      direction: "payable",
      source: "expense",
      currency: e.currency,
      amount: num(e.amount),
      paid: num(e.paid_amount),
      balance: bal,
      date,
      status:
        bal <= 0 ? "paid" : date < today && e.due_date ? "overdue" : num(e.paid_amount) > 0 ? "partial" : "pending",
      financed: false,
      unit_id: e.unit_id,
      branch_id: e.branch_id,
      counterparty: null,
      description: e.description ?? null,
      supplier_id: e.supplier_id,
    });
  }
  return out;
}

export type CollectionState = "none" | "unplanned" | "pending" | "partial" | "overdue" | "paid";

/**
 * Cómo viene el cobro de una venta. Lo planificado son las cuotas/contado y
 * señas de la unidad (y el capital de un crédito otorgado para esa venta).
 */
export function saleCollection(
  u: Pick<FinUnit, "status" | "sale_price" | "origin"> & { sale_collected_by?: string | null },
  unitDues: FinDue[],
  today: string,
): { state: CollectionState; planned: number; collected: number; pending: number; unplanned: number; overdue: number } {
  const relevant = unitDues.filter(
    (d) => d.direction === "receivable" && !d.cancelled_at && (d.source === "sale" || d.source === "deposit" || d.source === "loan"),
  );
  let planned = 0;
  let collected = 0;
  let overdue = 0;
  for (const d of relevant) {
    const base = d.source === "loan" ? num(d.capital ?? d.amount) : num(d.amount);
    const paid = d.source === "loan" ? Math.min(num(d.paid_amount), base) : num(d.paid_amount);
    planned += base;
    collected += Math.min(paid, base);
    if (dueStatus(d, today) === "overdue") overdue += dueBalance(d);
  }
  const sold = isSold(u);
  // Consignación que cobra el dueño: la venta no pasa por la agencia.
  const ownerCollects = u.origin === "consignment" && u.sale_collected_by === "owner";
  const price = sold && !ownerCollects ? num(u.sale_price) : 0;
  const unplanned = Math.max(0, round2(price - planned));
  const pending = Math.max(0, round2(planned - collected));
  let state: CollectionState;
  if (!sold || ownerCollects) state = relevant.length ? (pending > 0 ? "partial" : "paid") : "none";
  else if (overdue > 0) state = "overdue";
  else if (pending <= 0 && unplanned <= 0) state = "paid";
  else if (planned === 0) state = "unplanned";
  else if (collected > 0) state = "partial";
  else state = "pending";
  return {
    state,
    planned: round2(planned),
    collected: round2(collected),
    pending,
    unplanned,
    overdue: round2(overdue),
  };
}

// ----------------------------------------------------------------------------
// Cajas y libro de movimientos
// ----------------------------------------------------------------------------
export type MovementCategory =
  | "sale"
  | "deposit"
  | "installment"
  | "paperwork"
  | "commission"
  | "purchase"
  | "expense"
  | "consignor"
  | "loan"
  | "capital"
  | "withdrawal"
  | "transfer"
  | "exchange"
  | "adjustment"
  | "other";

export type FinMovement = {
  id: string;
  account_id: string | null;
  branch_id: string | null;
  direction: "in" | "out";
  amount: number;
  currency: Currency;
  op_date: string;
  cash_date: string;
  category: MovementCategory;
  method: string;
  concept: string | null;
  counterparty: string | null;
  unit_id: string | null;
  expense_id: string | null;
  due_id: string | null;
  loan_id: string | null;
  supplier_id: string | null;
  trade_in_unit_id: string | null;
  transfer_group: string | null;
  reverses_id: string | null;
  usd_rate: number | null;
  reconciled_at: string | null;
  created_by: string | null;
  created_at: string;
  notes: string | null;
};

export type FinAccount = {
  id: string;
  name: string;
  branch_id: string | null;
  kind: "cash" | "bank" | "other";
  responsible_id: string | null;
  visibility: "admins" | "branch";
  opening_date: string;
  opening_ars: number;
  opening_usd: number;
  locked_until: string | null;
  active: boolean;
  sort: number;
  notes: string | null;
};

export function openingOf(a: FinAccount, c: Currency): number {
  return num(c === "USD" ? a.opening_usd : a.opening_ars);
}

/** Signo de un movimiento en el saldo de su caja. */
export function signed(m: Pick<FinMovement, "direction" | "amount">): number {
  return m.direction === "in" ? num(m.amount) : -num(m.amount);
}

export type Balance = { currency: Currency; opening: number; inflow: number; outflow: number; balance: number };

/**
 * Saldo de cada caja por moneda, a una fecha (inclusive) o a hoy. Las permutas
 * (sin caja) no entran: no son plata.
 */
export function accountBalances(
  accounts: FinAccount[],
  movements: FinMovement[],
  upTo?: string | null,
): Map<string, Balance[]> {
  const out = new Map<string, Balance[]>();
  for (const a of accounts) {
    out.set(
      a.id,
      CURRENCIES.map((c) => {
        const o = !upTo || a.opening_date <= upTo ? openingOf(a, c) : 0;
        return { currency: c, opening: o, inflow: 0, outflow: 0, balance: o };
      }),
    );
  }
  for (const m of movements) {
    if (!m.account_id || (upTo && m.cash_date > upTo)) continue;
    const b = out.get(m.account_id)?.find((x) => x.currency === m.currency);
    if (!b) continue;
    if (m.direction === "in") b.inflow += num(m.amount);
    else b.outflow += num(m.amount);
    b.balance = round2(b.balance + signed(m));
  }
  return out;
}

/** Suma por moneda de los saldos de varias cajas (la "Caja general"). */
export function consolidate(balances: Balance[][]): Balance[] {
  return CURRENCIES.map((c) => {
    const t = { currency: c, opening: 0, inflow: 0, outflow: 0, balance: 0 };
    for (const bs of balances) {
      const b = bs.find((x) => x.currency === c);
      if (!b) continue;
      t.opening += b.opening;
      t.inflow += b.inflow;
      t.outflow += b.outflow;
      t.balance += b.balance;
    }
    return { ...t, opening: round2(t.opening), inflow: round2(t.inflow), outflow: round2(t.outflow), balance: round2(t.balance) };
  });
}

/**
 * Transferencias internas a un conjunto de cajas: las dos patas están adentro y
 * en la misma moneda. En los totales de ingresos/egresos de ese conjunto no
 * cuentan (no es plata que entró o salió), aunque sí mueven el saldo de cada
 * caja por separado.
 */
export function internalTransferIds(movements: FinMovement[], accountIds: Set<string>): Set<string> {
  const groups = new Map<string, FinMovement[]>();
  for (const m of movements) {
    if (!m.transfer_group || m.category !== "transfer") continue;
    if (!groups.has(m.transfer_group)) groups.set(m.transfer_group, []);
    groups.get(m.transfer_group)!.push(m);
  }
  const out = new Set<string>();
  for (const legs of groups.values()) {
    const inside = legs.every((l) => l.account_id && accountIds.has(l.account_id));
    const sameCurrency = legs.every((l) => l.currency === legs[0].currency);
    if (inside && sameCurrency && legs.length >= 2) for (const l of legs) out.add(l.id);
  }
  return out;
}

// ----------------------------------------------------------------------------
// Cashflow: lo que entró y salió de las cajas, mes a mes y por moneda, más la
// proyección de lo que falta cobrar y pagar.
// ----------------------------------------------------------------------------
export const CASHFLOW_IN: MovementCategory[] = [
  "sale", "deposit", "installment", "paperwork", "commission", "loan", "capital", "exchange", "transfer", "adjustment", "other",
];
export const CASHFLOW_OUT: MovementCategory[] = [
  "purchase", "expense", "consignor", "loan", "withdrawal", "exchange", "transfer", "adjustment", "other",
];

export type CashflowMonth = {
  month: string; // YYYY-MM
  opening: number;
  /** Saldo inicial de cajas abiertas ese mes. */
  accountOpenings: number;
  in: Partial<Record<MovementCategory, number>>;
  out: Partial<Record<MovementCategory, number>>;
  inflow: number;
  outflow: number;
  net: number;
  closing: number;
  /** Proyección: lo pendiente con vencimiento en el mes (lo vencido, en el mes actual). */
  expectedIn: number;
  expectedOut: number;
  /** Saldo final + lo esperado acumulado desde el mes actual. */
  projected: number | null;
};

export type CashflowByCurrency = {
  currency: Currency;
  months: CashflowMonth[];
  totals: { inflow: number; outflow: number; net: number; expectedIn: number; expectedOut: number; overdueIn: number; overdueOut: number };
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

export function cashflow(opts: {
  accounts: FinAccount[];
  movements: FinMovement[];
  obligations: Obligation[];
  fromMonth: string;
  toMonth: string;
  today: string;
}): CashflowByCurrency[] {
  const { accounts, movements, fromMonth, toMonth, today } = opts;
  const months = monthsBetween(fromMonth, toMonth);
  const first = `${months[0]}-01`;
  const current = monthKey(today);
  const accIds = new Set(accounts.map((a) => a.id));
  const internal = internalTransferIds(movements, accIds);
  const cash = movements.filter((m) => m.account_id && accIds.has(m.account_id));
  // Una reversa resta de la línea del movimiento original (no suma del otro lado).
  const byId = new Map(movements.map((m) => [m.id, m]));

  return CURRENCIES.map((c) => {
    let opening = 0;
    for (const a of accounts) if (a.opening_date < first) opening += openingOf(a, c);
    for (const m of cash) if (m.currency === c && m.cash_date < first) opening += signed(m);

    const cells = new Map<string, CashflowMonth>(
      months.map((k) => [
        k,
        { month: k, opening: 0, accountOpenings: 0, in: {}, out: {}, inflow: 0, outflow: 0, net: 0, closing: 0, expectedIn: 0, expectedOut: 0, projected: null },
      ]),
    );
    for (const a of accounts) {
      if (a.opening_date < first) continue;
      const cell = cells.get(monthKey(a.opening_date));
      if (cell) cell.accountOpenings += openingOf(a, c);
    }
    for (const m of cash) {
      if (m.currency !== c || m.cash_date < first) continue;
      const cell = cells.get(monthKey(m.cash_date));
      if (!cell || internal.has(m.id)) continue;
      const orig = m.reverses_id ? byId.get(m.reverses_id) : null;
      const side = orig ? orig.direction : m.direction;
      const v = orig ? -num(m.amount) : num(m.amount);
      const bucket = side === "in" ? cell.in : cell.out;
      bucket[m.category] = round2((bucket[m.category] ?? 0) + v);
    }

    let overdueIn = 0;
    let overdueOut = 0;
    for (const o of opts.obligations) {
      if (o.currency !== c || o.balance <= 0) continue;
      const k = o.date ? monthKey(o.date) : current;
      const target = k < current ? current : k;
      if (k < current || (o.date && o.date < today)) {
        if (o.direction === "receivable") overdueIn += o.balance;
        else overdueOut += o.balance;
      }
      const cell = cells.get(target);
      if (!cell) continue;
      if (o.direction === "receivable") cell.expectedIn += o.balance;
      else cell.expectedOut += o.balance;
    }

    let running = opening;
    let proj: number | null = null;
    const totals = { inflow: 0, outflow: 0, net: 0, expectedIn: 0, expectedOut: 0, overdueIn: round2(overdueIn), overdueOut: round2(overdueOut) };
    const list = months.map((k) => {
      const cell = cells.get(k)!;
      cell.opening = round2(running);
      cell.inflow = round2(Object.values(cell.in).reduce((a, b) => a + (b ?? 0), 0));
      cell.outflow = round2(Object.values(cell.out).reduce((a, b) => a + (b ?? 0), 0));
      cell.net = round2(cell.inflow - cell.outflow);
      cell.closing = round2(running + cell.accountOpenings + cell.net);
      running = cell.closing;
      cell.expectedIn = round2(cell.expectedIn);
      cell.expectedOut = round2(cell.expectedOut);
      // Proyección desde el mes actual: el saldo real + lo que vence (lo vencido
      // se cuenta en el mes actual) + lo que efectivamente se mueva después.
      if (k >= current) {
        proj = (proj == null ? cell.closing : proj + cell.accountOpenings + cell.net) + cell.expectedIn - cell.expectedOut;
        cell.projected = round2(proj);
      }
      totals.inflow += cell.inflow;
      totals.outflow += cell.outflow;
      totals.expectedIn += cell.expectedIn;
      totals.expectedOut += cell.expectedOut;
      return cell;
    });
    totals.inflow = round2(totals.inflow);
    totals.outflow = round2(totals.outflow);
    totals.net = round2(totals.inflow - totals.outflow);
    totals.expectedIn = round2(totals.expectedIn);
    totals.expectedOut = round2(totals.expectedOut);
    const used =
      opening !== 0 ||
      list.some((m) => m.inflow || m.outflow || m.accountOpenings || m.expectedIn || m.expectedOut);
    return used ? { currency: c, months: list, totals } : null;
  }).filter((x): x is CashflowByCurrency => x != null);
}

/** Cotización vigente a una fecha: la última cargada en o antes de esa fecha. */
export function rateAt(rates: { rate_date: string; usd_rate: number }[], date: string): number | null {
  let best: { rate_date: string; usd_rate: number } | null = null;
  for (const r of rates) {
    if (r.rate_date <= date && (!best || r.rate_date > best.rate_date)) best = r;
  }
  return best ? num(best.usd_rate) : null;
}

// ----------------------------------------------------------------------------
// Créditos: cronograma de cuotas (sistema francés) para proponer al cargar.
// ----------------------------------------------------------------------------
export function frenchSchedule(
  principal: number,
  annualRatePct: number,
  n: number,
  firstDue: string,
): { installment_no: number; due_date: string; amount: number; capital: number; interest: number }[] {
  const i = annualRatePct / 100 / 12;
  const payment = i === 0 ? principal / n : (principal * i) / (1 - Math.pow(1 + i, -n));
  const [y, m, d] = firstDue.split("-").map(Number);
  let balance = principal;
  const out = [];
  for (let k = 0; k < n; k++) {
    const interest = round2(balance * i);
    let capital = round2(payment - interest);
    if (k === n - 1) capital = round2(balance);
    balance = round2(balance - capital);
    const due = new Date(Date.UTC(y, m - 1 + k, 1));
    const last = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0)).getUTCDate();
    due.setUTCDate(Math.min(d, last));
    out.push({
      installment_no: k + 1,
      due_date: due.toISOString().slice(0, 10),
      amount: round2(capital + interest),
      capital,
      interest,
    });
  }
  return out;
}
