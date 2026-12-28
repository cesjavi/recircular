import type { NextRequest } from "next/server";
import { getRequestAuthContext, isVerifiedOrgMember } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  patchCapacitySlotSchema,
  toCapacitySlotDto,
} from "@/lib/validation/compost-sites";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; slotId: string }>;
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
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

  const { id, slotId } = await params;
  const parsedSiteId = uuidSchema.safeParse(id);
  const parsedSlotId = uuidSchema.safeParse(slotId);
  if (!parsedSiteId.success || !parsedSlotId.success) {
    return jsonError(400, "INVALID_ID", "Identificador inválido.", requestId);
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
    .eq("id", parsedSiteId.data)
    .maybeSingle();

  if (siteErr) {
    return jsonFromDatabaseError(siteErr, requestId);
  }
  if (!site) {
    return jsonError(404, "NOT_FOUND", "Compostera no encontrada.", requestId);
  }
  if (
    site.verification_status !== "verified" ||
    !isVerifiedOrgMember(ctx, site.org_id, ["owner", "operator"])
  ) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo operadores de una compostera y organización verificadas pueden ajustar cupos.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = patchCapacitySlotSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Ajuste de capacidad inválido.",
      requestId
    );
  }

  // Ajuste transaccional con FOR UPDATE para evitar condiciones de carrera con reservas concurrentes.
  const { data, error } = await ctx.supabase.rpc("update_capacity_slot_safe", {
    p_slot_id: parsedSlotId.data,
    p_max_kg: parsed.data.maxKg,
    p_start_at: parsed.data.startAt ?? undefined,
    p_end_at: parsed.data.endAt ?? undefined,
  });

  if (error) {
    if (error.code === "23P01") {
      return jsonError(
        409,
        "SLOT_OVERLAP",
        "La ventana modificada se solapa con otro cupo del mismo sitio.",
        requestId
      );
    }
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: toCapacitySlotDto(data) }, requestId, 200);
}
