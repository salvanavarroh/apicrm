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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  CATEGORY_LABEL,
  GENERAL_CATEGORY_SUGGESTIONS,
  UNIT_EXPENSE_CATEGORIES,
} from "@/lib/finance/labels";

import { Field } from "./unit-dialog";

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
  paid: boolean;
  paid_at: string;
  charged_to_owner: boolean;
};

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const sym = (c: string) => (c === "USD" ? "US$" : "$");

export function ExpenseDialog({
  trigger,
  suppliers,
  branches,
  unit,
  kind = "unit",
  initial,
  id,
  requireBranch,
}: {
  trigger: ReactNode;
  suppliers: { id: string; name: string; category: string; active: boolean }[];
  branches?: { id: string; name: string }[];
  /** Gasto de una unidad: su id, moneda y si es consignación. */
  unit?: { id: string; currency: "ARS" | "USD"; consignment: boolean };
  kind?: "unit" | "fixed" | "variable";
  initial?: Partial<ExpenseFormValues>;
  id?: string;
  /** Gerentes: los gastos generales tienen que tener sucursal. */
  requireBranch?: boolean;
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
    expense_date: today(),
    due_date: "",
    paid: true,
    paid_at: today(),
    charged_to_owner: false,
    ...initial,
  });
  const [v, setV] = useState<ExpenseFormValues>(base);
  const set = <K extends keyof ExpenseFormValues>(k: K, val: ExpenseFormValues[K]) =>
    setV((d) => ({ ...d, [k]: val }));

  const isUnit = v.kind === "unit";
  const needsRate = isUnit && unit && v.currency !== unit.currency;
  const supplierOpts = suppliers.filter(
    (s) => s.active || s.id === v.supplier_id,
  );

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
          due_date: v.paid ? null : v.due_date || null,
          paid_at: v.paid ? v.paid_at || v.expense_date : null,
          charged_to_owner: !!unit?.consignment && v.charged_to_owner,
        },
        id,
      );
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success(id ? "Gasto actualizado" : "Gasto cargado");
      setOpen(false);
      router.refresh();
    });
  }

  const suggestions = v.kind === "unit" ? [] : GENERAL_CATEGORY_SUGGESTIONS[v.kind];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setV(base());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{id ? "Editar gasto" : "Nuevo gasto"}</DialogTitle>
          <DialogDescription>
            {isUnit
              ? "Reparaciones y preparación suman al costo de la unidad. La gestoría se mide aparte, contra lo cobrado al cliente."
              : "Si todavía no se pagó, queda como adeudado y aparece en el cashflow como a pagar."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {!isUnit && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipo">
                <Select value={v.kind} onValueChange={(x) => set("kind", x as "fixed" | "variable")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Fijo</SelectItem>
                    <SelectItem value="variable">Variable</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Sucursal">
                <Select value={v.branch_id || "__none"} onValueChange={(x) => set("branch_id", x === "__none" ? "" : x)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {!requireBranch && <SelectItem value="__none">Toda la concesionaria</SelectItem>}
                    {(branches ?? []).map((b) => (
                      <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría">
              {isUnit ? (
                <Select value={v.category} onValueChange={(x) => set("category", x)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {UNIT_EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
              <Select value={v.supplier_id || "__none"} onValueChange={(x) => set("supplier_id", x === "__none" ? "" : x)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Sin proveedor</SelectItem>
                  {supplierOpts.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} · {CATEGORY_LABEL[s.category] ?? s.category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="Detalle">
            <Input value={v.description} onChange={(e) => set("description", e.target.value)} placeholder={isUnit ? "Ej. Paragolpes trasero y pintura" : "Ej. Alquiler noviembre"} />
          </Field>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Moneda">
              <Select value={v.currency} onValueChange={(x) => set("currency", x as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ARS">Pesos</SelectItem>
                  <SelectItem value="USD">Dólares</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Importe">
              <MoneyInput prefix={sym(v.currency)} value={v.amount} onValueChange={(x) => set("amount", x)} />
            </Field>
            <Field label="Fecha">
              <DatePicker value={v.expense_date} onChange={(x) => set("expense_date", x)} clearable={false} />
            </Field>
          </div>

          {needsRate && (
            <Field label="Cotización del dólar (pesos por US$)">
              <MoneyInput prefix="$" value={v.usd_rate} onValueChange={(x) => set("usd_rate", x)} placeholder="Para pasar el gasto a la moneda de la unidad" />
            </Field>
          )}

          <div className="flex flex-wrap items-end gap-4 rounded-md border border-border p-3">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={v.paid} onCheckedChange={(x) => set("paid", x)} />
              {v.paid ? "Pagado" : "Adeudado"}
            </label>
            {v.paid ? (
              <div className="w-44">
                <Field label="Fecha de pago">
                  <DatePicker value={v.paid_at} onChange={(x) => set("paid_at", x)} clearable={false} />
                </Field>
              </div>
            ) : (
              <div className="w-44">
                <Field label="Vence">
                  <DatePicker value={v.due_date} onChange={(x) => set("due_date", x)} />
                </Field>
              </div>
            )}
          </div>

          {isUnit && unit?.consignment && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={v.charged_to_owner} onCheckedChange={(x) => set("charged_to_owner", x)} />
              Se le descuenta al dueño (no afecta el margen de la agencia)
            </label>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
