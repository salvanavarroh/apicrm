import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DefectsPanel } from "@/components/finance/defects-panel";
import { FilesPanel } from "@/components/finance/files-panel";
import { InspectionForm } from "@/components/finance/inspection-form";
import { Card } from "@/components/ui/card";
import {
  loadAccounts,
  loadDefects,
  loadFiles,
  loadInspections,
  loadPeople,
  loadSuppliers,
  loadUnits,
  requireFinance,
} from "@/lib/finance/data";
import { fmtDate, unitTitle } from "@/lib/finance/format";

export default async function InspectionPage({ params }: { params: Promise<{ id: string; inspId: string }> }) {
  const { id, inspId } = await params;
  const ctx = await requireFinance();
  const [units, inspections, people, files, defects, suppliers, accounts] = await Promise.all([
    loadUnits(ctx.companyId, { unitId: id }),
    loadInspections(id),
    loadPeople(ctx.companyId),
    loadFiles({ entityType: "inspection", entityIds: [inspId] }),
    loadDefects(ctx.companyId, { unitId: id }),
    loadSuppliers(ctx.companyId),
    loadAccounts(ctx.companyId),
  ]);
  const u = units[0];
  const insp = inspections.find((i) => i.id === inspId);
  if (!u || !insp) notFound();

  return (
    <div className="flex flex-col gap-4">
      <Link href={`/admin/finanzas/stock/${id}?tab=ingreso`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {unitTitle(u)}
      </Link>
      <div>
        <h2 className="text-xl font-semibold">Inspección de ingreso · {fmtDate(insp.inspected_at)}</h2>
        <p className="text-sm text-muted-foreground">
          {unitTitle(u)}{u.plate ? ` · ${u.plate}` : ""}. Se puede guardar como borrador y completar después.
        </p>
      </div>
      <InspectionForm
        companyId={ctx.companyId}
        people={people}
        itemPhotos={files.filter((f) => f.kind === "photo").map((f) => ({ title: f.title, url: f.url }))}
        data={{ ...insp, items: insp.items.map((i) => ({ id: i.id, label: i.label, state: i.state, note: i.note })) }}
      />
      <Card className="p-4">
        <DefectsPanel
          unitId={id}
          unitCurrency={u.currency}
          inspectionId={insp.id}
          compact
          defects={defects as never}
          people={people}
          suppliers={suppliers}
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, active: a.active }))}
        />
      </Card>
      <Card className="p-4">
        <p className="mb-3 text-sm text-muted-foreground">
          Evidencia de la inspección (las fotos también se ven en la galería de la unidad). Adjuntá la cédula y demás documentos acá o en la pestaña Fotos y documentos.
        </p>
        <FilesPanel companyId={ctx.companyId} entity={{ type: "inspection", id: insp.id }} unitId={id} isAdmin={ctx.isAdmin} files={files} />
      </Card>
    </div>
  );
}
