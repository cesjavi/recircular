import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { jsonError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/me/data-export
 * Derecho de acceso y portabilidad de datos personales propios (Fase 6 / P16).
 * Devuelve únicamente datos del usuario autenticado (`ctx.user.id`), sin PII de
 * terceros y con política explícita de retención y anonimización.
 */
export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de cuenta no está configurado en este entorno.",
      requestId
    );
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const [profileRes, prefsRes, listingsRes, notifRes] = await Promise.all([
    ctx.supabase
      .from("profiles")
      .select("id, display_name, status, created_at, updated_at")
      .eq("id", ctx.user.id)
      .maybeSingle(),
    ctx.supabase
      .from("profile_preferences")
      .select("email_notifications_opt_in, preferred_timezone, updated_at")
      .eq("user_id", ctx.user.id)
      .maybeSingle(),
    ctx.supabase
      .from("listings")
      .select("id, title, status, estimated_kg, source_type, created_at, expires_at")
      .eq("author_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    ctx.supabase
      .from("notifications")
      .select("id, type, title, read_at, created_at")
      .eq("user_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  return jsonOk(
    {
      data: {
        exportedAt: new Date().toISOString(),
        subjectUserId: ctx.user.id,
        email: ctx.user.email,
        profile: profileRes.data ?? null,
        preferences: prefsRes.data ?? null,
        platformRoles: ctx.platformRoles,
        memberships: ctx.memberships,
        ownListingsSummary: listingsRes.data ?? [],
        recentNotifications: notifRes.data ?? [],
        retentionAndRightsPolicy: {
          rawPhotos: "Eliminadas inmediatamente tras saneamiento EXIF y conversión a WebP.",
          privateAddresses:
            "Aisladas en tablas privadas bajo RLS; visibles únicamente a intervinientes autorizados durante la ventana operativa.",
          auditAndReceptions:
            "Registros append-only de trazabilidad ambiental; ante solicitud de baja se anonimiza identidad preservando saldos de masa sin PII.",
        },
      },
    },
    requestId,
    200
  );
}
