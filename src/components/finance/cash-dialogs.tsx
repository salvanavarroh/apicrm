"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import {
  createDue,
  createMovement,
  saveAccount,
  saveRate,
  setAccountLock,
  transfer,
} from "@/app/(app)/admin/finanzas/money-actions";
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
import { ACCOUNT_KIND_LABEL, MANUAL_IN, MANUAL_OUT, movementLineLabel } from "@/lib/finance/labels";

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

// ------------------------------------------------------------------- Caja --
export type AccountFormValues = {
  name: string;
  kind: "cash" | "bank" | "other";
  branch_id: string;
  responsible_id: string;
  visibility: "admins" | "branch";
  opening_date: string;
  opening_ars: string;
  opening_usd: string;
  active: boolean;
  sort: string;
  notes: string;
};

export function AccountDialog({
  trigger,
  id,
  initial,
  branches,
  people,
}: {
  trigger: ReactNode;
  id?: string;
  initial?: Partial<AccountFormValues>;
  branches: { id: string; name: string }[];
  people: PersonOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = (): AccountFormValues => ({
    name: "",
    kind: "cash",
    branch_id: "",
    responsible_id: "",
    visibility: "admins",
    opening_date: todayYmd(),
    opening_ars: "0",
    opening_usd: "0",
    active: true,
    sort: "0",
    notes: "",
    ...initial,
  });
  const [v, setV] = useState(base);
  const set = <K extends keyof AccountFormValues>(k: K, x: AccountFormValues[K]) => setV((d) => ({ ...d, [k]: x }));

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setV(base()); setOpen(o); }}>
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{id ? "Editar caja" : "Nueva caja / cuenta"}</DialogTitle>
          <DialogDescription>
            Cada caja tiene saldo en pesos y en dólares por separado. El saldo inicial es lo que había el día que se empezó a usar.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nombre" className="col-span-2"><Input value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Ej. Caja Juan, Banco Galicia" /></Field>
          <Field label="Tipo">
            <SimpleSelect value={v.kind} onChange={(x) => set("kind", x as AccountFormValues["kind"])}
              options={Object.entries(ACCOUNT_KIND_LABEL).map(([value, label]) => ({ value, label }))} />
          </Field>
          <Field label="Responsable">
            <PersonSelect people={people} value={v.responsible_id} onChange={(x) => set("responsible_id", x)} roles={["admin", "manager"]} />
          </Field>
          <Field label="Sucursal">
            <SimpleSelect value={v.branch_id} onChange={(x) => set("branch_id", x)} emptyLabel="Toda la concesionaria"
              options={branches.map((b) => ({ value: b.id, label: b.name }))} />
          </Field>
          <Field label="Quién la ve">
            <SimpleSelect value={v.visibility} onChange={(x) => set("visibility", x as "admins" | "branch")}
              options={[
                { value: "admins", label: "Administradores y su responsable" },
                { value: "branch", label: "También gerentes de la sucursal" },
              ]} />
          </Field>
          <Field label="Saldo inicial al">
            <DatePicker value={v.opening_date} onChange={(x) => set("opening_date", x)} clearable={false} />
          </Field>
          <div />
          <Field label="Saldo inicial en pesos"><MoneyInput prefix="$" value={v.opening_ars} onValueChange={(x) => set("opening_ars", x)} /></Field>
          <Field label="Saldo inicial en dólares"><MoneyInput prefix="US$" value={v.opening_usd} onValueChange={(x) => set("opening_usd", x)} /></Field>
          <Field label="Orden"><Input inputMode="numeric" value={v.sort} onChange={(e) => set("sort", e.target.value.replace(/[^\d-]/g, ""))} /></Field>
          <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={v.active} onCheckedChange={(x) => set("active", x)} /> Activa</label>
          <Field label="Notas" className="col-span-2"><Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button disabled={pending || !v.name.trim()}
            onClick={() => start(async () => {
              const r = await saveAccount(v, id);
              if (!r.ok) return void toast.error(r.message);
              toast.success(id ? "Caja actualizada" : "Caja creada");
              setOpen(false);
              router.refresh();
            })}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LockDialog({ trigger, id, name, lockedUntil }: { trigger: ReactNode; id: string; name: string; lockedUntil: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [date, setDate] = useState(lockedUntil ?? todayYmd());
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setDate(lockedUntil ?? todayYmd()); setOpen(o); }}>
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Cierre de {name}</DialogTitle>
          <DialogDescription>
            Nada con fecha hasta ese día se puede cargar, editar ni cambiar de fecha. Las correcciones se hacen con una reversa posterior.
          </DialogDescription>
        </DialogHeader>
        <Field label="Cerrada hasta"><DatePicker value={date} onChange={setDate} clearable={false} /></Field>
        <DialogFooter>
          {lockedUntil && (
            <Button variant="outline" disabled={pending}
              onClick={() => start(async () => {
                const r = await setAccountLock(id, null);
                if (!r.ok) return void toast.error(r.message);
                toast.success("Cierre quitado");
                setOpen(false);
                router.refresh();
              })}>
              Quitar cierre
            </Button>
          )}
          <Button disabled={pending}
            onClick={() => start(async () => {
              const r = await setAccountLock(id, date);
              if (!r.ok) return void toast.error(r.message);
              toast.success("Caja cerrada");
              setOpen(false);
              router.refresh();
            })}>
            Cerrar hasta esa fecha
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------- Movimiento manual --
export function MovementDialog({
  trigger,
  accounts,
  units,
  suppliers,
  defaultAccountId,
  defaultDirection = "in",
}: {
  trigger: ReactNode;
  accounts: AccountOption[];
  units: { id: string; label: string }[];
  suppliers: { id: string; name: string; active: boolean }[];
  defaultAccountId?: string;
  defaultDirection?: "in" | "out";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = () => ({
    account_id: defaultAccountId ?? accounts.find((a) => a.active)?.id ?? "",
    direction: defaultDirection as "in" | "out",
    category: defaultDirection === "in" ? "capital" : "withdrawal",
    amount: "",
    currency: "ARS" as "ARS" | "USD",
    op_date: todayYmd(),
    cash_date: todayYmd(),
    method: "cash",
    concept: "",
    counterparty: "",
    unit_id: "",
    supplier_id: "",
    notes: "",
  });
  const [v, setV] = useState(base);
  const cats = v.direction === "in" ? MANUAL_IN : MANUAL_OUT;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setV(base()); setOpen(o); }}>
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo movimiento</DialogTitle>
          <DialogDescription>
            Para aportes, retiros, ajustes y otros. Los cobros y pagos de ventas, compras y gastos se registran desde su cuenta
            (así quedan vinculados). Un egreso de gasto cargado acá queda “sin imputar” hasta asignarlo.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 flex gap-2">
            {(["in", "out"] as const).map((d) => (
              <button key={d} type="button"
                onClick={() => setV((x) => ({ ...x, direction: d, category: d === "in" ? "capital" : "withdrawal" }))}
                className={`flex-1 rounded-md border px-3 py-2 text-sm ${v.direction === d ? (d === "in" ? "border-success bg-success/10 font-medium" : "border-destructive bg-destructive/10 font-medium") : "text-muted-foreground"}`}>
                {d === "in" ? "Entrada" : "Salida"}
              </button>
            ))}
          </div>
          <Field label="Caja"><AccountSelect accounts={accounts} value={v.account_id} onChange={(x) => setV((d) => ({ ...d, account_id: x }))} /></Field>
          <Field label="Categoría">
            <SimpleSelect value={v.category} onChange={(x) => setV((d) => ({ ...d, category: x }))}
              options={cats.map((c) => ({ value: c, label: c === "expense" ? "Gasto (sin imputar)" : movementLineLabel(c, v.direction) }))} />
          </Field>
          <Field label="Moneda"><CurrencySelect value={v.currency} onChange={(x) => setV((d) => ({ ...d, currency: x }))} /></Field>
          <Field label="Importe"><MoneyInput prefix={sym(v.currency)} value={v.amount} onValueChange={(x) => setV((d) => ({ ...d, amount: x }))} /></Field>
          <Field label="Fecha de operación"><DatePicker value={v.op_date} onChange={(x) => setV((d) => ({ ...d, op_date: x }))} clearable={false} /></Field>
          <Field label="Fecha de cobro/pago"><DatePicker value={v.cash_date} onChange={(x) => setV((d) => ({ ...d, cash_date: x }))} clearable={false} /></Field>
          <Field label="Medio"><MethodSelect value={v.method} onChange={(x) => setV((d) => ({ ...d, method: x }))} /></Field>
          <Field label="Contraparte"><Input value={v.counterparty} onChange={(e) => setV((d) => ({ ...d, counterparty: e.target.value }))} /></Field>
          <Field label="Concepto" className="col-span-2"><Input value={v.concept} onChange={(e) => setV((d) => ({ ...d, concept: e.target.value }))} /></Field>
          <Field label="Unidad (opcional)">
            <SimpleSelect value={v.unit_id} onChange={(x) => setV((d) => ({ ...d, unit_id: x }))} emptyLabel="—" options={units.map((u) => ({ value: u.id, label: u.label }))} />
          </Field>
          <Field label="Proveedor (opcional)">
            <SimpleSelect value={v.supplier_id} onChange={(x) => setV((d) => ({ ...d, supplier_id: x }))} emptyLabel="—"
              options={suppliers.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button disabled={pending || !Number(v.amount) || !v.account_id}
            onClick={() => start(async () => {
              const r = await createMovement({ ...v, method: v.method as "cash", usd_rate: "" });
              if (!r.ok) return void toast.error(r.message);
              toast.success("Movimiento registrado");
              setOpen(false);
              router.refresh();
            })}>
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------- Transferencia / cambio de moneda --
export function TransferDialog({ trigger, accounts, exchange }: { trigger: ReactNode; accounts: AccountOption[]; exchange?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const first = accounts.find((a) => a.active)?.id ?? "";
  const base = () => ({
    from_account: first,
    to_account: exchange ? first : (accounts.filter((a) => a.active)[1]?.id ?? ""),
    amount: "",
    currency: "ARS" as "ARS" | "USD",
    to_amount: "",
    to_currency: (exchange ? "USD" : "ARS") as "ARS" | "USD",
    usd_rate: "",
    date: todayYmd(),
    method: "cash",
    concept: "",
  });
  const [v, setV] = useState(base);
  const isExchange = v.to_currency !== v.currency;
  // Con cotización, completar lo que entra.
  const autoTo = (amount: string, rate: string, from: string) => {
    const a = Number(amount);
    const r = Number(rate);
    if (!a || !r) return "";
    return String(Math.round(from === "ARS" ? a / r : a * r));
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setV(base()); setOpen(o); }}>
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{exchange ? "Cambio de moneda" : "Transferencia entre cajas"}</DialogTitle>
          <DialogDescription>
            {exchange
              ? "Sale una moneda y entra la otra (en la misma caja o en otra). Queda la cotización del cambio."
              : "Sale de una caja y entra en otra. No cambia el saldo de la Caja general."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Desde"><AccountSelect accounts={accounts} value={v.from_account} onChange={(x) => setV((d) => ({ ...d, from_account: x }))} /></Field>
          <Field label="Hacia"><AccountSelect accounts={accounts} value={v.to_account} onChange={(x) => setV((d) => ({ ...d, to_account: x }))} /></Field>
          <Field label="Moneda que sale">
            <CurrencySelect value={v.currency} onChange={(x) => setV((d) => ({ ...d, currency: x, to_currency: exchange ? (x === "ARS" ? "USD" : "ARS") : x }))} />
          </Field>
          <Field label="Importe que sale">
            <MoneyInput prefix={sym(v.currency)} value={v.amount}
              onValueChange={(x) => setV((d) => ({ ...d, amount: x, to_amount: isExchange ? autoTo(x, d.usd_rate, d.currency) || d.to_amount : x }))} />
          </Field>
          {isExchange && (
            <>
              <Field label="Cotización (pesos por US$)">
                <MoneyInput prefix="$" value={v.usd_rate} onValueChange={(x) => setV((d) => ({ ...d, usd_rate: x, to_amount: autoTo(d.amount, x, d.currency) || d.to_amount }))} />
              </Field>
              <Field label={`Entra en ${v.to_currency === "USD" ? "dólares" : "pesos"}`}>
                <MoneyInput prefix={sym(v.to_currency)} value={v.to_amount} onValueChange={(x) => setV((d) => ({ ...d, to_amount: x }))} />
              </Field>
            </>
          )}
          <Field label="Fecha"><DatePicker value={v.date} onChange={(x) => setV((d) => ({ ...d, date: x }))} clearable={false} /></Field>
          <Field label="Medio"><MethodSelect value={v.method} onChange={(x) => setV((d) => ({ ...d, method: x }))} /></Field>
          <Field label="Concepto" className="col-span-2"><Input value={v.concept} onChange={(e) => setV((d) => ({ ...d, concept: e.target.value }))} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button disabled={pending || !Number(v.amount)}
            onClick={() => start(async () => {
              const r = await transfer({
                ...v,
                method: v.method as "cash",
                to_amount: isExchange ? v.to_amount : v.amount,
                usd_rate: isExchange ? v.usd_rate : "",
              });
              if (!r.ok) return void toast.error(r.message);
              toast.success(isExchange ? "Cambio registrado" : "Transferencia registrada");
              setOpen(false);
              router.refresh();
            })}>
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------- Cotización --
export function RateForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [date, setDate] = useState(todayYmd());
  const [rate, setRate] = useState("");
  const [source, setSource] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Fecha" className="w-40"><DatePicker value={date} onChange={setDate} clearable={false} /></Field>
      <Field label="Pesos por US$" className="w-40"><MoneyInput prefix="$" value={rate} onValueChange={setRate} /></Field>
      <Field label="Fuente" className="w-48"><Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ej. BNA venta, blue" /></Field>
      <Button disabled={pending || !Number(rate)}
        onClick={() => start(async () => {
          const r = await saveRate(date, Number(rate), source);
          if (!r.ok) return void toast.error(r.message);
          toast.success("Cotización guardada");
          setRate("");
          router.refresh();
        })}>
        Guardar
      </Button>
    </div>
  );
}

// ---------------------------------------------------- Cuenta manual --
export function DueDialog({
  trigger,
  branches,
  isAdmin,
  unit,
}: {
  trigger: ReactNode;
  branches: { id: string; name: string }[];
  isAdmin: boolean;
  /** Para agregar una cuota a la venta de una unidad. */
  unit?: { id: string; currency: "ARS" | "USD"; buyer: string | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = () => ({
    direction: (unit ? "receivable" : "payable") as "receivable" | "payable",
    description: unit ? "Cuota" : "",
    counterparty: unit?.buyer ?? "",
    currency: (unit?.currency ?? "ARS") as "ARS" | "USD",
    amount: "",
    due_date: "",
    branch_id: isAdmin ? "" : (branches[0]?.id ?? ""),
    financed: !!unit,
  });
  const [v, setV] = useState(base);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setV(base()); setOpen(o); }}>
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{unit ? "Agregar cuota / saldo a cobrar" : "Nueva cuenta a cobrar o pagar"}</DialogTitle>
          <DialogDescription>
            {unit
              ? "Se suma al plan de cobro de la venta."
              : "Para deudas que no son un gasto ni una venta (ej. un préstamo de un socio). Los gastos se cargan en Gastos."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          {!unit && (
            <>
              <Field label="Tipo" className="col-span-2">
                <SimpleSelect value={v.direction} onChange={(x) => setV((d) => ({ ...d, direction: x as "receivable" | "payable" }))}
                  options={[
                    { value: "receivable", label: "A cobrar (nos deben)" },
                    { value: "payable", label: "A pagar (debemos)" },
                  ]} />
              </Field>
              <Field label="Sucursal" className="col-span-2">
                <SimpleSelect value={v.branch_id} onChange={(x) => setV((d) => ({ ...d, branch_id: x }))}
                  emptyLabel={isAdmin ? "Toda la concesionaria" : undefined}
                  options={branches.map((b) => ({ value: b.id, label: b.name }))} />
              </Field>
            </>
          )}
          <Field label="Descripción" className="col-span-2"><Input value={v.description} onChange={(e) => setV((d) => ({ ...d, description: e.target.value }))} /></Field>
          <Field label="Contraparte" className="col-span-2"><Input value={v.counterparty} onChange={(e) => setV((d) => ({ ...d, counterparty: e.target.value }))} /></Field>
          <Field label="Moneda"><CurrencySelect value={v.currency} onChange={(x) => setV((d) => ({ ...d, currency: x }))} disabled={!!unit} /></Field>
          <Field label="Importe"><MoneyInput prefix={sym(v.currency)} value={v.amount} onValueChange={(x) => setV((d) => ({ ...d, amount: x }))} /></Field>
          <Field label="Vence"><DatePicker value={v.due_date} onChange={(x) => setV((d) => ({ ...d, due_date: x }))} /></Field>
          {unit && (
            <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={v.financed} onCheckedChange={(x) => setV((d) => ({ ...d, financed: x }))} /> Venta a crédito</label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button disabled={pending || !Number(v.amount) || !v.description.trim()}
            onClick={() => start(async () => {
              const r = await createDue({
                ...v,
                source: unit ? "sale" : "other",
                unit_id: unit?.id ?? null,
                branch_id: unit ? null : v.branch_id || null,
              });
              if (!r.ok) return void toast.error(r.message);
              toast.success("Cargado");
              setOpen(false);
              router.refresh();
            })}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
