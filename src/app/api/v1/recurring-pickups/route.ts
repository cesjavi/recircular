import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createRecurringPickupSchema,
  toRecurringPickupDto,
  type RawRecurringPickupRow,
} from "@/lib/validation/routes";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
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

  const parsed = createRecurringPickupSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de recurrencia inválidos.",
      requestId
    );
  }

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
