import { AlertTriangle, Clock, PiggyBank, Plus, Receipt, TrendingUp, Upload } from "lucide-react";
import Link from "next/link";

import { ParamSelect } from "@/components/finance/finance-nav";
import { UnitDialog } from "@/components/finance/unit-dialog";
import { UsedOverview } from "@/components/finance/used-overview";
import { KpiCard } from "@/components/kpi-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isSold, panelSummary, saleCollection, unitEconomics } from "@/lib/finance/calc";
import { groupByUnit, loadAccounts, loadPeople, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtDate, money, pct, sp, unitTitle } from "@/lib/finance/format";
import { COLLECTION_LABEL, CONDITION_LABEL, HOLDING_LABEL, ORIGIN_LABEL } from "@/lib/finance/labels";
import { loadOverview } from "@/lib/finance/overview";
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
  const back = (months: number) => new Date(Date.UTC(y, m - 1 - months, 1)).toISOString().slice(0, 10);
  switch (p) {
    case "mes":
      return { from: `${today.slice(0, 7)}-01`, label: "este mes" };
    case "3m":
      return { from: back(2), label: "en los últimos 3 meses" };
    case "12m":
      return { from: back(11), label: "en los últimos 12 meses" };
    case "todo":
      return { from: null, label: "en todo el historial" };
    default:
      return { from: `${y}-01-01`, label: "este año" };
  }
}

export default async function FinanzasPanel({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const branchId = sp(params.sucursal) || null;
  const period = sp(params.periodo) || "anio";
  const kind = sp(params.tipo) as "" | "new" | "used";
  const tenencia = sp(params.tenencia);
  const vendedor = sp(params.vendedor);
  const cobro = sp(params.cobro);
  const today = todayAR();
  const { from, label } = periodRange(period, today);

  const [o, people, accounts] = await Promise.all([
    loadOverview(ctx, { branchId, condition: kind, from }),
    loadPeople(ctx.companyId),
    loadAccounts(ctx.companyId),
  ]);
  const { units, summary } = o;
  const byUnit = groupByUnit(o.expenses);
  const duesByUnit = groupByUnit(o.dues);
  const personName = new Map(people.map((p) => [p.id, p.name]));

  const sold = units
    .filter((u) => isSold(u) && u.sold_at && (!from || u.sold_at >= from))
    .filter((u) => !tenencia || (tenencia === "consignment" ? u.origin === "consignment" : u.origin !== "consignment"))
    .filter((u) => !vendedor || u.seller_id === vendedor)
    .map((u) => ({ u, ex: unitEconomics(u, byUnit.get(u.id) ?? [], today), coll: saleCollection(u, duesByUnit.get(u.id) ?? [], today) }))
    .filter(({ coll }) => !cobro || coll.state === cobro || (cobro === "pendiente" && ["pending", "partial", "overdue", "unplanned"].includes(coll.state)))
    .sort((a, b) => (b.u.sold_at ?? "").localeCompare(a.u.sold_at ?? ""));

  const branchName = new Map(ctx.branches.map((b) => [b.id, b.name]));
  // Los resultados se calculan sobre EXACTAMENTE las operaciones de la tabla
  // (mismos filtros): los totales y el detalle tienen que coincidir.
  const opsIds = new Set(sold.map((x) => x.u.id));
  const results = panelSummary(units.filter((u) => opsIds.has(u.id)), byUnit, today, from, today);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {ctx.branches.length > 1 && (
            <ParamSelect param="sucursal" value={branchId ?? ""} allLabel="Todas las sucursales"
              options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))} />
          )}
          <ParamSelect param="periodo" value={period} options={PERIODS} />
          <ParamSelect param="tipo" value={kind} allLabel="0km y usados"
            options={[{ value: "used", label: "Sólo usados" }, { value: "new", label: "Sólo 0km" }]} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild className="bg-card">
            <Link href="/admin/finanzas/stock/importar"><Upload className="mr-2 size-4" /> Importar Excel</Link>
          </Button>
          {ctx.branches.length > 0 && (
            <UnitDialog
              branches={ctx.branches}
              people={people}
              isAdmin={ctx.isAdmin}
              accounts={accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }))}
              trigger={<Button><Plus className="mr-2 size-4" /> Nueva unidad</Button>}
            />
          )}
        </div>
      </div>

      {units.length === 0 && o.accountsCount === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Todavía no hay unidades cargadas. Cargá la primera o importá tu Excel de stock.
        </Card>
      ) : (
        <>
          <UsedOverview o={o} periodLabel={label} stockHref={`/admin/finanzas/stock${kind ? `?tipo=${kind}` : ""}`} />

          {summary.missingRateUnits > 0 && (
            <p className="flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <AlertTriangle className="size-4 text-warning-foreground" />
              {summary.missingRateUnits} unidad(es) tienen gastos en otra moneda sin cotización: su margen está incompleto.
            </p>
          )}

          {results.byCurrency.map((s) => (
            <section key={s.currency} className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Resultados {label}{results.byCurrency.length > 1 ? ` · ${s.currency === "USD" ? "dólares" : "pesos"}` : ""}
                {(tenencia || vendedor || cobro) && " · operaciones filtradas"}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard icon={TrendingUp} label="Margen stock propio" value={pct(s.ownSold.avgMarginPct)}
                  caption={`${money(s.ownSold.margin, s.currency)} en ${s.ownSold.count} venta(s) · promedio ponderado sobre el costo`} />
                <KpiCard icon={PiggyBank} label="Margen consignaciones" value={money(s.consignmentSold.margin, s.currency)}
                  caption={`${s.consignmentSold.count} venta(s) · ${pct(s.consignmentSold.avgMarginPct)} de las comisiones (${money(s.consignmentSold.commissions, s.currency)})`} />
                <KpiCard icon={Receipt} label="Facturado stock propio" value={money(s.ownSold.revenue, s.currency)}
                  caption={`Costo ${money(s.ownSold.cost, s.currency)} (compra + gastos directos)`} />
                <KpiCard icon={Clock} label="Días promedio hasta la venta" value={s.avgDaysInStock == null ? "—" : String(s.avgDaysInStock)}
                  caption="Del ingreso a la venta, en estas operaciones" />
              </div>
            </section>
          ))}

          {results.paperwork.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Gestoría · {label}</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {results.paperwork.map((p) => (
                  <KpiCard key={p.currency} icon={Receipt} label={`Margen gestoría${results.paperwork.length > 1 ? ` (${p.currency})` : ""}`}
                    value={money(p.margin, p.currency)}
                    caption={`Cobrado ${money(p.income, p.currency)} · pagado ${money(p.cost, p.currency)} · ${p.count} trámite(s)`} />
                ))}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Operaciones {label}</h2>
              <div className="flex flex-wrap gap-2">
                <ParamSelect param="tenencia" value={tenencia} allLabel="Propias y consignadas"
                  options={[{ value: "own", label: HOLDING_LABEL.own }, { value: "consignment", label: HOLDING_LABEL.consignment }]} />
                <ParamSelect param="vendedor" value={vendedor} allLabel="Todo vendedor"
                  options={people.map((p) => ({ value: p.id, label: p.name }))} />
                <ParamSelect param="cobro" value={cobro} allLabel="Cualquier estado de cobro"
                  options={[
                    { value: "paid", label: "Cobradas" },
                    { value: "pendiente", label: "Con saldo pendiente" },
                    { value: "overdue", label: "Con cuotas vencidas" },
                    { value: "unplanned", label: "Sin plan de cobro" },
                  ]} />
              </div>
            </div>
            <div className="overflow-hidden rounded-md border">
              <div className="w-full overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Vendida</th>
                      <th className="px-3 py-2 text-left">Unidad</th>
                      <th className="px-3 py-2 text-left">Tenencia</th>
                      <th className="px-3 py-2 text-left">Vendedor</th>
                      {ctx.branches.length > 1 && <th className="px-3 py-2 text-left">Sucursal</th>}
                      <th className="px-3 py-2 text-right">Venta</th>
                      <th className="px-3 py-2 text-right">Costo / comisión</th>
                      <th className="px-3 py-2 text-right">Margen</th>
                      <th className="px-3 py-2 text-right">%</th>
                      <th className="px-3 py-2 text-right">Gestoría</th>
                      <th className="px-3 py-2 text-left">Cobro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sold.length === 0 && (
                      <tr><td colSpan={11} className="px-3 py-10 text-center text-muted-foreground">Sin ventas con estos filtros.</td></tr>
                    )}
                    {sold.map(({ u, ex, coll }) => (
                      <tr key={u.id} className="border-b bg-card last:border-0 hover:bg-muted/40">
                        <td className="whitespace-nowrap px-3 py-2">{fmtDate(u.sold_at)}</td>
                        <td className="px-3 py-2">
                          <Link href={`/admin/finanzas/stock/${u.id}`} className="font-medium hover:underline">{unitTitle(u)}</Link>
                          <div className="text-xs text-muted-foreground">{CONDITION_LABEL[u.condition]}{u.plate ? ` · ${u.plate}` : ""}</div>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{u.origin === "consignment" ? HOLDING_LABEL.consignment : `${HOLDING_LABEL.own} (${ORIGIN_LABEL[u.origin].toLowerCase()})`}</td>
                        <td className="px-3 py-2 text-xs">{u.seller_id ? personName.get(u.seller_id) ?? "—" : "—"}</td>
                        {ctx.branches.length > 1 && <td className="px-3 py-2 text-xs text-muted-foreground">{branchName.get(u.branch_id) ?? "—"}</td>}
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(u.sale_price, u.currency)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-muted-foreground">
                          {u.origin === "consignment" ? money(ex.commission, u.currency) : money(ex.cost, u.currency)}
                        </td>
                        <td className={cn("whitespace-nowrap px-3 py-2 text-right font-mono font-semibold", (ex.margin ?? 0) < 0 ? "text-destructive" : "text-success")}>
                          <Link href={`/admin/finanzas/stock/${u.id}`} className="hover:underline">{money(ex.margin, u.currency)}</Link>
                          {ex.missingRate && <span title="Faltan cotizaciones"> *</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{pct(ex.marginPct)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-muted-foreground">
                          {ex.paperworkMargin == null ? "—" : money(ex.paperworkMargin, u.paperwork_currency)}
                        </td>
                        <td className={cn("px-3 py-2 text-xs", (coll.state === "overdue" || coll.state === "unplanned") && "text-destructive")}>
                          <Link href={`/admin/finanzas/stock/${u.id}?tab=cobros`} className="hover:underline">
                            {COLLECTION_LABEL[coll.state]}
                            {coll.pending > 0 && <div className="text-muted-foreground">{money(coll.pending, u.currency)} pendiente</div>}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Stock propio: margen = venta − compra − gastos directos, % sobre el costo. Consignación: margen = comisión − gastos que absorbió la agencia, % sobre la comisión.
              Cada margen lleva a la ficha con la fórmula, ingresos, costos y gastos. Los totales de arriba usan las mismas operaciones del período.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
