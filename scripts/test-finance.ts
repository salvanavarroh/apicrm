/**
 * Test de los cálculos de Finanzas (márgenes, panel, cashflow) y del parser de
 * importación. Sin framework: `pnpm test:finance`. Sale con código != 0 si falla.
 */
import {
  cashflow,
  expenseBreakdown,
  panelSummary,
  unitEconomics,
  type FinExpense,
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

// -------------------------------------------------------------- cashflow --
{
  const units = [
    unit({ id: "u1", entry_date: "2026-09-01", status: "sold", sold_at: "2026-10-15", sale_price: 12_000_000, paperwork_income: 300_000 }),
    unit({ id: "u2", origin: "consignment", purchase_price: null, entry_date: "2026-09-10", commission_type: "fixed", commission_value: 600_000, status: "sold", sold_at: "2026-10-20", sale_price: 15_000_000 }),
  ];
  const expenses = [
    exp({ unit_id: "u1", amount: 500_000, paid_at: "2026-09-20" }),
    exp({ unit_id: "u2", amount: 100_000, paid_at: "2026-09-25", charged_to_owner: true }),
    exp({ unit_id: null, kind: "fixed", category: "Alquiler", amount: 2_000_000, paid_at: "2026-10-05", expense_date: "2026-10-01" }),
    exp({ unit_id: null, kind: "variable", category: "Publicidad", amount: 800_000, paid_at: null, expense_date: "2026-10-03", due_date: "2026-11-10" }),
  ];
  const [cf] = cashflow(units, expenses, "2026-09", "2026-11");
  const [sep, oct, nov] = cf.months;
  eq("cashflow: compra en septiembre", sep.lines.purchases, 10_000_000);
  eq("cashflow: gastos de unidades pagados en sept", sep.lines.unitExpenses, 600_000);
  eq("cashflow: venta propia en octubre", oct.lines.sales, 12_000_000);
  eq("cashflow: consignación = sólo comisión", oct.lines.commissions, 600_000);
  eq("cashflow: recupero gasto a cargo del dueño", oct.lines.recoveries, 100_000);
  eq("cashflow: gestoría cobrada", oct.lines.paperwork, 300_000);
  eq("cashflow: fijo pagado", oct.lines.fixed, 2_000_000);
  eq("cashflow: adeudado no es salida", oct.lines.variable, 0);
  eq("cashflow: adeudado en mes de vencimiento", nov.payable, 800_000);
  eq("cashflow: neto oct", oct.net, 12_000_000 + 600_000 + 100_000 + 300_000 - 2_000_000);
  eq("cashflow: acumulado", nov.cumulative, sep.net + oct.net + nov.net);
}

// -------------------------------------------------------- gastos/proveedor --
{
  const b = expenseBreakdown([
    exp({ supplier_id: "s1", amount: 100 }),
    exp({ supplier_id: "s1", amount: 50, paid_at: null }),
    exp({ supplier_id: null, kind: "fixed", category: "Alquiler", amount: 300 }),
    exp({ supplier_id: "s1", amount: 10, currency: "USD" }),
  ]);
  eq("breakdown: monedas", b.map((x) => x.currency), ["ARS", "USD"]);
  eq("breakdown: proveedor pagado/adeudado", b[0].bySupplier.get("s1"), { total: 150, paid: 100, owed: 50 });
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
