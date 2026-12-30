import { describe, expect, it } from "vitest";
import { formatApproxDistance, formatDateTimeBa } from "./format";

describe("formatos", () => {
  it("trata la distancia 0 como un valor válido", () => {
    expect(formatApproxDistance(0)).toBe("a menos de 100 m");
    expect(formatApproxDistance(null)).toBe("Distancia aproximada");
    expect(formatApproxDistance(1500)).toBe("~1.5 km aprox.");
  });

  it("muestra la hora de Buenos Aires y tolera valores vacíos", () => {
    expect(formatDateTimeBa("2026-12-30T03:00:00Z")).toContain("30/12");
    expect(formatDateTimeBa(null)).toBe("—");
    expect(formatDateTimeBa("no-fecha")).toBe("no-fecha");
  });
});
