import sharp, { type Metadata, type OutputInfo } from "sharp";

import { MAX_IMAGE_BYTES } from "@/lib/media/limits";

export { MAX_IMAGE_BYTES }; // 10 MiB
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGE_DIMENSION = 8000;
export const MAX_OUTPUT_DIMENSION = 1600;

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

export class ImageSanitizationError extends Error {
  readonly code:
    | "EMPTY_FILE"
    | "FILE_TOO_LARGE"
    | "INVALID_IMAGE_MAGIC_BYTES"
    | "INVALID_IMAGE_DIMENSIONS"
    | "IMAGE_DECODE_FAILED"
    | "METADATA_NOT_STRIPPED";

  constructor(
    code: ImageSanitizationError["code"],
    message: string
  ) {
    super(message);
    this.name = "ImageSanitizationError";
    this.code = code;
  }
}

/**
 * Detecta el tipo real de imagen exclusivamente por magic bytes (nunca por extensión).
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): AllowedImageMime | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export interface SanitizedImageResult {
  buffer: Buffer;
  mime: "image/webp";
  bytes: number;
  width: number;
  height: number;
  detectedInputMime: AllowedImageMime;
}

/**
 * Valida magic bytes, tamaño y dimensiones, aplica rotación por orientación EXIF,
 * re-codifica a WebP eliminando TODOS los metadatos (EXIF, GPS, IPTC, XMP)
 * y verifica que el buffer resultante carece de metadatos embebidos.
 */
export async function sanitizeImageBuffer(
  rawBuffer: Buffer
): Promise<SanitizedImageResult> {
  if (rawBuffer.length === 0) {
    throw new ImageSanitizationError("EMPTY_FILE", "El archivo de imagen está vacío.");
  }

  if (rawBuffer.length > MAX_IMAGE_BYTES) {
    throw new ImageSanitizationError(
      "FILE_TOO_LARGE",
      "La imagen supera el límite máximo permitido de 10 MB."
    );
  }

  const detectedInputMime = detectImageMimeFromMagicBytes(rawBuffer);
  if (!detectedInputMime) {
    throw new ImageSanitizationError(
      "INVALID_IMAGE_MAGIC_BYTES",
      "El archivo no corresponde a una imagen JPEG, PNG o WebP válida."
    );
  }

  let inputMeta: Metadata;
  try {
    inputMeta = await sharp(rawBuffer, {
      limitInputPixels: MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION,
    }).metadata();
  } catch {
    throw new ImageSanitizationError(
      "IMAGE_DECODE_FAILED",
      "No se pudo decodificar la imagen subida."
    );
  }

  const inputWidth = inputMeta.width ?? 0;
  const inputHeight = inputMeta.height ?? 0;

  if (
    inputWidth < MIN_IMAGE_DIMENSION ||
    inputHeight < MIN_IMAGE_DIMENSION ||
    inputWidth > MAX_IMAGE_DIMENSION ||
    inputHeight > MAX_IMAGE_DIMENSION
  ) {
    throw new ImageSanitizationError(
      "INVALID_IMAGE_DIMENSIONS",
      "Las dimensiones de la imagen están fuera del rango permitido."
    );
  }

  let outputData: Buffer;
  let outputInfo: OutputInfo;
  try {
    // `.rotate()` respeta la orientación EXIF antes de re-codificar sin metadatos.
    const processed = await sharp(rawBuffer, {
      limitInputPixels: MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION,
    })
      .rotate()
      .resize({
        width: MAX_OUTPUT_DIMENSION,
        height: MAX_OUTPUT_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    outputData = processed.data;
    outputInfo = processed.info;
  } catch {
    throw new ImageSanitizationError(
      "IMAGE_DECODE_FAILED",
      "Falló la re-codificación segura de la imagen."
    );
  }

  // Verificación explícita post-re-codificación: cero EXIF/XMP/IPTC.
  const verifyMeta = await sharp(outputData).metadata();
  if (verifyMeta.exif || verifyMeta.xmp || verifyMeta.iptc) {
    throw new ImageSanitizationError(
      "METADATA_NOT_STRIPPED",
      "No se pudo garantizar la eliminación completa de metadatos."
    );
  }

  return {
    buffer: outputData,
    mime: "image/webp",
    bytes: outputData.length,
    width: outputInfo.width,
    height: outputInfo.height,
    detectedInputMime,
  };
}
