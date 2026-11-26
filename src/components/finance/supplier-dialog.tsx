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
import { CATEGORY_LABEL, UNIT_EXPENSE_CATEGORIES } from "@/lib/finance/labels";

import { Field } from "./unit-dialog";

type Values = {
  name: string;
  category: (typeof UNIT_EXPENSE_CATEGORIES)[number];
  phone: string;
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
  initial?: Partial<Values>;
  id?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const base = (): Values => ({
    name: "",
    category: "mecanico",
    phone: "",
    tax_id: "",
    notes: "",
    active: true,
    ...initial,
  });
  const [v, setV] = useState<Values>(base);
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((d) => ({ ...d, [k]: val }));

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
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{id ? "Editar proveedor" : "Nuevo proveedor"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Nombre"><Input value={v.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Rubro">
              <Select value={v.category} onValueChange={(x) => set("category", x as Values["category"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {UNIT_EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Teléfono"><Input value={v.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
          </div>
          <Field label="CUIT"><Input value={v.tax_id} onChange={(e) => set("tax_id", e.target.value)} /></Field>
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
