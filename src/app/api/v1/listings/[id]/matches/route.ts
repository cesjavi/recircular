import type { NextRequest } from "next/server";
import {
  evaluateListingMatches,
  matchingContextSchema,
  matchingQuerySchema,
} from "@/features/matching/engine";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/v1/listings/:id/matches
 * Evalúa elegibilidad y ordenamiento determinista de composteras verificadas
 * compatibles para una publicación. Solo lectura: jamás confirma reservas ni
 * modifica cupos ni expone ubicaciones privadas.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(
      400,
      "INVALID_ID",
      "Identificador de publicación inválido.",
      requestId
    );
  }

  const parsedQuery = matchingQuerySchema.safeParse({
    maxDistanceM: request.nextUrl.searchParams.get("maxDistanceM") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  if (!parsedQuery.success) {
    return jsonError(
      400,
      "INVALID_QUERY",
      parsedQuery.error.issues[0]?.message ??
        "Parámetros de consulta inválidos para matching.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de matching no está configurado en este entorno.",
      requestId
    );
  }

  if (!ctx.user) {
    return jsonError(
      401,
      "UNAUTHENTICATED",
      "Debés iniciar sesión como autor o miembro de una organización verificada para consultar sitios compatibles.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase.rpc(
    "get_listing_matching_context",
    {
      p_listing_id: parsedId.data,
      p_max_distance_m: parsedQuery.data.maxDistanceM,
    }
  );

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const parsedContext = matchingContextSchema.safeParse(data);
  if (!parsedContext.success) {
    return jsonError(
      500,
      "MATCHING_CONTEXT_INVALID",
      "No pudimos evaluar coincidencias en este momento.",
      requestId
    );
  }

  const result = evaluateListingMatches(parsedContext.data, {
    limit: parsedQuery.data.limit,
  });

  return jsonOk({ data: result }, requestId, 200);
}
