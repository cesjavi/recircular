import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as acceptRequest } from "./pickup-requests/[id]/accept/route";
import { POST as createRequest } from "./pickup-requests/route";
import { POST as cancelPickup } from "./pickups/[id]/cancel/route";
import { POST as collectPickup } from "./pickups/[id]/collect/route";
import { GET as getMeetingPoint } from "./pickups/[id]/meeting-point/route";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

const REQ_ID = "95000000-0000-4000-8000-000000000001";
const PICKUP_ID = "96000000-0000-4000-8000-000000000001";
const LISTING_ID = "55555555-5555-4555-8555-555555555501";
const ORG_ID = "22222222-2222-4222-8222-222222222201";
const SITE_ID = "33333333-3333-4333-8333-333333333301";
const SLOT_ID = "44444444-4444-4444-8444-444444444401";

describe("Endpoints de reservas y retiros (P08 / AC-08..AC-12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exige Idempotency-Key en POST /api/v1/pickup-requests y POST /accept (AC-10)", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/pickup-requests", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        listingId: LISTING_ID,
        requestingOrgId: ORG_ID,
        siteId: SITE_ID,
        slotId: SLOT_ID,
        requestedKg: 8,
      }),
    });

    const res = await createRequest(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("MISSING_IDEMPOTENCY_KEY");
  });

  it("bloquea CSRF en mutaciones con origen cruzado", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/pickup-requests/${REQ_ID}/accept`,
      {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "idempotency-key": "idem-accept-0001",
        },
      }
    );

    const res = await acceptRequest(req, {
      params: Promise.resolve({ id: REQ_ID }),
    });
    expect(res.status).toBe(403);
  });

  it("traduce conflicto de concurrencia o idempotencia (23505) a 409 Conflict (AC-08/AC-09/AC-10)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "23505",
        message: "CONFLICT_SLOT_CAPACITY: cupo excedido",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111105" },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/pickup-requests/${REQ_ID}/accept`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "idempotency-key": "idem-accept-0002",
        },
      }
    );

    const res = await acceptRequest(req, {
      params: Promise.resolve({ id: REQ_ID }),
    });
    expect(res.status).toBe(409);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("CONFLICT");
  });

  it("rechaza con 403 cuando un usuario no asignado intenta confirmar retiro (AC-12)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "42501", message: "insufficient_privilege" },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111102" },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/collect`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "idempotency-key": "idem-collect-0001",
        },
        body: JSON.stringify({
          collectedKg: 8.5,
          measurementMethod: "scale_measured",
        }),
      }
    );

    const res = await collectPickup(req, {
      params: Promise.resolve({ id: PICKUP_ID }),
    });
    expect(res.status).toBe(403);
  });

  it("rechaza con 422 la cancelación ordinaria tras retiro recolectado (AC-11)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "22023", message: "No se permite cancelación ordinaria" },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111104" },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/cancel`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "idempotency-key": "idem-cancel-0001",
        },
        body: JSON.stringify({ reason: "Cancelación tardía" }),
      }
    );

    const res = await cancelPickup(req, {
      params: Promise.resolve({ id: PICKUP_ID }),
    });
    expect(res.status).toBe(422);
  });

  it("devuelve meeting-point con Cache-Control no-store solo a intervinientes autorizados", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        pickupId: PICKUP_ID,
        status: "assigned",
        origin: { address: "Dirección Sintética 101", lat: -34.62, lon: -58.44 },
        destinationSite: null,
      },
      error: null,
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111104" },
      supabase: { rpc },
    });

    const res = await getMeetingPoint(
      new NextRequest(
        `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/meeting-point`
      ),
      { params: Promise.resolve({ id: PICKUP_ID }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});
