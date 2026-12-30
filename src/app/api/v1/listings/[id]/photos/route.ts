import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { MAX_PHOTOS_PER_LISTING } from "@/lib/media/limits";
import { LISTING_PHOTOS_BUCKET } from "@/lib/supabase/storage-admin";
import { initPhotoUploadSchema } from "@/lib/validation/listings";
import {
  parseId,
  parseJsonBody,
  rejectCrossOrigin,
  requireUser,
} from "@/lib/http/guards";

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

  const parsed = await parseJsonBody(
    request,
    initPhotoUploadSchema,
    "Metadatos de imagen inválidos.",
    requestId
  );
  if (!parsed.ok) return parsed.response;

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
