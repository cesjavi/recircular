import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { updateMeSchema, type MeDto } from "@/lib/validation/auth-orgs";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const ctx = await getRequestAuthContext(request);

  if (!ctx) {
    return jsonError(
      503,
      "AUTH_NOT_CONFIGURED",
      "El servicio de autenticación no está configurado en este entorno.",
      requestId
    );
  }

  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const [profileRes, prefsRes] = await Promise.all([
    ctx.supabase
      .from("profiles")
      .select("id, display_name, status")
      .eq("id", ctx.user.id)
      .maybeSingle(),
    ctx.supabase
      .from("profile_preferences")
      .select("email_notifications_opt_in, preferred_timezone")
      .eq("user_id", ctx.user.id)
      .maybeSingle(),
  ]);

  if (profileRes.error) {
    return jsonFromDatabaseError(profileRes.error, requestId);
  }
  if (prefsRes.error) {
    return jsonFromDatabaseError(prefsRes.error, requestId);
  }

  const dto: MeDto = {
    id: ctx.user.id,
    email: ctx.user.email,
    displayName: profileRes.data?.display_name ?? "Usuario ReCircular",
    status: profileRes.data?.status ?? "active",
    preferences: {
      emailNotificationsOptIn: prefsRes.data?.email_notifications_opt_in ?? false,
      preferredTimezone:
        prefsRes.data?.preferred_timezone ?? "America/Argentina/Buenos_Aires",
    },
    platformRoles: ctx.platformRoles,
    memberships: ctx.memberships,
  };

  return jsonOk({ data: dto }, requestId, 200);
}

export async function PATCH(request: NextRequest) {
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
      "AUTH_NOT_CONFIGURED",
      "El servicio de autenticación no está configurado en este entorno.",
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

  const parsed = updateMeSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos de perfil inválidos.",
      requestId
    );
  }

  const input = parsed.data;

  if (input.displayName !== undefined) {
    const { error } = await ctx.supabase
      .from("profiles")
      .upsert(
        { id: ctx.user.id, display_name: input.displayName, status: "active" },
        { onConflict: "id" }
      );
    if (error) {
      return jsonFromDatabaseError(error, requestId);
    }
  }

  if (
    input.emailNotificationsOptIn !== undefined ||
    input.preferredTimezone !== undefined
  ) {
    const { error } = await ctx.supabase.from("profile_preferences").upsert(
      {
        user_id: ctx.user.id,
        ...(input.emailNotificationsOptIn !== undefined
          ? { email_notifications_opt_in: input.emailNotificationsOptIn }
          : {}),
        ...(input.preferredTimezone !== undefined
          ? { preferred_timezone: input.preferredTimezone }
          : {}),
      },
      { onConflict: "user_id" }
    );
    if (error) {
      return jsonFromDatabaseError(error, requestId);
    }
  }

  return GET(request);
}
