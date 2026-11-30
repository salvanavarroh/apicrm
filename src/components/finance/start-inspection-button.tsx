"use client";

import { ClipboardCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { startInspection } from "@/app/(app)/admin/finanzas/ficha-actions";
import { Button } from "@/components/ui/button";

export function StartInspectionButton({ unitId, label = "Nueva inspección" }: { unitId: string; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await startInspection(unitId);
          if (!r.ok) return void toast.error(r.message);
          router.push(`/admin/finanzas/stock/${unitId}/inspeccion/${r.id}`);
        })
      }
    >
      <ClipboardCheck className="mr-2 size-4" /> {pending ? "Abriendo…" : label}
    </Button>
  );
}
