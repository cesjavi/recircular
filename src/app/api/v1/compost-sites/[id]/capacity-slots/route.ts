import type { NextRequest } from "next/server";
import { getRequestAuthContext, isVerifiedOrgMember } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createCapacitySlotSchema,
  toCapacitySlotDto,
} from "@/lib/validation/compost-sites";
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

  const parsedId = parseId(id, "Identificador de compostera inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }

  const includePast = request.nextUrl.searchParams.get("includePast") === "true";

  let query = ctx.supabase
    .from("site_capacity_slots")
    .select("id, site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg")
    .eq("site_id", parsedId.data)
    .order("start_at", { ascending: true })
    .limit(50);

  if (!includePast) {
    query = query.gt("end_at", new Date().toISOString());
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: (data ?? []).map(toCapacitySlotDto) }, requestId, 200);
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de compostera inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data: site, error: siteErr } = await ctx.supabase
    .from("compost_sites")
    .select("id, org_id, verification_status")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (siteErr) {
    return jsonFromDatabaseError(siteErr, requestId);
  }
  if (!site) {
    return jsonError(404, "NOT_FOUND", "Compostera no encontrada.", requestId);
  }

  // Gate AC-02: solo sitios y organizaciones verificadas pueden abrir cupos operativos
  if (
    site.verification_status !== "verified" ||
    !isVerifiedOrgMember(ctx, site.org_id, ["owner", "operator"])
  ) {
    return jsonError(
      403,
      "SITE_OR_ORG_NOT_VERIFIED",
      "Solo operadores de una compostera y organización verificadas pueden abrir cupos operativos.",
      requestId
    );
  }

  const parsed = await parseJsonBody(
    request,
    createCapacitySlotSchema,
    "Datos de ventana de capacidad inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase
    .from("site_capacity_slots")
    .insert({
      site_id: parsedId.data,
      start_at: parsed.data.startAt,
      end_at: parsed.data.endAt,
      max_kg: parsed.data.maxKg,
      reserved_kg: 0,
      accepted_kg: 0,
    })
    .select("id, site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg")
    .single();

  if (error) {
    // 23P01 = exclusion_violation (solapamiento de slots btree_gist)
    if (error.code === "23P01") {
      return jsonError(
        409,
        "SLOT_OVERLAP",
        "La ventana de capacidad se solapa con otro cupo existente en este sitio.",
        requestId
      );
    }
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: toCapacitySlotDto(data) }, requestId, 201);
}
