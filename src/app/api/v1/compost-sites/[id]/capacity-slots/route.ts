import type { NextRequest } from "next/server";
import { getRequestAuthContext, isVerifiedOrgMember } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  createCapacitySlotSchema,
  toCapacitySlotDto,
} from "@/lib/validation/compost-sites";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de compostera inválido.", requestId);
  }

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
    return jsonError(400, "INVALID_ID", "Identificador de compostera inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = createCapacitySlotSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de ventana de capacidad inválidos.",
      requestId
    );
  }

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
