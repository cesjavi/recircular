/** Límites de fotos compartidos entre servidor y navegador (sin `sharp`). */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const MAX_PHOTOS_PER_LISTING = 5;
