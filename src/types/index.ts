import type { Database, Json } from "./database";

export type { Database, Json };

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
export type Enums<T extends keyof Database["public"]["Enums"]> =
  Database["public"]["Enums"][T];

export type ProfileStatus = Enums<"profile_status">;
export type PlatformRoleType = Enums<"platform_role_type">;
export type OrganizationType = Enums<"organization_type">;
export type VerificationStatus = Enums<"verification_status">;
export type OrganizationMemberRole = Enums<"organization_member_role">;
export type MemberStatus = Enums<"member_status">;
export type InvitationStatus = Enums<"invitation_status">;
export type MaterialStream = Enums<"material_stream">;
export type MaterialRiskLevel = Enums<"material_risk_level">;
export type ListingSourceType = Enums<"listing_source_type">;
export type ListingStatus = Enums<"listing_status">;
export type PhotoModerationStatus = Enums<"photo_moderation_status">;
export type PickupRequestStatus = Enums<"pickup_request_status">;
export type PickupStatus = Enums<"pickup_status">;
export type MeasurementMethodType = Enums<"measurement_method_type">;
export type ReceptionStatus = Enums<"reception_status">;
export type OutboxStatus = Enums<"outbox_status">;
export type AbuseReportCategory = Enums<"abuse_report_category">;
export type AbuseReportStatus = Enums<"abuse_report_status">;
