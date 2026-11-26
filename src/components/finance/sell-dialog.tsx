"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { sellUnit } from "@/app/(app)/admin/finanzas/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import { SaleFields } from "./unit-dialog";

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function SellDialog({
  trigger,
  unitId,
  currency,
  listPrice,
}: {
  trigger: ReactNode;
  unitId: string;
  currency: "ARS" | "USD";
  listPrice: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const init = () => ({
    sold_at: today(),
    sale_price: listPrice != null ? String(Math.round(listPrice)) : "",
    paperwork_income: "",
    paperwork_currency: "ARS" as string,
  });
  const [v, setV] = useState(init);

  function submit() {
    start(async () => {
      const r = await sellUnit(unitId, {
        ...v,
        paperwork_currency: v.paperwork_currency as "ARS" | "USD",
      });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success("Venta registrada");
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
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registrar venta</DialogTitle>
          <DialogDescription>
            Con el precio de venta se calcula el margen de la operación. Lo que se
            le pagó al gestor se carga como gasto de categoría Gestoría.
          </DialogDescription>
        </DialogHeader>
        <SaleFields
          currency={currency}
          values={{ ...v, paperwork_currency: v.paperwork_currency as "ARS" | "USD" }}
          onChange={(k, x) => setV((d) => ({ ...d, [k]: x }))}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancelar</Button>
          <Button onClick={submit} disabled={pending}>{pending ? "Guardando…" : "Registrar venta"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
