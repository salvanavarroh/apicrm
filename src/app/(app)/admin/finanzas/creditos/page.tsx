import { HandCoins, Landmark, Plus } from "lucide-react";
import Link from "next/link";

import { ParamSelect } from "@/components/finance/finance-nav";
import { LoanDialog } from "@/components/finance/loan-dialog";
import { KpiCard } from "@/components/kpi-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CURRENCIES, dueBalance } from "@/lib/finance/calc";
import { loadAccounts, loadDues, loadLoans, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtDate, money, sp, unitTitle } from "@/lib/finance/format";

type SP = Promise<Record<string, string | string[] | undefined>>;

const STATUS = { active: "Activo", paid: "Saldado", cancelled: "Anulado" } as const;

export default async function CreditosPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const tipo = sp(params.tipo);
  const estado = sp(params.estado) || "active";
  const today = todayAR();
  const [loans, dues, accounts, units] = await Promise.all([
    loadLoans(ctx.companyId),
    loadDues(ctx.companyId),
    loadAccounts(ctx.companyId),
    loadUnits(ctx.companyId),
  ]);
  const byLoan = new Map<string, typeof dues>();
  for (const d of dues) if (d.loan_id) byLoan.set(d.loan_id, [...(byLoan.get(d.loan_id) ?? []), d]);
  const unitById = new Map(units.map((u) => [u.id, u]));

  const rows = loans
    .filter((l) => !tipo || l.direction === tipo)
    .filter((l) => estado === "todos" || l.status === estado)
    .map((l) => {
      const ds = byLoan.get(l.id) ?? [];
      const open = ds.filter((d) => dueBalance(d) > 0);
      const capitalOpen = open.reduce((a, d) => a + Math.max(0, (d.capital ?? d.amount) - Math.max(0, d.paid_amount - (d.interest ?? 0))), 0);
      const next = open.sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0];
      const overdue = open.filter((d) => d.due_date && d.due_date < today).reduce((a, d) => a + dueBalance(d), 0);
      return { l, balance: open.reduce((a, d) => a + dueBalance(d), 0), capitalOpen, next, overdue, paidCount: ds.filter((d) => d.paid_at).length, count: ds.length };
    });

  const kpis = CURRENCIES.map((c) => {
    const act = rows.filter((r) => r.l.currency === c && r.l.status === "active");
    const rec = act.filter((r) => r.l.direction === "received");
    const gra = act.filter((r) => r.l.direction === "granted");
    return {
      c,
      owe: rec.reduce((a, r) => a + r.balance, 0),
      oweCap: rec.reduce((a, r) => a + r.capitalOpen, 0),
      owed: gra.reduce((a, r) => a + r.balance, 0),
      owedCap: gra.reduce((a, r) => a + r.capitalOpen, 0),
      any: act.length > 0,
    };
  }).filter((k) => k.any);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <ParamSelect param="tipo" value={tipo} allLabel="Recibidos y otorgados"
            options={[{ value: "received", label: "Recibidos (debemos)" }, { value: "granted", label: "Otorgados (nos deben)" }]} />
          <ParamSelect param="estado" value={estado}
            options={[{ value: "active", label: "Activos" }, { value: "paid", label: "Saldados" }, { value: "cancelled", label: "Anulados" }, { value: "todos", label: "Todos" }]} />
        </div>
        <LoanDialog accounts={accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }))} branches={ctx.branches} isAdmin={ctx.isAdmin}
          trigger={<Button><Plus className="mr-2 size-4" /> Nuevo crédito</Button>} />
      </div>

      {kpis.map((k) => (
        <div key={k.c} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <KpiCard icon={Landmark} label={`Créditos recibidos · saldo${kpis.length > 1 ? ` (${k.c})` : ""}`} value={money(k.owe, k.c)} caption={`Capital pendiente ${money(k.oweCap, k.c)}`} />
          <KpiCard icon={HandCoins} label={`Créditos otorgados · a cobrar${kpis.length > 1 ? ` (${k.c})` : ""}`} value={money(k.owed, k.c)} caption={`Capital pendiente ${money(k.owedCap, k.c)}`} />
        </div>
      ))}

      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Crédito</th>
                <th className="px-3 py-2 text-left">Tipo</th>
                <th className="px-3 py-2 text-right">Capital</th>
                <th className="px-3 py-2 text-right">Saldo</th>
                <th className="px-3 py-2 text-left">Cuotas</th>
                <th className="px-3 py-2 text-left">Próximo vencimiento</th>
                <th className="px-3 py-2 text-left">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Sin créditos. Los préstamos que recibe la agencia y los que otorga se cargan acá; la financiación de una venta, al registrarla.</td></tr>
              )}
              {rows.map(({ l, balance, next, overdue, paidCount, count }) => {
                const u = l.unit_id ? unitById.get(l.unit_id) : null;
                return (
                  <tr key={l.id} className="border-b bg-card last:border-0 hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <Link href={`/admin/finanzas/creditos/${l.id}`} className="font-medium hover:underline">{l.counterparty}</Link>
                      <div className="text-xs text-muted-foreground">
                        desde {fmtDate(l.start_date)}
                        {l.annual_rate ? ` · ${l.annual_rate}% anual` : ""}
                        {u && <> · venta de {unitTitle(u)}</>}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs">{l.direction === "received" ? "Recibido" : "Otorgado"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(l.principal, l.currency)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold">{money(balance, l.currency)}</td>
                    <td className="px-3 py-2 text-xs">{paidCount}/{count} pagas</td>
                    <td className="px-3 py-2 text-xs">
                      {next ? `${fmtDate(next.due_date)} · ${money(dueBalance(next), l.currency)}` : "—"}
                      {overdue > 0 && <div className="text-destructive">Vencido {money(overdue, l.currency)}</div>}
                    </td>
                    <td className="px-3 py-2"><Badge variant={l.status === "active" ? "secondary" : "default"}>{STATUS[l.status]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        El CRM registra los créditos y sus cuotas (con capital e interés) y propone el cronograma en sistema francés. Cada cuota pagada o cobrada es un movimiento de caja: el capital no se duplica como gasto.
      </p>
    </div>
  );
}
