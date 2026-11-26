import { AlertTriangle, Clock, Handshake, PiggyBank, Plus, Receipt, TrendingUp, Upload, Wallet } from "lucide-react";
import Link from "next/link";

import { ParamSelect } from "@/components/finance/finance-nav";
import { UnitDialog } from "@/components/finance/unit-dialog";
import { KpiCard } from "@/components/kpi-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { panelSummary, unitEconomics } from "@/lib/finance/calc";
import { groupByUnit, loadExpenses, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtDate, money, pct, sp, unitTitle } from "@/lib/finance/format";
import { CONDITION_LABEL, ORIGIN_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

const PERIODS = [
  { value: "mes", label: "Este mes" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "anio", label: "Este año" },
  { value: "12m", label: "Últimos 12 meses" },
  { value: "todo", label: "Todo" },
];

function periodRange(p: string, today: string): { from: string | null; label: string } {
  const [y, m] = today.split("-").map(Number);
  const back = (months: number) => {
    const d = new Date(Date.UTC(y, m - 1 - months, 1));
    return d.toISOString().slice(0, 10);
  };
  switch (p) {
    case "mes":
      return { from: `${today.slice(0, 7)}-01`, label: "este mes" };
    case "3m":
      return { from: back(2), label: "los últimos 3 meses" };
    case "12m":
      return { from: back(11), label: "los últimos 12 meses" };
    case "todo":
      return { from: null, label: "todo el historial" };
    default:
      return { from: `${y}-01-01`, label: "este año" };
  }
}

export default async function FinanzasPanel({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const branchId = sp(params.sucursal) || null;
  const period = sp(params.periodo) || "anio";
  const kind = sp(params.tipo); // "", "new", "used"
  const today = todayAR();
  const { from, label } = periodRange(period, today);

  const [unitsAll, expenses] = await Promise.all([
    loadUnits(ctx.companyId, { branchId }),
    loadExpenses(ctx.companyId, { branchId }),
  ]);
  const units = kind ? unitsAll.filter((u) => u.condition === kind) : unitsAll;
  const byUnit = groupByUnit(expenses);
  const summary = panelSummary(units, byUnit, today, from, today);

  const sold = units
    .filter((u) => u.status === "sold" && u.sold_at && (!from || u.sold_at >= from))
    .sort((a, b) => (b.sold_at ?? "").localeCompare(a.sold_at ?? ""))
    .map((u) => ({ u, ex: unitEconomics(u, byUnit.get(u.id) ?? [], today) }));

  const branchName = new Map(ctx.branches.map((b) => [b.id, b.name]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {ctx.branches.length > 1 && (
            <ParamSelect
              param="sucursal"
              value={branchId ?? ""}
              allLabel="Todas las sucursales"
              options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          )}
          <ParamSelect param="periodo" value={period} options={PERIODS} />
          <ParamSelect
            param="tipo"
            value={kind}
            allLabel="0km y usados"
            options={[
              { value: "used", label: "Sólo usados" },
              { value: "new", label: "Sólo 0km" },
            ]}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild className="bg-card">
            <Link href="/admin/finanzas/stock/importar">
              <Upload className="mr-2 size-4" /> Importar Excel
            </Link>
          </Button>
          {ctx.branches.length > 0 && (
            <UnitDialog
              branches={ctx.branches}
              trigger={
                <Button>
                  <Plus className="mr-2 size-4" /> Nueva unidad
                </Button>
              }
            />
          )}
        </div>
      </div>

      {units.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Todavía no hay unidades cargadas. Cargá la primera o importá tu Excel de stock.
        </Card>
      ) : (
        <>
          {summary.missingRateUnits > 0 && (
            <p className="flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <AlertTriangle className="size-4 text-warning-foreground" />
              {summary.missingRateUnits} unidad(es) tienen gastos en otra moneda sin
              cotización: su margen está incompleto. Cargá la cotización en el gasto.
            </p>
          )}

          {summary.byCurrency.map((s) => (
            <section key={s.currency} className="flex flex-col gap-3">
              {summary.byCurrency.length > 1 && (
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  En {s.currency === "USD" ? "dólares" : "pesos"}
                </h2>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  icon={Wallet}
                  label="Total invertido en stock"
                  value={money(s.invested, s.currency)}
                  caption={`${s.ownInStock} unidad(es) propias · con reparaciones ${money(s.investedWithRepairs, s.currency)}`}
                />
                <KpiCard
                  icon={Handshake}
                  label="En consignación"
                  value={String(s.consignmentInStock)}
                  caption={
                    s.consignmentInStock
                      ? `${money(s.consignmentListValue, s.currency)} de lista · no es plata invertida`
                      : "No es stock invertido: sólo deja comisión"
                  }
                />
                <KpiCard
                  icon={TrendingUp}
                  label="Margen stock propio"
                  value={pct(s.ownSold.avgMarginPct)}
                  caption={`${money(s.ownSold.margin, s.currency)} en ${s.ownSold.count} venta(s) · ${label}`}
                />
                <KpiCard
                  icon={PiggyBank}
                  label="Margen consignaciones"
                  value={money(s.consignmentSold.margin, s.currency)}
                  caption={`${s.consignmentSold.count} venta(s) · comisiones ${money(s.consignmentSold.commissions, s.currency)}`}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  icon={Clock}
                  label="Días promedio en stock"
                  value={s.avgDaysInStock == null ? "—" : String(s.avgDaysInStock)}
                  caption="Del ingreso a la venta (o a hoy)"
                />
                <KpiCard
                  icon={Receipt}
                  label="Facturado stock propio"
                  value={money(s.ownSold.revenue, s.currency)}
                  caption={`Costo ${money(s.ownSold.cost, s.currency)} (compra + reparaciones)`}
                />
              </div>
            </section>
          ))}

          {summary.paperwork.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Gestoría · {label}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {summary.paperwork.map((p) => (
                  <KpiCard
                    key={p.currency}
                    icon={Receipt}
                    label={`Margen gestoría${summary.paperwork.length > 1 ? ` (${p.currency})` : ""}`}
                    value={money(p.margin, p.currency)}
                    caption={`Cobrado ${money(p.income, p.currency)} · pagado ${money(p.cost, p.currency)} · ${p.count} op.`}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Operaciones · {label}</h2>
            <div className="overflow-hidden rounded-md border">
              <div className="w-full overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Vendida</th>
                      <th className="px-3 py-2 text-left">Unidad</th>
                      <th className="px-3 py-2 text-left">Origen</th>
                      {ctx.branches.length > 1 && <th className="px-3 py-2 text-left">Sucursal</th>}
                      <th className="px-3 py-2 text-right">Venta</th>
                      <th className="px-3 py-2 text-right">Costo / comisión</th>
                      <th className="px-3 py-2 text-right">Margen</th>
                      <th className="px-3 py-2 text-right">%</th>
                      <th className="px-3 py-2 text-right">Gestoría</th>
                      <th className="px-3 py-2 text-right">Días</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sold.length === 0 && (
                      <tr>
                        <td colSpan={10} className="px-3 py-10 text-center text-muted-foreground">
                          Sin ventas en el período.
                        </td>
                      </tr>
                    )}
                    {sold.map(({ u, ex }) => (
                      <tr key={u.id} className="border-b bg-card last:border-0 hover:bg-muted/40">
                        <td className="px-3 py-2 whitespace-nowrap">{fmtDate(u.sold_at)}</td>
                        <td className="px-3 py-2">
                          <Link href={`/admin/finanzas/stock/${u.id}`} className="font-medium hover:underline">
                            {unitTitle(u)}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {CONDITION_LABEL[u.condition]}
                            {u.plate ? ` · ${u.plate}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{ORIGIN_LABEL[u.origin]}</td>
                        {ctx.branches.length > 1 && (
                          <td className="px-3 py-2 text-xs text-muted-foreground">{branchName.get(u.branch_id) ?? "—"}</td>
                        )}
                        <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{money(u.sale_price, u.currency)}</td>
                        <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-muted-foreground">
                          {u.origin === "consignment" ? money(ex.commission, u.currency) : money(ex.cost, u.currency)}
                        </td>
                        <td
                          className={cn(
                            "px-3 py-2 text-right font-mono font-semibold whitespace-nowrap",
                            (ex.margin ?? 0) < 0 ? "text-destructive" : "text-success",
                          )}
                        >
                          {money(ex.margin, u.currency)}
                          {ex.missingRate && <span title="Faltan cotizaciones"> *</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{pct(ex.marginPct)}</td>
                        <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-muted-foreground">
                          {ex.paperworkMargin == null ? "—" : money(ex.paperworkMargin, u.paperwork_currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{ex.daysInStock ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Stock propio: margen = venta − (compra + reparaciones), % sobre el costo.
              Consignación: margen = comisión − gastos que absorbió la agencia, % sobre la comisión.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
