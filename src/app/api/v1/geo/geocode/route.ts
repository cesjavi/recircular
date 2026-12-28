import type { NextRequest } from "next/server";
import { getGeocoderAdapter } from "@/lib/geo/geocoder";
import { jsonError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();

  if (q.length > 80) {
    return jsonError(
      400,
      "QUERY_TOO_LONG",
      "La búsqueda de zona no puede superar 80 caracteres.",
      requestId
    );
  }

  const adapter = getGeocoderAdapter();
  const candidates = await adapter.search(q, 8);

  return jsonOk({ data: candidates }, requestId, 200);
}
