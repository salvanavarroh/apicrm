// ============================================================================
// Importación de stock desde Excel/CSV: detección de columnas por nombre y
// normalización de cada fila. Puro: lo usa el cliente (vista previa) y el
// server (validación final).
// ============================================================================

export type UnitImportRow = {
  branch?: string;
  condition?: string;
  origin?: string;
  status?: string;
  brand?: string;
  model?: string;
  version?: string;
  year?: string;
  km?: string;
  plate?: string;
  color?: string;
  currency?: string;
  entry_date?: string;
  purchase_price?: string;
  list_price?: string;
  consignor_name?: string;
  commission?: string;
  sold_at?: string;
  sale_price?: string;
  repairs?: string;
  notes?: string;
  vin?: string;
  engine_number?: string;
  internal_code?: string;
  location?: string;
  fuel?: string;
  description?: string;
  purchased_from?: string;
};

export const IMPORT_FIELDS: { key: keyof UnitImportRow; label: string; aliases: string[] }[] = [
  { key: "branch", label: "Sucursal", aliases: ["sucursal", "branch", "local"] },
  { key: "condition", label: "0km / Usado", aliases: ["condicion", "condición", "tipo", "0km", "nuevo usado", "estado vehiculo"] },
  { key: "origin", label: "Origen", aliases: ["origen", "ingreso por", "modalidad", "consignacion", "consignación"] },
  { key: "status", label: "Estado", aliases: ["estado", "situacion", "situación", "status"] },
  { key: "brand", label: "Marca", aliases: ["marca", "brand"] },
  { key: "model", label: "Modelo", aliases: ["modelo", "model"] },
  { key: "version", label: "Versión", aliases: ["version", "versión"] },
  { key: "year", label: "Año", aliases: ["año", "ano", "anio", "year", "modelo año"] },
  { key: "km", label: "Km", aliases: ["km", "kms", "kilometros", "kilómetros", "kilometraje"] },
  { key: "plate", label: "Patente", aliases: ["patente", "dominio", "plate"] },
  { key: "color", label: "Color", aliases: ["color"] },
  { key: "currency", label: "Moneda", aliases: ["moneda", "currency"] },
  { key: "entry_date", label: "Fecha de ingreso", aliases: ["fecha ingreso", "fecha de ingreso", "ingreso", "fecha compra", "fecha de compra"] },
  { key: "purchase_price", label: "Valor de compra", aliases: ["valor compra", "valor de compra", "precio compra", "precio de compra", "costo", "compra", "toma"] },
  { key: "list_price", label: "Precio de lista", aliases: ["precio lista", "precio de lista", "precio venta publicado", "precio publicado", "lista", "precio"] },
  { key: "consignor_name", label: "Dueño (consignación)", aliases: ["dueño", "dueno", "propietario", "consignante", "titular"] },
  { key: "commission", label: "Comisión", aliases: ["comision", "comisión", "% comision", "comision %"] },
  { key: "sold_at", label: "Fecha de venta", aliases: ["fecha venta", "fecha de venta", "vendido el"] },
  { key: "sale_price", label: "Precio de venta", aliases: ["precio venta", "precio de venta", "vendido en", "venta"] },
  { key: "repairs", label: "Reparaciones", aliases: ["reparaciones", "gastos", "preparacion", "preparación", "taller"] },
  { key: "notes", label: "Notas", aliases: ["notas", "observaciones", "obs", "comentarios"] },
  { key: "vin", label: "Chasis / VIN", aliases: ["chasis", "vin", "nro chasis", "numero de chasis", "número de chasis"] },
  { key: "engine_number", label: "Número de motor", aliases: ["motor", "nro motor", "numero de motor", "número de motor"] },
  { key: "internal_code", label: "Código interno", aliases: ["codigo", "código", "codigo interno", "código interno", "id interno", "stock id", "interno"] },
  { key: "location", label: "Ubicación física", aliases: ["ubicacion", "ubicación", "ubicacion fisica", "playa", "deposito", "depósito"] },
  { key: "fuel", label: "Combustible", aliases: ["combustible", "fuel"] },
  { key: "description", label: "Descripción", aliases: ["descripcion", "descripción", "detalle", "estado general"] },
  { key: "purchased_from", label: "Comprado a", aliases: ["comprado a", "vendedor original", "proveedor", "comprado por"] },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9% ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Header del archivo → campo. Primero coincidencia exacta, después "contiene". */
export function guessMapping(headers: string[]): Record<string, keyof UnitImportRow | ""> {
  const out: Record<string, keyof UnitImportRow | ""> = {};
  const used = new Set<string>();
  for (const pass of ["exact", "contains"] as const) {
    for (const h of headers) {
      if (out[h]) continue;
      const nh = norm(h);
      for (const f of IMPORT_FIELDS) {
        if (used.has(f.key)) continue;
        const hit = f.aliases.some((a) => {
          const na = norm(a);
          return pass === "exact" ? nh === na : na.length > 3 && nh.includes(na);
        });
        if (hit) {
          out[h] = f.key;
          used.add(f.key);
          break;
        }
      }
    }
  }
  for (const h of headers) if (!(h in out)) out[h] = "";
  return out;
}

export function parseAmount(v: string | undefined): number | null {
  if (v == null) return null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.replace(/[^\d.,-]/g, "");
  if (!s) return null;
  // "1.234.567,50" (AR) vs "1,234,567.50" (US) vs "1234567"
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, "");
  else if (lastDot >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** dd/mm/aaaa, aaaa-mm-dd o número de serie de Excel → YYYY-MM-DD. */
export function parseDate(v: string | undefined): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function pick<T extends string>(v: string | undefined, table: [RegExp, T][], dflt: T): T {
  const s = norm(v ?? "");
  if (!s) return dflt;
  for (const [re, val] of table) if (re.test(s)) return val;
  return dflt;
}

type Branch = { id: string; name: string };

export type NormalizedImport =
  | { ok: true; unit: Record<string, unknown>; repairs: number | null }
  | { ok: false; message: string };

export function normalizeImportRow(
  r: UnitImportRow,
  branches: Branch[],
  defaultBranchId: string,
): NormalizedImport {
  let branchId = defaultBranchId;
  if (r.branch?.trim()) {
    const b = branches.find((x) => norm(x.name) === norm(r.branch!));
    if (!b) return { ok: false, message: `Sucursal "${r.branch}" no encontrada` };
    branchId = b.id;
  }

  const origin = pick(
    r.origin,
    [
      [/consig/, "consignment"],
      [/toma|parte de pago|permuta/, "trade_in"],
    ],
    "purchase" as const,
  );
  const condition = pick(r.condition, [[/0 ?km|nuevo|new/, "new"]], "used" as const);
  const soldAt = parseDate(r.sold_at);
  const salePrice = parseAmount(r.sale_price);
  let status = pick(
    r.status,
    [
      [/vend/, "sold"],
      [/reserv|senad|señad/, "reserved"],
      [/prepar|taller|repar/, "preparing"],
      [/devuel/, "returned"],
      [/entreg/, "delivered"],
      [/baja/, "written_off"],
    ],
    "available" as const,
  );
  if (soldAt && salePrice != null && status !== "delivered") status = "sold";
  // Entregada sin datos de venta no se puede guardar: queda como vendida si los
  // tiene, o disponible si no.
  if (status === "delivered" && (!soldAt || salePrice == null)) status = "available";
  const fuel = pick(
    r.fuel,
    [
      [/diesel|gasoil|gas oil/, "diesel"],
      [/gnc/, "gnc"],
      [/hibrid/, "hibrido"],
      [/electr/, "electrico"],
      [/nafta|gasolina/, "nafta"],
    ],
    "" as const,
  );

  const currency = /usd|u\$s|us\$|d[oó]lar/i.test(r.currency ?? "") ? "USD" : "ARS";
  const commissionRaw = (r.commission ?? "").trim();
  const commissionVal = parseAmount(commissionRaw);
  const commissionType =
    origin !== "consignment" || commissionVal == null
      ? null
      : commissionRaw.includes("%") || commissionVal <= 100
        ? "percent"
        : "fixed";

  return {
    ok: true,
    repairs: parseAmount(r.repairs),
    unit: {
      branch_id: branchId,
      condition,
      origin,
      status,
      brand: (r.brand ?? "").trim(),
      model: (r.model ?? "").trim(),
      version: r.version ?? null,
      year: parseAmount(r.year) ?? "",
      km: parseAmount(r.km) ?? "",
      plate: r.plate ? r.plate.toUpperCase().replace(/\s+/g, "") : null,
      color: r.color ?? null,
      notes: r.notes ?? null,
      currency,
      entry_date: parseDate(r.entry_date) ?? new Date().toISOString().slice(0, 10),
      purchase_price: origin === "consignment" ? null : parseAmount(r.purchase_price),
      list_price: parseAmount(r.list_price),
      consignor_name: r.consignor_name ?? null,
      commission_type: commissionType,
      commission_value: commissionType ? commissionVal : null,
      sold_at: status === "sold" || status === "delivered" ? soldAt : null,
      sale_price: status === "sold" || status === "delivered" ? salePrice : null,
      delivered_at: status === "delivered" ? soldAt : null,
      paperwork_currency: "ARS",
      vin: r.vin?.trim() || null,
      engine_number: r.engine_number?.trim() || null,
      internal_code: r.internal_code?.trim() || null,
      location: r.location?.trim() || null,
      fuel: fuel || null,
      description: r.description?.trim() || null,
      purchased_from: r.purchased_from?.trim() || null,
    },
  };
}
