"use server";

// ============================================================================
// Ficha del vehículo: archivos (fotos, documentos, comprobantes), inspección
// de ingreso, defectos/reparaciones y la lista de verificación.
// ============================================================================

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  currency,
  dbMessage,
  firstIssue,
  method,
  optEnum,
  optText,
  optUuid,
  optYmd,
  revalidateFinance,
  ymd,
  type Result,
} from "@/lib/finance/action-utils";
import { requireFinance } from "@/lib/finance/data";
import { RESTRICTED_DOC_TYPES, UNIT_EXPENSE_CATEGORIES } from "@/lib/finance/labels";
import { createClient } from "@/lib/supabase/server";

// ---------------------------------------------------------------- Archivos --
const fileSchema = z.object({
  entity_type: z.enum(["unit", "expense", "movement", "supplier", "loan", "inspection", "defect", "due"]),
  entity_id: z.string().uuid(),
  unit_id: optUuid,
  kind: z.enum(["photo", "document", "receipt"]),
  doc_type: optText,
  title: optText,
  path: z.string().min(10),
  mime_type: optText,
  size_bytes: z.coerce.number().int().nonnegative().optional(),
  restricted: z.boolean().optional(),
});
export type FileInput = z.input<typeof fileSchema>;

/**
 * Registra un archivo ya subido al bucket `finanzas` (el cliente sube directo
 * con su sesión: la policy de storage exige la carpeta de su concesionaria).
 */
export async function addFinFile(input: FileInput): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = fileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const d = parsed.data;
  if (!d.path.startsWith(`${ctx.companyId}/`)) return { ok: false, message: "Ruta inválida" };
  // La cédula y el título son sólo para administradores salvo que se diga otra
  // cosa. Un gerente no puede subir algo que después no vería.
  const restricted = ctx.isAdmin
    ? (d.restricted ?? (RESTRICTED_DOC_TYPES as readonly string[]).includes(d.doc_type ?? ""))
    : false;
  const supabase = await createClient();
  let isCover = false;
  if (d.kind === "photo" && d.unit_id) {
    const { count } = await supabase
      .from("fin_files")
      .select("id", { count: "exact", head: true })
      .eq("unit_id", d.unit_id)
      .eq("is_cover", true);
    isCover = (count ?? 0) === 0;
  }
  const { data, error } = await supabase
    .from("fin_files")
    .insert({
      ...d,
      restricted,
      is_cover: isCover,
      company_id: ctx.companyId,
      created_by: ctx.profile.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    await supabase.storage.from("finanzas").remove([d.path]);
    return { ok: false, message: dbMessage(error) };
  }
  revalidateFinance();
  return { ok: true, id: data.id };
}

export async function deleteFinFile(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { data: f } = await supabase.from("fin_files").select("path, unit_id, is_cover").eq("id", id).single();
  if (!f) return { ok: false, message: "Archivo no encontrado" };
  // Primero el objeto (la policy de storage mira que exista el registro).
  await supabase.storage.from("finanzas").remove([f.path]);
  const { error } = await supabase.from("fin_files").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  if (f.is_cover && f.unit_id) {
    const { data: next } = await supabase
      .from("fin_files")
      .select("id")
      .eq("unit_id", f.unit_id)
      .eq("kind", "photo")
      .order("sort")
      .order("created_at")
      .limit(1);
    if (next?.[0]) await supabase.from("fin_files").update({ is_cover: true }).eq("id", next[0].id);
  }
  revalidateFinance();
  return { ok: true };
}

export async function setCoverPhoto(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { data: f } = await supabase.from("fin_files").select("unit_id, kind").eq("id", id).single();
  if (!f?.unit_id || f.kind !== "photo") return { ok: false, message: "No es una foto de unidad" };
  await supabase.from("fin_files").update({ is_cover: false }).eq("unit_id", f.unit_id).eq("is_cover", true);
  const { error } = await supabase.from("fin_files").update({ is_cover: true }).eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function setFileRestricted(id: string, restricted: boolean): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador cambia quién ve un documento" };
  const supabase = await createClient();
  const { error } = await supabase.from("fin_files").update({ restricted }).eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------------------- Inspección --
/** Abre una inspección en borrador con la lista de verificación vigente. */
export async function startInspection(unitId: string): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const supabase = await createClient();
  await supabase.rpc("fin_checklist_ensure");
  const [{ data: unit }, { data: items }] = await Promise.all([
    supabase.from("stock_units").select("km").eq("id", unitId).single(),
    supabase.from("fin_checklist_items").select("id, label, sort").eq("active", true).order("sort").order("label"),
  ]);
  if (!unit) return { ok: false, message: "Unidad no encontrada" };
  const { data: insp, error } = await supabase
    .from("unit_inspections")
    .insert({
      company_id: ctx.companyId,
      unit_id: unitId,
      inspector_id: ctx.profile.id,
      km: unit.km,
      created_by: ctx.profile.id,
    })
    .select("id")
    .single();
  if (error || !insp) return { ok: false, message: dbMessage(error) };
  if (items?.length) {
    const { error: iErr } = await supabase.from("unit_inspection_items").insert(
      items.map((i) => ({ inspection_id: insp.id, item_id: i.id, label: i.label, sort: i.sort })),
    );
    if (iErr) return { ok: false, message: dbMessage(iErr) };
  }
  revalidateFinance();
  return { ok: true, id: insp.id };
}

const inspectionSchema = z.object({
  inspected_at: ymd,
  inspector_id: optUuid,
  km: z
    .union([z.literal(""), z.null(), z.coerce.number().int().min(0).max(2_000_000)])
    .optional()
    .transform((v) => (v === "" || v == null ? null : Number(v))),
  fuel_level: optEnum(["reserva", "1/4", "1/2", "3/4", "lleno"]),
  general_state: optEnum(["excelente", "bueno", "regular", "malo"]),
  exterior: optText,
  interior: optText,
  mechanical: optText,
  tires: optText,
  notes: optText,
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        state: z.enum(["present", "absent", "na"]).nullable(),
        note: optText,
      }),
    )
    .default([]),
  complete: z.boolean().default(false),
  /** Actualizar el km de la ficha con el de la inspección. */
  update_unit_km: z.boolean().default(true),
});
export type InspectionInput = z.input<typeof inspectionSchema>;

/** Guarda la inspección (en etapas). `complete` la cierra. */
export async function saveInspection(id: string, input: InspectionInput): Promise<Result> {
  await requireFinance();
  const parsed = inspectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const { items, complete, update_unit_km, ...fields } = parsed.data;
  if (complete) {
    const missing = items.filter((i) => !i.state).length;
    if (missing) return { ok: false, message: `Faltan ${missing} ítem(s) de la lista por marcar` };
    if (!fields.general_state) return { ok: false, message: "Indicá el estado general" };
  }
  const supabase = await createClient();
  const { data: insp, error } = await supabase
    .from("unit_inspections")
    .update({
      ...fields,
      ...(complete ? { status: "completed", completed_at: new Date().toISOString() } : {}),
    })
    .eq("id", id)
    .select("unit_id")
    .single();
  if (error || !insp) return { ok: false, message: dbMessage(error) };
  // Una sola escritura para toda la lista (antes era una consulta por ítem).
  if (items.length) {
    const { data: current } = await supabase
      .from("unit_inspection_items")
      .select("id, item_id, label, sort")
      .eq("inspection_id", id);
    const byId = new Map((current ?? []).map((c) => [c.id, c]));
    const rows = items
      .filter((it) => byId.has(it.id))
      .map((it) => ({ ...byId.get(it.id)!, inspection_id: id, state: it.state, note: it.note }));
    const { error: e } = await supabase.from("unit_inspection_items").upsert(rows, { onConflict: "id" });
    if (e) return { ok: false, message: dbMessage(e) };
  }
  if (complete && update_unit_km && fields.km != null) {
    const { data: u } = await supabase.from("stock_units").select("status, km").eq("id", insp.unit_id).single();
    if (u && !["sold", "delivered"].includes(u.status) && u.km !== fields.km) {
      await supabase.from("stock_units").update({ km: fields.km }).eq("id", insp.unit_id);
    }
  }
  revalidateFinance();
  // Completa: volver a la ficha. Lo hace el server (redirect) y no el cliente,
  // porque un router.push después de una acción que revalida la ruta actual
  // puede quedar pisado por ese refresco.
  if (complete) redirect(`/admin/finanzas/stock/${insp.unit_id}?tab=ingreso`);
  return { ok: true };
}

/** Reabrir una inspección completada (queda en la auditoría). */
export async function reopenInspection(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase
    .from("unit_inspections")
    .update({ status: "draft", completed_at: null })
    .eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function deleteInspection(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { data: i } = await supabase.from("unit_inspections").select("status").eq("id", id).single();
  if (!i) return { ok: false, message: "No encontrada" };
  if (i.status === "completed") return { ok: false, message: "Una inspección completa no se borra: reabrila y corregila" };
  const { data: files } = await supabase.from("fin_files").select("id, path").eq("entity_type", "inspection").eq("entity_id", id);
  if (files?.length) {
    await supabase.storage.from("finanzas").remove(files.map((f) => f.path));
    await supabase.from("fin_files").delete().in("id", files.map((f) => f.id));
  }
  const { error } = await supabase.from("unit_inspections").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ---------------------------------------------------------------- Defectos --
const defectSchema = z.object({
  unit_id: z.string().uuid(),
  inspection_id: optUuid,
  area: z.enum(["exterior", "interior", "mecanica", "neumaticos", "documentacion", "otro"]),
  description: z.string().trim().min(1, "Describí el defecto"),
  priority: z.enum(["low", "medium", "high"]),
  repair_needed: z.boolean().default(true),
  responsible_id: optUuid,
  supplier_id: optUuid,
  due_date: optYmd,
  status: z.enum(["open", "in_progress", "done", "discarded"]).default("open"),
});
export type DefectInput = z.input<typeof defectSchema>;

export async function saveDefect(input: DefectInput, id?: string): Promise<Result<{ id: string }>> {
  const ctx = await requireFinance();
  const parsed = defectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const d = parsed.data;
  const row = {
    ...d,
    resolved_at: d.status === "done" || d.status === "discarded" ? new Date().toISOString().slice(0, 10) : null,
  };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("unit_defects").update(row).eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidateFinance();
    return { ok: true, id };
  }
  const { data, error } = await supabase
    .from("unit_defects")
    .insert({ ...row, company_id: ctx.companyId, created_by: ctx.profile.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true, id: data.id };
}

export async function setDefectStatus(
  id: string,
  status: "open" | "in_progress" | "done" | "discarded",
): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase
    .from("unit_defects")
    .update({
      status,
      resolved_at: status === "done" || status === "discarded" ? new Date().toISOString().slice(0, 10) : null,
    })
    .eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

const repairSchema = z.object({
  category: z.enum(UNIT_EXPENSE_CATEGORIES),
  supplier_id: optUuid,
  amount: z.coerce.number().positive("El importe tiene que ser mayor a 0"),
  currency,
  usd_rate: z
    .union([z.literal(""), z.null(), z.coerce.number().positive()])
    .optional()
    .transform((v) => (v === "" || v == null ? null : Number(v))),
  expense_date: ymd,
  due_date: optYmd,
  pay: z
    .object({ account_id: z.string().uuid("Elegí la caja"), method, date: ymd })
    .nullable()
    .optional(),
});

/**
 * Cierra un defecto como reparado y registra lo que costó: un gasto de la
 * unidad (y su pago, si se pagó). Así la reparación suma al costo y al margen
 * una sola vez.
 */
export async function resolveDefectWithExpense(
  defectId: string,
  input: z.input<typeof repairSchema>,
): Promise<Result<{ warning?: string }>> {
  const ctx = await requireFinance();
  const parsed = repairSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data: d } = await supabase
    .from("unit_defects")
    .select("id, unit_id, description, supplier_id")
    .eq("id", defectId)
    .single();
  if (!d) return { ok: false, message: "Defecto no encontrado" };
  const p = parsed.data;
  const { data: e, error } = await supabase
    .from("fin_expenses")
    .insert({
      company_id: ctx.companyId,
      unit_id: d.unit_id,
      kind: "unit",
      category: p.category,
      description: `Reparación: ${d.description}`,
      supplier_id: p.supplier_id ?? d.supplier_id,
      amount: p.amount,
      currency: p.currency,
      usd_rate: p.usd_rate,
      expense_date: p.expense_date,
      due_date: p.due_date ?? null,
      created_by: ctx.profile.id,
    })
    .select("id")
    .single();
  if (error || !e) return { ok: false, message: dbMessage(error) };
  let warning: string | undefined;
  if (p.pay) {
    const { error: mErr } = await supabase.from("fin_movements").insert({
      company_id: ctx.companyId,
      account_id: p.pay.account_id,
      direction: "out",
      amount: p.amount,
      currency: p.currency,
      op_date: p.expense_date,
      cash_date: p.pay.date,
      category: "expense",
      method: p.pay.method,
      concept: `Reparación: ${d.description}`,
      expense_id: e.id,
      created_by: ctx.profile.id,
    });
    if (mErr) warning = `El gasto quedó adeudado: ${dbMessage(mErr)}`;
  }
  await supabase
    .from("unit_defects")
    .update({
      status: "done",
      expense_id: e.id,
      supplier_id: p.supplier_id ?? d.supplier_id,
      resolved_at: p.expense_date,
    })
    .eq("id", defectId);
  revalidateFinance();
  return { ok: true, warning };
}

export async function deleteDefect(id: string): Promise<Result> {
  await requireFinance();
  const supabase = await createClient();
  const { error } = await supabase.from("unit_defects").delete().eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

// ------------------------------------------------- Lista de verificación --
export async function saveChecklistItem(label: string, id?: string): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador edita la lista" };
  if (!label.trim()) return { ok: false, message: "Falta el nombre" };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("fin_checklist_items").update({ label: label.trim() }).eq("id", id);
    if (error) return { ok: false, message: dbMessage(error) };
  } else {
    const { data: last } = await supabase
      .from("fin_checklist_items")
      .select("sort")
      .order("sort", { ascending: false })
      .limit(1);
    const { error } = await supabase
      .from("fin_checklist_items")
      .insert({ company_id: ctx.companyId, label: label.trim(), sort: (last?.[0]?.sort ?? 0) + 10 });
    if (error) return { ok: false, message: dbMessage(error) };
  }
  revalidateFinance();
  return { ok: true };
}

export async function setChecklistItemActive(id: string, active: boolean): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador edita la lista" };
  const supabase = await createClient();
  const { error } = await supabase.from("fin_checklist_items").update({ active }).eq("id", id);
  if (error) return { ok: false, message: dbMessage(error) };
  revalidateFinance();
  return { ok: true };
}

export async function moveChecklistItem(id: string, dir: -1 | 1): Promise<Result> {
  const ctx = await requireFinance();
  if (!ctx.isAdmin) return { ok: false, message: "Sólo un administrador edita la lista" };
  const supabase = await createClient();
  const { data: items } = await supabase.from("fin_checklist_items").select("id, sort").order("sort").order("label");
  const list = items ?? [];
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  for (let k = 0; k < list.length; k++) {
    if (list[k].sort !== (k + 1) * 10) {
      await supabase.from("fin_checklist_items").update({ sort: (k + 1) * 10 }).eq("id", list[k].id);
    }
  }
  revalidateFinance();
  return { ok: true };
}
