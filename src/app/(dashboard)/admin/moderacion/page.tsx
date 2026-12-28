import type { Metadata } from "next";
import Link from "next/link";
import {
  AdminModerationPanel,
  type AdminReportRowDto,
} from "@/features/moderation/admin-moderation-panel";
import { getRequestAuthContext, isModeratorOrAdmin } from "@/lib/http/auth";

export const metadata: Metadata = {
  title: "Moderación y reportes",
  description:
    "Panel restringido para resolución auditada de reportes de abuso y ocultamiento de publicaciones.",
};

export const dynamic = "force-dynamic";

export default async function AdminModerationPage() {
  const ctx = await getRequestAuthContext();

  if (!ctx?.user || !isModeratorOrAdmin(ctx)) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6">
        <h1 className="text-xl font-bold">Acceso restringido</h1>
        <p className="text-sm text-[var(--color-ink-muted)]">
          Esta sección requiere rol de moderador o administrador en{" "}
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
    .from("abuse_reports")
    .select(
      "id, listing_id, category, details, status, resolution_notes, resolved_at, created_at, listings(title, status)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  interface RawReportRow {
    id: string;
    listing_id: string;
    category: string;
    details: string | null;
    status: string;
    resolution_notes: string | null;
    resolved_at: string | null;
    created_at: string;
    listings?: { title: string; status: string } | { title: string; status: string }[] | null;
  }

  const initialReports: AdminReportRowDto[] = (
    (data ?? []) as unknown as RawReportRow[]
  ).map((row) => {
    const listingRel = Array.isArray(row.listings)
      ? row.listings[0]
      : row.listings;
    return {
      id: row.id,
      listingId: row.listing_id,
      listingTitle: listingRel?.title ?? null,
      listingStatus: listingRel?.status ?? null,
      category: row.category,
      details: row.details,
      status: row.status,
      resolutionNotes: row.resolution_notes,
      resolvedAt: row.resolved_at,
      createdAt: row.created_at,
    };
  });

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Moderación y reportes de abuso
        </h1>
        <p className="max-w-2xl text-sm text-[var(--color-ink-muted)]">
          Cada resolución u ocultamiento registra actor, acción y motivo en auditoría inmutable (
          <code>events</code>).
        </p>
      </header>

      <AdminModerationPanel initialReports={initialReports} />
    </div>
  );
}
