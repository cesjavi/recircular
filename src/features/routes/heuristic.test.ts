import { describe, expect, it } from "vitest";
import {
  haversineMeters,
  suggestRouteStopOrder,
  type HeuristicStopInput,
} from "@/features/routes/heuristic";

describe("suggestRouteStopOrder (heurística opcional P12)", () => {
  it("marca siempre advisoryOnly=true y respeta ventanas horarias más urgentes", () => {
    const stops: HeuristicStopInput[] = [
      {
        id: "stop-tarde",
        windowFrom: "2026-12-29T14:00:00Z",
        windowTo: "2026-12-29T16:00:00Z",
        plannedKg: 12,
        approxLat: -34.6186,
        approxLon: -58.4426,
      },
      {
        id: "stop-temprano",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T13:00:00Z",
        plannedKg: 10,
        approxLat: -34.605,
        approxLon: -58.42,
      },
    ];

    const result = suggestRouteStopOrder(stops, {
      lat: -34.6186,
      lon: -58.4426,
    });

    expect(result.advisoryOnly).toBe(true);
    expect(result.suggestedStopIds).toEqual(["stop-temprano", "stop-tarde"]);
    expect(result.windowConflictStopIds).toEqual([]);
    expect(result.estimatedTotalDistanceMeters).toBeGreaterThan(0);
  });

  it("cuando las ventanas coinciden, ordena por vecino más cercano sobre coordenadas aproximadas", () => {
    const stops: HeuristicStopInput[] = [
      {
        id: "stop-lejos",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T15:00:00Z",
        plannedKg: 15,
        approxLat: -34.58, // Palermo
        approxLon: -58.42,
      },
      {
        id: "stop-cerca",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T15:00:00Z",
        plannedKg: 8,
        approxLat: -34.619, // Caballito
        approxLon: -58.441,
      },
    ];

    const result = suggestRouteStopOrder(stops, {
      lat: -34.6186,
      lon: -58.4426,
    });

    expect(result.suggestedStopIds).toEqual(["stop-cerca", "stop-lejos"]);
  });

  it("es determinista cuando no hay coordenadas (desempata por cierre de ventana e ID)", () => {
    const stops: HeuristicStopInput[] = [
      {
        id: "b-stop",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T14:00:00Z",
        plannedKg: 5,
      },
      {
        id: "a-stop",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T14:00:00Z",
        plannedKg: 5,
      },
    ];

    const r1 = suggestRouteStopOrder(stops);
    const r2 = suggestRouteStopOrder([...stops].reverse());

    expect(r1.suggestedStopIds).toEqual(["a-stop", "b-stop"]);
    expect(r2.suggestedStopIds).toEqual(["a-stop", "b-stop"]);
  });

  it("reporta advertencia si una parada resulta inalcanzable dentro de su ventana", () => {
    const stops: HeuristicStopInput[] = [
      {
        id: "stop-1",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T12:15:00Z",
        plannedKg: 10,
        approxLat: -34.6186,
        approxLon: -58.4426,
      },
      {
        id: "stop-2-imposible",
        windowFrom: "2026-12-29T12:00:00Z",
        windowTo: "2026-12-29T12:10:00Z",
        plannedKg: 10,
        approxLat: -34.55,
        approxLon: -58.46,
      },
    ];

    const result = suggestRouteStopOrder(stops, {
      lat: -34.6186,
      lon: -58.4426,
    });
    expect(result.windowConflictStopIds.length).toBeGreaterThan(0);
    expect(result.rationale).toContain("Advertencia");
  });

  it("calcula distancias Haversine coherentes en CABA", () => {
    // Caballito a Almagro (~2.3 km)
    const dist = haversineMeters(-34.6186, -58.4426, -34.6092, -58.4201);
    expect(dist).toBeGreaterThan(2000);
    expect(dist).toBeLessThan(2800);
  });
});
