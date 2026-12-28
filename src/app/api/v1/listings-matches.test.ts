import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./listings/[id]/matches/route";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

const LISTING_ID = "55555555-5555-4555-8555-555555555501";
const MATERIAL_ID = "9f7ef0dd-7d1b-4db4-a869-de15e461b18d";

function makeRequest(url = `http://localhost:3000/api/v1/listings/${LISTING_ID}/matches`) {
  return new NextRequest(url, { method: "GET" });
}

describe("GET /api/v1/listings/:id/matches (P07 / AC-04, AC-05, AC-07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rechaza con 400 si el UUID de la publicación o el radio son inválidos", async () => {
    const badId = await GET(makeRequest(), {
      params: Promise.resolve({ id: "no-es-uuid" }),
    });
    expect(badId.status).toBe(400);

    const badRadius = await GET(
      makeRequest(
        `http://localhost:3000/api/v1/listings/${LISTING_ID}/matches?maxDistanceM=999999`
      ),
      { params: Promise.resolve({ id: LISTING_ID }) }
    );
    expect(badRadius.status).toBe(400);
  });

  it("rechaza con 401 a sesiones anónimas", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      user: null,
      supabase: { rpc: vi.fn() },
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ id: LISTING_ID }),
    });
    expect(res.status).toBe(401);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("UNAUTHENTICATED");
  });

  it("rechaza con 403 cuando la RPC deniega a un tercero u organización pendiente", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "42501", message: "insufficient_privilege" },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111106" },
      supabase: { rpc },
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ id: LISTING_ID }),
    });
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("FORBIDDEN");
  });

  it("responde 404 si la publicación no existe o es borrador ajeno", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "P0002", message: "no_data_found" },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111103" },
      supabase: { rpc },
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ id: LISTING_ID }),
    });
    expect(res.status).toBe(404);
  });

  it("devuelve sitios rankeados con motivos explicables, reserved=false y cero datos privados", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        evaluatedAt: "2027-02-01T10:00:00.000Z",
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
          estimatedKg: 8,
          availableFrom: "2027-02-01T11:00:00.000Z",
          availableTo: "2027-02-01T18:00:00.000Z",
          expiresAt: "2027-02-01T20:00:00.000Z",
          hasActiveAcceptedRequest: false,
        },
        coveringOrganizations: [
          {
            id: "22222222-2222-4222-8222-222222222201",
            name: "Cooperativa Demo Caballito",
            type: "cooperative",
            coverageLabel: "Caballito",
          },
        ],
        verifiedSiteCount: 1,
        sites: [
          {
            id: "33333333-3333-4333-8333-333333333301",
            orgId: "22222222-2222-4222-8222-222222222202",
            orgName: "Compostera Comunitaria Demo",
            name: "Nodo Caballito",
            verificationStatus: "verified",
            orgVerificationStatus: "verified",
            active: true,
            approxDistanceM: 500,
            publicLat: -34.62,
            publicLon: -58.445,
            restrictions: "Solo orgánicos limpios",
            operatingHours: { lun_vie: "09:00-18:00" },
            timezone: "America/Argentina/Buenos_Aires",
            materialRule: {
              accepted: true,
              maxKgPerDelivery: 25,
              instructions: "Escurrida y sin filtros.",
            },
            slots: [
              {
                id: "44444444-4444-4444-8444-444444444401",
                startAt: "2027-02-01T10:30:00.000Z",
                endAt: "2027-02-01T17:00:00.000Z",
                maxKg: 120,
                reservedKg: 10,
                acceptedKg: 0,
              },
            ],
          },
        ],
      },
      error: null,
    });

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111101" },
      supabase: { rpc },
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ id: LISTING_ID }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");

    const text = await res.text();
    expect(text).not.toMatch(/pickupNotes|address|exactLocation|accessInstructions/i);

    const parsed = JSON.parse(text) as {
      data: {
        reserved: boolean;
        matches: Array<{
          siteId: string;
          approxDistanceM: number;
          reasons: Array<{ code: string }>;
        }>;
        noMatch: unknown;
      };
    };

    expect(parsed.data.reserved).toBe(false);
    expect(parsed.data.noMatch).toBeNull();
    expect(parsed.data.matches).toHaveLength(1);
    const firstMatch = parsed.data.matches[0];
    expect(firstMatch?.approxDistanceM).toBe(500);
    expect(firstMatch?.reasons.length).toBeGreaterThanOrEqual(4);
    // Garantía de solo lectura: solo se invoca la RPC STABLE get_listing_matching_context
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_listing_matching_context", {
      p_listing_id: LISTING_ID,
      p_max_distance_m: 10_000,
    });
  });

  it("devuelve motivo útil y seguro cuando no hay coincidencias", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        evaluatedAt: "2027-02-01T10:00:00.000Z",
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
          estimatedKg: 8,
          availableFrom: "2027-02-01T11:00:00.000Z",
          availableTo: "2027-02-01T18:00:00.000Z",
          expiresAt: "2027-02-01T20:00:00.000Z",
          hasActiveAcceptedRequest: false,
        },
        coveringOrganizations: [],
        verifiedSiteCount: 2,
        sites: [],
      },
      error: null,
    });

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111101" },
      supabase: { rpc },
    });

    const res = await GET(makeRequest(), {
      params: Promise.resolve({ id: LISTING_ID }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        matches: unknown[];
        noMatch: { code: string; message: string } | null;
      };
    };
    expect(json.data.matches).toHaveLength(0);
    expect(json.data.noMatch?.code).toBe("NO_VERIFIED_COVERAGE");
  });
});
