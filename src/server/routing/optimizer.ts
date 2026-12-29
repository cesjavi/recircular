import { logStructured } from "@/lib/observability/logger";
import {
  approximateWaypointSchema,
  type ApproximateWaypoint,
  type TravelMatrixProvider,
  type TravelMatrixResult,
} from "@/server/routing/matrix-adapter";

/**
 * Optimizador sencillo con restricciones reales (Fase 5 / P15):
 *  - Respeta capacidad máxima (`maxLoadKg`), ventanas horarias (`windowFrom`..`windowTo`),
 *    cobertura verificada (`withinCoverage`) y disponibilidad del recuperador.
 *  - Algoritmo transparente en dos pasos: construcción respetando ventanas + mejora local
 *    2-opt verificando factibilidad en cada intercambio (sin solver pesado hasta tener
 *    necesidad medida en piloto).
 *  - Nunca se auto-aplica (`autoApplied: false`): el coordinador puede editar/descartar
 *    y se conserva la trazabilidad de decisión.
 */

export interface ConstrainedRouteStop {
  id: string;
  approxLat: number;
  approxLon: number;
  plannedKg: number;
  windowFrom: string;
  windowTo: string;
  withinCoverage: boolean;
  serviceSeconds?: number;
}

export interface RouteOptimizationInput {
  routeId: string;
  maxLoadKg: number;
  collectorAvailable: boolean;
  depot?: ApproximateWaypoint | null;
  stops: readonly ConstrainedRouteStop[];
}

export type InfeasibilityCode =
  | "COLLECTOR_UNAVAILABLE"
  | "CAPACITY_EXCEEDED"
  | "OUTSIDE_COVERAGE"
  | "TIME_WINDOW_UNREACHABLE"
  | "EMPTY_ROUTE";

export interface RouteScheduleLeg {
  stopId: string;
  order: number;
  arrivalIso: string;
  departureIso: string;
  legDistanceMeters: number;
  legDurationSeconds: number;
  onTime: boolean;
}

export interface RouteOptimizationProposal {
  routeId: string;
  status: "proposed" | "infeasible" | "fallback_manual";
  feasible: boolean;
  autoApplied: false;
  coordinatorEditable: true;
  provider: string;
  privacyMode: "public_grid_only";
  proposedStopIds: string[];
  totalPlannedKg: number;
  maxLoadKg: number;
  estimatedDistanceKm: number;
  estimatedDurationMin: number;
  onTimeComplianceRate: number;
  infeasibilityCodes: InfeasibilityCode[];
  infeasibilityDetails: string[];
  schedule: RouteScheduleLeg[];
  decisionTrace: {
    algorithm: string;
    computedAt: string;
    constraintsChecked: string[];
    fallbackUsed: boolean;
    notes: string;
  };
}

const DEFAULT_SERVICE_SECONDS = 600;

function evaluateOrder(
  orderIndices: readonly number[],
  stops: readonly ConstrainedRouteStop[],
  matrix: TravelMatrixResult,
  hasDepot: boolean
): {
  totalDistM: number;
  totalDurSec: number;
  onTimeCount: number;
  legs: RouteScheduleLeg[];
} {
  const offset = hasDepot ? 1 : 0;
  let prevMatrixIdx = hasDepot ? 0 : -1;
  let currentEpochMs =
    orderIndices.length > 0
      ? Date.parse(stops[orderIndices[0]!]!.windowFrom)
      : Date.now();
  let totalDistM = 0;
  let totalDurSec = 0;
  let onTimeCount = 0;
  const legs: RouteScheduleLeg[] = [];

  for (let pos = 0; pos < orderIndices.length; pos += 1) {
    const stopIdx = orderIndices[pos]!;
    const stop = stops[stopIdx]!;
    const currMatrixIdx = stopIdx + offset;

    const legDist =
      prevMatrixIdx >= 0
        ? (matrix.distancesMeters[prevMatrixIdx]?.[currMatrixIdx] ?? 0)
        : 0;
    const legDur =
      prevMatrixIdx >= 0
        ? (matrix.durationsSeconds[prevMatrixIdx]?.[currMatrixIdx] ?? 0)
        : 0;

    totalDistM += legDist;
    totalDurSec += legDur;

    const winStartMs = Date.parse(stop.windowFrom);
    const winEndMs = Date.parse(stop.windowTo);
    const arrivalMs = Math.max(currentEpochMs + legDur * 1000, winStartMs);
    const onTime = arrivalMs <= winEndMs;
    if (onTime) onTimeCount += 1;

    const serviceSec = stop.serviceSeconds ?? DEFAULT_SERVICE_SECONDS;
    const departureMs = arrivalMs + serviceSec * 1000;
    totalDurSec += serviceSec;

    legs.push({
      stopId: stop.id,
      order: pos + 1,
      arrivalIso: new Date(arrivalMs).toISOString(),
      departureIso: new Date(departureMs).toISOString(),
      legDistanceMeters: legDist,
      legDurationSeconds: legDur,
      onTime,
    });

    currentEpochMs = departureMs;
    prevMatrixIdx = currMatrixIdx;
  }

  return { totalDistM, totalDurSec, onTimeCount, legs };
}

export async function optimizeCooperativeRoute(
  provider: TravelMatrixProvider,
  input: RouteOptimizationInput,
  options?: { timeoutMs?: number; requestId?: string }
): Promise<RouteOptimizationProposal> {
  const computedAt = new Date().toISOString();
  const totalPlannedKg = Number(
    input.stops.reduce((acc, s) => acc + s.plannedKg, 0).toFixed(3)
  );
  const manualIds = input.stops.map((s) => s.id);
  const infeasibilityCodes: InfeasibilityCode[] = [];
  const infeasibilityDetails: string[] = [];

  if (input.stops.length === 0) {
    infeasibilityCodes.push("EMPTY_ROUTE");
    infeasibilityDetails.push("El recorrido no tiene paradas cargadas.");
  }
  if (!input.collectorAvailable) {
    infeasibilityCodes.push("COLLECTOR_UNAVAILABLE");
    infeasibilityDetails.push(
      "El recuperador asignado no confirmó disponibilidad para este recorrido."
    );
  }
  if (totalPlannedKg > input.maxLoadKg) {
    infeasibilityCodes.push("CAPACITY_EXCEEDED");
    infeasibilityDetails.push(
      `Carga total (${totalPlannedKg} kg) excede la capacidad máxima del recorrido (${input.maxLoadKg} kg).`
    );
  }
  const outsideStops = input.stops.filter((s) => !s.withinCoverage);
  if (outsideStops.length > 0) {
    infeasibilityCodes.push("OUTSIDE_COVERAGE");
    infeasibilityDetails.push(
      `${outsideStops.length} parada(s) quedan fuera de la cobertura verificada de la cooperativa.`
    );
  }

  if (infeasibilityCodes.length > 0) {
    return {
      routeId: input.routeId,
      status: "infeasible",
      feasible: false,
      autoApplied: false,
      coordinatorEditable: true,
      provider: provider.name,
      privacyMode: provider.privacyMode,
      proposedStopIds: manualIds,
      totalPlannedKg,
      maxLoadKg: input.maxLoadKg,
      estimatedDistanceKm: 0,
      estimatedDurationMin: 0,
      onTimeComplianceRate: 0,
      infeasibilityCodes,
      infeasibilityDetails,
      schedule: [],
      decisionTrace: {
        algorithm: "constrained-greedy+2opt-v1",
        computedAt,
        constraintsChecked: [
          "collector_availability",
          "max_load_kg",
          "coverage_polygon",
          "time_windows",
        ],
        fallbackUsed: false,
        notes:
          "Recorrido marcado como inviable antes de consultar matriz; revisar restricciones manualmente.",
      },
    };
  }

  const waypoints: ApproximateWaypoint[] = [];
  const hasDepot = Boolean(input.depot);
  if (input.depot) {
    waypoints.push(approximateWaypointSchema.parse(input.depot));
  }
  for (const s of input.stops) {
    waypoints.push(
      approximateWaypointSchema.parse({
        id: s.id,
        approxLat: s.approxLat,
        approxLon: s.approxLon,
      })
    );
  }

  const timeoutMs = Math.min(10_000, Math.max(500, options?.timeoutMs ?? 4_000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let matrix: TravelMatrixResult;
  try {
    matrix = await provider.computeMatrix(waypoints, controller.signal);
  } catch {
    logStructured("warn", "routing.optimize.fallback_manual", {
      requestId: options?.requestId,
      routeId: input.routeId,
      provider: provider.name,
    });
    return {
      routeId: input.routeId,
      status: "fallback_manual",
      feasible: true,
      autoApplied: false,
      coordinatorEditable: true,
      provider: provider.name,
      privacyMode: provider.privacyMode,
      proposedStopIds: manualIds,
      totalPlannedKg,
      maxLoadKg: input.maxLoadKg,
      estimatedDistanceKm: 0,
      estimatedDurationMin: 0,
      onTimeComplianceRate: 1,
      infeasibilityCodes: [],
      infeasibilityDetails: [],
      schedule: [],
      decisionTrace: {
        algorithm: "manual-fallback",
        computedAt,
        constraintsChecked: [
          "collector_availability",
          "max_load_kg",
          "coverage_polygon",
        ],
        fallbackUsed: true,
        notes:
          "El proveedor de matriz de viaje no respondió; se conserva el orden manual sin bloquear al coordinador.",
      },
    };
  } finally {
    clearTimeout(timer);
  }

  // Paso 1: orden inicial greedy por urgencia de cierre de ventana + menor tiempo de viaje
  const offset = hasDepot ? 1 : 0;
  const remaining = input.stops.map((_, i) => i);
  const order: number[] = [];
  let prevMatrixIdx = hasDepot ? 0 : -1;

  while (remaining.length > 0) {
    const earliestEnd = Math.min(
      ...remaining.map((idx) => Date.parse(input.stops[idx]!.windowTo))
    );
    const horizon = earliestEnd + 45 * 60 * 1000;
    const pool = remaining.filter(
      (idx) => Date.parse(input.stops[idx]!.windowTo) <= horizon
    );
    const candidates = pool.length > 0 ? pool : remaining;

    candidates.sort((a, b) => {
      const durA =
        prevMatrixIdx >= 0
          ? (matrix.durationsSeconds[prevMatrixIdx]?.[a + offset] ?? 0)
          : 0;
      const durB =
        prevMatrixIdx >= 0
          ? (matrix.durationsSeconds[prevMatrixIdx]?.[b + offset] ?? 0)
          : 0;
      if (durA !== durB) return durA - durB;
      const endDiff =
        Date.parse(input.stops[a]!.windowTo) -
        Date.parse(input.stops[b]!.windowTo);
      if (endDiff !== 0) return endDiff;
      return input.stops[a]!.id.localeCompare(input.stops[b]!.id);
    });

    const chosen = candidates[0]!;
    order.push(chosen);
    remaining.splice(remaining.indexOf(chosen), 1);
    prevMatrixIdx = chosen + offset;
  }

  // Paso 2: mejora local 2-opt conservando o mejorando cumplimiento horario y reduciendo distancia
  let bestEval = evaluateOrder(order, input.stops, matrix, hasDepot);
  let improved = true;
  let iterations = 0;
  while (improved && iterations < 50) {
    improved = false;
    iterations += 1;
    for (let i = 0; i < order.length - 1; i += 1) {
      for (let j = i + 1; j < order.length; j += 1) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];
        const candEval = evaluateOrder(candidate, input.stops, matrix, hasDepot);
        const betterCompliance = candEval.onTimeCount > bestEval.onTimeCount;
        const sameComplianceShorter =
          candEval.onTimeCount === bestEval.onTimeCount &&
          candEval.totalDistM < bestEval.totalDistM;
        if (betterCompliance || sameComplianceShorter) {
          order.splice(0, order.length, ...candidate);
          bestEval = candEval;
          improved = true;
        }
      }
    }
  }

  const allOnTime = bestEval.onTimeCount === input.stops.length;
  if (!allOnTime) {
    infeasibilityCodes.push("TIME_WINDOW_UNREACHABLE");
    infeasibilityDetails.push(
      `${input.stops.length - bestEval.onTimeCount} parada(s) no alcanzan a visitarse dentro de su ventana horaria.`
    );
  }

  return {
    routeId: input.routeId,
    status: allOnTime ? "proposed" : "infeasible",
    feasible: allOnTime,
    autoApplied: false,
    coordinatorEditable: true,
    provider: matrix.provider,
    privacyMode: matrix.privacyMode,
    proposedStopIds: order.map((idx) => input.stops[idx]!.id),
    totalPlannedKg,
    maxLoadKg: input.maxLoadKg,
    estimatedDistanceKm: Number((bestEval.totalDistM / 1000).toFixed(2)),
    estimatedDurationMin: Math.round(bestEval.totalDurSec / 60),
    onTimeComplianceRate: Number(
      (bestEval.onTimeCount / input.stops.length).toFixed(4)
    ),
    infeasibilityCodes,
    infeasibilityDetails,
    schedule: bestEval.legs,
    decisionTrace: {
      algorithm: "constrained-greedy+2opt-v1",
      computedAt,
      constraintsChecked: [
        "collector_availability",
        "max_load_kg",
        "coverage_polygon",
        "time_windows",
      ],
      fallbackUsed: false,
      notes: allOnTime
        ? "Propuesta factible lista para revisión y edición manual del coordinador."
        : "Existen conflictos de ventana horaria; revisar o dividir el recorrido manualmente.",
    },
  };
}
