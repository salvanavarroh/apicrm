import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CalendarClock, Plus } from "lucide-react";
import Link from "next/link";

import { DueDialog } from "@/components/finance/cash-dialogs";
import { ParamSelect } from "@/components/finance/finance-nav";
import { PayDialog } from "@/components/finance/pay-dialog";
import { DueRowActions } from "@/components/finance/row-actions";
import { KpiCard } from "@/components/kpi-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CURRENCIES, obligations, type Obligation } from "@/lib/finance/calc";
import {
  loadAccounts,
  loadDues,
  loadExpenses,
  loadMovements,
  loadSuppliers,
  loadUnits,
  requireFinance,
  todayAR,
} from "@/lib/finance/data";
import { fmtDate, money, sp, unitTitle } from "@/lib/finance/format";
import { categoryLabel, DUE_SOURCE_LABEL, DUE_STATUS_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

const IN_CATS = new Set(["sale", "deposit", "installment", "paperwork", "commission"]);

export default async function CobranzasPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const today = todayAR();
  const tipo = sp(params.tipo); // receivable | payable | ""
  const estado = sp(params.estado) || "abiertas";
  const origen = sp(params.origen);
  const moneda = sp(params.moneda);
  const branchId = sp(params.sucursal) || null;
  const credito = sp(params.credito); // contado | credito

  const [dues, expenses, units, accounts, suppliers] = await Promise.all([
    loadDues(ctx.companyId, { branchId }),
    loadExpenses(ctx.companyId, { branchId }),
    loadUnits(ctx.companyId, { branchId }),
    loadAccounts(ctx.companyId),
    loadSuppliers(ctx.companyId),
  ]);
  const monthFrom = `${today.slice(0, 7)}-01`;
  const monthMoves = await loadMovements(ctx.companyId, { branchId, from: monthFrom, to: today });
  const dueMovs = await loadMovements(ctx.companyId, { dueIds: dues.map((d) => d.id) });
  const withMov = new Set(dueMovs.map((m) => m.due_id));

  const all = obligations(dues, expenses, today);
  const unitById = new Map(units.map((u) => [u.id, u]));
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const accountOpts = accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }));

  // KPIs por moneda (sobre lo abierto).
  const kpis = CURRENCIES.map((c) => {
    const open = all.filter((o) => o.currency === c && o.balance > 0);
    const rec = open.filter((o) => o.direction === "receivable");
    const pay = open.filter((o) => o.direction === "payable");
    const sum = (xs: Obligation[]) => xs.reduce((a, o) => a + o.balance, 0);
    // Cobrado y pagado en el mes (en cajas). Una reversa resta de su lado.
    let collected = 0;
    let paid = 0;
    const byId = new Map(monthMoves.map((m) => [m.id, m]));
    for (const m of monthMoves) {
      if (m.currency !== c || !m.account_id) continue;
      const orig = m.reverses_id ? byId.get(m.reverses_id) : null;
      const side = orig ? orig.direction : m.direction;
      const v = orig ? -m.amount : m.amount;
      // Un crédito cuenta sólo por sus cuotas (no el desembolso).
      const isInstallment = m.category === "loan" && !!(orig ?? m).due_id;
      if (side === "in" && (IN_CATS.has(m.category) || isInstallment)) collected += v;
      if (side === "out" && (["purchase", "expense", "consignor"].includes(m.category) || isInstallment)) paid += v;
    }
    return {
      currency: c,
      recCash: sum(rec.filter((o) => !o.financed)),
      recCredit: sum(rec.filter((o) => o.financed)),
      recOverdue: sum(rec.filter((o) => o.status === "overdue")),
      payTotal: sum(pay),
      payOverdue: sum(pay.filter((o) => o.status === "overdue")),
      paySuppliers: sum(pay.filter((o) => o.kind === "expense")),
      payOther: sum(pay.filter((o) => o.kind === "due")),
      collected,
      paid,
      any: open.length > 0 || collected !== 0 || paid !== 0,
    };
  }).filter((k) => k.any);

  const list = all
    .filter((o) => !tipo || o.direction === tipo)
    .filter((o) =>
      estado === "abiertas" ? o.balance > 0 : estado === "todas" ? true : o.status === estado,
    )
    .filter((o) => !origen || o.source === origen)
    .filter((o) => !moneda || o.currency === moneda)
    .filter((o) => !credito || (credito === "credito" ? o.financed : !o.financed))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {ctx.branches.length > 1 && (
            <ParamSelect param="sucursal" value={branchId ?? ""} allLabel="Todas las sucursales" options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))} />
          )}
          <ParamSelect param="tipo" value={tipo} allLabel="A cobrar y a pagar"
            options={[{ value: "receivable", label: "A cobrar (nos deben)" }, { value: "payable", label: "A pagar (debemos)" }]} />
          <ParamSelect param="estado" value={estado}
            options={[
              { value: "abiertas", label: "Pendientes" },
              { value: "overdue", label: "Vencidas" },
              { value: "partial", label: "Parciales" },
              { value: "paid", label: "Saldadas" },
              { value: "todas", label: "Todas" },
            ]} />
          <ParamSelect param="origen" value={origen} allLabel="Todo origen"
            options={Object.entries(DUE_SOURCE_LABEL).map(([value, label]) => ({ value, label }))} />
          <ParamSelect param="credito" value={credito} allLabel="Contado y crédito"
            options={[{ value: "contado", label: "Contado" }, { value: "credito", label: "A crédito" }]} />
          <ParamSelect param="moneda" value={moneda} allLabel="Todas las monedas" options={[{ value: "ARS", label: "Pesos" }, { value: "USD", label: "Dólares" }]} />
        </div>
        <DueDialog branches={ctx.branches} isAdmin={ctx.isAdmin} trigger={<Button variant="outline" className="bg-card"><Plus className="mr-2 size-4" /> Otra cuenta</Button>} />
      </div>

      {kpis.map((k) => (
        <section key={k.currency} className="flex flex-col gap-2">
          {kpis.length > 1 && (
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">En {k.currency === "USD" ? "dólares" : "pesos"}</h2>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard icon={ArrowDownLeft} label="A cobrar · contado" value={money(k.recCash, k.currency)} caption="Ventas, señas, gestoría y comisiones pendientes" />
            <KpiCard icon={CalendarClock} label="A cobrar · ventas a crédito" value={money(k.recCredit, k.currency)} caption="Cuotas pendientes de ventas financiadas" />
            <KpiCard icon={ArrowUpRight} label="A pagar" value={money(k.payTotal, k.currency)}
              caption={`Gastos/proveedores ${money(k.paySuppliers, k.currency)} · compras, consignantes y créditos ${money(k.payOther, k.currency)}`} />
            <KpiCard icon={AlertTriangle} label="Vencido" value={money(k.recOverdue, k.currency)}
              caption={`a cobrar · a pagar vencido ${money(k.payOverdue, k.currency)}`} />
          </div>
          <p className="text-xs text-muted-foreground">
            Este mes: cobrado {money(k.collected, k.currency)} · pagado {money(k.paid, k.currency)}.{" "}
            <Link href="/admin/finanzas/cajas" className="underline">Ver en cajas</Link>
          </p>
        </section>
      ))}

      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Vence</th>
                <th className="px-3 py-2 text-left">Tipo</th>
                <th className="px-3 py-2 text-left">Concepto</th>
                <th className="px-3 py-2 text-left">Vínculo</th>
                <th className="px-3 py-2 text-right">Importe</th>
                <th className="px-3 py-2 text-right">Saldo</th>
                <th className="px-3 py-2 text-left">Estado</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">Nada con estos filtros.</td></tr>
              )}
              {list.map((o) => {
                const u = o.unit_id ? unitById.get(o.unit_id) : null;
                const exp = o.kind === "expense" ? expenses.find((e) => e.id === o.id) : null;
                return (
                  <tr key={o.key} className="border-b bg-card last:border-0">
                    <td className={cn("whitespace-nowrap px-3 py-2", o.status === "overdue" && "font-medium text-destructive")}>{fmtDate(o.date)}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className={o.direction === "receivable" ? "text-success" : "text-destructive"}>
                        {o.direction === "receivable" ? "A cobrar" : "A pagar"}
                      </span>
                      <div className="text-muted-foreground">{DUE_SOURCE_LABEL[o.source]}{o.financed ? " · crédito" : ""}</div>
                    </td>
                    <td className="px-3 py-2">
                      {o.kind === "expense" && exp ? `${categoryLabel(exp.category)}${exp.description ? ` · ${exp.description}` : ""}` : (o.description ?? "—")}
                      {o.counterparty && <div className="text-xs text-muted-foreground">{o.counterparty}</div>}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {u && <Link href={`/admin/finanzas/stock/${u.id}?tab=cobros`} className="hover:underline">{unitTitle(u)}{u.plate ? ` · ${u.plate}` : ""}</Link>}
                      {o.supplier_id && (
                        <Link href={`/admin/finanzas/proveedores/${o.supplier_id}`} className="block text-muted-foreground hover:underline">{supplierName.get(o.supplier_id)}</Link>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(o.amount, o.currency)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold">{money(o.balance, o.currency)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={o.status === "overdue" ? "destructive" : o.status === "paid" ? "default" : "secondary"}>{DUE_STATUS_LABEL[o.status]}</Badge>
                    </td>
                    <td className="px-3 py-2">
                      {o.kind === "due" ? (
                        <DueRowActions
                          accounts={accountOpts}
                          isAdmin={ctx.isAdmin}
                          due={{
                            id: o.id,
                            direction: o.direction,
                            source: o.source,
                            currency: o.currency,
                            amount: o.amount,
                            balance: o.balance,
                            due_date: o.date,
                            description: o.description,
                            counterparty: o.counterparty,
                            paid: withMov.has(o.id) ? o.paid : 0,
                            settledOutside: o.balance === 0 && !withMov.has(o.id),
                          }}
                        />
                      ) : o.balance > 0 ? (
                        <div className="flex justify-end">
                          <PayDialog
                            target={{ kind: "expense", id: o.id }}
                            direction="out"
                            currency={o.currency}
                            balance={o.balance}
                            accounts={accountOpts}
                            title="Pagar gasto"
                            trigger={<Button size="sm" variant="ghost" className="h-7 px-2 text-xs">Pagar</Button>}
                          />
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {list.length} cuenta(s). Las de compra, gestoría, comisión y liquidación al consignante se generan solas desde la ficha de cada unidad.
      </p>
    </div>
  );
}
