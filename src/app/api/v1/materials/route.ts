import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { toMaterialDto } from "@/lib/http/listing-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import type { MaterialStream } from "@/types";

export const dynamic = "force-dynamic";

const ALLOWED_STREAMS = new Set<MaterialStream>(["organic", "dry", "reuse"]);

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);

  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El catálogo de materiales no está configurado en este entorno.",
      requestId
    );
  }

  const streamParam = request.nextUrl.searchParams.get("stream");
  if (streamParam && !ALLOWED_STREAMS.has(streamParam as MaterialStream)) {
    return jsonError(
      400,
      "INVALID_STREAM",
      "La corriente debe ser organic, dry o reuse.",
      requestId
    );
  }

  let query = ctx.supabase
    .from("materials")
    .select("id, code, stream, label, description, risk_level, enabled")
    .eq("enabled", true)
    .order("stream", { ascending: true })
    .order("label", { ascending: true });

  if (streamParam) {
    query = query.eq("stream", streamParam as MaterialStream);
  }

  const { data, error } = await query;
  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data: (data ?? []).map(toMaterialDto) }, requestId, 200);
}
