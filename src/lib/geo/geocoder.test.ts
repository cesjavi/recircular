// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CABA_NEIGHBORHOOD_PRESETS,
  CabaPresetGeocoderAdapter,
} from "./geocoder";

describe("CabaPresetGeocoderAdapter", () => {
  it("encuentra barrios y comunas de CABA ignorando mayúsculas y tildes", async () => {
    const adapter = new CabaPresetGeocoderAdapter();

    const flores = await adapter.search("FLORES");
    expect(flores.some((c) => c.id === "flores")).toBe(true);

    const comuna15 = await adapter.search("comuna 15");
    expect(comuna15.map((c) => c.id)).toEqual(
      expect.arrayContaining(["villa-crespo", "chacarita"])
    );
  });

  it("usa únicamente centroides públicos de referencia dentro del área CABA", () => {
    expect(CABA_NEIGHBORHOOD_PRESETS.length).toBeGreaterThanOrEqual(10);
    for (const preset of CABA_NEIGHBORHOOD_PRESETS) {
      expect(preset.location.lat).toBeGreaterThan(-34.72);
      expect(preset.location.lat).toBeLessThan(-34.52);
      expect(preset.location.lon).toBeGreaterThan(-58.55);
      expect(preset.location.lon).toBeLessThan(-58.33);
    }
  });
});
