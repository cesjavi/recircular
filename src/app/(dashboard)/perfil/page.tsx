import type { Metadata } from "next";
import Link from "next/link";
import { ProfileWorkspace } from "@/features/organizations/profile-workspace";
import { getRequestAuthContext } from "@/lib/http/auth";
import { deriveUiPermissions } from "@/lib/permissions";
import type { MeDto } from "@/lib/validation/auth-orgs";

export const metadata: Metadata = {
  title: "Perfil y roles",
  description:
    "Gestión de cuenta, organizaciones verificadas y controles de privacidad en ReCircular.",
};

export const dynamic = "force-dynamic";

const ROLES = [
  {
    name: "Vecino / Comercio / Consorcio",
    detail:
      "Publica orgánicos separados en origen, sigue retiros y consulta puntos aproximados.",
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

export default async function ProfilePage() {
  const ctx = await getRequestAuthContext();

  if (ctx?.user) {
    const [profileRes, prefsRes] = await Promise.all([
      ctx.supabase
        .from("profiles")
        .select("id, display_name, status")
        .eq("id", ctx.user.id)
        .maybeSingle(),
      ctx.supabase
        .from("profile_preferences")
        .select("email_notifications_opt_in, preferred_timezone")
        .eq("user_id", ctx.user.id)
        .maybeSingle(),
    ]);

    const initialMe: MeDto = {
      id: ctx.user.id,
      email: ctx.user.email,
      displayName: profileRes.data?.display_name ?? "Usuario ReCircular",
      status: profileRes.data?.status ?? "active",
      preferences: {
        emailNotificationsOptIn:
          prefsRes.data?.email_notifications_opt_in ?? false,
        preferredTimezone:
          prefsRes.data?.preferred_timezone ?? "America/Argentina/Buenos_Aires",
      },
      platformRoles: ctx.platformRoles,
      memberships: ctx.memberships,
    };

    const uiPermissions = deriveUiPermissions({
      isAuthenticated: true,
      platformRoles: ctx.platformRoles,
      memberships: ctx.memberships,
    });

    return (
      <div className="space-y-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Perfil y organizaciones
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Tus permisos reales se verifican en servidor y mediante políticas RLS en PostgreSQL.
          </p>
        </header>

        <ProfileWorkspace initialMe={initialMe} uiPermissions={uiPermissions} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Perfil y organizaciones
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          La pertenencia a organizaciones y su verificación se controlan siempre en base de datos
          mediante RLS; ningún usuario puede autoasignarse permisos operativos.
        </p>
      </header>

      <section className="card-surface rounded-2xl p-5 sm:p-6">
        <h2 className="text-lg font-bold">Sesión no iniciada</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Iniciá sesión o creá una cuenta para administrar tu perfil, solicitar el alta de una
          organización o aceptar invitaciones por rol.
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link
            href="/ingresar"
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
          >
            Ir a acceso de cuenta
          </Link>
          <Link
            href="/composteras"
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
          >
            Composteras
          </Link>
          <Link
            href="/impacto"
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
          >
            Trazabilidad e impacto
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
              className="card-surface rounded-2xl p-4 sm:p-5"
            >
              <h3 className="text-base font-semibold text-[var(--color-ink)]">
                {role.name}
              </h3>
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
