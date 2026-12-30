import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { recordMeasurementSchema } from "@/lib/validation/compost-batches";
import {
  parseId,
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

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

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de lote inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de lotes de compost no está configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    recordMeasurementSchema,
    "Medición inválida.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
