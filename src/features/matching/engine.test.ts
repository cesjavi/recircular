import { describe, expect, it } from "vitest";
import {
  DEFAULT_MATCHING_WEIGHTS,
  evaluateListingMatches,
  filterEligibleCandidates,
  rankEligibleCandidates,
  type MatchingContextInput,
} from "./engine";

const NOW = "2027-02-01T10:00:00.000Z";
const LISTING_ID = "55555555-5555-4555-8555-555555555501";
const MATERIAL_ID = "9f7ef0dd-7d1b-4db4-a869-de15e461b18d";
const COOP_ID = "22222222-2222-4222-8222-222222222201";
const SITE_ORG_ID = "22222222-2222-4222-8222-222222222202";
const SITE_A_ID = "33333333-3333-4333-8333-333333333301";
const SITE_B_ID = "33333333-3333-4333-8333-333333333302";
const SLOT_A_ID = "44444444-4444-4444-8444-444444444401";
const SLOT_B_ID = "44444444-4444-4444-8444-444444444402";

type SiteCandidate = MatchingContextInput["sites"][number];
type SlotCandidate = SiteCandidate["slots"][number];

function makeBaseSlot(overrides?: Partial<SlotCandidate>): SlotCandidate {
  return {
    id: SLOT_A_ID,
    startAt: "2027-02-01T11:00:00.000Z",
    endAt: "2027-02-01T17:00:00.000Z",
    maxKg: 100,
    reservedKg: 15,
    acceptedKg: 5,
    ...overrides,
  };
}

function makeBaseSite(overrides?: Partial<SiteCandidate>): SiteCandidate {
  return {
    id: SITE_A_ID,
    orgId: SITE_ORG_ID,
    orgName: "Operador Compost Demo",
    name: "Nodo Caballito",
    verificationStatus: "verified",
    orgVerificationStatus: "verified",
    active: true,
    approxDistanceM: 600,
    publicLat: -34.62,
    publicLon: -58.445,
    restrictions: "Solo orgánicos limpios",
    operatingHours: { lun_vie: "09:00-18:00" },
    timezone: "America/Argentina/Buenos_Aires",
    materialRule: {
      accepted: true,
      maxKgPerDelivery: 25,
      instructions: "Sin filtros plásticos.",
    },
    slots: [makeBaseSlot()],
    ...overrides,
  };
}

function makeBaseContext(
  overrides?: Partial<MatchingContextInput>
): MatchingContextInput {
  return {
    evaluatedAt: NOW,
    maxDistanceM: 10_000,
    listing: {
      id: LISTING_ID,
      status: "published",
      materialId: MATERIAL_ID,
      materialCode: "coffee_grounds",
      materialLabel: "Borra de café",
      materialEnabled: true,
      stream: "organic",
      sourceType: "source_separated",
      estimatedKg: 10,
      availableFrom: "2027-02-01T12:00:00.000Z",
      availableTo: "2027-02-01T18:00:00.000Z",
      expiresAt: "2027-02-01T20:00:00.000Z",
      hasActiveAcceptedRequest: false,
    },
    coveringOrganizations: [
      {
        id: COOP_ID,
        name: "Cooperativa Demo Caballito",
        type: "cooperative",
        coverageLabel: "Caballito",
      },
    ],
    verifiedSiteCount: 2,
    sites: [makeBaseSite()],
    ...overrides,
  };
}

describe("Motor de matching determinista (P07 / AC-05, AC-07, AC-04)", () => {
  it("filtra elegibles correctamente y explica motivos con reserved=false", () => {
    const result = evaluateListingMatches(makeBaseContext());

    expect(result.reserved).toBe(false);
    expect(result.noMatch).toBeNull();
    expect(result.matches).toHaveLength(1);
    const match = result.matches[0];
    expect(match).toBeDefined();
    if (!match) return;

    expect(match.siteId).toBe(SITE_A_ID);
    expect(match.slot.availableKg).toBe(80);
    expect(match.slot.overlapMinutes).toBe(300);
    expect(match.reasons.map((r) => r.code)).toEqual([
      "MATERIAL_COMPATIBLE",
      "CAPACITY_AVAILABLE",
      "COVERAGE_VALID",
      "WINDOW_COMPATIBLE",
      "APPROX_DISTANCE",
    ]);
    expect(match.score).toBeGreaterThan(0.7);
  });

  it("excluye sitios con material incompatible o que superan maxKgPerDelivery", () => {
    const incompatible = evaluateListingMatches(
      makeBaseContext({
        sites: [
          makeBaseSite({
            materialRule: {
              accepted: false,
              maxKgPerDelivery: 25,
              instructions: null,
            },
          }),
        ],
      })
    );
    expect(incompatible.matches).toHaveLength(0);
    expect(incompatible.noMatch?.code).toBe("NO_COMPATIBLE_MATERIAL_SITE");

    const overCap = evaluateListingMatches(
      makeBaseContext({
        sites: [
          makeBaseSite({
            materialRule: {
              accepted: true,
              maxKgPerDelivery: 5,
              instructions: null,
            },
          }),
        ],
      })
    );
    expect(overCap.matches).toHaveLength(0);
    expect(overCap.noMatch?.code).toBe("NO_COMPATIBLE_MATERIAL_SITE");
  });

  it("excluye sitios sin cupo suficiente (max - reserved - accepted < estimatedKg)", () => {
    const ctx = makeBaseContext({
      sites: [
        makeBaseSite({
          slots: [
            makeBaseSlot({
              maxKg: 30,
              reservedKg: 15,
              acceptedKg: 6, // disponible = 9 kg < 10 kg requeridos
            }),
          ],
        }),
      ],
    });

    const result = evaluateListingMatches(ctx);
    expect(result.matches).toHaveLength(0);
    expect(result.noMatch?.code).toBe("INSUFFICIENT_CAPACITY");
  });

  it("acepta el caso de borde exacto donde availableKg === estimatedKg", () => {
    const ctx = makeBaseContext({
      sites: [
        makeBaseSite({
          slots: [
            makeBaseSlot({
              maxKg: 30,
              reservedKg: 15,
              acceptedKg: 5, // disponible = 10 kg exactos
            }),
          ],
        }),
      ],
    });

    const result = evaluateListingMatches(ctx);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.slot.availableKg).toBe(10);
    expect(result.matches[0]?.scoreBreakdown.capacity).toBe(0);
  });

  it("rechaza si está fuera de cobertura verificada sin divulgar organizaciones pendientes", () => {
    const result = evaluateListingMatches(
      makeBaseContext({ coveringOrganizations: [] })
    );
    expect(result.matches).toHaveLength(0);
    expect(result.noMatch?.code).toBe("NO_VERIFIED_COVERAGE");
    expect(result.noMatch?.message).not.toMatch(/pendiente|rechazada/i);
  });

  it("excluye composteras u organizaciones pendientes/inactivas (AC-02 / AC-07)", () => {
    const result = evaluateListingMatches(
      makeBaseContext({
        sites: [
          makeBaseSite({ verificationStatus: "pending" }),
          makeBaseSite({ id: SITE_B_ID, orgVerificationStatus: "pending" }),
        ],
      })
    );
    expect(result.matches).toHaveLength(0);
    expect(result.noMatch?.code).toBe("NO_VERIFIED_SITES");
  });

  it("rechaza publicación vencida o con ventana expirada de forma lazy", () => {
    const expired = evaluateListingMatches(
      makeBaseContext({
        listing: {
          ...makeBaseContext().listing,
          expiresAt: "2027-02-01T09:59:59.000Z",
        },
      })
    );
    expect(expired.matches).toHaveLength(0);
    expect(expired.noMatch?.code).toBe("LISTING_EXPIRED");
  });

  it("rechaza publicación con reserva activa previa o corriente no orgánica", () => {
    const reserved = evaluateListingMatches(
      makeBaseContext({
        listing: {
          ...makeBaseContext().listing,
          hasActiveAcceptedRequest: true,
        },
      })
    );
    expect(reserved.matches).toHaveLength(0);
    expect(reserved.noMatch?.code).toBe("LISTING_ALREADY_RESERVED");

    const dry = evaluateListingMatches(
      makeBaseContext({
        listing: {
          ...makeBaseContext().listing,
          stream: "dry",
        },
      })
    );
    expect(dry.matches).toHaveLength(0);
    expect(dry.noMatch?.code).toBe("STREAM_NOT_COMPOSTABLE");
  });

  it("rechaza slots cuya ventana solo toca el borde exacto (overlap = 0 min)", () => {
    const ctx = makeBaseContext({
      sites: [
        makeBaseSite({
          slots: [
            makeBaseSlot({
              startAt: "2027-02-01T18:00:00.000Z", // empieza justo cuando termina availableTo
              endAt: "2027-02-01T21:00:00.000Z",
              maxKg: 100,
              reservedKg: 0,
              acceptedKg: 0,
            }),
          ],
        }),
      ],
    });
    const result = evaluateListingMatches(ctx);
    expect(result.matches).toHaveLength(0);
    expect(result.noMatch?.code).toBe("NO_COMPATIBLE_WINDOW");
  });

  it("desempata de forma 100% determinista ante puntajes idénticos (distancia, horario, cupo, siteId)", () => {
    const siteA = makeBaseSite();
    const siteB = makeBaseSite({
      id: SITE_B_ID,
      name: "Nodo B Idéntico",
      slots: [makeBaseSlot({ id: SLOT_B_ID })],
    });

    const run1 = evaluateListingMatches(
      makeBaseContext({ sites: [siteB, siteA] })
    );
    const run2 = evaluateListingMatches(
      makeBaseContext({ sites: [siteA, siteB] })
    );

    expect(run1.matches.map((m) => m.siteId)).toEqual([SITE_A_ID, SITE_B_ID]);
    expect(run2.matches.map((m) => m.siteId)).toEqual([SITE_A_ID, SITE_B_ID]);
    expect(run1.matches[0]?.score).toBe(run1.matches[1]?.score);
  });

  it("separa elegibilidad de ranking y permite ajustar pesos configurables", () => {
    const closeSmall = makeBaseSite({
      id: SITE_A_ID,
      name: "Cercano con poco margen",
      approxDistanceM: 400,
      slots: [
        makeBaseSlot({
          id: SLOT_A_ID,
          maxKg: 15,
          reservedKg: 4,
          acceptedKg: 0, // 11 kg disponibles (margen 1 kg)
        }),
      ],
    });
    const fartherLarge = makeBaseSite({
      id: SITE_B_ID,
      name: "Más lejano con gran cupo",
      approxDistanceM: 6500,
      slots: [
        makeBaseSlot({
          id: SLOT_B_ID,
          maxKg: 200,
          reservedKg: 0,
          acceptedKg: 0, // 200 kg disponibles (margen 190 kg)
        }),
      ],
    });

    const eligibility = filterEligibleCandidates(
      makeBaseContext({ sites: [closeSmall, fartherLarge] })
    );
    expect(eligibility.eligible).toHaveLength(2);

    const byDistance = rankEligibleCandidates(
      eligibility.eligible,
      DEFAULT_MATCHING_WEIGHTS
    );
    expect(byDistance[0]?.siteId).toBe(SITE_A_ID);

    const byCapacity = rankEligibleCandidates(eligibility.eligible, {
      distance: 0.1,
      availability: 0.1,
      capacity: 0.8,
      maxReferenceDistanceM: 10_000,
    });
    expect(byCapacity[0]?.siteId).toBe(SITE_B_ID);
  });
});
