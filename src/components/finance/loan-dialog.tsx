"use client";

import { Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { cancelLoan, createLoan } from "@/app/(app)/admin/finanzas/money-actions";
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
import { formatMoney } from "@/lib/format";

import {
  AccountSelect,
  CurrencySelect,
  Field,
  MethodSelect,
  ReasonDialog,
  SimpleSelect,
  sym,
  todayYmd,
  type AccountOption,
} from "./fields";

type Row = { installment_no: number; due_date: string; amount: string; capital: string; interest: string };

function addMonth(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m, Math.min(day, 28))).toISOString().slice(0, 10);
}

export function LoanDialog({
  trigger,
  accounts,
  branches,
  isAdmin,
}: {
  trigger: ReactNode;
  accounts: AccountOption[];
  branches: { id: string; name: string }[];
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = () => ({
    direction: "received" as "received" | "granted",
    counterparty: "",
    currency: "ARS" as "ARS" | "USD",
    principal: "",
    annual_rate: "0",
    count: "12",
    first_due: addMonth(todayYmd()),
    start_date: todayYmd(),
    branch_id: isAdmin ? "" : (branches[0]?.id ?? ""),
    notes: "",
    disburse: true,
    account_id: accounts.find((a) => a.active)?.id ?? "",
    method: "transfer",
  });
  const [v, setV] = useState(base);
  const [rows, setRows] = useState<Row[]>([]);
  const set = <K extends keyof ReturnType<typeof base>>(k: K, x: ReturnType<typeof base>[K]) => setV((d) => ({ ...d, [k]: x }));

  function generate() {
    const p = Number(v.principal);
    const n = Math.min(Number(v.count), 360);
    if (!p || !n) return void toast.error("Cargá el capital y la cantidad de cuotas");
    setRows(
      frenchSchedule(p, Number(v.annual_rate || 0), n, v.first_due).map((s) => ({
        installment_no: s.installment_no,
        due_date: s.due_date,
        amount: String(s.amount),
        capital: String(s.capital),
        interest: String(s.interest),
      })),
    );
  }

  const capSum = rows.reduce((a, r) => a + Number(r.capital || 0), 0);
  const intSum = rows.reduce((a, r) => a + Number(r.interest || 0), 0);
  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        const next = { ...r, ...patch };
        if ("capital" in patch || "interest" in patch) next.amount = String(Number(next.capital || 0) + Number(next.interest || 0));
        return next;
      }),
    );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) { setV(base()); setRows([]); } setOpen(o); }}>
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo crédito</DialogTitle>
          <DialogDescription>
            Las cuotas quedan como cuentas a pagar (recibido) o a cobrar (otorgado). Cada cuota pagada es un movimiento de caja,
            con su capital e interés. Para financiar una venta, usá “Crédito de la agencia” al registrar la venta.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Tipo" className="col-span-2">
            <SimpleSelect value={v.direction} onChange={(x) => set("direction", x as "received" | "granted")}
              options={[
                { value: "received", label: "Recibido por la agencia" },
                { value: "granted", label: "Otorgado a un tercero" },
              ]} />
          </Field>
          <Field label={v.direction === "received" ? "Prestamista" : "Deudor"} className="col-span-2">
            <Input value={v.counterparty} onChange={(e) => set("counterparty", e.target.value)} placeholder="Ej. Banco Nación, socio" />
          </Field>
          <Field label="Moneda"><CurrencySelect value={v.currency} onChange={(x) => set("currency", x)} /></Field>
          <Field label="Capital"><MoneyInput prefix={sym(v.currency)} value={v.principal} onValueChange={(x) => set("principal", x)} /></Field>
          <Field label="Tasa anual %"><Input inputMode="decimal" value={v.annual_rate} onChange={(e) => set("annual_rate", e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} /></Field>
          <Field label="Cuotas"><Input inputMode="numeric" value={v.count} onChange={(e) => set("count", e.target.value.replace(/\D/g, "").slice(0, 3))} /></Field>
          <Field label="Fecha del crédito"><DatePicker value={v.start_date} onChange={(x) => set("start_date", x)} clearable={false} /></Field>
          <Field label="1er vencimiento"><DatePicker value={v.first_due} onChange={(x) => set("first_due", x)} clearable={false} /></Field>
          <Field label="Sucursal" className="col-span-2">
            <SimpleSelect value={v.branch_id} onChange={(x) => set("branch_id", x)} emptyLabel={isAdmin ? "Toda la concesionaria" : undefined}
              options={branches.map((b) => ({ value: b.id, label: b.name }))} />
          </Field>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">Cuotas ({rows.length})</span>
          <Button size="sm" variant="outline" onClick={generate}><Wand2 className="mr-1 size-4" /> Generar cuotas</Button>
        </div>
        {rows.length > 0 && (
          <div className="max-h-64 overflow-y-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted text-muted-foreground">
                <tr><th className="px-2 py-1 text-left">#</th><th className="px-2 py-1 text-left">Vence</th><th className="px-2 py-1 text-right">Capital</th><th className="px-2 py-1 text-right">Interés</th><th className="px-2 py-1 text-right">Cuota</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="px-2 py-1">{r.installment_no}</td>
                    <td className="px-2 py-1"><input type="date" className="bg-transparent" value={r.due_date} onChange={(e) => setRow(i, { due_date: e.target.value })} /></td>
                    <td className="px-2 py-1 text-right"><input className="w-24 bg-transparent text-right" value={r.capital} onChange={(e) => setRow(i, { capital: e.target.value.replace(/[^\d.]/g, "") })} /></td>
                    <td className="px-2 py-1 text-right"><input className="w-20 bg-transparent text-right" value={r.interest} onChange={(e) => setRow(i, { interest: e.target.value.replace(/[^\d.]/g, "") })} /></td>
                    <td className="px-2 py-1 text-right font-mono">{formatMoney(Number(r.amount), v.currency)}</td>
                    <td className="px-1"><button type="button" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i).map((x, k) => ({ ...x, installment_no: k + 1 })))} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-3" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 && (
          <p className={`text-xs ${Math.abs(capSum - Number(v.principal || 0)) > 1 ? "text-destructive" : "text-muted-foreground"}`}>
            Capital de las cuotas {formatMoney(capSum, v.currency)} (debe sumar {formatMoney(Number(v.principal || 0), v.currency)}) · intereses {formatMoney(intSum, v.currency)}
          </p>
        )}

        <div className="grid gap-3 rounded-md border p-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={v.disburse} onCheckedChange={(x) => set("disburse", x)} />
            {v.direction === "received" ? "El dinero ya entró a una caja" : "El dinero ya salió de una caja"}
          </label>
          {v.disburse && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Caja"><AccountSelect accounts={accounts} value={v.account_id} onChange={(x) => set("account_id", x)} /></Field>
              <Field label="Medio"><MethodSelect value={v.method} onChange={(x) => set("method", x)} /></Field>
            </div>
          )}
        </div>
        <Field label="Notas"><Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} /></Field>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button disabled={pending || !rows.length || !v.counterparty.trim()}
            onClick={() => start(async () => {
              const r = await createLoan({
                direction: v.direction,
                counterparty: v.counterparty,
                branch_id: v.branch_id || null,
                currency: v.currency,
                principal: v.principal,
                annual_rate: v.annual_rate,
                start_date: v.start_date,
                notes: v.notes,
                schedule: rows,
                disburse: v.disburse ? { account_id: v.account_id, method: v.method as "cash", date: v.start_date } : null,
              });
              if (!r.ok) return void toast.error(r.message);
              toast.success("Crédito cargado");
              setOpen(false);
              window.location.assign(`/admin/finanzas/creditos/${r.id}`);
            })}>
            Guardar crédito
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CancelLoanButton({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="outline" className="text-destructive" onClick={() => setOpen(true)}>Anular crédito</Button>
      <ReasonDialog
        open={open}
        title="Anular crédito"
        description="Se anulan las cuotas pendientes. Si ya hay cuotas pagadas o el desembolso en caja, primero hay que revertirlos."
        danger
        confirmLabel="Anular"
        pending={pending}
        onClose={() => setOpen(false)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await cancelLoan(id, reason);
            if (!r.ok) return void toast.error(r.message);
            toast.success("Crédito anulado");
            setOpen(false);
            router.refresh();
          })
        }
      />
    </>
  );
}
