import type { NextRequest } from "next/server";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  createCompostBatchSchema,
  toCompostBatchDto,
  type CompostMassBalanceDto,
  type RawBatchRow,
} from "@/lib/validation/compost-batches";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const auth = await requireUser(
    request,
    requestId,
    "El servicio de lotes de compost no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rawSiteId = request.nextUrl.searchParams.get("siteId");
  let siteId: string | undefined;
  if (rawSiteId) {
    const parsedSite = uuidSchema.safeParse(rawSiteId);
    if (!parsedSite.success) {
      return jsonError(
        400,
        "INVALID_SITE_ID",
        "Identificador de compostera inválido.",
        requestId
      );
    }
    siteId = parsedSite.data;
  }

  let batchesQuery = ctx.supabase
    .from("compost_batches")
    .select(
      "id, site_id, reference, status, started_at, ready_at, total_input_kg, output_kg, total_distributed_kg, notes, exception_reason, created_at, compost_sites(name), compost_batch_inputs(id, batch_id, reception_id, allocated_kg, notes, created_at, receptions(accepted_kg, measured_at, pickups(listings(title, estimated_kg)))), compost_measurements(id, batch_id, measured_at, temperature_c, moisture_pct, observations), compost_distributions(id, batch_id, destination, destination_type, quantity_kg, delivered_at, notes)"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (siteId) {
    batchesQuery = batchesQuery.eq("site_id", siteId);
  }

  const [batchesRes, balanceRes] = await Promise.all([
    batchesQuery,
    ctx.supabase.rpc("get_compost_site_mass_balance", {
      p_site_id: siteId,
    }),
  ]);

  if (batchesRes.error) {
    return jsonFromDatabaseError(batchesRes.error, requestId);
  }
  if (balanceRes.error) {
    return jsonFromDatabaseError(balanceRes.error, requestId);
  }

  const batches = ((batchesRes.data ?? []) as unknown as RawBatchRow[]).map(
    toCompostBatchDto
  );

  return jsonOk(
    {
      data: {
        batches,
        massBalance: balanceRes.data as unknown as CompostMassBalanceDto,
      },
    },
    requestId,
    200
  );
}

export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de lotes de compost no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    createCompostBatchSchema,
    "Datos de lote inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase.rpc("create_compost_batch", {
    p_site_id: parsed.data.siteId,
    p_reference: parsed.data.reference,
    p_notes: parsed.data.notes ?? undefined,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const batch = toCompostBatchDto({
    ...(data as unknown as RawBatchRow),
    compost_batch_inputs: [],
    compost_measurements: [],
    compost_distributions: [],
  });
  return jsonOk({ data: batch }, requestId, 201);
}
