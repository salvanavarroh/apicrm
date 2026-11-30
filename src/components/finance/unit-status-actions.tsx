"use client";

import { Archive, ArchiveRestore, PackageCheck, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { closeUnit, deliverUnit, reopenUnit, setUnitStatus } from "@/app/(app)/admin/finanzas/actions";
import { unregisterSale } from "@/app/(app)/admin/finanzas/money-actions";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { STATUS_SHORT } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

import { Field, ReasonDialog, SimpleSelect, todayYmd } from "./fields";

type Status = "preparing" | "available" | "reserved" | "sold" | "delivered" | "returned" | "written_off";

/** Cambio rápido entre los estados de stock. */
export function QuickStatus({ id, status }: { id: string; status: Status }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!["preparing", "available", "reserved"].includes(status)) return null;
  return (
    <div className="flex rounded-md border bg-card p-0.5 text-xs">
      {(["preparing", "available", "reserved"] as const).map((s) => (
        <button
          key={s}
          type="button"
          disabled={pending || s === status}
          onClick={() =>
            start(async () => {
              const r = await setUnitStatus(id, s);
              if (!r.ok) return void toast.error(r.message);
              toast.success(`Ahora: ${STATUS_SHORT[s]}`);
              router.refresh();
            })
          }
          className={cn(
            "rounded px-2 py-1",
            s === status ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {STATUS_SHORT[s]}
        </button>
      ))}
    </div>
  );
}

export function UnitStatusActions({
  id,
  status,
  origin,
  isAdmin,
}: {
  id: string;
  status: Status;
  origin: "purchase" | "trade_in" | "consignment";
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "deliver" | "close" | "reopen" | "unsell">(null);
  const [date, setDate] = useState(todayYmd());
  const [closeAs, setCloseAs] = useState<"written_off" | "returned">("written_off");
  const inStock = ["preparing", "available", "reserved"].includes(status);

  const done = (msg: string) => {
    toast.success(msg);
    setMode(null);
    router.refresh();
  };

  return (
    <>
      {status === "sold" && (
        <Button variant="outline" className="bg-card" onClick={() => setMode("deliver")}>
          <PackageCheck className="mr-2 size-4" /> Entregar
        </Button>
      )}
      {inStock && (
        <Button variant="outline" className="bg-card" onClick={() => setMode("close")}>
          <Archive className="mr-2 size-4" /> {origin === "consignment" ? "Baja / devolver" : "Dar de baja"}
        </Button>
      )}
      {isAdmin && (status === "written_off" || status === "returned") && (
        <Button variant="outline" className="bg-card" onClick={() => setMode("reopen")}>
          <ArchiveRestore className="mr-2 size-4" /> Volver a stock
        </Button>
      )}
      {isAdmin && (status === "sold" || status === "delivered") && (
        <Button variant="outline" className="bg-card text-destructive" onClick={() => setMode("unsell")}>
          <Undo2 className="mr-2 size-4" /> Deshacer venta
        </Button>
      )}

      <Dialog open={mode === "deliver"} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Entregar unidad</DialogTitle>
            <DialogDescription>Queda como entregada al comprador.</DialogDescription>
          </DialogHeader>
          <Field label="Fecha de entrega">
            <DatePicker value={date} onChange={setDate} clearable={false} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMode(null)} disabled={pending}>Cancelar</Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deliverUnit(id, date);
                  if (!r.ok) return void toast.error(r.message);
                  done("Unidad entregada");
                })
              }
            >
              Entregar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={mode === "close"}
        title={closeAs === "returned" ? "Devolver al dueño" : "Dar de baja"}
        description="Sale del stock (no cuenta como capital invertido ni como consignación vigente). Se puede volver atrás."
        danger
        confirmLabel={closeAs === "returned" ? "Devolver" : "Dar de baja"}
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await closeUnit(id, closeAs, reason);
            if (!r.ok) return void toast.error(r.message);
            done(closeAs === "returned" ? "Devuelta al dueño" : "Unidad dada de baja");
          })
        }
      >
        {origin === "consignment" && (
          <Field label="Qué pasa">
            <SimpleSelect
              value={closeAs}
              onChange={(x) => setCloseAs(x as "written_off" | "returned")}
              options={[
                { value: "returned", label: "Se devuelve al dueño" },
                { value: "written_off", label: "Baja (siniestro, otro)" },
              ]}
            />
          </Field>
        )}
      </ReasonDialog>

      <ReasonDialog
        open={mode === "reopen"}
        title="Volver a stock"
        description="La unidad vuelve como disponible."
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await reopenUnit(id, reason);
            if (!r.ok) return void toast.error(r.message);
            done("La unidad volvió a stock");
          })
        }
      />

      <ReasonDialog
        open={mode === "unsell"}
        title="Deshacer la venta"
        description="La unidad vuelve a stock y se anulan las cuotas y el crédito de la venta. Si ya hay cobros o pagos de esta venta, primero hay que revertirlos. Las señas quedan."
        danger
        confirmLabel="Deshacer venta"
        pending={pending}
        onClose={() => setMode(null)}
        onConfirm={(reason) =>
          start(async () => {
            const r = await unregisterSale(id, reason);
            if (!r.ok) return void toast.error(r.message);
            done("Venta deshecha");
          })
        }
      />
    </>
  );
}
