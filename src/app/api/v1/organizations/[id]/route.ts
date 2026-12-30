import type { NextRequest } from "next/server";
import {
  getRequestAuthContext,
  hasOrgRole,
  hasPlatformRole,
} from "@/lib/http/auth";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { updateOrganizationSchema } from "@/lib/validation/auth-orgs";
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

  const parsedId = parseId(id, "Identificador de organización inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "AUTH_NOT_CONFIGURED",
      "El servicio de datos no está configurado en este entorno.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase
    .from("organizations")
    .select(
      "id, name, type, verification_status, verified_at, contact_public, created_at"
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  if (!data) {
    return jsonError(404, "NOT_FOUND", "Organización no encontrada o no visible.", requestId);
  }

  return jsonOk({ data: toOrganizationPublicDto(data) }, requestId, 200);
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de organización inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de datos no está configurado en este entorno.",
    "AUTH_NOT_CONFIGURED"
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const canEdit =
    hasOrgRole(ctx, parsedId.data, ["owner"]) || hasPlatformRole(ctx, "admin");
  if (!canEdit) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo el propietario activo de la organización puede editarla.",
      requestId
    );
  }

  const parsed = await parseJsonBody(
    request,
    updateOrganizationSchema,
    "Datos inválidos para actualizar la organización.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase
    .from("organizations")
    .update({
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.contactPublic !== undefined
        ? { contact_public: parsed.data.contactPublic as NonNullable<Json> }
        : {}),
    })
    .eq("id", parsedId.data)
    .select(
      "id, name, type, verification_status, verified_at, contact_public, created_at"
    )
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Organización no encontrada.", requestId);
  }

  return jsonOk({ data: toOrganizationPublicDto(data) }, requestId, 200);
}
