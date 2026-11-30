import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CancelLoanButton } from "@/components/finance/loan-dialog";
import { DueRowActions } from "@/components/finance/row-actions";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { dueBalance, dueStatus } from "@/lib/finance/calc";
import { loadAccounts, loadDues, loadLoans, loadMovements, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtDate, money, unitTitle } from "@/lib/finance/format";
import { DUE_STATUS_LABEL, METHOD_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

export default async function CreditoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();
  const today = todayAR();
  const [[loan], dues, movements, accounts] = await Promise.all([
    loadLoans(ctx.companyId, { loanId: id }),
    loadDues(ctx.companyId, { loanId: id, includeCancelled: true }),
    loadMovements(ctx.companyId, { loanId: id }),
    loadAccounts(ctx.companyId),
  ]);
  if (!loan) notFound();
  const unit = loan.unit_id ? (await loadUnits(ctx.companyId, { unitId: loan.unit_id }))[0] : null;
  const live = dues.filter((d) => !d.cancelled_at);
  const balance = live.reduce((a, d) => a + dueBalance(d), 0);
  const interest = live.reduce((a, d) => a + (d.interest ?? 0), 0);
  const paid = live.reduce((a, d) => a + d.paid_amount, 0);
  const withMov = new Set(movements.map((m) => m.due_id));
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const reversed = new Set(movements.map((m) => m.reverses_id).filter(Boolean));
  const accountOpts = accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }));

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/finanzas/creditos" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Créditos
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {loan.direction === "received" ? "Crédito recibido de" : "Crédito otorgado a"} {loan.counterparty}
          </h2>
          <p className="text-sm text-muted-foreground">
            {money(loan.principal, loan.currency)} · {loan.installments_count} cuotas · desde {fmtDate(loan.start_date)}
            {loan.annual_rate ? ` · ${loan.annual_rate}% anual` : ""}
            {unit && (
              <>
                {" · "}financia la venta de{" "}
                <Link href={`/admin/finanzas/stock/${unit.id}?tab=cobros`} className="underline">{unitTitle(unit)}</Link>
              </>
            )}
          </p>
          <Badge className="mt-2" variant={loan.status === "active" ? "secondary" : "default"}>
            {loan.status === "active" ? "Activo" : loan.status === "paid" ? "Saldado" : "Anulado"}
          </Badge>
        </div>
        {loan.status === "active" && <CancelLoanButton id={loan.id} />}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4"><p className="text-xs text-muted-foreground">Capital</p><p className="text-xl font-bold">{money(loan.principal, loan.currency)}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Intereses / cargos</p><p className="text-xl font-bold">{money(interest, loan.currency)}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">{loan.direction === "received" ? "Pagado" : "Cobrado"}</p><p className="text-xl font-bold text-success">{money(paid, loan.currency)}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Saldo</p><p className="text-xl font-bold">{money(balance, loan.currency)}</p></Card>
      </div>
      {loan.notes && <p className="text-sm text-muted-foreground">{loan.notes}</p>}

      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Vence</th>
                <th className="px-3 py-2 text-right">Capital</th>
                <th className="px-3 py-2 text-right">Interés</th>
                <th className="px-3 py-2 text-right">Cuota</th>
                <th className="px-3 py-2 text-right">Saldo</th>
                <th className="px-3 py-2 text-left">Estado</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {dues.map((d) => {
                const st = dueStatus(d, today);
                return (
                  <tr key={d.id} className={cn("border-b bg-card last:border-0", d.cancelled_at && "opacity-50")}>
                    <td className="px-3 py-2">{d.installment_no}</td>
                    <td className="whitespace-nowrap px-3 py-2">{fmtDate(d.due_date)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(d.capital, d.currency)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(d.interest, d.currency)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(d.amount, d.currency)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(dueBalance(d), d.currency)}</td>
                    <td className="px-3 py-2"><Badge variant={st === "overdue" ? "destructive" : st === "paid" ? "default" : "secondary"}>{DUE_STATUS_LABEL[st]}</Badge></td>
                    <td className="px-3 py-2">
                      {!d.cancelled_at && (
                        <DueRowActions
                          accounts={accountOpts}
                          isAdmin={ctx.isAdmin}
                          due={{
                            id: d.id, direction: d.direction, source: d.source, currency: d.currency, amount: d.amount,
                            balance: dueBalance(d), due_date: d.due_date, description: d.description, counterparty: d.counterparty,
                            paid: withMov.has(d.id) ? d.paid_amount : 0, settledOutside: !!d.paid_at && !withMov.has(d.id),
                          }}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Movimientos de caja</h3>
        {movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin movimientos.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border text-sm">
            {movements.map((m) => (
              <li key={m.id} className={cn("flex justify-between bg-card px-3 py-2", (m.reverses_id || reversed.has(m.id)) && "text-muted-foreground line-through")}>
                <span>{fmtDate(m.cash_date)} · {m.concept} · {m.account_id ? accName.get(m.account_id) : "—"} · {METHOD_LABEL[m.method as keyof typeof METHOD_LABEL]}</span>
                <span className={cn("font-mono", m.direction === "in" ? "text-success" : "text-destructive")}>
                  {m.direction === "in" ? "+" : "−"}{money(m.amount, m.currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
