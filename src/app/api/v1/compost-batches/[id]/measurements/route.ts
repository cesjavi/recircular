import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { recordMeasurementSchema } from "@/lib/validation/compost-batches";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/v1/compost-batches/:id/measurements
 * Registra temperatura, humedad u observaciones operativas append-only.
 * Nunca automatiza decisiones sanitarias ni cambia el estado del lote.
 */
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
    return jsonError(400, "INVALID_ID", "Identificador de lote inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de lotes de compost no está configurado.",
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

  const parsed = recordMeasurementSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Medición inválida.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase.rpc("record_compost_measurement", {
    p_batch_id: parsedId.data,
    p_temperature_c: parsed.data.temperatureC ?? undefined,
    p_moisture_pct: parsed.data.moisturePct ?? undefined,
    p_observations: parsed.data.observations ?? undefined,
    p_measured_at: parsed.data.measuredAt,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 201);
}
