import type { NextRequest } from "next/server";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "@/lib/http/idempotency";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { recordDistributionSchema } from "@/lib/validation/compost-batches";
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
 * POST /api/v1/compost-batches/:id/distributions
 * Registra distribución de compost terminado en una transacción idempotente
 * que impide superar la salida medida (`output_kg`) del lote (AC-20).
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const idem = extractIdempotencyKey(request);
  if (!idem.ok) {
    return jsonError(400, idem.code, idem.message, requestId);
  }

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
    recordDistributionSchema,
    "Datos de distribución inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const payloadHash = computeIdempotencyPayloadHash({
    batchId: parsedId.data,
    destination: parsed.data.destination,
    destinationType: parsed.data.destinationType,
    quantityKg: parsed.data.quantityKg,
    notes: parsed.data.notes ?? null,
  });

  const { data, error } = await ctx.supabase.rpc("record_compost_distribution", {
    p_batch_id: parsedId.data,
    p_destination: parsed.data.destination,
    p_destination_type: parsed.data.destinationType,
    p_quantity_kg: parsed.data.quantityKg,
    p_delivered_at: parsed.data.deliveredAt,
    p_notes: parsed.data.notes ?? undefined,
    p_idempotency_key: idem.key,
    p_payload_hash: payloadHash,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const res = data as { replayed?: boolean } | null;
  return jsonOk({ data }, requestId, res?.replayed ? 200 : 201);
}
