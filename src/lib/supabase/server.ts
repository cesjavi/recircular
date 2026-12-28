import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { parsePublicEnv } from "@/lib/env/public";
import type { Database } from "@/types/database";

export function getPublicSupabaseCredentials(): {
  url: string;
  publishableKey: string;
} | null {
  const env = parsePublicEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }
  return {
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

/**
 * Cliente SSR vinculado a cookies HTTP-only de Supabase Auth.
 * Respeta RLS con la identidad del usuario autenticado (o `anon` si no hay sesión).
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database>> {
  const creds = getPublicSupabaseCredentials();
  if (!creds) {
    throw new Error(
      "Supabase no está configurado en el entorno (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)."
    );
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(creds.url, creds.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // En Server Components de solo lectura `cookies().set` no es mutable;
          // el refresh de sesión se persiste en `src/proxy.ts`.
        }
      },
    },
  });
}

/**
 * Cliente autenticado por encabezado `Authorization: Bearer <jwt>` (sin cookies).
 * Respeta RLS con el token recibido; nunca utiliza Service Role.
 */
export function createSupabaseBearerClient(
  accessToken: string
): SupabaseClient<Database> {
  const creds = getPublicSupabaseCredentials();
  if (!creds) {
    throw new Error("Supabase no está configurado en el entorno.");
  }

  return createClient<Database>(creds.url, creds.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}
