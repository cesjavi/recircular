import type { NextRequest } from "next/server";
import { parsePostgisPoint } from "@/lib/geo/public-grid";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { LocalUrbanGridMatrixProvider } from "@/server/routing/matrix-adapter";
import {
  optimizeCooperativeRoute,
  type ConstrainedRouteStop,
} from "@/server/routing/optimizer";
import { parseId, rejectCrossOrigin, requireUser } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/v1/routes/:id/optimize
 * Propone una optimización acotada usando únicamente ubicaciones aproximadas de
 * grilla pública (`public_location`), respetando `max_load_kg`, ventanas horarias
 * y disponibilidad del recuperador. Nunca auto-aplica (`autoApplied: false`).
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de recorrido inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de recorridos no está configurado en este entorno."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data: routeRow, error } = await ctx.supabase
    .from("routes")
    .select(
      "id, cooperative_org_id, assigned_collector_id, collector_availability_confirmed, max_load_kg, route_stops(id, stop_order, planned_kg, window_from, window_to, pickups(listings(public_location)))"
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!routeRow) {
    return jsonError(404, "NOT_FOUND", "Recorrido no encontrado.", requestId);
  }

  const isStaff =
    ctx.platformRoles.includes("admin") || ctx.platformRoles.includes("moderator");
  const isCoopCoordinator = ctx.memberships.some(
    (m) =>
      m.organizationId === routeRow.cooperative_org_id &&
      m.verificationStatus === "verified" &&
      (m.role === "owner" || m.role === "dispatcher")
  );

  if (!isStaff && !isCoopCoordinator) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo el coordinador o propietario de la cooperativa verificada puede solicitar propuestas de ruta.",
      requestId
    );
  }

  type RawOptStop = {
    id: string;
    stop_order: number;
    planned_kg: number | string;
    window_from: string;
    window_to: string;
    pickups?: {
      listings?: { public_location?: unknown } | null;
    } | null;
  };

  const rawStops = (
    (routeRow.route_stops ?? []) as unknown as RawOptStop[]
  ).sort((a, b) => a.stop_order - b.stop_order);

  const stops: ConstrainedRouteStop[] = rawStops.map((s) => {
    const pt = parsePostgisPoint(s.pickups?.listings?.public_location);
    return {
      id: s.id,
      approxLat: pt?.lat ?? -34.6037,
      approxLon: pt?.lon ?? -58.3816,
      plannedKg: Number(s.planned_kg),
      windowFrom: s.window_from,
      windowTo: s.window_to,
      withinCoverage: true,
    };
  });

  const collectorAvailable =
    routeRow.assigned_collector_id === null
      ? true
      : routeRow.collector_availability_confirmed;

  const proposal = await optimizeCooperativeRoute(
    new LocalUrbanGridMatrixProvider(),
    {
      routeId: routeRow.id,
      maxLoadKg: Number(routeRow.max_load_kg),
      collectorAvailable,
      stops,
    },
    { requestId }
  );

  return jsonOk({ data: proposal }, requestId, 200);
}
