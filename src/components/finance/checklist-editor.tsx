"use client";

import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  moveChecklistItem,
  saveChecklistItem,
  setChecklistItemActive,
} from "@/app/(app)/admin/finanzas/ficha-actions";
import { deleteRate } from "@/app/(app)/admin/finanzas/money-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export function ChecklistEditor({
  items,
  canEdit,
}: {
  items: { id: string; label: string; active: boolean }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [label, setLabel] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, msg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error((r as { message: string }).message);
      if (msg) toast.success(msg);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-md border">
        {items.map((it, i) => (
          <li key={it.id} className={cn("flex items-center justify-between gap-2 bg-card px-3 py-2 text-sm", !it.active && "opacity-50")}>
            {editing === it.id ? (
              <Input className="h-8" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
            ) : (
              <span>{it.label}</span>
            )}
            {canEdit && (
              <div className="flex shrink-0 items-center gap-1">
                {editing === it.id ? (
                  <Button size="icon" variant="ghost" className="size-7" disabled={pending}
                    onClick={() => { run(() => saveChecklistItem(draft, it.id), "Guardado"); setEditing(null); }}>
                    <Check className="size-3.5" />
                  </Button>
                ) : (
                  <Button size="icon" variant="ghost" className="size-7" onClick={() => { setEditing(it.id); setDraft(it.label); }}>
                    <Pencil className="size-3.5" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" className="size-7" disabled={pending || i === 0} onClick={() => run(() => moveChecklistItem(it.id, -1))}>
                  <ArrowUp className="size-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="size-7" disabled={pending || i === items.length - 1} onClick={() => run(() => moveChecklistItem(it.id, 1))}>
                  <ArrowDown className="size-3.5" />
                </Button>
                <Switch checked={it.active} disabled={pending} onCheckedChange={(x) => run(() => setChecklistItemActive(it.id, x))} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="flex gap-2">
          <Input className="h-9 max-w-xs" placeholder="Nuevo ítem (ej. Kit de seguridad)" value={label} onChange={(e) => setLabel(e.target.value)} />
          <Button variant="outline" disabled={pending || !label.trim()}
            onClick={() => { run(() => saveChecklistItem(label), "Ítem agregado"); setLabel(""); }}>
            <Plus className="mr-1 size-4" /> Agregar
          </Button>
        </div>
      )}
    </div>
  );
}

export function DeleteRateButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button size="icon" variant="ghost" className="size-7 text-destructive" disabled={pending} aria-label="Eliminar"
      onClick={() => start(async () => {
        const r = await deleteRate(id);
        if (!r.ok) return void toast.error(r.message);
        router.refresh();
      })}>
      <Trash2 className="size-3.5" />
    </Button>
  );
}
