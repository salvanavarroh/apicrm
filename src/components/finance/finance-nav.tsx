"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin/finanzas", label: "Panel", exact: true },
  { href: "/admin/finanzas/stock", label: "Stock" },
  { href: "/admin/finanzas/cajas", label: "Cajas" },
  { href: "/admin/finanzas/cobranzas", label: "Cobros y pagos" },
  { href: "/admin/finanzas/gastos", label: "Gastos" },
  { href: "/admin/finanzas/proveedores", label: "Proveedores" },
  { href: "/admin/finanzas/creditos", label: "Créditos" },
  { href: "/admin/finanzas/cashflow", label: "Cashflow" },
  { href: "/admin/finanzas/configuracion", label: "Configuración" },
];

export function FinanceTabs() {
  const pathname = usePathname();
  const params = useSearchParams();
  // La sucursal elegida viaja entre pestañas; el resto de los filtros no.
  const branch = params.get("sucursal");
  const qs = branch ? `?sucursal=${branch}` : "";
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border">
      {TABS.map((t) => {
        const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={`${t.href}${qs}`}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Select que escribe un parámetro de la URL. "" = todos. */
export function ParamSelect({
  param,
  value,
  options,
  allLabel,
  className,
}: {
  param: string;
  value: string;
  options: { value: string; label: string }[];
  allLabel?: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <Select
      value={value || "__all"}
      onValueChange={(v) => {
        const next = new URLSearchParams(params.toString());
        if (v === "__all") next.delete(param);
        else next.set(param, v);
        router.push(`${pathname}?${next.toString()}`);
      }}
    >
      <SelectTrigger className={cn("h-9 w-auto min-w-40 bg-card", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allLabel && <SelectItem value="__all">{allLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
