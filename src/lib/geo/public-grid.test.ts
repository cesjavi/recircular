// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  parsePostgisPoint,
  snapToPublicGrid,
} from "./public-grid";

describe("snapToPublicGrid (grilla pública 500 m)", () => {
  it("es determinista y cuantiza sin devolver la coordenada exacta del domicilio", () => {
    const exact = { lat: -34.622345, lon: -58.451789 };
    const snappedA = snapToPublicGrid(exact.lat, exact.lon, 500);
    const snappedB = snapToPublicGrid(exact.lat, exact.lon, 500);

    expect(snappedA).toEqual(snappedB);
    expect(snappedA.lat).not.toBe(exact.lat);
    expect(snappedA.lon).not.toBe(exact.lon);
    // Permanece dentro del mismo barrio (~<= 500 m de desplazamiento)
    expect(Math.abs(snappedA.lat - exact.lat)).toBeLessThan(0.006);
    expect(Math.abs(snappedA.lon - exact.lon)).toBeLessThan(0.006);
  });

  it("rechaza coordenadas fuera de rango WGS84", () => {
    expect(() => snapToPublicGrid(95, -58.45)).toThrow();
    expect(() => snapToPublicGrid(-34.6, 200)).toThrow();
  });

  it("parsea puntos PostGIS en GeoJSON y WKT", () => {
    expect(
      parsePostgisPoint({ type: "Point", coordinates: [-58.45, -34.62] })
    ).toEqual({ lat: -34.62, lon: -58.45 });

    expect(parsePostgisPoint("SRID=4326;POINT(-58.451 -34.622)")).toEqual({
      lat: -34.622,
      lon: -58.451,
    });
  });
});
