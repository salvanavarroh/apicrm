"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type BillingResult =
  | { ok: true }
  | { ok: false; message: string };

export async function markPaymentAsPaid(
  paymentId: string,
): Promise<BillingResult> {
  const profile = await requireRole(["super_admin"]);

  const supabase = await createClient();
  const { error } = await supabase
    .from("subscription_payments")
    .update({
      status: "paid",
      paid_at: new Date().toISOString(),
      marked_paid_by: profile.id,
    })
    .eq("id", paymentId);

  if (error) return { ok: false, message: error.message };

  revalidatePath("/super-admin/billing");
  return { ok: true };
}

export async function toggleCompanyStatus(
  companyId: string,
  next: "active" | "suspended",
): Promise<BillingResult> {
  await requireRole(["super_admin"]);
  const supabase = await createClient();
  const { error } = await supabase
    .from("companies")
    .update({ status: next })
    .eq("id", companyId);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/super-admin/billing");
  revalidatePath("/super-admin/companies");
  return { ok: true };
}

/**
 * Marca la implementación de una concesionaria como cobrada (o la vuelve a
 * pendiente, por si se marcó por error).
 */
export async function setImplementationPaid(
  companyId: string,
  paid: boolean,
): Promise<BillingResult> {
  const profile = await requireRole(["super_admin"]);
  const supabase = await createClient();
  const { error } = await supabase
    .from("companies")
    .update(
      paid
        ? {
            implementation_paid_at: new Date().toISOString(),
            implementation_marked_by: profile.id,
          }
        : { implementation_paid_at: null, implementation_marked_by: null },
    )
    .eq("id", companyId);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/super-admin/billing");
  revalidatePath("/super-admin/companies");
  revalidatePath(`/super-admin/companies/${companyId}`);
  return { ok: true };
}
