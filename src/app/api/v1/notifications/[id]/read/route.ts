import type { NextRequest } from "next/server";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { parseId, rejectCrossOrigin, requireUser } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de notificación inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const nowIso = new Date().toISOString();
  const { data, error } = await ctx.supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("id", parsedId.data)
    .eq("user_id", ctx.user.id)
    .select("id, read_at")
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Notificación no encontrada.", requestId);
  }

  return jsonOk(
    { data: { id: data.id, readAt: data.read_at } },
    requestId,
    200
  );
}
