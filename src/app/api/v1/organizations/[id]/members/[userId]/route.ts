import type { NextRequest } from "next/server";
import { hasOrgRole, hasPlatformRole } from "@/lib/http/auth";
import { toOrganizationMemberDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { updateMemberSchema, uuidSchema } from "@/lib/validation/auth-orgs";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; userId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id, userId } = await params;
  const parsedOrgId = uuidSchema.safeParse(id);
  const parsedUserId = uuidSchema.safeParse(userId);
  if (!parsedOrgId.success || !parsedUserId.success) {
    return jsonError(400, "INVALID_ID", "Identificador inválido.", requestId);
  }

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de datos no está configurado en este entorno.",
    "AUTH_NOT_CONFIGURED"
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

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

  const parsed = await parseJsonBody(
    request,
    updateMemberSchema,
    "Datos de membresía inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
