import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { UnitsImporter } from "@/components/finance/units-importer";
import { requireFinance } from "@/lib/finance/data";

export default async function ImportStockPage() {
  const ctx = await requireFinance();
  return (
    <div className="flex flex-col gap-4">
      <Link href="/admin/finanzas/stock" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock
      </Link>
      <h2 className="text-xl font-semibold">Importar stock desde Excel</h2>
      {ctx.branches.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tenés sucursales asignadas.</p>
      ) : (
        <UnitsImporter branches={ctx.branches} />
      )}
    </div>
  );
}
