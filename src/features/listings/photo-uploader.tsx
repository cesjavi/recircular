"use client";

import { useState, type ChangeEvent } from "react";
import { AlertBanner } from "@/components/ui/primitives";
import { requestJson } from "@/lib/client/api";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { LISTING_PHOTOS_BUCKET } from "@/lib/supabase/buckets";
import {
  ALLOWED_PHOTO_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_PHOTOS_PER_LISTING,
} from "@/lib/media/limits";

interface InitUploadResponse {
  data: { photoId: string; uploadPath: string; uploadToken: string };
}

async function uploadPhoto(listingId: string, file: File): Promise<string | null> {
  const mime = ALLOWED_PHOTO_MIME_TYPES.find((type) => type === file.type);
  if (!mime) return "Usá una imagen JPG, PNG o WebP.";
  if (file.size > MAX_IMAGE_BYTES) return "La imagen supera el límite de 10 MB.";

  const fallback = "No pudimos subir la fotografía.";
  const init = await requestJson<InitUploadResponse>(
    `/api/v1/listings/${listingId}/photos`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mime, bytes: file.size }),
    },
    fallback
  );
  if (!init.ok) return init.message;

  const { photoId, uploadPath, uploadToken } = init.body.data;
  try {
    const { error } = await createSupabaseBrowserClient()
      .storage.from(LISTING_PHOTOS_BUCKET)
      .uploadToSignedUrl(uploadPath, uploadToken, file, {
        contentType: mime,
      });
    if (error) return fallback;
  } catch {
    return fallback;
  }

  // El servidor elimina los metadatos y el original antes de habilitar la foto.
  const done = await requestJson(
    `/api/v1/listings/${listingId}/photos/${photoId}/complete`,
    { method: "POST" },
    "No pudimos procesar la fotografía."
  );
  return done.ok ? null : done.message;
}

export function PhotoUploader({ listingId }: { listingId: string }) {
  const [uploaded, setUploaded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    const problem = await uploadPhoto(listingId, file);
    if (problem) setError(problem);
    else setUploaded((n) => n + 1);
    input.value = "";
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      <label htmlFor="pub-photo" className="block text-sm font-medium">
        Fotos (opcional, hasta {MAX_PHOTOS_PER_LISTING})
      </label>
      <input
        id="pub-photo"
        type="file"
        accept={ALLOWED_PHOTO_MIME_TYPES.join(",")}
        disabled={busy || uploaded >= MAX_PHOTOS_PER_LISTING}
        onChange={(e) => void handleChange(e)}
        className="min-h-11 w-full text-sm"
      />
      <p role="status" className="text-xs text-[var(--color-ink-muted)]">
        {busy
          ? "Subiendo y quitando metadatos..."
          : `${uploaded} foto(s) subida(s). Se eliminan los metadatos EXIF antes de publicarlas.`}
      </p>
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
    </div>
  );
}
