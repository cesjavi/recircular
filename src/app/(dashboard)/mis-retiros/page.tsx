import type { Metadata } from "next";
import Link from "next/link";
import { PickupsWorkspace } from "@/features/pickups/pickups-workspace";

export const metadata: Metadata = {
  title: "Mis retiros",
  description:
    "Seguimiento de reservas, retiros en calle en 1–2 toques y recepciones en compostera con trazabilidad transaccional.",
};

export default function PickupsPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Mis retiros</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Seguimiento operativo de reservas confirmadas, puntos de encuentro temporales y registro
            de retiro en calle separando peso estimado de peso medido.
          </p>
        </div>
        <Link
          href="/rutas"
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold hover:bg-[var(--color-surface-muted)]"
        >
          Rutas y recurrencias
        </Link>
      </header>

      <PickupsWorkspace />
    </div>
  );
}
