import type {
  OrganizationMemberRole,
  PlatformRoleType,
  VerificationStatus,
} from "@/types";

export type PlatformRole = PlatformRoleType;
export type { OrganizationMemberRole };

/**
 * Guardas de navegación/UI separadas de la autorización real.
 * IMPORTANTE: la seguridad real se impone siempre en Route Handlers y RLS en PostgreSQL.
 */
export interface UiPermissionSummary {
  isAuthenticated: boolean;
  canAccessAdminPanel: boolean;
  canVerifyOrganizations: boolean;
  hasVerifiedOperationalOrg: boolean;
}

export function deriveUiPermissions(input: {
  isAuthenticated: boolean;
  platformRoles: readonly PlatformRoleType[];
  memberships: ReadonlyArray<{
    status: string;
    role: OrganizationMemberRole;
    verificationStatus: VerificationStatus;
  }>;
}): UiPermissionSummary {
  const isAdmin = input.platformRoles.includes("admin");
  const isModerator = input.platformRoles.includes("moderator");

  const hasVerifiedOperationalOrg = input.memberships.some(
    (m) =>
      m.status === "active" &&
      m.verificationStatus === "verified" &&
      (m.role === "owner" ||
        m.role === "dispatcher" ||
        m.role === "collector" ||
        m.role === "operator")
  );

  return {
    isAuthenticated: input.isAuthenticated,
    canAccessAdminPanel: input.isAuthenticated && (isAdmin || isModerator),
    canVerifyOrganizations: input.isAuthenticated && isAdmin,
    hasVerifiedOperationalOrg,
  };
}
