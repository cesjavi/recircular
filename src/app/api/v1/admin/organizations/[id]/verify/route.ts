import type { NextRequest } from "next/server";
import { hasPlatformRole } from "@/lib/http/auth";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { adminVerifyOrganizationSchema } from "@/lib/validation/auth-orgs";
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

export async function POST(request: NextRequest, { params }: RouteParams) {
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

  if (!hasPlatformRole(ctx, "admin")) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo un administrador de plataforma puede verificar o suspender organizaciones.",
      requestId
    );
  }

  const parsed = await parseJsonBody(
    request,
    adminVerifyOrganizationSchema,
    "Datos de verificación inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase.rpc("admin_verify_organization", {
    p_organization_id: parsedId.data,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: toOrganizationPublicDto(data) }, requestId, 200);
}
