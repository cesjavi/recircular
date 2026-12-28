import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import {
  ImageSanitizationError,
  sanitizeImageBuffer,
} from "@/lib/media/sanitize-image";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createSupabaseStorageAdminClient,
  LISTING_PHOTOS_BUCKET,
} from "@/lib/supabase/storage-admin";
import { uuidSchema } from "@/lib/validation/auth-orgs";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; photoId: string }>;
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

  const { id, photoId } = await params;
  const parsedListingId = uuidSchema.safeParse(id);
  const parsedPhotoId = uuidSchema.safeParse(photoId);
  if (!parsedListingId.success || !parsedPhotoId.success) {
    return jsonError(400, "INVALID_ID", "Identificador inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(503, "DATA_NOT_CONFIGURED", "Servicio no configurado.", requestId);
  }
  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  const { data: photo, error: photoErr } = await ctx.supabase
    .from("listing_photos")
    .select("id, listing_id, uploaded_by, object_key, raw_object_key, moderation_status")
    .eq("id", parsedPhotoId.data)
    .eq("listing_id", parsedListingId.data)
    .maybeSingle();

  if (photoErr) {
    return jsonFromDatabaseError(photoErr, requestId);
  }
  if (!photo) {
    return jsonError(404, "NOT_FOUND", "Fotografía no encontrada.", requestId);
  }
  if (photo.uploaded_by !== ctx.user.id) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Solo quien inició la carga puede completar el saneamiento de esta fotografía.",
      requestId
    );
  }

  if (photo.moderation_status === "ready") {
    return jsonOk(
      {
        data: {
          photoId: photo.id,
          moderationStatus: "ready",
        },
      },
      requestId,
      200
    );
  }

  if (photo.moderation_status !== "pending_sanitization" || !photo.raw_object_key) {
    return jsonError(
      422,
      "PHOTO_NOT_PENDING",
      "La fotografía no se encuentra pendiente de saneamiento.",
      requestId
    );
  }

  // Si el cliente administrativo de saneamiento no está disponible en este entorno,
  // dejar la foto en `pending_sanitization` SIN exponerla públicamente (regla P04).
  const storageAdmin = createSupabaseStorageAdminClient();
  if (!storageAdmin) {
    return jsonError(
      503,
      "SANITIZER_UNAVAILABLE",
      "El servicio de saneamiento de imágenes no está disponible; la foto permanece pendiente y oculta al público.",
      requestId
    );
  }

  const { data: rawBlob, error: downloadErr } = await storageAdmin.storage
    .from(LISTING_PHOTOS_BUCKET)
    .download(photo.raw_object_key);

  if (downloadErr || !rawBlob) {
    return jsonError(
      422,
      "RAW_UPLOAD_NOT_FOUND",
      "No se encontró el archivo subido. Volvé a cargar la fotografía.",
      requestId
    );
  }

  const rawBuffer = Buffer.from(await rawBlob.arrayBuffer());

  let sanitized;
  try {
    sanitized = await sanitizeImageBuffer(rawBuffer);
  } catch (err) {
    // Borrar el archivo crudo inválido y marcar como rechazado antes de responder.
    await storageAdmin.storage
      .from(LISTING_PHOTOS_BUCKET)
      .remove([photo.raw_object_key]);

    await storageAdmin
      .from("listing_photos")
      .update({
        moderation_status: "rejected",
        raw_object_key: null,
      })
      .eq("id", photo.id);

    const code =
      err instanceof ImageSanitizationError ? err.code : "IMAGE_INVALID";
    const message =
      err instanceof ImageSanitizationError
        ? err.message
        : "El archivo subido no es una imagen válida.";

    return jsonError(422, code, message, requestId);
  }

  // Subir versión saneada (WebP sin EXIF) a `sanitized/...`
  const { error: uploadSanitizedErr } = await storageAdmin.storage
    .from(LISTING_PHOTOS_BUCKET)
    .upload(photo.object_key, sanitized.buffer, {
      contentType: sanitized.mime,
      upsert: true,
    });

  if (uploadSanitizedErr) {
    return jsonError(
      500,
      "SANITIZED_UPLOAD_FAILED",
      "No pudimos guardar la versión saneada; la foto permanece oculta.",
      requestId
    );
  }

  // Borrar SIEMPRE el archivo crudo ANTES de habilitar la foto como `ready`.
  const { error: removeRawErr } = await storageAdmin.storage
    .from(LISTING_PHOTOS_BUCKET)
    .remove([photo.raw_object_key]);

  if (removeRawErr) {
    return jsonError(
      500,
      "RAW_CLEANUP_FAILED",
      "No se pudo eliminar el archivo original; la foto permanece pendiente y oculta.",
      requestId
    );
  }

  const { error: updateErr } = await storageAdmin
    .from("listing_photos")
    .update({
      mime: sanitized.mime,
      bytes: sanitized.bytes,
      width: sanitized.width,
      height: sanitized.height,
      raw_object_key: null,
      moderation_status: "ready",
    })
    .eq("id", photo.id);

  if (updateErr) {
    return jsonFromDatabaseError(updateErr, requestId);
  }

  return jsonOk(
    {
      data: {
        photoId: photo.id,
        moderationStatus: "ready",
        mime: sanitized.mime,
        bytes: sanitized.bytes,
        width: sanitized.width,
        height: sanitized.height,
      },
    },
    requestId,
    200
  );
}
