"use client";

import { Building2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { PlanBadge } from "@/components/companies/plan-select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatUSD } from "@/lib/format";
import type { CompanyPlan } from "@/lib/plans";

import { setImplementationPaid } from "./actions";

// ============================================================================
// Implementaciones: cuánto se cobra por implementar el CRM a cada
// concesionaria y si ya se cobró. Se carga en el alta (o editando la
// concesionaria); acá se controla y se marca el cobro.
// ============================================================================

export type ImplementationRow = {
  companyId: string;
  companyName: string;
  plan: CompanyPlan | null;
  /** USD. null = no se cargó. 0 = bonificada. */
  fee: number | null;
  paidAt: string | null;
  createdAt: string;
};

type Filter = "all" | "pending" | "paid" | "free" | "missing";

function statusOf(r: ImplementationRow): Exclude<Filter, "all"> {
  if (r.fee === null) return "missing";
  if (r.fee === 0) return "free";
  return r.paidAt ? "paid" : "pending";
}

const STATUS_LABEL: Record<Exclude<Filter, "all">, string> = {
  pending: "Pendiente de cobro",
  paid: "Cobrada",
  free: "Bonificada",
  missing: "Sin cargar",
};

const STATUS_CLS: Record<Exclude<Filter, "all">, string> = {
  pending: "bg-warning/15 text-warning-foreground",
  paid: "bg-success/10 text-success",
  free: "bg-muted text-muted-foreground",
  missing: "bg-muted text-muted-foreground",
};

export function ImplementationsView({ rows }: { rows: ImplementationRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");

  const totals = useMemo(() => {
    let billed = 0;
    let collected = 0;
    let pending = 0;
    for (const r of rows) {
      if (!r.fee) continue;
      billed += r.fee;
      if (r.paidAt) collected += r.fee;
      else pending += r.fee;
    }
    return { billed, collected, pending };
  }, [rows]);

  const filtered = rows.filter((r) => filter === "all" || statusOf(r) === filter);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile label="Implementaciones" value={totals.billed} hint="Total cargado" />
        <Tile
          label="Cobrado"
          value={totals.collected}
          hint={
            totals.billed > 0
              ? `${Math.round((totals.collected / totals.billed) * 100)}% del total`
              : "—"
          }
          tone="success"
        />
        <Tile
          label="Pendiente de cobro"
          value={totals.pending}
          hint={`${rows.filter((r) => statusOf(r) === "pending").length} concesionarias`}
          tone="warning"
        />
      </div>

      <div className="flex items-center justify-end">
        <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="pending">Pendientes de cobro</SelectItem>
            <SelectItem value="paid">Cobradas</SelectItem>
            <SelectItem value="free">Bonificadas</SelectItem>
            <SelectItem value="missing">Sin cargar</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Concesionaria</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 text-right font-medium">Implementación</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Cobrada el</th>
                <th className="px-4 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="bg-card px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    No hay implementaciones con este filtro.
                  </td>
                </tr>
              )}
              {filtered.map((r) => {
                const st = statusOf(r);
                return (
                  <tr
                    key={r.companyId}
                    className="border-t border-border bg-card hover:bg-muted/40"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/super-admin/companies/${r.companyId}`}
                        className="flex items-center gap-2 font-medium hover:underline"
                      >
                        <span className="flex size-8 items-center justify-center rounded-md bg-success/10 text-success">
                          <Building2 className="size-4" />
                        </span>
                        {r.companyName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <PlanBadge plan={r.plan} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {r.fee === null ? "—" : formatUSD(r.fee)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[st]}`}
                      >
                        {STATUS_LABEL[st]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {r.paidAt
                        ? new Date(r.paidAt).toLocaleDateString("es-AR", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {st === "pending" && (
                        <PaidToggle companyId={r.companyId} paid={false} />
                      )}
                      {st === "paid" && (
                        <PaidToggle companyId={r.companyId} paid />
                      )}
                      {st === "missing" && (
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/super-admin/companies/${r.companyId}`}>
                            Cargar
                          </Link>
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function PaidToggle({ companyId, paid }: { companyId: string; paid: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant={paid ? "ghost" : "outline"}
      size="sm"
      disabled={pending}
      onClick={() => {
        const msg = paid
          ? "¿Volver la implementación a pendiente de cobro?"
          : "¿Marcar la implementación como cobrada?";
        if (!confirm(msg)) return;
        startTransition(async () => {
          const res = await setImplementationPaid(companyId, !paid);
          if (!res.ok) {
            toast.error(res.message);
            return;
          }
          toast.success(paid ? "Vuelta a pendiente" : "Implementación cobrada");
          router.refresh();
        });
      }}
    >
      {paid ? "Deshacer" : "Marcar cobrada"}
    </Button>
  );
}

const TONE = {
  muted: "border-border bg-card",
  success: "border-success/30 bg-success/5",
  warning: "border-warning/30 bg-warning/5",
} as const;

function Tile({
  label,
  value,
  hint,
  tone = "muted",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: keyof typeof TONE;
}) {
  return (
    <Card className={`flex flex-col gap-1 p-4 ${TONE[tone]}`}>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className="text-2xl font-bold tracking-tight">{formatUSD(value)}</span>
      <span className="text-[11px] text-muted-foreground">{hint}</span>
    </Card>
  );
}
