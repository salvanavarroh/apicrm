import { ArrowLeft, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ParamSelect } from "@/components/finance/finance-nav";
import { PayDialog } from "@/components/finance/pay-dialog";
import { PayState } from "@/components/finance/pay-state";
import { SupplierDialog } from "@/components/finance/supplier-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { expenseBalance, expenseBreakdown } from "@/lib/finance/calc";
import { loadAccounts, loadExpenses, loadMovements, loadSuppliers, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtDate, money, sp, unitTitle } from "@/lib/finance/format";
import { categoryLabel, CATEGORY_LABEL, KIND_LABEL, METHOD_LABEL, SUPPLIER_CATEGORIES } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

function from(p: string, today: string): string | null {
  const [y, m] = today.split("-").map(Number);
  const first = (yy: number, mm: number) => new Date(Date.UTC(yy, mm - 1, 1)).toISOString().slice(0, 10);
  if (p === "mes") return first(y, m);
  if (p === "3m") return first(y, m - 2);
  if (p === "anio") return `${y}-01-01`;
  return null;
}

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const periodo = sp((await searchParams).periodo) || "todo";
  const ctx = await requireFinance();
  const today = todayAR();
  const since = from(periodo, today);
  const [suppliers, expensesAll, movementsAll, accounts, units] = await Promise.all([
    loadSuppliers(ctx.companyId),
    loadExpenses(ctx.companyId, { supplierId: id }),
    loadMovements(ctx.companyId, { supplierId: id }),
    loadAccounts(ctx.companyId),
    loadUnits(ctx.companyId),
  ]);
  const s = suppliers.find((x) => x.id === id);
  if (!s) notFound();
  const expenses = expensesAll.filter((e) => !since || e.expense_date >= since);
  const movements = movementsAll.filter((m) => !since || m.cash_date >= since);
  const breakdown = expenseBreakdown(expenses);
  const unitById = new Map(units.map((u) => [u.id, u]));
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const accountOpts = accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }));
  const reversed = new Set(movements.map((m) => m.reverses_id).filter(Boolean));

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/finanzas/proveedores" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Proveedores
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{s.name}</h2>
          <p className="text-sm text-muted-foreground">
            {CATEGORY_LABEL[s.category] ?? s.category}
            {[s.contact_name, s.phone, s.email, s.tax_id && `CUIT ${s.tax_id}`, s.address].filter(Boolean).map((x) => ` · ${x}`)}
          </p>
          {s.bank_info && <p className="text-sm">Para pagarle: <span className="font-mono">{s.bank_info}</span></p>}
          {s.notes && <p className="mt-1 text-xs text-muted-foreground">{s.notes}</p>}
        </div>
        <div className="flex gap-2">
          <ParamSelect param="periodo" value={periodo}
            options={[{ value: "todo", label: "Todo" }, { value: "mes", label: "Este mes" }, { value: "3m", label: "Últimos 3 meses" }, { value: "anio", label: "Este año" }]} />
          <SupplierDialog
            id={s.id}
            initial={{
              name: s.name,
              category: s.category as (typeof SUPPLIER_CATEGORIES)[number],
              contact_name: s.contact_name ?? "",
              phone: s.phone ?? "",
              email: s.email ?? "",
              address: s.address ?? "",
              bank_info: s.bank_info ?? "",
              tax_id: s.tax_id ?? "",
              notes: s.notes ?? "",
              active: s.active,
            }}
            trigger={<Button variant="outline" className="bg-card"><Pencil className="mr-2 size-4" /> Editar</Button>}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {breakdown.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Sin gastos en el período.</Card>}
        {breakdown.map((b) => (
          <Card key={b.currency} className="grid grid-cols-3 gap-2 p-4 text-sm">
            <div><p className="text-xs text-muted-foreground">Registrado</p><p className="font-mono font-semibold">{money(b.all.total, b.currency)}</p></div>
            <div><p className="text-xs text-muted-foreground">Pagado</p><p className="font-mono font-semibold text-success">{money(b.all.paid, b.currency)}</p></div>
            <div><p className="text-xs text-muted-foreground">Saldo</p><p className={cn("font-mono font-semibold", b.all.owed > 0 && "text-warning-foreground")}>{money(b.all.owed, b.currency)}</p></div>
          </Card>
        ))}
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Gastos</h3>
        <div className="overflow-hidden rounded-md border">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Detalle</th>
                  <th className="px-3 py-2 text-left">Vínculo</th>
                  <th className="px-3 py-2 text-right">Importe</th>
                  <th className="px-3 py-2 text-left">Pago</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {expenses.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Sin gastos.</td></tr>}
                {expenses.map((e) => {
                  const u = e.unit_id ? unitById.get(e.unit_id) : null;
                  return (
                    <tr key={e.id} className="border-b bg-card last:border-0">
                      <td className="whitespace-nowrap px-3 py-2">{fmtDate(e.expense_date)}</td>
                      <td className="px-3 py-2">{categoryLabel(e.category)}{e.description ? ` · ${e.description}` : ""}</td>
                      <td className="px-3 py-2 text-xs">
                        {u ? <Link href={`/admin/finanzas/stock/${u.id}`} className="hover:underline">{unitTitle(u)}</Link> : KIND_LABEL[e.kind]}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(e.amount, e.currency)}</td>
                      <td className="px-3 py-2"><PayState paid={e.paid_amount} amount={e.amount} currency={e.currency} paidAt={e.paid_at} dueDate={e.due_date} /></td>
                      <td className="px-3 py-2">
                        {expenseBalance(e) > 0 && (
                          <div className="flex justify-end">
                            <PayDialog target={{ kind: "expense", id: e.id }} direction="out" currency={e.currency} balance={expenseBalance(e)} accounts={accountOpts}
                              title={`Pagar a ${s.name}`} trigger={<Button size="sm" variant="ghost" className="h-7 px-2 text-xs">Pagar</Button>} />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Pagos</h3>
        {movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin pagos en el período.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border text-sm">
            {movements.map((m) => (
              <li key={m.id} className={cn("flex justify-between gap-2 bg-card px-3 py-2", (m.reverses_id || reversed.has(m.id)) && "text-muted-foreground line-through")}>
                <span>
                  {fmtDate(m.cash_date)} · {m.concept ?? "Pago"} · {m.account_id ? accName.get(m.account_id) : "—"} · {METHOD_LABEL[m.method as keyof typeof METHOD_LABEL]}
                </span>
                <span className="font-mono">{m.direction === "out" ? "" : "+"}{money(m.amount, m.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
