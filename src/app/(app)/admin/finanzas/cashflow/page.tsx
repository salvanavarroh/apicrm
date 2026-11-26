import { ParamSelect } from "@/components/finance/finance-nav";
import { CASHFLOW_IN, CASHFLOW_OUT, cashflow, type CashflowLine } from "@/lib/finance/calc";
import { loadExpenses, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtMonth, money, sp } from "@/lib/finance/format";
import { CASHFLOW_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

function shift(ym: string, months: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 7);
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
  const rango = sp(params.rango) || "6";
  const moneda = sp(params.moneda);
  const today = todayAR();
  const current = today.slice(0, 7);
  const from = rango === "anio" ? `${today.slice(0, 4)}-01` : shift(current, -(Number(rango) - 1));
  // Un mes hacia adelante: lo que vence el mes que viene también es flujo.
  const to = shift(current, 1);

  const [units, expenses] = await Promise.all([
    loadUnits(ctx.companyId, { branchId }),
    loadExpenses(ctx.companyId, { branchId }),
  ]);
  const flows = cashflow(units, expenses, from, to).filter((f) => !moneda || f.currency === moneda);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {ctx.branches.length > 1 && (
          <ParamSelect
            param="sucursal"
            value={branchId ?? ""}
            allLabel="Todas las sucursales"
            options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))}
          />
        )}
        <ParamSelect param="rango" value={rango} options={RANGES} />
        <ParamSelect
          param="moneda"
          value={moneda}
          allLabel="Todas las monedas"
          options={[
            { value: "ARS", label: "Pesos" },
            { value: "USD", label: "Dólares" },
          ]}
        />
      </div>

      {flows.length === 0 ? (
        <p className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          Sin movimientos en el período. El cashflow se arma solo con las compras y
          ventas de Stock y los gastos cargados.
        </p>
      ) : (
        flows.map((f) => (
          <section key={f.currency} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">
                {f.currency === "USD" ? "Dólares" : "Pesos"}
              </h2>
              <p className="text-sm text-muted-foreground">
                Entró <b className="text-foreground">{money(f.totals.inflow, f.currency)}</b> · salió{" "}
                <b className="text-foreground">{money(f.totals.outflow, f.currency)}</b> · neto{" "}
                <b className={f.totals.net < 0 ? "text-destructive" : "text-success"}>{money(f.totals.net, f.currency)}</b>
                {f.totals.payable > 0 && (
                  <> · a pagar <b className="text-warning-foreground">{money(f.totals.payable, f.currency)}</b></>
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
                        <th key={m.month} className={cn("px-3 py-2 text-right whitespace-nowrap", m.month > current && "italic")}>
                          {fmtMonth(m.month)}
                          {m.month > current && " (próx.)"}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <GroupRow label="Entradas" months={f.months.map((m) => m.inflow)} currency={f.currency} tone="in" />
                    {CASHFLOW_IN.map((l) => (
                      <LineRow key={l} line={l} months={f.months.map((m) => m.lines[l])} currency={f.currency} />
                    ))}
                    <GroupRow label="Salidas" months={f.months.map((m) => m.outflow)} currency={f.currency} tone="out" />
                    {CASHFLOW_OUT.map((l) => (
                      <LineRow key={l} line={l} months={f.months.map((m) => m.lines[l])} currency={f.currency} />
                    ))}
                    <tr className="border-t-2 bg-card font-semibold">
                      <td className="sticky left-0 bg-card px-3 py-2">Neto del mes</td>
                      {f.months.map((m) => (
                        <td key={m.month} className={cn("px-3 py-2 text-right font-mono whitespace-nowrap", m.net < 0 ? "text-destructive" : m.net > 0 ? "text-success" : "text-muted-foreground")}>
                          {m.net ? money(m.net, f.currency) : "—"}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-card">
                      <td className="sticky left-0 bg-card px-3 py-2 text-muted-foreground">Acumulado</td>
                      {f.months.map((m) => (
                        <td key={m.month} className={cn("px-3 py-2 text-right font-mono whitespace-nowrap", m.cumulative < 0 ? "text-destructive" : "text-muted-foreground")}>
                          {money(m.cumulative, f.currency)}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-t bg-warning/5">
                      <td className="sticky left-0 bg-card px-3 py-2 text-muted-foreground">A pagar (adeudado)</td>
                      {f.months.map((m) => (
                        <td key={m.month} className={cn("px-3 py-2 text-right font-mono whitespace-nowrap", m.payable > 0 ? "text-warning-foreground font-semibold" : "text-muted-foreground")}>
                          {m.payable ? money(m.payable, f.currency) : "—"}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ))
      )}

      <div className="rounded-md border bg-card p-4 text-xs text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">Cómo se arma</p>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>Entradas: venta de stock propio y, en consignaciones, sólo la comisión (más el recupero de gastos a cargo del dueño), a la fecha de venta. La gestoría cobrada, también a la fecha de venta.</li>
          <li>Salidas: la compra de cada unidad propia a su fecha de ingreso (una toma en parte de pago cuenta como salida) y los gastos pagados, a su fecha de pago.</li>
          <li>Lo adeudado no es salida todavía: se muestra aparte, en el mes en que vence.</li>
          <li>Cada moneda va por separado: no se convierte nada.</li>
        </ul>
      </div>
    </div>
  );
}

function GroupRow({ label, months, currency, tone }: { label: string; months: number[]; currency: string; tone: "in" | "out" }) {
  return (
    <tr className="border-t bg-muted/40 font-semibold">
      <td className="sticky left-0 bg-muted px-3 py-2">{label}</td>
      {months.map((v, i) => (
        <td key={i} className={cn("px-3 py-2 text-right font-mono whitespace-nowrap", v ? (tone === "in" ? "text-success" : "text-destructive") : "text-muted-foreground")}>
          {v ? money(v, currency) : "—"}
        </td>
      ))}
    </tr>
  );
}

function LineRow({ line, months, currency }: { line: CashflowLine; months: number[]; currency: string }) {
  if (months.every((v) => !v)) return null;
  return (
    <tr className="bg-card">
      <td className="sticky left-0 bg-card px-3 py-1.5 pl-6 text-muted-foreground">{CASHFLOW_LABEL[line]}</td>
      {months.map((v, i) => (
        <td key={i} className="px-3 py-1.5 text-right font-mono whitespace-nowrap text-muted-foreground">
          {v ? money(v, currency) : "—"}
        </td>
      ))}
    </tr>
  );
}
