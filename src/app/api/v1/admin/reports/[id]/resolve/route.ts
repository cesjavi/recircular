import type { NextRequest } from "next/server";
import { z } from "zod";
import { getRequestAuthContext, isModeratorOrAdmin } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";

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

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", csrf.reason ?? "Origen inválido.", requestId);
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de reporte inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }
  if (!isModeratorOrAdmin(ctx)) {
    return jsonError(
      403,
      "MODERATION_FORBIDDEN",
      "Solo moderadores o administradores pueden resolver reportes.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = resolveReportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos para resolver el reporte.",
      requestId
    );
  }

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
