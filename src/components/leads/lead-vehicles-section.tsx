"use client";

import { Car, Link2, Plus, Search, Trash2, Unlink, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  addLeadVehicleAction,
  addLeadVehicleFromUnit,
  deleteLeadVehicleAction,
  linkLeadVehicleUnit,
  searchStockUnits,
  type StockUnitBrief,
} from "@/app/(app)/admin/leads/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";

export type LeadVehicleItem = {
  id: string;
  vehicle_brand: string | null;
  vehicle_model: string | null;
  vehicle_version: string | null;
  preferred_color: string | null;
  notes: string | null;
  created_at: string;
  stock_unit_id?: string | null;
};

const STATUS: Record<string, string> = {
  preparing: "En revisión",
  available: "Disponible",
  reserved: "Reservada",
  sold: "Vendida",
  delivered: "Entregada",
  returned: "Devuelta",
  written_off: "De baja",
};

function unitLabel(u: StockUnitBrief): string {
  return [u.brand, u.model, u.version, u.year].filter(Boolean).join(" ");
}

export function LeadVehiclesSection({
  leadId,
  vehicles,
  canEdit = true,
  units = [],
  financeBase,
}: {
  leadId: string;
  vehicles: LeadVehicleItem[];
  canEdit?: boolean;
  /** Datos públicos de las unidades vinculadas (stock_units_brief). */
  units?: StockUnitBrief[];
  /** Admin/Gerente: ruta base de la ficha en Finanzas (ej. /admin/finanzas/stock). */
  financeBase?: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [version, setVersion] = useState("");
  const [color, setColor] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, startTransition] = useTransition();
  // Buscador de stock: para una consulta nueva (`new`) o para vincular una existente.
  const [picker, setPicker] = useState<string | "new" | null>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<StockUnitBrief[]>([]);
  const unitById = new Map(units.map((u) => [u.id, u]));

  useEffect(() => {
    if (!picker) return;
    const t = setTimeout(async () => setResults(await searchStockUnits(q)), 250);
    return () => clearTimeout(t);
  }, [q, picker]);

  function reset() {
    setBrand("");
    setModel("");
    setVersion("");
    setColor("");
    setNotes("");
    setAdding(false);
  }

  function add() {
    startTransition(async () => {
      const res = await addLeadVehicleAction(leadId, {
        vehicle_brand: brand,
        vehicle_model: model,
        vehicle_version: version,
        preferred_color: color,
        notes,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Consulta agregada");
      reset();
      router.refresh();
    });
  }

  function pick(unitId: string) {
    const target = picker;
    startTransition(async () => {
      const res =
        target === "new"
          ? await addLeadVehicleFromUnit(leadId, unitId)
          : await linkLeadVehicleUnit(target!, leadId, unitId);
      if (!res.ok) return void toast.error(res.message);
      toast.success(target === "new" ? "Consulta agregada desde el stock" : "Unidad vinculada");
      setPicker(null);
      setQ("");
      router.refresh();
    });
  }

  function unlink(id: string) {
    startTransition(async () => {
      const res = await linkLeadVehicleUnit(id, leadId, null);
      if (!res.ok) return void toast.error(res.message);
      toast.success("Unidad desvinculada");
      router.refresh();
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const res = await deleteLeadVehicleAction(id, leadId);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Consulta eliminada");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Consultas ({vehicles.length})</CardTitle>
        {canEdit && !adding && !picker && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setPicker("new")}>
              <Warehouse className="mr-1 size-4" /> Desde el stock
            </Button>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              <Plus className="mr-1 size-4" /> Agregar auto
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {vehicles.length === 0 && !adding && !picker && (
          <p className="text-muted-foreground">Sin consultas registradas todavía.</p>
        )}

        {vehicles.map((v) => {
          const unit = v.stock_unit_id ? unitById.get(v.stock_unit_id) : null;
          return (
            <div key={v.id} className="flex items-start justify-between gap-3 rounded-md border px-3 py-2">
              <div className="flex min-w-0 items-start gap-2">
                <Car className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="font-medium">
                    {[v.vehicle_brand, v.vehicle_model, v.vehicle_version].filter(Boolean).join(" ") ||
                      "Auto sin especificar"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {v.preferred_color ? `Color: ${v.preferred_color}` : null}
                    {v.preferred_color && v.notes ? " · " : null}
                    {v.notes}
                  </div>
                  {unit && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <Badge variant="secondary" className="gap-1">
                        <Link2 className="size-3" /> En stock
                      </Badge>
                      {financeBase ? (
                        <Link href={`${financeBase}/${unit.id}`} className="font-medium hover:underline">
                          {unitLabel(unit)}
                        </Link>
                      ) : (
                        <span className="font-medium">{unitLabel(unit)}</span>
                      )}
                      {unit.plate && <span className="text-muted-foreground">· {unit.plate}</span>}
                      {unit.list_price != null && (
                        <span className="text-muted-foreground">· {formatMoney(unit.list_price, unit.currency)}</span>
                      )}
                      <span className="text-muted-foreground">· {STATUS[unit.status] ?? unit.status}</span>
                    </div>
                  )}
                  {v.stock_unit_id && !unit && (
                    <div className="mt-1 text-xs text-muted-foreground">Vinculada a una unidad del stock</div>
                  )}
                </div>
              </div>
              {canEdit && (
                <div className="flex shrink-0 items-center gap-2">
                  {v.stock_unit_id ? (
                    <button
                      type="button"
                      onClick={() => unlink(v.id)}
                      disabled={pending}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Desvincular unidad"
                      title="Desvincular unidad"
                    >
                      <Unlink className="size-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPicker(v.id)}
                      disabled={pending}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Vincular a una unidad del stock"
                      title="Vincular a una unidad del stock"
                    >
                      <Link2 className="size-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(v.id)}
                    disabled={pending}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label="Eliminar consulta"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {picker && (
          <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-muted-foreground" />
              <Input
                autoFocus
                placeholder="Buscar en el stock: marca, modelo, dominio, código…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-9"
              />
              <Button size="sm" variant="ghost" onClick={() => setPicker(null)}>
                Cancelar
              </Button>
            </div>
            <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {results.length === 0 && (
                <p className="px-1 py-2 text-xs text-muted-foreground">Sin unidades en stock con esa búsqueda.</p>
              )}
              {results.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  disabled={pending}
                  onClick={() => pick(u.id)}
                  className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
                >
                  <span>
                    <span className="font-medium">{unitLabel(u)}</span>
                    <span className="text-xs text-muted-foreground">
                      {u.plate ? ` · ${u.plate}` : ""}
                      {u.km != null ? ` · ${u.km.toLocaleString("es-AR")} km` : ""}
                      {u.internal_code ? ` · #${u.internal_code}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {u.list_price != null ? formatMoney(u.list_price, u.currency) : ""} · {STATUS[u.status]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {adding && (
          <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input placeholder="Marca" value={brand} onChange={(e) => setBrand(e.target.value)} />
              <Input placeholder="Modelo" value={model} onChange={(e) => setModel(e.target.value)} />
              <Input placeholder="Versión" value={version} onChange={(e) => setVersion(e.target.value)} />
              <Input placeholder="Color" value={color} onChange={(e) => setColor(e.target.value)} />
              <Input placeholder="Notas" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={reset} disabled={pending}>
                Cancelar
              </Button>
              <Button size="sm" onClick={add} disabled={pending}>
                {pending ? "Agregando…" : "Agregar"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
