// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as resolveReport } from "./admin/reports/[id]/resolve/route";
import { GET as listReports } from "./admin/reports/route";
import { POST as dispatchJobs } from "./jobs/dispatch/route";
import { GET as listNotifications } from "./notifications/route";

const mockGetRequestAuthContext = vi.fn();

vi.mock("@/lib/http/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/http/auth")>(
    "@/lib/http/auth"
  );
  return {
    ...actual,
    getRequestAuthContext: (...args: unknown[]) =>
      mockGetRequestAuthContext(...args),
  };
});

const REPORT_ID = "55555555-0000-4000-8000-000000000199";
const originalCronSecret = process.env.CRON_SECRET;

describe("Cron protegido, notificaciones y moderación admin (P10 / AC-15, AC-16, AC-18)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
  });

  it("POST /api/v1/jobs/dispatch rechaza con 503 sin CRON_SECRET y 401 con credencial ausente o inválida", async () => {
    delete process.env.CRON_SECRET;
    const unconfigured = await dispatchJobs(
      new NextRequest("http://localhost:3000/api/v1/jobs/dispatch", {
        method: "POST",
      })
    );
    expect(unconfigured.status).toBe(503);

    process.env.CRON_SECRET = "super-secret-cron-token-1234";
    const missingAuth = await dispatchJobs(
      new NextRequest("http://localhost:3000/api/v1/jobs/dispatch", {
        method: "POST",
      })
    );
    expect(missingAuth.status).toBe(401);

    const wrongAuth = await dispatchJobs(
      new NextRequest("http://localhost:3000/api/v1/jobs/dispatch", {
        method: "POST",
        headers: { authorization: "Bearer wrong-secret-token" },
      })
    );
    expect(wrongAuth.status).toBe(401);
  });

  it("GET /api/v1/admin/reports y POST /resolve bloquean a usuarios sin rol de moderación (AC-16)", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111101" },
      platformRoles: [],
      memberships: [],
      supabase: { rpc: vi.fn() },
    });

    const getRes = await listReports(
      new NextRequest("http://localhost:3000/api/v1/admin/reports")
    );
    expect(getRes.status).toBe(403);

    const postRes = await resolveReport(
      new NextRequest(
        `http://localhost:3000/api/v1/admin/reports/${REPORT_ID}/resolve`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            status: "resolved",
            resolutionNotes: "Intento no autorizado",
            hideListing: true,
          }),
        }
      ),
      { params: Promise.resolve({ id: REPORT_ID }) }
    );
    expect(postRes.status).toBe(403);
  });

  it("moderador resuelve reporte y oculta publicación con auditoría (200)", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        report: { id: REPORT_ID, status: "resolved" },
        listingStatus: "hidden",
        listingHiddenNow: true,
      },
      error: null,
    });

    mockGetRequestAuthContext.mockResolvedValue({
      user: { id: "11111111-1111-4111-8111-111111111107" },
      platformRoles: ["moderator"],
      memberships: [],
      supabase: { rpc },
    });

    const res = await resolveReport(
      new NextRequest(
        `http://localhost:3000/api/v1/admin/reports/${REPORT_ID}/resolve`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            status: "resolved",
            resolutionNotes: "Contaminación confirmada; publicación ocultada.",
            hideListing: true,
          }),
        }
      ),
      { params: Promise.resolve({ id: REPORT_ID }) }
    );
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("moderate_abuse_report", {
      p_report_id: REPORT_ID,
      p_status: "resolved",
      p_resolution_notes: "Contaminación confirmada; publicación ocultada.",
      p_hide_listing: true,
    });
  });

  it("GET /api/v1/notifications exige sesión autenticada", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      user: null,
      platformRoles: [],
      memberships: [],
      supabase: {},
    });

    const res = await listNotifications(
      new NextRequest("http://localhost:3000/api/v1/notifications")
    );
    expect(res.status).toBe(401);
  });
});
