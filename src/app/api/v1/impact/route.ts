import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { impactQuerySchema } from "@/lib/validation/receptions";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/impact
 * Métricas agregadas sin doble conteo, separando peso estimado de peso medido,
 * con denominadores explícitos y sin estimaciones de CO2 sin metodología verificada.
 */
export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const parsed = impactQuerySchema.safeParse({
    from: request.nextUrl.searchParams.get("from") ?? undefined,
    to: request.nextUrl.searchParams.get("to") ?? undefined,
    orgId: request.nextUrl.searchParams.get("orgId") ?? undefined,
  });

  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_QUERY",
      parsed.error.issues[0]?.message ?? "Parámetros de rango o ámbito inválidos.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de métricas no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const { data, error } = await ctx.supabase.rpc("get_impact_metrics", {
    p_from: parsed.data.from ?? undefined,
    p_to: parsed.data.to ?? undefined,
    p_org_id: parsed.data.orgId ?? undefined,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
