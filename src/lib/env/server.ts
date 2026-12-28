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

export const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optionalSecret,
  MAP_GEOCODER_SERVER_KEY: optionalSecret,
  CRON_SECRET: optionalSecret,
  EMAIL_PROVIDER_API_KEY: optionalSecret,
  EMAIL_FROM: optionalEmail,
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
