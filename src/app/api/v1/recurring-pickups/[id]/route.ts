import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { updateRecurringPickupSchema } from "@/lib/validation/routes";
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

/**
 * PATCH /api/v1/recurring-pickups/:id
 * Pausar, reanudar, cancelar o ajustar zona horaria / ventana local de una recurrencia.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de recurrencia inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de recurrencias no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    updateRecurringPickupSchema,
    "Actualización de recurrencia inválida.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  const { data, error } = await ctx.supabase.rpc(
    "update_recurring_pickup_state",
    {
      p_recurring_id: parsedId.data,
      p_status: input.status,
      p_timezone: input.timezone,
      p_window_start_local: input.windowStartLocal,
      p_window_end_local: input.windowEndLocal,
      p_days_of_week: input.daysOfWeek,
    }
  );

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
