/**
 * Guardas de navegación/UI por rol (la autorización real vive en servidor y RLS).
 * Implementación de membresías y roles verificados en P03.
 */
export type PlatformRole = "moderator" | "admin";
export type OrganizationMemberRole =
  | "owner"
  | "dispatcher"
  | "collector"
  | "operator"
  | "member";
