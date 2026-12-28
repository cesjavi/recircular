import { z } from "zod";
import { uuidSchema } from "./auth-orgs";

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const receivePickupSchema = z
  .object({
    receivedKg: z.coerce
      .number()
      .positive("El peso recibido debe ser mayor a cero.")
      .max(10_000),
    acceptedKg: z.coerce
      .number()
      .min(0, "El peso aceptado no puede ser negativo.")
      .max(10_000),
    rejectedKg: z.coerce
      .number()
      .min(0, "El peso rechazado no puede ser negativo.")
      .max(10_000),
    reason: z.string().trim().max(800).nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const sum = round3(val.acceptedKg + val.rejectedKg);
    const rec = round3(val.receivedKg);
    if (Math.abs(sum - rec) > 0.0005) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["receivedKg"],
        message:
          "La suma de peso aceptado y rechazado debe coincidir exactamente con el peso recibido.",
      });
    }
    if (val.rejectedKg > 0 && (!val.reason || val.reason.trim().length < 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message:
          "Debés indicar el motivo real cuando exista peso rechazado o recepción parcial.",
      });
    }
  });

export const impactQuerySchema = z
  .object({
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    orgId: uuidSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.from && val.to && Date.parse(val.to) <= Date.parse(val.from)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "La fecha 'to' debe ser posterior a 'from'.",
      });
    }
  });

export interface ImpactMetricsDto {
  scope: "platform" | "organization" | "actor";
  orgId: string | null;
  period: {
    from: string;
    to: string;
  };
  weightsKg: {
    publishedEstimatedKg: number;
    collectedTotalKg: number;
    collectedMeasuredKg: number;
    collectedEstimatedKg: number;
    receivedMeasuredKg: number;
    acceptedMeasuredKg: number;
    rejectedMeasuredKg: number;
  };
  counts: {
    publishedListings: number;
    pickupsCollected: number;
    receptionsRecorded: number;
  };
  pickupRate: {
    numerator: number;
    denominator: number;
    rate: number | null;
  };
  rejectionRate: {
    numeratorKg: number;
    denominatorKg: number;
    rate: number | null;
    byReason: Array<{
      reason: string;
      rejectedKg: number;
      count: number;
    }>;
  };
  co2AvoidedKg: null;
  co2Disclaimer: string;
}
