import { Pencil, Plus } from "lucide-react";
import Link from "next/link";

import { DeleteSupplierButton } from "@/components/finance/row-actions";
import { SupplierDialog } from "@/components/finance/supplier-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CURRENCIES } from "@/lib/finance/calc";
import { loadExpenses, loadSuppliers, requireFinance } from "@/lib/finance/data";
import { money } from "@/lib/finance/format";
import { CATEGORY_LABEL, SUPPLIER_CATEGORIES } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

export default async function ProveedoresPage() {
  const ctx = await requireFinance();
  const [suppliers, expenses] = await Promise.all([
    loadSuppliers(ctx.companyId),
    loadExpenses(ctx.companyId),
  ]);

  // Totales históricos por proveedor y moneda: registrado, pagado y saldo.
  const totals = new Map<string, Record<string, { total: number; paid: number; owed: number }>>();
  for (const e of expenses) {
    if (!e.supplier_id) continue;
    const t = totals.get(e.supplier_id) ?? {};
    const c = (t[e.currency] ??= { total: 0, paid: 0, owed: 0 });
    c.total += e.amount;
    c.paid += Math.min(e.paid_amount, e.amount);
    c.owed += Math.max(0, e.amount - e.paid_amount);
    totals.set(e.supplier_id, t);
  }

  const groups = SUPPLIER_CATEGORIES.map((cat) => ({
    cat,
    items: suppliers.filter((s) => s.category === cat),
  })).filter((g) => g.items.length);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Talleres, chapistas, gestores y demás. Al cargar un gasto se elige el
          proveedor, y acá se ve cuánto se le pagó y cuánto se le debe.
        </p>
        <SupplierDialog trigger={<Button><Plus className="mr-2 size-4" /> Nuevo proveedor</Button>} />
      </div>

      {suppliers.length === 0 ? (
        <p className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          Todavía no hay proveedores cargados.
        </p>
      ) : (
        groups.map(({ cat, items }) => (
          <section key={cat} className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {CATEGORY_LABEL[cat]} <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[10px]">{items.length}</span>
            </h2>
            <div className="overflow-hidden rounded-md border">
              <div className="w-full overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left">Nombre</th>
                      <th className="px-3 py-2 text-left">Contacto</th>
                      <th className="px-3 py-2 text-right">Registrado</th>
                      <th className="px-3 py-2 text-right">Pagado</th>
                      <th className="px-3 py-2 text-right">Saldo</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((s) => {
                      const t = totals.get(s.id) ?? {};
                      const cs = CURRENCIES.filter((c) => t[c]);
                      return (
                        <tr key={s.id} className={cn("border-b bg-card last:border-0", !s.active && "opacity-60")}>
                          <td className="px-3 py-2 font-medium">
                            <Link href={`/admin/finanzas/proveedores/${s.id}`} className="hover:underline">
                              {s.name}
                            </Link>
                            {!s.active && <Badge variant="secondary" className="ml-2">Archivado</Badge>}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {[s.contact_name, s.phone, s.email, s.tax_id && `CUIT ${s.tax_id}`].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                            {cs.length ? cs.map((c) => <div key={c}>{money(t[c].total, c)}</div>) : "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap text-muted-foreground">
                            {cs.length ? cs.map((c) => <div key={c}>{money(t[c].paid, c)}</div>) : "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                            {cs.length
                              ? cs.map((c) => (
                                  <div key={c} className={t[c].owed > 0 ? "font-semibold text-warning-foreground" : "text-muted-foreground"}>
                                    {money(t[c].owed, c)}
                                  </div>
                                ))
                              : "—"}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-1">
                              <SupplierDialog
                                id={s.id}
                                initial={{
                                  name: s.name,
                                  category: s.category as (typeof SUPPLIER_CATEGORIES)[number],
                                  contact_name: s.contact_name ?? "",
                                  phone: s.phone ?? "",
                                  email: s.email ?? "",
                                  address: s.address ?? "",
                                  bank_info: s.bank_info ?? "",
                                  tax_id: s.tax_id ?? "",
                                  notes: s.notes ?? "",
                                  active: s.active,
                                }}
                                trigger={
                                  <Button size="icon" variant="ghost" className="size-7" aria-label="Editar">
                                    <Pencil className="size-3.5" />
                                  </Button>
                                }
                              />
                              <DeleteSupplierButton id={s.id} name={s.name} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ))
      )}
    </div>
  );
}
