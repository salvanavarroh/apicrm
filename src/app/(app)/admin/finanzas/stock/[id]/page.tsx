import { ArrowLeft, BadgeDollarSign, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ExpenseDialog } from "@/components/finance/expense-dialog";
import { DeleteUnitButton, ExpenseRowActions } from "@/components/finance/row-actions";
import { SellDialog } from "@/components/finance/sell-dialog";
import { UnitDialog, type UnitFormValues } from "@/components/finance/unit-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { unitEconomics } from "@/lib/finance/calc";
import { loadExpenses, loadSuppliers, loadUnits, requireFinance, todayAR } from "@/lib/finance/data";
import { fmtDate, money, pct, unitTitle } from "@/lib/finance/format";
import { categoryLabel, CONDITION_LABEL, ORIGIN_LABEL, STATUS_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();
  const [units, expenses, suppliers] = await Promise.all([
    loadUnits(ctx.companyId, { unitId: id }),
    loadExpenses(ctx.companyId, { unitId: id }),
    loadSuppliers(ctx.companyId),
  ]);
  const u = units.find((x) => x.id === id);
  if (!u) notFound();

  const ex = unitEconomics(u, expenses, todayAR());
  const consignment = u.origin === "consignment";
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const branch = ctx.branches.find((b) => b.id === u.branch_id);
  const s = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n)));

  const formValues: Partial<UnitFormValues> = {
    branch_id: u.branch_id,
    condition: u.condition,
    origin: u.origin,
    status: u.status,
    brand: u.brand,
    model: u.model,
    version: u.version ?? "",
    year: u.year ? String(u.year) : "",
    km: s(u.km),
    plate: u.plate ?? "",
    color: u.color ?? "",
    notes: u.notes ?? "",
    currency: u.currency,
    entry_date: u.entry_date,
    purchase_price: s(u.purchase_price),
    list_price: s(u.list_price),
    consignor_name: u.consignor_name ?? "",
    consignor_phone: u.consignor_phone ?? "",
    consignor_price: s(u.consignor_price),
    commission_type: u.commission_type ?? "percent",
    commission_value: u.commission_value == null ? "" : String(u.commission_value),
    sold_at: u.sold_at ?? "",
    sale_price: s(u.sale_price),
    paperwork_income: s(u.paperwork_income),
    paperwork_currency: u.paperwork_currency,
  };

  const unitRef = { id: u.id, currency: u.currency, consignment };
  const expected = u.status !== "sold" && !consignment && u.list_price != null ? u.list_price - ex.cost : null;

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/finanzas/stock" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{unitTitle(u)}</h2>
          <p className="text-sm text-muted-foreground">
            {CONDITION_LABEL[u.condition]} · {ORIGIN_LABEL[u.origin]}
            {u.plate ? ` · ${u.plate}` : ""}
            {u.km != null ? ` · ${u.km.toLocaleString("es-AR")} km` : ""}
            {u.color ? ` · ${u.color}` : ""}
            {branch ? ` · ${branch.name}` : ""}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Badge variant={u.status === "sold" ? "default" : "secondary"}>{STATUS_LABEL[u.status]}</Badge>
            <span className="text-xs text-muted-foreground">
              Ingresó el {fmtDate(u.entry_date)}
              {ex.daysInStock != null ? ` · ${ex.daysInStock} días ${u.status === "sold" ? "en stock" : "en stock hasta hoy"}` : ""}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {u.status !== "sold" && u.status !== "returned" && (
            <SellDialog
              unitId={u.id}
              currency={u.currency}
              listPrice={u.list_price}
              trigger={
                <Button>
                  <BadgeDollarSign className="mr-2 size-4" /> Registrar venta
                </Button>
              }
            />
          )}
          <UnitDialog
            id={u.id}
            branches={ctx.branches}
            initial={formValues}
            trigger={
              <Button variant="outline" className="bg-card">
                <Pencil className="mr-2 size-4" /> Editar
              </Button>
            }
          />
          <DeleteUnitButton id={u.id} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {consignment ? (
          <Stat label="Comisión" value={money(ex.commission, u.currency)}
            caption={u.commission_type === "percent" ? `${u.commission_value}% sobre la venta` : "Monto fijo"} />
        ) : (
          <Stat label="Valor de compra" value={money(u.purchase_price, u.currency)} />
        )}
        <Stat label="Reparaciones y otros" value={money(ex.repairs, u.currency)}
          caption={ex.chargedToOwner ? `+ ${money(ex.chargedToOwner, u.currency)} a cargo del dueño` : undefined} />
        <Stat
          label={u.status === "sold" ? "Precio de venta" : "Precio de lista"}
          value={money(u.status === "sold" ? u.sale_price : u.list_price, u.currency)}
          caption={u.status === "sold" ? `Vendida el ${fmtDate(u.sold_at)}` : undefined}
        />
        <Stat
          label={u.status === "sold" ? "Margen" : "Margen esperado"}
          value={money(u.status === "sold" ? ex.margin : expected, u.currency)}
          caption={
            u.status === "sold"
              ? `${pct(ex.marginPct)} ${consignment ? "de la comisión" : "sobre el costo"}`
              : consignment
                ? "Se calcula al vender"
                : `Costo ${money(ex.cost, u.currency)}`
          }
          tone={u.status === "sold" ? ((ex.margin ?? 0) < 0 ? "bad" : "good") : undefined}
        />
      </div>

      {(ex.paperworkIncome != null || ex.paperworkCost > 0) && (
        <Card className="flex flex-wrap gap-6 p-4 text-sm">
          <span className="font-medium">Gestoría</span>
          <span>Cobrado: <b>{money(ex.paperworkIncome, u.paperwork_currency)}</b></span>
          <span>Pagado: <b>{money(ex.paperworkCost, u.paperwork_currency)}</b></span>
          <span>Margen: <b className={(ex.paperworkMargin ?? 0) < 0 ? "text-destructive" : "text-success"}>{money(ex.paperworkMargin, u.paperwork_currency)}</b></span>
        </Card>
      )}

      {ex.missingRate && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          Hay gastos en otra moneda sin cotización: no se suman al margen hasta que la cargues.
        </p>
      )}

      {consignment && (u.consignor_name || u.consignor_price != null) && (
        <Card className="flex flex-wrap gap-6 p-4 text-sm">
          <span className="font-medium">Dueño</span>
          <span>{u.consignor_name ?? "—"}</span>
          {u.consignor_phone && <span>{u.consignor_phone}</span>}
          {u.consignor_price != null && <span>Se le paga: <b>{money(u.consignor_price, u.currency)}</b></span>}
        </Card>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Gastos de la unidad</h3>
          <ExpenseDialog
            unit={unitRef}
            suppliers={suppliers}
            trigger={
              <Button size="sm">
                <Plus className="mr-1 size-4" /> Agregar gasto
              </Button>
            }
          />
        </div>
        <div className="overflow-hidden rounded-md border">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Categoría</th>
                  <th className="px-3 py-2 text-left">Proveedor</th>
                  <th className="px-3 py-2 text-left">Detalle</th>
                  <th className="px-3 py-2 text-right">Importe</th>
                  <th className="px-3 py-2 text-left">Pago</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {expenses.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                      Sin gastos cargados.
                    </td>
                  </tr>
                )}
                {expenses.map((e) => (
                  <tr key={e.id} className="border-b bg-card last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap">{fmtDate(e.expense_date)}</td>
                    <td className="px-3 py-2">
                      {categoryLabel(e.category)}
                      {e.charged_to_owner && <div className="text-[10px] text-muted-foreground">a cargo del dueño</div>}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{e.supplier_id ? supplierName.get(e.supplier_id) : "—"}</td>
                    <td className="px-3 py-2 text-muted-foreground">{e.description ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                      {money(e.amount, e.currency)}
                      {e.currency !== u.currency && (
                        <div className="text-[10px] text-muted-foreground">
                          {e.usd_rate ? `cotiz. ${e.usd_rate.toLocaleString("es-AR")}` : "sin cotización"}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn("text-xs", e.paid_at ? "text-success" : "text-warning-foreground")}>
                        {e.paid_at ? `Pagado ${fmtDate(e.paid_at)}` : `Adeudado${e.due_date ? ` · vence ${fmtDate(e.due_date)}` : ""}`}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <ExpenseRowActions
                        id={e.id}
                        paid={!!e.paid_at}
                        dialog={{
                          unit: unitRef,
                          suppliers,
                          initial: {
                            kind: "unit",
                            category: e.category,
                            description: e.description ?? "",
                            supplier_id: e.supplier_id ?? "",
                            amount: String(Math.round(e.amount)),
                            currency: e.currency,
                            usd_rate: e.usd_rate ? String(Math.round(e.usd_rate)) : "",
                            expense_date: e.expense_date,
                            due_date: e.due_date ?? "",
                            paid: !!e.paid_at,
                            paid_at: e.paid_at ?? "",
                            charged_to_owner: e.charged_to_owner,
                          },
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {u.notes && (
        <Card className="p-4 text-sm">
          <span className="font-medium">Notas: </span>
          <span className="whitespace-pre-wrap text-muted-foreground">{u.notes}</span>
        </Card>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  caption,
  tone,
}: {
  label: string;
  value: string;
  caption?: string;
  tone?: "good" | "bad";
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-2xl font-bold tracking-tight",
          tone === "good" && "text-success",
          tone === "bad" && "text-destructive",
        )}
      >
        {value}
      </span>
      {caption && <span className="text-xs text-muted-foreground">{caption}</span>}
    </Card>
  );
}
