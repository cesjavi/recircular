import type { NextRequest } from "next/server";
import {
  getRequestAuthContext,
  hasOrgRole,
  hasPlatformRole,
} from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  toCompostSitePublicDto,
  updateCompostSiteSchema,
} from "@/lib/validation/compost-sites";
import type { Json } from "@/types";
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

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = parseId(id, "Identificador de compostera inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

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

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de compostera inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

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

  const parsed = await parseJsonBody(
    request,
    updateCompostSiteSchema,
    "Datos inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
