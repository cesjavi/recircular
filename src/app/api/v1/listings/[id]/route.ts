import type { NextRequest } from "next/server";
import { getRequestAuthContext } from "@/lib/http/auth";
import { verifyCsrfOrigin } from "@/lib/http/csrf";
import {
  toListingPublicDto,
  type RawListingRow,
} from "@/lib/http/listing-mappers";
import { jsonError, jsonFromDatabaseError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import { uuidSchema } from "@/lib/validation/auth-orgs";
import { updateListingSchema } from "@/lib/validation/listings";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const { id } = await params;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de publicación inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de publicaciones no está configurado en este entorno.",
      requestId
    );
  }

  const { data, error } = await ctx.supabase
    .from("listings")
    .select(
      "id, author_id, title, description, estimated_kg, units, source_type, status, public_location, available_from, available_to, expires_at, created_at, materials(code, label, stream), listing_photos(id, moderation_status, mime, width, height)"
    )
    .eq("id", parsedId.data)
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(404, "NOT_FOUND", "Publicación no encontrada o no visible.", requestId);
  }

  const dto = toListingPublicDto(
    data as unknown as RawListingRow,
    ctx.user?.id ?? null
  );

  // Si expiró y el visitante no es autor, no exponer como publicación pública activa.
  if (!dto.isAuthor && dto.status !== "published") {
    return jsonError(404, "NOT_FOUND", "Publicación no disponible o vencida.", requestId);
  }

  return jsonOk({ data: dto }, requestId, 200);
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const requestId = createRequestId(request.headers.get("x-request-id"));

  const csrf = verifyCsrfOrigin(request);
  if (!csrf.ok) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      csrf.reason ?? "Origen inválido.",
      requestId
    );
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError(400, "INVALID_ID", "Identificador de publicación inválido.", requestId);
  }

  const ctx = await getRequestAuthContext(request);
  if (!ctx) {
    return jsonError(
      503,
      "DATA_NOT_CONFIGURED",
      "El servicio de publicaciones no está configurado en este entorno.",
      requestId
    );
  }

  if (!ctx.user) {
    return jsonError(401, "UNAUTHENTICATED", "Debés iniciar sesión.", requestId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "El cuerpo debe ser JSON válido.", requestId);
  }

  const parsed = updateListingSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      400,
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? "Datos inválidos para actualizar la publicación.",
      requestId
    );
  }

  const input = parsed.data;
  const { data, error } = await ctx.supabase
    .from("listings")
    .update({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.estimatedKg !== undefined ? { estimated_kg: input.estimatedKg } : {}),
      ...(input.units !== undefined ? { units: input.units } : {}),
      ...(input.availableFrom !== undefined
        ? { available_from: input.availableFrom }
        : {}),
      ...(input.availableTo !== undefined ? { available_to: input.availableTo } : {}),
      ...(input.expiresAt !== undefined ? { expires_at: input.expiresAt } : {}),
    })
    .eq("id", parsedId.data)
    .select(
      "id, author_id, title, description, estimated_kg, units, source_type, status, public_location, available_from, available_to, expires_at, created_at, materials(code, label, stream), listing_photos(id, moderation_status, mime, width, height)"
    )
    .maybeSingle();

  if (error) {
    return jsonFromDatabaseError(error, requestId);
  }
  if (!data) {
    return jsonError(
      404,
      "NOT_FOUND",
      "Publicación no encontrada o no editable en su estado actual.",
      requestId
    );
  }

  return jsonOk(
    {
      data: toListingPublicDto(data as unknown as RawListingRow, ctx.user.id),
    },
    requestId,
    200
  );
}
