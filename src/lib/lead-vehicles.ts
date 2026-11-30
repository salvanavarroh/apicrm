import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { StockUnitBrief } from "@/app/(app)/admin/leads/actions";
import type { LeadVehicleItem } from "@/components/leads/lead-vehicles-section";
import type { Database } from "@/types/database";

/** Consultas de un lead + datos públicos de las unidades de stock vinculadas. */
export async function loadLeadVehicles(
  supabase: SupabaseClient<Database>,
  leadId: string,
): Promise<{ vehicles: LeadVehicleItem[]; units: StockUnitBrief[] }> {
  const { data } = await supabase
    .from("lead_vehicles")
    .select("id, vehicle_brand, vehicle_model, vehicle_version, preferred_color, notes, created_at, stock_unit_id")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: true });
  const vehicles = (data ?? []) as LeadVehicleItem[];
  const ids = [...new Set(vehicles.map((v) => v.stock_unit_id).filter((x): x is string => !!x))];
  if (!ids.length) return { vehicles, units: [] };
  const { data: u } = await supabase.rpc("stock_units_brief", { ids });
  const units = ((u ?? []) as StockUnitBrief[]).map((x) => ({
    ...x,
    list_price: x.list_price == null ? null : Number(x.list_price),
  }));
  return { vehicles, units };
}
