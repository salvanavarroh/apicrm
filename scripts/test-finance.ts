/**
 * Test de los cálculos de Finanzas (márgenes, panel, cashflow) y del parser de
 * importación. Sin framework: `pnpm test:finance`. Sale con código != 0 si falla.
 */
import {
  accountBalances,
  cashflow,
  consolidate,
  dueStatus,
  expectedMargin,
  expenseBreakdown,
  frenchSchedule,
  internalTransferIds,
  obligations,
  panelSummary,
  rateAt,
  saleCollection,
  unitEconomics,
  type FinAccount,
  type FinDue,
  type FinExpense,
  type FinMovement,
  type FinUnit,
} from "@/lib/finance/calc";
import { guessMapping, normalizeImportRow, parseAmount, parseDate } from "@/lib/finance/import";

let failed = 0;
let passed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed++;
  else {
    failed++;
    console.error(`✗ ${name}\n   esperado: ${JSON.stringify(want)}\n   obtenido: ${JSON.stringify(got)}`);
  }
}
const close = (a: number | null, b: number) => a != null && Math.abs(a - b) < 1e-6;

const TODAY = "2026-11-26";

function unit(over: Partial<FinUnit>): FinUnit {
  return {
    id: "u1",
    branch_id: "b1",
    condition: "used",
    origin: "purchase",
    status: "available",
    brand: "VW",
    model: "Gol",
    version: null,
    year: 2019,
    plate: null,
    currency: "ARS",
    entry_date: "2026-09-01",
    purchase_price: 10_000_000,
    list_price: 13_000_000,
    commission_type: null,
    commission_value: null,
    sold_at: null,
    sale_price: null,
    paperwork_income: null,
    paperwork_currency: "ARS",
    ...over,
  };
}

function exp(over: Partial<FinExpense>): FinExpense {
  return {
    id: Math.random().toString(36).slice(2),
    unit_id: "u1",
    branch_id: "b1",
    kind: "unit",
    category: "mecanico",
    supplier_id: null,
    amount: 500_000,
    currency: "ARS",
    usd_rate: null,
    expense_date: "2026-09-05",
    due_date: null,
    paid_at: "2026-09-05",
    paid_amount: over.paid_at === null ? 0 : (over.amount ?? 500_000),
    charged_to_owner: false,
    ...over,
  };
}

// ---------------------------------------------------------- stock propio --
{
  const u = unit({ status: "sold", sold_at: "2026-10-01", sale_price: 12_500_000 });
  const ex = unitEconomics(
    u,
    [exp({ amount: 500_000 }), exp({ category: "chapista", amount: 300_000 }), exp({ category: "gestoria", amount: 200_000 })],
    TODAY,
  );
  eq("propio: reparaciones sin gestoría", ex.repairs, 800_000);
  eq("propio: costo = compra + reparaciones", ex.cost, 10_800_000);
  eq("propio: margen = venta − costo", ex.margin, 1_700_000);
  eq("propio: % sobre costo", close(ex.marginPct, 1_700_000 / 10_800_000), true);
  eq("propio: días en stock hasta la venta", ex.daysInStock, 30);
  eq("propio: gestoría sin cobrar → margen negativo", ex.paperworkMargin, -200_000);
}

// ---------------------------------------------------------- consignación --
{
  const u = unit({
    origin: "consignment",
    purchase_price: null,
    commission_type: "percent",
    commission_value: 5,
    status: "sold",
    sold_at: "2026-10-10",
    sale_price: 20_000_000,
  });
  const ex = unitEconomics(
    u,
    [exp({ amount: 150_000 }), exp({ amount: 400_000, charged_to_owner: true })],
    TODAY,
  );
  eq("consignación: comisión 5%", ex.commission, 1_000_000);
  eq("consignación: gasto a cargo del dueño no resta", ex.margin, 850_000);
  eq("consignación: % sobre la comisión", close(ex.marginPct, 0.85), true);
  eq("consignación: a cargo del dueño separado", ex.chargedToOwner, 400_000);

  const fixed = unitEconomics({ ...u, commission_type: "fixed", commission_value: 700_000 }, [], TODAY);
  eq("consignación: comisión fija", fixed.margin, 700_000);
}

// --------------------------------------------------------------- monedas --
{
  const u = unit({ currency: "USD", purchase_price: 10_000, status: "sold", sold_at: "2026-10-01", sale_price: 12_000 });
  const withRate = unitEconomics(u, [exp({ amount: 1_000_000, currency: "ARS", usd_rate: 1_000 })], TODAY);
  eq("USD: gasto en pesos convertido con su cotización", withRate.margin, 1_000);
  const noRate = unitEconomics(u, [exp({ amount: 1_000_000, currency: "ARS" })], TODAY);
  eq("USD: sin cotización avisa", noRate.missingRate, true);
  eq("USD: sin cotización no suma", noRate.margin, 2_000);
}

// ----------------------------------------------------------------- panel --
{
  const units = [
    unit({ id: "a" }), // en stock, propio
    unit({ id: "b", origin: "consignment", purchase_price: null, commission_type: "percent", commission_value: 5, list_price: 20_000_000 }),
    unit({ id: "c", status: "sold", sold_at: "2026-10-01", sale_price: 12_000_000 }),
    unit({ id: "d", status: "sold", sold_at: "2025-01-01", sale_price: 99_000_000 }), // fuera de período
    unit({ id: "e", currency: "USD", purchase_price: 8_000 }),
  ];
  const byUnit = new Map([["a", [exp({ unit_id: "a", amount: 1_000_000 })]]]);
  const s = panelSummary(units, byUnit, TODAY, "2026-01-01", TODAY);
  const ars = s.byCurrency.find((x) => x.currency === "ARS")!;
  eq("panel: invertido = sólo compra del propio en stock", ars.invested, 10_000_000);
  eq("panel: invertido con reparaciones", ars.investedWithRepairs, 11_000_000);
  eq("panel: consignación no es invertido", ars.consignmentInStock, 1);
  eq("panel: ventas del período", ars.ownSold.count, 1);
  eq("panel: margen del período", ars.ownSold.margin, 2_000_000);
  eq("panel: monedas separadas", s.byCurrency.map((x) => x.currency), ["ARS", "USD"]);
  eq("panel: USD aparte", s.byCurrency[1].invested, 8_000);
}

// ------------------------------------------------------------ cajas/ledger --
function acc(over: Partial<FinAccount>): FinAccount {
  return {
    id: "a1", name: "Caja", branch_id: null, kind: "cash", responsible_id: null, visibility: "branch",
    opening_date: "2026-08-01", opening_ars: 0, opening_usd: 0, locked_until: null, active: true, sort: 0, notes: null,
    ...over,
  };
}
let mid = 0;
function mov(over: Partial<FinMovement>): FinMovement {
  return {
    id: `m${++mid}`, account_id: "a1", branch_id: null, direction: "in", amount: 100, currency: "ARS",
    op_date: "2026-09-01", cash_date: "2026-09-01", category: "other", method: "cash", concept: null,
    counterparty: null, unit_id: null, expense_id: null, due_id: null, loan_id: null, supplier_id: null,
    trade_in_unit_id: null, transfer_group: null, reverses_id: null, usd_rate: null, reconciled_at: null,
    created_by: null, created_at: "2026-09-01T00:00:00Z", notes: null,
    ...over,
  };
}
function due(over: Partial<FinDue>): FinDue {
  return {
    id: Math.random().toString(36).slice(2), direction: "receivable", source: "sale", unit_id: "u1", loan_id: null,
    branch_id: null, currency: "ARS", amount: 1000, due_date: "2026-12-10", financed: false, installment_no: null,
    capital: null, interest: null, paid_amount: 0, paid_at: null, cancelled_at: null, counterparty: null, description: null,
    ...over,
  };
}
{
  const a1 = acc({ id: "a1", opening_ars: 1_000 });
  const a2 = acc({ id: "a2", opening_usd: 50 });
  const sale = mov({ direction: "in", amount: 5_000, category: "sale", cash_date: "2026-09-10" });
  const exp1 = mov({ direction: "out", amount: 300, category: "expense", cash_date: "2026-09-12" });
  const rev = mov({ direction: "in", amount: 300, category: "expense", cash_date: "2026-09-13", reverses_id: exp1.id });
  const tOut = mov({ direction: "out", amount: 200, category: "transfer", transfer_group: "g1", cash_date: "2026-10-01" });
  const tIn = mov({ account_id: "a2", direction: "in", amount: 200, category: "transfer", transfer_group: "g1", cash_date: "2026-10-01" });
  const trade = mov({ account_id: null, method: "trade_in", direction: "in", amount: 9_999, category: "sale" });
  const fut = mov({ direction: "out", amount: 100, category: "withdrawal", cash_date: "2026-10-20" });
  const movs = [sale, exp1, rev, tOut, tIn, trade, fut];

  const bal = accountBalances([a1, a2], movs);
  const ars1 = bal.get("a1")!.find((b) => b.currency === "ARS")!;
  eq("caja: saldo = apertura + movimientos (la permuta no es plata)", ars1.balance, 1_000 + 5_000 - 300 + 300 - 200 - 100);
  eq("caja: saldo a una fecha", accountBalances([a1], movs, "2026-09-30").get("a1")![0].balance, 1_000 + 5_000);
  const tot = consolidate([...bal.values()]);
  eq("caja general = suma de cajas por moneda", tot.find((b) => b.currency === "ARS")!.balance, 1_000 + 5_000 - 300 + 300 - 100);
  eq("caja general USD separado", tot.find((b) => b.currency === "USD")!.balance, 50);
  eq("transferencia interna detectada", [...internalTransferIds(movs, new Set(["a1", "a2"]))].sort(), [tIn.id, tOut.id].sort());
  eq("transferencia con una sola caja elegida: no es interna", internalTransferIds(movs, new Set(["a1"])).size, 0);

  const obs = obligations(
    [due({ amount: 2_000, due_date: "2026-10-05" }), due({ direction: "payable", source: "consignor", amount: 700, due_date: "2026-11-15" })],
    [exp({ id: "e9", unit_id: null, kind: "fixed", amount: 400, paid_at: null, paid_amount: 100, expense_date: "2026-11-01", due_date: "2026-11-10" })],
    "2026-10-15",
  );
  eq("obligaciones: saldo de gasto con pago parcial", obs.find((o) => o.id === "e9")!.balance, 300);

  const [cf] = cashflow({ accounts: [a1, a2], movements: movs, obligations: obs, fromMonth: "2026-09", toMonth: "2026-11", today: "2026-10-15" });
  const [sep, oct, nov] = cf.months;
  eq("cashflow: saldo inicial = aperturas anteriores", sep.opening, 1_000);
  eq("cashflow: cobro de venta en sept", sep.in.sale, 5_000);
  eq("cashflow: la reversa resta de la línea original", sep.out.expense, 0);
  eq("cashflow: la permuta no es caja", sep.inflow, 5_000);
  eq("cashflow: transferencia interna no infla ingresos/egresos", oct.out.transfer ?? 0, 0);
  eq("cashflow: retiro en oct", oct.outflow, 100);
  eq("cashflow: saldo final oct", oct.closing, 1_000 + 5_000 - 100);
  eq("cashflow: lo vencido se proyecta en el mes actual", oct.expectedIn, 2_000);
  eq("cashflow: pagos de nov proyectados", nov.expectedOut, 700 + 300);
  eq("cashflow: proyección acumulada", nov.projected, oct.closing + 2_000 - 1_000);
  eq("cashflow: vencido a cobrar", cf.totals.overdueIn, 2_000);

  const one = cashflow({ accounts: [a1], movements: movs, obligations: [], fromMonth: "2026-10", toMonth: "2026-10", today: "2026-10-15" });
  eq("cashflow de una caja: la transferencia sí sale", one[0].months[0].out.transfer, 200);
}

// ----------------------------------------------------------- cobro de venta --
{
  const sold = unit({ status: "sold", sold_at: "2026-10-01", sale_price: 10_000 });
  const c1 = saleCollection(sold, [], "2026-10-15");
  eq("venta sin plan de cobro", [c1.state, c1.unplanned], ["unplanned", 10_000]);
  const dues = [
    due({ source: "deposit", amount: 1_000, paid_amount: 1_000, due_date: "2026-09-20" }),
    due({ amount: 4_000, paid_amount: 1_000, due_date: "2026-10-01" }),
    due({ source: "loan", loan_id: "l1", amount: 1_200, capital: 1_000, interest: 200, financed: true, due_date: "2026-12-01" }),
  ];
  const c2 = saleCollection(sold, dues, "2026-10-15");
  eq("cobro: planificado (crédito por capital)", c2.planned, 6_000);
  eq("cobro: falta planificar", c2.unplanned, 4_000);
  eq("cobro: vencido", [c2.state, c2.overdue], ["overdue", 3_000]);
  eq("estado de cuota", dueStatus(due({ amount: 10, paid_amount: 4, due_date: "2026-12-01" }), "2026-10-15"), "partial");
  const own = unit({ origin: "consignment", purchase_price: null, commission_type: "percent", commission_value: 5, status: "sold", sold_at: "2026-10-01", sale_price: 10_000 });
  eq("consignación que cobra el dueño: la venta no se cobra por la agencia", saleCollection({ ...own, sale_collected_by: "owner" }, [], "2026-10-15").state, "none");
}

// ---------------------------------------------------- consignante y esperado --
{
  const u = unit({ origin: "consignment", purchase_price: null, commission_type: "percent", commission_value: 5, status: "sold", sold_at: "2026-10-10", sale_price: 20_000_000 });
  const ex = unitEconomics(u, [exp({ amount: 100_000, charged_to_owner: true }), exp({ amount: 50_000 })], TODAY);
  eq("consignante: venta − comisión − gastos del dueño", ex.consignorPayout, 20_000_000 - 1_000_000 - 100_000);
  eq("consignante: monto pactado manda", unitEconomics({ ...u, consignor_payout_override: 18_000_000 }, [], TODAY).consignorPayout, 18_000_000);
  const st = unit({ list_price: 13_000_000 });
  eq("margen esperado propio", expectedMargin(st, unitEconomics(st, [exp({ amount: 1_000_000 })], TODAY)), 2_000_000);
  const cs = unit({ origin: "consignment", purchase_price: null, commission_type: "percent", commission_value: 5, list_price: 20_000_000 });
  eq("margen esperado consignación", expectedMargin(cs, unitEconomics(cs, [exp({ amount: 100_000 })], TODAY)), 900_000);
  const delivered = unit({ status: "delivered", sold_at: "2026-10-01", sale_price: 12_000_000 });
  eq("entregada cuenta como vendida", unitEconomics(delivered, [], TODAY).margin, 2_000_000);
  const wo = unit({ status: "written_off" });
  eq("dada de baja no es stock invertido", panelSummary([wo], new Map(), TODAY).byCurrency.length, 0);
}

// ------------------------------------------------------- créditos y cotización --
{
  const s = frenchSchedule(1_200_000, 0, 12, "2026-12-31");
  eq("cuotas sin interés", [s.length, s[0].amount, s[11].capital], [12, 100_000, 100_000]);
  eq("vencimiento fin de mes ajustado", s[1].due_date, "2027-01-31");
  eq("febrero", s[2].due_date, "2027-02-28");
  const f = frenchSchedule(100_000, 60, 12, "2026-12-10");
  eq("francés: capital suma el principal", Math.round(f.reduce((a, x) => a + x.capital, 0)), 100_000);
  eq("francés: cuota constante", f[0].amount === f[5].amount, true);
  eq("cotización vigente", rateAt([{ rate_date: "2026-10-01", usd_rate: 1000 }, { rate_date: "2026-11-01", usd_rate: 1100 }], "2026-10-20"), 1000);
}

// -------------------------------------------------------- gastos/proveedor --
{
  const b = expenseBreakdown([
    exp({ supplier_id: "s1", amount: 100 }),
    exp({ supplier_id: "s1", amount: 50, paid_at: null }),
    exp({ supplier_id: "s1", amount: 40, paid_at: null, paid_amount: 15 }),
    exp({ supplier_id: null, kind: "fixed", category: "Alquiler", amount: 300 }),
    exp({ supplier_id: "s1", amount: 10, currency: "USD" }),
  ]);
  eq("breakdown: monedas", b.map((x) => x.currency), ["ARS", "USD"]);
  eq("breakdown: proveedor pagado/adeudado (con pago parcial)", b[0].bySupplier.get("s1"), { total: 190, paid: 115, owed: 75 });
  eq("breakdown: fijos", b[0].byKind.fixed.total, 300);
}

// ------------------------------------------------------------ importación --
{
  eq("monto AR", parseAmount("$ 12.500.000"), 12_500_000);
  eq("monto con decimales AR", parseAmount("1.234,50"), 1234.5);
  eq("monto US", parseAmount("1,234.50"), 1234.5);
  eq("monto vacío", parseAmount(""), null);
  eq("fecha dd/mm/aaaa", parseDate("5/9/2026"), "2026-09-05");
  eq("fecha ISO", parseDate("2026-09-05"), "2026-09-05");
  eq("fecha serial Excel", parseDate("46270"), "2026-09-05");

  const m = guessMapping(["Marca", "Modelo", "Valor de compra", "Precio de lista", "Dominio", "Origen", "Fecha de venta", "Precio venta"]);
  eq("mapeo: valor de compra", m["Valor de compra"], "purchase_price");
  eq("mapeo: precio de lista", m["Precio de lista"], "list_price");
  eq("mapeo: dominio = patente", m["Dominio"], "plate");
  eq("mapeo: precio venta", m["Precio venta"], "sale_price");

  const branches = [{ id: "b1", name: "Casa Central" }, { id: "b2", name: "Pilar" }];
  const r = normalizeImportRow(
    { branch: "pilar", brand: "Toyota", model: "Hilux", origin: "Consignación", commission: "5%", purchase_price: "999", currency: "U$S", list_price: "34.000" },
    branches,
    "b1",
  );
  eq("import: sucursal por nombre", r.ok && r.unit.branch_id, "b2");
  eq("import: consignación sin compra", r.ok && r.unit.purchase_price, null);
  eq("import: comisión %", r.ok && [r.unit.commission_type, r.unit.commission_value], ["percent", 5]);
  eq("import: USD", r.ok && r.unit.currency, "USD");

  const sold = normalizeImportRow({ brand: "Fiat", model: "Cronos", sold_at: "20/10/2026", sale_price: "24.200.000" }, branches, "b1");
  eq("import: con fecha y precio de venta → vendida", sold.ok && sold.unit.status, "sold");

  const bad = normalizeImportRow({ branch: "Rosario", brand: "x", model: "y" }, branches, "b1");
  eq("import: sucursal desconocida", bad.ok, false);
}

console.log(`\n${passed} ok, ${failed} fallaron`);
if (failed) process.exit(1);
