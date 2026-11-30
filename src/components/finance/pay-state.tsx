import { fmtDate, money } from "@/lib/finance/format";

/** Estado de pago de un gasto o deuda: saldado, parcial o adeudado. */
export function PayState({
  paid,
  amount,
  currency,
  paidAt,
  dueDate,
  verb = "Pagado",
}: {
  paid: number;
  amount: number;
  currency: string;
  paidAt: string | null;
  dueDate: string | null;
  verb?: string;
}) {
  if (paidAt) return <span className="text-xs text-success">{verb} {fmtDate(paidAt)}</span>;
  if (paid > 0)
    return (
      <span className="text-xs text-warning-foreground">
        Parcial: {money(paid, currency)} de {money(amount, currency)}
        {dueDate ? ` · vence ${fmtDate(dueDate)}` : ""}
      </span>
    );
  return <span className="text-xs text-warning-foreground">Adeudado{dueDate ? ` · vence ${fmtDate(dueDate)}` : ""}</span>;
}

