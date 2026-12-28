import { z } from "zod";
import { PUBLIC_GRID_DEFAULT_METERS } from "@/lib/geo/public-grid";

export const matchingQuerySchema = z.object({
  maxDistanceM: z.coerce.number().int().min(100).max(25_000).default(10_000),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const coveringOrgSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: z.enum(["cooperative", "compost_operator"]),
  coverageLabel: z.string(),
});

export const matchingSlotSchema = z.object({
  id: z.string().uuid(),
  startAt: z.string(),
  endAt: z.string(),
  maxKg: z.coerce.number(),
  reservedKg: z.coerce.number(),
  acceptedKg: z.coerce.number(),
});

export const matchingMaterialRuleSchema = z.object({
  accepted: z.boolean(),
  maxKgPerDelivery: z.coerce.number().nullable(),
  instructions: z.string().nullable(),
});

export const matchingSiteCandidateSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  orgName: z.string(),
  name: z.string(),
  verificationStatus: z.enum(["pending", "verified", "rejected", "suspended"]),
  orgVerificationStatus: z.enum(["pending", "verified", "rejected", "suspended"]),
  active: z.boolean(),
  approxDistanceM: z.coerce.number().int().positive(),
  publicLat: z.coerce.number(),
  publicLon: z.coerce.number(),
  restrictions: z.string().nullable(),
  operatingHours: z.record(z.string(), z.unknown()).default({}),
  timezone: z.string().default("America/Argentina/Buenos_Aires"),
  materialRule: matchingMaterialRuleSchema.nullable(),
  slots: z.array(matchingSlotSchema).default([]),
});

export const matchingListingSchema = z.object({
  id: z.string().uuid(),
  status: z.enum([
    "draft",
    "published",
    "reserved",
    "in_progress",
    "completed",
    "cancelled",
    "expired",
    "removed",
  ]),
  materialId: z.string().uuid(),
  materialCode: z.string(),
  materialLabel: z.string(),
  materialEnabled: z.boolean(),
  stream: z.enum(["organic", "dry", "reuse"]),
  sourceType: z.enum(["source_separated", "mixed", "street"]),
  estimatedKg: z.coerce.number().nullable(),
  availableFrom: z.string(),
  availableTo: z.string(),
  expiresAt: z.string(),
  hasActiveAcceptedRequest: z.boolean(),
});

export const matchingContextSchema = z.object({
  evaluatedAt: z.string(),
  maxDistanceM: z.coerce.number().int().positive(),
  listing: matchingListingSchema,
  coveringOrganizations: z.array(coveringOrgSchema).default([]),
  verifiedSiteCount: z.coerce.number().int().nonnegative(),
  sites: z.array(matchingSiteCandidateSchema).default([]),
});

export type MatchingContextInput = z.infer<typeof matchingContextSchema>;
export type CoveringOrganizationDto = z.infer<typeof coveringOrgSchema>;

export interface MatchingWeights {
  distance: number;
  availability: number;
  capacity: number;
  maxReferenceDistanceM: number;
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  distance: 0.5,
  availability: 0.25,
  capacity: 0.25,
  maxReferenceDistanceM: 10_000,
};

export type MatchReasonCode =
  | "MATERIAL_COMPATIBLE"
  | "CAPACITY_AVAILABLE"
  | "COVERAGE_VALID"
  | "WINDOW_COMPATIBLE"
  | "APPROX_DISTANCE";

export interface MatchReason {
  code: MatchReasonCode;
  label: string;
}

export type NoMatchReasonCode =
  | "LISTING_NOT_PUBLISHED"
  | "LISTING_EXPIRED"
  | "LISTING_ALREADY_RESERVED"
  | "STREAM_NOT_COMPOSTABLE"
  | "MATERIAL_NOT_ELIGIBLE"
  | "NO_VERIFIED_COVERAGE"
  | "NO_VERIFIED_SITES"
  | "NO_COMPATIBLE_MATERIAL_SITE"
  | "NO_COMPATIBLE_WINDOW"
  | "INSUFFICIENT_CAPACITY";

export interface NoMatchDiagnostic {
  code: NoMatchReasonCode;
  message: string;
}

export interface EligibleMatchCandidate {
  siteId: string;
  siteName: string;
  orgId: string;
  orgName: string;
  approxDistanceM: number;
  publicLocation: {
    lat: number;
    lon: number;
    gridMeters: number;
  };
  restrictions: string | null;
  operatingHours: Record<string, unknown>;
  timezone: string;
  materialLabel: string;
  materialInstructions: string | null;
  requestedKg: number;
  slot: {
    id: string;
    startAt: string;
    endAt: string;
    maxKg: number;
    availableKg: number;
    effectiveStartAt: string;
    effectiveEndAt: string;
    overlapMinutes: number;
    leadTimeHours: number;
  };
  coveringOrganizations: CoveringOrganizationDto[];
}

export interface RankedMatchDto {
  siteId: string;
  siteName: string;
  orgId: string;
  orgName: string;
  approxDistanceM: number;
  publicLocation: {
    lat: number;
    lon: number;
    gridMeters: number;
  };
  restrictions: string | null;
  operatingHours: Record<string, unknown>;
  timezone: string;
  materialInstructions: string | null;
  slot: {
    id: string;
    startAt: string;
    endAt: string;
    maxKg: number;
    availableKg: number;
    effectiveStartAt: string;
    effectiveEndAt: string;
    overlapMinutes: number;
  };
  coveringOrganizations: CoveringOrganizationDto[];
  score: number;
  scoreBreakdown: {
    distance: number;
    availability: number;
    capacity: number;
  };
  reasons: MatchReason[];
}

export interface MatchingResultDto {
  listingId: string;
  evaluatedAt: string;
  /** Garantía explícita: GET /matches nunca confirma reservas ni descuenta cupo. */
  reserved: false;
  matches: RankedMatchDto[];
  weights: MatchingWeights;
  noMatch: NoMatchDiagnostic | null;
  summary: {
    eligibleMatchesCount: number;
    coveringOrganizationsCount: number;
  };
}

export interface EligibilityEvaluation {
  eligible: EligibleMatchCandidate[];
  noMatch: NoMatchDiagnostic | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function round3(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function quantizeApproxDistanceM(distanceM: number): number {
  const safe = Math.max(100, Math.ceil(distanceM / 100) * 100);
  return safe;
}

/**
 * ETAPA A — ELEGIBILIDAD PURA (sin ranking):
 * Aplica todas las compuertas duras de la sección 8 del roadmap:
 * vigencia, corriente/material admitido, cobertura verificada, sitio/org verificados,
 * regla por material (incluido tope por entrega), ventana superpuesta y cupo suficiente.
 */
export function filterEligibleCandidates(
  ctx: MatchingContextInput
): EligibilityEvaluation {
  const { listing } = ctx;
  const nowMs = Date.parse(ctx.evaluatedAt);
  const availableFromMs = Date.parse(listing.availableFrom);
  const availableToMs = Date.parse(listing.availableTo);
  const expiresAtMs = Date.parse(listing.expiresAt);

  if (listing.hasActiveAcceptedRequest || listing.status === "reserved") {
    return {
      eligible: [],
      noMatch: {
        code: "LISTING_ALREADY_RESERVED",
        message:
          "La publicación ya cuenta con una reserva activa y no admite nuevas coincidencias.",
      },
    };
  }

  if (
    listing.status === "expired" ||
    !Number.isFinite(expiresAtMs) ||
    !Number.isFinite(availableToMs) ||
    expiresAtMs <= nowMs ||
    availableToMs <= nowMs
  ) {
    return {
      eligible: [],
      noMatch: {
        code: "LISTING_EXPIRED",
        message:
          "La publicación venció o su ventana de disponibilidad ya finalizó.",
      },
    };
  }

  if (listing.status !== "published") {
    return {
      eligible: [],
      noMatch: {
        code: "LISTING_NOT_PUBLISHED",
        message:
          "Solo las publicaciones en estado publicado y vigente pueden evaluarse para matching.",
      },
    };
  }

  if (listing.stream !== "organic") {
    return {
      eligible: [],
      noMatch: {
        code: "STREAM_NOT_COMPOSTABLE",
        message:
          "En el piloto CABA el matching automático con composteras aplica exclusivamente a orgánicos separados en origen.",
      },
    };
  }

  if (
    !listing.materialEnabled ||
    listing.sourceType !== "source_separated" ||
    listing.estimatedKg === null ||
    listing.estimatedKg <= 0
  ) {
    return {
      eligible: [],
      noMatch: {
        code: "MATERIAL_NOT_ELIGIBLE",
        message:
          "El material o la separación declarada no cumple los requisitos de ingreso a compostaje.",
      },
    };
  }

  if (ctx.coveringOrganizations.length === 0) {
    return {
      eligible: [],
      noMatch: {
        code: "NO_VERIFIED_COVERAGE",
        message:
          "Todavía no hay organizaciones verificadas con cobertura activa en la zona aproximada de esta publicación.",
      },
    };
  }

  const verifiedActiveSites = ctx.sites.filter(
    (s) =>
      s.active &&
      s.verificationStatus === "verified" &&
      s.orgVerificationStatus === "verified"
  );

  if (ctx.verifiedSiteCount === 0 || verifiedActiveSites.length === 0) {
    return {
      eligible: [],
      noMatch: {
        code: "NO_VERIFIED_SITES",
        message:
          "No hay sitios receptores verificados y activos dentro del radio configurado para esta zona.",
      },
    };
  }

  const requestedKg = listing.estimatedKg;
  const materialCompatibleSites = verifiedActiveSites.filter((site) => {
    const rule = site.materialRule;
    if (!rule || !rule.accepted) return false;
    if (
      rule.maxKgPerDelivery !== null &&
      requestedKg > rule.maxKgPerDelivery
    ) {
      return false;
    }
    return true;
  });

  if (materialCompatibleSites.length === 0) {
    return {
      eligible: [],
      noMatch: {
        code: "NO_COMPATIBLE_MATERIAL_SITE",
        message:
          "Ningún sitio verificado en la zona acepta este material o el peso estimado por entrega.",
      },
    };
  }

  let hasCompatibleWindow = false;
  const eligible: EligibleMatchCandidate[] = [];

  for (const site of materialCompatibleSites) {
    const approxDistanceM = quantizeApproxDistanceM(site.approxDistanceM);

    for (const slot of site.slots) {
      const slotStartMs = Date.parse(slot.startAt);
      const slotEndMs = Date.parse(slot.endAt);
      if (!Number.isFinite(slotStartMs) || !Number.isFinite(slotEndMs)) {
        continue;
      }
      if (slotEndMs <= nowMs) {
        continue;
      }

      const effectiveStartMs = Math.max(nowMs, availableFromMs, slotStartMs);
      const effectiveEndMs = Math.min(availableToMs, expiresAtMs, slotEndMs);
      const overlapMs = effectiveEndMs - effectiveStartMs;
      if (overlapMs <= 0) {
        continue;
      }

      hasCompatibleWindow = true;

      const availableKg = round3(
        Math.max(0, slot.maxKg - slot.reservedKg - slot.acceptedKg)
      );
      if (availableKg < requestedKg) {
        continue;
      }

      const overlapMinutes = Math.floor(overlapMs / 60_000);
      const leadTimeHours = Math.max(0, (effectiveStartMs - nowMs) / 3_600_000);

      eligible.push({
        siteId: site.id,
        siteName: site.name,
        orgId: site.orgId,
        orgName: site.orgName,
        approxDistanceM,
        publicLocation: {
          lat: site.publicLat,
          lon: site.publicLon,
          gridMeters: PUBLIC_GRID_DEFAULT_METERS,
        },
        restrictions: site.restrictions,
        operatingHours: site.operatingHours,
        timezone: site.timezone,
        materialLabel: listing.materialLabel,
        materialInstructions: site.materialRule?.instructions ?? null,
        requestedKg,
        slot: {
          id: slot.id,
          startAt: slot.startAt,
          endAt: slot.endAt,
          maxKg: round3(slot.maxKg),
          availableKg,
          effectiveStartAt: new Date(effectiveStartMs).toISOString(),
          effectiveEndAt: new Date(effectiveEndMs).toISOString(),
          overlapMinutes,
          leadTimeHours,
        },
        coveringOrganizations: ctx.coveringOrganizations,
      });
    }
  }

  if (eligible.length === 0) {
    return {
      eligible: [],
      noMatch: hasCompatibleWindow
        ? {
            code: "INSUFFICIENT_CAPACITY",
            message:
              "Los sitios compatibles en horario no tienen cupo disponible suficiente en kg para el peso estimado.",
          }
        : {
            code: "NO_COMPATIBLE_WINDOW",
            message:
              "No hay ventanas de recepción abiertas que coincidan con la franja horaria de la publicación.",
          },
    };
  }

  return { eligible, noMatch: null };
}

function formatDistanceText(meters: number): string {
  if (meters >= 1000) {
    return `~${(meters / 1000).toFixed(1)} km aprox.`;
  }
  return `~${meters} m aprox.`;
}

/**
 * ETAPA B — RANKING DETERMINISTA Y EXPLICABLE:
 * Ordena candidatos elegibles por distancia aproximada, disponibilidad y margen de capacidad,
 * con cadena completa de desempate determinista (sin azar ni orden inestable).
 */
export function rankEligibleCandidates(
  candidates: EligibleMatchCandidate[],
  weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS
): RankedMatchDto[] {
  const scored = candidates.map((candidate) => {
    const distanceScore = round4(
      clamp(
        1 - candidate.approxDistanceM / Math.max(1, weights.maxReferenceDistanceM),
        0,
        1
      )
    );

    const overlapFactor = clamp(candidate.slot.overlapMinutes / 240, 0, 1);
    const soonnessFactor = clamp(1 - candidate.slot.leadTimeHours / 72, 0, 1);
    const availabilityScore = round4(overlapFactor * 0.5 + soonnessFactor * 0.5);

    const capacityMarginKg = Math.max(
      0,
      candidate.slot.availableKg - candidate.requestedKg
    );
    const capacityScore = round4(
      candidate.slot.maxKg > 0
        ? clamp(capacityMarginKg / candidate.slot.maxKg, 0, 1)
        : 0
    );

    const total = round4(
      weights.distance * distanceScore +
        weights.availability * availabilityScore +
        weights.capacity * capacityScore
    );

    const coveringCount = candidate.coveringOrganizations.length;
    const reasons: MatchReason[] = [
      {
        code: "MATERIAL_COMPATIBLE",
        label: `Material compatible (${candidate.materialLabel})`,
      },
      {
        code: "CAPACITY_AVAILABLE",
        label: `Cupo disponible: ${candidate.slot.availableKg} kg (cubre ${candidate.requestedKg} kg estimados)`,
      },
      {
        code: "COVERAGE_VALID",
        label:
          coveringCount === 1
            ? "Cobertura válida (1 organización verificada)"
            : `Cobertura válida (${coveringCount} organizaciones verificadas)`,
      },
      {
        code: "WINDOW_COMPATIBLE",
        label: `Ventana horaria compatible (${candidate.slot.overlapMinutes} min de superposición)`,
      },
      {
        code: "APPROX_DISTANCE",
        label: `Distancia aproximada ${formatDistanceText(candidate.approxDistanceM)} (grilla 500 m)`,
      },
    ];

    return {
      siteId: candidate.siteId,
      siteName: candidate.siteName,
      orgId: candidate.orgId,
      orgName: candidate.orgName,
      approxDistanceM: candidate.approxDistanceM,
      publicLocation: candidate.publicLocation,
      restrictions: candidate.restrictions,
      operatingHours: candidate.operatingHours,
      timezone: candidate.timezone,
      materialInstructions: candidate.materialInstructions,
      slot: {
        id: candidate.slot.id,
        startAt: candidate.slot.startAt,
        endAt: candidate.slot.endAt,
        maxKg: candidate.slot.maxKg,
        availableKg: candidate.slot.availableKg,
        effectiveStartAt: candidate.slot.effectiveStartAt,
        effectiveEndAt: candidate.slot.effectiveEndAt,
        overlapMinutes: candidate.slot.overlapMinutes,
      },
      coveringOrganizations: candidate.coveringOrganizations,
      score: total,
      scoreBreakdown: {
        distance: distanceScore,
        availability: availabilityScore,
        capacity: capacityScore,
      },
      reasons,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.approxDistanceM !== b.approxDistanceM) {
      return a.approxDistanceM - b.approxDistanceM;
    }
    const startDiff = Date.parse(a.slot.startAt) - Date.parse(b.slot.startAt);
    if (startDiff !== 0) return startDiff;
    if (b.slot.availableKg !== a.slot.availableKg) {
      return b.slot.availableKg - a.slot.availableKg;
    }
    if (a.siteId !== b.siteId) return a.siteId.localeCompare(b.siteId);
    return a.slot.id.localeCompare(b.slot.id);
  });

  return scored;
}

export function evaluateListingMatches(
  ctx: MatchingContextInput,
  options?: {
    weights?: MatchingWeights;
    limit?: number;
  }
): MatchingResultDto {
  const weights = options?.weights ?? DEFAULT_MATCHING_WEIGHTS;
  const limit = options?.limit ?? 20;

  const eligibility = filterEligibleCandidates(ctx);
  const ranked = rankEligibleCandidates(eligibility.eligible, weights).slice(
    0,
    limit
  );

  return {
    listingId: ctx.listing.id,
    evaluatedAt: ctx.evaluatedAt,
    reserved: false,
    matches: ranked,
    weights,
    noMatch: ranked.length === 0 ? eligibility.noMatch : null,
    summary: {
      eligibleMatchesCount: eligibility.eligible.length,
      coveringOrganizationsCount: ctx.coveringOrganizations.length,
    },
  };
}
