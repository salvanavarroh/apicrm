"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { payExpense, registerDeposit, settleDue } from "@/app/(app)/admin/finanzas/money-actions";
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
import { formatMoney } from "@/lib/format";

import { AccountSelect, Field, MethodSelect, sym, todayYmd, type AccountOption } from "./fields";

/**
 * Registrar un pago (gasto, deuda a pagar) o un cobro (deuda a cobrar), total o
 * parcial, en una caja. Es el único lugar donde "se paga": todo lo demás lee el
 * saldo de los movimientos.
 */
export function PayDialog({
  trigger,
  target,
  direction,
  currency,
  balance,
  title,
  description,
  accounts,
}: {
  trigger: ReactNode;
  target: { kind: "expense" | "due"; id: string };
  direction: "in" | "out";
  currency: "ARS" | "USD";
  balance: number;
  title?: string;
  description?: string;
  accounts: AccountOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const init = () => ({
    amount: String(Math.round(balance)),
    account_id: accounts.find((a) => a.active)?.id ?? "",
    method: "transfer",
    date: todayYmd(),
    notes: "",
  });
  const [v, setV] = useState(init);
  const set = (k: keyof ReturnType<typeof init>, x: string) => setV((d) => ({ ...d, [k]: x }));

  function submit() {
    start(async () => {
      const input = { ...v, method: v.method as "cash", usd_rate: "" };
      const r = target.kind === "expense" ? await payExpense(target.id, input) : await settleDue(target.id, input);
      if (!r.ok) return void toast.error(r.message);
      toast.success(direction === "in" ? "Cobro registrado" : "Pago registrado");
      setOpen(false);
      router.refresh();
    });
  }

  const verb = direction === "in" ? "Cobrar" : "Pagar";
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setV(init());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title ?? verb}</DialogTitle>
          <DialogDescription>
            {description ?? `Saldo pendiente ${formatMoney(balance, currency)}. Puede ser un ${direction === "in" ? "cobro" : "pago"} parcial.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Importe">
              <MoneyInput prefix={sym(currency)} value={v.amount} onValueChange={(x) => set("amount", x)} />
            </Field>
            <Field label="Fecha">
              <DatePicker value={v.date} onChange={(x) => set("date", x)} clearable={false} />
            </Field>
            <Field label={direction === "in" ? "Entra a la caja" : "Sale de la caja"}>
              <AccountSelect accounts={accounts} value={v.account_id} onChange={(x) => set("account_id", x)} />
            </Field>
            <Field label="Medio">
              <MethodSelect value={v.method} onChange={(x) => set("method", x)} />
            </Field>
          </div>
          <Field label="Nota">
            <Input value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Ej. Nº de transferencia, recibo…" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending || !Number(v.amount) || !v.account_id}>
            {pending ? "Guardando…" : verb}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Seña de una unidad en stock: la reserva y cobra la seña en una caja. */
export function DepositDialog({
  trigger,
  unitId,
  currency,
  accounts,
  defaultCounterparty,
}: {
  trigger: ReactNode;
  unitId: string;
  currency: "ARS" | "USD";
  accounts: AccountOption[];
  defaultCounterparty?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const init = () => ({
    amount: "",
    account_id: accounts.find((a) => a.active)?.id ?? "",
    method: "transfer",
    date: todayYmd(),
    counterparty: defaultCounterparty ?? "",
    reserve: true,
  });
  const [v, setV] = useState(init);

  function submit() {
    start(async () => {
      const r = await registerDeposit(unitId, { ...v, method: v.method as "cash" });
      if (!r.ok) return void toast.error(r.message);
      toast.success("Seña registrada");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setV(init());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar seña</DialogTitle>
          <DialogDescription>
            La seña entra a la caja y después cuenta como parte del precio al registrar la venta.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Importe">
            <MoneyInput prefix={sym(currency)} value={v.amount} onValueChange={(x) => setV((d) => ({ ...d, amount: x }))} />
          </Field>
          <Field label="Fecha">
            <DatePicker value={v.date} onChange={(x) => setV((d) => ({ ...d, date: x }))} clearable={false} />
          </Field>
          <Field label="Caja">
            <AccountSelect accounts={accounts} value={v.account_id} onChange={(x) => setV((d) => ({ ...d, account_id: x }))} />
          </Field>
          <Field label="Medio">
            <MethodSelect value={v.method} onChange={(x) => setV((d) => ({ ...d, method: x }))} />
          </Field>
          <Field label="Quién seña" className="col-span-2">
            <Input value={v.counterparty} onChange={(e) => setV((d) => ({ ...d, counterparty: e.target.value }))} />
          </Field>
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <Switch checked={v.reserve} onCheckedChange={(x) => setV((d) => ({ ...d, reserve: x }))} /> Marcar la unidad como reservada
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending || !Number(v.amount) || !v.account_id}>
            {pending ? "Guardando…" : "Registrar seña"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
