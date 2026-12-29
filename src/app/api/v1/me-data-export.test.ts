// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", () => ({
  getRequestAuthContext: (...args: unknown[]) =>
    mockGetRequestAuthContext(...args),
}));

import { GET as exportMyData } from "@/app/api/v1/me/data-export/route";

describe("GET /api/v1/me/data-export (derechos del usuario P16)", () => {
  beforeEach(() => {
    mockGetRequestAuthContext.mockReset();
  });

  it("rechaza acceso anónimo con 401", async () => {
    mockGetRequestAuthContext.mockResolvedValue({ user: null });
    const res = await exportMyData(
      new NextRequest("http://localhost:3000/api/v1/me/data-export")
    );
    expect(res.status).toBe(401);
  });

  it("devuelve solo los datos propios del usuario con política de retención y Cache-Control no-store", async () => {
    const uid = "11111111-1111-4111-8111-111111111111";
    const maybeSingle = vi.fn().mockResolvedValue({ data: { id: uid, display_name: "Vecino Test" } });
    const limit = vi.fn().mockResolvedValue({ data: [] });
    const order = vi.fn().mockReturnValue({ limit });
    const eq = vi.fn().mockReturnValue({ maybeSingle, order });
    const select = vi.fn().mockReturnValue({ eq });

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: uid, email: "vecino@example.test" },
      platformRoles: [],
      memberships: [],
      supabase: { from: vi.fn().mockReturnValue({ select }) },
    });

    const res = await exportMyData(
      new NextRequest("http://localhost:3000/api/v1/me/data-export")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");

    const body = (await res.json()) as {
      data: {
        subjectUserId: string;
        retentionAndRightsPolicy: { rawPhotos: string; auditAndReceptions: string };
      };
    };
    expect(body.data.subjectUserId).toBe(uid);
    expect(body.data.retentionAndRightsPolicy.rawPhotos).toContain("EXIF");
    expect(body.data.retentionAndRightsPolicy.auditAndReceptions).toContain(
      "anonimiza"
    );
  });
});
