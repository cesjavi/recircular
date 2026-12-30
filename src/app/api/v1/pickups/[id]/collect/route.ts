import type { NextRequest } from "next/server";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "@/lib/http/idempotency";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { collectPickupSchema } from "@/lib/validation/pickups";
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
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    collectPickupSchema,
    "Datos inválidos para confirmar retiro.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const payloadHash = computeIdempotencyPayloadHash({
    pickupId: parsedId.data,
    collectedKg: parsed.data.collectedKg,
    measurementMethod: parsed.data.measurementMethod,
  });

  const { data, error } = await ctx.supabase.rpc("collect_pickup", {
    p_pickup_id: parsedId.data,
    p_collected_kg: parsed.data.collectedKg,
    p_measurement_method: parsed.data.measurementMethod,
    p_idempotency_key: idem.key,
    p_payload_hash: payloadHash,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
