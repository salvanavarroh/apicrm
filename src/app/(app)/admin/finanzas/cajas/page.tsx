import { ArrowLeftRight, Landmark, Lock, Pencil, Plus, Repeat, Wallet } from "lucide-react";
import Link from "next/link";

import { AccountDialog, LockDialog, MovementDialog, TransferDialog } from "@/components/finance/cash-dialogs";
import { ParamSelect } from "@/components/finance/finance-nav";
import { MovementRowActions } from "@/components/finance/row-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  accountBalances,
  consolidate,
  CURRENCIES,
  internalTransferIds,
  signed,
  type FinMovement,
} from "@/lib/finance/calc";
import {
  ensureAccounts,
  loadAccounts,
  loadExpenses,
  loadMovements,
  loadPeople,
  loadSuppliers,
  loadUnits,
  requireFinance,
  todayAR,
} from "@/lib/finance/data";
import { fmtDate, money, sp, unitTitle } from "@/lib/finance/format";
import { ACCOUNT_KIND_LABEL, categoryLabel, METHOD_LABEL, MOVEMENT_CATEGORY_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

function monthStart(today: string) {
  return `${today.slice(0, 7)}-01`;
}

export default async function CajasPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  if (ctx.isAdmin) await ensureAccounts();
  const params = await searchParams;
  const today = todayAR();
  const cajaId = sp(params.caja);
  const desde = sp(params.desde) || monthStart(today);
  const hasta = sp(params.hasta) || today;
  const moneda = sp(params.moneda);
  const categoria = sp(params.categoria);
  const usuario = sp(params.usuario);
  const branchId = sp(params.sucursal);
  const sinImputar = sp(params.sinimputar) === "1";

  const [accounts, people, suppliers, units] = await Promise.all([
    loadAccounts(ctx.companyId),
    loadPeople(ctx.companyId),
    loadSuppliers(ctx.companyId),
    loadUnits(ctx.companyId),
  ]);
  const accountIds = accounts.map((a) => a.id);
  // Todos los movimientos de las cajas que veo (para saldos) + permutas.
  const all = await loadMovements(ctx.companyId, { accountIds });
  const balances = accountBalances(accounts, all);
  const general = consolidate([...balances.values()]);

  const selected = cajaId ? accounts.filter((a) => a.id === cajaId) : accounts;
  const selIds = new Set(selected.map((a) => a.id));
  const internal = internalTransferIds(all, selIds);
  const byId = new Map(all.map((m) => [m.id, m]));
  const reversed = new Set(all.map((m) => m.reverses_id).filter(Boolean) as string[]);

  // Resumen del período para las cajas elegidas.
  const summary = CURRENCIES.map((c) => {
    let opening = 0;
    for (const a of selected) if (a.opening_date < desde) opening += c === "USD" ? a.opening_usd : a.opening_ars;
    let openings = 0;
    for (const a of selected) if (a.opening_date >= desde && a.opening_date <= hasta) openings += c === "USD" ? a.opening_usd : a.opening_ars;
    let inflow = 0;
    let outflow = 0;
    for (const m of all) {
      if (!m.account_id || !selIds.has(m.account_id) || m.currency !== c) continue;
      if (m.cash_date < desde) {
        opening += signed(m);
        continue;
      }
      if (m.cash_date > hasta || internal.has(m.id)) continue;
      const orig = m.reverses_id ? byId.get(m.reverses_id) : null;
      const side = orig ? orig.direction : m.direction;
      const v = orig ? -m.amount : m.amount;
      if (side === "in") inflow += v;
      else outflow += v;
    }
    // Transferencias internas en el período: no son ingreso ni egreso, pero sí
    // mueven cada caja: el saldo final se calcula con todo.
    let closing = opening + openings;
    for (const m of all) {
      if (!m.account_id || !selIds.has(m.account_id) || m.currency !== c) continue;
      if (m.cash_date >= desde && m.cash_date <= hasta) closing += signed(m);
    }
    return { currency: c, opening, openings, inflow, outflow, closing };
  }).filter((x) => x.opening || x.openings || x.inflow || x.outflow || x.closing);

  const unimputed = all.filter(
    (m) => m.direction === "out" && m.category === "expense" && !m.expense_id && !m.reverses_id && !reversed.has(m.id),
  );

  // Libro: filtros.
  const expenseIds = [...new Set(all.map((m) => m.expense_id).filter(Boolean) as string[])];
  const expenses = expenseIds.length ? await loadExpenses(ctx.companyId, { ids: expenseIds }) : [];
  const expenseById = new Map(expenses.map((e) => [e.id, e]));
  const list = (sinImputar ? unimputed : all)
    .filter((m) => m.account_id && selIds.has(m.account_id))
    .filter((m) => sinImputar || (m.cash_date >= desde && m.cash_date <= hasta))
    .filter((m) => !moneda || m.currency === moneda)
    .filter((m) => !categoria || m.category === categoria)
    .filter((m) => !usuario || m.created_by === usuario)
    .filter((m) => !branchId || m.branch_id === branchId);

  // Saldo corrido: sólo con una caja y una moneda.
  const running = new Map<string, number>();
  if (cajaId && moneda && !sinImputar) {
    const acc = accounts.find((a) => a.id === cajaId)!;
    let bal = moneda === "USD" ? acc.opening_usd : acc.opening_ars;
    const asc = all
      .filter((m) => m.account_id === cajaId && m.currency === moneda)
      .sort((a, b) => (a.cash_date + a.created_at).localeCompare(b.cash_date + b.created_at));
    for (const m of asc) {
      bal += signed(m);
      running.set(m.id, bal);
    }
  }

  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const unitById = new Map(units.map((u) => [u.id, u]));
  const accountOpts = accounts.map((a) => ({ id: a.id, name: a.name, active: a.active, locked_until: a.locked_until }));
  const unitOpts = units
    .filter((u) => u.status !== "written_off")
    .map((u) => ({ id: u.id, label: `${unitTitle(u)}${u.plate ? ` · ${u.plate}` : ""}` }));
  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, sp(v)])));
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") p.delete(k);
      else p.set(k, v);
    }
    return `?${p.toString()}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Cada cobro y pago de Finanzas es un movimiento de una caja. Los saldos van por moneda y nunca se suman pesos con dólares.
          Un error se corrige revirtiendo el movimiento: nada se borra.
        </p>
        <div className="flex flex-wrap gap-2">
          <MovementDialog accounts={accountOpts} units={unitOpts} suppliers={suppliers} defaultAccountId={cajaId || undefined}
            trigger={<Button><Plus className="mr-2 size-4" /> Movimiento</Button>} />
          <TransferDialog accounts={accountOpts} trigger={<Button variant="outline" className="bg-card"><ArrowLeftRight className="mr-2 size-4" /> Transferencia</Button>} />
          <TransferDialog accounts={accountOpts} exchange trigger={<Button variant="outline" className="bg-card"><Repeat className="mr-2 size-4" /> Cambio de moneda</Button>} />
          {ctx.isAdmin && (
            <AccountDialog branches={ctx.branches} people={people}
              trigger={<Button variant="outline" className="bg-card"><Landmark className="mr-2 size-4" /> Nueva caja</Button>} />
          )}
        </div>
      </div>

      {accounts.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Todavía no hay cajas que puedas ver. Un administrador las crea desde acá.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href={qs({ caja: null })}>
            <Card className={cn("flex h-full flex-col gap-2 p-4 transition-colors hover:bg-muted/40", !cajaId && "ring-2 ring-primary")}>
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Wallet className="size-4 text-accent" /> Caja general
              </div>
              {general.map((b) => (
                <p key={b.currency} className={cn("text-xl font-bold tracking-tight", b.balance < 0 && "text-destructive")}>
                  {money(b.balance, b.currency)}
                </p>
              ))}
              <p className="text-xs text-muted-foreground">Suma de {accounts.length} caja(s), por moneda</p>
            </Card>
          </Link>
          {accounts.map((a) => {
            const bs = balances.get(a.id) ?? [];
            return (
              <Card key={a.id} className={cn("flex flex-col gap-2 p-4", cajaId === a.id && "ring-2 ring-primary", !a.active && "opacity-60")}>
                <div className="flex items-start justify-between gap-2">
                  <Link href={qs({ caja: a.id })} className="min-w-0">
                    <p className="truncate font-medium hover:underline">{a.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {ACCOUNT_KIND_LABEL[a.kind]}
                      {a.responsible_id ? ` · ${personName.get(a.responsible_id) ?? ""}` : ""}
                      {a.branch_id ? ` · ${ctx.branches.find((b) => b.id === a.branch_id)?.name ?? ""}` : ""}
                    </p>
                  </Link>
                  {ctx.isAdmin && (
                    <div className="flex shrink-0">
                      <LockDialog id={a.id} name={a.name} lockedUntil={a.locked_until}
                        trigger={<Button size="icon" variant="ghost" className="size-7" title="Cierre de caja"><Lock className="size-3.5" /></Button>} />
                      <AccountDialog
                        id={a.id}
                        branches={ctx.branches}
                        people={people}
                        initial={{
                          name: a.name,
                          kind: a.kind,
                          branch_id: a.branch_id ?? "",
                          responsible_id: a.responsible_id ?? "",
                          visibility: a.visibility,
                          opening_date: a.opening_date,
                          opening_ars: String(Math.round(a.opening_ars)),
                          opening_usd: String(Math.round(a.opening_usd)),
                          active: a.active,
                          sort: String(a.sort),
                          notes: a.notes ?? "",
                        }}
                        trigger={<Button size="icon" variant="ghost" className="size-7" title="Editar"><Pencil className="size-3.5" /></Button>}
                      />
                    </div>
                  )}
                </div>
                {bs.filter((b) => b.balance !== 0 || b.currency === "ARS").map((b) => (
                  <p key={b.currency} className={cn("text-lg font-bold tracking-tight", b.balance < 0 && "text-destructive")}>
                    {money(b.balance, b.currency)}
                  </p>
                ))}
                {a.locked_until && <Badge variant="secondary" className="w-fit text-[10px]">Cerrada hasta {fmtDate(a.locked_until)}</Badge>}
              </Card>
            );
          })}
        </div>
      )}

      {unimputed.length > 0 && (
        <Link href={qs({ sinimputar: sinImputar ? null : "1" })}
          className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm hover:underline">
          {unimputed.length} egreso(s) de gastos sin imputar: pagaste algo y no se cargó a qué gasto corresponde.{" "}
          {sinImputar ? "Ver todos los movimientos" : "Ver e imputar"} →
        </Link>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <form className="flex flex-wrap items-end gap-2" action="/admin/finanzas/cajas">
            {["caja", "moneda", "categoria", "usuario", "sucursal"].map((k) =>
              sp(params[k]) ? <input key={k} type="hidden" name={k} value={sp(params[k])} /> : null,
            )}
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Desde
              <input type="date" name="desde" defaultValue={desde} className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Hasta
              <input type="date" name="hasta" defaultValue={hasta} className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
            </label>
            <Button type="submit" variant="outline" className="bg-card">Ver período</Button>
          </form>
          <ParamSelect param="moneda" value={moneda} allLabel="Todas las monedas" options={[{ value: "ARS", label: "Pesos" }, { value: "USD", label: "Dólares" }]} />
          <ParamSelect param="categoria" value={categoria} allLabel="Todas las categorías"
            options={Object.entries(MOVEMENT_CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} />
          <ParamSelect param="usuario" value={usuario} allLabel="Cualquier usuario"
            options={people.filter((p) => p.role !== "sales").map((p) => ({ value: p.id, label: p.name }))} />
          {ctx.branches.length > 1 && (
            <ParamSelect param="sucursal" value={branchId} allLabel="Todas las sucursales" options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))} />
          )}
        </div>

        {!sinImputar && summary.length > 0 && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {summary.map((s) => (
              <Card key={s.currency} className="grid grid-cols-2 gap-2 p-4 text-sm sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Saldo inicial</p>
                  <p className="font-mono font-semibold">{money(s.opening + s.openings, s.currency)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Ingresos</p>
                  <p className="font-mono font-semibold text-success">{money(s.inflow, s.currency)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Egresos</p>
                  <p className="font-mono font-semibold text-destructive">{money(s.outflow, s.currency)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Saldo final</p>
                  <p className={cn("font-mono font-semibold", s.closing < 0 && "text-destructive")}>{money(s.closing, s.currency)}</p>
                </div>
                <p className="col-span-full text-[11px] text-muted-foreground">
                  {cajaId ? accName.get(cajaId) : "Caja general"} · {fmtDate(desde)} al {fmtDate(hasta)}
                  {!cajaId && " · las transferencias entre cajas no cuentan como ingreso ni egreso"}
                </p>
              </Card>
            ))}
          </div>
        )}

        <div className="overflow-hidden rounded-md border">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  {!cajaId && <th className="px-3 py-2 text-left">Caja</th>}
                  <th className="px-3 py-2 text-left">Concepto</th>
                  <th className="px-3 py-2 text-left">Vínculo</th>
                  <th className="px-3 py-2 text-left">Medio</th>
                  <th className="px-3 py-2 text-right">Entrada</th>
                  <th className="px-3 py-2 text-right">Salida</th>
                  {running.size > 0 && <th className="px-3 py-2 text-right">Saldo</th>}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">Sin movimientos en el período.</td></tr>
                )}
                {list.map((m) => (
                  <MovementRow
                    key={m.id}
                    m={m}
                    showAccount={!cajaId}
                    accName={accName}
                    personName={personName}
                    supplierName={supplierName}
                    unitTitleOf={(id) => {
                      const u = unitById.get(id);
                      return u ? `${unitTitle(u)}${u.plate ? ` · ${u.plate}` : ""}` : "Unidad";
                    }}
                    expenseLabel={(id) => {
                      const e = expenseById.get(id);
                      return e ? `${categoryLabel(e.category)}${e.description ? ` · ${e.description}` : ""}` : "Gasto";
                    }}
                    reversed={reversed.has(m.id)}
                    running={running.get(m.id)}
                    isAdmin={ctx.isAdmin}
                    units={unitOpts}
                    branches={ctx.branches}
                    suppliers={suppliers}
                    internal={internal.has(m.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{list.length} movimiento(s).</p>
      </section>
    </div>
  );
}

function MovementRow({
  m,
  showAccount,
  accName,
  personName,
  supplierName,
  unitTitleOf,
  expenseLabel,
  reversed,
  running,
  isAdmin,
  units,
  branches,
  suppliers,
  internal,
}: {
  m: FinMovement;
  showAccount: boolean;
  accName: Map<string, string>;
  personName: Map<string, string>;
  supplierName: Map<string, string>;
  unitTitleOf: (id: string) => string;
  expenseLabel: (id: string) => string;
  reversed: boolean;
  running?: number;
  isAdmin: boolean;
  units: { id: string; label: string }[];
  branches: { id: string; name: string }[];
  suppliers: { id: string; name: string; active: boolean }[];
  internal: boolean;
}) {
  const dim = reversed || !!m.reverses_id;
  return (
    <tr className={cn("border-b bg-card last:border-0", dim && "text-muted-foreground")}>
      <td className="whitespace-nowrap px-3 py-2">
        {fmtDate(m.cash_date)}
        {m.op_date !== m.cash_date && <div className="text-[10px] text-muted-foreground">op. {fmtDate(m.op_date)}</div>}
      </td>
      {showAccount && <td className="px-3 py-2 text-xs">{m.account_id ? accName.get(m.account_id) : "—"}</td>}
      <td className="px-3 py-2">
        <span className={cn(dim && "line-through decoration-muted-foreground/50")}>{m.concept ?? MOVEMENT_CATEGORY_LABEL[m.category]}</span>
        <div className="flex flex-wrap gap-1 text-[10px] text-muted-foreground">
          <span>{MOVEMENT_CATEGORY_LABEL[m.category]}</span>
          {m.reverses_id && <Badge variant="outline" className="h-4 px-1 text-[9px]">Reversa</Badge>}
          {reversed && <Badge variant="outline" className="h-4 px-1 text-[9px]">Revertido</Badge>}
          {internal && <Badge variant="outline" className="h-4 px-1 text-[9px]">Interna</Badge>}
          {m.reconciled_at && <Badge variant="outline" className="h-4 px-1 text-[9px] text-success">Conciliado</Badge>}
          {m.created_by && <span>· {personName.get(m.created_by) ?? "—"}</span>}
          {m.notes && <span>· {m.notes}</span>}
        </div>
      </td>
      <td className="px-3 py-2 text-xs">
        {m.unit_id && <Link href={`/admin/finanzas/stock/${m.unit_id}?tab=cobros`} className="block hover:underline">{unitTitleOf(m.unit_id)}</Link>}
        {m.expense_id && <span className="block text-muted-foreground">{expenseLabel(m.expense_id)}</span>}
        {m.supplier_id && (
          <Link href={`/admin/finanzas/proveedores/${m.supplier_id}`} className="block text-muted-foreground hover:underline">{supplierName.get(m.supplier_id)}</Link>
        )}
        {m.loan_id && <Link href={`/admin/finanzas/creditos/${m.loan_id}`} className="block text-muted-foreground hover:underline">Crédito</Link>}
        {m.counterparty && <span className="block text-muted-foreground">{m.counterparty}</span>}
        {m.category === "expense" && !m.expense_id && !m.reverses_id && !reversed && <span className="text-warning-foreground">Sin imputar</span>}
      </td>
      <td className="px-3 py-2 text-xs">{METHOD_LABEL[m.method as keyof typeof METHOD_LABEL] ?? m.method}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-success">{m.direction === "in" ? money(m.amount, m.currency) : ""}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-destructive">{m.direction === "out" ? money(m.amount, m.currency) : ""}</td>
      {running !== undefined && <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(running, m.currency)}</td>}
      <td className="px-3 py-2">
        <MovementRowActions
          isAdmin={isAdmin}
          units={units}
          branches={branches}
          suppliers={suppliers}
          m={{
            id: m.id,
            direction: m.direction,
            category: m.category,
            op_date: m.op_date,
            cash_date: m.cash_date,
            concept: m.concept,
            counterparty: m.counterparty,
            notes: m.notes,
            currency: m.currency,
            expense_id: m.expense_id,
            due_id: m.due_id,
            reverses_id: m.reverses_id,
            reversed,
            reconciled: !!m.reconciled_at,
            method: m.method,
          }}
        />
      </td>
    </tr>
  );
}
