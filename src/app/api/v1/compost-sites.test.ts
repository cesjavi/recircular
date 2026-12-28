// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestAuthContext } from "@/lib/http/auth";
import { computeAvailableKg } from "@/lib/validation/compost-sites";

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

import { POST as createSite } from "./compost-sites/route";
import { PUT as putMaterialRules } from "./compost-sites/[id]/material-rules/route";
import { POST as createSlot } from "./compost-sites/[id]/capacity-slots/route";
import { PATCH as patchSlot } from "./compost-sites/[id]/capacity-slots/[slotId]/route";
import { PUT as putCoverage } from "./organizations/[id]/coverage/route";
import { POST as verifySite } from "./admin/compost-sites/[id]/verify/route";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const SITE_A = "33333333-3333-4333-8333-333333333333";
const SLOT_A = "44444444-4444-4444-8444-444444444444";
const USER_OP = "55555555-5555-4555-8555-555555555551";
const USER_OTHER = "55555555-5555-4555-8555-555555555552";

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function makeOriginReq(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function makeFakeSupabase(overrides: Record<string, unknown> = {}) {
  return overrides as unknown as RequestAuthContext["supabase"];
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("API v1 Composteras, capacidad y cobertura cooperativa (P06 / AC-02, AC-07, AC-18)", () => {
  it("calcula consistentemente availableKg = maxKg - reservedKg - acceptedKg", () => {
    expect(computeAvailableKg(40, 8.5, 11.25)).toBe(20.25);
    expect(computeAvailableKg(10, 6, 4)).toBe(0);
  });

  it("bloquea apertura de cupos a compostera o organización no verificada (AC-02)", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: SITE_A, org_id: ORG_A, verification_status: "pending" },
              error: null,
            }),
          }),
        }),
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_OP, email: "op@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_A,
          organizationName: "Compostera Pendiente",
          organizationType: "compost_operator",
          verificationStatus: "pending",
          role: "operator",
          status: "active",
        },
      ],
    });

    const res = await createSlot(
      makeOriginReq(
        `http://localhost:3000/api/v1/compost-sites/${SITE_A}/capacity-slots`,
        "POST",
        { startAt: futureIso(2), endAt: futureIso(6), maxKg: 30 }
      ),
      { params: Promise.resolve({ id: SITE_A }) }
    );
    expect(res.status).toBe(403);
  });

  it("rechaza aislamiento cruzado de otra organización en composteras, reglas y cobertura", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: SITE_A, org_id: ORG_A },
              error: null,
            }),
          }),
        }),
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_OTHER, email: "otra@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_B,
          organizationName: "Org B",
          organizationType: "cooperative",
          verificationStatus: "verified",
          role: "owner",
          status: "active",
        },
      ],
    });

    const createRes = await createSite(
      makeOriginReq("http://localhost:3000/api/v1/compost-sites", "POST", {
        orgId: ORG_A,
        name: "Sitio ajeno",
        location: { lat: -34.62, lon: -58.45 },
        address: "Calle Ficticia 123",
      })
    );
    expect(createRes.status).toBe(403);

    const rulesRes = await putMaterialRules(
      makeOriginReq(
        `http://localhost:3000/api/v1/compost-sites/${SITE_A}/material-rules`,
        "PUT",
        { rules: [{ materialCode: "coffee_grounds", accepted: true }] }
      ),
      { params: Promise.resolve({ id: SITE_A }) }
    );
    expect(rulesRes.status).toBe(403);

    const covRes = await putCoverage(
      makeOriginReq(
        `http://localhost:3000/api/v1/organizations/${ORG_A}/coverage`,
        "PUT",
        { barrioIds: ["caballito"] }
      ),
      { params: Promise.resolve({ id: ORG_A }) }
    );
    expect(covRes.status).toBe(403);
  });

  it("rechaza aceptar materiales prohibidos en material-rules y rechaza inyección de reservedKg en PATCH slot", async () => {
    const supabase = makeFakeSupabase({
      from: (table: string) => {
        if (table === "compost_sites") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: SITE_A,
                    org_id: ORG_A,
                    verification_status: "verified",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  id: "mat-meat",
                  code: "meat_fish_dairy",
                  risk_level: "prohibited",
                  enabled: false,
                },
              ],
              error: null,
            }),
          }),
        };
      },
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_OP, email: "op@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_A,
          organizationName: "Compostera Verificada",
          organizationType: "compost_operator",
          verificationStatus: "verified",
          role: "operator",
          status: "active",
        },
      ],
    });

    const prohibitedRuleRes = await putMaterialRules(
      makeOriginReq(
        `http://localhost:3000/api/v1/compost-sites/${SITE_A}/material-rules`,
        "PUT",
        { rules: [{ materialCode: "meat_fish_dairy", accepted: true }] }
      ),
      { params: Promise.resolve({ id: SITE_A }) }
    );
    expect(prohibitedRuleRes.status).toBe(422);

    // Intento de inyectar reservedKg en PATCH slot -> 400 (schema strict)
    const tamperRes = await patchSlot(
      makeOriginReq(
        `http://localhost:3000/api/v1/compost-sites/${SITE_A}/capacity-slots/${SLOT_A}`,
        "PATCH",
        { maxKg: 50, reservedKg: 0 }
      ),
      { params: Promise.resolve({ id: SITE_A, slotId: SLOT_A }) }
    );
    expect(tamperRes.status).toBe(400);

    // Operador no puede autoverificar su compostera vía /admin -> 403
    const selfVerifyRes = await verifySite(
      makeOriginReq(
        `http://localhost:3000/api/v1/admin/compost-sites/${SITE_A}/verify`,
        "POST",
        { status: "verified", reason: "Autoverificación" }
      ),
      { params: Promise.resolve({ id: SITE_A }) }
    );
    expect(selfVerifyRes.status).toBe(403);
  });

  it("propaga 422 cuando update_capacity_slot_safe rechaza reducir maxKg bajo compromisos y 409 en solapamiento", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: SITE_A, org_id: ORG_A, verification_status: "verified" },
              error: null,
            }),
          }),
        }),
      }),
      rpc: vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: { code: "22023", message: "max_kg below commitments" },
        })
        .mockResolvedValueOnce({
          data: null,
          error: { code: "23P01", message: "overlap" },
        }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_OP, email: "op@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_A,
          organizationName: "Compostera Verificada",
          organizationType: "compost_operator",
          verificationStatus: "verified",
          role: "operator",
          status: "active",
        },
      ],
    });

    const belowRes = await patchSlot(
      makeOriginReq(
        `http://localhost:3000/api/v1/compost-sites/${SITE_A}/capacity-slots/${SLOT_A}`,
        "PATCH",
        { maxKg: 5 }
      ),
      { params: Promise.resolve({ id: SITE_A, slotId: SLOT_A }) }
    );
    expect(belowRes.status).toBe(422);

    const overlapRes = await patchSlot(
      makeOriginReq(
        `http://localhost:3000/api/v1/compost-sites/${SITE_A}/capacity-slots/${SLOT_A}`,
        "PATCH",
        { maxKg: 25, startAt: futureIso(1), endAt: futureIso(4) }
      ),
      { params: Promise.resolve({ id: SITE_A, slotId: SLOT_A }) }
    );
    expect(overlapRes.status).toBe(409);
  });
});
