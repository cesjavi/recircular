import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  createCompostBatchSchema,
  toCompostBatchDto,
  type CompostMassBalanceDto,
  type RawBatchRow,
} from "@/lib/validation/compost-batches";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de lotes de compost no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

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

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de lotes de compost no está configurado en este entorno.",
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

  const parsed = createCompostBatchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de lote inválidos.",
      requestId
    );
  }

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
