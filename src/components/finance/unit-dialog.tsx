"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { saveUnit, type UnitInput } from "@/app/(app)/admin/finanzas/actions";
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
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CONDITION_LABEL, ORIGIN_LABEL, STATUS_LABEL } from "@/lib/finance/labels";

export type UnitFormValues = {
  branch_id: string;
  condition: "new" | "used";
  origin: "purchase" | "trade_in" | "consignment";
  status: "preparing" | "available" | "reserved" | "sold" | "returned";
  brand: string;
  model: string;
  version: string;
  year: string;
  km: string;
  plate: string;
  color: string;
  notes: string;
  currency: "ARS" | "USD";
  entry_date: string;
  purchase_price: string;
  list_price: string;
  consignor_name: string;
  consignor_phone: string;
  consignor_price: string;
  commission_type: "percent" | "fixed";
  commission_value: string;
  sold_at: string;
  sale_price: string;
  paperwork_income: string;
  paperwork_currency: "ARS" | "USD";
};

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function empty(branchId: string): UnitFormValues {
  return {
    branch_id: branchId,
    condition: "used",
    origin: "purchase",
    status: "available",
    brand: "",
    model: "",
    version: "",
    year: "",
    km: "",
    plate: "",
    color: "",
    notes: "",
    currency: "ARS",
    entry_date: today(),
    purchase_price: "",
    list_price: "",
    consignor_name: "",
    consignor_phone: "",
    consignor_price: "",
    commission_type: "percent",
    commission_value: "",
    sold_at: "",
    sale_price: "",
    paperwork_income: "",
    paperwork_currency: "ARS",
  };
}

const sym = (c: string) => (c === "USD" ? "US$" : "$");

export function UnitDialog({
  trigger,
  branches,
  initial,
  id,
}: {
  trigger: ReactNode;
  branches: { id: string; name: string }[];
  initial?: Partial<UnitFormValues>;
  id?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const base = () => ({ ...empty(branches[0]?.id ?? ""), ...initial });
  const [v, setV] = useState<UnitFormValues>(base);
  const [pending, start] = useTransition();
  const set = <K extends keyof UnitFormValues>(k: K, val: UnitFormValues[K]) =>
    setV((d) => ({ ...d, [k]: val }));

  const consignment = v.origin === "consignment";
  const sold = v.status === "sold";

  function submit() {
    start(async () => {
      const payload: UnitInput = {
        ...v,
        version: v.version,
        commission_type: consignment ? v.commission_type : null,
        sold_at: sold ? v.sold_at : null,
      };
      const r = await saveUnit(payload, id);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success(id ? "Unidad actualizada" : "Unidad cargada");
      setOpen(false);
      if (!id) router.push(`/admin/finanzas/stock/${r.id}`);
      else router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setV(base());
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{id ? "Editar unidad" : "Nueva unidad"}</DialogTitle>
          <DialogDescription>
            Los gastos (chapista, mecánico, gestoría…) se cargan después, desde la
            ficha de la unidad.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Sucursal">
              <Select value={v.branch_id} onValueChange={(x) => set("branch_id", x)}>
                <SelectTrigger><SelectValue placeholder="Elegir" /></SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="0km / Usado">
              <Select value={v.condition} onValueChange={(x) => set("condition", x as UnitFormValues["condition"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CONDITION_LABEL).map(([k, l]) => (
                    <SelectItem key={k} value={k}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Origen">
              <Select value={v.origin} onValueChange={(x) => set("origin", x as UnitFormValues["origin"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ORIGIN_LABEL).map(([k, l]) => (
                    <SelectItem key={k} value={k}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Marca"><Input value={v.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
            <Field label="Modelo"><Input value={v.model} onChange={(e) => set("model", e.target.value)} /></Field>
            <Field label="Versión"><Input value={v.version} onChange={(e) => set("version", e.target.value)} /></Field>
            <Field label="Año"><Input inputMode="numeric" value={v.year} onChange={(e) => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))} /></Field>
            <Field label="Km"><MoneyInput prefix="" value={v.km} onValueChange={(x) => set("km", x)} /></Field>
            <Field label="Patente"><Input value={v.plate} onChange={(e) => set("plate", e.target.value.toUpperCase())} /></Field>
            <Field label="Color"><Input value={v.color} onChange={(e) => set("color", e.target.value)} /></Field>
            <Field label="Estado">
              <Select value={v.status} onValueChange={(x) => set("status", x as UnitFormValues["status"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_LABEL)
                    .filter(([k]) => k !== "returned" || consignment)
                    .map(([k, l]) => (
                      <SelectItem key={k} value={k}>{l}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Moneda">
              <Select value={v.currency} onValueChange={(x) => set("currency", x as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ARS">Pesos</SelectItem>
                  <SelectItem value="USD">Dólares</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Fecha de ingreso">
              <DatePicker value={v.entry_date} onChange={(x) => set("entry_date", x)} clearable={false} />
            </Field>
            {!consignment && (
              <Field label="Valor de compra">
                <MoneyInput prefix={sym(v.currency)} value={v.purchase_price} onValueChange={(x) => set("purchase_price", x)} />
              </Field>
            )}
            <Field label="Precio de lista">
              <MoneyInput prefix={sym(v.currency)} value={v.list_price} onValueChange={(x) => set("list_price", x)} />
            </Field>
          </div>

          {consignment && (
            <fieldset className="grid gap-3 rounded-md border border-border p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Consignación
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Dueño"><Input value={v.consignor_name} onChange={(e) => set("consignor_name", e.target.value)} /></Field>
                <Field label="Teléfono"><Input value={v.consignor_phone} onChange={(e) => set("consignor_phone", e.target.value)} /></Field>
                <Field label="Se le paga al dueño">
                  <MoneyInput prefix={sym(v.currency)} value={v.consignor_price} onValueChange={(x) => set("consignor_price", x)} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Comisión">
                  <Select value={v.commission_type} onValueChange={(x) => set("commission_type", x as "percent" | "fixed")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">% sobre el precio de venta</SelectItem>
                      <SelectItem value="fixed">Monto fijo</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={v.commission_type === "percent" ? "Porcentaje" : "Monto"}>
                  {v.commission_type === "percent" ? (
                    <Input
                      inputMode="decimal"
                      value={v.commission_value}
                      onChange={(e) => set("commission_value", e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
                      placeholder="Ej. 5"
                    />
                  ) : (
                    <MoneyInput prefix={sym(v.currency)} value={v.commission_value} onValueChange={(x) => set("commission_value", x)} />
                  )}
                </Field>
              </div>
            </fieldset>
          )}

          {sold && (
            <fieldset className="grid gap-3 rounded-md border border-border p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Venta
              </legend>
              <SaleFields
                currency={v.currency}
                values={v}
                onChange={(k, x) => set(k, x as never)}
              />
            </fieldset>
          )}

          <Field label="Notas">
            <Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SaleFields({
  currency,
  values,
  onChange,
}: {
  currency: string;
  values: Pick<UnitFormValues, "sold_at" | "sale_price" | "paperwork_income" | "paperwork_currency">;
  onChange: (k: "sold_at" | "sale_price" | "paperwork_income" | "paperwork_currency", v: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Field label="Fecha de venta">
        <DatePicker value={values.sold_at} onChange={(x) => onChange("sold_at", x)} />
      </Field>
      <Field label="Precio de venta">
        <MoneyInput prefix={sym(currency)} value={values.sale_price} onValueChange={(x) => onChange("sale_price", x)} />
      </Field>
      <Field label="Gestoría cobrada">
        <MoneyInput
          prefix={sym(values.paperwork_currency)}
          value={values.paperwork_income}
          onValueChange={(x) => onChange("paperwork_income", x)}
        />
      </Field>
      <Field label="Moneda gestoría">
        <Select value={values.paperwork_currency} onValueChange={(x) => onChange("paperwork_currency", x)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ARS">Pesos</SelectItem>
            <SelectItem value="USD">Dólares</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
