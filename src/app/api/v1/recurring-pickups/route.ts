import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createRecurringPickupSchema,
  toRecurringPickupDto,
  type RawRecurringPickupRow,
} from "@/lib/validation/routes";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const auth = await requireUser(
    request,
    requestId,
    "El servicio de recurrencias no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data, error } = await ctx.supabase
    .from("recurring_pickups")
    .select(
      "id, author_id, org_id, cooperative_org_id, material_id, title, description, estimated_kg, timezone, days_of_week, window_start_local, window_end_local, status, next_run_at, last_generated_at, created_at, organizations:cooperative_org_id(name), materials(code, name_es)"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const items = ((data ?? []) as unknown as RawRecurringPickupRow[]).map(
    toRecurringPickupDto
  );
  return jsonOk({ data: items }, requestId, 200);
}

export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de recurrencias no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    createRecurringPickupSchema,
    "Datos de recurrencia inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  const { data, error } = await ctx.supabase.rpc("create_recurring_pickup", {
    p_cooperative_org_id: input.cooperativeOrgId,
    p_material_code: input.materialCode,
    p_title: input.title,
    p_description: input.description ?? (null as unknown as string),
    p_estimated_kg: input.estimatedKg,
    p_days_of_week: input.daysOfWeek,
    p_window_start_local: input.windowStartLocal,
    p_window_end_local: input.windowEndLocal,
    p_timezone: input.timezone,
    p_lat: input.lat,
    p_lon: input.lon,
    p_address: input.address,
    p_pickup_notes: input.pickupNotes ?? undefined,
    p_org_id: input.orgId ?? undefined,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 201);
}
