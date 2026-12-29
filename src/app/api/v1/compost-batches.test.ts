// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildBatchesTraceabilityCsv,
  escapeCsvCell,
  recordMeasurementSchema,
  updateCompostBatchSchema,
  type CompostBatchDto,
} from "@/lib/validation/compost-batches";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

import {
  GET as getBatches,
  POST as createBatch,
} from "@/app/api/v1/compost-batches/route";
import { PATCH as patchBatch } from "@/app/api/v1/compost-batches/[id]/route";
import { POST as allocateInput } from "@/app/api/v1/compost-batches/[id]/inputs/route";
import { POST as distributeBatch } from "@/app/api/v1/compost-batches/[id]/distributions/route";
import { GET as exportCsv } from "@/app/api/v1/compost-batches/export/route";

const SITE_ID = "11111111-1111-4111-8111-111111111111";
const BATCH_ID = "22222222-2222-4222-8222-222222222222";
const RECEPTION_ID = "33333333-3333-4333-8333-333333333333";

describe("Validaciones y exportación CSV de lotes de compost (P13 / AC-20 / AC-14)", () => {
  it("exige al menos un campo en mediciones y motivo explícito en excepciones", () => {
    expect(recordMeasurementSchema.safeParse({}).success).toBe(false);
    expect(
      recordMeasurementSchema.safeParse({ temperatureC: 58.2, moisturePct: 54 })
        .success
    ).toBe(true);

    expect(
      updateCompostBatchSchema.safeParse({ status: "exception" }).success
    ).toBe(false);
    expect(
      updateCompostBatchSchema.safeParse({
        status: "exception",
        reason: "Contaminación física detectada en tamizado",
      }).success
    ).toBe(true);
  });

  it("neutraliza formula-injection en CSV y mantiene columnas separadas de orgánicos vs compost producido", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");

    const sample: CompostBatchDto = {
      id: BATCH_ID,
      siteId: SITE_ID,
      siteName: "Compostera Caballito",
      reference: "PILA-01",
      status: "distributed",
      startedAt: "2026-12-01T12:00:00Z",
      readyAt: "2026-12-28T12:00:00Z",
      totalInputKg: 100,
      outputKg: 35,
      totalDistributedKg: 20,
      remainingOutputKg: 15,
      notes: null,
      exceptionReason: null,
      createdAt: "2026-12-01T12:00:00Z",
      inputs: [],
      measurements: [],
      distributions: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          batchId: BATCH_ID,
          destination: "=Huerta Peligrosa",
          destinationType: "community_garden",
          quantityKg: 20,
          deliveredAt: "2026-12-28T15:00:00Z",
          notes: null,
        },
      ],
    };

    const csv = buildBatchesTraceabilityCsv([sample]);
    expect(csv).toContain(
      "organic_input_allocated_kg,compost_produced_output_kg,compost_distributed_kg"
    );
    expect(csv).toContain("100.000,35.000,20.000,15.000");
    expect(csv).toContain("'=Huerta Peligrosa (20 kg)");
  });
});

describe("API /api/v1/compost-batches/* (P13 / AC-20)", () => {
  beforeEach(() => {
    mockGetRequestAuthContext.mockReset();
  });

  it("bloquea acceso anónimo en listado y exportación CSV", async () => {
    mockGetRequestAuthContext.mockResolvedValue({ user: null });

    const r1 = await getBatches(
      new NextRequest("http://localhost:3000/api/v1/compost-batches")
    );
    expect(r1.status).toBe(401);

    const r2 = await exportCsv(
      new NextRequest("http://localhost:3000/api/v1/compost-batches/export")
    );
    expect(r2.status).toBe(401);
  });

  it("devuelve 403 si un no-operador intenta crear un lote", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message: "Solo operadores autorizados de una compostera verificada pueden crear lotes.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: SITE_ID },
      supabase: { rpc },
    });

    const req = new NextRequest("http://localhost:3000/api/v1/compost-batches", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({ siteId: SITE_ID, reference: "PILA-01" }),
    });

    const res = await createBatch(req);
    expect(res.status).toBe(403);
  });

  it("exige Idempotency-Key y devuelve 422 ante intento de sobre-asignación de recepción (AC-20)", async () => {
    const noKeyReq = new NextRequest(
      `http://localhost:3000/api/v1/compost-batches/${BATCH_ID}/inputs`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ receptionId: RECEPTION_ID, allocatedKg: 15 }),
      }
    );
    const noKeyRes = await allocateInput(noKeyReq, {
      params: Promise.resolve({ id: BATCH_ID }),
    });
    expect(noKeyRes.status).toBe(400);

    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "22023",
        message: "RECEPTION_ALLOCATION_EXCEEDED: excede los kg aceptados disponibles.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: SITE_ID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/compost-batches/${BATCH_ID}/inputs`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "Idempotency-Key": "alloc-over-001",
        },
        body: JSON.stringify({ receptionId: RECEPTION_ID, allocatedKg: 50 }),
      }
    );
    const res = await allocateInput(req, {
      params: Promise.resolve({ id: BATCH_ID }),
    });
    expect(res.status).toBe(422);
  });

  it("devuelve 422 ante distribución que excede salida medida output_kg (AC-20)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "22023",
        message: "DISTRIBUTION_EXCEEDS_OUTPUT: excede la salida medida.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: SITE_ID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/compost-batches/${BATCH_ID}/distributions`,
      {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "Idempotency-Key": "dist-over-001",
        },
        body: JSON.stringify({
          destination: "Huerta Caballito",
          destinationType: "community_garden",
          quantityKg: 99,
        }),
      }
    );
    const res = await distributeBatch(req, {
      params: Promise.resolve({ id: BATCH_ID }),
    });
    expect(res.status).toBe(422);
  });

  it("devuelve 422 si se intenta corregir output_kg previo sin motivo auditado", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "22023",
        message: "AUDIT_REASON_REQUIRED: Corregir salida medida exige motivo.",
      },
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: SITE_ID },
      supabase: { rpc },
    });

    const req = new NextRequest(
      `http://localhost:3000/api/v1/compost-batches/${BATCH_ID}`,
      {
        method: "PATCH",
        headers: {
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({ outputKg: 12 }),
      }
    );
    const res = await patchBatch(req, {
      params: Promise.resolve({ id: BATCH_ID }),
    });
    expect(res.status).toBe(422);
  });
});
