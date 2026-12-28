// @vitest-environment node
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  detectImageMimeFromMagicBytes,
  ImageSanitizationError,
  MAX_IMAGE_BYTES,
  sanitizeImageBuffer,
} from "./sanitize-image";

describe("sanitizeImageBuffer (magic bytes, orientación EXIF y limpieza de metadatos)", () => {
  it("elimina todos los metadatos EXIF y respeta orientación al re-codificar JPEG a WebP", async () => {
    // Crear JPEG real 80x40 con EXIF (cámara + orientación 6 = rotación 90° -> salida 40x80)
    const rawWithExif = await sharp({
      create: {
        width: 80,
        height: 40,
        channels: 3,
        background: { r: 45, g: 106, b: 79 },
      },
    })
      .jpeg({ quality: 90 })
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: {
            Make: "TestCamera",
            Model: "SecretDevice",
          },
        },
      })
      .toBuffer();

    const beforeMeta = await sharp(rawWithExif).metadata();
    expect(beforeMeta.exif).toBeDefined();
    expect(beforeMeta.orientation).toBe(6);

    const result = await sanitizeImageBuffer(rawWithExif);
    expect(result.detectedInputMime).toBe("image/jpeg");
    expect(result.mime).toBe("image/webp");
    // Orientación 6 rota 80x40 -> 40x80
    expect(result.width).toBe(40);
    expect(result.height).toBe(80);

    const afterMeta = await sharp(result.buffer).metadata();
    expect(afterMeta.exif).toBeUndefined();
    expect(afterMeta.xmp).toBeUndefined();
    expect(afterMeta.iptc).toBeUndefined();
  });

  it("rechaza archivo falsificado por extensión (HTML/PDF camuflado)", async () => {
    const fakeHtml = Buffer.from("<!DOCTYPE html><script>alert(1)</script>");
    expect(detectImageMimeFromMagicBytes(fakeHtml)).toBeNull();
    await expect(sanitizeImageBuffer(fakeHtml)).rejects.toMatchObject({
      code: "INVALID_IMAGE_MAGIC_BYTES",
    });

    const fakePdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>");
    await expect(sanitizeImageBuffer(fakePdf)).rejects.toMatchObject({
      code: "INVALID_IMAGE_MAGIC_BYTES",
    });
  });

  it("rechaza archivos vacíos y sobredimensionados (> 10 MB)", async () => {
    await expect(sanitizeImageBuffer(Buffer.alloc(0))).rejects.toBeInstanceOf(
      ImageSanitizationError
    );

    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    await expect(sanitizeImageBuffer(oversized)).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
    });
  });
});
