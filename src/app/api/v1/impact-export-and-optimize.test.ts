// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportImpact } from "@/app/api/v1/impact/export/route";
import {
  buildAggregatedImpactCsv,
  type InstitutionalImpactReport,
} from "@/lib/validation/impact-export";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

import { POST as optimizeRoute } from "@/app/api/v1/routes/[id]/optimize/route";

const ROUTE_ID = "11111111-1111-4111-8111-111111111111";
const COOP_ID = "22222222-2222-4222-8222-222222222222";

describe("Exportación agregada /api/v1/impact/export y optimización /api/v1/routes/:id/optimize (P15)", () => {
  beforeEach(() => {
    mockGetRequestAuthContext.mockReset();
  });

  it("construye CSV agregado separando estimado vs medido, compost producido y omitiendo CO2", () => {
    const report: InstitutionalImpactReport = {
      generatedAt: "2026-12-28T23:00:00Z",
      scope: { orgId: null, from: null, to: null },
      co2AvoidedKg: null,
      co2MethodologyStatus: "not_validated_omitted",
      co2Note: "CO2 omitido sin metodología validada.",
      metrics: {
        scope: "actor",
        orgId: null,
        period: {
          from: "2026-12-01T00:00:00Z",
          to: "2026-12-28T23:00:00Z",
        },
        counts: {
          publishedListings: 10,
          pickupsCollected: 8,
          receptionsRecorded: 8,
        },
        weightsKg: {
          publishedEstimatedKg: 100,
          collectedTotalKg: 87,
          collectedMeasuredKg: 82,
          collectedEstimatedKg: 5,
          receivedMeasuredKg: 82,
          acceptedMeasuredKg: 78,
          rejectedMeasuredKg: 4,
        },
        pickupRate: {
          numerator: 8,
          denominator: 10,
          rate: 0.8,
        },
        rejectionRate: {
          numeratorKg: 4,
          denominatorKg: 82,
          rate: 0.0488,
          byReason: [],
        },
        co2AvoidedKg: null,
        co2Disclaimer: "Sin metodología validada.",
      },
      compostMassBalance: {
        siteId: null,
        organicAcceptedKg: 78,
        organicAllocatedToBatchesKg: 70,
        organicUnallocatedKg: 8,
        compostProducedKg: 26,
        compostDistributedKg: 15,
        compostRemainingKg: 11,
        conversionRatio: 0.3714,
        batchCounts: { total: 2, readyOrDistributed: 1, exception: 0 },
        note: "Separado de orgánicos aceptados.",
      },
    };

    const csv = buildAggregatedImpactCsv(report);
    expect(csv).toContain("accepted_measured_kg,78,");
    expect(csv).toContain("compost_produced_output_kg,26,");
    expect(csv).toContain("co2_avoided_kg,,CO2 omitido sin metodología validada.");
  });

  it("bloquea acceso anónimo en /api/v1/impact/export y devuelve JSON institucional con co2AvoidedKg=null", async () => {
    mockGetRequestAuthContext.mockResolvedValue({ user: null });
    const unauth = await exportImpact(
      new NextRequest("http://localhost:3000/api/v1/impact/export")
    );
    expect(unauth.status).toBe(401);

    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          period: { from: null, to: null, orgId: null },
          counts: {
            publishedListings: 2,
            collectedPickups: 1,
            receptions: 1,
            acceptedReceptions: 1,
            partialReceptions: 0,
            rejectedReceptions: 0,
          },
          weights: {
            publishedEstimatedKg: 20,
            collectedMeasuredKg: 10,
            collectedEstimatedKg: 0,
            acceptedMeasuredKg: 10,
            rejectedMeasuredKg: 0,
          },
          rates: { pickupCompletionRate: 0.5, rejectionRateByWeight: 0 },
          co2AvoidedKg: null,
          methodologyNote: "ok",
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          siteId: null,
          organicAcceptedKg: 10,
          organicAllocatedToBatchesKg: 10,
          organicUnallocatedKg: 0,
          compostProducedKg: 3.5,
          compostDistributedKg: 2,
          compostRemainingKg: 1.5,
          conversionRatio: 0.35,
          batchCounts: { total: 1, readyOrDistributed: 1, exception: 0 },
          note: "ok",
        },
        error: null,
      });

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: ROUTE_ID },
      supabase: { rpc },
    });

    const jsonRes = await exportImpact(
      new NextRequest("http://localhost:3000/api/v1/impact/export?format=json")
    );
    expect(jsonRes.status).toBe(200);
    const body = (await jsonRes.json()) as {
      data: { co2AvoidedKg: null; co2MethodologyStatus: string };
    };
    expect(body.data.co2AvoidedKg).toBeNull();
    expect(body.data.co2MethodologyStatus).toBe("not_validated_omitted");
  });

  it("POST /api/v1/routes/:id/optimize exige coordinador de cooperativa verificada y nunca auto-aplica", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: ROUTE_ID,
        cooperative_org_id: COOP_ID,
        assigned_collector_id: null,
        collector_availability_confirmed: true,
        max_load_kg: 100,
        route_stops: [
          {
            id: "s1",
            stop_order: 1,
            planned_kg: 10,
            window_from: "2026-12-30T12:00:00Z",
            window_to: "2026-12-30T15:00:00Z",
            pickups: { listings: { public_location: "POINT(-58.44 -34.61)" } },
          },
          {
            id: "s2",
            stop_order: 2,
            planned_kg: 15,
            window_from: "2026-12-30T12:00:00Z",
            window_to: "2026-12-30T15:00:00Z",
            pickups: { listings: { public_location: "POINT(-58.42 -34.60)" } },
          },
        ],
      },
      error: null,
    });

    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ maybeSingle }),
        }),
      }),
    };

    // Usuario sin membresía en la cooperativa -> 403
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "33333333-3333-4333-8333-333333333333" },
      platformRoles: [],
      memberships: [],
      supabase,
    });

    const forbiddenReq = new NextRequest(
      `http://localhost:3000/api/v1/routes/${ROUTE_ID}/optimize`,
      { method: "POST", headers: { origin: "http://localhost:3000" } }
    );
    expect(
      (
        await optimizeRoute(forbiddenReq, {
          params: Promise.resolve({ id: ROUTE_ID }),
        })
      ).status
    ).toBe(403);

    // Coordinador verificado -> 200 con autoApplied=false
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "33333333-3333-4333-8333-333333333333" },
      platformRoles: [],
      memberships: [
        {
          organizationId: COOP_ID,
          role: "dispatcher",
          verificationStatus: "verified",
        },
      ],
      supabase,
    });

    const okReq = new NextRequest(
      `http://localhost:3000/api/v1/routes/${ROUTE_ID}/optimize`,
      { method: "POST", headers: { origin: "http://localhost:3000" } }
    );
    const okRes = await optimizeRoute(okReq, {
      params: Promise.resolve({ id: ROUTE_ID }),
    });
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      data: { autoApplied: boolean; coordinatorEditable: boolean; feasible: boolean };
    };
    expect(okJson.data.autoApplied).toBe(false);
    expect(okJson.data.coordinatorEditable).toBe(true);
    expect(okJson.data.feasible).toBe(true);
  });
});
