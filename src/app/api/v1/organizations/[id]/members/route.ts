import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  getRequestAuthContext,
  hasOrgRole,
  isModeratorOrAdmin,
} from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import {
  toOrganizationInvitationDto,
  toOrganizationMemberDto,
} from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { inviteMemberSchema, uuidSchema } from "@/lib/validation/auth-orgs";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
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

  const canView =
    hasOrgRole(ctx, parsedId.data, ["owner", "dispatcher"]) ||
    isModeratorOrAdmin(ctx);

  if (!canView) {
    return jsonError(
      403,
      "FORBIDDEN",
      "No tenés permisos para consultar miembros de esta organización.",
      requestId
    );
  }

  const [membersRes, invitationsRes] = await Promise.all([
    ctx.supabase
      .from("organization_members")
      .select("organization_id, user_id, role, status, created_at, updated_at")
      .eq("organization_id", parsedId.data)
      .order("created_at", { ascending: true }),
    ctx.supabase
      .from("organization_invitations")
      .select("id, organization_id, email, role, status, expires_at, created_at")
      .eq("organization_id", parsedId.data)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (membersRes.error) {
    return jsonFromDatabaseError(membersRes.error, requestId);
  }
  if (invitationsRes.error) {
    return jsonFromDatabaseError(invitationsRes.error, requestId);
  }

  return jsonOk(
    {
      data: {
        members: (membersRes.data ?? []).map(toOrganizationMemberDto),
        invitations: (invitationsRes.data ?? []).map(toOrganizationInvitationDto),
      },
    },
    requestId,
    200
  );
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

  if (!hasOrgRole(ctx, parsedId.data, ["owner"])) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo un propietario activo de la organización puede emitir invitaciones.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = inviteMemberSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de invitación inválidos.",
      requestId
    );
  }

  const rawToken = randomBytes(24).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(
    Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await ctx.supabase
    .from("organization_invitations")
    .insert({
      organization_id: parsedId.data,
      email: parsed.data.email,
      role: parsed.data.role,
      token_hash: tokenHash,
      status: "pending",
      invited_by: ctx.user.id,
      expires_at: expiresAt,
    })
    .select("id, organization_id, email, role, status, expires_at, created_at")
    .single();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  // En P03 no se envían emails reales sin autorización; se devuelve el token de un solo uso
  // únicamente en la respuesta 201 al owner para entrega controlada (nunca se persiste en claro).
  return jsonOk(
    {
      data: {
        invitation: toOrganizationInvitationDto(data),
        invitationToken: rawToken,
      },
    },
    requestId,
    201
  );
}
