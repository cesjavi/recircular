import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getImpact } from "./impact/route";
import { POST as receivePickup } from "./pickups/[id]/receive/route";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

const PICKUP_ID = "66666666-0000-4000-8000-000000000201";

describe("Recepción e impacto MVP (P09 / AC-10, AC-12, AC-13, AC-14)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rechaza con 400 cuando aceptado + rechazado !== recibido o falta motivo en parcial/rechazo", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111105" },
      supabase: { rpc: vi.fn() },
    });

    const badSum = await receivePickup(
      new NextRequest(
        `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/receive`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
            "idempotency-key": "idem-rec-badsum-01",
          },
          body: JSON.stringify({
            receivedKg: 10,
            acceptedKg: 7,
            rejectedKg: 2,
            reason: "Plásticos",
          }),
        }
      ),
      { params: Promise.resolve({ id: PICKUP_ID }) }
    );
    expect(badSum.status).toBe(400);

    const missingReason = await receivePickup(
      new NextRequest(
        `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/receive`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
            "idempotency-key": "idem-rec-noreason-01",
          },
          body: JSON.stringify({
            receivedKg: 10,
            acceptedKg: 8,
            rejectedKg: 2,
          }),
        }
      ),
      { params: Promise.resolve({ id: PICKUP_ID }) }
    );
    expect(missingReason.status).toBe(400);
  });

  it("bloquea con 403 a actores que no son operadores autorizados del sitio (AC-12)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "42501", message: "insufficient_privilege" },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111104" },
      supabase: { rpc },
    });

    const res = await receivePickup(
      new NextRequest(
        `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/receive`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
            "idempotency-key": "idem-rec-unauth-01",
          },
          body: JSON.stringify({
            receivedKg: 10,
            acceptedKg: 10,
            rejectedKg: 0,
          }),
        }
      ),
      { params: Promise.resolve({ id: PICKUP_ID }) }
    );
    expect(res.status).toBe(403);
  });

  it("registra recepción parcial (201) y replay idempotente (200) sin duplicar", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          reception: {
            id: "rec-1",
            status: "partial",
            receivedKg: 11.5,
            acceptedKg: 9,
            rejectedKg: 2.5,
            reason: "Filtros plásticos",
          },
          replayed: false,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          reception: {
            id: "rec-1",
            status: "partial",
            receivedKg: 11.5,
            acceptedKg: 9,
            rejectedKg: 2.5,
            reason: "Filtros plásticos",
          },
          replayed: true,
        },
        error: null,
      });

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111105" },
      supabase: { rpc },
    });

    const body = JSON.stringify({
      receivedKg: 11.5,
      acceptedKg: 9,
      rejectedKg: 2.5,
      reason: "Filtros plásticos",
    });

    const first = await receivePickup(
      new NextRequest(
        `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/receive`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
            "idempotency-key": "idem-rec-partial-01",
          },
          body,
        }
      ),
      { params: Promise.resolve({ id: PICKUP_ID }) }
    );
    expect(first.status).toBe(201);

    const replay = await receivePickup(
      new NextRequest(
        `http://localhost:3000/api/v1/pickups/${PICKUP_ID}/receive`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
            "idempotency-key": "idem-rec-partial-01",
          },
          body,
        }
      ),
      { params: Promise.resolve({ id: PICKUP_ID }) }
    );
    expect(replay.status).toBe(200);
  });

  it("GET /api/v1/impact exige sesión y devuelve métricas sin doble conteo y co2AvoidedKg=null (AC-14)", async () => {
    mockGetRequestAuthContext.mockResolvedValueOnce({
      user: null,
      supabase: { rpc: vi.fn() },
    });
    const anonRes = await getImpact(
      new NextRequest("http://localhost:3000/api/v1/impact")
    );
    expect(anonRes.status).toBe(401);

    const rpc = vi.fn().mockResolvedValue({
      data: {
        scope: "actor",
        orgId: null,
        period: { from: "2027-01-01T00:00:00Z", to: "2027-02-01T00:00:00Z" },
        weightsKg: {
          publishedEstimatedKg: 20,
          collectedTotalKg: 19.5,
          collectedMeasuredKg: 11.5,
          collectedEstimatedKg: 8,
          receivedMeasuredKg: 19.5,
          acceptedMeasuredKg: 9,
          rejectedMeasuredKg: 10.5,
        },
        counts: {
          publishedListings: 2,
          pickupsCollected: 2,
          receptionsRecorded: 2,
        },
        pickupRate: { numerator: 2, denominator: 2, rate: 1 },
        rejectionRate: {
          numeratorKg: 10.5,
          denominatorKg: 19.5,
          rate: 0.5385,
          byReason: [{ reason: "Aceites", rejectedKg: 8, count: 1 }],
        },
        co2AvoidedKg: null,
        co2Disclaimer: "No se estima CO₂ evitado.",
      },
      error: null,
    });
    mockGetRequestAuthContext.mockResolvedValueOnce({
      user: { id: "11111111-1111-4111-8111-111111111105" },
      supabase: { rpc },
    });

    const okRes = await getImpact(
      new NextRequest("http://localhost:3000/api/v1/impact")
    );
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as {
      data: {
        co2AvoidedKg: null;
        weightsKg: { acceptedMeasuredKg: number; publishedEstimatedKg: number };
      };
    };
    expect(json.data.co2AvoidedKg).toBeNull();
    expect(json.data.weightsKg.acceptedMeasuredKg).toBe(9);
    expect(json.data.weightsKg.publishedEstimatedKg).toBe(20);
  });
});
