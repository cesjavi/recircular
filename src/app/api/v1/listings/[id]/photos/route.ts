import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { LISTING_PHOTOS_BUCKET } from "@/lib/supabase/storage-admin";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { initPhotoUploadSchema } from "@/lib/validation/listings";

export const dynamic = "force-dynamic";

const MAX_PHOTOS_PER_LISTING = 5;

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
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

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de publicación inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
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

  const parsed = initPhotoUploadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Metadatos de imagen inválidos.",
      requestId
    );
  }

  // Verificar autoría y estado editable antes de emitir URL de carga privada
  const { data: listing, error: listErr } = await ctx.supabase
    .from("listings")
    .select("id, author_id, status")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (listErr) {
    return jsonFromDatabaseError(listErr, requestId);
  }
  if (!listing) {
    return jsonError(404, "NOT_FOUND", "Publicación no encontrada.", requestId);
  }
  if (listing.author_id !== ctx.user.id) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo el autor de la publicación puede adjuntar fotografías.",
      requestId
    );
  }
  if (listing.status !== "draft" && listing.status !== "published") {
    return jsonError(
      422,
      "LISTING_NOT_EDITABLE",
      "No se pueden subir fotos en el estado actual de la publicación.",
      requestId
    );
  }

  const { count: existingCount, error: countErr } = await ctx.supabase
    .from("listing_photos")
    .select("id", { count: "exact", head: true })
    .eq("listing_id", parsedId.data)
    .in("moderation_status", ["pending_sanitization", "ready"]);

  if (countErr) {
    return jsonFromDatabaseError(countErr, requestId);
  }
  if ((existingCount ?? 0) >= MAX_PHOTOS_PER_LISTING) {
    return jsonError(
      422,
      "MAX_PHOTOS_EXCEEDED",
      `Cada publicación admite hasta ${MAX_PHOTOS_PER_LISTING} fotografías.`,
      requestId
    );
  }

  const photoId = randomUUID();
  const rawObjectKey = `raw/${ctx.user.id}/${parsedId.data}/${photoId}`;
  const sanitizedObjectKey = `sanitized/${parsedId.data}/${photoId}.webp`;

  const { error: insertErr } = await ctx.supabase.from("listing_photos").insert({
    id: photoId,
    listing_id: parsedId.data,
    uploaded_by: ctx.user.id,
    object_key: sanitizedObjectKey,
    raw_object_key: rawObjectKey,
    mime: parsed.data.mime,
    bytes: parsed.data.bytes,
    moderation_status: "pending_sanitization",
  });

  if (insertErr) {
    return jsonFromDatabaseError(insertErr, requestId);
  }

  // Emite URL firmada acotada al objeto `raw/...` (nunca se loguea ni expone a terceros).
  const { data: uploadData, error: uploadErr } = await ctx.supabase.storage
    .from(LISTING_PHOTOS_BUCKET)
    .createSignedUploadUrl(rawObjectKey);

  if (uploadErr || !uploadData) {
    return jsonError(
      500,
      "STORAGE_UPLOAD_INIT_FAILED",
      "No pudimos inicializar la carga segura de la fotografía.",
      requestId
    );
  }

  return jsonOk(
    {
      data: {
        photoId,
        moderationStatus: "pending_sanitization",
        uploadUrl: uploadData.signedUrl,
        uploadToken: uploadData.token,
        uploadPath: rawObjectKey,
      },
    },
    requestId,
    201
  );
}
