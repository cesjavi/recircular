import type { NextRequest } from "next/server";
import { jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { updateMeSchema, type MeDto } from "@/lib/validation/auth-orgs";
import {
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const auth = await requireUser(
    request,
    requestId,
    "El servicio de autenticación no está configurado en este entorno.",
    "AUTH_NOT_CONFIGURED"
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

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

  const blocked = rejectCrossOrigin(request, requestId);
  if (blocked) return blocked;

  const auth = await requireUser(
    request,
    requestId,
    "El servicio de autenticación no está configurado en este entorno.",
    "AUTH_NOT_CONFIGURED"
  );
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const parsed = await parseJsonBody(
    request,
    updateMeSchema,
    "Datos de perfil inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
