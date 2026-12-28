import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "@/lib/http/csrf";
import {
  createSupabaseServerClient,
  getPublicSupabaseCredentials,
} from "@/lib/supabase/server";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextPath = safeRedirectPath(searchParams.get("next"), "/perfil");

  if (!code || !getPublicSupabaseCredentials()) {
    return NextResponse.redirect(`${origin}/ingresar?error=auth_callback_invalid`);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(`${origin}/ingresar?error=auth_callback_failed`);
  }

  return NextResponse.redirect(`${origin}${nextPath}`);
}
