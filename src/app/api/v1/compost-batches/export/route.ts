import { NextResponse, type NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  buildBatchesTraceabilityCsv,
  toCompostBatchDto,
  type RawBatchRow,
} from "@/lib/validation/compost-batches";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/compost-batches/export
 * Exportación CSV autorizada de trazabilidad de lotes y balance de masa
 * (sin domicilios privados ni PII; protección contra formula-injection).
 */
export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de exportación no está configurado.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const rawSiteId = request.nextUrl.searchParams.get("siteId");
  let siteId: string | undefined;
  if (rawSiteId) {
    const parsed = uuidSchema.safeParse(rawSiteId);
    if (!parsed.success) {
      return jsonError(400, "INVALID_SITE_ID", "Identificador de compostera inválido.", requestId);
    }
    siteId = parsed.data;
  }

  let query = ctx.supabase
    .from("compost_batches")
    .select(
      "id, site_id, reference, status, started_at, ready_at, total_input_kg, output_kg, total_distributed_kg, notes, exception_reason, created_at, compost_sites(name), compost_batch_inputs(id, batch_id, reception_id, allocated_kg, notes, created_at), compost_measurements(id, batch_id, measured_at, temperature_c, moisture_pct, observations), compost_distributions(id, batch_id, destination, destination_type, quantity_kg, delivered_at, notes)"
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (siteId) {
    query = query.eq("site_id", siteId);
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const batches = ((data ?? []) as unknown as RawBatchRow[]).map(
    toCompostBatchDto
  );
  const csv = buildBatchesTraceabilityCsv(batches);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="recircular-lotes-compost.csv"',
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    },
  });
}
