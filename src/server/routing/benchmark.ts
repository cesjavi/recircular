import type { TravelMatrixProvider } from "@/server/routing/matrix-adapter";
import {
  optimizeCooperativeRoute,
  type RouteOptimizationInput,
} from "@/server/routing/optimizer";

/**
 * Comparador reproducible: línea base manual vs. propuesta optimizada (Fase 5 / P15).
 * Regla de integridad:
 *  - Nunca afirmar beneficios reales no medidos (`realWorldBenefitClaimed: false`).
 *  - Reportar km, tiempo, cumplimiento horario, tasa de rechazos (si existe dato) y
 *    costo operativo por kg (solo si se provee tarifa explícita; si no, `null`).
 */

export interface RouteBenchmarkCase {
  caseId: string;
  input: RouteOptimizationInput;
  /** Orden manual de línea base (IDs en el orden que eligió el coordinador sin optimizador). */
  manualOrderStopIds: string[];
  /** Cantidad de paradas rechazadas observadas en el dataset (sintético o autorizado). */
  observedRejectedStops?: number;
}

export interface BenchmarkAggregateMetrics {
  totalDistanceKm: number;
  totalDurationMin: number;
  avgWindowComplianceRate: number;
  rejectionRate: number;
  totalPlannedKg: number;
  costPerKgArs: number | null;
}

export interface BenchmarkComparisonReport {
  datasetScope: string;
  realWorldBenefitClaimed: false;
  casesEvaluated: number;
  manualBaseline: BenchmarkAggregateMetrics;
  proposedAlgorithm: BenchmarkAggregateMetrics;
  deltas: {
    distanceKmDiff: number;
    durationMinDiff: number;
    complianceRateDiff: number;
    costPerKgArsDiff: number | null;
  };
  note: string;
}

export async function compareManualVsProposedRoutes(
  provider: TravelMatrixProvider,
  cases: readonly RouteBenchmarkCase[],
  options?: {
    datasetScope?: string;
    costPerKmArs?: number | null;
    costPerHourArs?: number | null;
  }
): Promise<BenchmarkComparisonReport> {
  const scope = options?.datasetScope ?? "synthetic_authorized_benchmark_only";
  const costPerKm = options?.costPerKmArs ?? null;
  const costPerHour = options?.costPerHourArs ?? null;

  let manualDistKm = 0;
  let manualDurMin = 0;
  let manualCompSum = 0;

  let propDistKm = 0;
  let propDurMin = 0;
  let propCompSum = 0;

  let totalStops = 0;
  let totalRejectedStops = 0;
  let totalPlannedKg = 0;

  for (const c of cases) {
    const stopById = new Map(c.input.stops.map((s) => [s.id, s]));
    const manualStops = c.manualOrderStopIds
      .map((id) => stopById.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    // Evaluar línea base manual sobre la misma matriz de viaje (sin reordenar)
    const waypoints = [
      ...(c.input.depot ? [c.input.depot] : []),
      ...manualStops.map((s) => ({
        id: s.id,
        approxLat: s.approxLat,
        approxLon: s.approxLon,
      })),
    ];
    const matrix = await provider.computeMatrix(
      waypoints,
      new AbortController().signal
    );

    const hasDepot = Boolean(c.input.depot);
    const offset = hasDepot ? 1 : 0;
    let prev = hasDepot ? 0 : -1;
    let curMs =
      manualStops.length > 0 ? Date.parse(manualStops[0]!.windowFrom) : Date.now();
    let mDist = 0;
    let mDur = 0;
    let mOnTime = 0;

    for (let i = 0; i < manualStops.length; i += 1) {
      const st = manualStops[i]!;
      const idx = i + offset;
      const d = prev >= 0 ? (matrix.distancesMeters[prev]?.[idx] ?? 0) : 0;
      const t = prev >= 0 ? (matrix.durationsSeconds[prev]?.[idx] ?? 0) : 0;
      mDist += d;
      mDur += t;
      const arr = Math.max(curMs + t * 1000, Date.parse(st.windowFrom));
      if (arr <= Date.parse(st.windowTo)) mOnTime += 1;
      const svc = st.serviceSeconds ?? 600;
      curMs = arr + svc * 1000;
      mDur += svc;
      prev = idx;
    }

    manualDistKm += mDist / 1000;
    manualDurMin += mDur / 60;
    manualCompSum +=
      manualStops.length > 0 ? mOnTime / manualStops.length : 1;

    // Evaluar propuesta optimizada
    const proposal = await optimizeCooperativeRoute(provider, c.input);
    propDistKm += proposal.estimatedDistanceKm;
    propDurMin += proposal.estimatedDurationMin;
    propCompSum += proposal.onTimeComplianceRate;

    totalStops += c.input.stops.length;
    totalRejectedStops += c.observedRejectedStops ?? 0;
    totalPlannedKg += proposal.totalPlannedKg;
  }

  const n = Math.max(1, cases.length);
  const rejectionRate =
    totalStops > 0 ? Number((totalRejectedStops / totalStops).toFixed(4)) : 0;

  const computeCostPerKg = (km: number, min: number): number | null => {
    if (
      totalPlannedKg <= 0 ||
      (costPerKm === null && costPerHour === null)
    ) {
      return null;
    }
    const totalCost =
      km * (costPerKm ?? 0) + (min / 60) * (costPerHour ?? 0);
    return Number((totalCost / totalPlannedKg).toFixed(2));
  };

  const manualCost = computeCostPerKg(manualDistKm, manualDurMin);
  const propCost = computeCostPerKg(propDistKm, propDurMin);

  const manualBaseline: BenchmarkAggregateMetrics = {
    totalDistanceKm: Number(manualDistKm.toFixed(2)),
    totalDurationMin: Math.round(manualDurMin),
    avgWindowComplianceRate: Number((manualCompSum / n).toFixed(4)),
    rejectionRate,
    totalPlannedKg: Number(totalPlannedKg.toFixed(3)),
    costPerKgArs: manualCost,
  };

  const proposedAlgorithm: BenchmarkAggregateMetrics = {
    totalDistanceKm: Number(propDistKm.toFixed(2)),
    totalDurationMin: Math.round(propDurMin),
    avgWindowComplianceRate: Number((propCompSum / n).toFixed(4)),
    rejectionRate,
    totalPlannedKg: Number(totalPlannedKg.toFixed(3)),
    costPerKgArs: propCost,
  };

  return {
    datasetScope: scope,
    realWorldBenefitClaimed: false,
    casesEvaluated: cases.length,
    manualBaseline,
    proposedAlgorithm,
    deltas: {
      distanceKmDiff: Number(
        (proposedAlgorithm.totalDistanceKm - manualBaseline.totalDistanceKm).toFixed(2)
      ),
      durationMinDiff:
        proposedAlgorithm.totalDurationMin - manualBaseline.totalDurationMin,
      complianceRateDiff: Number(
        (
          proposedAlgorithm.avgWindowComplianceRate -
          manualBaseline.avgWindowComplianceRate
        ).toFixed(4)
      ),
      costPerKgArsDiff:
        manualCost !== null && propCost !== null
          ? Number((propCost - manualCost).toFixed(2))
          : null,
    },
    note: "Resultados obtenidos sobre conjunto sintético/autorizado; no constituyen ahorros medidos en calle hasta validación en piloto operativo.",
  };
}
