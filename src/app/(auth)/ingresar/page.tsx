import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Ingresar",
  description: "Acceso a ReCircular mediante Supabase Auth SSR (disponible en P03).",
};

export default function SignInPage() {
  return (
    <div className="mx-auto max-w-lg space-y-5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6">
      <h1 className="text-2xl font-bold tracking-tight">Acceso a ReCircular</h1>
      <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
        La autenticación con Supabase Auth SSR, recuperación de cuenta y verificación de
        organizaciones se integrará en <strong>P03</strong>. Esta ruta queda reservada dentro del
        grupo <code className="rounded bg-[var(--color-surface-soft)] px-1.5 py-0.5">(auth)</code>.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
      >
        Volver al inicio
      </Link>
    </div>
  );
}
