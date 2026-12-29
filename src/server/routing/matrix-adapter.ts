import { z } from "zod";
import { haversineMeters } from "@/features/routes/heuristic";

/**
 * Adaptador de matriz de viaje para optimización de rutas cooperativas (Fase 5 / P15).
 *
 * Reglas de privacidad y operación:
 *  - Nunca recibe domicilios privados (`address`), `precise_location` ni PII.
 *  - Solo opera con coordenadas cuantizadas/aproximadas de grilla pública (500 m).
 *  - Ningún proveedor externo pago se activa sin evaluación de costos, términos y
 *    base legal de datos acordada; por defecto usa `LocalUrbanGridMatrixProvider`.
 */

export const approximateWaypointSchema = z
  .object({
    id: z.string().min(1).max(80),
    approxLat: z.number().min(-85.05).max(85.05),
    approxLon: z.number().min(-180).max(180),
  })
  .strict(); // Rechaza campos privados accidentales como address o preciseLocation

export type ApproximateWaypoint = z.infer<typeof approximateWaypointSchema>;

export interface TravelMatrixResult {
  provider: string;
  privacyMode: "public_grid_only";
  /** Distancias estimadas en metros: distancesMeters[i][j] desde waypoint i hasta j. */
  distancesMeters: number[][];
  /** Tiempos estimados de viaje en segundos: durationsSeconds[i][j]. */
  durationsSeconds: number[][];
  estimatedCostUsd: number;
}

export interface TravelMatrixProvider {
  readonly name: string;
  readonly privacyMode: "public_grid_only";
  computeMatrix(
    waypoints: readonly ApproximateWaypoint[],
    signal: AbortSignal
  ): Promise<TravelMatrixResult>;
}

/**
 * Factor conservador de red vial urbana en cuadrícula (CABA ~1.30x distancia geodésica)
 * y velocidad promedio conservadora de 18 km/h (5 m/s) para carros/utilitarios urbanos.
 */
const URBAN_GRID_FACTOR = 1.3;
const CONSERVATIVE_SPEED_M_PER_SEC = 5;

export class LocalUrbanGridMatrixProvider implements TravelMatrixProvider {
  readonly name = "local-urban-grid-v1";
  readonly privacyMode = "public_grid_only" as const;

  async computeMatrix(
    waypoints: readonly ApproximateWaypoint[],
    signal: AbortSignal
  ): Promise<TravelMatrixResult> {
    if (signal.aborted) {
      throw new Error("ROUTING_ABORTED");
    }

    // Validación estricta para impedir filtración de campos privados
    const validated = waypoints.map((w) => approximateWaypointSchema.parse(w));
    const n = validated.length;
    const distancesMeters: number[][] = Array.from({ length: n }, () =>
      Array<number>(n).fill(0)
    );
    const durationsSeconds: number[][] = Array.from({ length: n }, () =>
      Array<number>(n).fill(0)
    );

    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        const a = validated[i]!;
        const b = validated[j]!;
        const straight = haversineMeters(
          a.approxLat,
          a.approxLon,
          b.approxLat,
          b.approxLon
        );
        const gridDist = Math.round(straight * URBAN_GRID_FACTOR);
        distancesMeters[i]![j] = gridDist;
        durationsSeconds[i]![j] = Math.round(
          gridDist / CONSERVATIVE_SPEED_M_PER_SEC
        );
      }
    }

    return {
      provider: this.name,
      privacyMode: this.privacyMode,
      distancesMeters,
      durationsSeconds,
      estimatedCostUsd: 0,
    };
  }
}
