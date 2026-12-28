import type { NextRequest } from "next/server";
import { getRequestAuthContext, isModeratorOrAdmin } from "@/lib/http/auth";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import type { VerificationStatus } from "@/types";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set<VerificationStatus>([
  "pending",
  "verified",
  "rejected",
  "suspended",
]);

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);

  if (!ctx) {
    return jsonError(
      503,
      "AUTH_NOT_CONFIGURED",
      "El servicio de datos no está configurado en este entorno.",
      requestId
    );
  }

  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  if (!isModeratorOrAdmin(ctx)) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Se requiere rol de moderación o administración de plataforma.",
      requestId
    );
  }

  const statusParam = request.nextUrl.searchParams.get("status");
  let query = ctx.supabase
    .from("organizations")
    .select(
      "id, name, type, verification_status, verified_at, contact_public, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (statusParam && ALLOWED_STATUSES.has(statusParam as VerificationStatus)) {
    query = query.eq("verification_status", statusParam as VerificationStatus);
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    {
      data: (data ?? []).map(toOrganizationPublicDto),
    },
    requestId,
    200
  );
}
