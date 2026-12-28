import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { toOrganizationPublicDto } from "@/lib/http/organization-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { createOrganizationSchema } from "@/lib/validation/auth-orgs";
import type { Json } from "@/types";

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

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = createOrganizationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de organización inválidos.",
      requestId
    );
  }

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
