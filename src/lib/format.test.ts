import { describe, expect, it } from "vitest";
import {
  formatApproxDistance,
  formatDateTimeBa,
  formatPickupWindow,
} from "./format";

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

  it("resume la ventana de retiro en uno o dos días", () => {
    expect(
      formatPickupWindow("2026-12-30T12:00:00Z", "2026-12-30T16:00:00Z")
    ).toBe("Retiro 30/12, 09:00–13:00");
    expect(
      formatPickupWindow("2026-12-31T01:00:00Z", "2026-12-31T05:00:00Z")
    ).toBe("Retiro 30/12, 22:00–31/12, 02:00");
  });
});
