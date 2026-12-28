/**
 * Tipos TypeScript del esquema MVP de Supabase/PostgreSQL (sincronizados con
 * `supabase/migrations/20261228190000..190300`).
 *
 * Tras aplicar migraciones contra un proyecto Supabase enlazado o local,
 * regenerar con: `npm run db:types`.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ProfileStatus = "active" | "suspended" | "deleted";
export type PlatformRoleType = "moderator" | "admin";
export type OrganizationType =
  | "cooperative"
  | "business"
  | "condo"
  | "compost_operator"
  | "community";
export type VerificationStatus = "pending" | "verified" | "rejected" | "suspended";
export type OrganizationMemberRole =
  | "owner"
  | "dispatcher"
  | "collector"
  | "operator"
  | "member";
export type MemberStatus = "active" | "inactive" | "revoked";
export type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";
export type MaterialStream = "organic" | "dry" | "reuse";
export type MaterialRiskLevel = "low" | "medium" | "prohibited";
export type ListingSourceType =
  | "source_separated"
  | "commercial"
  | "household"
  | "street_report";
export type ListingStatus =
  | "draft"
  | "published"
  | "reserved"
  | "closed"
  | "cancelled"
  | "expired"
  | "hidden";
export type PhotoModerationStatus =
  | "pending_sanitization"
  | "ready"
  | "rejected"
  | "hidden";
export type PickupRequestStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "expired"
  | "cancelled"
  | "fulfilled";
export type PickupStatus =
  | "scheduled"
  | "assigned"
  | "collected"
  | "delivered"
  | "cancelled"
  | "exception";
export type MeasurementMethodType =
  | "estimated"
  | "scale_measured"
  | "container_volume";
export type ReceptionStatus = "accepted" | "partial" | "rejected";
export type OutboxStatus = "pending" | "processing" | "sent" | "failed" | "dead";
export type AbuseReportCategory =
  | "inappropriate"
  | "invalid_location"
  | "already_collected"
  | "contaminated"
  | "hazardous"
  | "privacy_exposure"
  | "spam";
export type AbuseReportStatus = "open" | "reviewing" | "resolved" | "dismissed";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          status: ProfileStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name: string;
          status?: ProfileStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          display_name?: string;
          status?: ProfileStatus;
          updated_at?: string;
        };
      };
      profile_preferences: {
        Row: {
          user_id: string;
          email_notifications_opt_in: boolean;
          preferred_timezone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          email_notifications_opt_in?: boolean;
          preferred_timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          email_notifications_opt_in?: boolean;
          preferred_timezone?: string;
          updated_at?: string;
        };
      };
      platform_roles: {
        Row: {
          user_id: string;
          role: PlatformRoleType;
          granted_by: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          role: PlatformRoleType;
          granted_by?: string | null;
          created_at?: string;
        };
        Update: never;
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          type: OrganizationType;
          verification_status: VerificationStatus;
          verified_at: string | null;
          verified_by: string | null;
          contact_public: Json;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          type: OrganizationType;
          verification_status?: VerificationStatus;
          verified_at?: string | null;
          verified_by?: string | null;
          contact_public?: Json;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          type?: OrganizationType;
          verification_status?: VerificationStatus;
          verified_at?: string | null;
          verified_by?: string | null;
          contact_public?: Json;
          updated_at?: string;
        };
      };
      organization_members: {
        Row: {
          organization_id: string;
          user_id: string;
          role: OrganizationMemberRole;
          status: MemberStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          user_id: string;
          role: OrganizationMemberRole;
          status?: MemberStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          role?: OrganizationMemberRole;
          status?: MemberStatus;
          updated_at?: string;
        };
      };
      organization_invitations: {
        Row: {
          id: string;
          organization_id: string;
          email: string;
          role: OrganizationMemberRole;
          token_hash: string;
          status: InvitationStatus;
          invited_by: string;
          accepted_by: string | null;
          accepted_at: string | null;
          expires_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          email: string;
          role: OrganizationMemberRole;
          token_hash: string;
          status?: InvitationStatus;
          invited_by: string;
          accepted_by?: string | null;
          accepted_at?: string | null;
          expires_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: InvitationStatus;
          accepted_by?: string | null;
          accepted_at?: string | null;
          updated_at?: string;
        };
      };
      organization_areas: {
        Row: {
          id: string;
          organization_id: string;
          label: string;
          coverage: unknown;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          label: string;
          coverage: unknown;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          label?: string;
          coverage?: unknown;
          active?: boolean;
          updated_at?: string;
        };
      };
      materials: {
        Row: {
          id: string;
          code: string;
          stream: MaterialStream;
          label: string;
          description: string | null;
          risk_level: MaterialRiskLevel;
          enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          stream: MaterialStream;
          label: string;
          description?: string | null;
          risk_level?: MaterialRiskLevel;
          enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          label?: string;
          description?: string | null;
          risk_level?: MaterialRiskLevel;
          enabled?: boolean;
          updated_at?: string;
        };
      };
      listings: {
        Row: {
          id: string;
          author_id: string;
          org_id: string | null;
          material_id: string;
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
          updated_at: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          org_id?: string | null;
          material_id: string;
          title: string;
          description?: string | null;
          estimated_kg?: number | null;
          units?: number | null;
          source_type?: ListingSourceType;
          status?: ListingStatus;
          public_location: unknown;
          available_from: string;
          available_to: string;
          expires_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          title?: string;
          description?: string | null;
          estimated_kg?: number | null;
          units?: number | null;
          status?: ListingStatus;
          public_location?: unknown;
          available_from?: string;
          available_to?: string;
          expires_at?: string;
          updated_at?: string;
        };
      };
      listing_private_locations: {
        Row: {
          listing_id: string;
          precise_location: unknown;
          address: string;
          pickup_notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          listing_id: string;
          precise_location: unknown;
          address: string;
          pickup_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          precise_location?: unknown;
          address?: string;
          pickup_notes?: string | null;
          updated_at?: string;
        };
      };
      listing_photos: {
        Row: {
          id: string;
          listing_id: string;
          uploaded_by: string;
          object_key: string;
          raw_object_key: string | null;
          mime: string;
          bytes: number;
          width: number | null;
          height: number | null;
          moderation_status: PhotoModerationStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          listing_id: string;
          uploaded_by: string;
          object_key: string;
          raw_object_key?: string | null;
          mime: string;
          bytes: number;
          width?: number | null;
          height?: number | null;
          moderation_status?: PhotoModerationStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          width?: number | null;
          height?: number | null;
          raw_object_key?: string | null;
          moderation_status?: PhotoModerationStatus;
          updated_at?: string;
        };
      };
      compost_sites: {
        Row: {
          id: string;
          org_id: string;
          name: string;
          verification_status: VerificationStatus;
          verified_at: string | null;
          verified_by: string | null;
          public_location: unknown;
          active: boolean;
          restrictions: string | null;
          operating_hours: Json;
          timezone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          org_id: string;
          name: string;
          verification_status?: VerificationStatus;
          verified_at?: string | null;
          verified_by?: string | null;
          public_location: unknown;
          active?: boolean;
          restrictions?: string | null;
          operating_hours?: Json;
          timezone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          verification_status?: VerificationStatus;
          verified_at?: string | null;
          verified_by?: string | null;
          public_location?: unknown;
          active?: boolean;
          restrictions?: string | null;
          operating_hours?: Json;
          timezone?: string;
          updated_at?: string;
        };
      };
      compost_site_private_locations: {
        Row: {
          site_id: string;
          exact_location: unknown;
          address: string;
          access_instructions: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          site_id: string;
          exact_location: unknown;
          address: string;
          access_instructions?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          exact_location?: unknown;
          address?: string;
          access_instructions?: string | null;
          updated_at?: string;
        };
      };
      site_material_rules: {
        Row: {
          id: string;
          site_id: string;
          material_id: string;
          accepted: boolean;
          max_kg_per_delivery: number | null;
          instructions: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          site_id: string;
          material_id: string;
          accepted?: boolean;
          max_kg_per_delivery?: number | null;
          instructions?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          accepted?: boolean;
          max_kg_per_delivery?: number | null;
          instructions?: string | null;
          updated_at?: string;
        };
      };
      site_capacity_slots: {
        Row: {
          id: string;
          site_id: string;
          start_at: string;
          end_at: string;
          max_kg: number;
          reserved_kg: number;
          accepted_kg: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          site_id: string;
          start_at: string;
          end_at: string;
          max_kg: number;
          reserved_kg?: number;
          accepted_kg?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          start_at?: string;
          end_at?: string;
          max_kg?: number;
          updated_at?: string;
        };
      };
      pickup_requests: {
        Row: {
          id: string;
          listing_id: string;
          requesting_org_id: string;
          requested_by: string;
          site_id: string | null;
          slot_id: string | null;
          requested_kg: number | null;
          reserved_kg: number | null;
          status: PickupRequestStatus;
          rejection_reason: string | null;
          expires_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          listing_id: string;
          requesting_org_id: string;
          requested_by: string;
          site_id?: string | null;
          slot_id?: string | null;
          requested_kg?: number | null;
          reserved_kg?: number | null;
          status?: PickupRequestStatus;
          rejection_reason?: string | null;
          expires_at: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: PickupRequestStatus;
          rejection_reason?: string | null;
          reserved_kg?: number | null;
          updated_at?: string;
        };
      };
      pickups: {
        Row: {
          id: string;
          request_id: string;
          listing_id: string;
          assigned_org_id: string;
          assigned_user_id: string | null;
          site_id: string | null;
          slot_id: string | null;
          reserved_kg: number | null;
          scheduled_from: string;
          scheduled_to: string;
          status: PickupStatus;
          collected_kg: number | null;
          measurement_method: MeasurementMethodType | null;
          collected_at: string | null;
          exception_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          request_id: string;
          listing_id: string;
          assigned_org_id: string;
          assigned_user_id?: string | null;
          site_id?: string | null;
          slot_id?: string | null;
          reserved_kg?: number | null;
          scheduled_from: string;
          scheduled_to: string;
          status?: PickupStatus;
          collected_kg?: number | null;
          measurement_method?: MeasurementMethodType | null;
          collected_at?: string | null;
          exception_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          assigned_user_id?: string | null;
          status?: PickupStatus;
          collected_kg?: number | null;
          measurement_method?: MeasurementMethodType | null;
          collected_at?: string | null;
          exception_reason?: string | null;
          updated_at?: string;
        };
      };
      receptions: {
        Row: {
          id: string;
          pickup_id: string;
          site_id: string;
          received_kg: number;
          accepted_kg: number;
          rejected_kg: number;
          status: ReceptionStatus;
          reason: string | null;
          measured_at: string;
          operator_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          pickup_id: string;
          site_id: string;
          received_kg: number;
          accepted_kg: number;
          rejected_kg: number;
          status: ReceptionStatus;
          reason?: string | null;
          measured_at?: string;
          operator_id: string;
          created_at?: string;
        };
        Update: never;
      };
      idempotency_records: {
        Row: {
          id: string;
          actor_id: string;
          operation: string;
          key: string;
          payload_hash: string;
          result_ref: string | null;
          response_code: number;
          response_body: Json | null;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id: string;
          operation: string;
          key: string;
          payload_hash: string;
          result_ref?: string | null;
          response_code: number;
          response_body?: Json | null;
          expires_at: string;
          created_at?: string;
        };
        Update: never;
      };
      events: {
        Row: {
          id: string;
          entity_type: string;
          entity_id: string;
          actor_id: string | null;
          event_type: string;
          old_status: string | null;
          new_status: string | null;
          idempotency_key: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          entity_type: string;
          entity_id: string;
          actor_id?: string | null;
          event_type: string;
          old_status?: string | null;
          new_status?: string | null;
          idempotency_key?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: never;
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          type: string;
          entity_type: string | null;
          entity_id: string | null;
          title: string;
          body: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: string;
          entity_type?: string | null;
          entity_id?: string | null;
          title: string;
          body?: string | null;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          read_at?: string | null;
        };
      };
      outbox: {
        Row: {
          id: string;
          topic: string;
          payload: Json;
          dedupe_key: string;
          status: OutboxStatus;
          attempts: number;
          next_attempt_at: string;
          locked_until: string | null;
          last_error: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          topic: string;
          payload?: Json;
          dedupe_key: string;
          status?: OutboxStatus;
          attempts?: number;
          next_attempt_at?: string;
          locked_until?: string | null;
          last_error?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: OutboxStatus;
          attempts?: number;
          next_attempt_at?: string;
          locked_until?: string | null;
          last_error?: string | null;
          updated_at?: string;
        };
      };
      abuse_reports: {
        Row: {
          id: string;
          reporter_id: string;
          listing_id: string;
          category: AbuseReportCategory;
          details: string | null;
          status: AbuseReportStatus;
          reviewed_by: string | null;
          resolution_notes: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          listing_id: string;
          category: AbuseReportCategory;
          details?: string | null;
          status?: AbuseReportStatus;
          reviewed_by?: string | null;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: AbuseReportStatus;
          reviewed_by?: string | null;
          resolution_notes?: string | null;
          resolved_at?: string | null;
          updated_at?: string;
        };
      };
      rate_limit_buckets: {
        Row: {
          key: string;
          window_started_at: string;
          hit_count: number;
          updated_at: string;
        };
        Insert: {
          key: string;
          window_started_at: string;
          hit_count: number;
          updated_at?: string;
        };
        Update: {
          window_started_at?: string;
          hit_count?: number;
          updated_at?: string;
        };
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      profile_status: ProfileStatus;
      platform_role_type: PlatformRoleType;
      organization_type: OrganizationType;
      verification_status: VerificationStatus;
      organization_member_role: OrganizationMemberRole;
      member_status: MemberStatus;
      invitation_status: InvitationStatus;
      material_stream: MaterialStream;
      material_risk_level: MaterialRiskLevel;
      listing_source_type: ListingSourceType;
      listing_status: ListingStatus;
      photo_moderation_status: PhotoModerationStatus;
      pickup_request_status: PickupRequestStatus;
      pickup_status: PickupStatus;
      measurement_method_type: MeasurementMethodType;
      reception_status: ReceptionStatus;
      outbox_status: OutboxStatus;
      abuse_report_category: AbuseReportCategory;
      abuse_report_status: AbuseReportStatus;
    };
  };
}
