import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { cancelListingSchema } from "@/lib/validation/listings";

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
    return jsonError(400, "INVALID_ID", "Identificador de publicación inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  let reason: string | undefined;
  const rawBody = await request.text();
  if (rawBody.trim() !== "") {
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
    }
    const parsed = cancelListingSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        400,
        "INVALID_INPUT",
        parsed.error.issues[0]?.message ?? "Motivo de cancelación inválido.",
        requestId
      );
    }
    reason = parsed.data.reason;
  }

  const { data, error } = await ctx.supabase.rpc("cancel_listing", {
    p_listing_id: parsedId.data,
    p_reason: reason,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    {
      data: {
        id: data.id,
        status: data.status,
      },
    },
    requestId,
    200
  );
}
