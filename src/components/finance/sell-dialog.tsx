"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { registerSale, type SaleInput } from "@/app/(app)/admin/finanzas/money-actions";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { frenchSchedule } from "@/lib/finance/calc";
import { PAYMENT_METHOD_LABEL } from "@/lib/finance/labels";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  AccountSelect,
  CurrencySelect,
  Field,
  MethodSelect,
  PersonSelect,
  SimpleSelect,
  sym,
  todayYmd,
  type AccountOption,
  type PersonOption,
} from "./fields";

type LineKind = "cash" | "installment" | "trade_in" | "loan";
type Line = {
  key: number;
  kind: LineKind;
  amount: string;
  due_date: string;
  collectNow: boolean;
  account_id: string;
  method: string;
  date: string;
  trade_in_unit_id: string;
  rate: string;
  count: string;
  first_due: string;
};

const KIND_LABEL: Record<LineKind, string> = {
  cash: "Contado",
  installment: "Cuota / saldo a cobrar",
  trade_in: "Permuta (usado)",
  loan: "Crédito de la agencia",
};

let seq = 0;

function nextMonth(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  const x = new Date(Date.UTC(y, m, Math.min(day, 28)));
  return x.toISOString().slice(0, 10);
}

export type SellUnit = {
  id: string;
  currency: "ARS" | "USD";
  list_price: number | null;
  origin: "purchase" | "trade_in" | "consignment";
  commission_type: "percent" | "fixed" | null;
  commission_value: number | null;
  /** Señas ya cobradas: cuentan como parte del precio. */
  deposits: number;
  buyer_name: string | null;
  lead_id: string | null;
};

export function SellDialog({
  trigger,
  unit,
  people,
  accounts,
  tradeIns,
  defaultSellerId,
}: {
  trigger: ReactNode;
  unit: SellUnit;
  people: PersonOption[];
  accounts: AccountOption[];
  /** Tomas en stock que pueden entrar como permuta. */
  tradeIns: { id: string; label: string; value: number | null; currency: string }[];
  defaultSellerId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const consignment = unit.origin === "consignment";
  const firstAccount = accounts.find((a) => a.active)?.id ?? "";

  const newLine = (kind: LineKind, amount = ""): Line => ({
    key: ++seq,
    kind,
    amount,
    due_date: kind === "installment" ? nextMonth(todayYmd()) : todayYmd(),
    collectNow: kind === "cash",
    account_id: firstAccount,
    method: "transfer",
    date: todayYmd(),
    trade_in_unit_id: "",
    rate: "0",
    count: "12",
    first_due: nextMonth(todayYmd()),
  });

  const init = () => ({
    sold_at: todayYmd(),
    lead_id: unit.lead_id ?? "",
    sale_price: unit.list_price != null ? String(Math.round(unit.list_price)) : "",
    delivered: false,
    delivered_at: todayYmd(),
    buyer_name: unit.buyer_name ?? "",
    buyer_doc: "",
    buyer_phone: "",
    seller_id: defaultSellerId ?? "",
    payment_method: "contado",
    sale_notes: "",
    paperwork_income: "",
    paperwork_currency: "ARS" as "ARS" | "USD",
    sale_collected_by: "agency" as "agency" | "owner",
    consignor_payout_override: "",
  });
  const [v, setV] = useState(init);
  const [lines, setLines] = useState<Line[]>([]);
  const set = <K extends keyof ReturnType<typeof init>>(k: K, x: ReturnType<typeof init>[K]) => setV((d) => ({ ...d, [k]: x }));
  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const ownerCollects = consignment && v.sale_collected_by === "owner";
  const price = Number(v.sale_price || 0);
  const planned = lines.reduce((a, l) => a + Number(l.amount || 0), 0);
  const remaining = Math.round((price - unit.deposits - planned) * 100) / 100;

  const schedules = useMemo(
    () =>
      new Map(
        lines
          .filter((l) => l.kind === "loan" && Number(l.amount) > 0 && Number(l.count) > 0 && l.first_due)
          .map((l) => [l.key, frenchSchedule(Number(l.amount), Number(l.rate || 0), Math.min(Number(l.count), 360), l.first_due)]),
      ),
    [lines],
  );

  function addLine(kind: LineKind) {
    // Lo que falta se calcula sobre el estado más reciente del plan (no sobre
    // el de este render), para que la línea nueva complete el saldo exacto.
    setLines((ls) => {
      const rest = Math.max(0, price - unit.deposits - ls.reduce((a, l) => a + Number(l.amount || 0), 0));
      return [...ls, newLine(kind, rest > 0 ? String(Math.round(rest)) : "")];
    });
  }

  function submit() {
    start(async () => {
      const payload: SaleInput = {
        ...v,
        delivered_at: v.delivered ? v.delivered_at : null,
        payment_method: (v.payment_method || null) as SaleInput["payment_method"],
        lines: ownerCollects
          ? []
          : lines.map((l) => ({
              kind: l.kind,
              amount: l.amount,
              due_date: l.kind === "cash" ? v.sold_at : l.due_date,
              trade_in_unit_id: l.kind === "trade_in" ? l.trade_in_unit_id || null : null,
              collect:
                (l.kind === "cash" || l.kind === "installment") && l.collectNow
                  ? { account_id: l.account_id, method: l.method as "cash", date: l.date }
                  : null,
              loan: l.kind === "loan" ? { annual_rate: l.rate, schedule: schedules.get(l.key) ?? [] } : null,
            })),
      };
      const r = await registerSale(unit.id, payload);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success(remaining > 0.5 && !ownerCollects ? "Venta registrada · quedó saldo sin plan de cobro" : "Venta registrada");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setV(init());
          const rest = (unit.list_price ?? 0) - unit.deposits;
          setLines(rest > 0 ? [newLine("cash", String(Math.round(rest)))] : []);
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar venta</DialogTitle>
          <DialogDescription>
            El margen se calcula con el precio de venta. El plan de cobro arma las cuentas a cobrar; lo que se cobra
            ahora entra a la caja elegida.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Fecha de venta">
              <DatePicker value={v.sold_at} onChange={(x) => set("sold_at", x)} clearable={false} />
            </Field>
            <Field label="Precio de venta">
              <MoneyInput prefix={sym(unit.currency)} value={v.sale_price} onValueChange={(x) => set("sale_price", x)} />
            </Field>
            <Field label="Vendedor">
              <PersonSelect people={people} value={v.seller_id} onChange={(x) => set("seller_id", x)} />
            </Field>
            <Field label="Forma de pago">
              <SimpleSelect
                value={v.payment_method}
                onChange={(x) => set("payment_method", x)}
                options={Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }))}
              />
            </Field>
            <Field label="Comprador" className="col-span-2">
              <Input value={v.buyer_name} onChange={(e) => set("buyer_name", e.target.value)} />
            </Field>
            <Field label="DNI / CUIT"><Input value={v.buyer_doc} onChange={(e) => set("buyer_doc", e.target.value)} /></Field>
            <Field label="Teléfono"><Input value={v.buyer_phone} onChange={(e) => set("buyer_phone", e.target.value)} /></Field>
            <Field label="Gestoría cobrada al comprador">
              <MoneyInput prefix={sym(v.paperwork_currency)} value={v.paperwork_income} onValueChange={(x) => set("paperwork_income", x)} />
            </Field>
            <Field label="Moneda gestoría">
              <CurrencySelect value={v.paperwork_currency} onChange={(x) => set("paperwork_currency", x)} />
            </Field>
            <div className="col-span-2 flex items-end gap-3">
              <label className="flex items-center gap-2 pb-2 text-sm">
                <Switch checked={v.delivered} onCheckedChange={(x) => set("delivered", x)} /> Ya se entregó
              </label>
              {v.delivered && (
                <Field label="Fecha de entrega" className="w-40">
                  <DatePicker value={v.delivered_at} onChange={(x) => set("delivered_at", x)} clearable={false} />
                </Field>
              )}
            </div>
          </div>

          {consignment && (
            <fieldset className="grid gap-3 rounded-md border p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Consignación</legend>
              <div className="flex flex-wrap gap-2 text-sm">
                {(
                  [
                    ["agency", "Cobra la agencia y le liquida al dueño"],
                    ["owner", "El comprador le paga al dueño; el dueño paga la comisión"],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => set("sale_collected_by", k)}
                    className={cn("rounded-md border px-3 py-1.5 text-left", v.sale_collected_by === k ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground")}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {v.sale_collected_by === "agency" ? (
                <Field label="Liquidación al dueño (opcional)" hint="Vacío = venta − comisión − gastos a cargo del dueño" className="sm:w-72">
                  <MoneyInput prefix={sym(unit.currency)} value={v.consignor_payout_override} onValueChange={(x) => set("consignor_payout_override", x)} />
                </Field>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Queda a cobrarle al dueño la comisión más los gastos a su cargo. La venta no pasa por la caja de la agencia.
                </p>
              )}
            </fieldset>
          )}

          {!ownerCollects && (
            <fieldset className="grid gap-3 rounded-md border p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Plan de cobro</legend>
              {unit.deposits > 0 && (
                <p className="text-xs text-muted-foreground">
                  Señas ya cobradas: <b className="text-foreground">{formatMoney(unit.deposits, unit.currency)}</b> (cuentan como parte del precio).
                </p>
              )}
              {lines.map((l) => (
                <div key={l.key} className="grid gap-2 rounded-md bg-muted/40 p-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <Field label="Tipo" className="w-52">
                      <SimpleSelect
                        value={l.kind}
                        onChange={(x) => setLine(l.key, { kind: x as LineKind, collectNow: x === "cash" })}
                        options={(Object.keys(KIND_LABEL) as LineKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                      />
                    </Field>
                    <Field label={l.kind === "loan" ? "Capital financiado" : "Importe"} className="w-44">
                      <MoneyInput prefix={sym(unit.currency)} value={l.amount} onValueChange={(x) => setLine(l.key, { amount: x })} />
                    </Field>
                    {l.kind === "installment" && (
                      <Field label="Vence" className="w-40">
                        <DatePicker value={l.due_date} onChange={(x) => setLine(l.key, { due_date: x })} clearable={false} />
                      </Field>
                    )}
                    {l.kind === "trade_in" && (
                      <Field label="Usado que entra" className="min-w-56 flex-1">
                        <SimpleSelect
                          value={l.trade_in_unit_id}
                          onChange={(x) => {
                            const t = tradeIns.find((u) => u.id === x);
                            setLine(l.key, { trade_in_unit_id: x, amount: t?.value != null && t.currency === unit.currency ? String(Math.round(t.value)) : l.amount });
                          }}
                          emptyLabel="Cargalo después en Stock"
                          options={tradeIns.map((u) => ({ value: u.id, label: u.label }))}
                        />
                      </Field>
                    )}
                    {l.kind === "loan" && (
                      <>
                        <Field label="Tasa anual %" className="w-24">
                          <Input inputMode="decimal" value={l.rate} onChange={(e) => setLine(l.key, { rate: e.target.value.replace(",", ".").replace(/[^\d.]/g, "") })} />
                        </Field>
                        <Field label="Cuotas" className="w-20">
                          <Input inputMode="numeric" value={l.count} onChange={(e) => setLine(l.key, { count: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
                        </Field>
                        <Field label="1er vencimiento" className="w-40">
                          <DatePicker value={l.first_due} onChange={(x) => setLine(l.key, { first_due: x })} clearable={false} />
                        </Field>
                      </>
                    )}
                    <Button size="icon" variant="ghost" className="mb-0.5 text-destructive" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Quitar">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  {(l.kind === "cash" || l.kind === "installment") && (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex items-center gap-2 pb-2 text-sm">
                        <Switch checked={l.collectNow} onCheckedChange={(x) => setLine(l.key, { collectNow: x })} /> Cobrado ahora
                      </label>
                      {l.collectNow && (
                        <>
                          <Field label="Caja" className="w-48"><AccountSelect accounts={accounts} value={l.account_id} onChange={(x) => setLine(l.key, { account_id: x })} /></Field>
                          <Field label="Medio" className="w-40"><MethodSelect value={l.method} onChange={(x) => setLine(l.key, { method: x })} /></Field>
                          <Field label="Fecha" className="w-40"><DatePicker value={l.date} onChange={(x) => setLine(l.key, { date: x })} clearable={false} /></Field>
                        </>
                      )}
                    </div>
                  )}
                  {l.kind === "loan" && schedules.get(l.key) && (
                    <p className="text-xs text-muted-foreground">
                      {schedules.get(l.key)!.length} cuotas de {formatMoney(schedules.get(l.key)![0].amount, unit.currency)}
                      {" · "}interés total {formatMoney(schedules.get(l.key)!.reduce((a, s) => a + s.interest, 0), unit.currency)}
                      {" · "}la última vence el {schedules.get(l.key)!.at(-1)!.due_date.split("-").reverse().join("/")}
                    </p>
                  )}
                  {l.kind === "trade_in" && (
                    <p className="text-xs text-muted-foreground">La permuta cancela parte del precio sin entrar a caja.</p>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {(Object.keys(KIND_LABEL) as LineKind[]).map((k) => (
                  <Button key={k} size="sm" variant="outline" onClick={() => addLine(k)}>
                    <Plus className="mr-1 size-3.5" /> {KIND_LABEL[k]}
                  </Button>
                ))}
              </div>
              <div
                className={cn(
                  "rounded-md px-3 py-2 text-sm",
                  remaining < -0.5 ? "bg-destructive/10 text-destructive" : remaining > 0.5 ? "bg-warning/10" : "bg-success/10",
                )}
              >
                Precio {formatMoney(price, unit.currency)} · señas {formatMoney(unit.deposits, unit.currency)} · planificado{" "}
                {formatMoney(planned, unit.currency)} ·{" "}
                <b>
                  {remaining < -0.5
                    ? `excede en ${formatMoney(-remaining, unit.currency)}`
                    : remaining > 0.5
                      ? `falta planificar ${formatMoney(remaining, unit.currency)}`
                      : "cubierto"}
                </b>
              </div>
            </fieldset>
          )}

          <Field label="Notas de la venta">
            <Textarea rows={2} value={v.sale_notes} onChange={(e) => set("sale_notes", e.target.value)} />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending || remaining < -0.5 || !v.sale_price}>
            {pending ? "Guardando…" : "Registrar venta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
