import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createRouteSchema,
  toCooperativeRouteDto,
  type RawRouteRow,
} from "@/lib/validation/routes";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de recorridos no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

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

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de recorridos no está configurado en este entorno.",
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

  const parsed = createRouteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos para crear recorrido.",
      requestId
    );
  }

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
