import { EARTH_MEAN_RADIUS_M } from "@/lib/geo/public-grid";

/**
 * Heurística opcional de ordenamiento de paradas cooperativas.
 * Regla de producto (P12):
 *   - El orden manual es el modo por defecto.
 *   - Esta heurística es estrictamente sugerida (`advisoryOnly: true`) y
 *     requiere confirmación explícita del coordinador; nunca impone rutas
 *     ni cargas sin validación humana.
 *   - Respeta ventanas horarias (`windowFrom` / `windowTo`) priorizando
 *     paradas cuya ventana cierra antes y desempatando por proximidad
 *     aproximada (vecino más cercano sobre coordenadas aproximadas/públicas)
 *     e identificador determinista.
 */

export interface HeuristicStopInput {
  id: string;
  windowFrom: string;
  windowTo: string;
  plannedKg: number;
  /** Coordenadas aproximadas (grilla pública) cuando están disponibles. */
  approxLat?: number | null;
  approxLon?: number | null;
}

export interface HeuristicStartPoint {
  lat: number;
  lon: number;
}

export interface HeuristicOrderResult {
  advisoryOnly: true;
  suggestedStopIds: string[];
  estimatedTotalDistanceMeters: number;
  windowConflictStopIds: string[];
  rationale: string;
}

/** Velocidad urbana promedio conservadora para estimar traslados en CABA (18 km/h = 5 m/s). */
const URBAN_SPEED_M_PER_SEC = 5;
/** Tiempo estimado de carga/entrega en parada (10 minutos). */
const STOP_SERVICE_SEC = 600;

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * EARTH_MEAN_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function hasCoords(
  stop: HeuristicStopInput
): stop is HeuristicStopInput & { approxLat: number; approxLon: number } {
  return (
    typeof stop.approxLat === "number" &&
    Number.isFinite(stop.approxLat) &&
    typeof stop.approxLon === "number" &&
    Number.isFinite(stop.approxLon)
  );
}

/**
 * Sugiere un orden determinista para un conjunto de paradas respetando ventanas
 * horarias (urgencia por cierre de ventana + cercanía cuando las ventanas se
 * solapan). Nunca muta la entrada.
 */
export function suggestRouteStopOrder(
  stops: readonly HeuristicStopInput[],
  startPoint?: HeuristicStartPoint | null
): HeuristicOrderResult {
  if (stops.length <= 1) {
    return {
      advisoryOnly: true,
      suggestedStopIds: stops.map((s) => s.id),
      estimatedTotalDistanceMeters: 0,
      windowConflictStopIds: [],
      rationale:
        stops.length === 0
          ? "Sin paradas cargadas en el recorrido."
          : "Una sola parada; no requiere reordenamiento.",
    };
  }

  const remaining = [...stops];
  const ordered: HeuristicStopInput[] = [];
  const windowConflictStopIds: string[] = [];

  let currentPoint: HeuristicStartPoint | null = startPoint ?? null;
  let totalDistance = 0;

  // Instante inicial de referencia: la apertura más temprana entre las paradas
  let currentEpochMs = Math.min(
    ...remaining.map((s) => Date.parse(s.windowFrom)).filter(Number.isFinite)
  );

  while (remaining.length > 0) {
    // Ventana de urgencia: paradas cuyo cierre está dentro de 45 min del cierre más próximo
    const earliestWindowEnd = Math.min(
      ...remaining.map((s) => Date.parse(s.windowTo))
    );
    const urgencyHorizonMs = earliestWindowEnd + 45 * 60 * 1000;

    const candidates = remaining.filter(
      (s) => Date.parse(s.windowTo) <= urgencyHorizonMs
    );
    const pool = candidates.length > 0 ? candidates : remaining;

    pool.sort((a, b) => {
      const aEnd = Date.parse(a.windowTo);
      const bEnd = Date.parse(b.windowTo);
      const aStart = Date.parse(a.windowFrom);
      const bStart = Date.parse(b.windowFrom);

      // 1. Si hay punto actual y ambos tienen coordenadas aproximadas, priorizar
      //    quien sigue siendo alcanzable antes de su windowTo, y luego menor distancia
      const aDist =
        currentPoint && hasCoords(a)
          ? haversineMeters(
              currentPoint.lat,
              currentPoint.lon,
              a.approxLat,
              a.approxLon
            )
          : null;
      const bDist =
        currentPoint && hasCoords(b)
          ? haversineMeters(
              currentPoint.lat,
              currentPoint.lon,
              b.approxLat,
              b.approxLon
            )
          : null;

      const aTravelMs =
        aDist !== null ? (aDist / URBAN_SPEED_M_PER_SEC) * 1000 : 0;
      const bTravelMs =
        bDist !== null ? (bDist / URBAN_SPEED_M_PER_SEC) * 1000 : 0;

      const aArrival = Math.max(currentEpochMs + aTravelMs, aStart);
      const bArrival = Math.max(currentEpochMs + bTravelMs, bStart);

      const aFeasible = aArrival <= aEnd ? 0 : 1;
      const bFeasible = bArrival <= bEnd ? 0 : 1;
      if (aFeasible !== bFeasible) return aFeasible - bFeasible;

      // 2. Menor distancia aproximada dentro del mismo grupo de urgencia horaria
      if (aDist !== null && bDist !== null && aDist !== bDist) {
        return aDist - bDist;
      }

      // 3. Ventana que cierra antes
      if (aEnd !== bEnd) return aEnd - bEnd;

      // 4. Ventana que abre antes
      if (aStart !== bStart) return aStart - bStart;

      // 5. Desempate determinista por ID
      return a.id.localeCompare(b.id);
    });

    const chosen = pool[0]!;
    const idx = remaining.findIndex((s) => s.id === chosen.id);
    remaining.splice(idx, 1);

    const stepDist =
      currentPoint && hasCoords(chosen)
        ? haversineMeters(
            currentPoint.lat,
            currentPoint.lon,
            chosen.approxLat,
            chosen.approxLon
          )
        : 0;
    totalDistance += stepDist;

    const travelMs = (stepDist / URBAN_SPEED_M_PER_SEC) * 1000;
    const arrivalMs = Math.max(
      currentEpochMs + travelMs,
      Date.parse(chosen.windowFrom)
    );
    if (arrivalMs > Date.parse(chosen.windowTo)) {
      windowConflictStopIds.push(chosen.id);
    }

    currentEpochMs = arrivalMs + STOP_SERVICE_SEC * 1000;
    if (hasCoords(chosen)) {
      currentPoint = { lat: chosen.approxLat, lon: chosen.approxLon };
    }
    ordered.push(chosen);
  }

  return {
    advisoryOnly: true,
    suggestedStopIds: ordered.map((s) => s.id),
    estimatedTotalDistanceMeters: totalDistance,
    windowConflictStopIds,
    rationale:
      windowConflictStopIds.length > 0
        ? `Orden sugerido priorizando ventanas horarias y cercanía aproximada. Advertencia: ${windowConflictStopIds.length} parada(s) podrían exceder su ventana; revisar manualmente antes de confirmar.`
        : "Orden sugerido priorizando ventanas horarias vigentes y cercanía aproximada (confirmación manual requerida).",
  };
}
