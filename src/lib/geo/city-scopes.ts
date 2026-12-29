/**
 * Ámbitos multi-ciudad y aislamiento organizacional (Fase 6 / P16).
 * Diseñado para expandir a nuevos barrios o municipios sin duplicar tablas,
 * sin mezclar datos entre organizaciones y preservando la grilla pública por ciudad.
 */

export interface CityScopeConfig {
  code: string;
  name: string;
  countryCode: string;
  timezone: string;
  publicGridMeters: number;
  active: boolean;
  bounds: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  };
}

export const CITY_SCOPES: Record<string, CityScopeConfig> = {
  "ar-caba": {
    code: "ar-caba",
    name: "Ciudad Autónoma de Buenos Aires",
    countryCode: "AR",
    timezone: "America/Argentina/Buenos_Aires",
    publicGridMeters: 500,
    active: true,
    bounds: {
      minLat: -34.706,
      maxLat: -34.526,
      minLon: -58.532,
      maxLon: -58.335,
    },
  },
  "ar-gba-norte": {
    code: "ar-gba-norte",
    name: "GBA Norte (expansión futura — inactivo)",
    countryCode: "AR",
    timezone: "America/Argentina/Buenos_Aires",
    publicGridMeters: 500,
    active: false,
    bounds: {
      minLat: -34.56,
      maxLat: -34.35,
      minLon: -58.72,
      maxLon: -58.45,
    },
  },
};

export function resolveCityScope(code: string): CityScopeConfig | null {
  return CITY_SCOPES[code.trim().toLowerCase()] ?? null;
}

export function isPointWithinCityScope(
  lat: number,
  lon: number,
  cityCode: string
): boolean {
  const scope = resolveCityScope(cityCode);
  if (!scope) return false;
  const { minLat, maxLat, minLon, maxLon } = scope.bounds;
  return lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon;
}

export function canAccessOrgScopedResource(params: {
  actorOrgIds: readonly string[];
  actorPlatformRoles: readonly string[];
  targetOrgId: string;
  targetCityCode: string;
}): { allowed: boolean; reason: string } {
  const city = resolveCityScope(params.targetCityCode);
  if (!city || !city.active) {
    return {
      allowed: false,
      reason: "Ámbito geográfico/ciudad inactivo o no habilitado.",
    };
  }
  if (
    params.actorPlatformRoles.includes("admin") ||
    params.actorPlatformRoles.includes("moderator")
  ) {
    return { allowed: true, reason: "Acceso auditado por rol de plataforma." };
  }
  if (params.actorOrgIds.includes(params.targetOrgId)) {
    return { allowed: true, reason: "Miembro activo de la organización titular." };
  }
  return {
    allowed: false,
    reason: "Aislamiento multi-organización: recurso fuera de tu ámbito.",
  };
}
