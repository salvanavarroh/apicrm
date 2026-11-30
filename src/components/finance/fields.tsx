"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { METHOD_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

export type AccountOption = { id: string; name: string; active: boolean; locked_until?: string | null };
export type PersonOption = { id: string; name: string; role: string };

export const sym = (c: string) => (c === "USD" ? "US$" : "$");

export function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function Field({
  label,
  children,
  hint,
  className,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <Label className="text-xs">{label}</Label>
      {children}
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** Select simple con opción vacía opcional ("" = ninguno). */
export function SimpleSelect({
  value,
  onChange,
  options,
  emptyLabel,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  emptyLabel?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value || (emptyLabel ? "__none" : "")}
      onValueChange={(v) => onChange(v === "__none" ? "" : v)}
      disabled={disabled}
    >
      <SelectTrigger>
        <SelectValue placeholder={placeholder ?? "Elegir"} />
      </SelectTrigger>
      <SelectContent>
        {emptyLabel && <SelectItem value="__none">{emptyLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AccountSelect({
  accounts,
  value,
  onChange,
}: {
  accounts: AccountOption[];
  value: string;
  onChange: (v: string) => void;
}) {
  const opts = accounts.filter((a) => a.active || a.id === value);
  if (!opts.length) {
    return (
      <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
        No hay cajas. Un administrador las crea en Finanzas → Cajas.
      </p>
    );
  }
  return (
    <SimpleSelect
      value={value}
      onChange={onChange}
      placeholder="Elegí la caja"
      options={opts.map((a) => ({ value: a.id, label: a.name }))}
    />
  );
}

export function MethodSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <SimpleSelect
      value={value}
      onChange={onChange}
      options={(["cash", "transfer", "check", "card", "other"] as const).map((k) => ({
        value: k,
        label: METHOD_LABEL[k],
      }))}
    />
  );
}

export function CurrencySelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: "ARS" | "USD") => void;
  disabled?: boolean;
}) {
  return (
    <SimpleSelect
      value={value}
      onChange={(v) => onChange(v as "ARS" | "USD")}
      disabled={disabled}
      options={[
        { value: "ARS", label: "Pesos" },
        { value: "USD", label: "Dólares" },
      ]}
    />
  );
}

export function PersonSelect({
  people,
  value,
  onChange,
  emptyLabel = "Sin asignar",
  roles,
}: {
  people: PersonOption[];
  value: string;
  onChange: (v: string) => void;
  emptyLabel?: string;
  roles?: string[];
}) {
  const list = roles ? people.filter((p) => roles.includes(p.role) || p.id === value) : people;
  return (
    <SimpleSelect
      value={value}
      onChange={onChange}
      emptyLabel={emptyLabel}
      options={list.map((p) => ({ value: p.id, label: p.name }))}
    />
  );
}

/** Pide un motivo (obligatorio) antes de ejecutar algo que queda auditado. */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  danger,
  pending,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setReason("");
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <Field label="Motivo (queda en el historial)">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button
            variant={danger ? "destructive" : "default"}
            disabled={pending || !reason.trim()}
            onClick={() => onConfirm(reason.trim())}
          >
            {pending ? "Guardando…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
