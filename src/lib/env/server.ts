import { z } from "zod";
import { parsePublicEnv, type PublicEnv } from "./public";

const optionalSecret = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value));

const optionalEmail = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Debe ser un correo electrónico válido."
  )
  .transform((value) => (value === "" ? undefined : value));

const optionalBooleanFlag = z
  .string()
  .trim()
  .optional()
  .transform((value) => value === "true");

const aiProviderSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? "disabled" : v))
  .pipe(z.enum(["disabled", "mock"]));

const boundedInt = (fallback: number, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v) => {
      if (v === "") return fallback;
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : Number.NaN;
    })
    .pipe(z.number().int().min(min).max(max));

export const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optionalSecret,
  MAP_GEOCODER_SERVER_KEY: optionalSecret,
  CRON_SECRET: optionalSecret,
  EMAIL_PROVIDER_API_KEY: optionalSecret,
  EMAIL_FROM: optionalEmail,
  AI_ASSIST_ENABLED: optionalBooleanFlag,
  AI_PROVIDER: aiProviderSchema,
  AI_PROVIDER_API_KEY: optionalSecret,
  AI_TIMEOUT_MS: boundedInt(4000, 500, 15000),
  AI_MAX_IMAGE_BYTES: boundedInt(2_097_152, 10_000, 5_242_880),
  FEATURE_ORG_SUBSCRIPTIONS_ENABLED: optionalBooleanFlag,
  FEATURE_AGGREGATED_REPORTS_ENABLED: optionalBooleanFlag,
  FEATURE_SERVICE_COORDINATION_ENABLED: optionalBooleanFlag,
});

export type ServerEnv = PublicEnv & z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  source: Record<string, string | undefined> = process.env
): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error(
      "parseServerEnv solo puede ejecutarse en el servidor; nunca en el navegador."
    );
  }

  const publicEnv = parsePublicEnv(source);
  const parsed = serverEnvSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: source.SUPABASE_SERVICE_ROLE_KEY ?? "",
    MAP_GEOCODER_SERVER_KEY: source.MAP_GEOCODER_SERVER_KEY ?? "",
    CRON_SECRET: source.CRON_SECRET ?? "",
    EMAIL_PROVIDER_API_KEY: source.EMAIL_PROVIDER_API_KEY ?? "",
    EMAIL_FROM: source.EMAIL_FROM ?? "",
    AI_ASSIST_ENABLED: source.AI_ASSIST_ENABLED ?? "false",
    AI_PROVIDER: source.AI_PROVIDER ?? "disabled",
    AI_PROVIDER_API_KEY: source.AI_PROVIDER_API_KEY ?? "",
    AI_TIMEOUT_MS: source.AI_TIMEOUT_MS ?? "",
    AI_MAX_IMAGE_BYTES: source.AI_MAX_IMAGE_BYTES ?? "",
    FEATURE_ORG_SUBSCRIPTIONS_ENABLED:
      source.FEATURE_ORG_SUBSCRIPTIONS_ENABLED ?? "false",
    FEATURE_AGGREGATED_REPORTS_ENABLED:
      source.FEATURE_AGGREGATED_REPORTS_ENABLED ?? "false",
    FEATURE_SERVICE_COORDINATION_ENABLED:
      source.FEATURE_SERVICE_COORDINATION_ENABLED ?? "false",
  });

  if (!parsed.success) {
    // Nunca incluimos los valores de secretos en el mensaje de error.
    const fields = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Configuración de entorno de servidor inválida: ${fields}`);
  }

  return {
    ...publicEnv,
    ...parsed.data,
  };
}
