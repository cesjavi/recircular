import { NextRequest, NextResponse } from "next/server";
import { createRequestId } from "@/lib/observability/request-id";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest): NextResponse {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  return NextResponse.json(
    {
      status: "ok",
      service: "recircular",
      timestamp: new Date().toISOString(),
      requestId,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-Request-Id": requestId,
      },
    }
  );
}
