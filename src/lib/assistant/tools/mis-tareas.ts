// ============================================================================
// misTareas — qué hay pendiente hoy y en los próximos días.
// ============================================================================

import { createClient } from "@/lib/supabase/server";
import { normalize } from "@/lib/bot/guardrails";
import type { AssistantContext } from "@/lib/assistant/context";
import { fullName } from "@/lib/leads";
import { TASK_PRIORITY_LABEL, TASK_TYPE_LABEL } from "@/lib/tasks";
import {
  addDaysIn,
  dateTimeIn,
  todayIn,
  type Tool,
  type ToolResult,
} from "@/lib/assistant/tools/types";

type TaskRow = {
  id: string;
  title: string | null;
  task_type: keyof typeof TASK_TYPE_LABEL;
  priority: keyof typeof TASK_PRIORITY_LABEL;
  due_date: string | null;
  due_time: string | null;
  lead_id: string;
  leads: { first_name: string | null; last_name: string | null } | null;
};

type VisitRow = {
  id: string;
  scheduled_at: string;
  status: string;
  lead_id: string;
  leads: { first_name: string | null; last_name: string | null } | null;
};

type QuoteRow = {
  id: string;
  created_at: string;
  lead_id: string;
  vehicle_brand: string | null;
  vehicle_model: string | null;
  leads: { first_name: string | null; last_name: string | null } | null;
};

const LEAD_BASE_BY_ROLE: Record<string, string> = {
  admin: "/admin/leads",
  manager: "/manager/leads",
  supervisor: "/manager/leads",
  sales: "/sales/leads",
};

/** "¿Qué presupuestos debo enviar?" pide sólo eso, no toda la agenda. */
export function asksForQuotes(question: string): boolean {
  return /\bpresupuest/.test(normalize(question));
}

const HOME_BY_ROLE: Record<string, string> = {
  admin: "/admin/tasks-visits",
  manager: "/manager/tasks-visits",
  supervisor: "/manager/tasks-visits",
  sales: "/sales/tasks-visits",
};

export const misTareas: Tool = {
  name: "misTareas",
  description: "Tareas pendientes y visitas agendadas en los próximos días.",
  async run(question: string, ctx: AssistantContext): Promise<ToolResult> {
    const supabase = await createClient();
    const today = todayIn(ctx.timezone);
    const horizon = addDaysIn(7, ctx.timezone);
    if (asksForQuotes(question)) return quotesToSend(ctx, today, horizon);

    const [tasks, visits] = await Promise.all([
      supabase
        .from("lead_tasks")
        .select(
          "id, title, task_type, priority, due_date, due_time, lead_id, leads(first_name, last_name)",
        )
        .is("completed_at", null)
        .lte("due_date", horizon)
        .order("due_date", { ascending: true })
        .order("due_time", { ascending: true, nullsFirst: true })
        .limit(15),
      supabase
        .from("visits")
        .select("id, scheduled_at, status, lead_id, leads(first_name, last_name)")
        .eq("status", "scheduled")
        .gte("scheduled_at", `${today}T00:00:00`)
        .lte("scheduled_at", `${horizon}T23:59:59`)
        .order("scheduled_at", { ascending: true })
        .limit(10),
    ]);

    const taskRows = (tasks.data ?? []) as unknown as TaskRow[];
    const visitRows = (visits.data ?? []) as unknown as VisitRow[];

    if (taskRows.length === 0 && visitRows.length === 0) {
      return {
        data: "No hay tareas pendientes ni visitas agendadas para los próximos 7 días.",
        links: [{ href: HOME_BY_ROLE[ctx.role] ?? "/", label: "Tareas y Visitas" }],
      };
    }

    const lines: string[] = [];
    if (taskRows.length > 0) {
      lines.push(`Tareas pendientes (${taskRows.length}, hasta 7 días vista):`);
      for (const t of taskRows) {
        const vencida = t.due_date !== null && t.due_date < today;
        const quien = fullName(t.leads?.first_name ?? null, t.leads?.last_name ?? null);
        lines.push(
          `- ${t.due_date ?? "sin fecha"}${t.due_time ? ` ${t.due_time.slice(0, 5)}` : ""}` +
            `${vencida ? " (VENCIDA)" : ""} · ${TASK_TYPE_LABEL[t.task_type]}` +
            ` · prioridad ${TASK_PRIORITY_LABEL[t.priority]}` +
            ` · ${t.title ?? "sin título"} · lead: ${quien}`,
        );
      }
    }
    if (visitRows.length > 0) {
      lines.push("", `Visitas agendadas (${visitRows.length}):`);
      for (const v of visitRows) {
        const quien = fullName(v.leads?.first_name ?? null, v.leads?.last_name ?? null);
        // `scheduled_at` es timestamptz: cortarlo en crudo daba la hora UTC.
        // Una visita de las 10:00 en Buenos Aires se contaba como las 13:00.
        lines.push(`- ${dateTimeIn(v.scheduled_at, ctx.timezone)} · ${quien}`);
      }
    }

    return {
      data: lines.join("\n"),
      links: [{ href: HOME_BY_ROLE[ctx.role] ?? "/", label: "Tareas y Visitas" }],
      note: `${taskRows.length} tareas, ${visitRows.length} visitas`,
    };
  },
};

/**
 * Presupuestos por enviar: las tareas "Enviar presupuesto" abiertas (con o sin
 * fecha, vencidas incluidas) y los presupuestos armados en los últimos 30 días
 * que nunca se marcaron como enviados. Misma RLS que el resto: un vendedor ve
 * los suyos, un gerente los de su equipo.
 */
async function quotesToSend(
  ctx: AssistantContext,
  today: string,
  horizon: string,
): Promise<ToolResult> {
  const supabase = await createClient();
  const since = addDaysIn(-30, ctx.timezone);
  const [tasks, quotes] = await Promise.all([
    supabase
      .from("lead_tasks")
      .select(
        "id, title, task_type, priority, due_date, due_time, lead_id, leads(first_name, last_name)",
      )
      .is("completed_at", null)
      .eq("task_type", "quote_send")
      .or(`due_date.is.null,due_date.lte.${horizon}`)
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(15),
    supabase
      .from("quotes")
      .select("id, created_at, lead_id, vehicle_brand, vehicle_model, leads(first_name, last_name)")
      .is("sent_at", null)
      .gte("created_at", `${since}T00:00:00`)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const taskRows = (tasks.data ?? []) as unknown as TaskRow[];
  const quoteRows = (quotes.data ?? []) as unknown as QuoteRow[];
  const leadBase = LEAD_BASE_BY_ROLE[ctx.role] ?? "/";
  const home = { href: HOME_BY_ROLE[ctx.role] ?? "/", label: "Tareas y Visitas" };

  if (taskRows.length === 0 && quoteRows.length === 0) {
    return {
      data:
        "No hay tareas de \"Enviar presupuesto\" pendientes ni presupuestos " +
        "armados en los últimos 30 días sin marcar como enviados.",
      links: [home],
    };
  }

  const lines: string[] = [];
  if (taskRows.length > 0) {
    lines.push(`Tareas "Enviar presupuesto" pendientes (${taskRows.length}):`);
    for (const t of taskRows) {
      const vencida = t.due_date !== null && t.due_date < today;
      const quien = fullName(t.leads?.first_name ?? null, t.leads?.last_name ?? null);
      lines.push(
        `- ${t.due_date ?? "sin fecha"}${t.due_time ? ` ${t.due_time.slice(0, 5)}` : ""}` +
          `${vencida ? " (VENCIDA)" : t.due_date === today ? " (HOY)" : ""}` +
          ` · prioridad ${TASK_PRIORITY_LABEL[t.priority]} · ${t.title ?? "sin título"} · lead: ${quien}`,
      );
    }
  }
  if (quoteRows.length > 0) {
    lines.push(
      "",
      `Presupuestos armados y sin marcar como enviados, últimos 30 días (${quoteRows.length}):`,
    );
    for (const q of quoteRows) {
      const quien = fullName(q.leads?.first_name ?? null, q.leads?.last_name ?? null);
      const auto = [q.vehicle_brand, q.vehicle_model].filter(Boolean).join(" ") || "sin vehículo";
      lines.push(`- armado el ${q.created_at.slice(0, 10)} · ${auto} · lead: ${quien}`);
    }
  }

  const leadLinks = [...taskRows.map((t) => [t.lead_id, t.leads] as const), ...quoteRows.map((q) => [q.lead_id, q.leads] as const)]
    .filter(([id], i, all) => all.findIndex(([x]) => x === id) === i)
    .slice(0, 4)
    .map(([id, l]) => ({
      href: `${leadBase}/${id}`,
      label: fullName(l?.first_name ?? null, l?.last_name ?? null),
    }));

  return {
    data: lines.join("\n"),
    links: [...leadLinks, home],
    note: `presupuestos: ${taskRows.length} tareas, ${quoteRows.length} sin enviar`,
  };
}
