import { Plus, Upload } from "lucide-react";
import Link from "next/link";

import { ParamSelect } from "@/components/finance/finance-nav";
import { UnitDialog } from "@/components/finance/unit-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isInStock, unitEconomics } from "@/lib/finance/calc";
import { groupByUnit, loadExpenses, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { money, pct, sp, unitTitle } from "@/lib/finance/format";
import { CONDITION_LABEL, ORIGIN_LABEL, STATUS_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function StockPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireFinance();
  const params = await searchParams;
  const branchId = sp(params.sucursal) || null;
  const estado = sp(params.estado) || "stock";
  const origen = sp(params.origen);
  const tipo = sp(params.tipo);
  const q = sp(params.q).trim().toLowerCase();
  const today = todayAR();

  const [units, expenses] = await Promise.all([
    loadUnits(ctx.companyId, { branchId }),
    loadExpenses(ctx.companyId, { branchId }),
  ]);
  const byUnit = groupByUnit(expenses);

  const rows = units
    .filter((u) => (estado === "stock" ? isInStock(u) : estado === "todas" ? true : u.status === estado))
    .filter((u) => !origen || u.origin === origen)
    .filter((u) => !tipo || u.condition === tipo)
    .filter(
      (u) =>
        !q ||
        [u.brand, u.model, u.version, u.plate, u.consignor_name]
          .filter(Boolean)
          .some((s) => String(s).toLowerCase().includes(q)),
    )
    .map((u) => ({ u, ex: unitEconomics(u, byUnit.get(u.id) ?? [], today) }));

  const branchName = new Map(ctx.branches.map((b) => [b.id, b.name]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form className="flex flex-wrap gap-2" action="/admin/finanzas/stock">
          {ctx.branches.length > 1 && (
            <ParamSelect
              param="sucursal"
              value={branchId ?? ""}
              allLabel="Todas las sucursales"
              options={ctx.branches.map((b) => ({ value: b.id, label: b.name }))}
            />
          )}
          <ParamSelect
            param="estado"
            value={estado}
            options={[
              { value: "stock", label: "En stock" },
              ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })),
              { value: "todas", label: "Todas" },
            ]}
          />
          <ParamSelect
            param="origen"
            value={origen}
            allLabel="Todo origen"
            options={Object.entries(ORIGIN_LABEL).map(([value, label]) => ({ value, label }))}
          />
          <ParamSelect
            param="tipo"
            value={tipo}
            allLabel="0km y usados"
            options={Object.entries(CONDITION_LABEL).map(([value, label]) => ({ value, label }))}
          />
          {Object.entries(params)
            .filter(([k]) => k !== "q")
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={sp(v)} />
            ))}
          <input
            name="q"
            defaultValue={q}
            placeholder="Buscar marca, modelo, patente…"
            className="h-9 w-56 rounded-md border border-input bg-card px-3 text-sm"
          />
        </form>
        <div className="flex gap-2">
          <Button variant="outline" asChild className="bg-card">
            <Link href="/admin/finanzas/stock/importar">
              <Upload className="mr-2 size-4" /> Importar Excel
            </Link>
          </Button>
          {ctx.branches.length > 0 && (
            <UnitDialog
              branches={ctx.branches}
              trigger={
                <Button>
                  <Plus className="mr-2 size-4" /> Nueva unidad
                </Button>
              }
            />
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Unidad</th>
                <th className="px-3 py-2 text-left">Origen</th>
                <th className="px-3 py-2 text-left">Estado</th>
                {ctx.branches.length > 1 && <th className="px-3 py-2 text-left">Sucursal</th>}
                <th className="px-3 py-2 text-right">Días</th>
                <th className="px-3 py-2 text-right">Compra</th>
                <th className="px-3 py-2 text-right">Gastos</th>
                <th className="px-3 py-2 text-right">Lista</th>
                <th className="px-3 py-2 text-right">Margen</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-12 text-center text-muted-foreground">
                    No hay unidades con estos filtros.
                  </td>
                </tr>
              )}
              {rows.map(({ u, ex }) => {
                // En stock, el margen que se ve es el ESPERADO al precio de lista.
                const expected =
                  u.status !== "sold" && u.origin !== "consignment" && u.list_price != null
                    ? u.list_price - ex.cost
                    : null;
                const shown = u.status === "sold" ? ex.margin : expected;
                return (
                  <tr key={u.id} className="border-b bg-card last:border-0 hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <Link href={`/admin/finanzas/stock/${u.id}`} className="font-medium hover:underline">
                        {unitTitle(u)}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {CONDITION_LABEL[u.condition]}
                        {u.plate ? ` · ${u.plate}` : ""}
                        {u.km != null ? ` · ${u.km.toLocaleString("es-AR")} km` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{ORIGIN_LABEL[u.origin]}</td>
                    <td className="px-3 py-2">
                      <Badge variant={u.status === "sold" ? "default" : "secondary"}>{STATUS_LABEL[u.status]}</Badge>
                    </td>
                    {ctx.branches.length > 1 && (
                      <td className="px-3 py-2 text-xs text-muted-foreground">{branchName.get(u.branch_id) ?? "—"}</td>
                    )}
                    <td className="px-3 py-2 text-right font-mono">{ex.daysInStock ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                      {u.origin === "consignment" ? <span className="text-muted-foreground">Consig.</span> : money(u.purchase_price, u.currency)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-muted-foreground">
                      {ex.repairs ? money(ex.repairs, u.currency) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{money(u.list_price, u.currency)}</td>
                    <td
                      className={cn(
                        "px-3 py-2 text-right font-mono whitespace-nowrap",
                        shown == null ? "text-muted-foreground" : shown < 0 ? "text-destructive" : "text-success",
                      )}
                      title={u.status === "sold" ? "Margen real" : "Margen esperado al precio de lista"}
                    >
                      {shown == null ? "—" : money(shown, u.currency)}
                      {u.status === "sold" ? (
                        <div className="text-[10px] text-muted-foreground">{pct(ex.marginPct)}</div>
                      ) : shown != null ? (
                        <div className="text-[10px] text-muted-foreground">esperado</div>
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
        {rows.length} unidad(es). En las que siguen en stock, el margen es el esperado si se vende al precio de lista.
      </p>
    </div>
  );
}
