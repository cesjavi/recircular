// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/healthz", () => {
  it("devuelve 200 ok sin exponer secretos ni detalles internos", async () => {
    const request = new NextRequest("http://localhost:3000/api/healthz", {
      headers: { "x-request-id": "req_smoke_12345" },
    });

    const response = GET(request);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-request-id")).toBe("req_smoke_12345");
    expect(body).toMatchObject({
      status: "ok",
      service: "recircular",
      requestId: "req_smoke_12345",
    });
    expect(typeof body.timestamp).toBe("string");
    expect(Object.keys(body).sort()).toEqual([
      "requestId",
      "service",
      "status",
      "timestamp",
    ]);
  });

  it("descarta un x-request-id malformado y genera un UUID seguro", async () => {
    const request = new NextRequest("http://localhost:3000/api/healthz", {
      headers: { "x-request-id": "<script>alert(1)</script>" },
    });

    const response = GET(request);
    const body = (await response.json()) as { requestId: string };

    expect(body.requestId).not.toContain("<script>");
    expect(body.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });
});
