import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  reportListingSchema,
  type AbuseReportDto,
} from "@/lib/validation/listings";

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
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión para reportar.", requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = reportListingSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de reporte inválidos.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase
    .from("abuse_reports")
    .insert({
      reporter_id: ctx.user.id,
      listing_id: parsedId.data,
      category: parsed.data.category,
      details: parsed.data.details ?? null,
      status: "open",
    })
    .select("id, listing_id, category, status, created_at")
    .single();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const dto: AbuseReportDto = {
    id: data.id,
    listingId: data.listing_id,
    category: data.category,
    status: data.status,
    createdAt: data.created_at,
  };

  return jsonOk({ data: dto }, requestId, 201);
}
