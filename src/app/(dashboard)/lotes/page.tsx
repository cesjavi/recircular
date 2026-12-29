import type { Metadata } from "next";
import Link from "next/link";
import { CompostBatchesWorkspace } from "@/features/compost/batches-workspace";

export const metadata: Metadata = {
  title: "Lotes de compost y trazabilidad",
  description:
    "Panel de operador para trazabilidad origen-recepción-lote-destino, balance de masa y exportación autorizada sin automatizar decisiones sanitarias.",
};

export default function CompostBatchesPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Lotes de compost y balance de masa
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Trazabilidad completa desde recepciones aceptadas hasta compost
            terminado y distribuido, manteniendo siempre separados los kg
            orgánicos ingresados de los kg de compost producido.
          </p>
        </div>
        <Link
          href="/composteras"
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold hover:bg-[var(--color-surface-muted)]"
        >
          Ver composteras
        </Link>
      </header>

      <CompostBatchesWorkspace />
    </div>
  );
}
