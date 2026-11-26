"use client";

import { Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { toast } from "sonner";

import {
  copyFixedExpenses,
  deleteExpense,
  deleteSupplier,
  deleteUnit,
  setExpensePaid,
} from "@/app/(app)/admin/finanzas/actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, type ConfirmOptions } from "@/components/ui/confirm-dialog";

import { ExpenseDialog } from "./expense-dialog";

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ExpenseRowActions({
  id,
  paid,
  dialog,
}: {
  id: string;
  paid: boolean;
  dialog: Omit<ComponentProps<typeof ExpenseDialog>, "trigger" | "id">;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);

  const togglePaid = () =>
    start(async () => {
      const r = await setExpensePaid(id, paid ? null : todayYmd());
      if (!r.ok) return void toast.error(r.message);
      toast.success(paid ? "Vuelve a adeudado" : "Marcado como pagado");
      router.refresh();
    });

  return (
    <div className="flex justify-end gap-1">
      <Button
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-xs"
        disabled={pending}
        onClick={togglePaid}
        title={paid ? "Volver a adeudado" : "Marcar pagado hoy"}
      >
        {paid ? <RotateCcw className="size-3.5" /> : <><Check className="mr-1 size-3.5" /> Pagar</>}
      </Button>
      <ExpenseDialog
        {...dialog}
        id={id}
        trigger={
          <Button size="icon" variant="ghost" className="size-7" aria-label="Editar">
            <Pencil className="size-3.5" />
          </Button>
        }
      />
      <Button
        size="icon"
        variant="ghost"
        className="size-7 text-destructive"
        aria-label="Eliminar"
        disabled={pending}
        onClick={() =>
          setConfirm({
            title: "¿Eliminar el gasto?",
            danger: true,
            confirmLabel: "Eliminar",
            onConfirm: () =>
              start(async () => {
                const r = await deleteExpense(id);
                if (!r.ok) return void toast.error(r.message);
                toast.success("Gasto eliminado");
                router.refresh();
              }),
          })
        }
      >
        <Trash2 className="size-3.5" />
      </Button>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

export function DeleteUnitButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  return (
    <>
      <Button
        variant="outline"
        className="text-destructive"
        disabled={pending}
        onClick={() =>
          setConfirm({
            title: "¿Eliminar la unidad?",
            description: "Se borran también todos sus gastos. No se puede deshacer.",
            danger: true,
            confirmLabel: "Eliminar",
            onConfirm: () =>
              start(async () => {
                const r = await deleteUnit(id);
                if (!r.ok) return void toast.error(r.message);
                toast.success("Unidad eliminada");
                router.push("/admin/finanzas/stock");
              }),
          })
        }
      >
        <Trash2 className="mr-2 size-4" /> Eliminar
      </Button>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

export function DeleteSupplierButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        className="size-7 text-destructive"
        aria-label="Eliminar"
        disabled={pending}
        onClick={() =>
          setConfirm({
            title: `¿Eliminar a ${name}?`,
            description: "Si tiene gastos cargados se archiva en lugar de borrarse.",
            danger: true,
            confirmLabel: "Eliminar",
            onConfirm: () =>
              start(async () => {
                const r = await deleteSupplier(id);
                if (!r.ok) return void toast.error(r.message);
                toast.success(r.archived ? "Proveedor archivado (tiene gastos)" : "Proveedor eliminado");
                router.refresh();
              }),
          })
        }
      >
        <Trash2 className="size-3.5" />
      </Button>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

export function CopyFixedButton({ month }: { month: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [y, m] = month.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return (
    <Button
      variant="outline"
      className="bg-card"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await copyFixedExpenses(prev, month);
          if (!r.ok) return void toast.error(r.message);
          toast.success(`${r.copied} gasto(s) fijo(s) copiados como adeudados`);
          router.refresh();
        })
      }
      title={`Copia los gastos fijos de ${prev} a ${month}, como adeudados`}
    >
      <RotateCcw className="mr-2 size-4" /> Copiar fijos del mes anterior
    </Button>
  );
}
