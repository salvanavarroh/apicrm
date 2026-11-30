import { Suspense, type ReactNode } from "react";

import { FinanceTabs } from "@/components/finance/finance-nav";
import { requireFinance } from "@/lib/finance/data";

export default async function FinanzasLayout({ children }: { children: ReactNode }) {
  const ctx = await requireFinance();
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Finanzas</h1>
        <p className="text-sm text-muted-foreground">
          Stock de usados y 0km, cajas, cobros y pagos, gastos, créditos y el flujo de la plata.{" "}
          {ctx.isAdmin
            ? "Ves toda la concesionaria."
            : "Ves las sucursales de tus gerencias."}{" "}
          Es información de gestión, no contabilidad: sin IVA ni asientos.
        </p>
      </header>
      <Suspense>
        <FinanceTabs />
      </Suspense>
      {children}
    </div>
  );
}
