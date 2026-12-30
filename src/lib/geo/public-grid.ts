export const PUBLIC_GRID_DEFAULT_METERS = 500;

const EARTH_RADIUS_M = 6378137;
/** Radio medio, para distancias y círculos sobre la esfera. */
export const EARTH_MEAN_RADIUS_M = 6_371_000;
const MAX_MERCATOR_LAT = 85.05112878;

export interface LatLon {
  lat: number;
  lon: number;
}

export function isValidWgs84Coordinate(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -MAX_MERCATOR_LAT &&
    lat <= MAX_MERCATOR_LAT &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Grilla pública determinista (equivalente a `private.snap_to_public_grid` en EPSG:3857).
 * Proyecta a Web Mercator, ajusta al centroide de la celda de `gridMeters` y vuelve a WGS84.
 */
export function snapToPublicGrid(
  lat: number,
  lon: number,
  gridMeters = PUBLIC_GRID_DEFAULT_METERS
): LatLon {
  if (!isValidWgs84Coordinate(lat, lon)) {
    throw new Error("Coordenadas WGS84 inválidas.");
  }
  if (!Number.isFinite(gridMeters) || gridMeters < 100 || gridMeters > 5000) {
    throw new Error("Tamaño de grilla fuera de rango seguro (100–5000 m).");
  }

  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;

  const x = EARTH_RADIUS_M * lonRad;
  const y = EARTH_RADIUS_M * Math.log(Math.tan(Math.PI / 4 + latRad / 2));

  const snappedX = Math.floor(x / gridMeters) * gridMeters + gridMeters / 2;
  const snappedY = Math.floor(y / gridMeters) * gridMeters + gridMeters / 2;

  const snappedLon = ((snappedX / EARTH_RADIUS_M) * 180) / Math.PI;
  const snappedLat =
    ((2 * Math.atan(Math.exp(snappedY / EARTH_RADIUS_M)) - Math.PI / 2) * 180) /
    Math.PI;

  return {
    lat: Number(snappedLat.toFixed(6)),
    lon: Number(snappedLon.toFixed(6)),
  };
}

/**
 * Parsea un valor `geography(Point, 4326)` serializado por PostgREST (GeoJSON o EWKB hex)
 * devolviendo `{ lat, lon }` o `null` si no es reconocible.
 */
export function parsePostgisPoint(value: unknown): LatLon | null {
  if (!value) return null;

  if (typeof value === "object") {
    const obj = value as { type?: unknown; coordinates?: unknown };
    if (
      obj.type === "Point" &&
      Array.isArray(obj.coordinates) &&
      obj.coordinates.length >= 2 &&
      typeof obj.coordinates[0] === "number" &&
      typeof obj.coordinates[1] === "number"
    ) {
      return { lat: obj.coordinates[1], lon: obj.coordinates[0] };
    }
    return null;
  }

  if (typeof value === "string") {
    // Formato EWKT: SRID=4326;POINT(lon lat) o POINT(lon lat)
    const wktMatch = /POINT\s*\(\s*([-0-9.]+)\s+([-0-9.]+)\s*\)/i.exec(value);
    if (wktMatch?.[1] && wktMatch[2]) {
      const lon = Number(wktMatch[1]);
      const lat = Number(wktMatch[2]);
      if (isValidWgs84Coordinate(lat, lon)) {
        return { lat, lon };
      }
    }

    // Formato EWKB hexadecimal devuelto por PostGIS/PostgREST (Point + SRID = 50 hex chars)
    if (/^[0-9a-fA-F]{42,50}$/.test(value)) {
      const buf = Buffer.from(value, "hex");
      const littleEndian = buf.readUInt8(0) === 1;
      const wkbType = littleEndian ? buf.readUInt32LE(1) : buf.readUInt32BE(1);
      const hasSrid = (wkbType & 0x20000000) !== 0;
      const baseType = wkbType & 0xff;
      if (baseType !== 1) return null;

      const offset = hasSrid ? 9 : 5;
      if (buf.length < offset + 16) return null;

      const lon = littleEndian
        ? buf.readDoubleLE(offset)
        : buf.readDoubleBE(offset);
      const lat = littleEndian
        ? buf.readDoubleLE(offset + 8)
        : buf.readDoubleBE(offset + 8);

      if (isValidWgs84Coordinate(lat, lon)) {
        return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
      }
    }
  }

  return null;
}
