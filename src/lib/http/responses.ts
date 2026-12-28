import { NextResponse } from "next/server";
import { createApiError } from "@/lib/observability/request-id";

export function jsonOk<T>(
  data: T,
  requestId: string,
  status: 200 | 201 = 200
): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Request-Id": requestId,
    },
  });
}

export function jsonError(
  status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503,
  code: string,
  message: string,
  requestId: string
): NextResponse {
  return NextResponse.json(createApiError(code, message, requestId), {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Request-Id": requestId,
    },
  });
}

interface PostgresLikeError {
  code?: string | null;
  message?: string | null;
}

/**
 * Traduce códigos PostgreSQL/PostgREST a respuestas HTTP seguras sin filtrar
 * detalles SQL internos ni PII.
 */
export function jsonFromDatabaseError(
  error: PostgresLikeError,
  requestId: string
): NextResponse {
  switch (error.code) {
    case "42501":
      return jsonError(
        403,
        "FORBIDDEN",
        "No tenés permisos suficientes para realizar esta operación.",
        requestId
      );
    case "P0002":
    case "PGRST116":
      return jsonError(404, "NOT_FOUND", "Recurso no encontrado o no visible.", requestId);
    case "23505":
      return jsonError(
        409,
        "CONFLICT",
        "Conflicto con un registro existente.",
        requestId
      );
    case "22023":
    case "23514":
    case "23503":
      return jsonError(
        422,
        "DOMAIN_RULE_VIOLATION",
        "La operación incumple una regla de negocio o restricción de datos.",
        requestId
      );
    case "22P02":
      return jsonError(
        400,
        "INVALID_INPUT",
        "Uno o más identificadores tienen formato inválido.",
        requestId
      );
    default:
      return jsonError(
        500,
        "INTERNAL_ERROR",
        "No pudimos completar la solicitud en este momento.",
        requestId
      );
  }
}
