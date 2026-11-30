"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { saveSupplier, type SupplierInput } from "@/app/(app)/admin/finanzas/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CATEGORY_LABEL, SUPPLIER_CATEGORIES } from "@/lib/finance/labels";

import { Field } from "./fields";

export type SupplierValues = {
  name: string;
  category: (typeof SUPPLIER_CATEGORIES)[number];
  contact_name: string;
  phone: string;
  email: string;
  address: string;
  bank_info: string;
  tax_id: string;
  notes: string;
  active: boolean;
};

export function SupplierDialog({
  trigger,
  initial,
  id,
}: {
  trigger: ReactNode;
  initial?: Partial<SupplierValues>;
  id?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = (): SupplierValues => ({
    name: "",
    category: "mecanico",
    contact_name: "",
    phone: "",
    email: "",
    address: "",
    bank_info: "",
    tax_id: "",
    notes: "",
    active: true,
    ...initial,
  });
  const [v, setV] = useState<SupplierValues>(base);
  const set = <K extends keyof SupplierValues>(k: K, val: SupplierValues[K]) => setV((d) => ({ ...d, [k]: val }));

  function submit() {
    start(async () => {
      const r = await saveSupplier(v as SupplierInput, id);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success(id ? "Proveedor actualizado" : "Proveedor creado");
      setOpen(false);
      router.refresh();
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
      <DialogTrigger asChild>
        {/* El trigger puede llegar del server como elemento diferido (RSC): el span lo resuelve y Slot siempre recibe un elemento real. */}
        <span className="contents">{trigger}</span>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{id ? "Editar proveedor" : "Nuevo proveedor"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Nombre"><Input value={v.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Rubro">
              <Select value={v.category} onValueChange={(x) => set("category", x as SupplierValues["category"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SUPPLIER_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Teléfono"><Input value={v.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contacto"><Input value={v.contact_name} onChange={(e) => set("contact_name", e.target.value)} /></Field>
            <Field label="Email"><Input type="email" value={v.email} onChange={(e) => set("email", e.target.value)} /></Field>
            <Field label="CUIT"><Input value={v.tax_id} onChange={(e) => set("tax_id", e.target.value)} /></Field>
            <Field label="Dirección"><Input value={v.address} onChange={(e) => set("address", e.target.value)} /></Field>
          </div>
          <Field label="Datos para pagarle (CBU / alias / banco)"><Input value={v.bank_info} onChange={(e) => set("bank_info", e.target.value)} /></Field>
          <Field label="Notas"><Textarea rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          {id && (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={v.active} onCheckedChange={(x) => set("active", x)} /> Activo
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
