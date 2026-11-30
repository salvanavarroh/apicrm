"use client";

import { Camera, CheckCircle2, Loader2, RotateCcw, Save, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  addFinFile,
  deleteInspection,
  reopenInspection,
  saveInspection,
} from "@/app/(app)/admin/finanzas/ficha-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FUEL_LEVEL, GENERAL_STATE_LABEL } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

import { Field, PersonSelect, SimpleSelect, type PersonOption } from "./fields";
import { uploadFinFile } from "./files-panel";

type ItemState = "present" | "absent" | "na" | null;

export type InspectionFormData = {
  id: string;
  unit_id: string;
  status: "draft" | "completed";
  inspected_at: string;
  inspector_id: string | null;
  km: number | null;
  fuel_level: string | null;
  general_state: string | null;
  exterior: string | null;
  interior: string | null;
  mechanical: string | null;
  tires: string | null;
  notes: string | null;
  items: { id: string; label: string; state: ItemState; note: string | null }[];
};

const STATE_LABEL: Record<Exclude<ItemState, null>, string> = { present: "Presente", absent: "Falta", na: "No aplica" };
const STATE_TONE: Record<Exclude<ItemState, null>, string> = {
  present: "border-success bg-success/10 text-success",
  absent: "border-destructive bg-destructive/10 text-destructive",
  na: "border-border bg-muted text-muted-foreground",
};

export function InspectionForm({
  data,
  companyId,
  people,
  itemPhotos,
}: {
  data: InspectionFormData;
  companyId: string;
  people: PersonOption[];
  /** Fotos por ítem: título = label del ítem. */
  itemPhotos: { title: string | null; url: string | null }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState<string | null>(null);
  const readOnly = data.status === "completed";
  const [v, setV] = useState({
    inspected_at: data.inspected_at,
    inspector_id: data.inspector_id ?? "",
    km: data.km == null ? "" : String(data.km),
    fuel_level: data.fuel_level ?? "",
    general_state: data.general_state ?? "",
    exterior: data.exterior ?? "",
    interior: data.interior ?? "",
    mechanical: data.mechanical ?? "",
    tires: data.tires ?? "",
    notes: data.notes ?? "",
  });
  const [items, setItems] = useState(data.items);
  const [updateKm, setUpdateKm] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const [photoFor, setPhotoFor] = useState<string | null>(null);
  const set = (k: keyof typeof v, x: string) => setV((d) => ({ ...d, [k]: x }));
  const marked = items.filter((i) => i.state).length;

  function save(complete: boolean) {
    start(async () => {
      const r = await saveInspection(data.id, {
        ...v,
        fuel_level: (v.fuel_level || null) as never,
        general_state: (v.general_state || null) as never,
        items: items.map((i) => ({ id: i.id, state: i.state, note: i.note })),
        complete,
        update_unit_km: updateKm,
      });
      // Al completar, la acción redirige a la ficha (no vuelve acá).
      if (!r.ok) return void toast.error(r.message);
      toast.success("Borrador guardado");
      router.refresh();
    });
  }

  async function uploadItemPhoto(file: File | undefined) {
    if (!file || !photoFor) return;
    setUploading(photoFor);
    try {
      const up = await uploadFinFile(companyId, { type: "inspection", id: data.id }, file);
      if ("error" in up) return void toast.error(up.error);
      const r = await addFinFile({
        entity_type: "inspection",
        entity_id: data.id,
        unit_id: data.unit_id,
        kind: "photo",
        title: photoFor,
        path: up.path,
        mime_type: file.type || null,
        size_bytes: file.size,
      });
      if (!r.ok) return void toast.error(r.message);
      toast.success("Foto agregada");
      router.refresh();
    } finally {
      setUploading(null);
      setPhotoFor(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="grid gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Datos del ingreso</h3>
          <Badge variant={readOnly ? "default" : "secondary"}>{readOnly ? "Completa" : "Borrador"}</Badge>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Field label="Fecha"><DatePicker value={v.inspected_at} onChange={(x) => set("inspected_at", x)} clearable={false} /></Field>
          <Field label="Responsable"><PersonSelect people={people} value={v.inspector_id} onChange={(x) => set("inspector_id", x)} /></Field>
          <Field label="Kilometraje"><MoneyInput prefix="" value={v.km} onValueChange={(x) => set("km", x)} disabled={readOnly} /></Field>
          <Field label="Combustible">
            <SimpleSelect value={v.fuel_level} onChange={(x) => set("fuel_level", x)} emptyLabel="—" disabled={readOnly}
              options={FUEL_LEVEL.map((f) => ({ value: f, label: f === "reserva" ? "Reserva" : f === "lleno" ? "Lleno" : f }))} />
          </Field>
          <Field label="Estado general">
            <SimpleSelect value={v.general_state} onChange={(x) => set("general_state", x)} emptyLabel="—" disabled={readOnly}
              options={Object.entries(GENERAL_STATE_LABEL).map(([value, label]) => ({ value, label }))} />
          </Field>
        </div>
      </Card>

      <Card className="grid gap-3 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Lista de verificación</h3>
          <span className="text-xs text-muted-foreground">{marked}/{items.length} marcados</span>
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(e) => { void uploadItemPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        <ul className="flex flex-col divide-y rounded-md border">
          {items.map((it) => {
            const photos = itemPhotos.filter((p) => p.title === it.label && p.url);
            return (
              <li key={it.id} className="grid gap-2 bg-card px-3 py-2 sm:grid-cols-[1fr_auto]">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium">{it.label}</span>
                  <Input
                    className="h-8 text-xs"
                    placeholder="Observación"
                    value={it.note ?? ""}
                    disabled={readOnly}
                    onChange={(e) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, note: e.target.value } : x)))}
                  />
                  {photos.length > 0 && (
                    <div className="flex gap-1">
                      {photos.map((p, i) => (
                        <a key={i} href={p.url!} target="_blank" rel="noreferrer" className="relative size-12 overflow-hidden rounded border">
                          <Image src={p.url!} alt="" fill sizes="48px" className="object-cover" unoptimized />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {(Object.keys(STATE_LABEL) as Exclude<ItemState, null>[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={readOnly}
                      onClick={() => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, state: x.state === s ? null : s } : x)))}
                      className={cn("rounded-md border px-2 py-1 text-xs", it.state === s ? STATE_TONE[s] : "text-muted-foreground")}
                    >
                      {STATE_LABEL[s]}
                    </button>
                  ))}
                  <Button size="icon" variant="ghost" className="size-8" title="Foto" disabled={!!uploading}
                    onClick={() => { setPhotoFor(it.label); fileRef.current?.click(); }}>
                    {uploading === it.label ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="grid gap-3 p-4">
        <h3 className="text-sm font-semibold">Condición</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Exterior"><Textarea rows={2} value={v.exterior} disabled={readOnly} onChange={(e) => set("exterior", e.target.value)} placeholder="Chapa, pintura, ópticas, vidrios" /></Field>
          <Field label="Interior"><Textarea rows={2} value={v.interior} disabled={readOnly} onChange={(e) => set("interior", e.target.value)} placeholder="Tapizados, tablero, olores" /></Field>
          <Field label="Mecánica"><Textarea rows={2} value={v.mechanical} disabled={readOnly} onChange={(e) => set("mechanical", e.target.value)} placeholder="Motor, caja, frenos, testigos" /></Field>
          <Field label="Neumáticos"><Textarea rows={2} value={v.tires} disabled={readOnly} onChange={(e) => set("tires", e.target.value)} placeholder="Estado y medida" /></Field>
        </div>
        <Field label="Observaciones generales"><Textarea rows={2} value={v.notes} disabled={readOnly} onChange={(e) => set("notes", e.target.value)} /></Field>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {readOnly ? (
          <Button variant="outline" disabled={pending}
            onClick={() => start(async () => {
              const r = await reopenInspection(data.id);
              if (!r.ok) return void toast.error(r.message);
              toast.success("Inspección reabierta");
              router.refresh();
            })}>
            <RotateCcw className="mr-2 size-4" /> Reabrir para corregir
          </Button>
        ) : (
          <>
            <Button variant="outline" className="text-destructive" disabled={pending}
              onClick={() => start(async () => {
                const r = await deleteInspection(data.id);
                if (!r.ok) return void toast.error(r.message);
                toast.success("Borrador descartado");
                window.location.assign(`/admin/finanzas/stock/${data.unit_id}?tab=ingreso`);
              })}>
              <Trash2 className="mr-2 size-4" /> Descartar borrador
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={updateKm} onCheckedChange={setUpdateKm} /> Actualizar el km de la ficha
              </label>
              <Button variant="outline" disabled={pending} onClick={() => save(false)}>
                <Save className="mr-2 size-4" /> Guardar borrador
              </Button>
              <Button disabled={pending} onClick={() => save(true)}>
                <CheckCircle2 className="mr-2 size-4" /> Completar inspección
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
