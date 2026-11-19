import {
  ChevronLeft,
  MapPin,
  UserPlus,
  PencilLine,
  Plus,
  ShieldCheck,
  Store,
  UserCog,
  Users,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PlanBadge } from "@/components/companies/plan-select";
import { formatUSD } from "@/lib/format";
import { planPriceLabel, planUsersLabel } from "@/lib/plans";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { KpiCard } from "@/components/kpi-card";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";

import {
  BranchDetailCard,
  type BranchUser,
} from "./branch-detail-card";
import { InviteUserDialog } from "@/app/(app)/admin/users/invite-user-dialog";
import { ImpersonateButton } from "@/components/impersonate-button";

import { CreateBranchDialog } from "./create-branch-dialog";
import { EditCompanyAsSuperAdminDialog } from "./edit-company-dialog";
import { UsersDialog, type CompanyUser } from "./users-dialog";

export default async function CompanyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole(["super_admin"]);
  const { id } = await params;

  const supabase = await createClient();
  const adminClient = createAdminClient();

  const [
    companyRes,
    branchesRes,
    profilesRes,
    managementsRes,
    usersList,
    productTypesRes,
  ] = await Promise.all([
      supabase
        .from("companies")
        .select(
          "id, name, legal_name, cuit, phone, address, logo_url, plan, monthly_price, implementation_fee, implementation_paid_at, subscription_starts_at, subscription_ends_at, status, created_at",
        )
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("branches")
        .select("id, name, address, phone, status")
        .eq("company_id", id)
        .order("created_at", { ascending: true }),
      supabase
        .from("profiles")
        .select("id, first_name, last_name, role, status, branch_id")
        .eq("company_id", id)
        .neq("status", "deleted"),
      // Gerentes se vinculan a sucursales vía gerencias (managements), no por
      // profiles.branch_id. Necesario para contar gerentes por sucursal.
      supabase
        .from("managements")
        .select("branch_id, manager_id, product_type_id")
        .eq("company_id", id),
      adminClient.auth.admin.listUsers({ perPage: 1000 }),
      supabase
        .from("product_types")
        .select("id, name")
        .eq("company_id", id)
        .order("name"),
    ]);

  if (!companyRes.data) notFound();
  const company = companyRes.data;
  const branches = branchesRes.data ?? [];
  const profiles = profilesRes.data ?? [];

  const admins = profiles.filter((p) => p.role === "admin");
  const managers = profiles.filter((p) => p.role === "manager");
  const sellers = profiles.filter((p) => p.role === "sales");
  const providers = profiles.filter((p) => p.role === "data_provider");

  const managements = managementsRes.data ?? [];
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  // Gerentes (ids) por sucursal, vía gerencias. Un gerente puede estar en
  // varias sucursales; se cuenta una vez por sucursal.
  const managerIdsByBranch = new Map<string, Set<string>>();
  for (const m of managements) {
    if (!m.branch_id || !m.manager_id) continue;
    if (!managerIdsByBranch.has(m.branch_id)) {
      managerIdsByBranch.set(m.branch_id, new Set());
    }
    managerIdsByBranch.get(m.branch_id)!.add(m.manager_id);
  }

  const emailById = new Map<string, string>();
  for (const u of usersList.data?.users ?? []) {
    if (u.email) emailById.set(u.id, u.email);
  }
  const branchNameById = new Map<string, string>();
  for (const b of branches) branchNameById.set(b.id, b.name);
  const companyUsers: CompanyUser[] = profiles.map((p) => ({
    id: p.id,
    first_name: p.first_name,
    last_name: p.last_name,
    email: emailById.get(p.id) ?? "—",
    role: p.role as CompanyUser["role"],
    status: p.status as CompanyUser["status"],
    branch_name: p.branch_id ? (branchNameById.get(p.branch_id) ?? null) : null,
  }));

  // KPIs comerciales por sucursal. Se cuentan en la base (count exact, head)
  // y no sobre un array: PostgREST corta en 1000 filas.
  // Mismas definiciones que el informe ejecutivo: activos = pipeline pre-venta
  // vivo; ventas = aceptadas; conversión = ventas aceptadas / leads totales.
  const ACTIVE_STATUSES = ["new", "contacted", "interested", "quoted"] as const;
  const branchKpis = new Map(
    await Promise.all(
      branches.map(async (b) => {
        const [total, active, won] = await Promise.all([
          adminClient
            .from("leads")
            .select("id", { count: "exact", head: true })
            .eq("branch_id", b.id),
          adminClient
            .from("leads")
            .select("id", { count: "exact", head: true })
            .eq("branch_id", b.id)
            .in("status", [...ACTIVE_STATUSES]),
          adminClient
            .from("sales")
            .select("id, leads!inner(branch_id)", {
              count: "exact",
              head: true,
            })
            .eq("status", "accepted")
            .eq("leads.branch_id", b.id),
        ]);
        const totalLeads = total.count ?? 0;
        const sales = won.count ?? 0;
        return [
          b.id,
          {
            activeLeads: active.count ?? 0,
            totalLeads,
            sales,
            conversion: totalLeads > 0 ? sales / totalLeads : null,
          },
        ] as const;
      }),
    ),
  );

  // Datos para el alta de usuarios desde el super admin (mismo diálogo que
  // usa el admin de la concesionaria).
  const productTypes = productTypesRes.data ?? [];
  const branchesByManager = new Map<string, Set<string>>();
  const productTypesByManager = new Map<string, Set<string>>();
  for (const m of managements) {
    if (!m.manager_id) continue;
    if (m.branch_id) {
      if (!branchesByManager.has(m.manager_id))
        branchesByManager.set(m.manager_id, new Set());
      branchesByManager.get(m.manager_id)!.add(m.branch_id);
    }
    if (m.product_type_id) {
      if (!productTypesByManager.has(m.manager_id))
        productTypesByManager.set(m.manager_id, new Set());
      productTypesByManager.get(m.manager_id)!.add(m.product_type_id);
    }
  }
  const managersForInvite = managers
    .filter((m) => m.status === "active")
    .map((m) => ({
      id: m.id,
      name: `${m.first_name} ${m.last_name}`.trim() || "Gerente",
      branchIds: [...(branchesByManager.get(m.id) ?? [])],
      productTypeIds: [...(productTypesByManager.get(m.id) ?? [])],
    }));
  const inviteBranches = branches.map((b) => ({ id: b.id, name: b.name }));

  function personName(p: { first_name: string | null; last_name: string | null }) {
    return `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || "(sin nombre)";
  }

  return (
    <div className="flex flex-col gap-6">
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="self-start text-muted-foreground"
      >
        <Link href="/super-admin/companies">
          <ChevronLeft className="size-4" /> Volver a Concesionarias
        </Link>
      </Button>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight">
              {company.name}
            </h1>
            <PlanBadge plan={company.plan} />
            <span className="text-xs text-muted-foreground">
              {planPriceLabel(company.plan)} de lista ·{" "}
              {planUsersLabel(company.plan)}
            </span>
          </div>
          <div className="flex flex-col gap-1 border-l-[3px] border-accent pl-3 text-sm text-muted-foreground">
            <div className="flex flex-col gap-1">
              <strong className="text-foreground">
                {admins.length > 1 ? `Admins (${admins.length}):` : "Admin:"}
              </strong>
              {admins.length === 0 ? (
                <span>Sin admin cargado</span>
              ) : (
                <ul className="flex flex-col gap-1">
                  {admins.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-2">
                      <span className="text-foreground">{personName(a)}</span>
                      <span className="text-xs">
                        {emailById.get(a.id) ?? ""}
                      </span>
                      {a.status === "active" ? (
                        <ImpersonateButton userId={a.id} />
                      ) : (
                        <span className="text-xs text-warning-foreground">
                          {a.status === "pending" ? "Invitación pendiente" : a.status}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {company.address && (
              <p className="flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {company.address}
              </p>
            )}
            <p className="text-xs">
              Implementación:{" "}
              {company.implementation_fee === null ? (
                "sin cargar"
              ) : Number(company.implementation_fee) === 0 ? (
                "bonificada"
              ) : (
                <>
                  {formatUSD(company.implementation_fee)} ·{" "}
                  <span
                    className={
                      company.implementation_paid_at
                        ? "text-success"
                        : "text-warning-foreground"
                    }
                  >
                    {company.implementation_paid_at
                      ? "cobrada"
                      : "pendiente de cobro"}
                  </span>
                </>
              )}
            </p>
            <p className="text-xs">
              Alta:{" "}
              {new Date(company.created_at).toLocaleDateString("es-AR", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <EditCompanyAsSuperAdminDialog
            initial={{
              id: company.id,
              name: company.name,
              legal_name: company.legal_name,
              cuit: company.cuit,
              phone: company.phone,
              address: company.address,
              logo_url: company.logo_url,
              plan: company.plan,
              monthly_price: company.monthly_price
                ? Number(company.monthly_price)
                : null,
              implementation_fee:
                company.implementation_fee !== null
                  ? Number(company.implementation_fee)
                  : null,
              implementation_paid_at: company.implementation_paid_at,
              subscription_starts_at: company.subscription_starts_at,
              subscription_ends_at: company.subscription_ends_at,
              status: company.status,
            }}
            trigger={
              <Button variant="outline" size="icon" aria-label="Editar">
                <PencilLine className="size-4" />
              </Button>
            }
          />
          <UsersDialog
            companyName={company.name}
            users={companyUsers}
            trigger={
              <Button variant="outline">
                <Users className="mr-1 size-4" /> Ver lista de usuarios
              </Button>
            }
          />
          <InviteUserDialog
            companyId={company.id}
            branches={inviteBranches}
            productTypes={productTypes}
            managers={managersForInvite}
            trigger={
              <Button variant="outline">
                <UserPlus className="mr-1 size-4" /> Crear usuario
              </Button>
            }
          />
          <CreateBranchDialog
            companyId={company.id}
            trigger={
              <Button>
                Cargar nueva sucursal
                <Plus className="ml-1 size-4" />
              </Button>
            }
          />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon={Store}
          label="Sucursales"
          value={branches.length}
          caption="Cantidad de sucursales activas"
        />
        <KpiCard
          icon={ShieldCheck}
          label="Admins"
          value={admins.length}
          caption="Cantidad de administradores"
        />
        <KpiCard
          icon={UserCog}
          label="Gerentes"
          value={managers.length}
          caption="Cantidad de gerentes"
        />
        <KpiCard
          icon={Users}
          label="Vendedores"
          value={sellers.length}
          caption="Cantidad de vendedores"
        />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-2xl font-bold">
          Sucursales ({branches.length})
        </h2>

        {branches.length === 0 ? (
          <Card className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <Store className="size-7 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Todavía no hay sucursales cargadas.
            </p>
          </Card>
        ) : (
          branches.map((b) => {
            const branchManagerIds = managerIdsByBranch.get(b.id) ?? new Set();
            const branchSellers = sellers.filter((s) => s.branch_id === b.id);
            const branchProviders = providers.filter(
              (p) => p.branch_id === b.id,
            );

            const users: BranchUser[] = [
              ...[...branchManagerIds]
                .map((mid) => profileById.get(mid))
                .filter((m): m is NonNullable<typeof m> => Boolean(m))
                .map((m) => ({
                  id: m.id,
                  name: `${m.first_name} ${m.last_name}`.trim() || "—",
                  role: "manager" as const,
                  status: m.status,
                })),
              ...branchSellers.map((s) => ({
                id: s.id,
                name: `${s.first_name} ${s.last_name}`.trim() || "—",
                role: "sales" as const,
                status: s.status,
              })),
              ...branchProviders.map((p) => ({
                id: p.id,
                name: `${p.first_name} ${p.last_name}`.trim() || "—",
                role: "data_provider" as const,
                status: p.status,
              })),
            ];

            return (
              <BranchDetailCard
                key={b.id}
                companyId={company.id}
                branch={{
                  id: b.id,
                  name: b.name,
                  address: b.address,
                  phone: b.phone,
                  status: b.status as "active" | "inactive",
                  providers: branchProviders.length,
                  managers: branchManagerIds.size,
                  sellers: branchSellers.length,
                  users,
                  kpis: branchKpis.get(b.id) ?? null,
                }}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
