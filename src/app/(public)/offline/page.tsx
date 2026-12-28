import type { Metadata } from "next";
import Link from "next/link";
import { WifiOffIcon } from "@/components/icons";
import { OfflineRetryButton } from "@/features/offline/offline-retry-button";

export const metadata: Metadata = {
  title: "Sin conexión",
  description: "Estado sin conexión de ReCircular.",
};

export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-xl space-y-5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6">
      <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]">
        <WifiOffIcon className="h-6 w-6" />
      </div>

      <h1 className="text-2xl font-bold tracking-tight">Sin conexión a internet</h1>
      <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
        ReCircular necesita conexión activa para consultar cupos actualizados, confirmar reservas y
        registrar retiros o recepciones sin conflictos. Por privacidad, no almacenamos sesiones ni
        direcciones privadas en caché del navegador.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <OfflineRetryButton />
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
        >
          Volver al inicio
        </Link>
      </div>
    </div>
  );
}
