import type { Metadata } from "next";
import Link from "next/link";
import { RoutesWorkspace } from "@/features/routes/routes-workspace";

export const metadata: Metadata = {
  title: "Rutas y recurrencias",
  description:
    "Coordinación cooperativa de retiros recurrentes y recorridos con orden manual, heurística opcional y confirmación explícita de disponibilidad.",
};

export default function RoutesPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Rutas y recurrencias cooperativas
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Armá recorridos respetando capacidad de carga (kg), ventanas
            horarias locales y confirmación explícita de disponibilidad del
            recuperador asignado.
          </p>
        </div>
        <Link
          href="/mis-retiros"
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold hover:bg-[var(--color-surface-muted)]"
        >
          Volver a Mis retiros
        </Link>
      </header>

      <RoutesWorkspace />
    </div>
  );
}
