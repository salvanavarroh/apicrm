import { Car, Plus, Upload } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { ParamSelect } from "@/components/finance/finance-nav";
import { UnitDialog } from "@/components/finance/unit-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { expectedMargin, isInStock, isSold, saleCollection, unitEconomics } from "@/lib/finance/calc";
import {
  groupByUnit,
  loadAccounts,
  loadCovers,
  loadDues,
  loadExpenses,
  loadPeople,
  loadUnits,
  requireFinance,
  todayAR,
} from "@/lib/finance/data";
import { money, pct, sp, unitTitle } from "@/lib/finance/format";
import { COLLECTION_LABEL, CONDITION_LABEL, HOLDING_LABEL, ORIGIN_LABEL, STATUS_LABEL, STATUS_SHORT } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function StockPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const branchId = sp(params.sucursal) || null;
  const estado = sp(params.estado) || "stock";
  const tenencia = sp(params.tenencia);
  const origen = sp(params.origen);
  const tipo = sp(params.tipo);
  const resp = sp(params.responsable);
  const q = sp(params.q).trim().toLowerCase();
  const pmin = Number(sp(params.pmin)) || null;
  const pmax = Number(sp(params.pmax)) || null;
  const desde = sp(params.desde);
  const hasta = sp(params.hasta);
  const today = todayAR();

  const [units, expenses, people, accounts] = await Promise.all([
    loadUnits(ctx.companyId, { branchId }),
    loadExpenses(ctx.companyId, { branchId }),
    loadPeople(ctx.companyId),
    loadAccounts(ctx.companyId),
  ]);
  const byUnit = groupByUnit(expenses);

  const filtered = units
    .filter((u) => (estado === "stock" ? isInStock(u) : estado === "todas" ? true : estado === "vendidas" ? isSold(u) : u.status === estado))
    .filter((u) => !tenencia || (tenencia === "consignment" ? u.origin === "consignment" : u.origin !== "consignment"))
    .filter((u) => !origen || u.origin === origen)
    .filter((u) => !tipo || u.condition === tipo)
    .filter((u) => !resp || u.responsible_id === resp)
    .filter((u) => {
      const price = isSold(u) ? u.sale_price : u.list_price;
      if (pmin && (price ?? 0) < pmin) return false;
      if (pmax && (price ?? Infinity) > pmax) return false;
      return true;
    })
    .filter((u) => (!desde || u.entry_date >= desde) && (!hasta || u.entry_date <= hasta))
    .filter(
      (u) =>
        !q ||
        [u.brand, u.model, u.version, u.plate, u.internal_code, u.vin, u.consignor_name, u.buyer_name, String(u.year ?? "")]
          .filter(Boolean)
          .some((s) => String(s).toLowerCase().includes(q)),
    );

  const ids = filtered.map((u) => u.id);
  const [covers, dues] = await Promise.all([loadCovers(ids.slice(0, 600)), loadDues(ctx.companyId, { unitIds: ids.filter((id) => isSold(filtered.find((u) => u.id === id)!)) })]);
  const duesByUnit = groupByUnit(dues);
  const rows = filtered.map((u) => ({ u, ex: unitEconomics(u, byUnit.get(u.id) ?? [], today) }));
  const branchName = new Map(ctx.branches.map((b) => [b.id, b.name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));
  const carry = (k: string) => sp(params[k]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {ctx.branches.length > 1 && (
            <ParamSelect param="sucursal" value={branchId ?? ""} allLabel="Todas las sucursales"
              options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))} />
          )}
          <ParamSelect
            param="estado"
            value={estado}
            options={[
              { value: "stock", label: "En stock" },
              ...(["preparing", "available", "reserved"] as const).map((value) => ({ value, label: STATUS_LABEL[value] })),
              { value: "vendidas", label: "Vendidas y entregadas" },
              ...(["sold", "delivered", "returned", "written_off"] as const).map((value) => ({ value, label: STATUS_LABEL[value] })),
              { value: "todas", label: "Todas" },
            ]}
          />
          <ParamSelect param="tenencia" value={tenencia} allLabel="Propias y consignadas"
            options={[{ value: "own", label: HOLDING_LABEL.own }, { value: "consignment", label: HOLDING_LABEL.consignment }]} />
          <ParamSelect param="origen" value={origen} allLabel="Todo origen"
            options={Object.entries(ORIGIN_LABEL).map(([value, label]) => ({ value, label }))} />
          <ParamSelect param="tipo" value={tipo} allLabel="0km y usados"
            options={Object.entries(CONDITION_LABEL).map(([value, label]) => ({ value, label }))} />
          <ParamSelect param="responsable" value={resp} allLabel="Todo responsable"
            options={people.filter((p) => p.role !== "sales").map((p) => ({ value: p.id, label: p.name }))} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild className="bg-card">
            <Link href="/admin/finanzas/stock/importar">
              <Upload className="mr-2 size-4" /> Importar Excel
            </Link>
          </Button>
          {ctx.branches.length > 0 && (
            <UnitDialog
              branches={ctx.branches}
              people={people}
              isAdmin={ctx.isAdmin}
              accounts={accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }))}
              trigger={<Button><Plus className="mr-2 size-4" /> Nueva unidad</Button>}
            />
          )}
        </div>
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/admin/finanzas/stock">
        {["sucursal", "estado", "tenencia", "origen", "tipo", "responsable"].map((k) =>
          carry(k) ? <input key={k} type="hidden" name={k} value={carry(k)} /> : null,
        )}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Buscar
          <input name="q" defaultValue={q} placeholder="Dominio, marca, modelo, código, VIN…" className="h-9 w-64 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Precio desde
          <input name="pmin" inputMode="numeric" defaultValue={sp(params.pmin)} className="h-9 w-32 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          hasta
          <input name="pmax" inputMode="numeric" defaultValue={sp(params.pmax)} className="h-9 w-32 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Ingreso desde
          <input type="date" name="desde" defaultValue={desde} className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          hasta
          <input type="date" name="hasta" defaultValue={hasta} className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground" />
        </label>
        <Button type="submit" variant="outline" className="bg-card">Filtrar</Button>
        {(q || pmin || pmax || desde || hasta) && (
          <Button asChild variant="ghost">
            <Link href={`/admin/finanzas/stock?${new URLSearchParams(Object.fromEntries(["sucursal", "estado", "tenencia", "origen", "tipo", "responsable"].filter((k) => carry(k)).map((k) => [k, carry(k)])))}`}>Limpiar</Link>
          </Button>
        )}
      </form>

      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Unidad</th>
                <th className="px-3 py-2 text-left">Tenencia</th>
                <th className="px-3 py-2 text-left">Estado</th>
                {ctx.branches.length > 1 && <th className="px-3 py-2 text-left">Sucursal</th>}
                <th className="px-3 py-2 text-right">Días</th>
                <th className="px-3 py-2 text-right">Costo acumulado</th>
                <th className="px-3 py-2 text-right">Precio</th>
                <th className="px-3 py-2 text-right">Margen</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-12 text-center text-muted-foreground">No hay unidades con estos filtros.</td>
                </tr>
              )}
              {rows.map(({ u, ex }) => {
                const sold = isSold(u);
                const expected = expectedMargin(u, ex);
                const shown = sold ? ex.margin : expected;
                const coll = sold ? saleCollection(u, duesByUnit.get(u.id) ?? [], today) : null;
                const cover = covers.get(u.id);
                return (
                  <tr key={u.id} className="border-b bg-card last:border-0 hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <Link href={`/admin/finanzas/stock/${u.id}`} className="flex items-center gap-3">
                        <span className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
                          {cover ? (
                            <Image src={cover} alt="" fill sizes="64px" className="object-cover" unoptimized />
                          ) : (
                            <Car className="size-5 text-muted-foreground" />
                          )}
                        </span>
                        <span>
                          <span className="font-medium hover:underline">{unitTitle(u)}</span>
                          <span className="block text-xs text-muted-foreground">
                            {CONDITION_LABEL[u.condition]}
                            {u.plate ? ` · ${u.plate}` : ""}
                            {u.km != null ? ` · ${u.km.toLocaleString("es-AR")} km` : ""}
                            {u.internal_code ? ` · #${u.internal_code}` : ""}
                            {u.responsible_id ? ` · ${personName.get(u.responsible_id) ?? ""}` : ""}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {u.origin === "consignment" ? HOLDING_LABEL.consignment : HOLDING_LABEL.own}
                      {u.origin === "trade_in" && <div>(toma)</div>}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={sold ? "default" : "secondary"}>{STATUS_SHORT[u.status]}</Badge>
                      {coll && coll.state !== "none" && (
                        <div className={cn("mt-0.5 text-[10px]", coll.state === "overdue" || coll.state === "unplanned" ? "text-destructive" : "text-muted-foreground")}>
                          {COLLECTION_LABEL[coll.state]}
                        </div>
                      )}
                    </td>
                    {ctx.branches.length > 1 && (
                      <td className="px-3 py-2 text-xs text-muted-foreground">{branchName.get(u.branch_id) ?? "—"}</td>
                    )}
                    <td className="px-3 py-2 text-right font-mono">{ex.daysInStock ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                      {u.origin === "consignment" ? (
                        <>
                          {ex.repairs ? money(ex.repairs, u.currency) : "—"}
                          <div className="text-[10px] text-muted-foreground">sólo gastos</div>
                        </>
                      ) : (
                        <>
                          {money(ex.cost, u.currency)}
                          {ex.repairs > 0 && <div className="text-[10px] text-muted-foreground">incl. {money(ex.repairs, u.currency)} gastos</div>}
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                      {money(sold ? u.sale_price : u.list_price, u.currency)}
                      <div className="text-[10px] text-muted-foreground">{sold ? "venta" : "lista"}</div>
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2 text-right font-mono",
                        shown == null ? "text-muted-foreground" : shown < 0 ? "text-destructive" : "text-success",
                      )}
                      title={sold ? "Margen real" : "Margen esperado al precio de lista"}
                    >
                      {shown == null ? "—" : money(shown, u.currency)}
                      {sold ? (
                        <div className="text-[10px] text-muted-foreground">{pct(ex.marginPct)}</div>
                      ) : shown != null ? (
                        <div className="text-[10px] text-muted-foreground">estimado</div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {rows.length} unidad(es). En stock, el margen es el estimado si se vende al precio de lista. El costo acumulado de una propia es compra + gastos directos.
      </p>
    </div>
  );
}
