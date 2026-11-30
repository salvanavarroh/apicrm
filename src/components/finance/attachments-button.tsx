"use client";

import { Paperclip } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { FilesPanel, type PanelFile } from "./files-panel";

/** Comprobantes (factura, recibo) de un gasto, un movimiento o una cuenta. */
export function AttachmentsButton({
  companyId,
  entity,
  unitId,
  files,
  isAdmin,
  title = "Comprobantes",
}: {
  companyId: string;
  entity: { type: "expense" | "movement" | "due" | "loan" | "supplier"; id: string };
  unitId?: string | null;
  files: PanelFile[];
  isAdmin: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        className="relative size-7"
        aria-label={title}
        title={files.length ? `${files.length} comprobante(s)` : "Adjuntar comprobante"}
        onClick={() => setOpen(true)}
      >
        <Paperclip className="size-3.5" />
        {files.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[9px] leading-tight text-primary-foreground">
            {files.length}
          </span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Factura, recibo o comprobante de pago (imagen o PDF).</DialogDescription>
          </DialogHeader>
          <FilesPanel companyId={companyId} entity={entity} unitId={unitId} files={files} isAdmin={isAdmin} mode="documents" />
        </DialogContent>
      </Dialog>
    </>
  );
}
