"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { cn } from "@/lib/utils";

/** Selector del Inicio: 0 km / Planes de ahorro ↔ Usados. Se recuerda por navegador. */
export function HomeModeSwitch({ mode }: { mode: "general" | "usados" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (m: "general" | "usados") =>
    start(() => {
      document.cookie = `inicio_modo=${m}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      router.push(`?modo=${m}`);
      router.refresh();
    });
  return (
    <div className={cn("flex rounded-lg border bg-card p-0.5 text-sm", pending && "opacity-60")} role="tablist" aria-label="Unidad de negocio">
      {(
        [
          ["general", "0 km / Planes de ahorro"],
          ["usados", "Usados"],
        ] as const
      ).map(([k, l]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={mode === k}
          onClick={() => mode !== k && go(k)}
          className={cn(
            "rounded-md px-3 py-1.5 transition-colors",
            mode === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
