import type { NextRequest } from "next/server";
import { getRequestAuthContext, isModeratorOrAdmin } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }
  if (!isModeratorOrAdmin(ctx)) {
    return jsonError(
      403,
      "MODERATION_FORBIDDEN",
      "Solo moderadores o administradores pueden acceder a reportes de abuso.",
      requestId
    );
  }

  const statusFilter = request.nextUrl.searchParams.get("status");
  let query = ctx.supabase
    .from("abuse_reports")
    .select(
      "id, reporter_id, listing_id, category, details, status, reviewed_by, resolution_notes, resolved_at, created_at, listings(title, status)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (
    statusFilter &&
    ["open", "reviewing", "resolved", "dismissed"].includes(statusFilter)
  ) {
    query = query.eq(
      "status",
      statusFilter as "open" | "reviewing" | "resolved" | "dismissed"
    );
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  interface RawReport {
    id: string;
    reporter_id: string;
    listing_id: string;
    category: string;
    details: string | null;
    status: string;
    reviewed_by: string | null;
    resolution_notes: string | null;
    resolved_at: string | null;
    created_at: string;
    listings?: { title: string; status: string } | { title: string; status: string }[] | null;
  }

  const rows = (data ?? []) as unknown as RawReport[];
  const reports = rows.map((row) => {
    const listingRel = Array.isArray(row.listings)
      ? row.listings[0]
      : row.listings;
    return {
      id: row.id,
      reporterId: row.reporter_id,
      listingId: row.listing_id,
      listingTitle: listingRel?.title ?? null,
      listingStatus: listingRel?.status ?? null,
      category: row.category,
      details: row.details,
      status: row.status,
      reviewedBy: row.reviewed_by,
      resolutionNotes: row.resolution_notes,
      resolvedAt: row.resolved_at,
      createdAt: row.created_at,
    };
  });

  const summary = {
    total: reports.length,
    open: reports.filter((r) => r.status === "open").length,
    reviewing: reports.filter((r) => r.status === "reviewing").length,
    resolved: reports.filter((r) => r.status === "resolved").length,
    dismissed: reports.filter((r) => r.status === "dismissed").length,
  };

  return jsonOk({ data: reports, summary }, requestId, 200);
}
