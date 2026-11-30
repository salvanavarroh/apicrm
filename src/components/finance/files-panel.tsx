"use client";

import { FileText, ImagePlus, Loader2, Lock, LockOpen, Star, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  addFinFile,
  deleteFinFile,
  setCoverPhoto,
  setFileRestricted,
} from "@/app/(app)/admin/finanzas/ficha-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DOC_TYPE_LABEL, RESTRICTED_DOC_TYPES } from "@/lib/finance/labels";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import { SimpleSelect } from "./fields";

export type PanelFile = {
  id: string;
  kind: "photo" | "document" | "receipt";
  doc_type: string | null;
  title: string | null;
  mime_type: string | null;
  is_cover: boolean;
  restricted: boolean;
  url: string | null;
  created_at: string;
};

const MAX_MB = 15;

export async function uploadFinFile(
  companyId: string,
  entity: { type: string; id: string },
  file: File,
): Promise<{ path: string } | { error: string }> {
  if (file.size > MAX_MB * 1024 * 1024) return { error: `${file.name}: supera ${MAX_MB} MB` };
  const supabase = createClient();
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${companyId}/${entity.type}/${entity.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("finanzas").upload(path, file, { upsert: false, contentType: file.type || undefined });
  return error ? { error: `${file.name}: ${error.message}` } : { path };
}

/** Fotos y documentos de una unidad (o de una inspección, defecto, gasto…). */
export function FilesPanel({
  companyId,
  entity,
  unitId,
  files,
  isAdmin,
  mode = "both",
}: {
  companyId: string;
  entity: { type: "unit" | "expense" | "movement" | "inspection" | "defect" | "due" | "loan" | "supplier"; id: string };
  unitId?: string | null;
  files: PanelFile[];
  isAdmin: boolean;
  /** photos = sólo galería; documents = sólo documentos/comprobantes. */
  mode?: "both" | "photos" | "documents";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const [docType, setDocType] = useState("cedula");
  const [title, setTitle] = useState("");
  const [lightbox, setLightbox] = useState<PanelFile | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const photos = files.filter((f) => f.kind === "photo");
  const docs = files.filter((f) => f.kind !== "photo");
  const isReceiptEntity = entity.type === "expense" || entity.type === "movement" || entity.type === "due";

  async function handle(list: FileList | null, kind: "photo" | "document" | "receipt") {
    if (!list?.length) return;
    setBusy(true);
    let ok = 0;
    try {
      for (const file of Array.from(list)) {
        const up = await uploadFinFile(companyId, entity, file);
        if ("error" in up) {
          toast.error(up.error);
          continue;
        }
        const r = await addFinFile({
          entity_type: entity.type,
          entity_id: entity.id,
          unit_id: unitId ?? null,
          kind,
          doc_type: kind === "photo" ? null : isReceiptEntity ? "recibo" : docType,
          title: kind === "photo" ? null : title.trim() || file.name,
          path: up.path,
          mime_type: file.type || null,
          size_bytes: file.size,
        });
        if (!r.ok) toast.error(r.message);
        else ok++;
      }
    } finally {
      setBusy(false);
      setTitle("");
    }
    if (ok) {
      toast.success(ok === 1 ? "Archivo subido" : `${ok} archivos subidos`);
      router.refresh();
    }
  }

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>, msg: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error((r as { message: string }).message);
      toast.success(msg);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-5">
      {mode !== "documents" && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Fotos ({photos.length})</h3>
            <input ref={photoRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void handle(e.target.files, "photo"); e.target.value = ""; }} />
            <Button size="sm" variant="outline" disabled={busy} onClick={() => photoRef.current?.click()}>
              {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <ImagePlus className="mr-1 size-4" />} Subir fotos
            </Button>
          </div>
          {photos.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
              Sin fotos. La primera que subas queda como foto principal.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {photos.map((f) => (
                <div key={f.id} className={cn("group relative aspect-[4/3] overflow-hidden rounded-md border bg-muted", f.is_cover && "ring-2 ring-primary")}>
                  {f.url && (
                    <button type="button" className="absolute inset-0" onClick={() => setLightbox(f)} aria-label="Ver foto">
                      <Image src={f.url} alt="" fill sizes="200px" className="object-cover" unoptimized />
                    </button>
                  )}
                  {f.is_cover && <Badge className="absolute left-1 top-1 text-[10px]">Principal</Badge>}
                  <div className="absolute bottom-1 right-1 hidden gap-1 group-hover:flex">
                    {!f.is_cover && entity.type === "unit" && (
                      <Button size="icon" variant="secondary" className="size-7" title="Usar como principal" disabled={pending}
                        onClick={() => act(() => setCoverPhoto(f.id), "Foto principal actualizada")}>
                        <Star className="size-3.5" />
                      </Button>
                    )}
                    <Button size="icon" variant="secondary" className="size-7 text-destructive" title="Eliminar" disabled={pending}
                      onClick={() => act(() => deleteFinFile(f.id), "Foto eliminada")}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {mode !== "photos" && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{isReceiptEntity ? "Comprobantes" : "Documentación"} ({docs.length})</h3>
          <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-2">
            {!isReceiptEntity && (
              <div className="w-44">
                <SimpleSelect
                  value={docType}
                  onChange={setDocType}
                  options={Object.entries(DOC_TYPE_LABEL).map(([value, label]) => ({ value, label }))}
                />
              </div>
            )}
            <Input className="h-9 max-w-xs" placeholder="Nombre (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input ref={docRef} type="file" accept="image/*,application/pdf" multiple className="hidden"
              onChange={(e) => { void handle(e.target.files, isReceiptEntity ? "receipt" : "document"); e.target.value = ""; }} />
            <Button size="sm" variant="outline" disabled={busy} onClick={() => docRef.current?.click()}>
              {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Upload className="mr-1 size-4" />} Adjuntar
            </Button>
            {!isReceiptEntity && isAdmin && (RESTRICTED_DOC_TYPES as readonly string[]).includes(docType) && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3" /> Sólo administradores
              </span>
            )}
          </div>
          {docs.length > 0 && (
            <ul className="flex flex-col divide-y rounded-md border">
              {docs.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2 bg-card px-3 py-2 text-sm">
                  <a href={f.url ?? "#"} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 hover:underline">
                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{f.title || "Documento"}</span>
                    {f.doc_type && <Badge variant="secondary" className="text-[10px]">{DOC_TYPE_LABEL[f.doc_type as keyof typeof DOC_TYPE_LABEL] ?? f.doc_type}</Badge>}
                    {f.restricted && <Lock className="size-3 text-muted-foreground" />}
                  </a>
                  <div className="flex shrink-0 gap-1">
                    {isAdmin && (
                      <Button size="icon" variant="ghost" className="size-7" disabled={pending}
                        title={f.restricted ? "Visible sólo para administradores · click para que lo vean los gerentes" : "Restringir a administradores"}
                        onClick={() => act(() => setFileRestricted(f.id, !f.restricted), f.restricted ? "Ahora lo ven los gerentes" : "Sólo administradores")}>
                        {f.restricted ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                      </Button>
                    )}
                    <Button size="icon" variant="ghost" className="size-7 text-destructive" disabled={pending}
                      onClick={() => act(() => deleteFinFile(f.id), "Archivo eliminado")} aria-label="Eliminar">
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <Dialog open={!!lightbox} onOpenChange={(o) => !o && setLightbox(null)}>
        <DialogContent className="max-w-4xl p-2">
          <DialogTitle className="sr-only">Foto</DialogTitle>
          {lightbox?.url && (
            <div className="relative aspect-[4/3] w-full">
              <Image src={lightbox.url} alt="" fill sizes="900px" className="object-contain" unoptimized />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
