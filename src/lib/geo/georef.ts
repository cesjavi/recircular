import { z } from "zod";
import type { LatLon } from "./public-grid";

/**
 * Adaptador de Georef (API pública del Estado argentino), ver ADR 0003.
 * La dirección es un dato privado: solo se usa desde el servidor y nunca se loguea.
 */
const GEOREF_ADDRESS_URL = "https://apis.datos.gob.ar/georef/api/direcciones";
const CABA_PROVINCE_ID = "02";
const TIMEOUT_MS = 6000;

export interface AddressCandidate {
  label: string;
  location: LatLon;
}

const responseSchema = z.object({
  direcciones: z.array(
    z.object({
      nomenclatura: z.string(),
      ubicacion: z.object({
        lat: z.number().nullable(),
        lon: z.number().nullable(),
      }),
    })
  ),
});

export async function searchCabaAddress(
  address: string
): Promise<AddressCandidate[]> {
  const url = new URL(GEOREF_ADDRESS_URL);
  url.searchParams.set("direccion", address);
  url.searchParams.set("provincia", CABA_PROVINCE_ID);
  url.searchParams.set("max", "5");

  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Georef respondió ${response.status}`);
  }

  const { direcciones } = responseSchema.parse(await response.json());
  const candidates = new Map<string, AddressCandidate>();

  for (const item of direcciones) {
    const { lat, lon } = item.ubicacion;
    if (lat === null || lon === null) continue;
    // Una esquina en el límite entre comunas llega repetida con el mismo punto.
    const key = `${lat.toFixed(6)},${lon.toFixed(6)}`;
    if (candidates.has(key)) continue;
    candidates.set(key, {
      label: item.nomenclatura,
      location: { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) },
    });
  }

  return [...candidates.values()];
}
