import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "@/lib/http/idempotency";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createPickupRequestSchema,
  type PickupRequestDto,
} from "@/lib/validation/pickups";

export const dynamic = "force-dynamic";

interface RawPickupRequestRow {
  id: string;
  listing_id: string;
  requesting_org_id: string;
  requested_by: string;
  site_id: string | null;
  slot_id: string | null;
  requested_kg: number | string | null;
  reserved_kg: number | string | null;
  status: string;
  rejection_reason: string | null;
  expires_at: string;
  created_at: string;
  listings?: { title: string } | { title: string }[] | null;
  compost_sites?: { name: string } | { name: string }[] | null;
}

function toPickupRequestDto(row: RawPickupRequestRow): PickupRequestDto {
  const listingRel = Array.isArray(row.listings)
    ? row.listings[0]
    : row.listings;
  const siteRel = Array.isArray(row.compost_sites)
    ? row.compost_sites[0]
    : row.compost_sites;

  return {
    id: row.id,
    listingId: row.listing_id,
    listingTitle: listingRel?.title ?? null,
    requestingOrgId: row.requesting_org_id,
    requestedBy: row.requested_by,
    siteId: row.site_id,
    siteName: siteRel?.name ?? null,
    slotId: row.slot_id,
    requestedKg:
      row.requested_kg !== null ? Number(row.requested_kg) : null,
    reservedKg: row.reserved_kg !== null ? Number(row.reserved_kg) : null,
    status: row.status,
    rejectionReason: row.rejection_reason,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de solicitudes no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const statusFilter = request.nextUrl.searchParams.get("status");
  let query = ctx.supabase
    .from("pickup_requests")
    .select(
      "id, listing_id, requesting_org_id, requested_by, site_id, slot_id, requested_kg, reserved_kg, status, rejection_reason, expires_at, created_at, listings(title), compost_sites(name)"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (
    statusFilter &&
    ["pending", "accepted", "rejected", "expired", "cancelled", "fulfilled"].includes(
      statusFilter
    )
  ) {
    query = query.eq(
      "status",
      statusFilter as
        | "pending"
        | "accepted"
        | "rejected"
        | "expired"
        | "cancelled"
        | "fulfilled"
    );
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const items = ((data ?? []) as unknown as RawPickupRequestRow[]).map(
    toPickupRequestDto
  );

  return jsonOk({ data: items }, requestId, 200);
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

  const idem = extractIdempotencyKey(request);
  if (!idem.ok) {
    return jsonError(400, idem.code, idem.message, requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de solicitudes no está configurado en este entorno.",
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

  const parsed = createPickupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos para la solicitud.",
      requestId
    );
  }

  const input = parsed.data;
  const payloadHash = computeIdempotencyPayloadHash({
    listingId: input.listingId,
    requestingOrgId: input.requestingOrgId,
    siteId: input.siteId ?? null,
    slotId: input.slotId ?? null,
    requestedKg: input.requestedKg ?? null,
  });

  const { data, error } = await ctx.supabase.rpc("create_pickup_request", {
    p_listing_id: input.listingId,
    p_requesting_org_id: input.requestingOrgId,
    p_site_id: input.siteId ?? (null as unknown as string),
    p_slot_id: input.slotId ?? (null as unknown as string),
    p_requested_kg: input.requestedKg ?? (null as unknown as number),
    p_idempotency_key: idem.key,
    p_payload_hash: payloadHash,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const result = data as { replayed?: boolean } | null;
  return jsonOk({ data }, requestId, result?.replayed ? 200 : 201);
}
