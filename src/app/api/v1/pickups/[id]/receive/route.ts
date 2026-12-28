import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "@/lib/http/idempotency";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { receivePickupSchema } from "@/lib/validation/receptions";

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

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
  }

  const idem = extractIdempotencyKey(request);
  if (!idem.ok) {
    return jsonError(400, idem.code, idem.message, requestId);
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(
      400,
      "INVALID_ID",
      "Identificador de retiro inválido.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de recepciones no está configurado en este entorno.",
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
    return jsonError(
      400,
      "INVALID_JSON",
      "El cuerpo debe ser JSON válido.",
      requestId
    );
  }

  const parsed = receivePickupSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos para registrar recepción.",
      requestId
    );
  }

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
