import { z } from "zod";
import { uuidSchema } from "@/lib/validation/auth-orgs";

const LOCAL_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIanaTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("es-AR", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const ianaTimezoneSchema = z
  .string()
  .trim()
  .min(3, "Zona horaria requerida.")
  .max(80, "Zona horaria demasiado larga.")
  .refine(isValidIanaTimeZone, "Zona horaria IANA inválida.");

export const localTimeSchema = z
  .string()
  .trim()
  .regex(LOCAL_TIME_REGEX, "Usá formato horario HH:MM o HH:MM:SS (24 h).");

export const daysOfWeekSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1, "Seleccioná al menos un día de la semana (0 = domingo .. 6 = sábado).")
  .max(7, "Máximo 7 días de la semana.")
  .transform((arr) => Array.from(new Set(arr)).sort((a, b) => a - b));

function timeToSeconds(value: string): number {
  const parts = value.split(":").map((p) => Number.parseInt(p, 10));
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const s = parts[2] ?? 0;
  return h * 3600 + m * 60 + s;
}

export const createRecurringPickupSchema = z
  .object({
    cooperativeOrgId: uuidSchema,
    orgId: uuidSchema.nullable().optional(),
    materialCode: z.string().trim().min(2).max(64),
    title: z.string().trim().min(4, "Título mínimo de 4 caracteres.").max(140),
    description: z.string().trim().max(1000).nullable().optional(),
    estimatedKg: z
      .number()
      .positive("El peso estimado debe ser mayor a 0 kg.")
      .max(10000, "El peso máximo por retiro recurrente es 10.000 kg."),
    daysOfWeek: daysOfWeekSchema,
    windowStartLocal: localTimeSchema,
    windowEndLocal: localTimeSchema,
    timezone: ianaTimezoneSchema.default("America/Argentina/Buenos_Aires"),
    lat: z.number().min(-85.05).max(85.05),
    lon: z.number().min(-180).max(180),
    address: z.string().trim().min(4, "Domicilio demasiado corto.").max(300),
    pickupNotes: z.string().trim().max(600).nullable().optional(),
  })
  .refine(
    (data) =>
      timeToSeconds(data.windowEndLocal) > timeToSeconds(data.windowStartLocal),
    {
      message: "La hora de fin local debe ser posterior a la hora de inicio.",
      path: ["windowEndLocal"],
    }
  );

export const updateRecurringPickupSchema = z
  .object({
    status: z.enum(["active", "paused", "cancelled"]).optional(),
    timezone: ianaTimezoneSchema.optional(),
    windowStartLocal: localTimeSchema.optional(),
    windowEndLocal: localTimeSchema.optional(),
    daysOfWeek: daysOfWeekSchema.optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.timezone !== undefined ||
      data.windowStartLocal !== undefined ||
      data.windowEndLocal !== undefined ||
      data.daysOfWeek !== undefined,
    {
      message: "Enviá al menos un campo para actualizar la recurrencia.",
    }
  )
  .refine(
    (data) => {
      if (data.windowStartLocal && data.windowEndLocal) {
        return (
          timeToSeconds(data.windowEndLocal) >
          timeToSeconds(data.windowStartLocal)
        );
      }
      return true;
    },
    {
      message: "La hora de fin local debe ser posterior a la hora de inicio.",
      path: ["windowEndLocal"],
    }
  );

export const createRouteSchema = z.object({
  cooperativeOrgId: uuidSchema,
  serviceDate: z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, "Usá fecha ISO YYYY-MM-DD."),
  maxLoadKg: z
    .number()
    .positive("La capacidad máxima del recorrido debe ser mayor a 0 kg.")
    .max(20000, "Capacidad máxima permitida: 20.000 kg."),
  assignedCollectorId: uuidSchema.nullable().optional(),
  orderingMode: z.enum(["manual", "heuristic_optional"]).default("manual"),
  notes: z.string().trim().max(800).nullable().optional(),
  timezone: ianaTimezoneSchema.default("America/Argentina/Buenos_Aires"),
});

export const addRouteStopSchema = z.object({
  pickupId: uuidSchema,
  stopOrder: z.number().int().min(1).max(200).optional(),
});

export const reorderRouteStopsSchema = z.object({
  stopIds: z
    .array(uuidSchema)
    .min(1, "Indicá al menos una parada para reordenar.")
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: "Los identificadores de parada no pueden repetirse.",
    }),
  orderingMode: z.enum(["manual", "heuristic_optional"]).default("manual"),
});

export const confirmRouteAvailabilitySchema = z.object({
  confirmed: z.boolean(),
});

export interface RecurringPickupDto {
  id: string;
  authorId: string;
  orgId: string | null;
  cooperativeOrgId: string;
  materialId: string;
  title: string;
  description: string | null;
  estimatedKg: number;
  timezone: string;
  daysOfWeek: number[];
  windowStartLocal: string;
  windowEndLocal: string;
  status: "active" | "paused" | "cancelled";
  nextRunAt: string | null;
  lastGeneratedAt: string | null;
  createdAt: string;
  cooperativeName: string | null;
  materialCode: string | null;
  materialName: string | null;
}

export interface RawRecurringPickupRow {
  id: string;
  author_id: string;
  org_id: string | null;
  cooperative_org_id: string;
  material_id: string;
  title: string;
  description: string | null;
  estimated_kg: number | string;
  timezone: string;
  days_of_week: number[];
  window_start_local: string;
  window_end_local: string;
  status: string;
  next_run_at: string | null;
  last_generated_at: string | null;
  created_at: string;
  organizations?: { name: string } | null;
  materials?: { code: string; name_es: string } | null;
}

export function toRecurringPickupDto(
  row: RawRecurringPickupRow
): RecurringPickupDto {
  return {
    id: row.id,
    authorId: row.author_id,
    orgId: row.org_id,
    cooperativeOrgId: row.cooperative_org_id,
    materialId: row.material_id,
    title: row.title,
    description: row.description,
    estimatedKg: Number(row.estimated_kg),
    timezone: row.timezone,
    daysOfWeek: row.days_of_week,
    windowStartLocal: row.window_start_local,
    windowEndLocal: row.window_end_local,
    status: row.status as RecurringPickupDto["status"],
    nextRunAt: row.next_run_at,
    lastGeneratedAt: row.last_generated_at,
    createdAt: row.created_at,
    cooperativeName: row.organizations?.name ?? null,
    materialCode: row.materials?.code ?? null,
    materialName: row.materials?.name_es ?? null,
  };
}

export interface RouteStopDto {
  id: string;
  routeId: string;
  pickupId: string;
  stopOrder: number;
  plannedKg: number;
  windowFrom: string;
  windowTo: string;
  status: "pending" | "arrived" | "completed" | "skipped" | "exception";
  exceptionReason: string | null;
  listingTitle: string | null;
  compostSiteName: string | null;
}

export interface CooperativeRouteDto {
  id: string;
  cooperativeOrgId: string;
  cooperativeName: string | null;
  coordinatorId: string;
  assignedCollectorId: string | null;
  collectorAvailabilityConfirmed: boolean;
  collectorConfirmedAt: string | null;
  serviceDate: string;
  timezone: string;
  maxLoadKg: number;
  plannedLoadKg: number;
  remainingLoadKg: number;
  orderingMode: "manual" | "heuristic_optional";
  status: "draft" | "confirmed" | "in_progress" | "completed" | "cancelled";
  notes: string | null;
  createdAt: string;
  stops: RouteStopDto[];
}

export interface RawRouteStopRow {
  id: string;
  route_id: string;
  pickup_id: string;
  stop_order: number;
  planned_kg: number | string;
  window_from: string;
  window_to: string;
  status: string;
  exception_reason: string | null;
  pickups?: {
    listings?: { title: string } | null;
    compost_sites?: { name: string } | null;
  } | null;
}

export interface RawRouteRow {
  id: string;
  cooperative_org_id: string;
  coordinator_id: string;
  assigned_collector_id: string | null;
  collector_availability_confirmed: boolean;
  collector_confirmed_at: string | null;
  service_date: string;
  timezone: string;
  max_load_kg: number | string;
  planned_load_kg: number | string;
  ordering_mode: string;
  status: string;
  notes: string | null;
  created_at: string;
  organizations?: { name: string } | null;
  route_stops?: RawRouteStopRow[] | null;
}

export function toCooperativeRouteDto(row: RawRouteRow): CooperativeRouteDto {
  const maxLoadKg = Number(row.max_load_kg);
  const plannedLoadKg = Number(row.planned_load_kg);
  const stops: RouteStopDto[] = (row.route_stops ?? [])
    .map((s) => ({
      id: s.id,
      routeId: s.route_id,
      pickupId: s.pickup_id,
      stopOrder: s.stop_order,
      plannedKg: Number(s.planned_kg),
      windowFrom: s.window_from,
      windowTo: s.window_to,
      status: s.status as RouteStopDto["status"],
      exceptionReason: s.exception_reason,
      listingTitle: s.pickups?.listings?.title ?? null,
      compostSiteName: s.pickups?.compost_sites?.name ?? null,
    }))
    .sort((a, b) => a.stopOrder - b.stopOrder);

  return {
    id: row.id,
    cooperativeOrgId: row.cooperative_org_id,
    cooperativeName: row.organizations?.name ?? null,
    coordinatorId: row.coordinator_id,
    assignedCollectorId: row.assigned_collector_id,
    collectorAvailabilityConfirmed: row.collector_availability_confirmed,
    collectorConfirmedAt: row.collector_confirmed_at,
    serviceDate: row.service_date,
    timezone: row.timezone,
    maxLoadKg,
    plannedLoadKg,
    remainingLoadKg: Math.max(0, Number((maxLoadKg - plannedLoadKg).toFixed(3))),
    orderingMode: row.ordering_mode as CooperativeRouteDto["orderingMode"],
    status: row.status as CooperativeRouteDto["status"],
    notes: row.notes,
    createdAt: row.created_at,
    stops,
  };
}
