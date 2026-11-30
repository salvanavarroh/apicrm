"use client";

import { Download, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

import { importUnits } from "@/app/(app)/admin/finanzas/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  guessMapping,
  IMPORT_FIELDS,
  normalizeImportRow,
  type UnitImportRow,
} from "@/lib/finance/import";
import { CONDITION_LABEL, ORIGIN_LABEL, STATUS_LABEL } from "@/lib/finance/labels";

import { Field } from "./fields";

const SAMPLE_HEADERS = [
  "Sucursal", "Código interno", "Tipo", "Origen", "Estado", "Marca", "Modelo", "Versión", "Año", "Km",
  "Patente", "Color", "Combustible", "Chasis", "Motor", "Ubicación", "Moneda", "Fecha ingreso", "Valor compra",
  "Comprado a", "Precio lista", "Dueño", "Comisión", "Fecha venta", "Precio venta", "Reparaciones", "Notas",
];
const SAMPLE_ROWS = [
  ["", "U-001", "Usado", "Compra", "Disponible", "Volkswagen", "Gol Trend", "1.6 Highline", 2019, 68000, "AC123BD", "Blanco", "Nafta", "9BWAB45U0KT000001", "CFZ123456", "Playa", "ARS", "15/09/2026", 9500000, "Particular", 12900000, "", "", "", "", 650000, ""],
  ["", "U-002", "Usado", "Consignación", "Disponible", "Toyota", "Hilux", "SRV 4x4", 2021, 52000, "AE456FG", "Gris", "Diésel", "", "", "Salón", "USD", "02/10/2026", "", "", 34000, "Juan Pérez", "5%", "", "", "", ""],
  ["", "U-003", "0km", "Compra", "Vendida", "Fiat", "Cronos", "Drive 1.3", 2026, 0, "", "Rojo", "Nafta", "", "", "", "ARS", "01/08/2026", 21000000, "Fábrica", 24500000, "", "", "20/10/2026", 24200000, "", ""],
];

export function UnitsImporter({ branches }: { branches: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [headers, setHeaders] = useState<string[]>([]);
  const [raw, setRaw] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, keyof UnitImportRow | "">>({});
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [fileName, setFileName] = useState("");
  // Stock que ya existía: las compras, reparaciones y ventas se pagaron/cobraron
  // antes de usar el sistema. No generan deudas ni mueven cajas.
  const [historical, setHistorical] = useState(true);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
    const hs = rows.length ? Object.keys(rows[0]) : [];
    setHeaders(hs);
    setRaw(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")]))));
    setMapping(guessMapping(hs));
    setFileName(file.name);
  }

  const mapped: UnitImportRow[] = useMemo(
    () =>
      raw.map((r) => {
        const out: UnitImportRow = {};
        for (const h of headers) {
          const k = mapping[h];
          if (k && !out[k]) out[k] = r[h];
        }
        return out;
      }),
    [raw, headers, mapping],
  );

  const preview = useMemo(
    () => mapped.map((r) => normalizeImportRow(r, branches, branchId)),
    [mapped, branches, branchId],
  );
  const errors = preview.filter((p) => !p.ok).length;
  const missingCore = !Object.values(mapping).includes("brand") || !Object.values(mapping).includes("model");

  function downloadSample() {
    const ws = XLSX.utils.aoa_to_sheet([SAMPLE_HEADERS, ...SAMPLE_ROWS]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stock");
    XLSX.writeFile(wb, "stock-ejemplo.xlsx");
  }

  function submit() {
    start(async () => {
      const r = await importUnits(mapped, branchId, historical);
      if (!r.ok) return void toast.error(r.message);
      if (r.failed.length) {
        toast.warning(
          `Importadas ${r.inserted}. Con error ${r.failed.length}: ${r.failed
            .slice(0, 3)
            .map((f) => `fila ${f.row} (${f.message})`)
            .join(", ")}${r.failed.length > 3 ? "…" : ""}`,
          { duration: 12000 },
        );
      } else {
        toast.success(`Importadas ${r.inserted} unidades`);
      }
      router.push("/admin/finanzas/stock?estado=todas");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-5">
        <p className="text-sm text-muted-foreground">
          Subí tu planilla de stock (.xlsx o .csv). Las columnas se reconocen por el
          nombre y podés corregirlas abajo. Sólo marca y modelo son obligatorios.
          Si la planilla tiene una columna de reparaciones, se carga como un gasto
          de la unidad (suma al costo y al margen).
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-72">
            <Field label="Archivo">
              <Input type="file" accept=".xlsx,.xls,.csv" onChange={pick} disabled={pending} />
            </Field>
          </div>
          <div className="w-56">
            <Field label="Sucursal (si la planilla no la indica)">
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <label className="flex max-w-md items-start gap-2 text-sm">
            <Switch checked={historical} onCheckedChange={setHistorical} className="mt-0.5" />
            <span>
              <b>Es el stock que ya tenía la agencia.</b>{" "}
              <span className="text-muted-foreground">
                Las compras, reparaciones y ventas de la planilla quedan saldadas antes del sistema: no aparecen como
                deudas ni mueven cajas. Apagalo si las compras todavía se deben.
              </span>
            </span>
          </label>
          <Button variant="outline" className="bg-card" onClick={downloadSample}>
            <Download className="mr-2 size-4" /> Planilla de ejemplo
          </Button>
        </div>
      </Card>

      {headers.length > 0 && (
        <>
          <Card className="flex flex-col gap-3 p-5">
            <h3 className="font-semibold">Columnas de {fileName}</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {headers.map((h) => (
                <div key={h} className="flex items-center gap-2">
                  <span className="w-40 truncate text-sm" title={h}>{h}</span>
                  <Select
                    value={mapping[h] || "__ignore"}
                    onValueChange={(x) => setMapping((m) => ({ ...m, [h]: x === "__ignore" ? "" : (x as keyof UnitImportRow) }))}
                  >
                    <SelectTrigger className="h-8 flex-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__ignore">Ignorar</SelectItem>
                      {IMPORT_FIELDS.map((f) => (
                        <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </Card>

          <div className="overflow-hidden rounded-md border">
            <div className="max-h-96 w-full overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 border-b bg-muted uppercase text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 text-left">Fila</th>
                    <th className="px-2 py-2 text-left">Unidad</th>
                    <th className="px-2 py-2 text-left">Tipo / origen</th>
                    <th className="px-2 py-2 text-left">Estado</th>
                    <th className="px-2 py-2 text-right">Compra</th>
                    <th className="px-2 py-2 text-right">Lista</th>
                    <th className="px-2 py-2 text-right">Venta</th>
                    <th className="px-2 py-2 text-left">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.slice(0, 200).map((p, i) => {
                    if (!p.ok) {
                      return (
                        <tr key={i} className="border-b bg-destructive/5">
                          <td className="px-2 py-1.5">{i + 2}</td>
                          <td colSpan={6} className="px-2 py-1.5 text-muted-foreground">{mapped[i].brand} {mapped[i].model}</td>
                          <td className="px-2 py-1.5 text-destructive">{p.message}</td>
                        </tr>
                      );
                    }
                    const u = p.unit as Record<string, string | number | null>;
                    const ok = u.brand && u.model;
                    return (
                      <tr key={i} className="border-b bg-card">
                        <td className="px-2 py-1.5">{i + 2}</td>
                        <td className="px-2 py-1.5">{[u.brand, u.model, u.version, u.year].filter(Boolean).join(" ")}</td>
                        <td className="px-2 py-1.5 text-muted-foreground">
                          {CONDITION_LABEL[u.condition as "new" | "used"]} · {ORIGIN_LABEL[u.origin as "purchase"]}
                        </td>
                        <td className="px-2 py-1.5">{STATUS_LABEL[u.status as "available"]}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{u.purchase_price != null ? `${u.currency} ${Number(u.purchase_price).toLocaleString("es-AR")}` : "—"}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{u.list_price != null ? Number(u.list_price).toLocaleString("es-AR") : "—"}</td>
                        <td className="px-2 py-1.5 text-right font-mono">{u.sale_price != null ? Number(u.sale_price).toLocaleString("es-AR") : "—"}</td>
                        <td className={ok ? "px-2 py-1.5 text-success" : "px-2 py-1.5 text-destructive"}>
                          {ok ? "OK" : "Falta marca o modelo"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {raw.length} fila(s){errors ? ` · ${errors} con error de sucursal` : ""}
              {raw.length > 200 ? " · se muestran las primeras 200" : ""}
            </p>
            <Button onClick={submit} disabled={pending || missingCore || !branchId}>
              <Upload className="mr-2 size-4" />
              {pending ? "Importando…" : missingCore ? "Indicá marca y modelo" : `Importar ${raw.length} unidades`}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
