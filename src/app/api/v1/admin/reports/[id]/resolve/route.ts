import type { NextRequest } from "next/server";
import { z } from "zod";
import { isModeratorOrAdmin } from "@/lib/http/auth";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  parseId,
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

const resolveReportSchema = z
  .object({
    status: z.enum(["reviewing", "resolved", "dismissed"]),
    resolutionNotes: z
      .string()
      .trim()
      .min(5, "Indicá un motivo de resolución (mínimo 5 caracteres).")
      .max(1000),
    hideListing: z.boolean().default(false),
  })
  .strict();

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const { id } = await params;
  const parsedId = parseId(id, "Identificador de reporte inválido.", requestId);
  if (!parsedId.ok) return parsedId.response;

  const auth = await requireUser(
    request,
    requestId,
    "Servicio no configurado."
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;
  if (!isModeratorOrAdmin(ctx)) {
    return jsonError(
      403,
      "MODERATION_FORBIDDEN",
      "Solo moderadores o administradores pueden resolver reportes.",
      requestId
    );
  }

  const parsed = await parseJsonBody(
    request,
    resolveReportSchema,
    "Datos inválidos para resolver el reporte.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

  const { data, error } = await ctx.supabase.rpc("moderate_abuse_report", {
    p_report_id: parsedId.data,
    p_status: parsed.data.status,
    p_resolution_notes: parsed.data.resolutionNotes,
    p_hide_listing: parsed.data.hideListing,
  });

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }

  return jsonOk({ data }, requestId, 200);
}
