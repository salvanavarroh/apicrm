"use client";

import {
  CheckCheck,
  CircleSlash,
  HandCoins,
  History,
  Pencil,
  RotateCcw,
  Tag,
  Trash2,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { toast } from "sonner";

import {
  copyFixedExpenses,
  deleteExpense,
  deleteSupplier,
  deleteUnit,
} from "@/app/(app)/admin/finanzas/actions";
import {
  cancelDue,
  editDue,
  editMovement,
  imputeMovement,
  reverseMovement,
  setReconciled,
  setSettledOutside,
} from "@/app/(app)/admin/finanzas/money-actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, type ConfirmOptions } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { CATEGORY_LABEL, GENERAL_CATEGORY_SUGGESTIONS, UNIT_EXPENSE_CATEGORIES } from "@/lib/finance/labels";

import { ExpenseDialog } from "./expense-dialog";
import { Field, ReasonDialog, SimpleSelect, sym, todayYmd, type AccountOption } from "./fields";
import { PayDialog } from "./pay-dialog";

// ------------------------------------------------------------------ Gastos --
export function ExpenseRowActions({
  id,
  balance,
  currency,
  settledOutside,
  hasPayments,
  isAdmin,
  accounts,
  dialog,
}: {
  id: string;
  balance: number;
  currency: "ARS" | "USD";
  settledOutside?: boolean;
  hasPayments?: boolean;
  isAdmin?: boolean;
  accounts: AccountOption[];
  dialog: Omit<ComponentProps<typeof ExpenseDialog>, "trigger" | "id">;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  const [outside, setOutside] = useState(false);

  return (
    <div className="flex justify-end gap-1">
      {balance > 0 && (
        <PayDialog
          target={{ kind: "expense", id }}
          direction="out"
          currency={currency}
          balance={balance}
          accounts={accounts}
          title="Pagar gasto"
          trigger={
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
              <HandCoins className="mr-1 size-3.5" /> Pagar
            </Button>
          }
        />
      )}
      <ExpenseDialog
        {...dialog}
        accounts={accounts}
        id={id}
        trigger={
          <Button size="icon" variant="ghost" className="size-7" aria-label="Editar">
            <Pencil className="size-3.5" />
          </Button>
        }
      />
      {isAdmin && !hasPayments && (balance > 0 || settledOutside) && (
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label={settledOutside ? "Desmarcar saldado antes del sistema" : "Saldado antes del sistema"}
          title={settledOutside ? "Desmarcar: vuelve a adeudado" : "Ya estaba pagado antes de usar el sistema (no mueve caja)"}
          onClick={() => setOutside(true)}
        >
          <History className="size-3.5" />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        className="size-7 text-destructive"
        aria-label="Eliminar"
        disabled={pending}
        onClick={() =>
          setConfirm({
            title: "¿Eliminar el gasto?",
            description: hasPayments ? "Tiene pagos en caja: no se puede borrar." : "Queda registrado en el historial.",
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
      <ReasonDialog
        open={outside}
        title={settledOutside ? "Volver a adeudado" : "Saldado antes del sistema"}
        description={
          settledOutside
            ? "El gasto vuelve a figurar como adeudado."
            : "Cuenta como pagado pero no mueve ninguna caja: es para lo que ya estaba pago al empezar a usar el sistema."
        }
        pending={pending}
        onClose={() => setOutside(false)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await setSettledOutside("expense", id, settledOutside ? null : todayYmd(), reason);
            if (!r.ok) return void toast.error(r.message);
            toast.success("Listo");
            setOutside(false);
            router.refresh();
          })
        }
      />
    </div>
  );
}

// --------------------------------------------- Cuentas por cobrar / pagar --
export type DueRow = {
  id: string;
  direction: "receivable" | "payable";
  source: string;
  currency: "ARS" | "USD";
  amount: number;
  balance: number;
  due_date: string | null;
  description: string | null;
  counterparty: string | null;
  paid: number;
  settledOutside: boolean;
};

const AUTO = ["purchase", "paperwork", "consignor", "commission"];

export function DueRowActions({ due, accounts, isAdmin }: { due: DueRow; accounts: AccountOption[]; isAdmin?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "edit" | "cancel" | "outside">(null);
  const [edit, setEdit] = useState({ amount: "", due_date: "", description: "", counterparty: "" });
  const auto = AUTO.includes(due.source);

  return (
    <div className="flex justify-end gap-1">
      {due.balance > 0 && (
        <PayDialog
          target={{ kind: "due", id: due.id }}
          direction={due.direction === "receivable" ? "in" : "out"}
          currency={due.currency}
          balance={due.balance}
          accounts={accounts}
          title={`${due.direction === "receivable" ? "Cobrar" : "Pagar"}: ${due.description ?? ""}`}
          trigger={
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
              <HandCoins className="mr-1 size-3.5" /> {due.direction === "receivable" ? "Cobrar" : "Pagar"}
            </Button>
          }
        />
      )}
      <Button
        size="icon"
        variant="ghost"
        className="size-7"
        aria-label="Editar"
        onClick={() => {
          setEdit({
            amount: String(Math.round(due.amount)),
            due_date: due.due_date ?? "",
            description: due.description ?? "",
            counterparty: due.counterparty ?? "",
          });
          setMode("edit");
        }}
      >
        <Pencil className="size-3.5" />
      </Button>
      {isAdmin && due.paid === 0 && (due.balance > 0 || due.settledOutside) && (
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Saldado antes del sistema"
          title={due.settledOutside ? "Desmarcar: vuelve a pendiente" : "Ya estaba saldado antes de usar el sistema (no mueve caja)"}
          onClick={() => setMode("outside")}
        >
          <History className="size-3.5" />
        </Button>
      )}
      {!auto && due.paid === 0 && (
        <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label="Anular" onClick={() => setMode("cancel")}>
          <CircleSlash className="size-3.5" />
        </Button>
      )}

      <ReasonDialog
        open={mode === "edit"}
        title="Editar"
        description={auto ? "El importe sale de la ficha de la unidad; acá se cambia el vencimiento." : undefined}
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await editDue(due.id, { ...edit, reason });
            if (!r.ok) return void toast.error(r.message);
            toast.success("Actualizado");
            setMode(null);
            router.refresh();
          })
        }
      >
        <div className="grid grid-cols-2 gap-3">
          {!auto && (
            <Field label="Importe">
              <MoneyInput prefix={sym(due.currency)} value={edit.amount} onValueChange={(x) => setEdit((e) => ({ ...e, amount: x }))} />
            </Field>
          )}
          <Field label="Vence">
            <DatePicker value={edit.due_date} onChange={(x) => setEdit((e) => ({ ...e, due_date: x }))} />
          </Field>
          {!auto && (
            <>
              <Field label="Descripción" className="col-span-2">
                <Input value={edit.description} onChange={(e) => setEdit((d) => ({ ...d, description: e.target.value }))} />
              </Field>
              <Field label="Contraparte" className="col-span-2">
                <Input value={edit.counterparty} onChange={(e) => setEdit((d) => ({ ...d, counterparty: e.target.value }))} />
              </Field>
            </>
          )}
        </div>
      </ReasonDialog>
      <ReasonDialog
        open={mode === "cancel"}
        title="Anular"
        description="Deja de figurar como pendiente. Queda en el historial."
        danger
        confirmLabel="Anular"
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await cancelDue(due.id, reason);
            if (!r.ok) return void toast.error(r.message);
            toast.success("Anulado");
            setMode(null);
            router.refresh();
          })
        }
      />
      <ReasonDialog
        open={mode === "outside"}
        title={due.settledOutside ? "Volver a pendiente" : "Saldado antes del sistema"}
        description={
          due.settledOutside
            ? "Vuelve a figurar como pendiente."
            : "Cuenta como saldado pero no mueve ninguna caja: es para lo que ya estaba saldado al empezar."
        }
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await setSettledOutside("due", due.id, due.settledOutside ? null : todayYmd(), reason);
            if (!r.ok) return void toast.error(r.message);
            toast.success("Listo");
            setMode(null);
            router.refresh();
          })
        }
      />
    </div>
  );
}

// ------------------------------------------------------------ Movimientos --
export type MovementRow = {
  id: string;
  direction: "in" | "out";
  category: string;
  op_date: string;
  cash_date: string;
  concept: string | null;
  counterparty: string | null;
  notes: string | null;
  currency: "ARS" | "USD";
  expense_id: string | null;
  due_id: string | null;
  reverses_id: string | null;
  reversed: boolean;
  reconciled: boolean;
  method: string;
};

export function MovementRowActions({
  m,
  isAdmin,
  units,
  branches,
  suppliers,
}: {
  m: MovementRow;
  isAdmin: boolean;
  units: { id: string; label: string }[];
  branches: { id: string; name: string }[];
  suppliers: { id: string; name: string; active: boolean }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "reverse" | "edit" | "impute">(null);
  const [date, setDate] = useState(todayYmd());
  const [edit, setEdit] = useState({ op_date: m.op_date, cash_date: m.cash_date, concept: m.concept ?? "", counterparty: m.counterparty ?? "", notes: m.notes ?? "" });
  const [imp, setImp] = useState({ kind: "variable" as "unit" | "fixed" | "variable", unit_id: "", branch_id: "", category: "", supplier_id: "" });
  const canImpute = m.direction === "out" && m.category === "expense" && !m.expense_id && !m.reversed && !m.reverses_id;
  const canReverse = !m.reversed && !m.reverses_id && m.method !== "trade_in";

  return (
    <div className="flex justify-end gap-1">
      {canImpute && (
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setMode("impute")}>
          <Tag className="mr-1 size-3.5" /> Imputar
        </Button>
      )}
      {!m.reconciled && (
        <Button size="icon" variant="ghost" className="size-7" aria-label="Editar" onClick={() => setMode("edit")}>
          <Pencil className="size-3.5" />
        </Button>
      )}
      {isAdmin && (
        <Button
          size="icon"
          variant="ghost"
          className={m.reconciled ? "size-7 text-success" : "size-7"}
          aria-label={m.reconciled ? "Desconciliar" : "Conciliar"}
          title={m.reconciled ? "Conciliado · click para desconciliar" : "Marcar conciliado"}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setReconciled([m.id], !m.reconciled);
              if (!r.ok) return void toast.error(r.message);
              router.refresh();
            })
          }
        >
          <CheckCheck className="size-3.5" />
        </Button>
      )}
      {canReverse && (
        <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label="Revertir" title="Revertir" onClick={() => setMode("reverse")}>
          <Undo2 className="size-3.5" />
        </Button>
      )}

      <ReasonDialog
        open={mode === "reverse"}
        title="Revertir movimiento"
        description="Se carga el movimiento opuesto (no se borra nada). Si es una transferencia o un cambio de moneda, se revierten las dos patas. Si pagaba un gasto o una cuota, vuelve a quedar pendiente."
        danger
        confirmLabel="Revertir"
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await reverseMovement(m.id, reason, date);
            if (!r.ok) return void toast.error(r.message);
            toast.success("Movimiento revertido");
            setMode(null);
            router.refresh();
          })
        }
      >
        <Field label="Fecha de la reversa" className="w-48">
          <DatePicker value={date} onChange={setDate} clearable={false} />
        </Field>
      </ReasonDialog>

      <ReasonDialog
        open={mode === "edit"}
        title="Editar movimiento"
        description="Sólo datos descriptivos y fechas. El importe, la caja y el destino se corrigen revirtiendo."
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await editMovement(m.id, { ...edit, reason });
            if (!r.ok) return void toast.error(r.message);
            toast.success("Movimiento actualizado");
            setMode(null);
            router.refresh();
          })
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha de operación"><DatePicker value={edit.op_date} onChange={(x) => setEdit((e) => ({ ...e, op_date: x }))} clearable={false} /></Field>
          <Field label="Fecha de cobro/pago"><DatePicker value={edit.cash_date} onChange={(x) => setEdit((e) => ({ ...e, cash_date: x }))} clearable={false} /></Field>
          <Field label="Concepto" className="col-span-2"><Input value={edit.concept} onChange={(e) => setEdit((d) => ({ ...d, concept: e.target.value }))} /></Field>
          <Field label="Contraparte" className="col-span-2"><Input value={edit.counterparty} onChange={(e) => setEdit((d) => ({ ...d, counterparty: e.target.value }))} /></Field>
          <Field label="Nota" className="col-span-2"><Input value={edit.notes} onChange={(e) => setEdit((d) => ({ ...d, notes: e.target.value }))} /></Field>
        </div>
      </ReasonDialog>

      <Dialog open={mode === "impute"} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Imputar egreso</DialogTitle>
            <DialogDescription>
              Se crea el gasto con este importe y el egreso queda como su pago. Si es de un auto, suma a su costo.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <SimpleSelect
                value={imp.kind}
                onChange={(x) => setImp((d) => ({ ...d, kind: x as "unit", category: x === "unit" ? "mecanico" : "" }))}
                options={[
                  { value: "unit", label: "De una unidad" },
                  { value: "variable", label: "Variable" },
                  { value: "fixed", label: "Fijo" },
                ]}
              />
            </Field>
            {imp.kind === "unit" ? (
              <Field label="Unidad">
                <SimpleSelect value={imp.unit_id} onChange={(x) => setImp((d) => ({ ...d, unit_id: x }))} options={units.map((u) => ({ value: u.id, label: u.label }))} />
              </Field>
            ) : (
              <Field label="Sucursal">
                <SimpleSelect value={imp.branch_id} onChange={(x) => setImp((d) => ({ ...d, branch_id: x }))} emptyLabel="Toda la concesionaria" options={branches.map((b) => ({ value: b.id, label: b.name }))} />
              </Field>
            )}
            <Field label="Categoría">
              {imp.kind === "unit" ? (
                <SimpleSelect
                  value={imp.category}
                  onChange={(x) => setImp((d) => ({ ...d, category: x }))}
                  options={UNIT_EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
                />
              ) : (
                <>
                  <Input list="impute-cats" value={imp.category} onChange={(e) => setImp((d) => ({ ...d, category: e.target.value }))} />
                  <datalist id="impute-cats">
                    {GENERAL_CATEGORY_SUGGESTIONS[imp.kind].map((s) => <option key={s} value={s} />)}
                  </datalist>
                </>
              )}
            </Field>
            <Field label="Proveedor">
              <SimpleSelect
                value={imp.supplier_id}
                onChange={(x) => setImp((d) => ({ ...d, supplier_id: x }))}
                emptyLabel="Sin proveedor"
                options={suppliers.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMode(null)} disabled={pending}>Cancelar</Button>
            <Button
              disabled={pending || !imp.category || (imp.kind === "unit" && !imp.unit_id)}
              onClick={() =>
                start(async () => {
                  const r = await imputeMovement(m.id, {
                    kind: imp.kind,
                    unit_id: imp.unit_id || null,
                    branch_id: imp.branch_id || null,
                    category: imp.category,
                    supplier_id: imp.supplier_id || null,
                  });
                  if (!r.ok) return void toast.error(r.message);
                  toast.success("Egreso imputado");
                  setMode(null);
                  router.refresh();
                })
              }
            >
              Imputar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------- Varios --
export function DeleteUnitButton({ id }: { id: string }) {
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
            description:
              "Se borran sus gastos, fotos e inspecciones. Si ya tiene plata movida (pagos o cobros) no se puede: dala de baja.",
            danger: true,
            confirmLabel: "Eliminar",
            onConfirm: () =>
              start(async () => {
                const r = await deleteUnit(id);
                if (!r.ok) return void toast.error(r.message);
                toast.success("Unidad eliminada");
                // Navegación completa: la ficha actual ya no existe.
                window.location.assign("/admin/finanzas/stock");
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
            description: "Si tiene gastos o pagos cargados se archiva en lugar de borrarse.",
            danger: true,
            confirmLabel: "Eliminar",
            onConfirm: () =>
              start(async () => {
                const r = await deleteSupplier(id);
                if (!r.ok) return void toast.error(r.message);
                toast.success(r.archived ? "Proveedor archivado (tiene movimientos)" : "Proveedor eliminado");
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
      title={`Copia los gastos fijos mensuales de ${prev} a ${month}, como adeudados`}
    >
      <RotateCcw className="mr-2 size-4" /> Copiar fijos del mes anterior
    </Button>
  );
}

