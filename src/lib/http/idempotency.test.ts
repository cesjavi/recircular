import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  computeIdempotencyPayloadHash,
  extractIdempotencyKey,
} from "./idempotency";

describe("Idempotency-Key helper (P08 / AC-10)", () => {
  it("rechaza falta de cabecera o caracteres inseguros", () => {
    const missing = extractIdempotencyKey(
      new NextRequest("http://localhost:3000/api/v1/pickup-requests", {
        method: "POST",
      })
    );
    expect(missing.ok).toBe(false);

    const shortKey = extractIdempotencyKey(
      new NextRequest("http://localhost:3000/api/v1/pickup-requests", {
        method: "POST",
        headers: { "Idempotency-Key": "short" },
      })
    );
    expect(shortKey.ok).toBe(false);

    const valid = extractIdempotencyKey(
      new NextRequest("http://localhost:3000/api/v1/pickup-requests", {
        method: "POST",
        headers: { "Idempotency-Key": "accept-req-2026-0001" },
      })
    );
    expect(valid).toEqual({ ok: true, key: "accept-req-2026-0001" });
  });

  it("produce el mismo hash SHA-256 independientemente del orden de propiedades y distinto si cambia un valor", () => {
    const h1 = computeIdempotencyPayloadHash({ a: 1, b: { y: 2, x: 3 } });
    const h2 = computeIdempotencyPayloadHash({ b: { x: 3, y: 2 }, a: 1 });
    const h3 = computeIdempotencyPayloadHash({ a: 2, b: { x: 3, y: 2 } });

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
