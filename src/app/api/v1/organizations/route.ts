import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { createOrganizationSchema } from "@/lib/validation/auth-orgs";
import type { Json } from "@/types";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);

  if (!ctx) {
    return jsonError(
      503,
      "AUTH_NOT_CONFIGURED",
      "El servicio de datos no está configurado en este entorno.",
      requestId
    );
  }

  const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? 20);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.trunc(limitParam), 1), 100)
    : 20;

  const { data, error } = await ctx.supabase
    .from("organizations")
    .select(
      "id, name, type, verification_status, verified_at, contact_public, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    {
      data: (data ?? []).map(toOrganizationPublicDto),
    },
    requestId,
    200
  );
}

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
    createOrganizationSchema,
    "Datos de organización inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  // Siempre nace pendiente: sin autoverificación ni privilegios operativos automáticos.
  const { data, error } = await ctx.supabase
    .from("organizations")
    .insert({
      name: parsed.data.name,
      type: parsed.data.type,
      contact_public: (parsed.data.contactPublic ?? {}) as NonNullable<Json>,
      verification_status: "pending",
      created_by: ctx.user.id,
    })
    .select(
      "id, name, type, verification_status, verified_at, contact_public, created_at"
    )
    .single();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: toOrganizationPublicDto(data) }, requestId, 201);
}
