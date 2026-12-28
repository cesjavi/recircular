import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/http/csrf";
import {
  createSupabaseBearerClient,
  createSupabaseServerClient,
  getPublicSupabaseCredentials,
} from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type {
  MemberStatus,
  OrganizationMemberRole,
  OrganizationType,
  PlatformRoleType,
  VerificationStatus,
} from "@/types";

export interface AuthenticatedMembership {
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
  verificationStatus: VerificationStatus;
  role: OrganizationMemberRole;
  status: MemberStatus;
}

export interface RequestAuthContext {
  supabase: SupabaseClient<Database>;
  user: {
    id: string;
    email: string | null;
  } | null;
  platformRoles: PlatformRoleType[];
  memberships: AuthenticatedMembership[];
}

export async function getRequestAuthContext(
  request?: NextRequest
): Promise<RequestAuthContext | null> {
  if (!getPublicSupabaseCredentials()) {
    return null;
  }

  const bearerToken = request ? extractBearerToken(request) : null;
  const supabase = bearerToken
    ? createSupabaseBearerClient(bearerToken)
    : await createSupabaseServerClient();

  const { data: userData, error: userError } = bearerToken
    ? await supabase.auth.getUser(bearerToken)
    : await supabase.auth.getUser();

  if (userError || !userData.user) {
    return {
      supabase,
      user: null,
      platformRoles: [],
      memberships: [],
    };
  }

  const user = {
    id: userData.user.id,
    email: userData.user.email ?? null,
  };

  // Autorización derivada SIEMPRE de tablas DB protegidas por RLS, nunca de user_metadata.
  const [rolesResult, membershipsResult] = await Promise.all([
    supabase
      .from("platform_roles")
      .select("role")
      .eq("user_id", user.id),
    supabase
      .from("organization_members")
      .select(
        "organization_id, role, status, organizations(name, type, verification_status)"
      )
      .eq("user_id", user.id),
  ]);

  const platformRoles: PlatformRoleType[] = (rolesResult.data ?? []).map(
    (row) => row.role
  );

  const memberships: AuthenticatedMembership[] = (membershipsResult.data ?? [])
    .map((row) => {
      const org = Array.isArray(row.organizations)
        ? row.organizations[0]
        : row.organizations;
      if (!org) return null;
      return {
        organizationId: row.organization_id,
        organizationName: org.name,
        organizationType: org.type,
        verificationStatus: org.verification_status,
        role: row.role,
        status: row.status,
      };
    })
    .filter((item): item is AuthenticatedMembership => item !== null);

  return {
    supabase,
    user,
    platformRoles,
    memberships,
  };
}

export function hasPlatformRole(
  ctx: Pick<RequestAuthContext, "platformRoles">,
  role: PlatformRoleType
): boolean {
  return ctx.platformRoles.includes(role);
}

export function isModeratorOrAdmin(
  ctx: Pick<RequestAuthContext, "platformRoles">
): boolean {
  return (
    ctx.platformRoles.includes("moderator") ||
    ctx.platformRoles.includes("admin")
  );
}

export function hasOrgRole(
  ctx: Pick<RequestAuthContext, "memberships">,
  organizationId: string,
  allowedRoles: readonly OrganizationMemberRole[]
): boolean {
  return ctx.memberships.some(
    (m) =>
      m.organizationId === organizationId &&
      m.status === "active" &&
      allowedRoles.includes(m.role)
  );
}

export function isVerifiedOrgMember(
  ctx: Pick<RequestAuthContext, "memberships">,
  organizationId: string,
  allowedRoles?: readonly OrganizationMemberRole[]
): boolean {
  return ctx.memberships.some(
    (m) =>
      m.organizationId === organizationId &&
      m.status === "active" &&
      m.verificationStatus === "verified" &&
      (!allowedRoles || allowedRoles.includes(m.role))
  );
}
