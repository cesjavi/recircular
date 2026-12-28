import { z } from "zod";
import { uuidSchema } from "./auth-orgs";

export const createPickupRequestSchema = z
  .object({
    listingId: uuidSchema,
    requestingOrgId: uuidSchema,
    siteId: uuidSchema.nullable().optional(),
    slotId: uuidSchema.nullable().optional(),
    requestedKg: z.coerce.number().positive().max(10_000).nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.slotId && !val.siteId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["siteId"],
        message: "Si indicás un slotId debés indicar también el siteId.",
      });
    }
  });

export const rejectPickupRequestSchema = z
  .object({
    reason: z.string().trim().min(4, "Indicá un motivo de rechazo.").max(600),
  })
  .strict();

export const cancelPickupRequestSchema = z
  .object({
    reason: z.string().trim().max(600).optional(),
  })
  .strict();

export const assignPickupSchema = z
  .object({
    collectorUserId: uuidSchema,
  })
  .strict();

export const collectPickupSchema = z
  .object({
    collectedKg: z.coerce
      .number()
      .positive("El peso retirado debe ser mayor a cero.")
      .max(10_000, "El peso retirado supera el límite operativo."),
    measurementMethod: z.enum([
      "estimated",
      "scale_measured",
      "container_volume",
    ]),
  })
  .strict();

export const cancelPickupSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Indicá el motivo de cancelación.")
      .max(800),
  })
  .strict();

export const exceptionPickupSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Describí la incidencia con al menos 5 caracteres.")
      .max(800),
  })
  .strict();

export interface PickupRequestDto {
  id: string;
  listingId: string;
  listingTitle: string | null;
  requestingOrgId: string;
  requestedBy: string;
  siteId: string | null;
  siteName: string | null;
  slotId: string | null;
  requestedKg: number | null;
  reservedKg: number | null;
  status: string;
  rejectionReason: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface PickupDto {
  id: string;
  requestId: string;
  listingId: string;
  listingTitle: string | null;
  estimatedListingKg: number | null;
  assignedOrgId: string;
  assignedUserId: string | null;
  siteId: string | null;
  siteName: string | null;
  slotId: string | null;
  reservedKg: number | null;
  scheduledFrom: string;
  scheduledTo: string;
  status: string;
  collectedKg: number | null;
  measurementMethod: string | null;
  collectedAt: string | null;
  exceptionReason: string | null;
  createdAt: string;
}

export interface RawPickupRow {
  id: string;
  request_id: string;
  listing_id: string;
  assigned_org_id: string;
  assigned_user_id: string | null;
  site_id: string | null;
  slot_id: string | null;
  reserved_kg: number | string | null;
  scheduled_from: string;
  scheduled_to: string;
  status: string;
  collected_kg: number | string | null;
  measurement_method: string | null;
  collected_at: string | null;
  exception_reason: string | null;
  created_at: string;
  listings?:
    | { title: string; estimated_kg: number | string | null }
    | { title: string; estimated_kg: number | string | null }[]
    | null;
  compost_sites?: { name: string } | { name: string }[] | null;
}

export function toPickupDto(row: RawPickupRow): PickupDto {
  const listingRel = Array.isArray(row.listings)
    ? row.listings[0]
    : row.listings;
  const siteRel = Array.isArray(row.compost_sites)
    ? row.compost_sites[0]
    : row.compost_sites;

  return {
    id: row.id,
    requestId: row.request_id,
    listingId: row.listing_id,
    listingTitle: listingRel?.title ?? null,
    estimatedListingKg:
      listingRel?.estimated_kg !== null && listingRel?.estimated_kg !== undefined
        ? Number(listingRel.estimated_kg)
        : null,
    assignedOrgId: row.assigned_org_id,
    assignedUserId: row.assigned_user_id,
    siteId: row.site_id,
    siteName: siteRel?.name ?? null,
    slotId: row.slot_id,
    reservedKg: row.reserved_kg !== null ? Number(row.reserved_kg) : null,
    scheduledFrom: row.scheduled_from,
    scheduledTo: row.scheduled_to,
    status: row.status,
    collectedKg: row.collected_kg !== null ? Number(row.collected_kg) : null,
    measurementMethod: row.measurement_method,
    collectedAt: row.collected_at,
    exceptionReason: row.exception_reason,
    createdAt: row.created_at,
  };
}
