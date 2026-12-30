import type { NextRequest } from "next/server";
import {
  buildMultiPolygonFromBarrios,
  normalizeCoverageGeoJson,
} from "@/lib/geo/caba-barrios";
import { getRequestAuthContext, hasOrgRole } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { putCoverageSchema } from "@/lib/validation/compost-sites";
import type { Json } from "@/types";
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

  const parsedId = parseId(id, "Identificador de organización inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }

  const { data, error } = await ctx.supabase
    .from("organization_areas")
    .select("id, organization_id, label, active, created_at, updated_at")
    .eq("organization_id", parsedId.data)
    .eq("active", true)
    .order("updated_at", { ascending: false })
    .limit(10);

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: data ?? [] }, requestId, 200);
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de organización inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  if (!hasOrgRole(ctx, parsedId.data, ["owner", "dispatcher"])) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo el propietario o coordinador activo de la organización puede definir su zona de cobertura.",
      requestId
    );
  }

  const parsed = await parseJsonBody(
    request,
    putCoverageSchema,
    "Zona de cobertura inválida.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  let label: string;
  let multiPolygon: unknown;

  if ("barrioIds" in parsed.data) {
    const built = buildMultiPolygonFromBarrios(parsed.data.barrioIds);
    if (!built) {
      return jsonError(
        400,
        "UNKNOWN_BARRIO",
        "Uno o más barrios de CABA seleccionados no son válidos.",
        requestId
      );
    }
    label = built.label;
    multiPolygon = built.geojson;
  } else {
    const normalized = normalizeCoverageGeoJson(parsed.data.geojson);
    if (!normalized) {
      return jsonError(
        422,
        "INVALID_GEOJSON",
        "El archivo GeoJSON debe ser un Polygon o MultiPolygon WGS84 cerrado y válido.",
        requestId
      );
    }
    label = parsed.data.label;
    multiPolygon = normalized;
  }

  const { data, error } = await ctx.supabase.rpc("upsert_organization_coverage", {
    p_organization_id: parsedId.data,
    p_label: label,
    p_geojson: multiPolygon as NonNullable<Json>,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const saved = Array.isArray(data) ? data[0] : data;
  return jsonOk({ data: saved }, requestId, 200);
}
