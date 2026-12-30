import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { parseId, requireUser } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/v1/pickups/:id/meeting-point
 * Devuelve dirección y coordenadas precisas SOLO a intervinientes autorizados
 * durante la ventana activa del retiro (scheduled/assigned/collected), sin caché ni logs.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = parseId(id, "Identificador de retiro inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data, error } = await ctx.supabase.rpc("get_pickup_meeting_point", {
    p_pickup_id: parsedId.data,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
