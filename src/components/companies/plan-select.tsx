"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  implementationLabel,
  planDefinition,
  planPriceLabel,
  planUsersLabel,
  selectablePlans,
  type CompanyPlan,
  type PlanDefinition,
} from "@/lib/plans";

// ============================================================================
// Selector de plan de la concesionaria (panel del SuperAdmin).
//
// Todo en USD: el precio de lista y el importe a facturar están en la misma
// moneda, así que quien usa el selector recibe la definición completa del plan
// (`onPicked`) para autocompletar importe e implementación. Los dos quedan
// editables: el de lista es una referencia, no una obligación.
// ============================================================================

const NONE = "none";

export function PlanSelect({
  value,
  onChange,
  onPicked,
  disabled,
}: {
  value: CompanyPlan | null;
  onChange: (plan: CompanyPlan | null) => void;
  /** Se llama sólo cuando el usuario ELIGE un plan (no al montar). */
  onPicked?: (plan: PlanDefinition) => void;
  disabled?: boolean;
}) {
  const options = selectablePlans(value);
  const current = planDefinition(value);

  return (
    <div className="flex flex-col gap-1.5">
      <Select
        value={value ?? NONE}
        onValueChange={(v) => {
          const next = v === NONE ? null : (v as CompanyPlan);
          onChange(next);
          const def = planDefinition(next);
          if (def && onPicked) onPicked(def);
        }}
        disabled={disabled}
      >
        <SelectTrigger>
          <SelectValue placeholder="Sin plan asignado" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Sin plan asignado</SelectItem>
          {options.map((p) => (
            <SelectItem key={p.key} value={p.key}>
              {p.label}
              {` — ${planPriceLabel(p.key)}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {current && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            Lista: {planPriceLabel(current.key)} ·{" "}
            {planUsersLabel(current.key)} · Implementación{" "}
            {implementationLabel(current.implementationUsd).toLowerCase()}
          </span>{" "}
          · {current.description}
        </p>
      )}
    </div>
  );
}

/** Badge compacto para listados. */
export function PlanBadge({ plan }: { plan: CompanyPlan | null }) {
  const def = planDefinition(plan);
  if (!def) {
    return (
      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
        Sin plan
      </span>
    );
  }
  return (
    <span
      title={def.description}
      className={
        def.available
          ? "inline-flex items-center rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent"
          : "inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
      }
    >
      {def.label}
    </span>
  );
}
