import { AlertCircle, CheckCircle2, Plus, Receipt, Wrench } from "lucide-react";
import Link from "next/link";

import { ExpenseDialog } from "@/components/finance/expense-dialog";
import { ParamSelect } from "@/components/finance/finance-nav";
import { AttachmentsButton } from "@/components/finance/attachments-button";
import { PayState } from "@/components/finance/pay-state";
import { CopyFixedButton, ExpenseRowActions } from "@/components/finance/row-actions";
import { KpiCard } from "@/components/kpi-card";
import { Button } from "@/components/ui/button";
import { expenseBalance, expenseBreakdown } from "@/lib/finance/calc";
import {
  loadAccounts,
  loadExpenses,
  loadFiles,
  loadMovements,
  loadPeople,
  loadSuppliers,
  loadUnits,
  requireFinance,
  todayAR,
} from "@/lib/finance/data";
import { fmtDate, money, sp, unitTitle } from "@/lib/finance/format";
import { categoryLabel, KIND_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

const PERIODS = [
  { value: "mes", label: "Este mes" },
  { value: "mes-ant", label: "Mes anterior" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "anio", label: "Este año" },
  { value: "todo", label: "Todo" },
];

function range(p: string, today: string): { from: string | null; to: string | null } {
  const [y, m] = today.split("-").map(Number);
  const first = (yy: number, mm: number) => new Date(Date.UTC(yy, mm - 1, 1)).toISOString().slice(0, 10);
  const last = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  switch (p) {
    case "mes-ant":
      return { from: first(y, m - 1), to: last(y, m - 1) };
    case "3m":
      return { from: first(y, m - 2), to: null };
    case "anio":
      return { from: `${y}-01-01`, to: null };
    case "todo":
      return { from: null, to: null };
    default:
      return { from: first(y, m), to: null };
  }
}

export default async function GastosPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const branchId = sp(params.sucursal) || null;
  const period = sp(params.periodo) || "mes";
  const kind = sp(params.tipo);
  const pago = sp(params.pago);
  const supplierFilter = sp(params.proveedor);
  const cajaFilter = sp(params.caja);
  const today = todayAR();
  const { from, to } = range(period, today);

  const [all, suppliers, units, accounts, people] = await Promise.all([
    loadExpenses(ctx.companyId, { branchId }),
    loadSuppliers(ctx.companyId),
    loadUnits(ctx.companyId, { branchId }),
    loadAccounts(ctx.companyId),
    loadPeople(ctx.companyId),
  ]);
  // Qué caja pagó cada gasto (puede ser más de una si hubo pagos parciales).
  const payMovs = await loadMovements(ctx.companyId, { expenseIds: all.map((e) => e.id) });
  const paidFrom = new Map<string, Set<string>>();
  for (const m of payMovs) {
    if (!m.expense_id || !m.account_id || m.reverses_id) continue;
    if (!paidFrom.has(m.expense_id)) paidFrom.set(m.expense_id, new Set());
    paidFrom.get(m.expense_id)!.add(m.account_id);
  }
  const hasMov = new Set(payMovs.map((m) => m.expense_id));

  const inPeriod = all.filter(
    (e) => (!from || e.expense_date >= from) && (!to || e.expense_date <= to),
  );
  const list = inPeriod
    .filter((e) => !kind || e.kind === kind)
    .filter((e) => (pago === "pagado" ? !!e.paid_at : pago === "adeudado" ? !e.paid_at : pago === "parcial" ? !e.paid_at && e.paid_amount > 0 : true))
    .filter((e) => !supplierFilter || e.supplier_id === supplierFilter)
    .filter((e) => !cajaFilter || paidFrom.get(e.id)?.has(cajaFilter));
  const files = await loadFiles({ entityType: "expense", entityIds: list.map((e) => e.id).slice(0, 500) });
  const filesBy = new Map<string, typeof files>();
  for (const f of files) filesBy.set(f.entity_id, [...(filesBy.get(f.entity_id) ?? []), f]);
  const accountOpts = accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }));
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));

  const breakdown = expenseBreakdown(inPeriod);
  const owedAll = expenseBreakdown(all.filter((e) => expenseBalance(e) > 0).map((e) => ({ ...e, amount: expenseBalance(e), paid_amount: 0 })));
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const supplierCat = new Map(suppliers.map((s) => [s.id, s.category]));
  const unitById = new Map(units.map((u) => [u.id, u]));
  const branchName = new Map(ctx.branches.map((b) => [b.id, b.name]));
  const currentMonth = today.slice(0, 7);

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
        </div>
        <div className="flex gap-2">
          {ctx.isAdmin && <CopyFixedButton month={currentMonth} />}
          <ExpenseDialog
            kind="fixed"
            accounts={accountOpts}
            suppliers={suppliers}
            branches={ctx.branches}
            requireBranch={!ctx.isAdmin}
            trigger={
              <Button>
                <Plus className="mr-2 size-4" /> Gasto fijo / variable
              </Button>
            }
          />
        </div>
      </div>

      {breakdown.length === 0 && owedAll.length === 0 ? (
        <p className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          No hay gastos en el período. Los gastos de cada auto se cargan desde su ficha
          en Stock; acá se cargan los fijos (alquiler, sueldos) y variables.
        </p>
      ) : (
        (["ARS", "USD"] as const)
          .map((c) => breakdown.find((x) => x.currency === c) ?? owedAll.find((x) => x.currency === c))
          .filter((b): b is NonNullable<typeof b> => !!b)
          .map((b, _i, arr) => {
          const owed = owedAll.find((o) => o.currency === b.currency)?.all.total ?? 0;
          const has = breakdown.some((x) => x.currency === b.currency);
          return (
            <section key={b.currency} className="flex flex-col gap-3">
              {arr.length > 1 && (
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  En {b.currency === "USD" ? "dólares" : "pesos"}
                </h2>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard icon={Receipt} label="Gastado en el período" value={has ? money(b.all.total, b.currency) : "—"}
                  caption={has ? `Pagado ${money(b.all.paid, b.currency)} · adeudado ${money(b.all.owed, b.currency)}` : undefined} />
                <KpiCard icon={AlertCircle} label="Adeudado total (a hoy)" value={money(owed, b.currency)}
                  caption="Todo lo pendiente de pago, de cualquier fecha" />
                <KpiCard icon={CheckCircle2} label="Fijos / variables" value={has ? money(b.byKind.fixed.total + b.byKind.variable.total, b.currency) : "—"}
                  caption={has ? `Fijos ${money(b.byKind.fixed.total, b.currency)} · variables ${money(b.byKind.variable.total, b.currency)}` : undefined} />
                <KpiCard icon={Wrench} label="Gastos de unidades" value={has ? money(b.byKind.unit.total, b.currency) : "—"}
                  caption="Reparaciones, preparación y gestoría" />
              </div>

              {has && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <TotalsTable
                    title="Por proveedor"
                    currency={b.currency}
                    rows={[...b.bySupplier.entries()]
                      .map(([id, t]) => ({
                        key: id ?? "none",
                        label: id ? (supplierName.get(id) ?? "—") : "Sin proveedor",
                        sub: id ? categoryLabel(supplierCat.get(id) ?? "") : undefined,
                        href: id ? `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, sp(v)])), proveedor: id })}` : undefined,
                        ...t,
                      }))
                      .sort((a, z) => z.total - a.total)}
                  />
                  <TotalsTable
                    title="Por categoría"
                    currency={b.currency}
                    rows={[...b.byCategory.entries()]
                      .map(([c, t]) => ({ key: c, label: categoryLabel(c), ...t }))
                      .sort((a, z) => z.total - a.total)}
                  />
                </div>
              )}
            </section>
          );
        })
      )}

      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Detalle</h2>
          <div className="flex flex-wrap gap-2">
            <ParamSelect param="tipo" value={kind} allLabel="Todos los tipos"
              options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} />
            <ParamSelect param="pago" value={pago} allLabel="Pagados y adeudados"
              options={[{ value: "pagado", label: "Pagados" }, { value: "adeudado", label: "Con saldo" }, { value: "parcial", label: "Pago parcial" }]} />
            <ParamSelect param="caja" value={cajaFilter} allLabel="Cualquier caja"
              options={accounts.map((a) => ({ value: a.id, label: `Pagó: ${a.name}` }))} />
            <ParamSelect param="proveedor" value={supplierFilter} allLabel="Todos los proveedores"
              options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />
          </div>
        </div>
        <div className="overflow-hidden rounded-md border">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Tipo</th>
                  <th className="px-3 py-2 text-left">Categoría</th>
                  <th className="px-3 py-2 text-left">Proveedor</th>
                  <th className="px-3 py-2 text-left">Unidad / detalle</th>
                  <th className="px-3 py-2 text-right">Importe</th>
                  <th className="px-3 py-2 text-left">Pago</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">Sin gastos con estos filtros.</td>
                  </tr>
                )}
                {list.map((e) => {
                  const u = e.unit_id ? unitById.get(e.unit_id) : null;
                  return (
                    <tr key={e.id} id={`e-${e.id}`} className="border-b bg-card last:border-0 target:bg-primary/10">
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(e.expense_date)}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{KIND_LABEL[e.kind]}</td>
                      <td className="px-3 py-2">{categoryLabel(e.category)}</td>
                      <td className="px-3 py-2 text-muted-foreground">{e.supplier_id ? supplierName.get(e.supplier_id) : "—"}</td>
                      <td className="px-3 py-2">
                        {u ? (
                          <Link href={`/admin/finanzas/stock/${u.id}`} className="hover:underline">{unitTitle(u)}</Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {e.branch_id ? branchName.get(e.branch_id) : "Toda la concesionaria"}
                          </span>
                        )}
                        {e.description && <div className="text-xs text-muted-foreground">{e.description}</div>}
                        {e.created_by && <div className="text-[10px] text-muted-foreground">cargó {personName.get(e.created_by) ?? "—"}</div>}
                      </td>
                      <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{money(e.amount, e.currency)}</td>
                      <td className="px-3 py-2">
                        <PayState paid={e.paid_amount} amount={e.amount} currency={e.currency} paidAt={e.paid_at} dueDate={e.due_date} />
                        {paidFrom.get(e.id) && (
                          <div className="text-[10px] text-muted-foreground">
                            {[...paidFrom.get(e.id)!].map((a) => accName.get(a)).join(", ")}
                          </div>
                        )}
                        {e.paid_at && !hasMov.has(e.id) && <div className="text-[10px] text-muted-foreground">antes del sistema</div>}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end">
                        <AttachmentsButton companyId={ctx.companyId} entity={{ type: "expense", id: e.id }} unitId={e.unit_id} files={filesBy.get(e.id) ?? []} isAdmin={ctx.isAdmin} />
                        <ExpenseRowActions
                          id={e.id}
                          balance={expenseBalance(e)}
                          currency={e.currency}
                          settledOutside={!!e.paid_at && !hasMov.has(e.id)}
                          hasPayments={hasMov.has(e.id)}
                          isAdmin={ctx.isAdmin}
                          accounts={accountOpts}
                          dialog={{
                            kind: e.kind,
                            unit: u ? { id: u.id, currency: u.currency, consignment: u.origin === "consignment" } : undefined,
                            suppliers,
                            branches: ctx.branches,
                            requireBranch: !ctx.isAdmin,
                            initial: {
                              kind: e.kind,
                              category: e.category,
                              description: e.description ?? "",
                              supplier_id: e.supplier_id ?? "",
                              branch_id: e.branch_id ?? "",
                              amount: String(Math.round(e.amount)),
                              currency: e.currency,
                              usd_rate: e.usd_rate ? String(Math.round(e.usd_rate)) : "",
                              expense_date: e.expense_date,
                              due_date: e.due_date ?? "",
                              charged_to_owner: e.charged_to_owner,
                              frequency: e.frequency ?? "",
                            },
                            paidAmount: e.paid_amount,
                            requireReason: !!u && (u.status === "sold" || u.status === "delivered"),
                          }}
                        />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

function TotalsTable({
  title,
  currency,
  rows,
}: {
  title: string;
  currency: string;
  rows: { key: string; label: string; sub?: string; href?: string; total: number; paid: number; owed: number }[];
}) {
  return (
    <div className="overflow-hidden rounded-md border">
      <div className="border-b bg-muted/40 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="w-full overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-1.5 text-left font-medium" />
              <th className="px-3 py-1.5 text-right font-medium">Total</th>
              <th className="px-3 py-1.5 text-right font-medium">Pagado</th>
              <th className="px-3 py-1.5 text-right font-medium">Adeudado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t bg-card">
                <td className="px-3 py-1.5">
                  {r.href ? <Link href={r.href} className="hover:underline">{r.label}</Link> : r.label}
                  {r.sub && <span className="ml-1 text-xs text-muted-foreground">· {r.sub}</span>}
                </td>
                <td className="px-3 py-1.5 text-right font-mono whitespace-nowrap">{money(r.total, currency)}</td>
                <td className="px-3 py-1.5 text-right font-mono whitespace-nowrap text-muted-foreground">{money(r.paid, currency)}</td>
                <td className={cn("px-3 py-1.5 text-right font-mono whitespace-nowrap", r.owed > 0 && "text-warning-foreground font-semibold")}>
                  {money(r.owed, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
