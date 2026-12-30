import type { NextRequest } from "next/server";
import { z } from "zod";
import { searchCabaAddress } from "@/lib/geo/georef";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({ address: z.string().trim().min(4).max(240) })
  .strict();

/** POST para que la dirección privada no quede en URLs ni logs de acceso. */
export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "La búsqueda de direcciones no está configurada en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      "Escribí una dirección de entre 4 y 240 caracteres.",
      requestId
    );
  }

  try {
    const candidates = await searchCabaAddress(parsed.data.address);
    return jsonOk({ data: candidates }, requestId, 200);
  } catch {
    return jsonError(
      503,
      "GEOCODER_UNAVAILABLE",
      "No pudimos buscar la dirección. Marcá el punto en el mapa.",
      requestId
    );
  }
}
