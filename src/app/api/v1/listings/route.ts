import type { NextRequest } from "next/server";
import { PUBLIC_GRID_DEFAULT_METERS } from "@/lib/geo/public-grid";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import {
  toListingPublicDto,
  type RawListingRow,
} from "@/lib/http/listing-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createListingSchema,
  type ListingPublicDto,
} from "@/lib/validation/listings";
import type { MaterialStream } from "@/types";

export const dynamic = "force-dynamic";

const ALLOWED_STREAMS = new Set<MaterialStream>(["organic", "dry", "reuse"]);

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);

  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de publicaciones no está configurado en este entorno.",
      requestId
    );
  }

  const params = request.nextUrl.searchParams;
  const streamParam = params.get("stream");
  const materialParam = params.get("material");
  const mineParam = params.get("mine") === "true";
  const cursorParam = params.get("cursor");
  const limitRaw = Number(params.get("limit") ?? 20);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100)
    : 20;

  if (streamParam && !ALLOWED_STREAMS.has(streamParam as MaterialStream)) {
    return jsonError(
      400,
      "INVALID_STREAM",
      "La corriente debe ser organic, dry o reuse.",
      requestId
    );
  }

  if (mineParam && !ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  // Solo consulta columnas públicas (nunca listing_private_locations) y evalúa vigencia lazy.
  let query = ctx.supabase
    .from("listings")
    .select(
      "id, author_id, title, description, estimated_kg, units, source_type, status, public_location, available_from, available_to, expires_at, created_at, materials!inner(code, label, stream), listing_photos(id, moderation_status, mime, width, height)"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (mineParam && ctx.user) {
    query = query.eq("author_id", ctx.user.id);
  } else {
    query = query
      .eq("status", "published")
      .gt("expires_at", new Date().toISOString());
  }

  if (streamParam) {
    query = query.eq("materials.stream", streamParam as MaterialStream);
  }
  if (materialParam) {
    query = query.eq("materials.code", materialParam);
  }
  if (cursorParam) {
    query = query.lt("created_at", cursorParam);
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const rows = (data ?? []) as unknown as RawListingRow[];
  const items = rows.map((row) =>
    toListingPublicDto(row, ctx.user?.id ?? null)
  );
  const nextCursor =
    rows.length === limit ? rows[rows.length - 1]?.created_at ?? null : null;

  return jsonOk({ data: items, nextCursor }, requestId, 200);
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
      "El servicio de publicaciones no está configurado en este entorno.",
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

  const parsed = createListingSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de publicación inválidos.",
      requestId
    );
  }

  const input = parsed.data;

  // Verificar catálogo de material antes de RPC para mensajes claros de dominio
  const { data: material, error: matErr } = await ctx.supabase
    .from("materials")
    .select("code, stream, risk_level, enabled")
    .eq("code", input.materialCode)
    .maybeSingle();

  if (matErr) {
    return jsonFromDatabaseError(matErr, requestId);
  }
  if (!material || !material.enabled || material.risk_level === "prohibited") {
    return jsonError(
      422,
      "MATERIAL_NOT_ALLOWED",
      "El material seleccionado está excluido o no habilitado en ReCircular.",
      requestId
    );
  }

  if (material.stream === "organic") {
    if (input.estimatedKg === undefined || input.estimatedKg <= 0) {
      return jsonError(
        422,
        "ORGANIC_WEIGHT_REQUIRED",
        "Las publicaciones de orgánicos requieren indicar peso estimado en kg (> 0).",
        requestId
      );
    }
    if (input.sourceType === "street_report") {
      return jsonError(
        422,
        "ORGANIC_STREET_PROHIBITED",
        "No se admiten residuos orgánicos recuperados de la vía pública.",
        requestId
      );
    }
  }

  // Crea borrador + ubicación privada + grilla pública de 500 m en una única transacción SQL.
  const { data, error } = await ctx.supabase.rpc(
    "create_listing_with_private_location",
    {
      p_material_code: input.materialCode,
      p_title: input.title,
      p_description: input.description ?? "",
      p_estimated_kg: input.estimatedKg ?? (null as unknown as number),
      p_units: input.units ?? (null as unknown as number),
      p_source_type: input.sourceType,
      p_available_from: input.availableFrom,
      p_available_to: input.availableTo,
      p_expires_at: input.expiresAt,
      p_lat: input.location.lat,
      p_lon: input.location.lon,
      p_address: input.address,
      p_pickup_notes: input.pickupNotes ?? undefined,
      p_org_id: input.orgId ?? undefined,
    }
  );

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const created = Array.isArray(data) ? data[0] : data;
  if (!created) {
    return jsonError(500, "INTERNAL_ERROR", "No se pudo crear el borrador.", requestId);
  }

  // Respuesta estrictamente sanitizada: nunca devuelve location original, address ni pickupNotes.
  const dto: ListingPublicDto = {
    id: created.id,
    materialCode: created.material_code,
    materialLabel: created.material_label,
    stream: created.stream,
    title: created.title,
    description: created.description,
    estimatedKg: created.estimated_kg,
    units: created.units,
    sourceType: created.source_type,
    status: created.status,
    publicLocation: {
      lat: Number(created.public_lat.toFixed(6)),
      lon: Number(created.public_lon.toFixed(6)),
      gridMeters: PUBLIC_GRID_DEFAULT_METERS,
    },
    availableFrom: created.available_from,
    availableTo: created.available_to,
    expiresAt: created.expires_at,
    photos: [],
    isAuthor: true,
    createdAt: created.created_at,
  };

  return jsonOk({ data: dto }, requestId, 201);
}
