import type { NextRequest } from "next/server";
import { z } from "zod";
import { searchCabaAddress } from "@/lib/geo/georef";
import { jsonError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { rejectCrossOrigin, requireUser } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({ address: z.string().trim().min(4).max(240) })
  .strict();

/** POST para que la dirección privada no quede en URLs ni logs de acceso. */
export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const auth = await requireUser(
    request,
    requestId,
    "La búsqueda de direcciones no está configurada en este entorno."
  );
  if (!auth.ok) return auth.response;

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
