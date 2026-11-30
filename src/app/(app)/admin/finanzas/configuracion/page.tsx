import Link from "next/link";

import { RateForm } from "@/components/finance/cash-dialogs";
import { ChecklistEditor, DeleteRateButton } from "@/components/finance/checklist-editor";
import { Card } from "@/components/ui/card";
import { loadChecklist, loadRates, requireFinance } from "@/lib/finance/data";
import { fmtDate } from "@/lib/finance/format";

export default async function ConfiguracionPage() {
  const ctx = await requireFinance();
  const [items, rates] = await Promise.all([loadChecklist(), loadRates(ctx.companyId)]);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="font-semibold">Lista de verificación del ingreso</h2>
          <p className="text-sm text-muted-foreground">
            Lo que se revisa al recibir un auto. Cada ítem se marca presente, ausente o no aplica, con observación y foto.
            {!ctx.isAdmin && " La edita un administrador."}
          </p>
        </div>
        <ChecklistEditor items={items} canEdit={ctx.isAdmin} />
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="font-semibold">Cotizaciones del dólar</h2>
          <p className="text-sm text-muted-foreground">
            Sólo para las vistas equivalentes (ej. el cashflow en una sola moneda). Nunca cambian los importes originales:
            pesos y dólares se guardan y se muestran por separado.
          </p>
        </div>
        <RateForm />
        {rates.length > 0 && (
          <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-md border text-sm">
            {rates.map((r) => (
              <li key={r.id} className="flex items-center justify-between bg-card px-3 py-1.5">
                <span>{fmtDate(r.rate_date)}{r.source ? ` · ${r.source}` : ""}</span>
                <span className="flex items-center gap-2 font-mono">
                  $ {r.usd_rate.toLocaleString("es-AR")}
                  <DeleteRateButton id={r.id} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-2 p-5 lg:col-span-2">
        <h2 className="font-semibold">Cajas</h2>
        <p className="text-sm text-muted-foreground">
          Nombres, responsables, quién las ve, saldos iniciales y cierres se configuran en{" "}
          <Link href="/admin/finanzas/cajas" className="underline">Cajas</Link>
          {ctx.isAdmin ? "." : " (sólo administradores)."} Cuentas bancarias y cajas físicas conviven en la misma vista, cada una con su tipo.
        </p>
      </Card>
    </div>
  );
}
