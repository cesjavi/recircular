// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

import { POST as triagePost } from "@/app/api/v1/ai/triage/route";

describe("POST /api/v1/ai/triage (P14 / AC-22)", () => {
  const prevEnabled = process.env.AI_ASSIST_ENABLED;
  const prevProvider = process.env.AI_PROVIDER;

  beforeEach(() => {
    mockGetRequestAuthContext.mockReset();
  });

  afterEach(() => {
    if (prevEnabled === undefined) delete process.env.AI_ASSIST_ENABLED;
    else process.env.AI_ASSIST_ENABLED = prevEnabled;
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
  });

  it("devuelve 503 AI_ASSIST_DISABLED cuando el feature flag está desactivado por defecto", async () => {
    process.env.AI_ASSIST_ENABLED = "false";
    process.env.AI_PROVIDER = "disabled";

    const req = new NextRequest("http://localhost:3000/api/v1/ai/triage", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        consentGranted: true,
        title: "Borra de café",
      }),
    });

    const res = await triagePost(req);
    expect(res.status).toBe(503);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe("AI_ASSIST_DISABLED");
  });

  it("aplica rate limit persistente (429) y rechaza fotos no saneadas (422)", async () => {
    process.env.AI_ASSIST_ENABLED = "true";
    process.env.AI_PROVIDER = "mock";

    // Caso 1: rate limit superado
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111111" },
      supabase: {
        rpc: vi.fn().mockResolvedValue({
          data: { allowed: false, remaining: 0 },
          error: null,
        }),
      },
    });

    const rlReq = new NextRequest("http://localhost:3000/api/v1/ai/triage", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        consentGranted: true,
        title: "Borra de café limpia",
      }),
    });
    expect((await triagePost(rlReq)).status).toBe(429);

    // Caso 2: foto aún pending_sanitization rechazada con 422
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: "p1", bytes: 12000, moderation_status: "pending_sanitization" },
      error: null,
    });
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111111" },
      supabase: {
        rpc: vi.fn().mockResolvedValue({
          data: { allowed: true, remaining: 9 },
          error: null,
        }),
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ maybeSingle }),
          }),
        }),
      },
    });

    const photoReq = new NextRequest("http://localhost:3000/api/v1/ai/triage", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        consentGranted: true,
        title: "Borra de café limpia",
        sanitizedPhotoKey:
          "sanitized/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp",
      }),
    });
    expect((await triagePost(photoReq)).status).toBe(422);
  });

  it("retorna sugerencia orientativa con garantías AC-22 cuando el flag está activo", async () => {
    process.env.AI_ASSIST_ENABLED = "true";
    process.env.AI_PROVIDER = "mock";

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111111" },
      supabase: {
        rpc: vi.fn().mockResolvedValue({
          data: { allowed: true, remaining: 9 },
          error: null,
        }),
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              neq: vi.fn().mockResolvedValue({
                data: [{ code: "coffee_grounds" }, { code: "yerba_mate" }],
                error: null,
              }),
            }),
          }),
        }),
      },
    });

    const req = new NextRequest("http://localhost:3000/api/v1/ai/triage", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        consentGranted: true,
        title: "Borra de café en balde limpio",
      }),
    });

    const res = await triagePost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        autoApplied: boolean;
        autoAuthorized: boolean;
        userBlocked: boolean;
        humanReviewRequired: boolean;
        suggestedMaterialCode: string | null;
      };
    };
    expect(json.data.autoApplied).toBe(false);
    expect(json.data.autoAuthorized).toBe(false);
    expect(json.data.userBlocked).toBe(false);
    expect(json.data.humanReviewRequired).toBe(true);
    expect(json.data.suggestedMaterialCode).toBe("coffee_grounds");
  });
});
