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
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import {
  CONDITION_LABEL,
  FUEL_LABEL,
  ORIGIN_LABEL,
  PAYMENT_METHOD_LABEL,
  STATUS_LABEL,
} from "@/lib/finance/labels";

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

export { Field } from "./fields";

type Status = "preparing" | "available" | "reserved" | "sold" | "delivered" | "returned" | "written_off";

export type UnitFormValues = {
  branch_id: string;
  condition: "new" | "used";
  origin: "purchase" | "trade_in" | "consignment";
  status: Status;
  brand: string;
  model: string;
  version: string;
  year: string;
  km: string;
  plate: string;
  color: string;
  notes: string;
  description: string;
  vin: string;
  engine_number: string;
  internal_code: string;
  location: string;
  fuel: string;
  responsible_id: string;
  currency: "ARS" | "USD";
  entry_date: string;
  purchase_price: string;
  purchased_from: string;
  list_price: string;
  consignor_name: string;
  consignor_phone: string;
  consignor_price: string;
  commission_type: "percent" | "fixed";
  commission_value: string;
  consignment_terms: string;
  consignment_until: string;
  written_off_reason: string;
  sold_at: string;
  sale_price: string;
  delivered_at: string;
  paperwork_income: string;
  paperwork_currency: "ARS" | "USD";
  buyer_name: string;
  buyer_doc: string;
  buyer_phone: string;
  seller_id: string;
  payment_method: string;
  sale_notes: string;
  sale_collected_by: "agency" | "owner";
  consignor_payout_override: string;
};

function empty(branchId: string): UnitFormValues {
  return {
    branch_id: branchId,
    condition: "used",
    origin: "purchase",
    status: "preparing",
    brand: "",
    model: "",
    version: "",
    year: "",
    km: "",
    plate: "",
    color: "",
    notes: "",
    description: "",
    vin: "",
    engine_number: "",
    internal_code: "",
    location: "",
    fuel: "",
    responsible_id: "",
    currency: "ARS",
    entry_date: todayYmd(),
    purchase_price: "",
    purchased_from: "",
    list_price: "",
    consignor_name: "",
    consignor_phone: "",
    consignor_price: "",
    commission_type: "percent",
    commission_value: "",
    consignment_terms: "",
    consignment_until: "",
    written_off_reason: "",
    sold_at: "",
    sale_price: "",
    delivered_at: "",
    paperwork_income: "",
    paperwork_currency: "ARS",
    buyer_name: "",
    buyer_doc: "",
    buyer_phone: "",
    seller_id: "",
    payment_method: "",
    sale_notes: "",
    sale_collected_by: "agency",
    consignor_payout_override: "",
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3 rounded-md border border-border p-3">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</legend>
      {children}
    </fieldset>
  );
}

export function UnitDialog({
  trigger,
  branches,
  people = [],
  accounts = [],
  isAdmin = false,
  initial,
  id,
}: {
  trigger: ReactNode;
  branches: { id: string; name: string }[];
  people?: PersonOption[];
  accounts?: AccountOption[];
  isAdmin?: boolean;
  initial?: Partial<UnitFormValues>;
  id?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const base = () => ({ ...empty(branches[0]?.id ?? ""), ...initial });
  const [v, setV] = useState<UnitFormValues>(base);
  const [reason, setReason] = useState("");
  const [pay, setPay] = useState({ mode: "owed" as "paid" | "owed" | "outside", account_id: "", method: "transfer", date: todayYmd(), due_date: "" });
  const [pending, start] = useTransition();
  const set = <K extends keyof UnitFormValues>(k: K, val: UnitFormValues[K]) => setV((d) => ({ ...d, [k]: val }));

  const consignment = v.origin === "consignment";
  const wasSold = initial?.status === "sold" || initial?.status === "delivered";
  const sold = v.status === "sold" || v.status === "delivered";

  const statusOptions = (Object.keys(STATUS_LABEL) as Status[]).filter((k) => {
    if (wasSold) return k === "sold" || k === "delivered";
    if (k === "sold" || k === "delivered") return false;
    if (!id) return k === "preparing" || k === "available" || k === "reserved";
    if (k === "returned") return consignment;
    return true;
  });

  function submit() {
    start(async () => {
      const payload: UnitInput = {
        ...v,
        commission_type: consignment ? v.commission_type : null,
        fuel: (v.fuel || null) as UnitInput["fuel"],
        payment_method: (v.payment_method || null) as UnitInput["payment_method"],
        sold_at: sold ? v.sold_at : null,
        delivered_at: v.status === "delivered" ? v.delivered_at : null,
      };
      const r = await saveUnit(payload, id, {
        reason: wasSold ? reason : null,
        purchasePayment:
          !id && v.origin === "purchase"
            ? {
                mode: pay.mode,
                account_id: pay.mode === "paid" ? pay.account_id : null,
                method: pay.method as "cash",
                date: pay.date,
                due_date: pay.due_date || null,
              }
            : null,
      });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      if (r.warning) toast.warning(r.warning);
      else toast.success(id ? "Unidad actualizada" : "Unidad cargada");
      setOpen(false);
      if (!id) router.push(`/admin/finanzas/stock/${r.id}`);
      else router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setV(base());
          setReason("");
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
          <DialogTitle>{id ? "Editar ficha" : "Nueva unidad"}</DialogTitle>
          <DialogDescription>
            {id
              ? wasSold
                ? "La unidad ya está vendida: los cambios quedan en el historial con el motivo."
                : "Los cambios quedan registrados en el historial de la unidad."
              : "Después, desde la ficha: inspección de ingreso, fotos, documentos y gastos."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <Section title="Clasificación">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Field label="Sucursal">
                <SimpleSelect
                  value={v.branch_id}
                  onChange={(x) => set("branch_id", x)}
                  options={branches.map((b) => ({ value: b.id, label: b.name }))}
                />
              </Field>
              <Field label="0km / Usado">
                <SimpleSelect
                  value={v.condition}
                  onChange={(x) => set("condition", x as UnitFormValues["condition"])}
                  options={Object.entries(CONDITION_LABEL).map(([value, label]) => ({ value, label }))}
                />
              </Field>
              <Field label="Origen / tenencia">
                <SimpleSelect
                  value={v.origin}
                  onChange={(x) => set("origin", x as UnitFormValues["origin"])}
                  disabled={wasSold && !isAdmin}
                  options={Object.entries(ORIGIN_LABEL).map(([value, label]) => ({ value, label }))}
                />
              </Field>
              <Field label="Estado">
                <SimpleSelect
                  value={v.status}
                  onChange={(x) => set("status", x as Status)}
                  options={statusOptions.map((k) => ({ value: k, label: STATUS_LABEL[k] }))}
                />
              </Field>
              <Field label="Responsable">
                <PersonSelect
                  people={people}
                  value={v.responsible_id}
                  onChange={(x) => set("responsible_id", x)}
                  roles={["admin", "manager", "supervisor"]}
                />
              </Field>
              <Field label="Código interno">
                <Input value={v.internal_code} onChange={(e) => set("internal_code", e.target.value)} placeholder="Ej. U-0231" />
              </Field>
              <Field label="Ubicación física" className="sm:col-span-2">
                <Input value={v.location} onChange={(e) => set("location", e.target.value)} placeholder="Ej. Playa trasera, taller Pérez" />
              </Field>
            </div>
            {v.status === "written_off" && (
              <Field label="Motivo de la baja">
                <Input value={v.written_off_reason} onChange={(e) => set("written_off_reason", e.target.value)} placeholder="Ej. Siniestro total" />
              </Field>
            )}
          </Section>

          <Section title="Vehículo">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Marca"><Input value={v.brand} onChange={(e) => set("brand", e.target.value)} /></Field>
              <Field label="Modelo"><Input value={v.model} onChange={(e) => set("model", e.target.value)} /></Field>
              <Field label="Versión"><Input value={v.version} onChange={(e) => set("version", e.target.value)} /></Field>
              <Field label="Año">
                <Input inputMode="numeric" value={v.year} onChange={(e) => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))} />
              </Field>
              <Field label="Kilometraje"><MoneyInput prefix="" value={v.km} onValueChange={(x) => set("km", x)} /></Field>
              <Field label="Dominio / patente">
                <Input value={v.plate} onChange={(e) => set("plate", e.target.value.toUpperCase())} />
              </Field>
              <Field label="Color"><Input value={v.color} onChange={(e) => set("color", e.target.value)} /></Field>
              <Field label="Combustible">
                <SimpleSelect
                  value={v.fuel}
                  onChange={(x) => set("fuel", x)}
                  emptyLabel="—"
                  options={Object.entries(FUEL_LABEL).map(([value, label]) => ({ value, label }))}
                />
              </Field>
              <Field label="Chasis / VIN" className="col-span-2">
                <Input value={v.vin} onChange={(e) => set("vin", e.target.value.toUpperCase())} />
              </Field>
              <Field label="Número de motor" className="col-span-2">
                <Input value={v.engine_number} onChange={(e) => set("engine_number", e.target.value.toUpperCase())} />
              </Field>
            </div>
            <Field label="Descripción y condición general">
              <Textarea rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} placeholder="Lo que se cuenta del auto: equipamiento, estado, service al día…" />
            </Field>
          </Section>

          <Section title="Precios">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Moneda">
                <CurrencySelect value={v.currency} onChange={(x) => set("currency", x)} disabled={wasSold && !isAdmin} />
              </Field>
              <Field label="Fecha de ingreso">
                <DatePicker value={v.entry_date} onChange={(x) => set("entry_date", x)} clearable={false} />
              </Field>
              {!consignment && (
                <Field label={v.origin === "trade_in" ? "Valor de toma" : "Valor de compra"}>
                  <MoneyInput prefix={sym(v.currency)} value={v.purchase_price} onValueChange={(x) => set("purchase_price", x)} />
                </Field>
              )}
              <Field label="Precio de lista">
                <MoneyInput prefix={sym(v.currency)} value={v.list_price} onValueChange={(x) => set("list_price", x)} />
              </Field>
              {v.origin === "purchase" && (
                <Field label="Comprado a" className="col-span-2">
                  <Input value={v.purchased_from} onChange={(e) => set("purchased_from", e.target.value)} placeholder="Particular, agencia, fábrica…" />
                </Field>
              )}
            </div>
            {v.origin === "trade_in" && (
              <p className="text-xs text-muted-foreground">
                Una toma no sale de caja: su valor se descuenta de la venta del otro auto (permuta, al registrar esa venta).
              </p>
            )}
          </Section>

          {!id && v.origin === "purchase" && (
            <Section title="Pago de la compra">
              <div className="flex flex-wrap gap-2 text-sm">
                {(
                  [
                    ["owed", "Queda a pagar"],
                    ["paid", "Pagada ahora"],
                    ...(isAdmin ? ([["outside", "Ya estaba pagada (antes del sistema)"]] as const) : []),
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPay((p) => ({ ...p, mode: k }))}
                    className={`rounded-md border px-3 py-1.5 ${pay.mode === k ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {pay.mode === "paid" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Caja"><AccountSelect accounts={accounts} value={pay.account_id} onChange={(x) => setPay((p) => ({ ...p, account_id: x }))} /></Field>
                  <Field label="Medio"><MethodSelect value={pay.method} onChange={(x) => setPay((p) => ({ ...p, method: x }))} /></Field>
                  <Field label="Fecha de pago"><DatePicker value={pay.date} onChange={(x) => setPay((p) => ({ ...p, date: x }))} clearable={false} /></Field>
                </div>
              )}
              {pay.mode === "owed" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Vence" hint="Aparece en Cobros y pagos y en el cashflow proyectado">
                    <DatePicker value={pay.due_date} onChange={(x) => setPay((p) => ({ ...p, due_date: x }))} />
                  </Field>
                </div>
              )}
              {pay.mode === "outside" && (
                <p className="text-xs text-muted-foreground">
                  Cuenta como pagada pero no mueve ninguna caja: esa plata ya está en el saldo inicial.
                </p>
              )}
            </Section>
          )}

          {consignment && (
            <Section title="Consignación">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Titular / consignante"><Input value={v.consignor_name} onChange={(e) => set("consignor_name", e.target.value)} /></Field>
                <Field label="Teléfono"><Input value={v.consignor_phone} onChange={(e) => set("consignor_phone", e.target.value)} /></Field>
                <Field label="Pretende el dueño" hint="Informativo">
                  <MoneyInput prefix={sym(v.currency)} value={v.consignor_price} onValueChange={(x) => set("consignor_price", x)} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="Comisión">
                  <SimpleSelect
                    value={v.commission_type}
                    onChange={(x) => set("commission_type", x as "percent" | "fixed")}
                    options={[
                      { value: "percent", label: "% sobre la venta" },
                      { value: "fixed", label: "Monto fijo" },
                    ]}
                  />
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
                <Field label="Vigencia hasta">
                  <DatePicker value={v.consignment_until} onChange={(x) => set("consignment_until", x)} />
                </Field>
              </div>
              <Field label="Condiciones pactadas">
                <Textarea rows={2} value={v.consignment_terms} onChange={(e) => set("consignment_terms", e.target.value)} placeholder="Ej. Precio mínimo, quién paga la preparación, plazo de liquidación…" />
              </Field>
            </Section>
          )}

          {wasSold && (
            <Section title="Venta">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="Fecha de venta"><DatePicker value={v.sold_at} onChange={(x) => set("sold_at", x)} /></Field>
                <Field label="Precio de venta">
                  <MoneyInput prefix={sym(v.currency)} value={v.sale_price} onValueChange={(x) => set("sale_price", x)} />
                </Field>
                <Field label="Gestoría cobrada">
                  <MoneyInput prefix={sym(v.paperwork_currency)} value={v.paperwork_income} onValueChange={(x) => set("paperwork_income", x)} />
                </Field>
                <Field label="Moneda gestoría">
                  <CurrencySelect value={v.paperwork_currency} onChange={(x) => set("paperwork_currency", x)} />
                </Field>
                <Field label="Comprador"><Input value={v.buyer_name} onChange={(e) => set("buyer_name", e.target.value)} /></Field>
                <Field label="DNI / CUIT"><Input value={v.buyer_doc} onChange={(e) => set("buyer_doc", e.target.value)} /></Field>
                <Field label="Teléfono"><Input value={v.buyer_phone} onChange={(e) => set("buyer_phone", e.target.value)} /></Field>
                <Field label="Vendedor">
                  <PersonSelect people={people} value={v.seller_id} onChange={(x) => set("seller_id", x)} />
                </Field>
                <Field label="Forma de pago">
                  <SimpleSelect
                    value={v.payment_method}
                    onChange={(x) => set("payment_method", x)}
                    emptyLabel="—"
                    options={Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }))}
                  />
                </Field>
                {v.status === "delivered" && (
                  <Field label="Fecha de entrega"><DatePicker value={v.delivered_at} onChange={(x) => set("delivered_at", x)} /></Field>
                )}
                {consignment && (
                  <Field label="Liquidación pactada al dueño" hint="Vacío = venta − comisión − gastos del dueño">
                    <MoneyInput prefix={sym(v.currency)} value={v.consignor_payout_override} onValueChange={(x) => set("consignor_payout_override", x)} />
                  </Field>
                )}
              </div>
              <Field label="Notas de la venta">
                <Textarea rows={2} value={v.sale_notes} onChange={(e) => set("sale_notes", e.target.value)} />
              </Field>
              <p className="text-xs text-muted-foreground">
                Las cuotas y cobros se manejan en la pestaña “Cobros y pagos” de la ficha.
              </p>
            </Section>
          )}

          <Field label="Notas internas">
            <Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>

          {wasSold && (
            <Field label="Motivo del cambio (obligatorio: la unidad ya está vendida)">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. Corrección del precio acordado" />
            </Field>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending || (wasSold && !reason.trim())}>
            {pending ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
