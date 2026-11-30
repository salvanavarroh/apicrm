import { History } from "lucide-react";

import { AUDIT_TABLE_LABEL, FIELD_LABEL, STATUS_LABEL } from "@/lib/finance/labels";

export type AuditItem = {
  id: number;
  table_name: string;
  action: "insert" | "update" | "delete";
  changes: Record<string, unknown> | null;
  reason: string | null;
  actor: string | null;
  created_at: string;
  /** Texto que identifica el registro (ej. "Gasto chapista"). */
  subject?: string | null;
};

const HIDDEN = new Set(["id", "company_id", "branch_id", "unit_id", "created_by", "entity_id", "path", "inspection_id"]);

function fmtValue(field: string, v: unknown): string {
  if (v == null || v === "") return "—";
  if (field === "status" && typeof v === "string" && v in STATUS_LABEL) return STATUS_LABEL[v as keyof typeof STATUS_LABEL];
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "number") return v.toLocaleString("es-AR");
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split("-").reverse().join("/");
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString("es-AR");
  if (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v)) return "(cambió)";
  return String(v);
}

function fmtWhen(iso: string): string {
  return new Date(iso).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Historial de cambios: quién, cuándo, qué (anterior → nuevo) y por qué. */
export function AuditList({ items, empty }: { items: AuditItem[]; empty?: string }) {
  if (!items.length) {
    return <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">{empty ?? "Sin cambios registrados."}</p>;
  }
  return (
    <ol className="flex flex-col divide-y rounded-md border">
      {items.map((a) => {
        const what = AUDIT_TABLE_LABEL[a.table_name] ?? a.table_name;
        const changes =
          a.action === "update" && a.changes
            ? Object.entries(a.changes).filter(([k]) => !HIDDEN.has(k) || k === "branch_id")
            : [];
        return (
          <li key={a.id} className="flex gap-3 bg-card px-3 py-2.5 text-sm">
            <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">
                  {what}
                  {a.subject ? ` · ${a.subject}` : ""}: {a.action === "insert" ? "alta" : a.action === "delete" ? "baja" : "cambio"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {fmtWhen(a.created_at)} · {a.actor ?? "Sistema"}
                </span>
              </div>
              {changes.length > 0 && (
                <ul className="flex flex-col gap-0.5 text-xs">
                  {changes.map(([k, pair]) => {
                    const [before, after] = Array.isArray(pair) ? pair : [null, pair];
                    return (
                      <li key={k}>
                        <span className="text-muted-foreground">{FIELD_LABEL[k] ?? k}:</span>{" "}
                        <span className="line-through decoration-muted-foreground/60">{fmtValue(k, before)}</span>
                        {" → "}
                        <span className="font-medium">{fmtValue(k, after)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {a.reason && <p className="text-xs">Motivo: <i>{a.reason}</i></p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
