import { z } from "zod";
import { parsePostgisPoint, PUBLIC_GRID_DEFAULT_METERS } from "@/lib/geo/public-grid";
import type { Json, VerificationStatus } from "@/types";

export const createCompostSiteSchema = z
  .object({
    orgId: z.uuid("Identificador de organización inválido."),
    name: z.string().trim().min(2).max(140),
    location: z
      .object({
        lat: z.number().min(-85.05).max(85.05),
        lon: z.number().min(-180).max(180),
      })
      .strict(),
    address: z.string().trim().min(4).max(240),
    accessInstructions: z.string().trim().max(800).optional(),
    restrictions: z.string().trim().max(2000).optional(),
    operatingHours: z.record(z.string(), z.string().max(120)).optional(),
    timezone: z
      .string()
      .trim()
      .regex(/^[A-Za-z_]+\/[A-Za-z0-9_/-]+$/)
      .max(64)
      .optional(),
  })
  .strict();

export const updateCompostSiteSchema = z
  .object({
    name: z.string().trim().min(2).max(140).optional(),
    active: z.boolean().optional(),
    restrictions: z.string().trim().max(2000).nullable().optional(),
    operatingHours: z.record(z.string(), z.string().max(120)).optional(),
    timezone: z
      .string()
      .trim()
      .regex(/^[A-Za-z_]+\/[A-Za-z0-9_/-]+$/)
      .max(64)
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debe enviarse al menos un campo para actualizar.",
  });

export const putMaterialRulesSchema = z
  .object({
    rules: z
      .array(
        z
          .object({
            materialCode: z.string().trim().regex(/^[a-z][a-z0-9_]{2,63}$/),
            accepted: z.boolean(),
            maxKgPerDelivery: z.number().positive().max(10000).nullable().optional(),
            instructions: z.string().trim().max(1000).nullable().optional(),
          })
          .strict()
      )
      .min(1, "Enviá al menos una regla de material.")
      .max(50),
  })
  .strict();

export const createCapacitySlotSchema = z
  .object({
    startAt: z.iso.datetime({ offset: true }),
    endAt: z.iso.datetime({ offset: true }),
    maxKg: z.number().positive("maxKg debe ser mayor a 0.").max(50000),
  })
  .strict()
  .superRefine((data, ctx) => {
    const startMs = Date.parse(data.startAt);
    const endMs = Date.parse(data.endAt);
    if (endMs <= startMs) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "El fin de la ventana debe ser posterior al inicio.",
      });
    }
    if (endMs <= Date.now()) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "La ventana de capacidad debe terminar en el futuro.",
      });
    }
  });

export const patchCapacitySlotSchema = z
  .object({
    maxKg: z.number().positive("maxKg debe ser mayor a 0.").max(50000),
    startAt: z.iso.datetime({ offset: true }).optional(),
    endAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export const putCoverageSchema = z.union([
  z
    .object({
      barrioIds: z
        .array(z.string().trim().min(2).max(40))
        .min(1, "Seleccioná al menos un barrio de CABA.")
        .max(15),
    })
    .strict(),
  z
    .object({
      label: z.string().trim().min(2).max(120),
      geojson: z.unknown(),
    })
    .strict(),
]);

// --- DTOs sanitizados ---

export interface CompostSitePublicDto {
  id: string;
  orgId: string;
  name: string;
  verificationStatus: VerificationStatus;
  active: boolean;
  restrictions: string | null;
  operatingHours: Record<string, unknown>;
  timezone: string;
  publicLocation: {
    lat: number;
    lon: number;
    gridMeters: number;
  } | null;
  createdAt: string;
}

export interface SiteMaterialRuleDto {
  id: string;
  siteId: string;
  materialCode: string;
  materialLabel: string;
  accepted: boolean;
  maxKgPerDelivery: number | null;
  instructions: string | null;
}

export interface CapacitySlotDto {
  id: string;
  siteId: string;
  startAt: string;
  endAt: string;
  maxKg: number;
  reservedKg: number;
  acceptedKg: number;
  availableKg: number;
}

export function computeAvailableKg(
  maxKg: number,
  reservedKg: number,
  acceptedKg: number
): number {
  return Number(Math.max(0, maxKg - reservedKg - acceptedKg).toFixed(3));
}

export function toCapacitySlotDto(row: {
  id: string;
  site_id: string;
  start_at: string;
  end_at: string;
  max_kg: number;
  reserved_kg: number;
  accepted_kg: number;
}): CapacitySlotDto {
  return {
    id: row.id,
    siteId: row.site_id,
    startAt: row.start_at,
    endAt: row.end_at,
    maxKg: Number(row.max_kg),
    reservedKg: Number(row.reserved_kg),
    acceptedKg: Number(row.accepted_kg),
    availableKg: computeAvailableKg(
      Number(row.max_kg),
      Number(row.reserved_kg),
      Number(row.accepted_kg)
    ),
  };
}

export function toCompostSitePublicDto(row: {
  id: string;
  org_id: string;
  name: string;
  verification_status: VerificationStatus;
  active: boolean;
  restrictions: string | null;
  operating_hours: Json;
  timezone: string;
  public_location?: unknown;
  public_lat?: number;
  public_lon?: number;
  created_at: string;
}): CompostSitePublicDto {
  const coords =
    row.public_lat !== undefined && row.public_lon !== undefined
      ? { lat: Number(row.public_lat.toFixed(6)), lon: Number(row.public_lon.toFixed(6)) }
      : parsePostgisPoint(row.public_location);

  const hours =
    row.operating_hours &&
    typeof row.operating_hours === "object" &&
    !Array.isArray(row.operating_hours)
      ? (row.operating_hours as Record<string, unknown>)
      : {};

  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    verificationStatus: row.verification_status,
    active: row.active,
    restrictions: row.restrictions,
    operatingHours: hours,
    timezone: row.timezone,
    publicLocation: coords
      ? { lat: coords.lat, lon: coords.lon, gridMeters: PUBLIC_GRID_DEFAULT_METERS }
      : null,
    createdAt: row.created_at,
  };
}
