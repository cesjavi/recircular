import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { confirmRouteAvailabilitySchema } from "@/lib/validation/routes";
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
 * POST /api/v1/routes/:id/confirm
 * Confirmación explícita de disponibilidad por el recuperador asignado.
 * Garantiza que la plataforma nunca imponga rutas ni cargas sin consentimiento.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de recorrido inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de recorridos no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    confirmRouteAvailabilitySchema,
    "Confirmación inválida.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase.rpc("confirm_route_availability", {
    p_route_id: parsedId.data,
    p_confirmed: parsed.data.confirmed,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
