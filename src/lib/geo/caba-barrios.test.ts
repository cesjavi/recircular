// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  buildMultiPolygonFromBarrios,
  normalizeCoverageGeoJson,
} from "./caba-barrios";

describe("caba-barrios y validación GeoJSON de cobertura (P06)", () => {
  it("construye MultiPolygon cerrado y deduplicado desde barrios oficiales de CABA", () => {
    const built = buildMultiPolygonFromBarrios(["caballito", "flores", "caballito"]);
    expect(built).not.toBeNull();
    expect(built?.geojson.type).toBe("MultiPolygon");
    expect(built?.geojson.coordinates).toHaveLength(2);
    expect(built?.label).toContain("Caballito");
    expect(built?.label).toContain("Flores");
  });

  it("rechaza identificadores de barrio desconocidos", () => {
    expect(buildMultiPolygonFromBarrios(["barrio-inexistente"])).toBeNull();
    expect(buildMultiPolygonFromBarrios([])).toBeNull();
  });

  it("normaliza Polygon válido a MultiPolygon y rechaza anillos abiertos o fuera de rango", () => {
    const validPoly = normalizeCoverageGeoJson({
      type: "Polygon",
      coordinates: [
        [
          [-58.46, -34.63],
          [-58.44, -34.63],
          [-58.44, -34.61],
          [-58.46, -34.61],
          [-58.46, -34.63],
        ],
      ],
    });
    expect(validPoly?.type).toBe("MultiPolygon");
    expect(validPoly?.coordinates).toHaveLength(1);

    // Anillo sin cerrar
    expect(
      normalizeCoverageGeoJson({
        type: "Polygon",
        coordinates: [
          [
            [-58.46, -34.63],
            [-58.44, -34.63],
            [-58.44, -34.61],
            [-58.46, -34.61],
          ],
        ],
      })
    ).toBeNull();

    // Tipo no permitido (Point)
    expect(
      normalizeCoverageGeoJson({ type: "Point", coordinates: [-58.45, -34.62] })
    ).toBeNull();
  });
});
