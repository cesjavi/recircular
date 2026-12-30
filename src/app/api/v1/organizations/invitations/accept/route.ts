import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { toOrganizationMemberDto } from "@/lib/http/organization-mappers";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { acceptInvitationSchema } from "@/lib/validation/auth-orgs";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de datos no está configurado en este entorno.",
    "AUTH_NOT_CONFIGURED"
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    acceptInvitationSchema,
    "Token de invitación inválido.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");

  const { data, error } = await ctx.supabase.rpc("accept_organization_invitation", {
    p_token_hash: tokenHash,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: toOrganizationMemberDto(data) }, requestId, 200);
}
