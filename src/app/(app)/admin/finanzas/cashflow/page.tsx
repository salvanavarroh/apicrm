import Link from "next/link";

import { ParamSelect } from "@/components/finance/finance-nav";
import {
  CASHFLOW_IN,
  CASHFLOW_OUT,
  cashflow,
  obligations,
  rateAt,
  type CashflowByCurrency,
  type MovementCategory,
} from "@/lib/finance/calc";
import {
  loadAccounts,
  loadDues,
  loadExpenses,
  loadMovements,
  loadRates,
  requireFinance,
  todayAR,
} from "@/lib/finance/data";
import { fmtMonth, money, sp } from "@/lib/finance/format";
import { movementLineLabel } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

function shift(ym: string, months: number): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 7);
}
function monthEnd(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

const RANGES = [
  { value: "6", label: "Últimos 6 meses" },
  { value: "12", label: "Últimos 12 meses" },
  { value: "anio", label: "Este año" },
];

export default async function CashflowPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const branchId = sp(params.sucursal) || null;
  const cajaId = sp(params.caja);
  const rango = sp(params.rango) || "6";
  const moneda = sp(params.moneda);
  const equiv = sp(params.equivalente); // "", "ARS", "USD"
  const adelante = Number(sp(params.adelante) || "2");
  const today = todayAR();
  const current = today.slice(0, 7);
  const from = rango === "anio" ? `${today.slice(0, 4)}-01` : shift(current, -(Number(rango) - 1));
  const to = shift(current, Math.max(0, Math.min(adelante, 12)));

  const [accountsAll, movements, dues, expenses, rates] = await Promise.all([
    loadAccounts(ctx.companyId),
    loadMovements(ctx.companyId),
    loadDues(ctx.companyId, { branchId }),
    loadExpenses(ctx.companyId, { branchId }),
    loadRates(ctx.companyId),
  ]);
  const accounts = accountsAll
    .filter((a) => !cajaId || a.id === cajaId)
    .filter((a) => !branchId || a.branch_id === branchId);
  const obs = obligations(dues, expenses, today);
  const flows = cashflow({ accounts, movements, obligations: obs, fromMonth: from, toMonth: to, today }).filter(
    (f) => !moneda || f.currency === moneda,
  );

  const base = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    if (cajaId) p.set("caja", cajaId);
    if (branchId) p.set("sucursal", branchId);
    for (const [k, v] of Object.entries(patch)) p.set(k, v);
    return p.toString();
  };
  const cellHref = (currency: string, month: string, category?: MovementCategory) =>
    `/admin/finanzas/cajas?${base({ moneda: currency, desde: `${month}-01`, hasta: monthEnd(month), ...(category ? { categoria: category } : {}) })}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {ctx.branches.length > 1 && (
          <ParamSelect param="sucursal" value={branchId ?? ""} allLabel="Todas las sucursales" options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))} />
        )}
        <ParamSelect param="caja" value={cajaId} allLabel="Caja general (todas)" options={accountsAll.map((a) => ({ value: a.id, label: a.name }))} />
        <ParamSelect param="rango" value={rango} options={RANGES} />
        <ParamSelect param="adelante" value={String(adelante)}
          options={[
            { value: "0", label: "Sin proyección" },
            { value: "1", label: "Proyectar 1 mes" },
            { value: "2", label: "Proyectar 2 meses" },
            { value: "3", label: "Proyectar 3 meses" },
            { value: "6", label: "Proyectar 6 meses" },
          ]} />
        <ParamSelect param="moneda" value={moneda} allLabel="Todas las monedas" options={[{ value: "ARS", label: "Pesos" }, { value: "USD", label: "Dólares" }]} />
        <ParamSelect param="equivalente" value={equiv} allLabel="Sin equivalencia"
          options={[{ value: "ARS", label: "Equivalente en pesos" }, { value: "USD", label: "Equivalente en dólares" }]} />
      </div>

      {flows.length === 0 ? (
        <p className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          Sin movimientos en el período. El cashflow sale de las cajas: cada cobro, pago, aporte o retiro registrado.
        </p>
      ) : (
        flows.map((f) => <CurrencyFlow key={f.currency} f={f} current={current} cellHref={cellHref} />)
      )}

      {equiv && flows.length > 0 && (
        <EquivalentView flows={flows} target={equiv as "ARS" | "USD"} rates={rates} />
      )}

      <div className="rounded-md border bg-card p-4 text-xs text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">Cómo se arma</p>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>Es lo que entró y salió de las cajas, a la fecha de cobro o pago. Todo número lleva al detalle de movimientos.</li>
          <li>Una venta en consignación que cobra la agencia entra completa y sale la liquidación al dueño: lo que queda es la comisión.</li>
          <li>Una permuta (usado tomado en parte de pago) no es plata: no aparece acá, aunque cancela parte de la venta.</li>
          <li>Las transferencias entre las cajas elegidas no son ingreso ni egreso. Una reversa resta de la línea del movimiento original.</li>
          <li>Proyección: lo pendiente de cobrar y pagar (cuotas, gastos adeudados, compras, liquidaciones) en el mes en que vence; lo vencido, en el mes actual. Está separado de lo ya cobrado/pagado.</li>
          <li>Cada moneda va por separado. La vista equivalente usa la cotización registrada al cierre de cada mes y no cambia los importes originales.</li>
        </ul>
      </div>
    </div>
  );
}

function CurrencyFlow({
  f,
  current,
  cellHref,
}: {
  f: CashflowByCurrency;
  current: string;
  cellHref: (c: string, m: string, cat?: MovementCategory) => string;
}) {
  const inCats = CASHFLOW_IN.filter((c) => f.months.some((m) => m.in[c]));
  const outCats = CASHFLOW_OUT.filter((c) => f.months.some((m) => m.out[c]));
  const showProj = f.months.some((m) => m.projected != null);
  const cls = "px-3 py-2 text-right font-mono whitespace-nowrap";
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{f.currency === "USD" ? "Dólares" : "Pesos"}</h2>
        <p className="text-sm text-muted-foreground">
          Entró <b className="text-foreground">{money(f.totals.inflow, f.currency)}</b> · salió{" "}
          <b className="text-foreground">{money(f.totals.outflow, f.currency)}</b> · neto{" "}
          <b className={f.totals.net < 0 ? "text-destructive" : "text-success"}>{money(f.totals.net, f.currency)}</b>
          {(f.totals.overdueIn > 0 || f.totals.overdueOut > 0) && (
            <> · vencido: a cobrar {money(f.totals.overdueIn, f.currency)}, a pagar {money(f.totals.overdueOut, f.currency)}</>
          )}
        </p>
      </div>
      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="sticky left-0 bg-muted px-3 py-2 text-left">Concepto</th>
                {f.months.map((m) => (
                  <th key={m.month} className={cn("whitespace-nowrap px-3 py-2 text-right", m.month > current && "italic")}>
                    {fmtMonth(m.month)}
                    {m.month > current && " (próx.)"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="bg-card">
                <td className="sticky left-0 bg-card px-3 py-2 text-muted-foreground">Saldo inicial</td>
                {f.months.map((m) => <td key={m.month} className={cn(cls, "text-muted-foreground")}>{money(m.opening, f.currency)}</td>)}
              </tr>
              {f.months.some((m) => m.accountOpenings) && (
                <tr className="bg-card">
                  <td className="sticky left-0 bg-card px-3 py-1.5 pl-6 text-muted-foreground">Apertura de cajas</td>
                  {f.months.map((m) => <td key={m.month} className={cn(cls, "py-1.5 text-muted-foreground")}>{m.accountOpenings ? money(m.accountOpenings, f.currency) : "—"}</td>)}
                </tr>
              )}
              <GroupRow label="Ingresos" values={f.months.map((m) => m.inflow)} currency={f.currency} tone="in"
                hrefs={f.months.map((m) => cellHref(f.currency, m.month))} />
              {inCats.map((c) => (
                <LineRow key={`in-${c}`} label={movementLineLabel(c, "in")} values={f.months.map((m) => m.in[c] ?? 0)} currency={f.currency}
                  hrefs={f.months.map((m) => cellHref(f.currency, m.month, c))} />
              ))}
              <GroupRow label="Egresos" values={f.months.map((m) => m.outflow)} currency={f.currency} tone="out"
                hrefs={f.months.map((m) => cellHref(f.currency, m.month))} />
              {outCats.map((c) => (
                <LineRow key={`out-${c}`} label={movementLineLabel(c, "out")} values={f.months.map((m) => m.out[c] ?? 0)} currency={f.currency}
                  hrefs={f.months.map((m) => cellHref(f.currency, m.month, c))} />
              ))}
              <tr className="border-t-2 bg-card font-semibold">
                <td className="sticky left-0 bg-card px-3 py-2">Neto del mes</td>
                {f.months.map((m) => (
                  <td key={m.month} className={cn(cls, m.net < 0 ? "text-destructive" : m.net > 0 ? "text-success" : "text-muted-foreground")}>
                    {m.net ? money(m.net, f.currency) : "—"}
                  </td>
                ))}
              </tr>
              <tr className="bg-card font-semibold">
                <td className="sticky left-0 bg-card px-3 py-2">Saldo final</td>
                {f.months.map((m) => (
                  <td key={m.month} className={cn(cls, m.closing < 0 && "text-destructive")}>{money(m.closing, f.currency)}</td>
                ))}
              </tr>
              {showProj && (
                <>
                  <tr className="border-t bg-muted/40 text-xs uppercase text-muted-foreground">
                    <td className="sticky left-0 bg-muted px-3 py-1.5" colSpan={f.months.length + 1}>Proyección (pendiente, no cobrado ni pagado)</td>
                  </tr>
                  <tr className="bg-card">
                    <td className="sticky left-0 bg-card px-3 py-1.5 pl-6 text-muted-foreground">Cobros pendientes</td>
                    {f.months.map((m) => (
                      <td key={m.month} className={cn(cls, "py-1.5", m.expectedIn ? "text-success" : "text-muted-foreground")}>
                        {m.expectedIn ? <Link href={`/admin/finanzas/cobranzas?tipo=receivable&moneda=${f.currency}`} className="hover:underline">{money(m.expectedIn, f.currency)}</Link> : m.projected != null ? "—" : ""}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-card">
                    <td className="sticky left-0 bg-card px-3 py-1.5 pl-6 text-muted-foreground">Pagos pendientes</td>
                    {f.months.map((m) => (
                      <td key={m.month} className={cn(cls, "py-1.5", m.expectedOut ? "text-destructive" : "text-muted-foreground")}>
                        {m.expectedOut ? <Link href={`/admin/finanzas/cobranzas?tipo=payable&moneda=${f.currency}`} className="hover:underline">{money(m.expectedOut, f.currency)}</Link> : m.projected != null ? "—" : ""}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-card font-semibold">
                    <td className="sticky left-0 bg-card px-3 py-2">Saldo proyectado</td>
                    {f.months.map((m) => (
                      <td key={m.month} className={cn(cls, (m.projected ?? 0) < 0 && "text-destructive")}>
                        {m.projected != null ? money(m.projected, f.currency) : ""}
                      </td>
                    ))}
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function GroupRow({ label, values, currency, tone, hrefs }: { label: string; values: number[]; currency: string; tone: "in" | "out"; hrefs: string[] }) {
  return (
    <tr className="border-t bg-muted/40 font-semibold">
      <td className="sticky left-0 bg-muted px-3 py-2">{label}</td>
      {values.map((v, i) => (
        <td key={i} className={cn("whitespace-nowrap px-3 py-2 text-right font-mono", v ? (tone === "in" ? "text-success" : "text-destructive") : "text-muted-foreground")}>
          {v ? <Link href={hrefs[i]} className="hover:underline">{money(v, currency)}</Link> : "—"}
        </td>
      ))}
    </tr>
  );
}

function LineRow({ label, values, currency, hrefs }: { label: string; values: number[]; currency: string; hrefs: string[] }) {
  return (
    <tr className="bg-card">
      <td className="sticky left-0 bg-card px-3 py-1.5 pl-6 text-muted-foreground">{label}</td>
      {values.map((v, i) => (
        <td key={i} className="whitespace-nowrap px-3 py-1.5 text-right font-mono text-muted-foreground">
          {v ? <Link href={hrefs[i]} className="hover:underline">{money(v, currency)}</Link> : "—"}
        </td>
      ))}
    </tr>
  );
}

function EquivalentView({
  flows,
  target,
  rates,
}: {
  flows: CashflowByCurrency[];
  target: "ARS" | "USD";
  rates: { rate_date: string; usd_rate: number }[];
}) {
  const months = flows[0].months.map((m) => m.month);
  const rows = months.map((month) => {
    const rate = rateAt(rates, monthEnd(month));
    let net = 0;
    let closing = 0;
    let missing = false;
    for (const f of flows) {
      const m = f.months.find((x) => x.month === month)!;
      const conv = (v: number) => {
        if (f.currency === target) return v;
        if (!rate) {
          missing = true;
          return 0;
        }
        return f.currency === "USD" ? v * rate : v / rate;
      };
      net += conv(m.net);
      closing += conv(m.closing);
    }
    return { month, rate, net, closing, missing };
  });
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">Vista equivalente en {target === "USD" ? "dólares" : "pesos"}</h2>
      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left" />
                {rows.map((r) => <th key={r.month} className="whitespace-nowrap px-3 py-2 text-right">{fmtMonth(r.month)}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr className="bg-card">
                <td className="px-3 py-2 text-muted-foreground">Cotización usada</td>
                {rows.map((r) => <td key={r.month} className="px-3 py-2 text-right font-mono text-muted-foreground">{r.rate ? r.rate.toLocaleString("es-AR") : "falta"}</td>)}
              </tr>
              <tr className="bg-card">
                <td className="px-3 py-2">Neto del mes</td>
                {rows.map((r) => <td key={r.month} className="whitespace-nowrap px-3 py-2 text-right font-mono">{r.missing ? "—" : money(r.net, target)}</td>)}
              </tr>
              <tr className="bg-card font-semibold">
                <td className="px-3 py-2">Saldo final</td>
                {rows.map((r) => <td key={r.month} className="whitespace-nowrap px-3 py-2 text-right font-mono">{r.missing ? "—" : money(r.closing, target)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      {rows.some((r) => r.missing) && (
        <p className="text-xs text-muted-foreground">
          Faltan cotizaciones para algunos meses: cargalas en <Link href="/admin/finanzas/configuracion" className="underline">Configuración</Link>.
        </p>
      )}
    </section>
  );
}
