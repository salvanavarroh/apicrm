import { formatMoney } from "@/lib/format";

export function money(v: number | null | undefined, currency: string): string {
  return formatMoney(v ?? null, currency);
}

export function pct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${day}/${m}/${y}`;
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function fmtMonth(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
}

export function unitTitle(u: {
  brand: string;
  model: string;
  version?: string | null;
  year?: number | null;
}): string {
  return [u.brand, u.model, u.version, u.year].filter(Boolean).join(" ");
}

/** Lee un parámetro de búsqueda como string simple. */
export function sp(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}
