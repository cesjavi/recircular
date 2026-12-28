import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicSupabaseCredentials } from "./server";

export async function updateSupabaseSession(
  request: NextRequest
): Promise<NextResponse> {
  const creds = getPublicSupabaseCredentials();
  if (!creds) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(creds.url, creds.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Refresca la sesión de forma segura contra Supabase Auth (sin confiar en cookies sin validar).
  await supabase.auth.getUser();

  return response;
}
