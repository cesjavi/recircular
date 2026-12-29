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
import { recordDistributionSchema } from "@/lib/validation/compost-batches";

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

  const parsed = recordDistributionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de distribución inválidos.",
      requestId
    );
  }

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
