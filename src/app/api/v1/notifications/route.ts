import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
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

  const unreadOnly = request.nextUrl.searchParams.get("unreadOnly") === "true";
  let query = ctx.supabase
    .from("notifications")
    .select("id, type, entity_type, entity_id, title, body, read_at, created_at")
    .eq("user_id", ctx.user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (unreadOnly) {
    query = query.is("read_at", null);
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const items = (data ?? []).map((row) => ({
    id: row.id,
    type: row.type,
    entityType: row.entity_type,
    entityId: row.entity_id,
    title: row.title,
    body: row.body,
    readAt: row.read_at,
    createdAt: row.created_at,
  }));

  return jsonOk({ data: items }, requestId, 200);
}
