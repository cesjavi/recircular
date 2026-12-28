import type { NextRequest } from "next/server";
import { getRequestAuthContext, hasOrgRole } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createCompostSiteSchema,
  toCompostSitePublicDto,
} from "@/lib/validation/compost-sites";
import type { Json } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);

  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }

  const limitRaw = Number(request.nextUrl.searchParams.get("limit") ?? 20);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100)
    : 20;

  // Solo columnas públicas sanitizadas; RLS oculta sitios no verificados a terceros.
  const { data, error } = await ctx.supabase
    .from("compost_sites")
    .select(
      "id, org_id, name, verification_status, active, restrictions, operating_hours, timezone, public_location, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    { data: (data ?? []).map(toCompostSitePublicDto) },
    requestId,
    200
  );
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
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = createCompostSiteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de compostera inválidos.",
      requestId
    );
  }

  const input = parsed.data;
  if (!hasOrgRole(ctx, input.orgId, ["owner", "operator"])) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo el propietario u operador activo de la organización puede dar de alta una compostera.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase.rpc(
    "create_compost_site_with_private_location",
    {
      p_org_id: input.orgId,
      p_name: input.name,
      p_lat: input.location.lat,
      p_lon: input.location.lon,
      p_address: input.address,
      p_access_instructions: input.accessInstructions ?? undefined,
      p_restrictions: input.restrictions ?? undefined,
      p_operating_hours: (input.operatingHours ?? {}) as NonNullable<Json>,
      p_timezone: input.timezone ?? "America/Argentina/Buenos_Aires",
    }
  );

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const created = Array.isArray(data) ? data[0] : data;
  if (!created) {
    return jsonError(500, "INTERNAL_ERROR", "No se pudo crear la compostera.", requestId);
  }

  return jsonOk({ data: toCompostSitePublicDto(created) }, requestId, 201);
}
