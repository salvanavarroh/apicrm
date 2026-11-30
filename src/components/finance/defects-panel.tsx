"use client";

import { CheckCircle2, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  deleteDefect,
  resolveDefectWithExpense,
  saveDefect,
  setDefectStatus,
} from "@/app/(app)/admin/finanzas/ficha-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  CATEGORY_LABEL,
  DEFECT_AREA_LABEL,
  DEFECT_STATUS_LABEL,
  PRIORITY_LABEL,
  UNIT_EXPENSE_CATEGORIES,
} from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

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

export type DefectItem = {
  id: string;
  inspection_id: string | null;
  area: keyof typeof DEFECT_AREA_LABEL;
  description: string;
  priority: "low" | "medium" | "high";
  repair_needed: boolean;
  responsible_id: string | null;
  supplier_id: string | null;
  due_date: string | null;
  status: "open" | "in_progress" | "done" | "discarded";
  expense_id: string | null;
  resolved_at: string | null;
};

type Form = {
  area: DefectItem["area"];
  description: string;
  priority: DefectItem["priority"];
  repair_needed: boolean;
  responsible_id: string;
  supplier_id: string;
  due_date: string;
  status: DefectItem["status"];
};

const AREA_TO_CATEGORY: Record<string, string> = {
  exterior: "chapista",
  interior: "detail",
  mecanica: "mecanico",
  neumaticos: "neumaticos",
  documentacion: "gestoria",
  otro: "reparacion",
};

const PRIO_TONE = { low: "secondary", medium: "outline", high: "destructive" } as const;

export function DefectsPanel({
  unitId,
  unitCurrency,
  inspectionId,
  defects,
  people,
  suppliers,
  accounts,
  compact,
}: {
  unitId: string;
  unitCurrency: "ARS" | "USD";
  inspectionId?: string | null;
  defects: DefectItem[];
  people: PersonOption[];
  suppliers: { id: string; name: string; active: boolean }[];
  accounts: AccountOption[];
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<Form>({
    area: "exterior",
    description: "",
    priority: "medium",
    repair_needed: true,
    responsible_id: "",
    supplier_id: "",
    due_date: "",
    status: "open",
  });
  const [resolving, setResolving] = useState<DefectItem | null>(null);
  const [rep, setRep] = useState({
    category: "chapista",
    supplier_id: "",
    amount: "",
    currency: unitCurrency as "ARS" | "USD",
    usd_rate: "",
    expense_date: todayYmd(),
    payNow: true,
    account_id: "",
    method: "transfer",
    date: todayYmd(),
  });
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));

  function openEdit(d?: DefectItem) {
    setForm(
      d
        ? {
            area: d.area,
            description: d.description,
            priority: d.priority,
            repair_needed: d.repair_needed,
            responsible_id: d.responsible_id ?? "",
            supplier_id: d.supplier_id ?? "",
            due_date: d.due_date ?? "",
            status: d.status,
          }
        : { area: "exterior", description: "", priority: "medium", repair_needed: true, responsible_id: "", supplier_id: "", due_date: "", status: "open" },
    );
    setEditing(d?.id ?? "new");
  }

  function save() {
    start(async () => {
      const r = await saveDefect(
        { ...form, unit_id: unitId, inspection_id: editing === "new" ? (inspectionId ?? null) : undefined },
        editing === "new" ? undefined : editing!,
      );
      if (!r.ok) return void toast.error(r.message);
      toast.success(editing === "new" ? "Defecto registrado" : "Defecto actualizado");
      setEditing(null);
      router.refresh();
    });
  }

  function openResolve(d: DefectItem) {
    setRep((r) => ({
      ...r,
      category: AREA_TO_CATEGORY[d.area] ?? "reparacion",
      supplier_id: d.supplier_id ?? "",
      amount: "",
      currency: unitCurrency,
      account_id: accounts.find((a) => a.active)?.id ?? "",
      expense_date: todayYmd(),
      date: todayYmd(),
    }));
    setResolving(d);
  }

  const visible = compact ? defects.filter((d) => d.inspection_id === inspectionId) : defects;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Defectos y reparaciones ({visible.length})</h3>
        <Button size="sm" variant="outline" onClick={() => openEdit()}>
          <Plus className="mr-1 size-4" /> Registrar defecto
        </Button>
      </div>
      {visible.length === 0 ? (
        <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Sin defectos registrados.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {visible.map((d) => (
            <li key={d.id} className={cn("flex flex-wrap items-center justify-between gap-2 bg-card px-3 py-2 text-sm", (d.status === "done" || d.status === "discarded") && "opacity-70")}>
              <div className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" className="text-[10px]">{DEFECT_AREA_LABEL[d.area]}</Badge>
                  <Badge variant={PRIO_TONE[d.priority]} className="text-[10px]">{PRIORITY_LABEL[d.priority]}</Badge>
                  <span className="font-medium">{d.description}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {[
                    d.responsible_id && `Resp.: ${personName.get(d.responsible_id) ?? "—"}`,
                    d.supplier_id && `Proveedor: ${supplierName.get(d.supplier_id) ?? "—"}`,
                    d.due_date && `Vence ${d.due_date.split("-").reverse().join("/")}`,
                    !d.repair_needed && "No requiere reparación",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  {d.expense_id && (
                    <>
                      {" · "}
                      <Link href={`/admin/finanzas/gastos?periodo=todo#e-${d.expense_id}`} className="underline">gasto registrado</Link>
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-36">
                  <SimpleSelect
                    value={d.status}
                    onChange={(x) =>
                      start(async () => {
                        const r = await setDefectStatus(d.id, x as DefectItem["status"]);
                        if (!r.ok) return void toast.error(r.message);
                        router.refresh();
                      })
                    }
                    options={Object.entries(DEFECT_STATUS_LABEL).map(([value, label]) => ({ value, label }))}
                  />
                </div>
                {d.status !== "done" && d.status !== "discarded" && d.repair_needed && (
                  <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => openResolve(d)} title="Reparado: registrar el gasto">
                    <CheckCircle2 className="mr-1 size-3.5" /> Reparado
                  </Button>
                )}
                <Button size="icon" variant="ghost" className="size-8" onClick={() => openEdit(d)} aria-label="Editar">
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8 text-destructive"
                  aria-label="Eliminar"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await deleteDefect(d.id);
                      if (!r.ok) return void toast.error(r.message);
                      router.refresh();
                    })
                  }
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Registrar defecto" : "Editar defecto"}</DialogTitle>
            <DialogDescription>Si hay que repararlo, queda como tarea con responsable y vencimiento.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Área">
              <SimpleSelect value={form.area} onChange={(x) => setForm((f) => ({ ...f, area: x as Form["area"] }))}
                options={Object.entries(DEFECT_AREA_LABEL).map(([value, label]) => ({ value, label }))} />
            </Field>
            <Field label="Prioridad">
              <SimpleSelect value={form.priority} onChange={(x) => setForm((f) => ({ ...f, priority: x as Form["priority"] }))}
                options={Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label }))} />
            </Field>
            <Field label="Descripción" className="col-span-2">
              <Textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Ej. Rayón puerta trasera derecha" />
            </Field>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <Switch checked={form.repair_needed} onCheckedChange={(x) => setForm((f) => ({ ...f, repair_needed: x }))} /> Requiere reparación
            </label>
            {form.repair_needed && (
              <>
                <Field label="Responsable"><PersonSelect people={people} value={form.responsible_id} onChange={(x) => setForm((f) => ({ ...f, responsible_id: x }))} /></Field>
                <Field label="Proveedor">
                  <SimpleSelect value={form.supplier_id} onChange={(x) => setForm((f) => ({ ...f, supplier_id: x }))} emptyLabel="Sin asignar"
                    options={suppliers.filter((s) => s.active || s.id === form.supplier_id).map((s) => ({ value: s.id, label: s.name }))} />
                </Field>
                <Field label="Para cuándo"><DatePicker value={form.due_date} onChange={(x) => setForm((f) => ({ ...f, due_date: x }))} /></Field>
                <Field label="Estado">
                  <SimpleSelect value={form.status} onChange={(x) => setForm((f) => ({ ...f, status: x as Form["status"] }))}
                    options={Object.entries(DEFECT_STATUS_LABEL).map(([value, label]) => ({ value, label }))} />
                </Field>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={pending}>Cancelar</Button>
            <Button onClick={save} disabled={pending || !form.description.trim()}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resolving} onOpenChange={(o) => !o && setResolving(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Wrench className="size-4" /> Reparado</DialogTitle>
            <DialogDescription>
              {resolving?.description}. Lo que costó entra como gasto de la unidad (suma al costo y al margen).
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría">
              <SimpleSelect value={rep.category} onChange={(x) => setRep((r) => ({ ...r, category: x }))}
                options={UNIT_EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
            </Field>
            <Field label="Proveedor">
              <SimpleSelect value={rep.supplier_id} onChange={(x) => setRep((r) => ({ ...r, supplier_id: x }))} emptyLabel="Sin proveedor"
                options={suppliers.filter((s) => s.active || s.id === rep.supplier_id).map((s) => ({ value: s.id, label: s.name }))} />
            </Field>
            <Field label="Moneda"><CurrencySelect value={rep.currency} onChange={(x) => setRep((r) => ({ ...r, currency: x }))} /></Field>
            <Field label="Importe"><MoneyInput prefix={sym(rep.currency)} value={rep.amount} onValueChange={(x) => setRep((r) => ({ ...r, amount: x }))} /></Field>
            {rep.currency !== unitCurrency && (
              <Field label="Cotización (pesos por US$)" className="col-span-2">
                <MoneyInput prefix="$" value={rep.usd_rate} onValueChange={(x) => setRep((r) => ({ ...r, usd_rate: x }))} />
              </Field>
            )}
            <Field label="Fecha"><DatePicker value={rep.expense_date} onChange={(x) => setRep((r) => ({ ...r, expense_date: x }))} clearable={false} /></Field>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <Switch checked={rep.payNow} onCheckedChange={(x) => setRep((r) => ({ ...r, payNow: x }))} /> {rep.payNow ? "Pagado ahora" : "Queda adeudado"}
            </label>
            {rep.payNow && (
              <>
                <Field label="Caja"><AccountSelect accounts={accounts} value={rep.account_id} onChange={(x) => setRep((r) => ({ ...r, account_id: x }))} /></Field>
                <Field label="Medio"><MethodSelect value={rep.method} onChange={(x) => setRep((r) => ({ ...r, method: x }))} /></Field>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolving(null)} disabled={pending}>Cancelar</Button>
            <Button
              disabled={pending || !Number(rep.amount)}
              onClick={() =>
                start(async () => {
                  const r = await resolveDefectWithExpense(resolving!.id, {
                    category: rep.category as (typeof UNIT_EXPENSE_CATEGORIES)[number],
                    supplier_id: rep.supplier_id || null,
                    amount: rep.amount,
                    currency: rep.currency,
                    usd_rate: rep.currency !== unitCurrency ? rep.usd_rate : "",
                    expense_date: rep.expense_date,
                    pay: rep.payNow ? { account_id: rep.account_id, method: rep.method as "cash", date: rep.date } : null,
                  });
                  if (!r.ok) return void toast.error(r.message);
                  if (r.warning) toast.warning(r.warning);
                  else toast.success("Reparación registrada");
                  setResolving(null);
                  router.refresh();
                })
              }
            >
              Registrar reparación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
