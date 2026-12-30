import type { NextRequest } from "next/server";
import { getRequestAuthContext, hasOrgRole } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  putMaterialRulesSchema,
  type SiteMaterialRuleDto,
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

  const parsed = await parseJsonBody(
    request,
    putMaterialRulesSchema,
    "Reglas de material inválidas.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
