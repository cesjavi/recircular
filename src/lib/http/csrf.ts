import type { NextRequest } from "next/server";
import { parsePublicEnv } from "@/lib/env/public";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface CsrfCheckResult {
  ok: boolean;
  reason?: string;
}

export function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim());
  return match?.[1] ?? null;
}

function normalizeOrigin(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Verifica protección CSRF (`Origin` / `Referer`) para mutaciones autenticadas por cookie.
 * Las solicitudes con `Authorization: Bearer` explícito no dependen de cookies del navegador.
 */
export function verifyCsrfOrigin(
  request: NextRequest,
  configuredAppUrl?: string
): CsrfCheckResult {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return { ok: true };
  }

  // Si la autenticación es vía Bearer sin cookie de sesión, no aplica CSRF de cookie.
  if (extractBearerToken(request)) {
    return { ok: true };
  }

  const allowedOrigins = new Set<string>();
  const requestOrigin = normalizeOrigin(request.url);
  if (requestOrigin) {
    allowedOrigins.add(requestOrigin);
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") ?? "https";
  if (forwardedHost) {
    const forwardedOrigin = normalizeOrigin(`${forwardedProto}://${forwardedHost}`);
    if (forwardedOrigin) {
      allowedOrigins.add(forwardedOrigin);
    }
  }

  const hostHeader = request.headers.get("host");
  if (hostHeader) {
    const proto = request.nextUrl.protocol.replace(/:$/, "") || "http";
    const hostOrigin = normalizeOrigin(`${proto}://${hostHeader}`);
    if (hostOrigin) {
      allowedOrigins.add(hostOrigin);
    }
  }

  const appUrl = configuredAppUrl ?? parsePublicEnv().NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    const envOrigin = normalizeOrigin(appUrl);
    if (envOrigin) {
      allowedOrigins.add(envOrigin);
    }
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    const normalized = normalizeOrigin(originHeader);
    if (normalized && allowedOrigins.has(normalized)) {
      return { ok: true };
    }
    return { ok: false, reason: "El encabezado Origin no coincide con el origen permitido." };
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    const normalized = normalizeOrigin(refererHeader);
    if (normalized && allowedOrigins.has(normalized)) {
      return { ok: true };
    }
    return { ok: false, reason: "El encabezado Referer no coincide con el origen permitido." };
  }

  return {
    ok: false,
    reason: "Falta encabezado Origin o Referer en una mutación autenticada por cookie.",
  };
}

/**
 * Sanitiza rutas de redirección interna tras login/callback para evitar Open Redirect.
 */
export function safeRedirectPath(rawPath: string | null | undefined, fallback = "/perfil"): string {
  if (!rawPath) return fallback;
  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("://") ||
    /[\r\n]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}
