import type { NextRequest } from "next/server";
import { parseServerEnv } from "@/lib/env/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  aiTriageRequestSchema,
  MockAiTriageProvider,
  runSupervisedAiTriage,
  type AiTriageProvider,
} from "@/server/ai/triage-adapter";

export const dynamic = "force-dynamic";

function resolveAiProvider(providerName: "disabled" | "mock"): AiTriageProvider | null {
  if (providerName === "mock") {
    return new MockAiTriageProvider();
  }
  return null;
}

/**
 * POST /api/v1/ai/triage
 * Asistencia opcional de clasificación/alerta de contaminantes detrás de feature flag.
 * Garantías AC-22:
 *  - Exige feature flag activo + consentimiento explícito + sesión autenticada + rate limit persistente.
 *  - Solo acepta fotos saneadas sin EXIF (`sanitized/*.webp`, `moderation_status = 'ready'`).
 *  - Solo lectura: nunca modifica una publicación, nunca autoriza un material ni bloquea personas.
 *  - Si el proveedor falla o expira, responde degradación segura (`fallback_manual`).
 */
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

  const serverEnv = parseServerEnv();
  const provider = serverEnv.AI_ASSIST_ENABLED
    ? resolveAiProvider(serverEnv.AI_PROVIDER)
    : null;

  if (!provider) {
    return jsonError(
      503,
      "AI_ASSIST_DISABLED",
      "La asistencia opcional por IA está desactivada en este entorno. Continuá la carga manualmente.",
      requestId
    );
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "Servicio no configurado en este entorno. Continuá manualmente.",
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

  const parsed = aiTriageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Solicitud de asistencia IA inválida.",
      requestId
    );
  }

  // Rate limit persistente en PostgreSQL (acotado a usuario autenticado)
  const rlRes = await ctx.supabase.rpc("consume_rate_limit", {
    p_scope: "ai.triage",
    p_max_hits: 10,
    p_window_seconds: 60,
  });

  if (rlRes.error) {
    // Si falla el rate limiter, no romper el flujo manual
    return jsonOk(
      {
        data: {
          status: "fallback_manual",
          provider: provider.name,
          retentionPolicy: provider.retentionPolicy,
          autoApplied: false,
          autoAuthorized: false,
          userBlocked: false,
          humanReviewRequired: true,
          manualFallbackAvailable: true,
          abstained: true,
          uncertaintyLevel: "high",
          confidence: null,
          suggestedMaterialCode: null,
          contaminantWarnings: [],
          duplicateRisk: "none",
          rationaleEs:
            "Asistente temporalmente no disponible. Continuá la carga manualmente.",
          fallbackReasonCode: "RATE_LIMITER_UNAVAILABLE",
        },
      },
      requestId,
      200
    );
  }

  const rl = rlRes.data as { allowed?: boolean } | null;
  if (rl && rl.allowed === false) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Límite temporal de consultas al asistente IA alcanzado. Continuá manualmente.",
      requestId
    );
  }

  // Si se envió foto, verificar que corresponda a una foto saneada lista (sin EXIF)
  let verifiedPhotoBytes = parsed.data.photoBytes;
  if (parsed.data.sanitizedPhotoKey) {
    const { data: photoRow } = await ctx.supabase
      .from("listing_photos")
      .select("id, bytes, moderation_status")
      .eq("object_key", parsed.data.sanitizedPhotoKey)
      .maybeSingle();

    if (!photoRow || photoRow.moderation_status !== "ready") {
      return jsonError(
        422,
        "PHOTO_NOT_SANITIZED",
        "Solo se permite analizar fotos saneadas y verificadas sin metadatos EXIF.",
        requestId
      );
    }
    verifiedPhotoBytes = photoRow.bytes;
  }

  // Catálogo habilitado permitido (nunca sugerir materiales prohibidos o inactivos)
  const { data: matRows } = await ctx.supabase
    .from("materials")
    .select("code")
    .eq("enabled", true)
    .neq("risk_level", "prohibited");

  const allowedCodes = (matRows ?? []).map((m) => m.code);

  const decision = await runSupervisedAiTriage(
    provider,
    {
      ...parsed.data,
      photoBytes: verifiedPhotoBytes,
    },
    {
      timeoutMs: serverEnv.AI_TIMEOUT_MS,
      maxImageBytes: serverEnv.AI_MAX_IMAGE_BYTES,
      minConfidence: 0.7,
      allowedMaterialCodes: allowedCodes.length > 0 ? allowedCodes : undefined,
      requestId,
    }
  );

  return jsonOk({ data: decision }, requestId, 200);
}
