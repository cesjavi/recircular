import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseServerEnv } from "@/lib/env/server";
import type { Database } from "@/types/database";

export const LISTING_PHOTOS_BUCKET = "listing-photos";

/**
 * Cliente administrativo acotado exclusivamente al servidor para tareas internas
 * de Storage privado (saneamiento EXIF, carga a `sanitized/`, borrado de `raw/`).
 * Nunca exponer ni importar en código cliente, y nunca loguear URLs firmadas.
 */
export function createSupabaseStorageAdminClient(): SupabaseClient<Database> | null {
  const env = parseServerEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  return createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}
