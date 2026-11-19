"use client";

import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Switch } from "@/components/ui/switch";

// ============================================================================
// Costo de implementación del CRM (alta y edición de concesionaria).
//
// Vacío = no se cargó. 0 = bonificada. "Ya se cobró" marca la fecha de cobro;
// sin eso, la implementación figura como pendiente en Facturación.
// ============================================================================

export function ImplementationFields({
  fee,
  onFeeChange,
  paid,
  onPaidChange,
  paidAt,
  idPrefix = "impl",
}: {
  fee: string;
  onFeeChange: (raw: string) => void;
  paid: boolean;
  onPaidChange: (paid: boolean) => void;
  /** Cuándo se marcó como cobrada, si ya lo estaba. */
  paidAt?: string | null;
  idPrefix?: string;
}) {
  const isFree = fee !== "" && Number(fee) === 0;
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-fee`}>Costo de implementación (USD)</Label>
        <MoneyInput
          id={`${idPrefix}-fee`}
          prefix="US$"
          placeholder="Sin cargar"
          value={fee}
          onValueChange={onFeeChange}
        />
        <p className="text-xs text-muted-foreground">
          {isFree
            ? "Bonificada: no hay nada que cobrar."
            : "Se completa con el de lista al elegir el plan. 0 = bonificada."}
        </p>
      </div>
      {!isFree && fee !== "" && (
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={`${idPrefix}-paid`} className="font-normal">
            Ya se cobró
            {paid && paidAt && (
              <span className="ml-1 text-xs text-muted-foreground">
                (el{" "}
                {new Date(paidAt).toLocaleDateString("es-AR", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
                )
              </span>
            )}
          </Label>
          <Switch
            id={`${idPrefix}-paid`}
            checked={paid}
            onCheckedChange={onPaidChange}
          />
        </div>
      )}
    </div>
  );
}
