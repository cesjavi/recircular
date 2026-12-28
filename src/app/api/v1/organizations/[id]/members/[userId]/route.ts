import type { NextRequest } from "next/server";
import {
  getRequestAuthContext,
  hasOrgRole,
  hasPlatformRole,
} from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { toOrganizationMemberDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { updateMemberSchema, uuidSchema } from "@/lib/validation/auth-orgs";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; userId: string }>;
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

  const { id, userId } = await params;
  const parsedOrgId = uuidSchema.safeParse(id);
  const parsedUserId = uuidSchema.safeParse(userId);
  if (!parsedOrgId.success || !parsedUserId.success) {
    return jsonError(400, "INVALID_ID", "Identificador inválido.", requestId);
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

  const canManage =
    hasOrgRole(ctx, parsedOrgId.data, ["owner"]) || hasPlatformRole(ctx, "admin");
  if (!canManage) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo un propietario activo de la organización puede gestionar roles.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = updateMemberSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de membresía inválidos.",
      requestId
    );
  }

  // Evitar dejar una organización sin ningún propietario activo.
  const removingOwnerPrivilege =
    (parsed.data.role !== undefined && parsed.data.role !== "owner") ||
    (parsed.data.status !== undefined && parsed.data.status !== "active");

  if (removingOwnerPrivilege) {
    const { data: activeOwners, error: ownersErr } = await ctx.supabase
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", parsedOrgId.data)
      .eq("role", "owner")
      .eq("status", "active");

    if (ownersErr) {
      return jsonFromDatabaseError(ownersErr, requestId);
    }

    const owners = activeOwners ?? [];
    if (owners.length === 1 && owners[0]?.user_id === parsedUserId.data) {
      return jsonError(
        422,
        "LAST_OWNER_REQUIRED",
        "No podés revocar o degradar al único propietario activo de la organización.",
        requestId
      );
    }
  }

  const { data, error } = await ctx.supabase
    .from("organization_members")
    .update({
      ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    })
    .eq("organization_id", parsedOrgId.data)
    .eq("user_id", parsedUserId.data)
    .select("organization_id, user_id, role, status, created_at, updated_at")
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Membresía no encontrada.", requestId);
  }

  return jsonOk({ data: toOrganizationMemberDto(data) }, requestId, 200);
}
