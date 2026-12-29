// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRecurringPickupSchema,
  createRouteSchema,
  reorderRouteStopsSchema,
  updateRecurringPickupSchema,
} from "@/lib/validation/routes";
import { runDispatchJob } from "@/server/jobs/dispatcher";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

import {
  GET as getRecurrings,
  POST as createRecurring,
} from "@/app/api/v1/recurring-pickups/route";
import { PATCH as patchRecurring } from "@/app/api/v1/recurring-pickups/[id]/route";
import {
  GET as getRoutes,
  POST as createRoute,
} from "@/app/api/v1/routes/route";
import { POST as addStop } from "@/app/api/v1/routes/[id]/stops/route";
import { POST as confirmRoute } from "@/app/api/v1/routes/[id]/confirm/route";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("Validaciones Zod de recurrencias y recorridos (P12)", () => {
  it("rechaza zona horaria IANA inválida y ventana invertida", () => {
    const badTz = createRecurringPickupSchema.safeParse({
      cooperativeOrgId: VALID_UUID,
      materialCode: "organic_fruit_veg",
      title: "Verdulería semanal",
      estimatedKg: 12,
      daysOfWeek: [1, 4],
      windowStartLocal: "09:00",
      windowEndLocal: "11:00",
      timezone: "Mars/Olympus_Mons",
      lat: -34.61,
      lon: -58.44,
      address: "Calle Falsa 123",
    });
    expect(badTz.success).toBe(false);

    const badWindow = createRecurringPickupSchema.safeParse({
      cooperativeOrgId: VALID_UUID,
      materialCode: "organic_fruit_veg",
      title: "Verdulería semanal",
      estimatedKg: 12,
      daysOfWeek: [1, 4],
      windowStartLocal: "14:00",
      windowEndLocal: "11:00",
      timezone: "America/Argentina/Buenos_Aires",
      lat: -34.61,
      lon: -58.44,
      address: "Calle Falsa 123",
    });
    expect(badWindow.success).toBe(false);
  });

  it("acepta pausa y actualización de zona horaria local en recurrencias", () => {
    const ok = updateRecurringPickupSchema.safeParse({
      status: "paused",
      timezone: "America/Argentina/Buenos_Aires",
      windowStartLocal: "08:30",
      windowEndLocal: "10:30",
    });
    expect(ok.success).toBe(true);
  });

  it("rechaza paradas duplicadas al reordenar y carga máxima <= 0", () => {
    expect(
      reorderRouteStopsSchema.safeParse({
        stopIds: [VALID_UUID, VALID_UUID],
      }).success
    ).toBe(false);

    expect(
      createRouteSchema.safeParse({
        cooperativeOrgId: VALID_UUID,
        serviceDate: "2026-12-30",
        maxLoadKg: 0,
      }).success
    ).toBe(false);
  });
});

describe("API /api/v1/recurring-pickups y /api/v1/routes (P12)", () => {
  beforeEach(() => {
    mockGetRequestAuthContext.mockReset();
  });

  it("bloquea acceso sin autenticación en GET recurring-pickups y GET routes", async () => {
    mockGetRequestAuthContext.mockResolvedValue({ user: null });

    const r1 = await getRecurrings(
      new NextRequest("http://localhost:3000/api/v1/recurring-pickups")
    );
    expect(r1.status).toBe(401);

    const r2 = await getRoutes(
      new NextRequest("http://localhost:3000/api/v1/routes")
    );
    expect(r2.status).toBe(401);
  });

  it("rechaza mutación cross-origin (CSRF)", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/routes", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        cooperativeOrgId: VALID_UUID,
        serviceDate: "2026-12-30",
        maxLoadKg: 100,
      }),
    });
    const res = await createRoute(req);
    expect(res.status).toBe(403);
  });

  it("crea recurrencia vía RPC transaccional y propaga 403 cuando la cooperativa no está verificada", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message: "La cooperativa seleccionada no está verificada.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: VALID_UUID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      "http://localhost:3000/api/v1/recurring-pickups",
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          cooperativeOrgId: VALID_UUID_2,
          materialCode: "organic_fruit_veg",
          title: "Restos de cocina cooperativa",
          estimatedKg: 14,
          daysOfWeek: [1, 3, 5],
          windowStartLocal: "09:00",
          windowEndLocal: "11:30",
          timezone: "America/Argentina/Buenos_Aires",
          lat: -34.6186,
          lon: -58.4426,
          address: "Av. Rivadavia 5000 (sintético)",
        }),
      }
    );

    const res = await createRecurring(req);
    expect(res.status).toBe(403);
    expect(rpc).toHaveBeenCalledWith(
      "create_recurring_pickup",
      expect.objectContaining({
        p_cooperative_org_id: VALID_UUID_2,
        p_timezone: "America/Argentina/Buenos_Aires",
      })
    );
  });

  it("permite pausar recurrencia vía PATCH y devuelve 200", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { id: VALID_UUID, status: "paused", nextRunAt: null },
      error: null,
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: VALID_UUID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/recurring-pickups/${VALID_UUID}`,
      {
        method: "PATCH",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "paused" }),
      }
    );

    const res = await patchRecurring(req, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "update_recurring_pickup_state",
      expect.objectContaining({
        p_recurring_id: VALID_UUID,
        p_status: "paused",
      })
    );
  });

  it("devuelve 422 cuando add_route_stop rechaza por exceso de max_load_kg", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "22023",
        message: "Capacidad máxima de carga del recorrido excedida.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: VALID_UUID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/routes/${VALID_UUID}/stops`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ pickupId: VALID_UUID_2 }),
      }
    );

    const res = await addStop(req, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(res.status).toBe(422);
  });

  it("confirm_route_availability exige ser el recuperador asignado (403 si otro usuario intenta confirmar)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message:
          "Solo el recuperador asignado puede confirmar su disponibilidad en el recorrido.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: VALID_UUID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/routes/${VALID_UUID}/confirm`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ confirmed: true }),
      }
    );

    const res = await confirmRoute(req, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(res.status).toBe(403);
  });

  it("runDispatchJob integra generación de recurrencias en el ciclo por lotes", async () => {
    const summary = await runDispatchJob({
      expireStaleRecords: vi.fn().mockResolvedValue({
        expiredListings: 0,
        expiredRequests: 0,
        expiredPickups: 0,
      }),
      generateRecurringOccurrences: vi.fn().mockResolvedValue({
        generated: 2,
        skippedDuplicates: 1,
      }),
      claimOutboxBatch: vi.fn().mockResolvedValue([]),
      completeOutboxItem: vi.fn().mockResolvedValue(undefined),
    });

    expect(summary.recurring).toEqual({ generated: 2, skippedDuplicates: 1 });
  });
});
