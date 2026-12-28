import type { Metadata } from "next";
import Link from "next/link";
import { AdminOrgPanel } from "@/features/organizations/admin-org-panel";
import {
  getRequestAuthContext,
  hasPlatformRole,
  isModeratorOrAdmin,
} from "@/lib/http/auth";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";

export const metadata: Metadata = {
  title: "Administración de organizaciones",
  description:
    "Verificación administrativa auditada de organizaciones en ReCircular.",
};

export const dynamic = "force-dynamic";

export default async function AdminOrganizationsPage() {
  const ctx = await getRequestAuthContext();

  if (!ctx?.user || !isModeratorOrAdmin(ctx)) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6">
        <h1 className="text-xl font-bold">Acceso restringido</h1>
        <p className="text-sm text-[var(--color-ink-muted)]">
          Esta sección requiere una sesión activa con rol de moderación o administración en{" "}
          <code>platform_roles</code>.
        </p>
        <Link
          href="/perfil"
          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white"
        >
          Volver a perfil
        </Link>
      </div>
    );
  }

  const { data } = await ctx.supabase
    .from("organizations")
    .select(
      "id, name, type, verification_status, verified_at, contact_public, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Verificación de organizaciones
        </h1>
        <p className="max-w-2xl text-sm text-[var(--color-ink-muted)]">
          Cada cambio de estado queda registrado en auditoría append-only (<code>events</code>) y
          notifica a los propietarios de la organización.
        </p>
      </header>

      <AdminOrgPanel
        initialOrganizations={(data ?? []).map(toOrganizationPublicDto)}
        canVerify={hasPlatformRole(ctx, "admin")}
      />
    </div>
  );
}
