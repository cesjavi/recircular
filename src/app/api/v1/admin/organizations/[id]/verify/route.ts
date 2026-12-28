import type { NextRequest } from "next/server";
import { getRequestAuthContext, hasPlatformRole } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  adminVerifyOrganizationSchema,
  uuidSchema,
} from "@/lib/validation/auth-orgs";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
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
    return jsonError(400, "INVALID_ID", "Identificador de organización inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "AUTH_NOT_CONFIGURED",
      "El servicio de datos no está configurado en este entorno.",
      requestId
    );
  }

  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  if (!hasPlatformRole(ctx, "admin")) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo un administrador de plataforma puede verificar o suspender organizaciones.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = adminVerifyOrganizationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de verificación inválidos.",
      requestId
    );
  }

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
