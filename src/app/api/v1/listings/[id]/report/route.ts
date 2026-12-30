import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  reportListingSchema,
  type AbuseReportDto,
} from "@/lib/validation/listings";
import { parseId, parseJsonBody, rejectCrossOrigin } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de publicación inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión para reportar.", requestId);
  }

  const parsed = await parseJsonBody(
    request,
    reportListingSchema,
    "Datos de reporte inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
