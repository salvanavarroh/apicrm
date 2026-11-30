"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actingManagerId, requireRole } from "@/lib/auth";
import {
  CSV_HEADERS,
  fullName,
  leadInputSchema,
  normalizeEmail,
  normalizePhone,
  type CsvRow,
  type LeadInput,
  type LeadRow,
} from "@/lib/leads";
import {
  appendLeadVehicle,
  companyCountry,
  resolveCompanyE164,
} from "@/lib/lead-reentry";
import { toE164 } from "@/lib/phone";
import { notify } from "@/lib/notifications";
import { maybeAdvanceStatus, type PresaleStatus } from "@/lib/lead-status";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type LeadInsert = Database["public"]["Tables"]["leads"]["Insert"];
type LeadUpdate = Database["public"]["Tables"]["leads"]["Update"];

type Result<T = unknown> =
  | ({ ok: true } & T)
  | { ok: false; message: string };

// ----------------------------------------------------------------------------
// Helpers de revalidación: refrescamos las rutas relevantes según rol.
// ----------------------------------------------------------------------------

function revalidateLeadsPaths() {
  revalidatePath("/admin/leads");
  revalidatePath("/admin/leads/pool");
  revalidatePath("/manager/leads");
  revalidatePath("/data-provider/leads");
  revalidatePath("/data-provider/pool");
  revalidatePath("/sales/leads");
}

// ----------------------------------------------------------------------------
// Buscar duplicado por phone/email dentro de la empresa.
// ----------------------------------------------------------------------------

export type DuplicateInfo = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  status: LeadRow["status"];
  created_at: string;
};

export async function findDuplicateLead(
  phone: string | null,
  email: string | null,
): Promise<DuplicateInfo | null> {
  const profile = await requireRole([
    "admin",
    "manager",
    "supervisor",
    "sales",
    "data_provider",
  ]);
  if (!profile.company_id) return null;

  const supabase = await createClient();
  // Match por teléfono canónico E.164 (colapsa formatos y prefijos del país).
  const e164 = await resolveCompanyE164(supabase, profile.company_id, phone);
  const cleanEmail = normalizeEmail(email);
  if (!e164 && !cleanEmail) return null;

  const filters: string[] = [];
  if (e164) filters.push(`phone_e164.eq.${e164}`);
  if (cleanEmail) filters.push(`email.eq.${cleanEmail}`);

  const { data } = await supabase
    .from("leads")
    .select("id, first_name, last_name, phone, email, status, created_at")
    .eq("company_id", profile.company_id)
    .or(filters.join(","))
    .is("merged_into_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data ?? null;
}

// ----------------------------------------------------------------------------
// Crear lead (manual). Admin / Manager / Provider.
// Si hay duplicado y `mode = "register_submission"`, solo registra submission.
// Si hay duplicado y `mode = "skip_check"`, crea de cualquier forma.
// Default: si hay duplicado retorna info para que el front pregunte.
// ----------------------------------------------------------------------------

type CreateLeadMode = "auto" | "skip_check" | "register_submission";

const createLeadSchema = leadInputSchema;

export async function createLead(
  input: LeadInput,
  options: { mode?: CreateLeadMode } = {},
): Promise<
  Result<{ leadId?: string; submissionId?: string }> & {
    duplicate?: DuplicateInfo;
  }
> {
  const profile = await requireRole([
    "admin",
    "manager",
    "supervisor",
    "sales",
    "data_provider",
  ]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const parsed = createLeadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }

  const mode = options.mode ?? "auto";
  const phone = normalizePhone(parsed.data.phone || null);
  const email = normalizeEmail(parsed.data.email || null);

  const supabase = await createClient();
  const phoneE164 = await resolveCompanyE164(
    supabase,
    profile.company_id,
    parsed.data.phone || null,
  );

  // Chequeo de duplicado (salvo skip_check)
  const duplicate =
    mode === "skip_check" ? null : await findDuplicateLead(phone, email);

  if (mode === "register_submission") {
    if (!duplicate) {
      return { ok: false, message: "No hay lead duplicado para registrar" };
    }
    const { data: submission, error } = await supabase
      .from("lead_submissions")
      .insert({
        lead_id: duplicate.id,
        company_id: profile.company_id,
        submitted_by: profile.id,
        campaign_id: parsed.data.campaign_id || null,
        data_snapshot: sanitizedSnapshot(parsed.data),
      })
      .select("id")
      .single();

    if (error || !submission) {
      return { ok: false, message: error?.message ?? "Error inesperado" };
    }
    // Reingreso: la nueva consulta (auto) se agrega al lead existente, que
    // conserva su vendedor.
    await appendLeadVehicle(supabase, duplicate.id, profile.company_id, {
      vehicle_brand: parsed.data.vehicle_brand || null,
      vehicle_model: parsed.data.vehicle_model || null,
      vehicle_version: parsed.data.vehicle_version || null,
      preferred_color: parsed.data.preferred_color || null,
    });
    revalidateLeadsPaths();
    return { ok: true, submissionId: submission.id };
  }

  if (mode === "auto" && duplicate) {
    return { ok: false, message: "Lead duplicado", duplicate };
  }

  // Insertar lead nuevo
  const insert: LeadInsert = {
    company_id: profile.company_id,
    first_name: parsed.data.first_name || null,
    last_name: parsed.data.last_name || null,
    email,
    phone,
    phone_e164: phoneE164,
    province: parsed.data.province || null,
    city: parsed.data.city || null,
    vehicle_brand: parsed.data.vehicle_brand || null,
    vehicle_model: parsed.data.vehicle_model || null,
    vehicle_version: parsed.data.vehicle_version || null,
    preferred_color: parsed.data.preferred_color || null,
    budget_min:
      parsed.data.budget_min === "" || parsed.data.budget_min === undefined
        ? null
        : Number(parsed.data.budget_min),
    budget_max:
      parsed.data.budget_max === "" || parsed.data.budget_max === undefined
        ? null
        : Number(parsed.data.budget_max),
    has_used_car: parsed.data.has_used_car ?? false,
    used_car_description: parsed.data.used_car_description || null,
    declared_payment_method: parsed.data.declared_payment_method || null,
    campaign_id: parsed.data.campaign_id || null,
    branch_id: parsed.data.branch_id || null,
    product_type_id: parsed.data.product_type_id || null,
    initial_notes: parsed.data.initial_notes || null,
    created_by: profile.id,
    // Un vendedor que carga un lead manual queda asignado a sí mismo.
    assigned_user_id: profile.role === "sales" ? profile.id : null,
    assigned_at: profile.role === "sales" ? new Date().toISOString() : null,
  };

  // Gerente/supervisor: el lead TIENE que caer dentro de una de sus gerencias.
  // No es una preferencia de producto, es lo que exige la RLS: `leads_select_*`
  // sólo deja ver los leads cuyo par sucursal+tipo está en `managements`, y el
  // insert lleva `RETURNING id`, así que Postgres aborta con "new row violates
  // row-level security policy" cuando el par no coincide. Sin este chequeo el
  // cliente veía ese texto crudo al dejar sucursal o tipo en blanco.
  if (profile.role === "manager" || profile.role === "supervisor") {
    const scopeError = await checkManagedScope(
      supabase,
      actingManagerId(profile),
      insert.branch_id ?? null,
      insert.product_type_id ?? null,
    );
    if (scopeError) return { ok: false, message: scopeError };
  }

  const { data: lead, error } = await supabase
    .from("leads")
    .insert(insert)
    .select("id")
    .single();

  if (error || !lead) {
    return { ok: false, message: humanizeLeadError(error?.message) };
  }

  // Registrar submission inicial (snapshot de la carga original).
  await supabase.from("lead_submissions").insert({
    lead_id: lead.id,
    company_id: profile.company_id,
    submitted_by: profile.id,
    campaign_id: parsed.data.campaign_id || null,
    data_snapshot: sanitizedSnapshot(parsed.data),
  });

  // Primera consulta (auto) del lead.
  await appendLeadVehicle(supabase, lead.id, profile.company_id, {
    vehicle_model: parsed.data.vehicle_model || null,
    vehicle_version: parsed.data.vehicle_version || null,
    preferred_color: parsed.data.preferred_color || null,
  });

  // Intento de auto-asignación (no falla si no hay candidatos). No aplica a
  // leads cargados por un vendedor: ya quedan asignados a él mismo.
  if (
    profile.role !== "sales" &&
    insert.branch_id &&
    insert.product_type_id
  ) {
    await supabase.rpc("assign_lead", { p_lead_id: lead.id });
  }

  revalidateLeadsPaths();
  return { ok: true, leadId: lead.id };
}

/**
 * Verifica que el par sucursal+tipo sea una de las gerencias del manager. Si no
 * lo es, devuelve el mensaje a mostrar; si está todo bien, `null`.
 */
async function checkManagedScope(
  supabase: Awaited<ReturnType<typeof createClient>>,
  managerId: string,
  branchId: string | null,
  productTypeId: string | null,
): Promise<string | null> {
  const { data: managements } = await supabase
    .from("managements")
    .select("branch_id, product_type_id")
    .eq("manager_id", managerId);

  if (!managements || managements.length === 0) {
    return "Todavía no tenés ninguna gerencia asignada. Pedile al administrador que te asigne una sucursal y un tipo de producto.";
  }

  if (!branchId || !productTypeId) {
    return "Elegí sucursal y tipo de producto: el lead tiene que quedar dentro de una de tus gerencias, si no no lo podrías ver.";
  }

  const inScope = managements.some(
    (m) => m.branch_id === branchId && m.product_type_id === productTypeId,
  );
  if (!inScope) {
    return "No manejás esa combinación de sucursal y tipo de producto.";
  }
  return null;
}

/**
 * Los errores de RLS de Postgres llegan en inglés y hablando de policies. Es lo
 * último que le sirve leer a un vendedor: se traducen al idioma del problema.
 */
function humanizeLeadError(message: string | undefined): string {
  if (!message) return "Error inesperado";
  if (/row-level security/i.test(message)) {
    return "No podés crear el lead con esa clasificación: tiene que quedar dentro de una sucursal y un tipo de producto que manejés.";
  }
  return message;
}

function sanitizedSnapshot(data: Record<string, unknown>) {
  const snapshot: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === "" || value === undefined || value === null) continue;
    snapshot[key] = value;
  }
  return snapshot as Database["public"]["Tables"]["lead_submissions"]["Insert"]["data_snapshot"];
}

// ----------------------------------------------------------------------------
// Update lead. La RLS filtra por rol (Provider solo sus 'new', Sales sus leads).
// ----------------------------------------------------------------------------

export async function updateLead(
  id: string,
  input: LeadInput,
): Promise<Result<{ id: string }>> {
  const profile = await requireRole([
    "admin",
    "manager",
    "supervisor",
    "sales",
    "data_provider",
  ]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const parsed = leadInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }

  const update: LeadUpdate = {
    first_name: parsed.data.first_name || null,
    last_name: parsed.data.last_name || null,
    email: normalizeEmail(parsed.data.email || null),
    phone: normalizePhone(parsed.data.phone || null),
    province: parsed.data.province || null,
    city: parsed.data.city || null,
    vehicle_brand: parsed.data.vehicle_brand || null,
    vehicle_model: parsed.data.vehicle_model || null,
    vehicle_version: parsed.data.vehicle_version || null,
    preferred_color: parsed.data.preferred_color || null,
    budget_min:
      parsed.data.budget_min === "" || parsed.data.budget_min === undefined
        ? null
        : Number(parsed.data.budget_min),
    budget_max:
      parsed.data.budget_max === "" || parsed.data.budget_max === undefined
        ? null
        : Number(parsed.data.budget_max),
    has_used_car: parsed.data.has_used_car ?? false,
    used_car_description: parsed.data.used_car_description || null,
    declared_payment_method: parsed.data.declared_payment_method || null,
    campaign_id: parsed.data.campaign_id || null,
    branch_id: parsed.data.branch_id || null,
    product_type_id: parsed.data.product_type_id || null,
    initial_notes: parsed.data.initial_notes || null,
  };

  const supabase = await createClient();
  const { error } = await supabase.from("leads").update(update).eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidateLeadsPaths();
  revalidatePath(`/admin/leads/${id}`);
  revalidatePath(`/manager/leads/${id}`);
  revalidatePath(`/data-provider/leads/${id}`);
  return { ok: true, id };
}

// ----------------------------------------------------------------------------
// Clasificar pool: setear branch + product_type. Admin o Provider (su carga).
// ----------------------------------------------------------------------------

const classifySchema = z.object({
  branch_id: z.string().uuid(),
  product_type_id: z.string().uuid(),
});

export async function classifyLead(
  id: string,
  branchId: string,
  productTypeId: string,
): Promise<Result<{ id: string }>> {
  const profile = await requireRole(["admin", "data_provider"]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const parsed = classifySchema.safeParse({
    branch_id: branchId,
    product_type_id: productTypeId,
  });
  if (!parsed.success) {
    return { ok: false, message: "Datos inválidos" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({
      branch_id: parsed.data.branch_id,
      product_type_id: parsed.data.product_type_id,
    })
    .eq("id", id);

  if (error) return { ok: false, message: error.message };

  // Auto-asignar después de clasificar.
  await supabase.rpc("assign_lead", { p_lead_id: id });

  revalidateLeadsPaths();
  return { ok: true, id };
}

// ----------------------------------------------------------------------------
// Bulk insert desde CSV. Admin o Provider. Inserta lo que viene en `rows`
// (ya validado y editado en el front). Defaults aplicables (branch/pt/campaña).
// Devuelve cuántas filas insertó y cuáles fallaron.
// ----------------------------------------------------------------------------

export type BulkInsertResult = {
  ok: true;
  inserted: number;
  failed: number;
  errors: { row: number; message: string }[];
};

export async function bulkInsertLeads(
  rows: CsvRow[],
  defaults: {
    branch_id?: string;
    product_type_id?: string;
    campaign_id?: string;
  } = {},
): Promise<BulkInsertResult | { ok: false; message: string }> {
  const profile = await requireRole(["admin", "manager", "supervisor", "data_provider"]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, message: "No hay filas para importar" };
  }

  const supabase = await createClient();
  const country = await companyCountry(supabase, profile.company_id);
  const inserts: LeadInsert[] = [];
  const errors: { row: number; message: string }[] = [];

  rows.forEach((row, index) => {
    const phone = normalizePhone(row.phone || null);
    const email = normalizeEmail(row.email || null);
    if (!phone && !email) {
      errors.push({ row: index + 1, message: "Falta teléfono o email" });
      return;
    }

    const payment = row.declared_payment_method;
    const validPayment =
      payment && CSV_HEADERS.includes(payment as never)
        ? null
        : (payment as Database["public"]["Enums"]["lead_payment_method"]) ||
          null;

    inserts.push({
      company_id: profile.company_id!,
      first_name: row.first_name || null,
      last_name: row.last_name || null,
      email,
      phone,
      phone_e164: toE164(phone, country),
      city: row.city || null,
      vehicle_model: row.vehicle_model || null,
      vehicle_version: row.vehicle_version || null,
      preferred_color: row.preferred_color || null,
      budget_min: row.budget_min ? Number(row.budget_min) : null,
      budget_max: row.budget_max ? Number(row.budget_max) : null,
      has_used_car:
        row.has_used_car === "true" ||
        row.has_used_car === "1" ||
        row.has_used_car === "sí" ||
        row.has_used_car === "si",
      used_car_description: row.used_car_description || null,
      declared_payment_method: isValidPaymentMethod(payment) ? payment : null,
      initial_notes: row.initial_notes || null,
      branch_id: defaults.branch_id || null,
      product_type_id: defaults.product_type_id || null,
      campaign_id: defaults.campaign_id || null,
      created_by: profile.id,
    });
    void validPayment;
  });

  if (inserts.length === 0) {
    return { ok: true, inserted: 0, failed: errors.length, errors };
  }

  const { data, error } = await supabase
    .from("leads")
    .insert(inserts)
    .select("id");

  if (error) {
    return { ok: false, message: error.message };
  }

  // Submissions iniciales en bulk.
  if (data && data.length > 0) {
    const submissions = data.map((lead, idx) => ({
      lead_id: lead.id,
      company_id: profile.company_id!,
      submitted_by: profile.id,
      campaign_id: defaults.campaign_id || null,
      data_snapshot: rows[idx] as Database["public"]["Tables"]["lead_submissions"]["Insert"]["data_snapshot"],
    }));
    await supabase.from("lead_submissions").insert(submissions);

    // Primera consulta (auto) por cada lead que traiga datos de vehículo.
    const vehicles = data
      .map((lead, idx) => ({ lead, row: rows[idx] }))
      .filter(
        ({ row }) =>
          row.vehicle_model || row.vehicle_version || row.preferred_color,
      )
      .map(({ lead, row }) => ({
        lead_id: lead.id,
        company_id: profile.company_id!,
        vehicle_model: row.vehicle_model || null,
        vehicle_version: row.vehicle_version || null,
        preferred_color: row.preferred_color || null,
      }));
    if (vehicles.length > 0) {
      await supabase.from("lead_vehicles").insert(vehicles);
    }
  }

  revalidateLeadsPaths();
  return {
    ok: true,
    inserted: data?.length ?? 0,
    failed: errors.length,
    errors,
  };
}

function isValidPaymentMethod(
  value: unknown,
): value is Database["public"]["Enums"]["lead_payment_method"] {
  return (
    value === "cash" ||
    value === "financed" ||
    value === "savings_plan" ||
    value === "used_car" ||
    value === "other"
  );
}

// ----------------------------------------------------------------------------
// Archivar / desarchivar leads (dar de baja). Un lead archivado sale de todas
// las vistas normales (kanban, tabla, conteos, asignación) pero no se borra:
// conserva su historial. Admin / Manager / Supervisor.
// ----------------------------------------------------------------------------

export async function setLeadsArchived(
  leadIds: string[],
  archived: boolean,
): Promise<Result<{ updated: number }>> {
  const profile = await requireRole(["admin", "manager", "supervisor"]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }
  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    return { ok: false, message: "No seleccionaste leads" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .in("id", leadIds)
    .select("id");

  if (error) return { ok: false, message: error.message };

  revalidateLeadsPaths();
  for (const id of leadIds) {
    revalidatePath(`/admin/leads/${id}`);
    revalidatePath(`/manager/leads/${id}`);
  }
  return { ok: true, updated: data?.length ?? 0 };
}

// ----------------------------------------------------------------------------
// Delete lead (Admin).
// ----------------------------------------------------------------------------

export async function deleteLead(id: string): Promise<Result<{ id: string }>> {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("leads").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidateLeadsPaths();
  return { ok: true, id };
}

// ----------------------------------------------------------------------------
// Consultas (autos) del lead. Un lead puede tener varias consultas por
// distintos autos. Los presupuestos/ventas siguen a nivel lead.
// ----------------------------------------------------------------------------

const vehicleInputSchema = z.object({
  vehicle_brand: z.string().optional().or(z.literal("")),
  vehicle_model: z.string().optional().or(z.literal("")),
  vehicle_version: z.string().optional().or(z.literal("")),
  preferred_color: z.string().optional().or(z.literal("")),
  notes: z.string().optional().or(z.literal("")),
});

export type LeadVehicleInput = z.input<typeof vehicleInputSchema>;

function revalidateLeadDetail(leadId: string) {
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  revalidatePath(`/sales/leads/${leadId}`);
  revalidatePath(`/data-provider/leads/${leadId}`);
}

export async function addLeadVehicleAction(
  leadId: string,
  input: LeadVehicleInput,
): Promise<Result<{ id: string }>> {
  const profile = await requireRole([
    "admin",
    "manager",
    "supervisor",
    "sales",
    "data_provider",
  ]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const parsed = vehicleInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Datos inválidos" };
  }
  const v = parsed.data;
  if (
    !v.vehicle_brand &&
    !v.vehicle_model &&
    !v.vehicle_version &&
    !v.preferred_color &&
    !v.notes
  ) {
    return { ok: false, message: "Cargá al menos un dato de la consulta" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_vehicles")
    .insert({
      lead_id: leadId,
      company_id: profile.company_id,
      vehicle_brand: v.vehicle_brand || null,
      vehicle_model: v.vehicle_model || null,
      vehicle_version: v.vehicle_version || null,
      preferred_color: v.preferred_color || null,
      notes: v.notes || null,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Error inesperado" };
  }

  revalidateLeadDetail(leadId);
  return { ok: true, id: data.id };
}

export async function deleteLeadVehicleAction(
  vehicleId: string,
  leadId: string,
): Promise<Result<{ id: string }>> {
  await requireRole(["admin", "manager", "supervisor", "sales", "data_provider"]);
  const supabase = await createClient();
  const { error } = await supabase
    .from("lead_vehicles")
    .delete()
    .eq("id", vehicleId);
  if (error) return { ok: false, message: error.message };
  revalidateLeadDetail(leadId);
  return { ok: true, id: vehicleId };
}

// ----------------------------------------------------------------------------
// Reasignar lead (Admin o Manager dentro de su gerencia).
// El nuevo vendedor debe pertenecer a la misma empresa.
// ----------------------------------------------------------------------------

export async function reassignLead(
  leadId: string,
  newAssigneeId: string | null,
): Promise<Result<{ leadId: string }>> {
  const profile = await requireRole(["admin", "manager", "supervisor"]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({
      assigned_user_id: newAssigneeId,
      assigned_at: newAssigneeId ? new Date().toISOString() : null,
    })
    .eq("id", leadId);

  if (error) return { ok: false, message: error.message };

  // Notificar al nuevo vendedor.
  if (newAssigneeId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("first_name, last_name")
      .eq("id", leadId)
      .maybeSingle();
    await notify({
      companyId: profile.company_id,
      userId: newAssigneeId,
      category: "leads",
      type: "lead_assigned",
      title: "Nuevo lead asignado",
      body: lead ? fullName(lead.first_name, lead.last_name) : null,
      link: `/sales/leads/${leadId}`,
      entityType: "lead",
      entityId: leadId,
    });
  }

  revalidateLeadsPaths();
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  return { ok: true, leadId };
}

// Reasignación masiva: varios leads a la vez (Admin o Manager). La RLS filtra
// qué leads puede tocar cada rol.
export async function reassignLeadsBulk(
  leadIds: string[],
  newAssigneeId: string | null,
): Promise<Result<{ updated: number }>> {
  const profile = await requireRole(["admin", "manager", "supervisor"]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }
  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    return { ok: false, message: "No seleccionaste leads" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({
      assigned_user_id: newAssigneeId,
      assigned_at: newAssigneeId ? new Date().toISOString() : null,
    })
    .in("id", leadIds)
    .select("id");

  if (error) return { ok: false, message: error.message };

  // Notificar al nuevo vendedor (una notificación con el total).
  const updated = data?.length ?? 0;
  if (newAssigneeId && updated > 0) {
    await notify({
      companyId: profile.company_id,
      userId: newAssigneeId,
      category: "leads",
      type: "lead_assigned",
      title: updated === 1 ? "Nuevo lead asignado" : `${updated} leads asignados`,
      body: updated === 1 ? undefined : `Se te asignaron ${updated} leads.`,
      link: "/sales/leads",
      entityType: "lead",
    });
  }

  revalidateLeadsPaths();
  return { ok: true, updated };
}

// ----------------------------------------------------------------------------
// Cambio de estado del lead (Sales en su pipeline).
// ----------------------------------------------------------------------------

const STATUS_VALUES = [
  "new",
  "contacted",
  "interested",
  "quoted",
  "evaluating",
  "accepted",
  "rejected",
  "closed",
  "not_interested",
] as const;

export async function updateLeadStatus(
  leadId: string,
  newStatus: (typeof STATUS_VALUES)[number],
): Promise<Result<{ leadId: string }>> {
  const profile = await requireRole(["sales", "admin", "manager", "supervisor"]);
  if (!STATUS_VALUES.includes(newStatus)) {
    return { ok: false, message: "Estado inválido" };
  }
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({ status: newStatus })
    .eq("id", leadId);
  if (error) return { ok: false, message: error.message };

  revalidateLeadsPaths();
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  revalidatePath(`/sales/leads/${leadId}`);
  return { ok: true, leadId };
}

// ----------------------------------------------------------------------------
// Temperatura del lead (scoring manual).
// ----------------------------------------------------------------------------

const TEMPERATURE_VALUES = ["hot", "warm", "cold"] as const;

export async function updateLeadTemperature(
  leadId: string,
  temperature: (typeof TEMPERATURE_VALUES)[number] | null,
): Promise<Result<{ leadId: string }>> {
  const profile = await requireRole(["sales", "admin", "manager", "supervisor"]);
  if (temperature !== null && !TEMPERATURE_VALUES.includes(temperature)) {
    return { ok: false, message: "Temperatura inválida" };
  }
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({
      temperature,
      temperature_set_at: temperature ? new Date().toISOString() : null,
    })
    .eq("id", leadId);
  if (error) return { ok: false, message: error.message };

  revalidateLeadsPaths();
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  revalidatePath(`/sales/leads/${leadId}`);
  return { ok: true, leadId };
}

// ----------------------------------------------------------------------------
// Contacto del lead (teléfono / email).
//
// Existe aparte de `updateLead` porque es lo único que se corrige a diario —el
// número mal tipeado, el mail con un typo— y no tiene sentido abrir el formulario
// completo del lead para eso.
//
// Lo importante: recalcula `phone_e164`. Ese campo es el que usa el inbox para
// atar un WhatsApp entrante a este lead; si se cambia `phone` y no se recalcula,
// el lead queda con el número viejo para la mensajería y los mensajes del cliente
// entran como si fuera otra persona.
// ----------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function updateLeadContact(
  leadId: string,
  input: { phone: string; email: string },
): Promise<Result<{ leadId: string }>> {
  const profile = await requireRole([
    "admin",
    "manager",
    "supervisor",
    "sales",
    "data_provider",
  ]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const rawPhone = (input.phone ?? "").trim();
  const phone = normalizePhone(rawPhone || null);
  const email = normalizeEmail((input.email ?? "").trim() || null);

  // Misma regla que al crear: sin teléfono ni email el lead no es contactable.
  if (!phone && !email) {
    return {
      ok: false,
      message: "Necesitás teléfono o email para poder contactarlo",
    };
  }
  if (email && !EMAIL_RE.test(email)) {
    return { ok: false, message: "Revisá el formato del email" };
  }

  const supabase = await createClient();
  const phoneE164 = await resolveCompanyE164(supabase, profile.company_id, rawPhone || null);

  // Si el dato nuevo ya es de OTRO lead, no se guarda: crear un duplicado a mano
  // es peor que el typo. Para unificarlos está la revisión de duplicados.
  const clash: string[] = [];
  if (phoneE164) clash.push(`phone_e164.eq.${phoneE164}`);
  if (email) clash.push(`email.eq.${email}`);
  if (clash.length > 0) {
    const { data: other } = await supabase
      .from("leads")
      .select("id, first_name, last_name")
      .eq("company_id", profile.company_id)
      .neq("id", leadId)
      .is("merged_into_id", null)
      .or(clash.join(","))
      .limit(1)
      .maybeSingle();
    if (other) {
      const who = fullName(other.first_name, other.last_name) || "otro lead";
      return {
        ok: false,
        message: `Ese teléfono o email ya es de ${who}. Revisalo en Duplicados si son la misma persona.`,
      };
    }
  }

  // Valores previos, para dejar rastro de qué cambió.
  const { data: before } = await supabase
    .from("leads")
    .select("phone, email")
    .eq("id", leadId)
    .maybeSingle();

  const { error } = await supabase
    .from("leads")
    .update({ phone, email, phone_e164: phoneE164 })
    .eq("id", leadId);
  if (error) return { ok: false, message: error.message };

  // Nota automática: cambiar el contacto de un lead es el tipo de edición que
  // después nadie recuerda haber hecho.
  const changes: string[] = [];
  if ((before?.phone ?? null) !== phone) {
    changes.push(`teléfono: ${before?.phone || "—"} → ${phone || "—"}`);
  }
  if ((before?.email ?? null) !== email) {
    changes.push(`email: ${before?.email || "—"} → ${email || "—"}`);
  }
  if (changes.length > 0) {
    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      company_id: profile.company_id,
      author_id: profile.id,
      content: `Contacto actualizado — ${changes.join(" · ")}`,
      activity_type: null,
    });
  }

  revalidateLeadsPaths();
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  revalidatePath(`/sales/leads/${leadId}`);
  revalidatePath(`/data-provider/leads/${leadId}`);
  return { ok: true, leadId };
}

// ----------------------------------------------------------------------------
// Notas del lead.
// ----------------------------------------------------------------------------

const NOTE_ACTIVITY_VALUES = [
  "email_sent",
  "phone_call",
  "whatsapp",
  "meeting_held",
  "quote_sent",
  "other",
] as const;
type NoteActivity = (typeof NOTE_ACTIVITY_VALUES)[number];

// Qué estado dispara cada tipo de actividad registrada (#7).
const ACTIVITY_ADVANCE: Partial<Record<NoteActivity, PresaleStatus>> = {
  phone_call: "contacted",
  whatsapp: "contacted",
  email_sent: "contacted",
  meeting_held: "contacted",
  quote_sent: "quoted",
};

export async function addLeadNote(
  leadId: string,
  content: string,
  activityType?: NoteActivity | null,
): Promise<Result<{ noteId: string }>> {
  const profile = await requireRole([
    "admin",
    "manager",
    "supervisor",
    "sales",
  ]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: "La nota no puede estar vacía" };
  }
  if (trimmed.length > 5000) {
    return { ok: false, message: "Nota demasiado larga" };
  }

  // Validar el activity_type por las dudas (zod-light).
  const safeActivity: NoteActivity | null =
    activityType && NOTE_ACTIVITY_VALUES.includes(activityType)
      ? activityType
      : null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_notes")
    .insert({
      lead_id: leadId,
      company_id: profile.company_id,
      author_id: profile.id,
      content: trimmed,
      activity_type: safeActivity,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Error inesperado" };
  }

  // Transición automática de estado según la actividad registrada (#7).
  const advance = safeActivity ? ACTIVITY_ADVANCE[safeActivity] : undefined;
  if (advance) {
    await maybeAdvanceStatus(supabase, leadId, advance);
  }

  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  revalidatePath(`/sales/leads/${leadId}`);
  return { ok: true, noteId: data.id };
}

// ----------------------------------------------------------------------------
// Tareas del lead.
// ----------------------------------------------------------------------------

const taskInputSchema = z.object({
  task_type: z.enum([
    "call",
    "meeting",
    "quote_send",
    "follow_up",
    "document",
    "other",
  ]),
  description: z.string().optional().or(z.literal("")),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  due_date: z.string().optional().or(z.literal("")), // "YYYY-MM-DD"
  due_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horario inválido")
    .optional()
    .or(z.literal("")), // "HH:MM"
  assigned_to: z.string().uuid().optional().or(z.literal("")),
});

export type TaskInput = z.input<typeof taskInputSchema>;

/**
 * Resuelve a quién se puede asignar la tarea según el rol del usuario.
 * - sales: solo a sí mismo (devuelve self.id si raw es vacío o coincide).
 * - manager: a sí mismo o a un vendor bajo su jerarquía (manager_id = self.id).
 * - admin: a cualquiera de la misma empresa.
 * Devuelve { ok: true, id } o { ok: false, message }.
 */
async function resolveAssignee(
  profile: { id: string; role: string; company_id: string },
  rawAssignedTo: string | undefined,
): Promise<{ ok: true; id: string | null } | { ok: false; message: string }> {
  const requested = rawAssignedTo?.trim() || null;
  if (profile.role === "sales") {
    if (requested && requested !== profile.id) {
      return {
        ok: false,
        message: "Solo podés asignarte tareas a vos mismo",
      };
    }
    return { ok: true, id: profile.id };
  }
  if (!requested) return { ok: true, id: null };
  const supabase = await createClient();
  if (profile.role === "manager") {
    if (requested === profile.id) return { ok: true, id: profile.id };
    const { data } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", requested)
      .eq("manager_id", profile.id)
      .maybeSingle();
    if (!data) {
      return {
        ok: false,
        message: "Ese usuario no está bajo tu gerencia",
      };
    }
    return { ok: true, id: requested };
  }
  // admin
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", requested)
    .eq("company_id", profile.company_id)
    .maybeSingle();
  if (!data) {
    return { ok: false, message: "Ese usuario no es de tu empresa" };
  }
  return { ok: true, id: requested };
}

export async function addLeadTask(
  leadId: string,
  raw: TaskInput,
): Promise<Result<{ taskId: string }>> {
  const profile = await requireRole(["admin", "manager", "supervisor", "sales"]);
  if (!profile.company_id) {
    return { ok: false, message: "No tenés empresa asignada" };
  }

  const parsed = taskInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos inválidos",
    };
  }

  const assignee = await resolveAssignee(
    { id: profile.id, role: profile.role, company_id: profile.company_id },
    parsed.data.assigned_to,
  );
  if (!assignee.ok) return assignee;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_tasks")
    .insert({
      lead_id: leadId,
      company_id: profile.company_id,
      created_by: profile.id,
      task_type: parsed.data.task_type,
      description: parsed.data.description?.trim() || null,
      priority: parsed.data.priority,
      due_date: parsed.data.due_date || null,
      due_time: parsed.data.due_time || null,
      assigned_to: assignee.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, message: error?.message ?? "Error inesperado" };
  }

  revalidateTaskViews(leadId);
  return { ok: true, taskId: data.id };
}

// Revalida las vistas que muestran tareas: detalle del lead, "Tareas y Visitas"
// y los dashboards de inicio (que muestran la agenda del día). Sin esto, al
// completar/crear una tarea el dashboard quedaba con datos viejos (cache).
function revalidateTaskViews(leadId: string) {
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath(`/manager/leads/${leadId}`);
  revalidatePath(`/sales/leads/${leadId}`);
  revalidatePath("/admin/tasks-visits");
  revalidatePath("/manager/tasks-visits");
  revalidatePath("/sales/tasks-visits");
  revalidatePath("/admin");
  revalidatePath("/manager");
  revalidatePath("/sales");
  revalidatePath("/dashboard");
}

export async function toggleLeadTask(
  taskId: string,
  done: boolean,
): Promise<Result<{ taskId: string }>> {
  await requireRole(["admin", "manager", "supervisor", "sales"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_tasks")
    .update({ completed_at: done ? new Date().toISOString() : null })
    .eq("id", taskId)
    .select("lead_id")
    .single();
  if (error) return { ok: false, message: error.message };
  if (data?.lead_id) revalidateTaskViews(data.lead_id);
  return { ok: true, taskId };
}

export async function deleteLeadTask(
  taskId: string,
): Promise<Result<{ taskId: string }>> {
  await requireRole(["admin", "manager", "supervisor", "sales"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_tasks")
    .delete()
    .eq("id", taskId)
    .select("lead_id")
    .single();
  if (error) return { ok: false, message: error.message };
  if (data?.lead_id) revalidateTaskViews(data.lead_id);
  return { ok: true, taskId };
}

// ----------------------------------------------------------------------------
// Toggle auto-assignment en una gerencia (Manager o Admin).
// ----------------------------------------------------------------------------

export async function setAutoAssignment(
  managementId: string,
  enabled: boolean,
): Promise<Result<{ id: string }>> {
  await requireRole(["admin", "manager"]);
  const supabase = await createClient();
  const { error } = await supabase
    .from("managements")
    .update({ auto_assignment_enabled: enabled })
    .eq("id", managementId);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/manager/managements");
  revalidatePath("/admin");
  return { ok: true, id: managementId };
}

// ----------------------------------------------------------------------------
// Consultas ↔ stock: asociar la unidad concreta por la que preguntó el cliente.
// Cualquier rol con acceso al lead. La búsqueda usa `stock_units_brief`, que
// devuelve sólo datos publicables (sin costos) de las unidades en stock.
// ----------------------------------------------------------------------------
export type StockUnitBrief = {
  id: string;
  branch_id: string;
  condition: string;
  status: string;
  brand: string;
  model: string;
  version: string | null;
  year: number | null;
  km: number | null;
  plate: string | null;
  color: string | null;
  internal_code: string | null;
  currency: string;
  list_price: number | null;
};

export async function searchStockUnits(q: string): Promise<StockUnitBrief[]> {
  await requireRole(["admin", "manager", "supervisor", "sales", "data_provider"]);
  const supabase = await createClient();
  const { data } = await supabase.rpc("stock_units_brief", { q: q.trim() || undefined });
  return ((data ?? []) as StockUnitBrief[]).map((u) => ({
    ...u,
    list_price: u.list_price == null ? null : Number(u.list_price),
  }));
}

export async function linkLeadVehicleUnit(
  vehicleId: string,
  leadId: string,
  unitId: string | null,
): Promise<Result<{ id: string }>> {
  await requireRole(["admin", "manager", "supervisor", "sales", "data_provider"]);
  const supabase = await createClient();
  const patch: {
    stock_unit_id: string | null;
    vehicle_brand?: string;
    vehicle_model?: string;
    vehicle_version?: string | null;
  } = { stock_unit_id: unitId };
  if (unitId) {
    const { data: u } = await supabase.rpc("stock_units_brief", { ids: [unitId] });
    const unit = (u as StockUnitBrief[] | null)?.[0];
    if (!unit) return { ok: false, message: "Unidad no encontrada" };
    Object.assign(patch, {
      vehicle_brand: unit.brand,
      vehicle_model: unit.model,
      vehicle_version: unit.version,
    });
  }
  const { error } = await supabase.from("lead_vehicles").update(patch).eq("id", vehicleId).eq("lead_id", leadId);
  if (error) return { ok: false, message: error.message };
  revalidateLeadDetail(leadId);
  revalidatePath("/admin/finanzas", "layout");
  return { ok: true, id: vehicleId };
}

/** Agrega una consulta directamente desde una unidad del stock. */
export async function addLeadVehicleFromUnit(
  leadId: string,
  unitId: string,
): Promise<Result<{ id: string }>> {
  const profile = await requireRole(["admin", "manager", "supervisor", "sales", "data_provider"]);
  if (!profile.company_id) return { ok: false, message: "No tenés empresa asignada" };
  const supabase = await createClient();
  const { data: u } = await supabase.rpc("stock_units_brief", { ids: [unitId] });
  const unit = (u as StockUnitBrief[] | null)?.[0];
  if (!unit) return { ok: false, message: "Unidad no encontrada" };
  const { data, error } = await supabase
    .from("lead_vehicles")
    .insert({
      lead_id: leadId,
      company_id: profile.company_id,
      vehicle_brand: unit.brand,
      vehicle_model: unit.model,
      vehicle_version: unit.version,
      preferred_color: unit.color,
      stock_unit_id: unit.id,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: error?.message ?? "Error inesperado" };
  revalidateLeadDetail(leadId);
  revalidatePath("/admin/finanzas", "layout");
  return { ok: true, id: data.id };
}
