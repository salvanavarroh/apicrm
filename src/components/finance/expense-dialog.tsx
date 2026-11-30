"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { saveExpense } from "@/app/(app)/admin/finanzas/actions";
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
import {
  CATEGORY_LABEL,
  FREQUENCY_LABEL,
  GENERAL_CATEGORY_SUGGESTIONS,
  UNIT_EXPENSE_CATEGORIES,
} from "@/lib/finance/labels";
import { formatMoney } from "@/lib/format";

import {
  AccountSelect,
  CurrencySelect,
  Field,
  MethodSelect,
  SimpleSelect,
  sym,
  todayYmd,
  type AccountOption,
} from "./fields";

export type ExpenseFormValues = {
  kind: "unit" | "fixed" | "variable";
  category: string;
  description: string;
  supplier_id: string;
  branch_id: string;
  amount: string;
  currency: "ARS" | "USD";
  usd_rate: string;
  expense_date: string;
  due_date: string;
  charged_to_owner: boolean;
  frequency: string;
};

export function ExpenseDialog({
  trigger,
  suppliers,
  branches,
  accounts = [],
  unit,
  kind = "unit",
  initial,
  id,
  paidAmount = 0,
  requireBranch,
  requireReason,
}: {
  trigger: ReactNode;
  suppliers: { id: string; name: string; category: string; active: boolean }[];
  branches?: { id: string; name: string }[];
  accounts?: AccountOption[];
  /** Gasto de una unidad: su id, moneda y si es consignación. */
  unit?: { id: string; currency: "ARS" | "USD"; consignment: boolean };
  kind?: "unit" | "fixed" | "variable";
  initial?: Partial<ExpenseFormValues>;
  id?: string;
  /** Lo ya pagado (edición): la moneda no se cambia si hay pagos. */
  paidAmount?: number;
  /** Gerentes: los gastos generales tienen que tener sucursal. */
  requireBranch?: boolean;
  /** Unidad vendida: editar pide motivo. */
  requireReason?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = (): ExpenseFormValues => ({
    kind,
    category: kind === "unit" ? "mecanico" : "",
    description: "",
    supplier_id: "",
    branch_id: requireBranch ? (branches?.[0]?.id ?? "") : "",
    amount: "",
    currency: unit?.currency ?? "ARS",
    usd_rate: "",
    expense_date: todayYmd(),
    due_date: "",
    charged_to_owner: false,
    frequency: kind === "fixed" ? "monthly" : "",
    ...initial,
  });
  const [v, setV] = useState<ExpenseFormValues>(base);
  const [payNow, setPayNow] = useState(true);
  const [pay, setPay] = useState({ account_id: "", method: "cash", date: todayYmd() });
  const [reason, setReason] = useState("");
  const set = <K extends keyof ExpenseFormValues>(k: K, val: ExpenseFormValues[K]) => setV((d) => ({ ...d, [k]: val }));

  const isUnit = v.kind === "unit";
  const needsRate = isUnit && unit && v.currency !== unit.currency;
  const supplierOpts = suppliers.filter((s) => s.active || s.id === v.supplier_id);

  function submit() {
    start(async () => {
      const r = await saveExpense(
        {
          kind: v.kind,
          unit_id: unit?.id ?? null,
          branch_id: isUnit ? null : v.branch_id || null,
          category: v.category,
          description: v.description,
          supplier_id: v.supplier_id || null,
          amount: v.amount,
          currency: v.currency,
          usd_rate: needsRate ? v.usd_rate : "",
          expense_date: v.expense_date,
          due_date: !id && payNow ? null : v.due_date || null,
          charged_to_owner: !!unit?.consignment && v.charged_to_owner,
          frequency: (v.frequency || null) as never,
        },
        id,
        {
          reason: requireReason ? reason : null,
          payNow: !id && payNow ? { account_id: pay.account_id, method: pay.method as "cash", date: pay.date } : null,
        },
      );
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      if (r.warning) toast.warning(r.warning);
      else toast.success(id ? "Gasto actualizado" : "Gasto cargado");
      setOpen(false);
      router.refresh();
    });
  }

  const suggestions = v.kind === "unit" ? [] : GENERAL_CATEGORY_SUGGESTIONS[v.kind];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setV(base());
          setPayNow(!id);
          setPay({ account_id: accounts.find((a) => a.active)?.id ?? "", method: "cash", date: todayYmd() });
          setReason("");
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{id ? "Editar gasto" : "Nuevo gasto"}</DialogTitle>
          <DialogDescription>
            {isUnit
              ? "Los gastos de la unidad suman a su costo y al margen. La gestoría se mide aparte, contra lo cobrado al cliente."
              : "Si no se paga ahora, queda adeudado: aparece en Cobros y pagos y en el cashflow proyectado."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {!isUnit && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Tipo">
                <SimpleSelect
                  value={v.kind}
                  onChange={(x) => set("kind", x as "fixed" | "variable")}
                  options={[
                    { value: "fixed", label: "Fijo" },
                    { value: "variable", label: "Variable" },
                  ]}
                />
              </Field>
              <Field label="Sucursal">
                <SimpleSelect
                  value={v.branch_id}
                  onChange={(x) => set("branch_id", x)}
                  emptyLabel={requireBranch ? undefined : "Toda la concesionaria"}
                  options={(branches ?? []).map((b) => ({ value: b.id, label: b.name }))}
                />
              </Field>
              <Field label="Frecuencia">
                <SimpleSelect
                  value={v.frequency}
                  onChange={(x) => set("frequency", x)}
                  emptyLabel="—"
                  options={Object.entries(FREQUENCY_LABEL).map(([value, label]) => ({ value, label }))}
                />
              </Field>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría">
              {isUnit ? (
                <SimpleSelect
                  value={v.category}
                  onChange={(x) => set("category", x)}
                  options={UNIT_EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
                />
              ) : (
                <>
                  <Input list="fin-cat-suggestions" value={v.category} onChange={(e) => set("category", e.target.value)} placeholder="Ej. Alquiler" />
                  <datalist id="fin-cat-suggestions">
                    {suggestions.map((s) => <option key={s} value={s} />)}
                  </datalist>
                </>
              )}
            </Field>
            <Field label="Proveedor">
              <SimpleSelect
                value={v.supplier_id}
                onChange={(x) => set("supplier_id", x)}
                emptyLabel="Sin proveedor"
                options={supplierOpts.map((s) => ({ value: s.id, label: `${s.name} · ${CATEGORY_LABEL[s.category] ?? s.category}` }))}
              />
            </Field>
          </div>

          <Field label="Detalle">
            <Input value={v.description} onChange={(e) => set("description", e.target.value)} placeholder={isUnit ? "Ej. Paragolpes trasero y pintura" : "Ej. Alquiler noviembre"} />
          </Field>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Moneda">
              <CurrencySelect value={v.currency} onChange={(x) => set("currency", x)} disabled={paidAmount > 0} />
            </Field>
            <Field label="Importe">
              <MoneyInput prefix={sym(v.currency)} value={v.amount} onValueChange={(x) => set("amount", x)} />
            </Field>
            <Field label="Fecha">
              <DatePicker value={v.expense_date} onChange={(x) => set("expense_date", x)} clearable={false} />
            </Field>
          </div>

          {needsRate && (
            <Field label="Cotización del dólar (pesos por US$)" hint="Para pasar el gasto a la moneda de la unidad">
              <MoneyInput prefix="$" value={v.usd_rate} onValueChange={(x) => set("usd_rate", x)} />
            </Field>
          )}

          {!id ? (
            <div className="grid gap-3 rounded-md border border-border p-3">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={payNow} onCheckedChange={setPayNow} />
                {payNow ? "Pagado ahora" : "Queda adeudado"}
              </label>
              {payNow ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Caja que pagó"><AccountSelect accounts={accounts} value={pay.account_id} onChange={(x) => setPay((p) => ({ ...p, account_id: x }))} /></Field>
                  <Field label="Medio"><MethodSelect value={pay.method} onChange={(x) => setPay((p) => ({ ...p, method: x }))} /></Field>
                  <Field label="Fecha de pago"><DatePicker value={pay.date} onChange={(x) => setPay((p) => ({ ...p, date: x }))} clearable={false} /></Field>
                </div>
              ) : (
                <Field label="Vence" className="sm:w-48">
                  <DatePicker value={v.due_date} onChange={(x) => set("due_date", x)} />
                </Field>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
              <p className="text-sm text-muted-foreground">
                Pagado: <b className="text-foreground">{formatMoney(paidAmount, v.currency)}</b>. Los pagos se registran con “Pagar” (pueden ser parciales).
              </p>
              <Field label="Vence"><DatePicker value={v.due_date} onChange={(x) => set("due_date", x)} /></Field>
            </div>
          )}

          {isUnit && unit?.consignment && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={v.charged_to_owner} onCheckedChange={(x) => set("charged_to_owner", x)} />
              Se le descuenta al dueño (no afecta el margen de la agencia)
            </label>
          )}

          {requireReason && id && (
            <Field label="Motivo del cambio (la unidad ya está vendida)">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending || (!!requireReason && !!id && !reason.trim())}>
            {pending ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
