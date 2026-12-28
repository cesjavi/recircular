import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Mis retiros",
  description:
    "Seguimiento de reservas, retiros en calle y recepciones en compostera con trazabilidad transaccional.",
};

export default function PickupsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Mis retiros</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Acá vas a seguir tus publicaciones reservadas, retiros asignados en campo y recepciones
          confirmadas en compostera.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6">
        <h2 className="text-lg font-bold">Sin retiros activos todavía</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Iniciá sesión una vez habilitada la autenticación (P03) y el flujo transaccional de
          reservas y retiros (P08–P09). La vista de campo para recuperadores estará optimizada para
          operar con una mano en 1–2 toques, separando peso estimado de peso medido.
        </p>
        <div className="mt-4">
          <Link
            href="/mapa"
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
          >
            Ir al mapa y listado
          </Link>
        </div>
      </section>
    </div>
  );
}
