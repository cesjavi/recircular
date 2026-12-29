import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  toCompostBatchDto,
  updateCompostBatchSchema,
  type RawBatchRow,
} from "@/lib/validation/compost-batches";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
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

  const { data, error } = await ctx.supabase
    .from("compost_batches")
    .select(
      "id, site_id, reference, status, started_at, ready_at, total_input_kg, output_kg, total_distributed_kg, notes, exception_reason, created_at, compost_sites(name), compost_batch_inputs(id, batch_id, reception_id, allocated_kg, notes, created_at, receptions(accepted_kg, measured_at, pickups(listings(title, estimated_kg)))), compost_measurements(id, batch_id, measured_at, temperature_c, moisture_pct, observations), compost_distributions(id, batch_id, destination, destination_type, quantity_kg, delivered_at, notes)"
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Lote de compost no encontrado.", requestId);
  }

  return jsonOk(
    { data: toCompostBatchDto(data as unknown as RawBatchRow) },
    requestId,
    200
  );
}

/**
 * PATCH /api/v1/compost-batches/:id
 * Transiciona estado del lote, registra salida medida (`outputKg`) o realiza
 * una corrección auditada con motivo obligatorio.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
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

  const parsed = updateCompostBatchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Actualización de lote inválida.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase.rpc("update_compost_batch_state", {
    p_batch_id: parsedId.data,
    p_status: parsed.data.status,
    p_output_kg: parsed.data.outputKg ?? undefined,
    p_reason: parsed.data.reason ?? undefined,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
