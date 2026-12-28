import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { toPickupDto, type RawPickupRow } from "@/lib/validation/pickups";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de retiros no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const statusFilter = request.nextUrl.searchParams.get("status");
  let query = ctx.supabase
    .from("pickups")
    .select(
      "id, request_id, listing_id, assigned_org_id, assigned_user_id, site_id, slot_id, reserved_kg, scheduled_from, scheduled_to, status, collected_kg, measurement_method, collected_at, exception_reason, created_at, listings(title, estimated_kg), compost_sites(name)"
    )
    .order("scheduled_from", { ascending: true })
    .limit(50);

  if (
    statusFilter &&
    [
      "scheduled",
      "assigned",
      "collected",
      "delivered",
      "cancelled",
      "exception",
    ].includes(statusFilter)
  ) {
    query = query.eq(
      "status",
      statusFilter as
        | "scheduled"
        | "assigned"
        | "collected"
        | "delivered"
        | "cancelled"
        | "exception"
    );
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const items = ((data ?? []) as unknown as RawPickupRow[]).map(toPickupDto);
  return jsonOk({ data: items }, requestId, 200);
}
