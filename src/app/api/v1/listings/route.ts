import type { NextRequest } from "next/server";
import {
  isValidWgs84Coordinate,
  PUBLIC_GRID_DEFAULT_METERS,
} from "@/lib/geo/public-grid";
import { getRequestAuthContext } from "@/lib/http/auth";
import {
  fromListingRpcRow,
  toListingPublicDto,
  type RawListingRow,
} from "@/lib/http/listing-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  createListingSchema,
} from "@/lib/validation/listings";
import type { MaterialStream } from "@/types";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";
import { ALLOWED_STREAMS } from "@/lib/validation/streams";
import { z } from "zod";

export const dynamic = "force-dynamic";

const MIN_RADIUS_M = 100;
const MAX_RADIUS_M = 10_000;
const DEFAULT_RADIUS_M = 3_000;

interface SpatialCursor {
  d: number;
  id: string;
}

function encodeSpatialCursor(cursor: SpatialCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeSpatialCursor(raw: string): SpatialCursor | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8")
    ) as { d?: unknown; id?: unknown };
    if (
      typeof parsed.d === "number" &&
      Number.isFinite(parsed.d) &&
      parsed.d >= 0 &&
      typeof parsed.id === "string" &&
      uuidSchema.safeParse(parsed.id).success
    ) {
      return { d: parsed.d, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}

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
  const latRaw = params.get("lat");
  const lonRaw = params.get("lon");
  const radiusRaw = params.get("radiusM");
  const limitRaw = params.get("limit");

  if (streamParam && !ALLOWED_STREAMS.has(streamParam as MaterialStream)) {
    return jsonError(
      400,
      "INVALID_STREAM",
      "La corriente debe ser organic, dry o reuse.",
      requestId
    );
  }

  if (materialParam && !/^[a-z][a-z0-9_]{2,63}$/.test(materialParam)) {
    return jsonError(
      400,
      "INVALID_MATERIAL",
      "Código de material inválido.",
      requestId
    );
  }

  const limitNum = limitRaw === null ? 20 : Number(limitRaw);
  if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
    return jsonError(
      400,
      "INVALID_LIMIT",
      "El parámetro limit debe ser un entero entre 1 y 100.",
      requestId
    );
  }

  // Sin coordenadas (o con `mine`) el cursor es la fecha del último elemento.
  const spatial = Boolean(latRaw?.trim() && lonRaw?.trim()) && !mineParam;
  if (
    cursorParam &&
    !spatial &&
    !z.iso.datetime({ offset: true }).safeParse(cursorParam).success
  ) {
    return jsonError(
      400,
      "INVALID_CURSOR",
      "El cursor de paginación es inválido.",
      requestId
    );
  }

  if (mineParam && !ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const hasLat = latRaw !== null && latRaw.trim() !== "";
  const hasLon = lonRaw !== null && lonRaw.trim() !== "";

  if (hasLat !== hasLon) {
    return jsonError(
      400,
      "INCOMPLETE_COORDINATES",
      "Debés enviar tanto lat como lon para búsqueda espacial.",
      requestId
    );
  }

  // Modo 1: búsqueda espacial PostGIS estrictamente sobre `public_location`
  if (hasLat && hasLon && !mineParam) {
    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    if (!isValidWgs84Coordinate(lat, lon)) {
      return jsonError(
        400,
        "INVALID_COORDINATES",
        "Las coordenadas lat/lon están fuera de rango WGS84.",
        requestId
      );
    }

    const radiusM =
      radiusRaw === null || radiusRaw.trim() === ""
        ? DEFAULT_RADIUS_M
        : Number(radiusRaw);
    if (!Number.isInteger(radiusM) || radiusM < MIN_RADIUS_M || radiusM > MAX_RADIUS_M) {
      return jsonError(
        400,
        "INVALID_RADIUS",
        `El radio de búsqueda debe estar entre ${MIN_RADIUS_M} y ${MAX_RADIUS_M} metros.`,
        requestId
      );
    }

    let decodedCursor: SpatialCursor | null = null;
    if (cursorParam) {
      decodedCursor = decodeSpatialCursor(cursorParam);
      if (!decodedCursor) {
        return jsonError(
          400,
          "INVALID_CURSOR",
          "El cursor de paginación espacial es inválido.",
          requestId
        );
      }
    }

    const { data, error } = await ctx.supabase.rpc("search_public_listings", {
      p_lat: lat,
      p_lon: lon,
      p_radius_m: radiusM,
      p_stream: (streamParam as MaterialStream | null) ?? undefined,
      p_material_code: materialParam ?? undefined,
      p_limit: limitNum,
      p_cursor_distance_m: decodedCursor?.d ?? undefined,
      p_cursor_id: decodedCursor?.id ?? undefined,
    });

    if (error) {
      return jsonFromDatabaseError(error, requestId);
    }

    const rows = data ?? [];
    const items = rows.map((row) => ({
      ...fromListingRpcRow(row, ctx.user?.id === row.author_id),
      approxDistanceM: row.approx_distance_m,
    }));

    const lastRow = rows.length === limitNum ? rows[rows.length - 1] : undefined;
    const nextCursor = lastRow
      ? encodeSpatialCursor({ d: lastRow.cursor_distance_m, id: lastRow.id })
      : null;

    return jsonOk(
      {
        data: items,
        nextCursor,
        searchMeta: {
          radiusM,
          gridMeters: PUBLIC_GRID_DEFAULT_METERS,
          distanceApprox: true,
        },
      },
      requestId,
      200
    );
  }

  // Modo 2: listado cronológico sanitizado (público vigente o `mine=true`)
  let query = ctx.supabase
    .from("listings")
    .select(
      "id, author_id, title, description, estimated_kg, units, source_type, status, public_location, available_from, available_to, expires_at, created_at, materials!inner(code, label, stream), listing_photos(id, moderation_status, mime, width, height)"
    )
    .order("created_at", { ascending: false })
    .limit(limitNum);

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
    rows.length === limitNum ? rows[rows.length - 1]?.created_at ?? null : null;

  return jsonOk({ data: items, nextCursor }, requestId, 200);
}

export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de publicaciones no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    createListingSchema,
    "Datos de publicación inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;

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

  const dto = fromListingRpcRow(created, true);

  return jsonOk({ data: dto }, requestId, 201);
}
