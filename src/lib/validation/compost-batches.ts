import { z } from "zod";
import { uuidSchema } from "@/lib/validation/auth-orgs";

export const batchStatusSchema = z.enum([
  "planned",
  "active",
  "curing",
  "ready",
  "distributed",
  "closed",
  "exception",
]);

export const destinationTypeSchema = z.enum([
  "community_garden",
  "neighbors",
  "school",
  "urban_park",
  "cooperative",
  "other",
]);

export const createCompostBatchSchema = z.object({
  siteId: uuidSchema,
  reference: z
    .string()
    .trim()
    .min(2, "La referencia del lote debe tener al menos 2 caracteres.")
    .max(80, "La referencia del lote no puede superar 80 caracteres."),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const allocateBatchInputSchema = z.object({
  receptionId: uuidSchema,
  allocatedKg: z
    .number()
    .positive("El peso asignado debe ser mayor a 0 kg.")
    .max(50000, "Peso máximo por asignación: 50.000 kg."),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const recordMeasurementSchema = z
  .object({
    temperatureC: z
      .number()
      .min(-20, "Temperatura fuera de rango (-20 a 110 °C).")
      .max(110, "Temperatura fuera de rango (-20 a 110 °C).")
      .nullable()
      .optional(),
    moisturePct: z
      .number()
      .min(0, "La humedad debe estar entre 0 y 100%.")
      .max(100, "La humedad debe estar entre 0 y 100%.")
      .nullable()
      .optional(),
    observations: z.string().trim().max(1000).nullable().optional(),
    measuredAt: z.string().datetime().optional(),
  })
  .refine(
    (data) =>
      data.temperatureC !== undefined && data.temperatureC !== null
        ? true
        : data.moisturePct !== undefined && data.moisturePct !== null
          ? true
          : Boolean(data.observations && data.observations.trim().length > 0),
    {
      message: "Indicá al menos temperatura, humedad u observaciones.",
    }
  );

export const updateCompostBatchSchema = z
  .object({
    status: batchStatusSchema.optional(),
    outputKg: z
      .number()
      .min(0, "La salida medida no puede ser negativa.")
      .max(50000)
      .nullable()
      .optional(),
    reason: z.string().trim().max(600).nullable().optional(),
  })
  .refine(
    (data) => data.status !== undefined || data.outputKg !== undefined,
    {
      message: "Indicá un nuevo estado o una salida medida de compost.",
    }
  )
  .refine(
    (data) =>
      data.status !== "exception" ||
      Boolean(data.reason && data.reason.trim().length >= 3),
    {
      message:
        "Debés detallar un motivo explícito al registrar una excepción en el lote.",
      path: ["reason"],
    }
  );

export const recordDistributionSchema = z.object({
  destination: z
    .string()
    .trim()
    .min(2, "Indicá el destino del compost (mínimo 2 caracteres).")
    .max(200),
  destinationType: destinationTypeSchema.default("community_garden"),
  quantityKg: z
    .number()
    .positive("La cantidad distribuida debe ser mayor a 0 kg.")
    .max(50000),
  deliveredAt: z.string().datetime().optional(),
  notes: z.string().trim().max(600).nullable().optional(),
});

export interface BatchInputDto {
  id: string;
  batchId: string;
  receptionId: string;
  allocatedKg: number;
  notes: string | null;
  createdAt: string;
  receptionAcceptedKg: number | null;
  receptionMeasuredAt: string | null;
  originTitle: string | null;
  originEstimatedKg: number | null;
}

export interface BatchMeasurementDto {
  id: string;
  batchId: string;
  measuredAt: string;
  temperatureC: number | null;
  moisturePct: number | null;
  observations: string | null;
}

export interface BatchDistributionDto {
  id: string;
  batchId: string;
  destination: string;
  destinationType: z.infer<typeof destinationTypeSchema>;
  quantityKg: number;
  deliveredAt: string;
  notes: string | null;
}

export interface CompostBatchDto {
  id: string;
  siteId: string;
  siteName: string | null;
  reference: string;
  status: z.infer<typeof batchStatusSchema>;
  startedAt: string | null;
  readyAt: string | null;
  totalInputKg: number;
  outputKg: number | null;
  totalDistributedKg: number;
  remainingOutputKg: number;
  notes: string | null;
  exceptionReason: string | null;
  createdAt: string;
  inputs: BatchInputDto[];
  measurements: BatchMeasurementDto[];
  distributions: BatchDistributionDto[];
}

export interface CompostMassBalanceDto {
  siteId: string | null;
  organicAcceptedKg: number;
  organicAllocatedToBatchesKg: number;
  organicUnallocatedKg: number;
  compostProducedKg: number;
  compostDistributedKg: number;
  compostRemainingKg: number;
  conversionRatio: number | null;
  batchCounts: {
    total: number;
    readyOrDistributed: number;
    exception: number;
  };
  note: string;
}

export interface RawBatchRow {
  id: string;
  site_id: string;
  reference: string;
  status: string;
  started_at: string | null;
  ready_at: string | null;
  total_input_kg: number | string;
  output_kg: number | string | null;
  total_distributed_kg: number | string;
  notes: string | null;
  exception_reason: string | null;
  created_at: string;
  compost_sites?: { name: string } | null;
  compost_batch_inputs?: Array<{
    id: string;
    batch_id: string;
    reception_id: string;
    allocated_kg: number | string;
    notes: string | null;
    created_at: string;
    receptions?: {
      accepted_kg: number | string;
      measured_at: string;
      pickups?: {
        listings?: {
          title: string;
          estimated_kg: number | string | null;
        } | null;
      } | null;
    } | null;
  }> | null;
  compost_measurements?: Array<{
    id: string;
    batch_id: string;
    measured_at: string;
    temperature_c: number | string | null;
    moisture_pct: number | string | null;
    observations: string | null;
  }> | null;
  compost_distributions?: Array<{
    id: string;
    batch_id: string;
    destination: string;
    destination_type: string;
    quantity_kg: number | string;
    delivered_at: string;
    notes: string | null;
  }> | null;
}

export function toCompostBatchDto(row: RawBatchRow): CompostBatchDto {
  const outputKg = row.output_kg !== null ? Number(row.output_kg) : null;
  const totalDistributedKg = Number(row.total_distributed_kg);
  const remainingOutputKg =
    outputKg !== null
      ? Math.max(0, Number((outputKg - totalDistributedKg).toFixed(3)))
      : 0;

  return {
    id: row.id,
    siteId: row.site_id,
    siteName: row.compost_sites?.name ?? null,
    reference: row.reference,
    status: row.status as CompostBatchDto["status"],
    startedAt: row.started_at,
    readyAt: row.ready_at,
    totalInputKg: Number(row.total_input_kg),
    outputKg,
    totalDistributedKg,
    remainingOutputKg,
    notes: row.notes,
    exceptionReason: row.exception_reason,
    createdAt: row.created_at,
    inputs: (row.compost_batch_inputs ?? []).map((i) => ({
      id: i.id,
      batchId: i.batch_id,
      receptionId: i.reception_id,
      allocatedKg: Number(i.allocated_kg),
      notes: i.notes,
      createdAt: i.created_at,
      receptionAcceptedKg:
        i.receptions?.accepted_kg !== undefined
          ? Number(i.receptions.accepted_kg)
          : null,
      receptionMeasuredAt: i.receptions?.measured_at ?? null,
      originTitle: i.receptions?.pickups?.listings?.title ?? null,
      originEstimatedKg:
        i.receptions?.pickups?.listings?.estimated_kg !== null &&
        i.receptions?.pickups?.listings?.estimated_kg !== undefined
          ? Number(i.receptions.pickups.listings.estimated_kg)
          : null,
    })),
    measurements: (row.compost_measurements ?? [])
      .map((m) => ({
        id: m.id,
        batchId: m.batch_id,
        measuredAt: m.measured_at,
        temperatureC:
          m.temperature_c !== null ? Number(m.temperature_c) : null,
        moisturePct: m.moisture_pct !== null ? Number(m.moisture_pct) : null,
        observations: m.observations,
      }))
      .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt)),
    distributions: (row.compost_distributions ?? [])
      .map((d) => ({
        id: d.id,
        batchId: d.batch_id,
        destination: d.destination,
        destinationType:
          d.destination_type as BatchDistributionDto["destinationType"],
        quantityKg: Number(d.quantity_kg),
        deliveredAt: d.delivered_at,
        notes: d.notes,
      }))
      .sort((a, b) => Date.parse(b.deliveredAt) - Date.parse(a.deliveredAt)),
  };
}

/**
 * Escapa un valor CSV según RFC 4180 y neutraliza fórmula-injection (=, +, -, @)
 * para exportación segura a Excel / LibreOffice / Google Sheets.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildBatchesTraceabilityCsv(
  batches: readonly CompostBatchDto[]
): string {
  const header = [
    "site_name",
    "batch_reference",
    "status",
    "started_at",
    "ready_at",
    "organic_input_allocated_kg",
    "compost_produced_output_kg",
    "compost_distributed_kg",
    "compost_remaining_kg",
    "receptions_count",
    "measurements_count",
    "destinations_summary",
  ].join(",");

  const rows = batches.map((b) =>
    [
      b.siteName ?? b.siteId,
      b.reference,
      b.status,
      b.startedAt ?? "",
      b.readyAt ?? "",
      b.totalInputKg.toFixed(3),
      b.outputKg !== null ? b.outputKg.toFixed(3) : "",
      b.totalDistributedKg.toFixed(3),
      b.remainingOutputKg.toFixed(3),
      b.inputs.length,
      b.measurements.length,
      b.distributions
        .map((d) => `${d.destination} (${d.quantityKg} kg)`)
        .join(" | "),
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [header, ...rows].join("\r\n");
}
