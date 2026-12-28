// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestAuthContext } from "@/lib/http/auth";

const mockGetRequestAuthContext = vi.fn<() => Promise<RequestAuthContext | null>>();

vi.mock("@/lib/http/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/http/auth")>(
    "@/lib/http/auth"
  );
  return {
    ...actual,
    getRequestAuthContext: () => mockGetRequestAuthContext(),
  };
});

import { GET as getListings } from "./listings/route";

function makeFakeSupabase(overrides: Record<string, unknown> = {}) {
  return overrides as unknown as RequestAuthContext["supabase"];
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/v1/listings — Búsqueda espacial pública (P05 / AC-04, AC-05)", () => {
  it("rechaza coordenadas incompletas, fuera de rango, radios excedidos y cursores inválidos", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase(),
      user: null,
      platformRoles: [],
      memberships: [],
    });

    // lat sin lon -> 400
    const missingLon = await getListings(
      new NextRequest("http://localhost:3000/api/v1/listings?lat=-34.618")
    );
    expect(missingLon.status).toBe(400);

    // lat fuera de rango -> 400
    const badLat = await getListings(
      new NextRequest("http://localhost:3000/api/v1/listings?lat=99&lon=-58.44")
    );
    expect(badLat.status).toBe(400);

    // radio > 10 km -> 400
    const bigRadius = await getListings(
      new NextRequest(
        "http://localhost:3000/api/v1/listings?lat=-34.618&lon=-58.44&radiusM=25000"
      )
    );
    expect(bigRadius.status).toBe(400);

    // radio < 100 m -> 400
    const tinyRadius = await getListings(
      new NextRequest(
        "http://localhost:3000/api/v1/listings?lat=-34.618&lon=-58.44&radiusM=10"
      )
    );
    expect(tinyRadius.status).toBe(400);

    // cursor corrupto -> 400
    const badCursor = await getListings(
      new NextRequest(
        "http://localhost:3000/api/v1/listings?lat=-34.618&lon=-58.44&radiusM=2000&cursor=not-valid"
      )
    );
    expect(badCursor.status).toBe(400);

    // limit > 100 -> 400
    const badLimit = await getListings(
      new NextRequest(
        "http://localhost:3000/api/v1/listings?lat=-34.618&lon=-58.44&limit=500"
      )
    );
    expect(badLimit.status).toBe(400);
  });

  it("ejecuta RPC search_public_listings con parámetros validados y devuelve distancia aproximada + cursor estable sin PII", async () => {
    const rpcSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: "55555555-5555-4555-8555-555555555501",
          author_id: "11111111-1111-4111-8111-111111111101",
          material_code: "coffee_grounds",
          material_label: "Borra de café",
          stream: "organic",
          title: "Borra de café en Caballito",
          description: "Recipiente limpio",
          estimated_kg: 6,
          units: null,
          source_type: "source_separated",
          status: "published",
          public_lat: -34.6205,
          public_lon: -58.4445,
          approx_distance_m: 300,
          cursor_distance_m: 287.4,
          available_from: "2027-02-01T12:00:00Z",
          available_to: "2027-02-01T18:00:00Z",
          expires_at: "2027-02-01T20:00:00Z",
          created_at: "2027-02-01T10:00:00Z",
          ready_photo_count: 1,
        },
      ],
      error: null,
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase({ rpc: rpcSpy }),
      user: null,
      platformRoles: [],
      memberships: [],
    });

    const res = await getListings(
      new NextRequest(
        "http://localhost:3000/api/v1/listings?lat=-34.6186&lon=-58.4426&radiusM=2000&stream=organic&limit=1"
      )
    );

    expect(res.status).toBe(200);
    expect(rpcSpy).toHaveBeenCalledWith("search_public_listings", {
      p_lat: -34.6186,
      p_lon: -58.4426,
      p_radius_m: 2000,
      p_stream: "organic",
      p_material_code: undefined,
      p_limit: 1,
      p_cursor_distance_m: undefined,
      p_cursor_id: undefined,
    });

    const body = (await res.json()) as {
      data: Array<{
        approxDistanceM: number;
        publicLocation: { gridMeters: number };
      }>;
      nextCursor: string | null;
      searchMeta: { distanceApprox: boolean; radiusM: number };
    };

    expect(body.data).toHaveLength(1);
    expect(body.data[0]?.approxDistanceM).toBe(300);
    expect(body.data[0]?.publicLocation.gridMeters).toBe(500);
    expect(body.nextCursor).toBeTruthy();
    expect(body.searchMeta).toEqual({
      radiusM: 2000,
      gridMeters: 500,
      distanceApprox: true,
    });

    const rawText = JSON.stringify(body);
    expect(rawText).not.toContain("287.4");
    expect(rawText).not.toContain("pickup_notes");
    expect(rawText).not.toContain("precise_location");
  });
});
