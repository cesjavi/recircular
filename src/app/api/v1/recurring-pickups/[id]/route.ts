import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { updateRecurringPickupSchema } from "@/lib/validation/routes";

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

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(
      400,
      "INVALID_ID",
      "Identificador de recurrencia inválido.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de recurrencias no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(
      400,
      "INVALID_JSON",
      "El cuerpo debe ser JSON válido.",
      requestId
    );
  }

  const parsed = updateRecurringPickupSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Actualización de recurrencia inválida.",
      requestId
    );
  }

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
