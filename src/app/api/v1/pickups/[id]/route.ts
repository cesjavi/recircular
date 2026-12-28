import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { toPickupDto, type RawPickupRow } from "@/lib/validation/pickups";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de retiro inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const { data, error } = await ctx.supabase
    .from("pickups")
    .select(
      "id, request_id, listing_id, assigned_org_id, assigned_user_id, site_id, slot_id, reserved_kg, scheduled_from, scheduled_to, status, collected_kg, measurement_method, collected_at, exception_reason, created_at, listings(title, estimated_kg), compost_sites(name)"
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Retiro no encontrado o no visible.", requestId);
  }

  return jsonOk(
    { data: toPickupDto(data as unknown as RawPickupRow) },
    requestId,
    200
  );
}
