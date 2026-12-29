import { NextResponse, type NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import type { CompostMassBalanceDto } from "@/lib/validation/compost-batches";
import {
  buildAggregatedImpactCsv,
  type InstitutionalImpactReport,
} from "@/lib/validation/impact-export";
import type { ImpactMetricsDto } from "@/lib/validation/receptions";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/impact/export?format=csv|json
 * Exportación agregada y reporte institucional opcional.
 * Separa estrictamente estimado vs. medido y orgánicos aceptados vs. compost producido;
 * omite CO₂ (`null`) hasta contar con metodología validada con incertidumbre.
 */
export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de métricas no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const format = request.nextUrl.searchParams.get("format") === "json" ? "json" : "csv";
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  const rawOrgId = request.nextUrl.searchParams.get("orgId");

  let orgId: string | undefined;
  if (rawOrgId) {
    const parsedOrg = uuidSchema.safeParse(rawOrgId);
    if (!parsedOrg.success) {
      return jsonError(400, "INVALID_ORG_ID", "Identificador de organización inválido.", requestId);
    }
    orgId = parsedOrg.data;
  }

  const [impactRes, balanceRes] = await Promise.all([
    ctx.supabase.rpc("get_impact_metrics", {
      p_from: from ?? undefined,
      p_to: to ?? undefined,
      p_org_id: orgId,
    }),
    ctx.supabase.rpc("get_compost_site_mass_balance", {
      p_site_id: undefined,
    }),
  ]);

  if (impactRes.error) {
    return jsonFromDatabaseError(impactRes.error, requestId);
  }

  const report: InstitutionalImpactReport = {
    generatedAt: new Date().toISOString(),
    scope: {
      orgId: orgId ?? null,
      from: from ?? null,
      to: to ?? null,
    },
    co2AvoidedKg: null,
    co2MethodologyStatus: "not_validated_omitted",
    co2Note:
      "CO2 evitado omitido intencionalmente: requiere metodología validada, documentada y con rango de incertidumbre antes de reportarse.",
    metrics: impactRes.data as unknown as ImpactMetricsDto,
    compostMassBalance: balanceRes.error
      ? null
      : (balanceRes.data as unknown as CompostMassBalanceDto),
  };

  if (format === "json") {
    return jsonOk({ data: report }, requestId, 200);
  }

  const csv = buildAggregatedImpactCsv(report);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="recircular-impacto-agregado.csv"',
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    },
  });
}
