import type { NextRequest } from "next/server";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { cancelPickupRequestSchema } from "@/lib/validation/pickups";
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
  const parsedId = parseId(id, "Identificador de solicitud inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let body: unknown = {};
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
    }
  }

  const parsed = cancelPickupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase.rpc("cancel_pickup_request", {
    p_request_id: parsedId.data,
    p_reason: parsed.data.reason ?? undefined,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk(
    {
      data: {
        id: data.id,
        status: data.status,
        rejectionReason: data.rejection_reason,
      },
    },
    requestId,
    200
  );
}
