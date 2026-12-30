import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { assignPickupSchema } from "@/lib/validation/pickups";
import {
  parseId,
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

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

  const parsed = await parseJsonBody(
    request,
    assignPickupSchema,
    "Indicá un collectorUserId válido.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase.rpc("assign_pickup_collector", {
    p_pickup_id: parsedId.data,
    p_collector_user_id: parsed.data.collectorUserId,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    {
      data: {
        id: data.id,
        status: data.status,
        assignedUserId: data.assigned_user_id,
      },
    },
    requestId,
    200
  );
}
