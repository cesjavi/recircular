import type { NextRequest } from "next/server";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  toCompostBatchDto,
  updateCompostBatchSchema,
  type RawBatchRow,
} from "@/lib/validation/compost-batches";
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

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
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
    updateCompostBatchSchema,
    "Actualización de lote inválida.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
