import type { NextRequest } from "next/server";
import {
  getRequestAuthContext,
  hasOrgRole,
  hasPlatformRole,
} from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  toCompostSitePublicDto,
  updateCompostSiteSchema,
} from "@/lib/validation/compost-sites";
import type { Json } from "@/types";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de compostera inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }

  const { data, error } = await ctx.supabase
    .from("compost_sites")
    .select(
      "id, org_id, name, verification_status, active, restrictions, operating_hours, timezone, public_location, created_at"
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Compostera no encontrada o no visible.", requestId);
  }

  return jsonOk({ data: toCompostSitePublicDto(data) }, requestId, 200);
}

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
    return jsonError(400, "INVALID_ID", "Identificador de compostera inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const { data: existing, error: findErr } = await ctx.supabase
    .from("compost_sites")
    .select("id, org_id")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (findErr) {
    return jsonFromDatabaseError(findErr, requestId);
  }
  if (!existing) {
    return jsonError(404, "NOT_FOUND", "Compostera no encontrada.", requestId);
  }

  const canEdit =
    hasOrgRole(ctx, existing.org_id, ["owner", "operator"]) ||
    hasPlatformRole(ctx, "admin");
  if (!canEdit) {
    return jsonError(
      403,
      "FORBIDDEN",
      "No tenés permisos para editar esta compostera.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = updateCompostSiteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos.",
      requestId
    );
  }

  const input = parsed.data;
  const { data, error } = await ctx.supabase
    .from("compost_sites")
    .update({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      ...(input.restrictions !== undefined ? { restrictions: input.restrictions } : {}),
      ...(input.operatingHours !== undefined
        ? { operating_hours: input.operatingHours as NonNullable<Json> }
        : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
    })
    .eq("id", parsedId.data)
    .select(
      "id, org_id, name, verification_status, active, restrictions, operating_hours, timezone, public_location, created_at"
    )
    .single();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: toCompostSitePublicDto(data) }, requestId, 200);
}
