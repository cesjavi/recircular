import { NextResponse, type NextRequest } from "next/server";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import { jsonError } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  createSupabaseServerClient,
  getPublicSupabaseCredentials,
} from "@/lib/supabase/server";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido para cierre de sesión.",
      requestId
    );
  }

  if (getPublicSupabaseCredentials()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  const accept = request.headers.get("accept") ?? "";
  if (accept.includes("application/json")) {
    return NextResponse.json(
      { ok: true, requestId },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } }
    );
  }

  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
