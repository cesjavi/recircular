import { z } from "zod";
import { MAX_IMAGE_BYTES } from "@/lib/media/sanitize-image";
import type {
  AbuseReportCategory,
  ListingSourceType,
  ListingStatus,
  MaterialRiskLevel,
  MaterialStream,
  PhotoModerationStatus,
} from "@/types";

export const listingSourceTypeSchema = z.enum([
  "source_separated",
  "commercial",
  "household",
  "street_report",
]);

export const allowedPhotoMimeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const abuseReportCategorySchema = z.enum([
  "inappropriate",
  "invalid_location",
  "already_collected",
  "contaminated",
  "hazardous",
  "privacy_exposure",
  "spam",
]);

export const createListingSchema = z
  .object({
    materialCode: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]{2,63}$/, "Código de material inválido."),
    title: z
      .string()
      .trim()
      .min(4, "El título debe tener al menos 4 caracteres.")
      .max(140, "El título no puede superar 140 caracteres."),
    description: z.string().trim().max(2000).optional(),
    estimatedKg: z.number().positive("El peso estimado debe ser mayor a 0 kg.").max(10000).optional(),
    units: z.number().int().positive().max(1000).optional(),
    sourceType: listingSourceTypeSchema.default("source_separated"),
    availableFrom: z.iso.datetime({ offset: true }),
    availableTo: z.iso.datetime({ offset: true }),
    expiresAt: z.iso.datetime({ offset: true }),
    location: z
      .object({
        lat: z.number().min(-85.05).max(85.05),
        lon: z.number().min(-180).max(180),
      })
      .strict(),
    address: z
      .string()
      .trim()
      .min(4, "Ingresá una dirección o esquina de referencia privada.")
      .max(240),
    pickupNotes: z.string().trim().max(600).optional(),
    orgId: z.uuid().optional(),
    safetyAcknowledged: z.boolean().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const fromMs = Date.parse(data.availableFrom);
    const toMs = Date.parse(data.availableTo);
    const expMs = Date.parse(data.expiresAt);
    const nowMs = Date.now();

    if (toMs <= fromMs) {
      ctx.addIssue({
        code: "custom",
        path: ["availableTo"],
        message: "El fin de disponibilidad debe ser posterior al inicio.",
      });
    }

    if (expMs < toMs) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "El vencimiento no puede ser anterior al fin de disponibilidad.",
      });
    }

    if (expMs <= nowMs) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "La publicación debe tener un vencimiento futuro.",
      });
    }

    // Reglas específicas para reportes de objetos en vía pública: vencimiento corto (<= 72h) y advertencia confirmada.
    if (data.sourceType === "street_report") {
      if (expMs - nowMs > 72 * 60 * 60 * 1000) {
        ctx.addIssue({
          code: "custom",
          path: ["expiresAt"],
          message:
            "Los reportes en vía pública admiten un vencimiento máximo de 72 horas.",
        });
      }
      if (!data.safetyAcknowledged) {
        ctx.addIssue({
          code: "custom",
          path: ["safetyAcknowledged"],
          message:
            "Debés confirmar que el objeto no contiene sustancias peligrosas ni datos personales visibles.",
        });
      }
    }
  });

export const updateListingSchema = z
  .object({
    title: z.string().trim().min(4).max(140).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    estimatedKg: z.number().positive().max(10000).optional(),
    units: z.number().int().positive().max(1000).nullable().optional(),
    availableFrom: z.iso.datetime({ offset: true }).optional(),
    availableTo: z.iso.datetime({ offset: true }).optional(),
    expiresAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debe enviarse al menos un campo para actualizar.",
  });

export const initPhotoUploadSchema = z
  .object({
    mime: allowedPhotoMimeSchema,
    bytes: z
      .number()
      .int()
      .min(1, "El archivo está vacío.")
      .max(MAX_IMAGE_BYTES, "El archivo supera el límite máximo de 10 MB."),
  })
  .strict();

export const cancelListingSchema = z
  .object({
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const reportListingSchema = z
  .object({
    category: abuseReportCategorySchema,
    details: z.string().trim().max(1000).optional(),
  })
  .strict();

// --- DTOs sanitizados (NUNCA exponen address, pickupNotes, preciseLocation ni rawObjectKey) ---

export interface MaterialDto {
  id: string;
  code: string;
  stream: MaterialStream;
  label: string;
  description: string | null;
  riskLevel: MaterialRiskLevel;
  enabled: boolean;
}

export interface ListingPhotoPublicDto {
  id: string;
  moderationStatus: PhotoModerationStatus;
  mime: string;
  width: number | null;
  height: number | null;
}

export interface ListingPublicDto {
  id: string;
  materialCode: string;
  materialLabel: string;
  stream: MaterialStream;
  title: string;
  description: string | null;
  estimatedKg: number | null;
  units: number | null;
  sourceType: ListingSourceType;
  status: ListingStatus;
  publicLocation: {
    lat: number;
    lon: number;
    gridMeters: number;
  } | null;
  approxDistanceM?: number | null;
  availableFrom: string;
  availableTo: string;
  expiresAt: string;
  photos: ListingPhotoPublicDto[];
  isAuthor: boolean;
  createdAt: string;
}

export interface AbuseReportDto {
  id: string;
  listingId: string;
  category: AbuseReportCategory;
  status: string;
  createdAt: string;
}
