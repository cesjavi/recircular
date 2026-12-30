import type { NextRequest } from "next/server";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { cancelListingSchema } from "@/lib/validation/listings";
import { parseId, rejectCrossOrigin, requireUser } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de publicación inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let reason: string | undefined;
  const rawBody = await request.text();
  if (rawBody.trim() !== "") {
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
    }
    const parsed = cancelListingSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        400,
        "INVALID_INPUT",
        parsed.error.issues[0]?.message ?? "Motivo de cancelación inválido.",
        requestId
      );
    }
    reason = parsed.data.reason;
  }

  const { data, error } = await ctx.supabase.rpc("cancel_listing", {
    p_listing_id: parsedId.data,
    p_reason: reason,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    {
      data: {
        id: data.id,
        status: data.status,
      },
    },
    requestId,
    200
  );
}
