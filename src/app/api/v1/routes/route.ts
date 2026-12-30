import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createRouteSchema,
  toCooperativeRouteDto,
  type RawRouteRow,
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
    "El servicio de recorridos no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const serviceDate = request.nextUrl.searchParams.get("service_date");
  let query = ctx.supabase
    .from("routes")
    .select(
      "id, cooperative_org_id, coordinator_id, assigned_collector_id, collector_availability_confirmed, collector_confirmed_at, service_date, timezone, max_load_kg, planned_load_kg, ordering_mode, status, notes, created_at, organizations:cooperative_org_id(name), route_stops(id, route_id, pickup_id, stop_order, planned_kg, window_from, window_to, status, exception_reason, pickups(listings(title), compost_sites(name)))"
    )
    .order("service_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(40);

  if (serviceDate && /^\d{4}-\d{2}-\d{2}$/.test(serviceDate)) {
    query = query.eq("service_date", serviceDate);
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const items = ((data ?? []) as unknown as RawRouteRow[]).map(
    toCooperativeRouteDto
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
    "El servicio de recorridos no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    createRouteSchema,
    "Datos inválidos para crear recorrido.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  const { data, error } = await ctx.supabase.rpc("create_cooperative_route", {
    p_cooperative_org_id: input.cooperativeOrgId,
    p_service_date: input.serviceDate,
    p_max_load_kg: input.maxLoadKg,
    p_assigned_collector_id: input.assignedCollectorId ?? undefined,
    p_ordering_mode: input.orderingMode,
    p_notes: input.notes ?? undefined,
    p_timezone: input.timezone,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const route = toCooperativeRouteDto({
    ...(data as unknown as RawRouteRow),
    route_stops: [],
  });
  return jsonOk({ data: route }, requestId, 201);
}
