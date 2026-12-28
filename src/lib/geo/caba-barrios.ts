export interface GeoJsonMultiPolygon {
  type: "MultiPolygon";
  coordinates: number[][][][];
}

export interface GeoJsonPolygon {
  type: "Polygon";
  coordinates: number[][][];
}

export interface CabaBarrioPolygon {
  id: string;
  label: string;
  commune: string;
  /** Anillo cerrado WGS84 [lon, lat] */
  ring: [number, number][];
}

function makeBoxRing(
  minLon: number,
  minLat: number,
  maxLon: number,
  maxLat: number
): [number, number][] {
  return [
    [minLon, minLat],
    [maxLon, minLat],
    [maxLon, maxLat],
    [minLon, maxLat],
    [minLon, minLat],
  ];
}

/**
 * Polígonos simplificados de referencia por barrio/comuna de CABA (WGS84 lon/lat)
 * para selección rápida de cobertura cooperativa en MVP (ADR-0002), complementables
 * con GeoJSON oficial del GCBA validado como MultiPolygon.
 */
export const CABA_BARRIO_POLYGONS: readonly CabaBarrioPolygon[] = [
  { id: "caballito", label: "Caballito", commune: "Comuna 6", ring: makeBoxRing(-58.458, -34.629, -58.427, -34.606) },
  { id: "flores", label: "Flores", commune: "Comuna 7", ring: makeBoxRing(-58.478, -34.648, -58.448, -34.618) },
  { id: "almagro", label: "Almagro", commune: "Comuna 5", ring: makeBoxRing(-58.431, -34.617, -58.411, -34.599) },
  { id: "boedo", label: "Boedo", commune: "Comuna 5", ring: makeBoxRing(-58.429, -34.639, -58.409, -34.617) },
  { id: "villa-crespo", label: "Villa Crespo", commune: "Comuna 15", ring: makeBoxRing(-58.455, -34.607, -58.427, -34.591) },
  { id: "palermo", label: "Palermo", commune: "Comuna 14", ring: makeBoxRing(-58.446, -34.596, -58.399, -34.565) },
  { id: "chacarita", label: "Chacarita", commune: "Comuna 15", ring: makeBoxRing(-58.466, -34.596, -58.444, -34.581) },
  { id: "colegiales", label: "Colegiales", commune: "Comuna 13", ring: makeBoxRing(-58.459, -34.583, -58.438, -34.567) },
  { id: "belgrano", label: "Belgrano", commune: "Comuna 13", ring: makeBoxRing(-58.473, -34.573, -58.439, -34.547) },
  { id: "parque-chacabuco", label: "Parque Chacabuco", commune: "Comuna 7", ring: makeBoxRing(-58.456, -34.646, -58.428, -34.626) },
  { id: "parque-patricios", label: "Parque Patricios", commune: "Comuna 4", ring: makeBoxRing(-58.416, -34.648, -58.387, -34.628) },
  { id: "san-telmo", label: "San Telmo", commune: "Comuna 1", ring: makeBoxRing(-58.382, -34.628, -58.365, -34.614) },
  { id: "barracas", label: "Barracas", commune: "Comuna 4", ring: makeBoxRing(-58.394, -34.658, -58.364, -34.628) },
  { id: "villa-urquiza", label: "Villa Urquiza", commune: "Comuna 12", ring: makeBoxRing(-58.501, -34.583, -58.472, -34.562) },
  { id: "villa-devoto", label: "Villa Devoto", commune: "Comuna 11", ring: makeBoxRing(-58.529, -34.613, -58.497, -34.588) },
] as const;

export function buildMultiPolygonFromBarrios(
  barrioIds: readonly string[]
): { label: string; geojson: GeoJsonMultiPolygon } | null {
  const uniqueIds = [...new Set(barrioIds)];
  const matched = uniqueIds
    .map((id) => CABA_BARRIO_POLYGONS.find((b) => b.id === id))
    .filter((b): b is CabaBarrioPolygon => b !== undefined);

  if (matched.length === 0 || matched.length !== uniqueIds.length) {
    return null;
  }

  return {
    label: `CABA: ${matched.map((b) => b.label).join(", ")}`.slice(0, 120),
    geojson: {
      type: "MultiPolygon",
      coordinates: matched.map((b) => [b.ring]),
    },
  };
}

function isClosedValidRing(ring: unknown): ring is [number, number][] {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  for (const pt of ring) {
    if (
      !Array.isArray(pt) ||
      pt.length < 2 ||
      typeof pt[0] !== "number" ||
      typeof pt[1] !== "number" ||
      !Number.isFinite(pt[0]) ||
      !Number.isFinite(pt[1]) ||
      pt[0] < -180 ||
      pt[0] > 180 ||
      pt[1] < -85.05 ||
      pt[1] > 85.05
    ) {
      return false;
    }
  }
  const first = ring[0] as [number, number];
  const last = ring[ring.length - 1] as [number, number];
  return first[0] === last[0] && first[1] === last[1];
}

/**
 * Valida y normaliza un GeoJSON Polygon o MultiPolygon a MultiPolygon WGS84
 * acotando vértices totales para evitar payloads abusivos.
 */
export function normalizeCoverageGeoJson(
  input: unknown,
  maxVertices = 5000
): GeoJsonMultiPolygon | null {
  if (!input || typeof input !== "object") return null;
  const geom = input as { type?: unknown; coordinates?: unknown };

  let polygons: unknown[];
  if (geom.type === "Polygon" && Array.isArray(geom.coordinates)) {
    polygons = [geom.coordinates];
  } else if (geom.type === "MultiPolygon" && Array.isArray(geom.coordinates)) {
    polygons = geom.coordinates;
  } else {
    return null;
  }

  if (polygons.length === 0 || polygons.length > 50) return null;

  let vertexCount = 0;
  const normalized: number[][][][] = [];

  for (const poly of polygons) {
    if (!Array.isArray(poly) || poly.length === 0) return null;
    const rings: number[][][] = [];
    for (const ring of poly) {
      if (!isClosedValidRing(ring)) return null;
      vertexCount += ring.length;
      if (vertexCount > maxVertices) return null;
      rings.push(ring.map(([lon, lat]) => [lon, lat]));
    }
    normalized.push(rings);
  }

  return {
    type: "MultiPolygon",
    coordinates: normalized,
  };
}
