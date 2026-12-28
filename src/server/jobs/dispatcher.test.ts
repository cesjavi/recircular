import { describe, expect, it, vi } from "vitest";
import { redactValue } from "@/lib/observability/logger";
import { buildSafeOutboxEmail } from "@/server/notifications/email-adapter";
import { runDispatchJob, type DispatcherRpcClient } from "./dispatcher";

describe("Outbox dispatcher, email sanitizer y logs redactados (P10 / AC-15)", () => {
  it("sanitiza payload de correo eliminando direcciones, coordenadas, notas y URLs firmadas", () => {
    const email = buildSafeOutboxEmail({
      dedupe_key: "pickup.scheduled:123",
      topic: "pickup.scheduled",
      payload: {
        pickupId: "123",
        reservedKg: 8,
        address: "Calle Privada 999",
        pickupNotes: "Timbre 4B",
        lat: -34.62,
        lon: -58.44,
        signedUrl: "https://storage.example/photo?token=secret",
      },
    });

    expect(email.summaryText).toContain("reservedKg: 8");
    expect(email.summaryText).not.toContain("Calle Privada");
    expect(email.summaryText).not.toContain("Timbre 4B");
    expect(email.summaryText).not.toContain("-34.62");
    expect(email.summaryText).not.toContain("token=secret");
  });

  it("reprograma con fallo sin romper el lote cuando falla el proveedor externo (AC-15)", async () => {
    const completeOutboxItem = vi.fn().mockResolvedValue(undefined);
    const client: DispatcherRpcClient = {
      expireStaleRecords: vi.fn().mockResolvedValue({
        expiredListings: 1,
        expiredRequests: 2,
        expiredPickups: 0,
      }),
      claimOutboxBatch: vi.fn().mockResolvedValue([
        {
          id: "ob-1",
          topic: "pickup.scheduled",
          payload: { pickupId: "p-1" },
          dedupe_key: "pickup.scheduled:p-1",
          status: "processing",
          attempts: 1,
        },
        {
          id: "ob-2",
          topic: "reception.recorded",
          payload: { receptionId: "r-1" },
          dedupe_key: "reception.recorded:r-1",
          status: "processing",
          attempts: 1,
        },
      ]),
      completeOutboxItem,
    };

    const failingProvider = {
      name: "flaky-mock",
      send: vi
        .fn()
        .mockResolvedValueOnce({
          delivered: false,
          provider: "flaky-mock",
          error: "SMTP 503",
        })
        .mockResolvedValueOnce({ delivered: true, provider: "flaky-mock" }),
    };

    const summary = await runDispatchJob(client, {
      emailProvider: failingProvider,
      requestId: "req-job-1",
    });

    expect(summary.expired.expiredListings).toBe(1);
    expect(summary.outbox).toEqual({
      claimed: 2,
      sent: 1,
      failed: 1,
      skippedByTimeBudget: 0,
    });
    expect(completeOutboxItem).toHaveBeenNthCalledWith(
      1,
      "ob-1",
      false,
      "SMTP 503"
    );
    expect(completeOutboxItem).toHaveBeenNthCalledWith(2, "ob-2", true, null);
  });

  it("redacta secretos, emails y URLs firmadas en logs estructurados", () => {
    const redacted = redactValue({
      authorization: "Bearer top-secret",
      address: "Domicilio 123",
      note: "Contacto vecino@example.com y https://x.supabase.co/obj?token=abc",
      safeCount: 4,
    }) as Record<string, unknown>;

    expect(redacted.authorization).toBe("[REDACTED]");
    expect(redacted.address).toBe("[REDACTED]");
    expect(redacted.note).toBe("Contacto [REDACTED_EMAIL] y [REDACTED_URL]");
    expect(redacted.safeCount).toBe(4);
  });
});
