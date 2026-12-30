import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import {
  getRequestAuthContext,
  type RequestAuthContext,
} from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError } from "@/lib/http/responses";
import { uuidSchema } from "@/lib/validation/auth-orgs";

/**
 * Pasos comunes de los Route Handlers. Cada uno devuelve el valor validado o la
 * respuesta de error lista para retornar.
 */
type Guarded<T> = ({ ok: true } & T) | { ok: false; response: NextResponse };

export type AuthenticatedContext = RequestAuthContext & {
  user: NonNullable<RequestAuthContext["user"]>;
};

export function rejectCrossOrigin(
  request: NextRequest,
  requestId: string
): NextResponse | null {
  const csrf = verifyCsrfOrigin(request);
  return csrf.ok
    ? null
    : jsonError(
        403,
        "CSRF_ORIGIN_MISMATCH",
        csrf.reason ?? "Origen inválido.",
        requestId
      );
}

export function parseId(
  value: string,
  message: string,
  requestId: string
): Guarded<{ data: string }> {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, response: jsonError(400, "INVALID_ID", message, requestId) };
}

export async function requireUser(
  request: NextRequest,
  requestId: string,
  unavailableMessage: string,
  unavailableCode = "DATA_NOT_CONFIGURED"
): Promise<Guarded<{ ctx: AuthenticatedContext }>> {
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return {
      ok: false,
      response: jsonError(503, unavailableCode, unavailableMessage, requestId),
    };
  }
  if (!ctx.user) {
    return {
      ok: false,
      response: jsonError(
        401,
        "UNAUTHENTICATED",
        "Debés iniciar sesión.",
        requestId
      ),
    };
  }
  return { ok: true, ctx: ctx as AuthenticatedContext };
}

export async function parseJsonBody<Schema extends z.ZodType>(
  request: NextRequest,
  schema: Schema,
  fallbackMessage: string,
  requestId: string
): Promise<Guarded<{ data: z.output<Schema> }>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: jsonError(
        400,
        "INVALID_JSON",
        "El cuerpo debe ser JSON válido.",
        requestId
      ),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError(
        400,
        "INVALID_INPUT",
        parsed.error.issues[0]?.message ?? fallbackMessage,
        requestId
      ),
    };
  }
  return { ok: true, data: parsed.data };
}
