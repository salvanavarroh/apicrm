import { ArrowLeft, BadgeDollarSign, ClipboardCheck, HandCoins, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AuditList, type AuditItem } from "@/components/finance/audit-list";
import { DueDialog } from "@/components/finance/cash-dialogs";
import { DefectsPanel } from "@/components/finance/defects-panel";
import { ExpenseDialog } from "@/components/finance/expense-dialog";
import { FilesPanel } from "@/components/finance/files-panel";
import { DepositDialog } from "@/components/finance/pay-dialog";
import { DeleteUnitButton, DueRowActions, ExpenseRowActions } from "@/components/finance/row-actions";
import { SellDialog } from "@/components/finance/sell-dialog";
import { StartInspectionButton } from "@/components/finance/start-inspection-button";
import { UnitDialog, type UnitFormValues } from "@/components/finance/unit-dialog";
import { PayState } from "@/components/finance/pay-state";
import { QuickStatus, UnitStatusActions } from "@/components/finance/unit-status-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  dueBalance,
  dueStatus,
  expectedMargin,
  expenseBalance,
  isInStock,
  isSold,
  saleCollection,
  unitEconomics,
} from "@/lib/finance/calc";
import {
  loadAccounts,
  loadAudit,
  loadDefects,
  loadDues,
  loadExpenses,
  loadFiles,
  loadInspections,
  loadLoans,
  loadMovements,
  loadPeople,
  loadSuppliers,
  loadUnits,
  requireFinance,
  todayAR,
} from "@/lib/finance/data";
import { fmtDate, money, pct, sp, unitTitle } from "@/lib/finance/format";
import {
  categoryLabel,
  COLLECTION_LABEL,
  CONDITION_LABEL,
  DUE_SOURCE_LABEL,
  DUE_STATUS_LABEL,
  FUEL_LABEL,
  GENERAL_STATE_LABEL,
  HOLDING_LABEL,
  METHOD_LABEL,
  MOVEMENT_CATEGORY_LABEL,
  ORIGIN_LABEL,
  PAYMENT_METHOD_LABEL,
  STATUS_LABEL,
} from "@/lib/finance/labels";
import { fullName } from "@/lib/leads";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type SP = Promise<Record<string, string | string[] | undefined>>;

const TABS = [
  { key: "resumen", label: "Resumen" },
  { key: "fotos", label: "Fotos y documentos" },
  { key: "ingreso", label: "Ingreso" },
  { key: "defectos", label: "Defectos" },
  { key: "cobros", label: "Cobros y pagos" },
  { key: "consultas", label: "Consultas" },
  { key: "historial", label: "Historial" },
];

export default async function UnitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const tab = sp((await searchParams).tab) || "resumen";
  const ctx = await requireFinance();
  const today = todayAR();

  const [units, expenses, suppliers, accounts, people, dues] = await Promise.all([
    loadUnits(ctx.companyId, { unitId: id }),
    loadExpenses(ctx.companyId, { unitId: id }),
    loadSuppliers(ctx.companyId),
    loadAccounts(ctx.companyId),
    loadPeople(ctx.companyId),
    loadDues(ctx.companyId, { unitId: id }),
  ]);
  const u = units.find((x) => x.id === id);
  if (!u) notFound();

  const ex = unitEconomics(u, expenses, today);
  const consignment = u.origin === "consignment";
  const sold = isSold(u);
  const inStock = isInStock(u);
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));
  const branch = ctx.branches.find((b) => b.id === u.branch_id);
  const accountOpts = accounts.map((a) => ({ id: a.id, name: a.name, active: a.active, locked_until: a.locked_until }));
  const s = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n)));
  const coll = saleCollection(u, dues, today);
  const deposits = dues.filter((d) => d.source === "deposit").reduce((a, d) => a + d.amount, 0);
  const expected = expectedMargin(u, ex);
  const canEdit = !sold || ctx.isAdmin;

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
    description: u.description ?? "",
    vin: u.vin ?? "",
    engine_number: u.engine_number ?? "",
    internal_code: u.internal_code ?? "",
    location: u.location ?? "",
    fuel: u.fuel ?? "",
    responsible_id: u.responsible_id ?? "",
    currency: u.currency,
    entry_date: u.entry_date,
    purchase_price: s(u.purchase_price),
    purchased_from: u.purchased_from ?? "",
    list_price: s(u.list_price),
    consignor_name: u.consignor_name ?? "",
    consignor_phone: u.consignor_phone ?? "",
    consignor_price: s(u.consignor_price),
    commission_type: u.commission_type ?? "percent",
    commission_value: u.commission_value == null ? "" : String(u.commission_value),
    consignment_terms: u.consignment_terms ?? "",
    consignment_until: u.consignment_until ?? "",
    written_off_reason: u.written_off_reason ?? "",
    sold_at: u.sold_at ?? "",
    sale_price: s(u.sale_price),
    delivered_at: u.delivered_at ?? "",
    paperwork_income: s(u.paperwork_income),
    paperwork_currency: u.paperwork_currency,
    buyer_name: u.buyer_name ?? "",
    buyer_doc: u.buyer_doc ?? "",
    buyer_phone: u.buyer_phone ?? "",
    seller_id: u.seller_id ?? "",
    payment_method: u.payment_method ?? "",
    sale_notes: u.sale_notes ?? "",
    sale_collected_by: u.sale_collected_by,
    consignor_payout_override: s(u.consignor_payout_override),
  };

  // Tomas en stock que pueden entrar como permuta en esta venta.
  const tradeIns = inStock
    ? (await loadUnits(ctx.companyId, {})).filter(
        (x) => x.id !== u.id && x.origin === "trade_in" && isInStock(x),
      )
    : [];

  const unitRef = { id: u.id, currency: u.currency, consignment };
  const expenseDialogBase = { unit: unitRef, suppliers, requireReason: sold };

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/finanzas/stock" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {unitTitle(u)}
            {u.internal_code && <span className="ml-2 text-sm font-normal text-muted-foreground">#{u.internal_code}</span>}
          </h2>
          <p className="text-sm text-muted-foreground">
            {CONDITION_LABEL[u.condition]} · {consignment ? HOLDING_LABEL.consignment : HOLDING_LABEL.own} ({ORIGIN_LABEL[u.origin]})
            {u.plate ? ` · ${u.plate}` : ""}
            {u.km != null ? ` · ${u.km.toLocaleString("es-AR")} km` : ""}
            {branch ? ` · ${branch.name}` : ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant={sold ? "default" : "secondary"}>{STATUS_LABEL[u.status]}</Badge>
            <QuickStatus id={u.id} status={u.status} />
            <span className="text-xs text-muted-foreground">
              desde el {fmtDate(u.status_changed_at)}
              {u.status_changed_by ? ` · ${personName.get(u.status_changed_by) ?? ""}` : ""}
              {ex.daysInStock != null ? ` · ${ex.daysInStock} días en stock` : ""}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {inStock && (
            <SellDialog
              unit={{
                id: u.id,
                currency: u.currency,
                list_price: u.list_price,
                origin: u.origin,
                commission_type: u.commission_type,
                commission_value: u.commission_value,
                deposits,
                buyer_name: u.buyer_name,
                lead_id: u.lead_id,
              }}
              people={people}
              accounts={accountOpts}
              tradeIns={tradeIns.map((t) => ({
                id: t.id,
                label: `${unitTitle(t)}${t.plate ? ` · ${t.plate}` : ""}`,
                value: t.purchase_price,
                currency: t.currency,
              }))}
              defaultSellerId={u.responsible_id ?? undefined}
              trigger={
                <Button>
                  <BadgeDollarSign className="mr-2 size-4" /> Registrar venta
                </Button>
              }
            />
          )}
          {inStock && (
            <DepositDialog
              unitId={u.id}
              currency={u.currency}
              accounts={accountOpts}
              defaultCounterparty={u.buyer_name}
              trigger={
                <Button variant="outline" className="bg-card">
                  <HandCoins className="mr-2 size-4" /> Seña
                </Button>
              }
            />
          )}
          <UnitStatusActions id={u.id} status={u.status} origin={u.origin} isAdmin={ctx.isAdmin} />
          {canEdit && (
            <UnitDialog
              id={u.id}
              branches={ctx.branches}
              people={people}
              accounts={accountOpts}
              isAdmin={ctx.isAdmin}
              initial={formValues}
              trigger={
                <Button variant="outline" className="bg-card">
                  <Pencil className="mr-2 size-4" /> Editar
                </Button>
              }
            />
          )}
          {!sold && <DeleteUnitButton id={u.id} />}
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/finanzas/stock/${u.id}${t.key === "resumen" ? "" : `?tab=${t.key}`}`}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm",
              tab === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "resumen" && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {consignment ? (
              <Stat
                label="Comisión"
                value={money(ex.commission, u.currency)}
                caption={u.commission_type === "percent" ? `${u.commission_value}% sobre la venta` : "Monto fijo"}
              />
            ) : (
              <Stat label={u.origin === "trade_in" ? "Valor de toma" : "Valor de compra"} value={money(u.purchase_price, u.currency)} />
            )}
            <Stat
              label="Gastos directos"
              value={money(ex.repairs, u.currency)}
              caption={ex.chargedToOwner ? `+ ${money(ex.chargedToOwner, u.currency)} a cargo del dueño` : `Costo acumulado ${money(ex.cost, u.currency)}`}
            />
            <Stat
              label={sold ? "Precio de venta" : "Precio de lista"}
              value={money(sold ? u.sale_price : u.list_price, u.currency)}
              caption={sold ? `Vendida el ${fmtDate(u.sold_at)}` : undefined}
            />
            <Stat
              label={sold ? "Margen" : "Margen esperado"}
              value={money(sold ? ex.margin : expected, u.currency)}
              caption={sold ? `${pct(ex.marginPct)} ${consignment ? "de la comisión" : "sobre el costo"}` : "Si se vende al precio de lista"}
              tone={sold ? ((ex.margin ?? 0) < 0 ? "bad" : "good") : undefined}
            />
          </div>

          <Card className="p-4 text-sm">
            <p className="mb-2 font-medium">Cómo se calcula el margen</p>
            {consignment ? (
              <p className="font-mono text-xs">
                comisión {money(ex.commission ?? (u.list_price && u.commission_type === "percent" ? (u.list_price * (u.commission_value ?? 0)) / 100 : null), u.currency)}
                {" − "}gastos que absorbe la agencia {money(ex.repairs, u.currency)}
                {" = "}<b>{money(sold ? ex.margin : expected, u.currency)}</b>
                {ex.chargedToOwner > 0 && <> · los {money(ex.chargedToOwner, u.currency)} a cargo del dueño no restan</>}
              </p>
            ) : (
              <p className="font-mono text-xs">
                {sold ? "venta" : "lista"} {money(sold ? u.sale_price : u.list_price, u.currency)}
                {" − "}compra {money(u.purchase_price, u.currency)}
                {" − "}gastos directos {money(ex.repairs, u.currency)}
                {" = "}<b>{money(sold ? ex.margin : expected, u.currency)}</b>
                {sold && ex.marginPct != null && <> · {pct(ex.marginPct)} sobre el costo ({money(ex.cost, u.currency)})</>}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">La gestoría se mide aparte (cobrado al cliente − pagado al gestor).</p>
          </Card>

          {ex.missingRate && (
            <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              Hay gastos en otra moneda sin cotización: no se suman al margen hasta que la cargues.
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <p className="mb-3 text-sm font-semibold">Ficha</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <Item k="Chasis / VIN" v={u.vin} />
                <Item k="Motor" v={u.engine_number} />
                <Item k="Color" v={u.color} />
                <Item k="Combustible" v={u.fuel ? FUEL_LABEL[u.fuel as keyof typeof FUEL_LABEL] : null} />
                <Item k="Ubicación física" v={u.location} />
                <Item k="Responsable" v={u.responsible_id ? personName.get(u.responsible_id) : null} />
                <Item k="Ingresó" v={fmtDate(u.entry_date)} />
                {u.origin === "purchase" && <Item k="Comprado a" v={u.purchased_from} />}
                {u.status === "written_off" && <Item k="Motivo de baja" v={u.written_off_reason} />}
              </dl>
              {u.description && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{u.description}</p>}
              {u.notes && (
                <p className="mt-3 whitespace-pre-wrap rounded bg-muted/50 p-2 text-xs">
                  <b>Notas internas:</b> {u.notes}
                </p>
              )}
            </Card>

            <div className="flex flex-col gap-4">
              {consignment && (
                <Card className="p-4">
                  <p className="mb-3 text-sm font-semibold">Consignación</p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <Item k="Titular" v={u.consignor_name} />
                    <Item k="Teléfono" v={u.consignor_phone} />
                    <Item k="Pretende" v={u.consignor_price != null ? money(u.consignor_price, u.currency) : null} />
                    <Item k="Vigencia" v={u.consignment_until ? `hasta ${fmtDate(u.consignment_until)}${u.consignment_until < today && inStock ? " (vencida)" : ""}` : null} />
                    {sold && (
                      <>
                        <Item k="Cobra la venta" v={u.sale_collected_by === "owner" ? "El dueño" : "La agencia"} />
                        {u.sale_collected_by === "agency" && <Item k="A liquidarle" v={money(ex.consignorPayout, u.currency)} />}
                      </>
                    )}
                  </dl>
                  {u.consignment_terms && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{u.consignment_terms}</p>}
                </Card>
              )}
              {sold && (
                <Card className="p-4">
                  <p className="mb-3 text-sm font-semibold">Venta</p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <Item k="Comprador" v={[u.buyer_name, u.buyer_doc].filter(Boolean).join(" · ") || null} />
                    <Item k="Teléfono" v={u.buyer_phone} />
                    <Item k="Vendedor" v={u.seller_id ? personName.get(u.seller_id) : null} />
                    <Item k="Forma de pago" v={u.payment_method ? PAYMENT_METHOD_LABEL[u.payment_method] : null} />
                    <Item k="Entrega" v={u.delivered_at ? fmtDate(u.delivered_at) : "Pendiente"} />
                    <Item k="Cobro" v={COLLECTION_LABEL[coll.state]} />
                  </dl>
                  {u.sale_notes && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{u.sale_notes}</p>}
                </Card>
              )}
              {(ex.paperworkIncome != null || ex.paperworkCost > 0) && (
                <Card className="flex flex-wrap gap-6 p-4 text-sm">
                  <span className="font-medium">Gestoría</span>
                  <span>Cobrado: <b>{money(ex.paperworkIncome, u.paperwork_currency)}</b></span>
                  <span>Pagado: <b>{money(ex.paperworkCost, u.paperwork_currency)}</b></span>
                  <span>
                    Margen: <b className={(ex.paperworkMargin ?? 0) < 0 ? "text-destructive" : "text-success"}>{money(ex.paperworkMargin, u.paperwork_currency)}</b>
                  </span>
                </Card>
              )}
            </div>
          </div>

          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Gastos de la unidad</h3>
              <ExpenseDialog
                {...expenseDialogBase}
                accounts={accountOpts}
                trigger={
                  <Button size="sm">
                    <Plus className="mr-1 size-4" /> Agregar gasto
                  </Button>
                }
              />
            </div>
            <ExpensesTable
              expenses={expenses}
              unitCurrency={u.currency}
              supplierName={supplierName}
              personName={personName}
              accounts={accountOpts}
              isAdmin={ctx.isAdmin}
              dialogBase={expenseDialogBase}
            />
          </section>
        </>
      )}

      {tab === "fotos" && (
        <Card className="p-4">
          <FilesPanel
            companyId={ctx.companyId}
            entity={{ type: "unit", id: u.id }}
            unitId={u.id}
            isAdmin={ctx.isAdmin}
            files={await loadFiles({ unitId: u.id })}
          />
        </Card>
      )}

      {tab === "ingreso" && <IngresoTab unitId={u.id} personName={personName} />}

      {tab === "defectos" && (
        <Card className="p-4">
          <DefectsPanel
            unitId={u.id}
            unitCurrency={u.currency}
            defects={(await loadDefects(ctx.companyId, { unitId: u.id })) as never}
            people={people}
            suppliers={suppliers}
            accounts={accountOpts}
          />
        </Card>
      )}

      {tab === "cobros" && (
        <CobrosTab
          unit={u}
          dues={dues}
          today={today}
          accounts={accountOpts}
          isAdmin={ctx.isAdmin}
          branches={ctx.branches}
          companyId={ctx.companyId}
          collection={coll}
          payout={ex.consignorPayout}
        />
      )}

      {tab === "consultas" && <ConsultasTab unitId={u.id} buyerLeadId={u.lead_id} />}

      {tab === "historial" && <HistorialTab unitId={u.id} personName={personName} supplierName={supplierName} />}
    </div>
  );
}

// ------------------------------------------------------------------ Partes --
function ExpensesTable({
  expenses,
  unitCurrency,
  supplierName,
  personName,
  accounts,
  isAdmin,
  dialogBase,
}: {
  expenses: Awaited<ReturnType<typeof loadExpenses>>;
  unitCurrency: string;
  supplierName: Map<string, string>;
  personName: Map<string, string>;
  accounts: { id: string; name: string; active: boolean }[];
  isAdmin: boolean;
  dialogBase: Omit<React.ComponentProps<typeof ExpenseDialog>, "trigger" | "id">;
}) {
  return (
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
                <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Sin gastos cargados.</td>
              </tr>
            )}
            {expenses.map((e) => {
              const bal = expenseBalance(e);
              return (
                <tr key={e.id} id={`e-${e.id}`} className="border-b bg-card last:border-0">
                  <td className="whitespace-nowrap px-3 py-2">{fmtDate(e.expense_date)}</td>
                  <td className="px-3 py-2">
                    {categoryLabel(e.category)}
                    {e.charged_to_owner && <div className="text-[10px] text-muted-foreground">a cargo del dueño</div>}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{e.supplier_id ? supplierName.get(e.supplier_id) : "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {e.description ?? "—"}
                    {e.created_by && <div className="text-[10px]">cargó {personName.get(e.created_by) ?? "—"}</div>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono">
                    {money(e.amount, e.currency)}
                    {e.currency !== unitCurrency && (
                      <div className="text-[10px] text-muted-foreground">{e.usd_rate ? `cotiz. ${e.usd_rate.toLocaleString("es-AR")}` : "sin cotización"}</div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <PayState paid={e.paid_amount} amount={e.amount} currency={e.currency} paidAt={e.paid_at} dueDate={e.due_date} />
                  </td>
                  <td className="px-3 py-2">
                    <ExpenseRowActions
                      id={e.id}
                      balance={bal}
                      currency={e.currency}
                      settledOutside={false}
                      hasPayments={e.paid_amount > 0}
                      isAdmin={isAdmin}
                      accounts={accounts}
                      dialog={{
                        ...dialogBase,
                        paidAmount: e.paid_amount,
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
                          charged_to_owner: e.charged_to_owner,
                        },
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function IngresoTab({ unitId, personName }: { unitId: string; personName: Map<string, string> }) {
  const inspections = await loadInspections(unitId);
  const draft = inspections.find((i) => i.status === "draft");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          El check-in del vehículo: kilometraje, combustible, lista de verificación, estado y fotos. Se completa en etapas.
        </p>
        {draft ? (
          <Button asChild>
            <Link href={`/admin/finanzas/stock/${unitId}/inspeccion/${draft.id}`}>
              <ClipboardCheck className="mr-2 size-4" /> Continuar borrador
            </Link>
          </Button>
        ) : (
          <StartInspectionButton unitId={unitId} label={inspections.length ? "Nueva inspección" : "Hacer inspección de ingreso"} />
        )}
      </div>
      {inspections.length === 0 ? (
        <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">Todavía no se hizo la inspección de ingreso.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {inspections.map((i) => {
            const absent = i.items.filter((x) => x.state === "absent");
            return (
              <Link key={i.id} href={`/admin/finanzas/stock/${unitId}/inspeccion/${i.id}`}>
                <Card className="flex flex-col gap-2 p-4 transition-colors hover:bg-muted/40">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Inspección del {fmtDate(i.inspected_at)}</span>
                    <Badge variant={i.status === "completed" ? "default" : "secondary"}>{i.status === "completed" ? "Completa" : "Borrador"}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[
                      i.inspector_id && personName.get(i.inspector_id),
                      i.km != null && `${i.km.toLocaleString("es-AR")} km`,
                      i.fuel_level && `combustible ${i.fuel_level}`,
                      i.general_state && `estado ${GENERAL_STATE_LABEL[i.general_state as keyof typeof GENERAL_STATE_LABEL].toLowerCase()}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-xs">
                    {i.items.filter((x) => x.state).length}/{i.items.length} ítems revisados
                    {absent.length > 0 && <span className="text-destructive"> · faltan: {absent.map((x) => x.label).join(", ")}</span>}
                  </p>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

async function CobrosTab({
  unit: u,
  dues,
  today,
  accounts,
  isAdmin,
  branches,
  companyId,
  collection,
  payout,
}: {
  unit: Awaited<ReturnType<typeof loadUnits>>[number];
  dues: Awaited<ReturnType<typeof loadDues>>;
  today: string;
  accounts: { id: string; name: string; active: boolean }[];
  isAdmin: boolean;
  branches: { id: string; name: string }[];
  companyId: string;
  collection: ReturnType<typeof saleCollection>;
  payout: number | null;
}) {
  const [movements, loans, allDues] = await Promise.all([
    loadMovements(companyId, { unitId: u.id }),
    loadLoans(companyId, { unitId: u.id }),
    loadDues(companyId, { unitId: u.id, includeCancelled: true }),
  ]);
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const reversed = new Set(movements.map((m) => m.reverses_id).filter(Boolean));
  const receivable = dues.filter((d) => d.direction === "receivable");
  const payable = dues.filter((d) => d.direction === "payable");
  const cancelled = allDues.filter((d) => d.cancelled_at);
  const settledIds = new Set<string>();
  // Lo saldado fuera de caja tiene paid_at sin movimientos.
  const withMov = new Set(movements.map((m) => m.due_id).filter(Boolean));
  for (const d of dues) if (d.paid_at && !withMov.has(d.id)) settledIds.add(d.id);
  const sold = isSold(u);

  const renderDues = (list: typeof dues, title: string, empty: string) => (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="overflow-hidden rounded-md border">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Concepto</th>
                <th className="px-3 py-2 text-left">Vence</th>
                <th className="px-3 py-2 text-right">Importe</th>
                <th className="px-3 py-2 text-right">Saldo</th>
                <th className="px-3 py-2 text-left">Estado</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{empty}</td></tr>
              )}
              {list.map((d) => {
                const st = dueStatus(d, today);
                return (
                  <tr key={d.id} className="border-b bg-card last:border-0">
                    <td className="px-3 py-2">
                      {d.description ?? DUE_SOURCE_LABEL[d.source]}
                      <div className="text-[10px] text-muted-foreground">
                        {DUE_SOURCE_LABEL[d.source]}
                        {d.financed ? " · a crédito" : ""}
                        {d.counterparty ? ` · ${d.counterparty}` : ""}
                        {settledIds.has(d.id) ? " · saldado antes del sistema" : ""}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{fmtDate(d.due_date)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(d.amount, d.currency)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono">{money(dueBalance(d), d.currency)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={st === "overdue" ? "destructive" : st === "paid" ? "default" : "secondary"}>{DUE_STATUS_LABEL[st]}</Badge>
                    </td>
                    <td className="px-3 py-2">
                      <DueRowActions
                        accounts={accounts}
                        isAdmin={isAdmin}
                        due={{
                          id: d.id,
                          direction: d.direction,
                          source: d.source,
                          currency: d.currency,
                          amount: d.amount,
                          balance: dueBalance(d),
                          due_date: d.due_date,
                          description: d.description,
                          counterparty: d.counterparty,
                          paid: withMov.has(d.id) ? d.paid_amount : 0,
                          settledOutside: settledIds.has(d.id),
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );

  return (
    <div className="flex flex-col gap-5">
      {sold && u.sale_collected_by !== "owner" && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Precio" value={money(u.sale_price, u.currency)} />
          <Stat label="Cobrado" value={money(collection.collected, u.currency)} tone="good" />
          <Stat label="Pendiente" value={money(collection.pending, u.currency)} caption={collection.overdue ? `${money(collection.overdue, u.currency)} vencido` : undefined} tone={collection.overdue ? "bad" : undefined} />
          <Stat label="Sin plan de cobro" value={money(collection.unplanned, u.currency)} tone={collection.unplanned ? "bad" : undefined} />
          {u.origin === "consignment" && <Stat label="A liquidar al dueño" value={money(payout, u.currency)} />}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {sold && u.sale_collected_by !== "owner" && (
          <DueDialog
            branches={branches}
            isAdmin={isAdmin}
            unit={{ id: u.id, currency: u.currency, buyer: u.buyer_name }}
            trigger={<Button size="sm" variant="outline"><Plus className="mr-1 size-4" /> Agregar cuota / saldo</Button>}
          />
        )}
      </div>
      {renderDues(receivable, "A cobrar", sold ? "Sin cuentas a cobrar." : "Las señas y el cobro de la venta aparecen acá.")}
      {renderDues(payable, "A pagar", u.origin === "purchase" ? "La compra no genera deuda (sin valor de compra)." : "Sin cuentas a pagar.")}

      {loans.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Créditos de la venta</h3>
          {loans.map((l) => (
            <Link key={l.id} href={`/admin/finanzas/creditos/${l.id}`} className="text-sm hover:underline">
              Crédito a {l.counterparty} · {money(l.principal, l.currency)} · {l.installments_count} cuotas · {l.status === "paid" ? "saldado" : l.status === "cancelled" ? "anulado" : "activo"}
            </Link>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Movimientos de caja de esta unidad</h3>
        <div className="overflow-hidden rounded-md border">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Caja</th>
                  <th className="px-3 py-2 text-left">Concepto</th>
                  <th className="px-3 py-2 text-left">Medio</th>
                  <th className="px-3 py-2 text-right">Entrada</th>
                  <th className="px-3 py-2 text-right">Salida</th>
                </tr>
              </thead>
              <tbody>
                {movements.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Sin movimientos.</td></tr>
                )}
                {movements.map((m) => (
                  <tr key={m.id} className={cn("border-b bg-card last:border-0", (reversed.has(m.id) || m.reverses_id) && "text-muted-foreground line-through decoration-muted-foreground/40")}>
                    <td className="whitespace-nowrap px-3 py-2">{fmtDate(m.cash_date)}</td>
                    <td className="px-3 py-2">{m.account_id ? (accName.get(m.account_id) ?? "—") : "Sin caja (permuta)"}</td>
                    <td className="px-3 py-2">
                      {m.concept ?? MOVEMENT_CATEGORY_LABEL[m.category]}
                      <div className="text-[10px] text-muted-foreground">{MOVEMENT_CATEGORY_LABEL[m.category]}{m.reverses_id ? " · reversa" : ""}</div>
                    </td>
                    <td className="px-3 py-2 text-xs">{METHOD_LABEL[m.method as keyof typeof METHOD_LABEL] ?? m.method}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-success">{m.direction === "in" ? money(m.amount, m.currency) : ""}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-destructive">{m.direction === "out" ? money(m.amount, m.currency) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Para revertir o conciliar un movimiento, andá a <Link href="/admin/finanzas/cajas" className="underline">Cajas</Link>.
        </p>
      </section>

      {cancelled.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {cancelled.length} cuenta(s) anulada(s): {cancelled.map((d) => `${d.description ?? DUE_SOURCE_LABEL[d.source]} (${money(d.amount, d.currency)})`).join(", ")}.
        </p>
      )}
    </div>
  );
}

async function ConsultasTab({ unitId, buyerLeadId }: { unitId: string; buyerLeadId: string | null }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("lead_vehicles")
    .select("id, created_at, lead_id, leads(id, first_name, last_name, status, phone)")
    .eq("stock_unit_id", unitId)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as {
    id: string;
    created_at: string;
    lead_id: string;
    leads: { id: string; first_name: string | null; last_name: string | null; status: string; phone: string | null } | null;
  }[];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Leads que consultaron por esta unidad (desde la ficha del lead: Consultas → “Desde el stock”). Siguen en el Inbox y el pipeline de siempre.
      </p>
      {buyerLeadId && (
        <Link href={`/admin/leads/${buyerLeadId}`} className="text-sm font-medium hover:underline">Ver lead del comprador →</Link>
      )}
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">Ningún lead vinculado todavía.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between bg-card px-3 py-2 text-sm">
              {r.leads ? (
                <Link href={`/admin/leads/${r.leads.id}`} className="font-medium hover:underline">
                  {fullName(r.leads.first_name, r.leads.last_name)}
                </Link>
              ) : (
                <span className="text-muted-foreground">Lead de otro equipo</span>
              )}
              <span className="text-xs text-muted-foreground">
                {r.leads?.phone ? `${r.leads.phone} · ` : ""}consultó el {fmtDate(r.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function HistorialTab({
  unitId,
  personName,
  supplierName,
}: {
  unitId: string;
  personName: Map<string, string>;
  supplierName: Map<string, string>;
}) {
  const audit = await loadAudit({ unitId, limit: 500 });
  const items: AuditItem[] = audit.map((a) => {
    const ch = (a.changes ?? {}) as Record<string, unknown>;
    // En altas y bajas, `changes` es la fila: armar un resumen legible.
    let subject: string | null = null;
    if (a.action !== "update") {
      const str = (k: string) => (typeof ch[k] === "string" ? (ch[k] as string) : null);
      const amount = ch.amount != null ? money(Number(ch.amount), str("currency") ?? "ARS") : null;
      const label =
        a.table_name === "fin_movements"
          ? `${ch.direction === "in" ? "entrada" : "salida"} · ${str("concept") ?? ""}`
          : a.table_name === "fin_expenses"
            ? `${categoryLabel(str("category") ?? "")}${str("description") ? ` · ${str("description")}` : ""}`
            : a.table_name === "fin_dues" || a.table_name === "fin_loans"
              ? (str("description") ?? str("counterparty"))
              : a.table_name === "fin_files"
                ? (str("title") ?? (ch.kind === "photo" ? "foto" : "documento"))
                : a.table_name === "unit_defects"
                  ? str("description")
                  : a.table_name === "fin_suppliers"
                    ? str("name")
                    : null;
      subject = [label, amount].filter(Boolean).join(" · ") || null;
    }
    return {
      id: a.id,
      table_name: a.table_name,
      action: a.action,
      changes:
        a.action === "update"
          ? Object.fromEntries(
              Object.entries(ch).map(([k, v]) =>
                k === "supplier_id" && Array.isArray(v)
                  ? [k, v.map((x) => (typeof x === "string" ? (supplierName.get(x) ?? x) : x))]
                  : k.endsWith("_id") && Array.isArray(v) && k !== "supplier_id"
                    ? [k, v.map((x) => (typeof x === "string" ? (personName.get(x) ?? "(otro)") : x))]
                    : [k, v],
              ),
            )
          : null,
      reason: a.reason,
      actor: a.actor_id ? (personName.get(a.actor_id) ?? "Usuario") : null,
      created_at: a.created_at,
      subject,
    };
  });
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Todo cambio de la ficha, sus gastos, fotos, documentos, inspecciones y movimientos de plata, con el valor anterior y el nuevo.
      </p>
      <AuditList items={items} />
    </div>
  );
}

function Item({ k, v }: { k: string; v: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 truncate">{v || "—"}</dd>
    </>
  );
}

function Stat({ label, value, caption, tone }: { label: string; value: string; caption?: string; tone?: "good" | "bad" }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className={cn("text-2xl font-bold tracking-tight", tone === "good" && "text-success", tone === "bad" && "text-destructive")}>{value}</span>
      {caption && <span className="text-xs text-muted-foreground">{caption}</span>}
    </Card>
  );
}
