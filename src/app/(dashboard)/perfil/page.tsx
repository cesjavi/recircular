import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Perfil y roles",
  description:
    "Gestión de cuenta, organizaciones verificadas y controles de privacidad en ReCircular.",
};

const ROLES = [
  {
    name: "Vecino / Comercio / Consorcio",
    detail: "Publica orgánicos separados en origen, sigue retiros y consulta puntos aproximados.",
  },
  {
    name: "Cooperativa y Recuperador",
    detail:
      "Con verificación real y cobertura acordada, solicita retiros, asigna recuperadores y registra pesos.",
  },
  {
    name: "Operador de compostera / huerta",
    detail:
      "Declara materiales aceptados, cupos por ventana y confirma recepción aceptada o rechazada.",
  },
];

export default function ProfilePage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Perfil y organizaciones</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          La pertenencia a organizaciones y su verificación se controlan siempre en base de datos
          mediante RLS; ningún usuario puede autoasignarse permisos operativos.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6">
        <h2 className="text-lg font-bold">Sesión no iniciada</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          El inicio de sesión con Supabase Auth SSR, las invitaciones por rol y el panel de
          verificación auditada se implementan en P03.
        </p>
        <div className="mt-4">
          <Link
            href="/ingresar"
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
          >
            Ir a acceso de cuenta
          </Link>
        </div>
      </section>

      <section aria-labelledby="roles-heading" className="space-y-3">
        <h2 id="roles-heading" className="text-lg font-bold">
          Actores del circuito
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {ROLES.map((role) => (
            <article
              key={role.name}
              className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
            >
              <h3 className="text-base font-semibold text-[var(--color-ink)]">{role.name}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                {role.detail}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
