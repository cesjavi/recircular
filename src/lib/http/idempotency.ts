import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

export type IdempotencyExtractResult =
  | { ok: true; key: string }
  | { ok: false; code: string; message: string };

/**
 * Extrae y valida la cabecera obligatoria Idempotency-Key para mutaciones críticas.
 */
export function extractIdempotencyKey(
  request: NextRequest
): IdempotencyExtractResult {
  const raw = request.headers.get("idempotency-key")?.trim();
  if (!raw) {
    return {
      ok: false,
      code: "MISSING_IDEMPOTENCY_KEY",
      message:
        "La cabecera Idempotency-Key es obligatoria para esta operación crítica.",
    };
  }
  if (!IDEMPOTENCY_KEY_REGEX.test(raw)) {
    return {
      ok: false,
      code: "INVALID_IDEMPOTENCY_KEY",
      message:
        "Idempotency-Key debe tener entre 8 y 128 caracteres seguros (letras, números, ., _, :, -).",
    };
  }
  return { ok: true, key: raw };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const v = obj[key];
      if (v !== undefined) {
        sorted[key] = canonicalize(v);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Calcula un hash SHA-256 determinista del payload canónico para detectar
 * reutilización de Idempotency-Key con un cuerpo diferente (409 Conflict).
 */
export function computeIdempotencyPayloadHash(payload: unknown): string {
  const canonicalJson = JSON.stringify(canonicalize(payload));
  return createHash("sha256").update(canonicalJson, "utf8").digest("hex");
}
