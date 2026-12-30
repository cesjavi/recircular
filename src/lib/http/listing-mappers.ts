import {
  parsePostgisPoint,
  PUBLIC_GRID_DEFAULT_METERS,
} from "@/lib/geo/public-grid";
import type {
  ListingPhotoPublicDto,
  ListingPublicDto,
  MaterialDto,
} from "@/lib/validation/listings";
import type {
  ListingSourceType,
  ListingStatus,
  MaterialRiskLevel,
  MaterialStream,
  PhotoModerationStatus,
} from "@/types";
import type { Database } from "@/types/database";

export interface RawListingRow {
  id: string;
  author_id: string;
  title: string;
  description: string | null;
  estimated_kg: number | null;
  units: number | null;
  source_type: ListingSourceType;
  status: ListingStatus;
  public_location: unknown;
  available_from: string;
  available_to: string;
  expires_at: string;
  created_at: string;
  materials?:
    | {
        code: string;
        label: string;
        stream: MaterialStream;
      }
    | Array<{
        code: string;
        label: string;
        stream: MaterialStream;
      }>
    | null;
  listing_photos?: Array<{
    id: string;
    moderation_status: PhotoModerationStatus;
    mime: string;
    width: number | null;
    height: number | null;
  }> | null;
}

export function toMaterialDto(row: {
  id: string;
  code: string;
  stream: MaterialStream;
  label: string;
  description: string | null;
  risk_level: MaterialRiskLevel;
  enabled: boolean;
}): MaterialDto {
  return {
    id: row.id,
    code: row.code,
    stream: row.stream,
    label: row.label,
    description: row.description,
    riskLevel: row.risk_level,
    enabled: row.enabled,
  };
}

/**
 * Construye el DTO público sanitizado de una publicación.
 * Garantiza que nunca se expongan dirección, punto preciso, notas privadas ni raw_object_key.
 */
export function toListingPublicDto(
  row: RawListingRow,
  viewerUserId: string | null
): ListingPublicDto {
  const mat = Array.isArray(row.materials) ? row.materials[0] : row.materials;
  const coords = parsePostgisPoint(row.public_location);
  const isAuthor = Boolean(viewerUserId && viewerUserId === row.author_id);

  // Evaluación lazy de vencimiento para respuestas consistentes
  const isExpired =
    row.status === "published" && Date.parse(row.expires_at) <= Date.now();
  const effectiveStatus: ListingStatus = isExpired ? "expired" : row.status;

  const photos: ListingPhotoPublicDto[] = (row.listing_photos ?? [])
    .filter((photo) => photo.moderation_status === "ready" || isAuthor)
    .map((photo) => ({
      id: photo.id,
      moderationStatus: photo.moderation_status,
      mime: photo.mime,
      width: photo.width,
      height: photo.height,
    }));

  return {
    id: row.id,
    materialCode: mat?.code ?? "unknown",
    materialLabel: mat?.label ?? "Material",
    stream: mat?.stream ?? "organic",
    title: row.title,
    description: row.description,
    estimatedKg: row.estimated_kg,
    units: row.units,
    sourceType: row.source_type,
    status: effectiveStatus,
    publicLocation: coords
      ? {
          lat: coords.lat,
          lon: coords.lon,
          gridMeters: PUBLIC_GRID_DEFAULT_METERS,
        }
      : null,
    availableFrom: row.available_from,
    availableTo: row.available_to,
    expiresAt: row.expires_at,
    photos,
    isAuthor,
    createdAt: row.created_at,
  };
}

type ListingRpcRow =
  Database["public"]["Functions"]["search_public_listings"]["Returns"][number];

/** DTO público desde las filas de las RPC de búsqueda y creación (sin fotos). */
export function fromListingRpcRow(
  row: Omit<
    ListingRpcRow,
    "approx_distance_m" | "cursor_distance_m" | "author_id" | "ready_photo_count"
  >,
  isAuthor: boolean
): ListingPublicDto {
  return {
    id: row.id,
    materialCode: row.material_code,
    materialLabel: row.material_label,
    stream: row.stream,
    title: row.title,
    description: row.description,
    estimatedKg: row.estimated_kg,
    units: row.units,
    sourceType: row.source_type,
    status: row.status,
    publicLocation: {
      lat: Number(row.public_lat.toFixed(6)),
      lon: Number(row.public_lon.toFixed(6)),
      gridMeters: PUBLIC_GRID_DEFAULT_METERS,
    },
    availableFrom: row.available_from,
    availableTo: row.available_to,
    expiresAt: row.expires_at,
    photos: [],
    isAuthor,
    createdAt: row.created_at,
  };
}
