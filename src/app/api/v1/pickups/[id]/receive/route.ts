import type { NextRequest } from "next/server";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "@/lib/http/idempotency";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { receivePickupSchema } from "@/lib/validation/receptions";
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
 * POST /api/v1/pickups/:id/receive
 * Recepción transaccional por operador autorizado de la compostera verificada.
 * Exige Idempotency-Key y reconcilia reserved_kg -> accepted_kg sin ocultar rechazos.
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
  const parsedId = parseId(id, "Identificador de retiro inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de recepciones no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    receivePickupSchema,
    "Datos inválidos para registrar recepción.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  const payloadHash = computeIdempotencyPayloadHash({
    pickupId: parsedId.data,
    receivedKg: input.receivedKg,
    acceptedKg: input.acceptedKg,
    rejectedKg: input.rejectedKg,
    reason: input.reason ?? null,
  });

  const { data, error } = await ctx.supabase.rpc("receive_pickup", {
    p_pickup_id: parsedId.data,
    p_received_kg: input.receivedKg,
    p_accepted_kg: input.acceptedKg,
    p_rejected_kg: input.rejectedKg,
    p_reason: input.reason ?? (null as unknown as string),
    p_idempotency_key: idem.key,
    p_payload_hash: payloadHash,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const res = data as { replayed?: boolean } | null;
  return jsonOk({ data }, requestId, res?.replayed ? 200 : 201);
}
