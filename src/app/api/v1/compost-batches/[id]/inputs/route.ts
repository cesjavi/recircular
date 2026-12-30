import type { NextRequest } from "next/server";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "@/lib/http/idempotency";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { allocateBatchInputSchema } from "@/lib/validation/compost-batches";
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
 * POST /api/v1/compost-batches/:id/inputs
 * Asigna kg aceptados de una recepción al lote en una transacción atómica e idempotente
 * que bloquea `reception -> batch` para impedir doble asignación (AC-20).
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
    allocateBatchInputSchema,
    "Datos de asignación inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const payloadHash = computeIdempotencyPayloadHash({
    batchId: parsedId.data,
    receptionId: parsed.data.receptionId,
    allocatedKg: parsed.data.allocatedKg,
    notes: parsed.data.notes ?? null,
  });

  const { data, error } = await ctx.supabase.rpc("allocate_reception_to_batch", {
    p_batch_id: parsedId.data,
    p_reception_id: parsed.data.receptionId,
    p_allocated_kg: parsed.data.allocatedKg,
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
