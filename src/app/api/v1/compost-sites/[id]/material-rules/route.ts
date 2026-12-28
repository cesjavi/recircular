import type { NextRequest } from "next/server";
import { getRequestAuthContext, hasOrgRole } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import {
  putMaterialRulesSchema,
  type SiteMaterialRuleDto,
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

  const { data, error } = await ctx.supabase
    .from("site_material_rules")
    .select(
      "id, site_id, accepted, max_kg_per_delivery, instructions, materials!inner(code, label)"
    )
    .eq("site_id", parsedId.data);

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  const rules: SiteMaterialRuleDto[] = (data ?? []).map((row) => {
    const mat = Array.isArray(row.materials) ? row.materials[0] : row.materials;
    return {
      id: row.id,
      siteId: row.site_id,
      materialCode: mat?.code ?? "unknown",
      materialLabel: mat?.label ?? "Material",
      accepted: row.accepted,
      maxKgPerDelivery: row.max_kg_per_delivery,
      instructions: row.instructions,
    };
  });

  return jsonOk({ data: rules }, requestId, 200);
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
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
    .select("id, org_id")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (siteErr) {
    return jsonFromDatabaseError(siteErr, requestId);
  }
  if (!site) {
    return jsonError(404, "NOT_FOUND", "Compostera no encontrada.", requestId);
  }
  if (!hasOrgRole(ctx, site.org_id, ["owner", "operator"])) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo un propietario u operador de esta compostera puede configurar reglas de recepción.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = putMaterialRulesSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Reglas de material inválidas.",
      requestId
    );
  }

  const codes = [...new Set(parsed.data.rules.map((r) => r.materialCode))];
  const { data: materials, error: matErr } = await ctx.supabase
    .from("materials")
    .select("id, code, risk_level, enabled")
    .in("code", codes);

  if (matErr) {
    return jsonFromDatabaseError(matErr, requestId);
  }

  const matMap = new Map((materials ?? []).map((m) => [m.code, m]));

  const rowsToUpsert = [];
  for (const rule of parsed.data.rules) {
    const mat = matMap.get(rule.materialCode);
    if (!mat) {
      return jsonError(
        422,
        "UNKNOWN_MATERIAL",
        `El material "${rule.materialCode}" no existe en el catálogo.`,
        requestId
      );
    }
    if (rule.accepted && (mat.risk_level === "prohibited" || !mat.enabled)) {
      return jsonError(
        422,
        "PROHIBITED_MATERIAL",
        `No se puede habilitar recepción para el material excluido "${rule.materialCode}".`,
        requestId
      );
    }

    rowsToUpsert.push({
      site_id: parsedId.data,
      material_id: mat.id,
      accepted: rule.accepted,
      max_kg_per_delivery: rule.maxKgPerDelivery ?? null,
      instructions: rule.instructions ?? null,
    });
  }

  const { error: upsertErr } = await ctx.supabase
    .from("site_material_rules")
    .upsert(rowsToUpsert, { onConflict: "site_id,material_id" });

  if (upsertErr) {
    return jsonFromDatabaseError(upsertErr, requestId);
  }

  return GET(request, { params });
}
