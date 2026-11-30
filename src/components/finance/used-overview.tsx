import {
  ArrowDownLeft,
  ArrowUpRight,
  Car,
  ClipboardList,
  Handshake,
  Receipt,
  Tag,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import type { Overview } from "@/lib/finance/overview";
import { money } from "@/lib/finance/format";
import { cn } from "@/lib/utils";

function Tile({
  icon: Icon,
  label,
  lines,
  caption,
  href,
}: {
  icon: typeof Car;
  label: string;
  lines: ReactNode[];
  caption?: ReactNode;
  href?: string;
}) {
  const body = (
    <Card className={cn("flex h-full flex-col gap-1.5 p-4", href && "transition-colors hover:bg-muted/40")}>
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className="size-4 text-accent" />
        {label}
      </div>
      {lines.map((l, i) => (
        <p key={i} className={cn("font-bold leading-none tracking-tight", i === 0 ? "text-3xl" : "text-xl")}>{l}</p>
      ))}
      {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/**
 * Resumen operativo del stock y la plata. Lo usan el Panel de Finanzas y el
 * modo Usados del Inicio (mismo cálculo: `loadOverview`).
 */
export function UsedOverview({
  o,
  periodLabel,
  stockHref = "/admin/finanzas/stock",
  newUnit,
}: {
  o: Overview;
  periodLabel: string;
  stockHref?: string;
  newUnit?: ReactNode;
}) {
  const c = o.summary.counts;
  const sums = o.summary.byCurrency;
  const invested = sums.filter((s) => s.ownInStock > 0 || s.invested > 0);
  const consig = sums.filter((s) => s.consignmentInStock > 0);
  const sep = (stockHref.includes("?") ? "&" : "?");
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          icon={Car}
          label="Unidades en stock"
          lines={[String(c.own + c.consignment)]}
          caption={
            <>
              <Link href={`${stockHref}${sep}tenencia=own`} className="hover:underline">{c.own} propias</Link> ·{" "}
              <Link href={`${stockHref}${sep}tenencia=consignment`} className="hover:underline">{c.consignment} consignadas</Link>
            </>
          }
          href={stockHref}
        />
        <Tile
          icon={ClipboardList}
          label="Disponibles"
          lines={[String(c.available)]}
          caption={
            <>
              <Link href={`${stockHref}${sep}estado=preparing`} className="hover:underline">{c.preparing} en revisión / preparación</Link> ·{" "}
              <Link href={`${stockHref}${sep}estado=reserved`} className="hover:underline">{c.reserved} reservadas</Link> ·{" "}
              {c.soldInPeriod} vendidas {periodLabel}
            </>
          }
          href={`${stockHref}${sep}estado=available`}
        />
        <Tile
          icon={Wallet}
          label="Capital invertido (propias)"
          lines={invested.length ? invested.map((s) => money(s.invested, s.currency)) : [money(0, "ARS")]}
          caption={`Valor de compra del stock propio vigente${invested.length ? ` · con gastos ${invested.map((s) => money(s.investedWithRepairs, s.currency)).join(" / ")}` : ""}`}
        />
        <Tile
          icon={Handshake}
          label="Consignaciones (de terceros)"
          lines={consig.length ? consig.map((s) => money(s.consignmentListValue, s.currency)) : ["—"]}
          caption="Precio de lista. No es capital propio ni activo de la agencia."
          href={`${stockHref}${sep}tenencia=consignment`}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          icon={ArrowDownLeft}
          label="A cobrar"
          lines={o.pending.length ? o.pending.map((p) => money(p.recCash + p.recCredit, p.currency)) : [money(0, "ARS")]}
          caption={o.pending.map((p) => `contado ${money(p.recCash, p.currency)} · crédito ${money(p.recCredit, p.currency)}${p.recOverdue ? ` · vencido ${money(p.recOverdue, p.currency)}` : ""}`).join(" | ") || "Nada pendiente"}
          href="/admin/finanzas/cobranzas?tipo=receivable"
        />
        <Tile
          icon={ArrowUpRight}
          label="A pagar"
          lines={o.pending.length ? o.pending.map((p) => money(p.pay, p.currency)) : [money(0, "ARS")]}
          caption={o.pending.some((p) => p.payOverdue) ? o.pending.map((p) => `vencido ${money(p.payOverdue, p.currency)}`).join(" | ") : "Gastos, compras, consignantes y cuotas"}
          href="/admin/finanzas/cobranzas?tipo=payable"
        />
        <Tile
          icon={Receipt}
          label="Saldo de cajas"
          lines={o.balances.map((b) => money(b.balance, b.currency))}
          caption={`${o.accountsCount} caja(s) · pesos y dólares por separado`}
          href="/admin/finanzas/cajas"
        />
        <Card className="flex flex-col gap-1.5 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Tag className="size-4 text-accent" /> Accesos rápidos
          </div>
          <div className="flex flex-col gap-1 text-sm">
            {newUnit}
            <Link href="/admin/finanzas/cobranzas?tipo=receivable" className="hover:underline">
              Operaciones pendientes <b>({o.pendingOps})</b>
            </Link>
            <Link href="/admin/finanzas/cajas?sinimputar=1" className={cn("hover:underline", o.unimputed > 0 && "text-warning-foreground")}>
              Gastos sin imputar <b>({o.unimputed})</b>
            </Link>
            <Link href="/admin/finanzas/cobranzas?tipo=receivable&estado=overdue" className="hover:underline">Cobros vencidos</Link>
            <Link href="/admin/finanzas/cajas" className="hover:underline">Saldos de caja</Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
