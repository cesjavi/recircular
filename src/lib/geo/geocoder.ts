import type { LatLon } from "./public-grid";

export interface GeocoderCandidate {
  id: string;
  label: string;
  commune: string;
  location: LatLon;
  source: "caba_preset" | "external_provider";
}

export interface GeocoderAdapter {
  search(query: string, limit?: number): Promise<GeocoderCandidate[]>;
}

/**
 * Centroides públicos de referencia por barrio de CABA (sin domicilios particulares).
 * Garantiza operación sin GPS y sin dependencia obligatoria de servicios gratuitos en producción.
 */
export const CABA_NEIGHBORHOOD_PRESETS: readonly GeocoderCandidate[] = [
  { id: "caballito", label: "Caballito", commune: "Comuna 6", location: { lat: -34.6186, lon: -58.4426 }, source: "caba_preset" },
  { id: "flores", label: "Flores", commune: "Comuna 7", location: { lat: -34.6285, lon: -58.4628 }, source: "caba_preset" },
  { id: "almagro", label: "Almagro", commune: "Comuna 5", location: { lat: -34.6085, lon: -58.4212 }, source: "caba_preset" },
  { id: "boedo", label: "Boedo", commune: "Comuna 5", location: { lat: -34.6295, lon: -58.4193 }, source: "caba_preset" },
  { id: "villa-crespo", label: "Villa Crespo", commune: "Comuna 15", location: { lat: -34.5994, lon: -58.4414 }, source: "caba_preset" },
  { id: "palermo", label: "Palermo", commune: "Comuna 14", location: { lat: -34.5825, lon: -58.4259 }, source: "caba_preset" },
  { id: "chacarita", label: "Chacarita", commune: "Comuna 15", location: { lat: -34.5881, lon: -58.4550 }, source: "caba_preset" },
  { id: "colegiales", label: "Colegiales", commune: "Comuna 13", location: { lat: -34.5746, lon: -58.4494 }, source: "caba_preset" },
  { id: "belgrano", label: "Belgrano", commune: "Comuna 13", location: { lat: -34.5612, lon: -58.4565 }, source: "caba_preset" },
  { id: "parque-chacabuco", label: "Parque Chacabuco", commune: "Comuna 7", location: { lat: -34.6361, lon: -58.4422 }, source: "caba_preset" },
  { id: "parque-patricios", label: "Parque Patricios", commune: "Comuna 4", location: { lat: -34.6378, lon: -58.4008 }, source: "caba_preset" },
  { id: "san-telmo", label: "San Telmo", commune: "Comuna 1", location: { lat: -34.6213, lon: -58.3731 }, source: "caba_preset" },
  { id: "barracas", label: "Barracas", commune: "Comuna 4", location: { lat: -34.6448, lon: -58.3772 }, source: "caba_preset" },
  { id: "villa-urquiza", label: "Villa Urquiza", commune: "Comuna 12", location: { lat: -34.5734, lon: -58.4867 }, source: "caba_preset" },
  { id: "villa-devoto", label: "Villa Devoto", commune: "Comuna 11", location: { lat: -34.6011, lon: -58.5133 }, source: "caba_preset" },
] as const;

export const DEFAULT_CABA_CENTER: LatLon = {
  lat: -34.6186,
  lon: -58.4426,
};

function normalizeSearchText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export class CabaPresetGeocoderAdapter implements GeocoderAdapter {
  async search(query: string, limit = 6): Promise<GeocoderCandidate[]> {
    const normalized = normalizeSearchText(query);
    const max = Math.min(Math.max(Math.trunc(limit), 1), 15);

    if (!normalized) {
      return CABA_NEIGHBORHOOD_PRESETS.slice(0, max);
    }

    return CABA_NEIGHBORHOOD_PRESETS.filter((item) => {
      const target = normalizeSearchText(`${item.label} ${item.commune}`);
      return target.includes(normalized);
    }).slice(0, max);
  }
}

export function getGeocoderAdapter(): GeocoderAdapter {
  return new CabaPresetGeocoderAdapter();
}
