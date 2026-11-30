import { Car, ChevronRight, MessageSquare, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { isInStock } from "@/lib/finance/calc";
import { loadAccounts, loadCovers, loadPeople, requireFinance } from "@/lib/finance/data";
import { fmtDate, money, unitTitle } from "@/lib/finance/format";
import { STATUS_SHORT } from "@/lib/finance/labels";
import { loadOverview } from "@/lib/finance/overview";
import { fullName } from "@/lib/leads";
import { createClient } from "@/lib/supabase/server";

import { HomeModeSwitch } from "./home-mode-switch";
import { UnitDialog } from "./unit-dialog";
import { UsedOverview } from "./used-overview";

/** Modo del Inicio: el parámetro manda; si no, lo último elegido (cookie). */
export async function resolveHomeMode(
  searchParams: Promise<Record<string, string | string[] | undefined>> | undefined,
): Promise<"general" | "usados"> {
  const sp = searchParams ? await searchParams : {};
  const q = Array.isArray(sp.modo) ? sp.modo[0] : sp.modo;
  if (q === "usados" || q === "general") return q;
  const c = (await cookies()).get("inicio_modo")?.value;
  return c === "usados" ? "usados" : "general";
}

/** Inicio en modo Usados (Admin y Gerente). */
export async function UsedHome({ leadBase }: { leadBase: string }) {
  const ctx = await requireFinance();
  const month = new Date().toISOString().slice(0, 7);
  const [o, people, accounts] = await Promise.all([
    loadOverview(ctx, { condition: "used", from: `${month}-01` }),
    loadPeople(ctx.companyId),
    loadAccounts(ctx.companyId),
  ]);
  const recent = o.units
    .filter(isInStock)
    .sort((a, b) => b.entry_date.localeCompare(a.entry_date))
    .slice(0, 8);
  const covers = await loadCovers(recent.map((u) => u.id));

  // Consultas recientes por unidades del stock (siguen en Inbox y pipeline).
  const supabase = await createClient();
  const { data: consults } = await supabase
    .from("lead_vehicles")
    .select("id, created_at, stock_unit_id, leads(id, first_name, last_name)")
    .not("stock_unit_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(8);
  const unitById = new Map(o.units.map((u) => [u.id, u]));
  const rows = ((consults ?? []) as unknown as {
    id: string;
    created_at: string;
    stock_unit_id: string;
    leads: { id: string; first_name: string | null; last_name: string | null } | null;
  }[]).filter((r) => unitById.has(r.stock_unit_id));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight">Inicio · Usados</h1>
          <p className="border-l-[3px] border-accent pl-3 text-sm text-muted-foreground">
            Stock propio y en consignación, capital invertido, cobros pendientes y cajas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HomeModeSwitch mode="usados" />
          <Button variant="outline" asChild>
            <Link href="/admin/finanzas?tipo=used">Finanzas <ChevronRight className="ml-1 size-4" /></Link>
          </Button>
        </div>
      </header>

      <UsedOverview
        o={o}
        periodLabel="este mes"
        stockHref="/admin/finanzas/stock?tipo=used"
        newUnit={
          ctx.branches.length > 0 ? (
            <UnitDialog
              branches={ctx.branches}
              people={people}
              isAdmin={ctx.isAdmin}
              accounts={accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }))}
              initial={{ condition: "used" }}
              trigger={
                <button type="button" className="flex items-center gap-1 text-left font-medium text-primary hover:underline">
                  <Plus className="size-3.5" /> Nueva unidad
                </button>
              }
            />
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="flex flex-col gap-3 p-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Últimos ingresos</h2>
            <Link href="/admin/finanzas/stock?tipo=used" className="text-sm text-muted-foreground hover:underline">Ver stock</Link>
          </div>
          {recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Sin usados en stock.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {recent.map((u) => (
                <Link key={u.id} href={`/admin/finanzas/stock/${u.id}`} className="group flex flex-col gap-1">
                  <span className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md bg-muted">
                    {covers.get(u.id) ? (
                      <Image src={covers.get(u.id)!} alt="" fill sizes="200px" className="object-cover" unoptimized />
                    ) : (
                      <Car className="size-6 text-muted-foreground" />
                    )}
                  </span>
                  <span className="truncate text-sm font-medium group-hover:underline">{unitTitle(u)}</span>
                  <span className="text-xs text-muted-foreground">
                    {money(u.list_price, u.currency)} · {STATUS_SHORT[u.status]}
                    {u.origin === "consignment" ? " · consig." : ""}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card className="flex flex-col gap-3 p-4">
          <h2 className="flex items-center gap-2 font-semibold"><MessageSquare className="size-4" /> Consultas por unidades</h2>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Cuando un lead consulta por una unidad del stock, vinculala desde su ficha (Consultas → Desde el stock) y aparece acá.
            </p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {rows.map((r) => {
                const u = unitById.get(r.stock_unit_id)!;
                return (
                  <li key={r.id} className="flex flex-col">
                    {r.leads ? (
                      <Link href={`${leadBase}/${r.leads.id}`} className="font-medium hover:underline">
                        {fullName(r.leads.first_name, r.leads.last_name)}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">Lead</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {unitTitle(u)} · {fmtDate(r.created_at)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
