// @vitest-environment node
import { describe, expect, it } from "vitest";
import { compareManualVsProposedRoutes } from "@/server/routing/benchmark";
import {
  approximateWaypointSchema,
  LocalUrbanGridMatrixProvider,
  type TravelMatrixProvider,
} from "@/server/routing/matrix-adapter";
import {
  optimizeCooperativeRoute,
  type ConstrainedRouteStop,
} from "@/server/routing/optimizer";

const DEPOT = { id: "depot-caballito", approxLat: -34.6186, approxLon: -58.4426 };

function makeStops(): ConstrainedRouteStop[] {
  return [
    {
      id: "stop-palermo",
      approxLat: -34.588,
      approxLon: -58.42,
      plannedKg: 15,
      windowFrom: "2026-12-30T12:00:00Z",
      windowTo: "2026-12-30T15:00:00Z",
      withinCoverage: true,
    },
    {
      id: "stop-caballito",
      approxLat: -34.619,
      approxLon: -58.441,
      plannedKg: 12,
      windowFrom: "2026-12-30T12:00:00Z",
      windowTo: "2026-12-30T15:00:00Z",
      withinCoverage: true,
    },
    {
      id: "stop-almagro",
      approxLat: -34.609,
      approxLon: -58.425,
      plannedKg: 18,
      windowFrom: "2026-12-30T12:00:00Z",
      windowTo: "2026-12-30T15:00:00Z",
      withinCoverage: true,
    },
  ];
}

describe("Optimización de rutas cooperativas y comparador (P15)", () => {
  it("rechaza campos privados (address/preciseLocation) en waypoints de matriz", () => {
    const res = approximateWaypointSchema.safeParse({
      id: "s1",
      approxLat: -34.61,
      approxLon: -58.44,
      address: "Calle Privada 123",
    });
    expect(res.success).toBe(false);
  });

  it("propone ruta factible más corta que una secuencia manual zigzagueante sin auto-aplicar", async () => {
    const provider = new LocalUrbanGridMatrixProvider();
    const proposal = await optimizeCooperativeRoute(provider, {
      routeId: "route-1",
      maxLoadKg: 100,
      collectorAvailable: true,
      depot: DEPOT,
      stops: makeStops(),
    });

    expect(proposal.status).toBe("proposed");
    expect(proposal.feasible).toBe(true);
    expect(proposal.autoApplied).toBe(false);
    expect(proposal.coordinatorEditable).toBe(true);
    expect(proposal.proposedStopIds).toEqual([
      "stop-caballito",
      "stop-almagro",
      "stop-palermo",
    ]);
    expect(proposal.onTimeComplianceRate).toBe(1);
    expect(proposal.estimatedDistanceKm).toBeGreaterThan(0);
  });

  it("detecta rutas inviables por capacidad, cobertura, disponibilidad del recuperador y ventanas inalcanzables", async () => {
    const provider = new LocalUrbanGridMatrixProvider();

    // Capacidad excedida + recuperador no disponible + parada fuera de cobertura
    const stops = makeStops();
    stops[0]!.withinCoverage = false;
    const infeasible1 = await optimizeCooperativeRoute(provider, {
      routeId: "route-infeasible-1",
      maxLoadKg: 20, // suma = 45 kg
      collectorAvailable: false,
      depot: DEPOT,
      stops,
    });
    expect(infeasible1.status).toBe("infeasible");
    expect(infeasible1.feasible).toBe(false);
    expect(infeasible1.infeasibilityCodes).toContain("CAPACITY_EXCEEDED");
    expect(infeasible1.infeasibilityCodes).toContain("COLLECTOR_UNAVAILABLE");
    expect(infeasible1.infeasibilityCodes).toContain("OUTSIDE_COVERAGE");

    // Ventana horaria físicamente inalcanzable
    const tightStops: ConstrainedRouteStop[] = [
      {
        id: "stop-a",
        approxLat: -34.619,
        approxLon: -58.441,
        plannedKg: 10,
        windowFrom: "2026-12-30T12:00:00Z",
        windowTo: "2026-12-30T12:15:00Z",
        withinCoverage: true,
      },
      {
        id: "stop-b-lejos",
        approxLat: -34.54, // Belgrano/Núñez ~11 km
        approxLon: -58.46,
        plannedKg: 10,
        windowFrom: "2026-12-30T12:00:00Z",
        windowTo: "2026-12-30T12:15:00Z",
        withinCoverage: true,
      },
    ];
    const infeasible2 = await optimizeCooperativeRoute(provider, {
      routeId: "route-infeasible-2",
      maxLoadKg: 50,
      collectorAvailable: true,
      depot: DEPOT,
      stops: tightStops,
    });
    expect(infeasible2.status).toBe("infeasible");
    expect(infeasible2.infeasibilityCodes).toContain("TIME_WINDOW_UNREACHABLE");
  });

  it("degrada a fallback_manual cuando el proveedor de matriz está caído", async () => {
    const downProvider: TravelMatrixProvider = {
      name: "down-matrix-provider",
      privacyMode: "public_grid_only",
      async computeMatrix() {
        throw new Error("ECONNREFUSED");
      },
    };

    const res = await optimizeCooperativeRoute(downProvider, {
      routeId: "route-fallback",
      maxLoadKg: 100,
      collectorAvailable: true,
      depot: DEPOT,
      stops: makeStops(),
    });

    expect(res.status).toBe("fallback_manual");
    expect(res.decisionTrace.fallbackUsed).toBe(true);
    expect(res.proposedStopIds).toEqual([
      "stop-palermo",
      "stop-caballito",
      "stop-almagro",
    ]);
  });

  it("compara línea base manual vs propuesta en dataset sintético reportando km, tiempo, cumplimiento, rechazos y costo/kg", async () => {
    const provider = new LocalUrbanGridMatrixProvider();
    const report = await compareManualVsProposedRoutes(
      provider,
      [
        {
          caseId: "caba-demo-1",
          input: {
            routeId: "bench-1",
            maxLoadKg: 100,
            collectorAvailable: true,
            depot: DEPOT,
            stops: makeStops(),
          },
          // Orden manual subóptimo: Palermo -> Caballito -> Almagro
          manualOrderStopIds: ["stop-palermo", "stop-caballito", "stop-almagro"],
          observedRejectedStops: 0,
        },
      ],
      {
        datasetScope: "synthetic_caba_benchmark_v1",
        costPerKmArs: 450,
        costPerHourArs: 5000,
      }
    );

    expect(report.realWorldBenefitClaimed).toBe(false);
    expect(report.casesEvaluated).toBe(1);
    expect(report.proposedAlgorithm.totalDistanceKm).toBeLessThan(
      report.manualBaseline.totalDistanceKm
    );
    expect(report.deltas.distanceKmDiff).toBeLessThan(0);
    expect(report.manualBaseline.costPerKgArs).not.toBeNull();
    expect(report.proposedAlgorithm.costPerKgArs).not.toBeNull();
  });
});
