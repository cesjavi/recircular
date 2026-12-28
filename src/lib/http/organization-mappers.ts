import type {
  OrganizationInvitationDto,
  OrganizationMemberDto,
  OrganizationPublicDto,
} from "@/lib/validation/auth-orgs";
import type { Json, Tables } from "@/types";

function toPlainObject(value: Json): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function toOrganizationPublicDto(
  row: Pick<
    Tables<"organizations">,
    "id" | "name" | "type" | "verification_status" | "verified_at" | "contact_public" | "created_at"
  >
): OrganizationPublicDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    verificationStatus: row.verification_status,
    verifiedAt: row.verified_at,
    contactPublic: toPlainObject(row.contact_public),
    createdAt: row.created_at,
  };
}

export function toOrganizationMemberDto(
  row: Pick<
    Tables<"organization_members">,
    "organization_id" | "user_id" | "role" | "status" | "created_at" | "updated_at"
  >
): OrganizationMemberDto {
  return {
    organizationId: row.organization_id,
    userId: row.user_id,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toOrganizationInvitationDto(
  row: Pick<
    Tables<"organization_invitations">,
    "id" | "organization_id" | "email" | "role" | "status" | "expires_at" | "created_at"
  >
): OrganizationInvitationDto {
  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    role: row.role,
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}
