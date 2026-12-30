import Link from "next/link";
import type { ReactNode } from "react";

/** Aviso común de las pantallas que necesitan sesión. */
export function LoginRequired({
  title,
  children,
  linkLabel = "Ingresar a ReCircular",
  secondary,
}: {
  title: string;
  children: ReactNode;
  linkLabel?: string;
  secondary?: { href: string; label: string };
}) {
  return (
    <section className="card-surface space-y-4 rounded-2xl p-5 sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
        {children}
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/ingresar"
          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
        >
          {linkLabel}
        </Link>
        {secondary ? (
          <Link
            href={secondary.href}
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
          >
            {secondary.label}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
