export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      abuse_reports: {
        Row: {
          category: Database["public"]["Enums"]["abuse_report_category"]
          created_at: string
          details: string | null
          id: string
          listing_id: string
          reporter_id: string
          resolution_notes: string | null
          resolved_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["abuse_report_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["abuse_report_category"]
          created_at?: string
          details?: string | null
          id?: string
          listing_id: string
          reporter_id: string
          resolution_notes?: string | null
          resolved_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["abuse_report_status"]
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["abuse_report_category"]
          created_at?: string
          details?: string | null
          id?: string
          listing_id?: string
          reporter_id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["abuse_report_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "abuse_reports_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      compost_batch_inputs: {
        Row: {
          allocated_kg: number
          batch_id: string
          created_at: string
          id: string
          notes: string | null
          operator_id: string
          reception_id: string
        }
        ComputedFields: never
        Insert: {
          allocated_kg: number
          batch_id: string
          created_at?: string
          id?: string
          notes?: string | null
          operator_id: string
          reception_id: string
        }
        Update: {
          allocated_kg?: number
          batch_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          operator_id?: string
          reception_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "compost_batch_inputs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "compost_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compost_batch_inputs_reception_id_fkey"
            columns: ["reception_id"]
            isOneToOne: false
            referencedRelation: "receptions"
            referencedColumns: ["id"]
          },
        ]
      }
      compost_batches: {
        Row: {
          created_at: string
          created_by: string
          exception_reason: string | null
          id: string
          notes: string | null
          output_kg: number | null
          ready_at: string | null
          reference: string
          site_id: string
          started_at: string | null
          status: string
          total_distributed_kg: number
          total_input_kg: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          exception_reason?: string | null
          id?: string
          notes?: string | null
          output_kg?: number | null
          ready_at?: string | null
          reference: string
          site_id: string
          started_at?: string | null
          status?: string
          total_distributed_kg?: number
          total_input_kg?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          exception_reason?: string | null
          id?: string
          notes?: string | null
          output_kg?: number | null
          ready_at?: string | null
          reference?: string
          site_id?: string
          started_at?: string | null
          status?: string
          total_distributed_kg?: number
          total_input_kg?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "compost_batches_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      compost_distributions: {
        Row: {
          batch_id: string
          created_at: string
          delivered_at: string
          destination: string
          destination_type: string
          id: string
          notes: string | null
          operator_id: string
          quantity_kg: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          delivered_at?: string
          destination: string
          destination_type?: string
          id?: string
          notes?: string | null
          operator_id: string
          quantity_kg: number
        }
        Update: {
          batch_id?: string
          created_at?: string
          delivered_at?: string
          destination?: string
          destination_type?: string
          id?: string
          notes?: string | null
          operator_id?: string
          quantity_kg?: number
        }
        Relationships: [
          {
            foreignKeyName: "compost_distributions_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "compost_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      compost_measurements: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          measured_at: string
          moisture_pct: number | null
          observations: string | null
          operator_id: string
          temperature_c: number | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          measured_at?: string
          moisture_pct?: number | null
          observations?: string | null
          operator_id: string
          temperature_c?: number | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          measured_at?: string
          moisture_pct?: number | null
          observations?: string | null
          operator_id?: string
          temperature_c?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "compost_measurements_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "compost_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      compost_site_private_locations: {
        Row: {
          access_instructions: string | null
          address: string
          created_at: string
          exact_location: unknown
          site_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_instructions?: string | null
          address: string
          created_at?: string
          exact_location: unknown
          site_id: string
          updated_at?: string
        }
        Update: {
          access_instructions?: string | null
          address?: string
          created_at?: string
          exact_location?: unknown
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "compost_site_private_locations_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      compost_sites: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          operating_hours: NonNullable<Json>
          org_id: string
          public_location: unknown
          restrictions: string | null
          timezone: string
          updated_at: string
          verification_status: Database["public"]["Enums"]["verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          operating_hours?: NonNullable<Json>
          org_id: string
          public_location: unknown
          restrictions?: string | null
          timezone?: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          operating_hours?: NonNullable<Json>
          org_id?: string
          public_location?: unknown
          restrictions?: string | null
          timezone?: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compost_sites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          actor_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          event_type: string
          id: string
          idempotency_key: string | null
          metadata: NonNullable<Json>
          new_status: string | null
          old_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          event_type: string
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          new_status?: string | null
          old_status?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          event_type?: string
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          new_status?: string | null
          old_status?: string | null
        }
        Relationships: []
      }
      idempotency_records: {
        Row: {
          actor_id: string
          created_at: string
          expires_at: string
          id: string
          key: string
          operation: string
          payload_hash: string
          response_body: Json | null
          response_code: number
          result_ref: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          expires_at: string
          id?: string
          key: string
          operation: string
          payload_hash: string
          response_body?: Json | null
          response_code: number
          result_ref?: string | null
        }
        Update: {
          actor_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          key?: string
          operation?: string
          payload_hash?: string
          response_body?: Json | null
          response_code?: number
          result_ref?: string | null
        }
        Relationships: []
      }
      listing_photos: {
        Row: {
          bytes: number
          created_at: string
          height: number | null
          id: string
          listing_id: string
          mime: string
          moderation_status: Database["public"]["Enums"]["photo_moderation_status"]
          object_key: string
          raw_object_key: string | null
          updated_at: string
          uploaded_by: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          bytes: number
          created_at?: string
          height?: number | null
          id?: string
          listing_id: string
          mime: string
          moderation_status?: Database["public"]["Enums"]["photo_moderation_status"]
          object_key: string
          raw_object_key?: string | null
          updated_at?: string
          uploaded_by: string
          width?: number | null
        }
        Update: {
          bytes?: number
          created_at?: string
          height?: number | null
          id?: string
          listing_id?: string
          mime?: string
          moderation_status?: Database["public"]["Enums"]["photo_moderation_status"]
          object_key?: string
          raw_object_key?: string | null
          updated_at?: string
          uploaded_by?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "listing_photos_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_private_locations: {
        Row: {
          address: string
          created_at: string
          listing_id: string
          pickup_notes: string | null
          precise_location: unknown
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          listing_id: string
          pickup_notes?: string | null
          precise_location: unknown
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          listing_id?: string
          pickup_notes?: string | null
          precise_location?: unknown
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_private_locations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          author_id: string
          available_from: string
          available_to: string
          created_at: string
          description: string | null
          estimated_kg: number | null
          expires_at: string
          id: string
          material_id: string
          org_id: string | null
          public_location: unknown
          source_type: Database["public"]["Enums"]["listing_source_type"]
          status: Database["public"]["Enums"]["listing_status"]
          title: string
          units: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          available_from: string
          available_to: string
          created_at?: string
          description?: string | null
          estimated_kg?: number | null
          expires_at: string
          id?: string
          material_id: string
          org_id?: string | null
          public_location: unknown
          source_type?: Database["public"]["Enums"]["listing_source_type"]
          status?: Database["public"]["Enums"]["listing_status"]
          title: string
          units?: number | null
          updated_at?: string
        }
        Update: {
          author_id?: string
          available_from?: string
          available_to?: string
          created_at?: string
          description?: string | null
          estimated_kg?: number | null
          expires_at?: string
          id?: string
          material_id?: string
          org_id?: string | null
          public_location?: unknown
          source_type?: Database["public"]["Enums"]["listing_source_type"]
          status?: Database["public"]["Enums"]["listing_status"]
          title?: string
          units?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listings_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          code: string
          created_at: string
          description: string | null
          enabled: boolean
          id: string
          label: string
          risk_level: Database["public"]["Enums"]["material_risk_level"]
          stream: Database["public"]["Enums"]["material_stream"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          label: string
          risk_level?: Database["public"]["Enums"]["material_risk_level"]
          stream: Database["public"]["Enums"]["material_stream"]
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          label?: string
          risk_level?: Database["public"]["Enums"]["material_risk_level"]
          stream?: Database["public"]["Enums"]["material_stream"]
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      organization_areas: {
        Row: {
          active: boolean
          coverage: unknown
          created_at: string
          id: string
          label: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          coverage: unknown
          created_at?: string
          id?: string
          label: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          coverage?: unknown
          created_at?: string
          id?: string
          label?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_areas_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["organization_member_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          status: Database["public"]["Enums"]["member_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          status?: Database["public"]["Enums"]["member_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["organization_member_role"]
          status?: Database["public"]["Enums"]["member_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          contact_public: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          name: string
          type: Database["public"]["Enums"]["organization_type"]
          updated_at: string
          verification_status: Database["public"]["Enums"]["verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          contact_public?: NonNullable<Json>
          created_at?: string
          created_by: string
          id?: string
          name: string
          type: Database["public"]["Enums"]["organization_type"]
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          contact_public?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          type?: Database["public"]["Enums"]["organization_type"]
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      outbox: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          status: Database["public"]["Enums"]["outbox_status"]
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key: string
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          status?: Database["public"]["Enums"]["outbox_status"]
          topic: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          status?: Database["public"]["Enums"]["outbox_status"]
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      pickup_requests: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          listing_id: string
          rejection_reason: string | null
          requested_by: string
          requested_kg: number | null
          requesting_org_id: string
          reserved_kg: number | null
          site_id: string | null
          slot_id: string | null
          status: Database["public"]["Enums"]["pickup_request_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          listing_id: string
          rejection_reason?: string | null
          requested_by: string
          requested_kg?: number | null
          requesting_org_id: string
          reserved_kg?: number | null
          site_id?: string | null
          slot_id?: string | null
          status?: Database["public"]["Enums"]["pickup_request_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          listing_id?: string
          rejection_reason?: string | null
          requested_by?: string
          requested_kg?: number | null
          requesting_org_id?: string
          reserved_kg?: number | null
          site_id?: string | null
          slot_id?: string | null
          status?: Database["public"]["Enums"]["pickup_request_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_requests_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_requests_requesting_org_id_fkey"
            columns: ["requesting_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_requests_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickup_requests_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "site_capacity_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      pickups: {
        Row: {
          assigned_org_id: string
          assigned_user_id: string | null
          collected_at: string | null
          collected_kg: number | null
          created_at: string
          exception_reason: string | null
          id: string
          listing_id: string
          measurement_method:
            | Database["public"]["Enums"]["measurement_method_type"]
            | null
          request_id: string
          reserved_kg: number | null
          scheduled_from: string
          scheduled_to: string
          site_id: string | null
          slot_id: string | null
          status: Database["public"]["Enums"]["pickup_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_org_id: string
          assigned_user_id?: string | null
          collected_at?: string | null
          collected_kg?: number | null
          created_at?: string
          exception_reason?: string | null
          id?: string
          listing_id: string
          measurement_method?:
            | Database["public"]["Enums"]["measurement_method_type"]
            | null
          request_id: string
          reserved_kg?: number | null
          scheduled_from: string
          scheduled_to: string
          site_id?: string | null
          slot_id?: string | null
          status?: Database["public"]["Enums"]["pickup_status"]
          updated_at?: string
        }
        Update: {
          assigned_org_id?: string
          assigned_user_id?: string | null
          collected_at?: string | null
          collected_kg?: number | null
          created_at?: string
          exception_reason?: string | null
          id?: string
          listing_id?: string
          measurement_method?:
            | Database["public"]["Enums"]["measurement_method_type"]
            | null
          request_id?: string
          reserved_kg?: number | null
          scheduled_from?: string
          scheduled_to?: string
          site_id?: string | null
          slot_id?: string | null
          status?: Database["public"]["Enums"]["pickup_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickups_assigned_org_id_fkey"
            columns: ["assigned_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "pickup_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pickups_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "site_capacity_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_roles: {
        Row: {
          created_at: string
          granted_by: string | null
          role: Database["public"]["Enums"]["platform_role_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          role: Database["public"]["Enums"]["platform_role_type"]
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          role?: Database["public"]["Enums"]["platform_role_type"]
          user_id?: string
        }
        Relationships: []
      }
      profile_preferences: {
        Row: {
          created_at: string
          email_notifications_opt_in: boolean
          preferred_timezone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_notifications_opt_in?: boolean
          preferred_timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_notifications_opt_in?: boolean
          preferred_timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          status: Database["public"]["Enums"]["profile_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id: string
          status?: Database["public"]["Enums"]["profile_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          status?: Database["public"]["Enums"]["profile_status"]
          updated_at?: string
        }
        Relationships: []
      }
      rate_limit_buckets: {
        Row: {
          hit_count: number
          key: string
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          hit_count: number
          key: string
          updated_at?: string
          window_started_at: string
        }
        Update: {
          hit_count?: number
          key?: string
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      receptions: {
        Row: {
          accepted_kg: number
          created_at: string
          id: string
          measured_at: string
          operator_id: string
          pickup_id: string
          reason: string | null
          received_kg: number
          rejected_kg: number
          site_id: string
          status: Database["public"]["Enums"]["reception_status"]
        }
        ComputedFields: never
        Insert: {
          accepted_kg: number
          created_at?: string
          id?: string
          measured_at?: string
          operator_id: string
          pickup_id: string
          reason?: string | null
          received_kg: number
          rejected_kg: number
          site_id: string
          status: Database["public"]["Enums"]["reception_status"]
        }
        Update: {
          accepted_kg?: number
          created_at?: string
          id?: string
          measured_at?: string
          operator_id?: string
          pickup_id?: string
          reason?: string | null
          received_kg?: number
          rejected_kg?: number
          site_id?: string
          status?: Database["public"]["Enums"]["reception_status"]
        }
        Relationships: [
          {
            foreignKeyName: "receptions_pickup_id_fkey"
            columns: ["pickup_id"]
            isOneToOne: true
            referencedRelation: "pickups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receptions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_occurrences: {
        Row: {
          created_at: string
          id: string
          listing_id: string
          recurring_id: string
          scheduled_for: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          listing_id: string
          recurring_id: string
          scheduled_for: string
        }
        Update: {
          created_at?: string
          id?: string
          listing_id?: string
          recurring_id?: string
          scheduled_for?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_occurrences_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: true
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_occurrences_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "recurring_pickups"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_pickup_private_locations: {
        Row: {
          address: string
          created_at: string
          pickup_notes: string | null
          precise_location: unknown
          recurring_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          pickup_notes?: string | null
          precise_location: unknown
          recurring_id: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          pickup_notes?: string | null
          precise_location?: unknown
          recurring_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_pickup_private_locations_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: true
            referencedRelation: "recurring_pickups"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_pickups: {
        Row: {
          author_id: string
          cooperative_org_id: string
          created_at: string
          days_of_week: number[]
          description: string | null
          estimated_kg: number
          id: string
          last_generated_at: string | null
          material_id: string
          next_run_at: string | null
          org_id: string | null
          public_location: unknown
          status: string
          timezone: string
          title: string
          updated_at: string
          window_end_local: string
          window_start_local: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          cooperative_org_id: string
          created_at?: string
          days_of_week: number[]
          description?: string | null
          estimated_kg: number
          id?: string
          last_generated_at?: string | null
          material_id: string
          next_run_at?: string | null
          org_id?: string | null
          public_location: unknown
          status?: string
          timezone?: string
          title: string
          updated_at?: string
          window_end_local: string
          window_start_local: string
        }
        Update: {
          author_id?: string
          cooperative_org_id?: string
          created_at?: string
          days_of_week?: number[]
          description?: string | null
          estimated_kg?: number
          id?: string
          last_generated_at?: string | null
          material_id?: string
          next_run_at?: string | null
          org_id?: string | null
          public_location?: unknown
          status?: string
          timezone?: string
          title?: string
          updated_at?: string
          window_end_local?: string
          window_start_local?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_pickups_cooperative_org_id_fkey"
            columns: ["cooperative_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_pickups_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_pickups_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      route_stops: {
        Row: {
          created_at: string
          exception_reason: string | null
          id: string
          pickup_id: string
          planned_kg: number
          route_id: string
          status: string
          stop_order: number
          updated_at: string
          window_from: string
          window_to: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exception_reason?: string | null
          id?: string
          pickup_id: string
          planned_kg: number
          route_id: string
          status?: string
          stop_order: number
          updated_at?: string
          window_from: string
          window_to: string
        }
        Update: {
          created_at?: string
          exception_reason?: string | null
          id?: string
          pickup_id?: string
          planned_kg?: number
          route_id?: string
          status?: string
          stop_order?: number
          updated_at?: string
          window_from?: string
          window_to?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_stops_pickup_id_fkey"
            columns: ["pickup_id"]
            isOneToOne: true
            referencedRelation: "pickups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_stops_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          assigned_collector_id: string | null
          collector_availability_confirmed: boolean
          collector_confirmed_at: string | null
          cooperative_org_id: string
          coordinator_id: string
          created_at: string
          id: string
          max_load_kg: number
          notes: string | null
          ordering_mode: string
          planned_load_kg: number
          service_date: string
          status: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_collector_id?: string | null
          collector_availability_confirmed?: boolean
          collector_confirmed_at?: string | null
          cooperative_org_id: string
          coordinator_id: string
          created_at?: string
          id?: string
          max_load_kg: number
          notes?: string | null
          ordering_mode?: string
          planned_load_kg?: number
          service_date: string
          status?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          assigned_collector_id?: string | null
          collector_availability_confirmed?: boolean
          collector_confirmed_at?: string | null
          cooperative_org_id?: string
          coordinator_id?: string
          created_at?: string
          id?: string
          max_load_kg?: number
          notes?: string | null
          ordering_mode?: string
          planned_load_kg?: number
          service_date?: string
          status?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "routes_cooperative_org_id_fkey"
            columns: ["cooperative_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      site_capacity_slots: {
        Row: {
          accepted_kg: number
          created_at: string
          end_at: string
          id: string
          max_kg: number
          reserved_kg: number
          site_id: string
          start_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_kg?: number
          created_at?: string
          end_at: string
          id?: string
          max_kg: number
          reserved_kg?: number
          site_id: string
          start_at: string
          updated_at?: string
        }
        Update: {
          accepted_kg?: number
          created_at?: string
          end_at?: string
          id?: string
          max_kg?: number
          reserved_kg?: number
          site_id?: string
          start_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_capacity_slots_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      site_material_rules: {
        Row: {
          accepted: boolean
          created_at: string
          id: string
          instructions: string | null
          material_id: string
          max_kg_per_delivery: number | null
          site_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted?: boolean
          created_at?: string
          id?: string
          instructions?: string | null
          material_id: string
          max_kg_per_delivery?: number | null
          site_id: string
          updated_at?: string
        }
        Update: {
          accepted?: boolean
          created_at?: string
          id?: string
          instructions?: string | null
          material_id?: string
          max_kg_per_delivery?: number | null
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_material_rules_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_material_rules_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "compost_sites"
            referencedColumns: ["id"]
          },
        ]
      }
      spatial_ref_sys: {
        Row: {
          auth_name: string | null
          auth_srid: number | null
          proj4text: string | null
          srid: number
          srtext: string | null
        }
        ComputedFields: never
        Insert: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid: number
          srtext?: string | null
        }
        Update: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid?: number
          srtext?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      geography_columns: {
        Row: {
          coord_dimension: number | null
          f_geography_column: unknown
          f_table_catalog: unknown
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      geometry_columns: {
        Row: {
          coord_dimension: number | null
          f_geometry_column: unknown
          f_table_catalog: string | null
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Update: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string }
        Returns: undefined
      }
      _postgis_index_extent: {
        Args: { col: string; tbl: unknown }
        Returns: unknown
      }
      _postgis_pgsql_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      _postgis_scripts_pgsql_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown }
        Returns: number
      }
      _postgis_stats: {
        Args: { ""?: string; att_name: string; tbl: unknown }
        Returns: string
      }
      _st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_crosses: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_intersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      _st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      _st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      _st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_sortablehash: { Args: { geom: unknown }; Returns: number }
      _st_touches: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_voronoi: {
        Args: {
          clip?: unknown
          g1: unknown
          return_polygons?: boolean
          tolerance?: number
        }
        Returns: unknown
      }
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      accept_organization_invitation: {
        Args: { p_token_hash: string }
        Returns: {
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          status: Database["public"]["Enums"]["member_status"]
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "organization_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      accept_pickup_request: {
        Args: {
          p_idempotency_key: string
          p_payload_hash: string
          p_request_id: string
        }
        Returns: Json
      }
      add_route_stop: {
        Args: { p_pickup_id: string; p_route_id: string; p_stop_order?: number }
        Returns: {
          created_at: string
          exception_reason: string | null
          id: string
          pickup_id: string
          planned_kg: number
          route_id: string
          status: string
          stop_order: number
          updated_at: string
          window_from: string
          window_to: string
        }
        SetofOptions: {
          from: "*"
          to: "route_stops"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      addauth: { Args: { "": string }; Returns: boolean }
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              new_dim: number
              new_srid_in: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
      admin_verify_compost_site: {
        Args: {
          p_reason: string
          p_site_id: string
          p_status: Database["public"]["Enums"]["verification_status"]
        }
        Returns: {
          active: boolean
          created_at: string
          id: string
          name: string
          operating_hours: NonNullable<Json>
          org_id: string
          public_location: unknown
          restrictions: string | null
          timezone: string
          updated_at: string
          verification_status: Database["public"]["Enums"]["verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "compost_sites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_verify_organization: {
        Args: {
          p_organization_id: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["verification_status"]
        }
        Returns: {
          contact_public: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          name: string
          type: Database["public"]["Enums"]["organization_type"]
          updated_at: string
          verification_status: Database["public"]["Enums"]["verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "organizations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      allocate_reception_to_batch: {
        Args: {
          p_allocated_kg: number
          p_batch_id: string
          p_idempotency_key?: string
          p_notes?: string
          p_payload_hash?: string
          p_reception_id: string
        }
        Returns: Json
      }
      assign_pickup_collector: {
        Args: { p_collector_user_id: string; p_pickup_id: string }
        Returns: {
          assigned_org_id: string
          assigned_user_id: string | null
          collected_at: string | null
          collected_kg: number | null
          created_at: string
          exception_reason: string | null
          id: string
          listing_id: string
          measurement_method:
            | Database["public"]["Enums"]["measurement_method_type"]
            | null
          request_id: string
          reserved_kg: number | null
          scheduled_from: string
          scheduled_to: string
          site_id: string | null
          slot_id: string | null
          status: Database["public"]["Enums"]["pickup_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "pickups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancel_listing: {
        Args: { p_listing_id: string; p_reason?: string }
        Returns: {
          author_id: string
          available_from: string
          available_to: string
          created_at: string
          description: string | null
          estimated_kg: number | null
          expires_at: string
          id: string
          material_id: string
          org_id: string | null
          public_location: unknown
          source_type: Database["public"]["Enums"]["listing_source_type"]
          status: Database["public"]["Enums"]["listing_status"]
          title: string
          units: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "listings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancel_pickup: {
        Args: {
          p_idempotency_key: string
          p_payload_hash: string
          p_pickup_id: string
          p_reason: string
        }
        Returns: Json
      }
      cancel_pickup_request: {
        Args: { p_reason?: string; p_request_id: string }
        Returns: {
          created_at: string
          expires_at: string
          id: string
          listing_id: string
          rejection_reason: string | null
          requested_by: string
          requested_kg: number | null
          requesting_org_id: string
          reserved_kg: number | null
          site_id: string | null
          slot_id: string | null
          status: Database["public"]["Enums"]["pickup_request_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "pickup_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_point_in_org_coverage: {
        Args: { p_lat: number; p_lon: number; p_organization_id: string }
        Returns: boolean
      }
      claim_outbox_batch: {
        Args: { p_batch_size?: number; p_lock_seconds?: number }
        Returns: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          status: Database["public"]["Enums"]["outbox_status"]
          topic: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      collect_pickup: {
        Args: {
          p_collected_kg: number
          p_idempotency_key: string
          p_measurement_method: Database["public"]["Enums"]["measurement_method_type"]
          p_payload_hash: string
          p_pickup_id: string
        }
        Returns: Json
      }
      complete_outbox_item: {
        Args: { p_error?: string; p_outbox_id: string; p_success: boolean }
        Returns: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          status: Database["public"]["Enums"]["outbox_status"]
          topic: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "outbox"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confirm_route_availability: {
        Args: { p_confirmed: boolean; p_route_id: string }
        Returns: {
          assigned_collector_id: string | null
          collector_availability_confirmed: boolean
          collector_confirmed_at: string | null
          cooperative_org_id: string
          coordinator_id: string
          created_at: string
          id: string
          max_load_kg: number
          notes: string | null
          ordering_mode: string
          planned_load_kg: number
          service_date: string
          status: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "routes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      consume_rate_limit: {
        Args: {
          p_max_hits: number
          p_scope: string
          p_subject?: string
          p_window_seconds: number
        }
        Returns: Json
      }
      create_compost_batch: {
        Args: { p_notes?: string; p_reference: string; p_site_id: string }
        Returns: {
          created_at: string
          created_by: string
          exception_reason: string | null
          id: string
          notes: string | null
          output_kg: number | null
          ready_at: string | null
          reference: string
          site_id: string
          started_at: string | null
          status: string
          total_distributed_kg: number
          total_input_kg: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "compost_batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_compost_site_with_private_location: {
        Args: {
          p_access_instructions?: string
          p_address: string
          p_lat: number
          p_lon: number
          p_name: string
          p_operating_hours?: Json
          p_org_id: string
          p_restrictions?: string
          p_timezone?: string
        }
        Returns: {
          active: boolean
          created_at: string
          id: string
          name: string
          operating_hours: Json
          org_id: string
          public_lat: number
          public_lon: number
          restrictions: string
          timezone: string
          verification_status: Database["public"]["Enums"]["verification_status"]
        }[]
      }
      create_cooperative_route: {
        Args: {
          p_assigned_collector_id?: string
          p_cooperative_org_id: string
          p_max_load_kg: number
          p_notes?: string
          p_ordering_mode?: string
          p_service_date: string
          p_timezone?: string
        }
        Returns: {
          assigned_collector_id: string | null
          collector_availability_confirmed: boolean
          collector_confirmed_at: string | null
          cooperative_org_id: string
          coordinator_id: string
          created_at: string
          id: string
          max_load_kg: number
          notes: string | null
          ordering_mode: string
          planned_load_kg: number
          service_date: string
          status: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "routes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_listing_with_private_location: {
        Args: {
          p_address: string
          p_available_from: string
          p_available_to: string
          p_description: string
          p_estimated_kg: number
          p_expires_at: string
          p_lat: number
          p_lon: number
          p_material_code: string
          p_org_id?: string
          p_pickup_notes?: string
          p_source_type: Database["public"]["Enums"]["listing_source_type"]
          p_title: string
          p_units: number
        }
        Returns: {
          available_from: string
          available_to: string
          created_at: string
          description: string
          estimated_kg: number
          expires_at: string
          id: string
          material_code: string
          material_label: string
          public_lat: number
          public_lon: number
          source_type: Database["public"]["Enums"]["listing_source_type"]
          status: Database["public"]["Enums"]["listing_status"]
          stream: Database["public"]["Enums"]["material_stream"]
          title: string
          units: number
        }[]
      }
      create_pickup_request: {
        Args: {
          p_idempotency_key: string
          p_listing_id: string
          p_payload_hash: string
          p_requested_kg: number
          p_requesting_org_id: string
          p_site_id: string
          p_slot_id: string
        }
        Returns: Json
      }
      create_recurring_pickup: {
        Args: {
          p_address: string
          p_cooperative_org_id: string
          p_days_of_week: number[]
          p_description: string
          p_estimated_kg: number
          p_lat: number
          p_lon: number
          p_material_code: string
          p_org_id?: string
          p_pickup_notes?: string
          p_timezone: string
          p_title: string
          p_window_end_local: string
          p_window_start_local: string
        }
        Returns: Json
      }
      disablelongtransactions: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { column_name: string; table_name: string }; Returns: string }
      dropgeometrytable:
        | {
            Args: {
              catalog_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string }
      enablelongtransactions: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      expire_stale_records: { Args: Record<PropertyKey, never>; Returns: Json }
      generate_recurring_occurrences_batch: {
        Args: { p_batch_size?: number; p_horizon_hours?: number }
        Returns: Json
      }
      geometry: { Args: { "": string }; Returns: unknown }
      geometry_above: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_below: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_cmp: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_contained_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_distance_box: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_distance_centroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_eq: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_ge: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_gt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_le: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_left: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_lt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overabove: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overbelow: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overleft: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overright: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_right: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_within: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geomfromewkt: { Args: { "": string }; Returns: unknown }
      get_compost_site_mass_balance: {
        Args: { p_site_id?: string }
        Returns: Json
      }
      get_impact_metrics: {
        Args: { p_from?: string; p_org_id?: string; p_to?: string }
        Returns: Json
      }
      get_listing_matching_context: {
        Args: { p_listing_id: string; p_max_distance_m?: number }
        Returns: Json
      }
      get_pickup_meeting_point: { Args: { p_pickup_id: string }; Returns: Json }
      gettransactionid: { Args: Record<PropertyKey, never>; Returns: unknown }
      longtransactionsenabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      moderate_abuse_report: {
        Args: {
          p_hide_listing?: boolean
          p_report_id: string
          p_resolution_notes: string
          p_status: Database["public"]["Enums"]["abuse_report_status"]
        }
        Returns: Json
      }
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string }
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: string
      }
      postgis_extensions_upgrade: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_full_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_geos_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_lib_build_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_lib_revision: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_lib_version: { Args: Record<PropertyKey, never>; Returns: string }
      postgis_libjson_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_liblwgeom_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_libprotobuf_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_libxml_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_proj_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_scripts_build_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_scripts_installed: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_scripts_released: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      postgis_svn_version: { Args: Record<PropertyKey, never>; Returns: string }
      postgis_type_name: {
        Args: {
          coord_dimension: number
          geomname: string
          use_new_name?: boolean
        }
        Returns: string
      }
      postgis_version: { Args: Record<PropertyKey, never>; Returns: string }
      postgis_wagyu_version: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      publish_listing: {
        Args: { p_listing_id: string }
        Returns: {
          author_id: string
          available_from: string
          available_to: string
          created_at: string
          description: string | null
          estimated_kg: number | null
          expires_at: string
          id: string
          material_id: string
          org_id: string | null
          public_location: unknown
          source_type: Database["public"]["Enums"]["listing_source_type"]
          status: Database["public"]["Enums"]["listing_status"]
          title: string
          units: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "listings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      receive_pickup: {
        Args: {
          p_accepted_kg: number
          p_idempotency_key: string
          p_payload_hash: string
          p_pickup_id: string
          p_reason: string
          p_received_kg: number
          p_rejected_kg: number
        }
        Returns: Json
      }
      record_compost_distribution: {
        Args: {
          p_batch_id: string
          p_delivered_at?: string
          p_destination: string
          p_destination_type: string
          p_idempotency_key?: string
          p_notes?: string
          p_payload_hash?: string
          p_quantity_kg: number
        }
        Returns: Json
      }
      record_compost_measurement: {
        Args: {
          p_batch_id: string
          p_measured_at?: string
          p_moisture_pct?: number
          p_observations?: string
          p_temperature_c?: number
        }
        Returns: {
          batch_id: string
          created_at: string
          id: string
          measured_at: string
          moisture_pct: number | null
          observations: string | null
          operator_id: string
          temperature_c: number | null
        }
        SetofOptions: {
          from: "*"
          to: "compost_measurements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_pickup_request: {
        Args: { p_reason: string; p_request_id: string }
        Returns: {
          created_at: string
          expires_at: string
          id: string
          listing_id: string
          rejection_reason: string | null
          requested_by: string
          requested_kg: number | null
          requesting_org_id: string
          reserved_kg: number | null
          site_id: string | null
          slot_id: string | null
          status: Database["public"]["Enums"]["pickup_request_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "pickup_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reorder_route_stops: {
        Args: {
          p_ordering_mode?: string
          p_route_id: string
          p_stop_ids: string[]
        }
        Returns: Json
      }
      report_pickup_exception: {
        Args: {
          p_idempotency_key: string
          p_payload_hash: string
          p_pickup_id: string
          p_reason: string
        }
        Returns: Json
      }
      search_public_listings: {
        Args: {
          p_cursor_distance_m?: number
          p_cursor_id?: string
          p_lat: number
          p_limit?: number
          p_lon: number
          p_material_code?: string
          p_radius_m?: number
          p_stream?: Database["public"]["Enums"]["material_stream"]
        }
        Returns: {
          approx_distance_m: number
          author_id: string
          available_from: string
          available_to: string
          created_at: string
          cursor_distance_m: number
          description: string
          estimated_kg: number
          expires_at: string
          id: string
          material_code: string
          material_label: string
          public_lat: number
          public_lon: number
          ready_photo_count: number
          source_type: Database["public"]["Enums"]["listing_source_type"]
          status: Database["public"]["Enums"]["listing_status"]
          stream: Database["public"]["Enums"]["material_stream"]
          title: string
          units: number
        }[]
      }
      st_3dclosestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3ddistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_3dlongestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmakebox: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmaxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dshortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_addpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | {
            Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }
            Returns: number
          }
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_asencodedpolyline: {
        Args: { geom: unknown; nprecision?: number }
        Returns: string
      }
      st_asewkt: { Args: { "": string }; Returns: string }
      st_asgeojson:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: {
              geom_column?: string
              maxdecimaldigits?: number
              pretty_bool?: boolean
              r: Record<string, unknown>
            }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_asgml:
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
            }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
      st_askml:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_aslatlontext: {
        Args: { geom: unknown; tmpl?: string }
        Returns: string
      }
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string }
      st_asmvtgeom: {
        Args: {
          bounds: unknown
          buffer?: number
          clip_geom?: boolean
          extent?: number
          geom: unknown
        }
        Returns: unknown
      }
      st_assvg:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_astext: { Args: { "": string }; Returns: string }
      st_astwkb:
        | {
            Args: {
              geom: unknown
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown[]
              ids: number[]
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
        Returns: string
      }
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_boundingdiagonal: {
        Args: { fits?: boolean; geom: unknown }
        Returns: unknown
      }
      st_buffer:
        | {
            Args: { geom: unknown; options?: string; radius: number }
            Returns: unknown
          }
        | {
            Args: { geom: unknown; quadsegs: number; radius: number }
            Returns: unknown
          }
      st_centroid: { Args: { "": string }; Returns: unknown }
      st_clipbybox2d: {
        Args: { box: unknown; geom: unknown }
        Returns: unknown
      }
      st_closestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_concavehull: {
        Args: {
          param_allow_holes?: boolean
          param_geom: unknown
          param_pctconvex: number
        }
        Returns: unknown
      }
      st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_coorddim: { Args: { geometry: unknown }; Returns: number }
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number }
        Returns: unknown
      }
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_disjoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_distance:
        | {
            Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }
            Returns: number
          }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | {
            Args: { geom1: unknown; geom2: unknown; radius: number }
            Returns: number
          }
      st_distancespheroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | {
            Args: { box: unknown; dx: number; dy: number; dz?: number }
            Returns: unknown
          }
        | {
            Args: {
              dm?: number
              dx: number
              dy: number
              dz?: number
              geom: unknown
            }
            Returns: unknown
          }
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown }
      st_force3dm: {
        Args: { geom: unknown; mvalue?: number }
        Returns: unknown
      }
      st_force3dz: {
        Args: { geom: unknown; zvalue?: number }
        Returns: unknown
      }
      st_force4d: {
        Args: { geom: unknown; mvalue?: number; zvalue?: number }
        Returns: unknown
      }
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | {
            Args: { area: unknown; npoints: number; seed: number }
            Returns: unknown
          }
      st_geogfromtext: { Args: { "": string }; Returns: unknown }
      st_geographyfromtext: { Args: { "": string }; Returns: unknown }
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string }
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown }
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean
          g: unknown
          max_iter?: number
          tolerance?: number
        }
        Returns: unknown
      }
      st_geometryfromtext: { Args: { "": string }; Returns: unknown }
      st_geomfromewkt: { Args: { "": string }; Returns: unknown }
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown }
      st_geomfromgml: { Args: { "": string }; Returns: unknown }
      st_geomfromkml: { Args: { "": string }; Returns: unknown }
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown }
      st_geomfromtext: { Args: { "": string }; Returns: unknown }
      st_gmltosql: { Args: { "": string }; Returns: unknown }
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean }
      st_hausdorffdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_hexagongrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_interpolatepoint: {
        Args: { line: unknown; point: unknown }
        Returns: number
      }
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown }
        Returns: Database["public"]["CompositeTypes"]["valid_detail"]
        SetofOptions: {
          from: "*"
          to: "valid_detail"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown }
      st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string }
        Returns: unknown
      }
      st_linefromtext: { Args: { "": string }; Returns: unknown }
      st_linelocatepoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown }
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number }
        Returns: unknown
      }
      st_locatebetween: {
        Args: {
          frommeasure: number
          geometry: unknown
          leftrightoffset?: number
          tomeasure: number
        }
        Returns: unknown
      }
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number }
        Returns: unknown
      }
      st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makebox2d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makeline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makevalid: {
        Args: { geom: unknown; params: string }
        Returns: unknown
      }
      st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number }
        Returns: unknown
      }
      st_mlinefromtext: { Args: { "": string }; Returns: unknown }
      st_mpointfromtext: { Args: { "": string }; Returns: unknown }
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown }
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown }
      st_multipointfromtext: { Args: { "": string }; Returns: unknown }
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown }
      st_node: { Args: { g: unknown }; Returns: unknown }
      st_normalize: { Args: { geom: unknown }; Returns: unknown }
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string }
        Returns: unknown
      }
      st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_perimeter: {
        Args: { geog: unknown; use_spheroid?: boolean }
        Returns: number
      }
      st_pointfromtext: { Args: { "": string }; Returns: unknown }
      st_pointm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
        }
        Returns: unknown
      }
      st_pointz: {
        Args: {
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_pointzm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_polyfromtext: { Args: { "": string }; Returns: unknown }
      st_polygonfromtext: { Args: { "": string }; Returns: unknown }
      st_project: {
        Args: { azimuth: number; distance: number; geog: unknown }
        Returns: unknown
      }
      st_quantizecoordinates: {
        Args: {
          g: unknown
          prec_m?: number
          prec_x: number
          prec_y?: number
          prec_z?: number
        }
        Returns: unknown
      }
      st_reduceprecision: {
        Args: { geom: unknown; gridsize: number }
        Returns: unknown
      }
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string }
      st_removerepeatedpoints: {
        Args: { geom: unknown; tolerance?: number }
        Returns: unknown
      }
      st_segmentize: {
        Args: { geog: unknown; max_segment_length: number }
        Returns: unknown
      }
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown }
      st_sharedpaths: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_shortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number }
        Returns: unknown
      }
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_squaregrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_srid:
        | { Args: { geog: unknown }; Returns: number }
        | { Args: { geom: unknown }; Returns: number }
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number }
        Returns: unknown[]
      }
      st_swapordinates: {
        Args: { geom: unknown; ords: unknown }
        Returns: unknown
      }
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_symmetricdifference: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_tileenvelope: {
        Args: {
          bounds?: unknown
          margin?: number
          x: number
          y: number
          zoom: number
        }
        Returns: unknown
      }
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_transform:
        | {
            Args: { from_proj: string; geom: unknown; to_proj: string }
            Returns: unknown
          }
        | {
            Args: { from_proj: string; geom: unknown; to_srid: number }
            Returns: unknown
          }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown }
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown }
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | {
            Args: { geom1: unknown; geom2: unknown; gridsize: number }
            Returns: unknown
          }
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown }
      st_wkttosql: { Args: { "": string }; Returns: unknown }
      st_wrapx: {
        Args: { geom: unknown; move: number; wrap: number }
        Returns: unknown
      }
      unlockrows: { Args: { "": string }; Returns: number }
      update_capacity_slot_safe: {
        Args: {
          p_end_at?: string
          p_max_kg: number
          p_slot_id: string
          p_start_at?: string
        }
        Returns: {
          accepted_kg: number
          created_at: string
          end_at: string
          id: string
          max_kg: number
          reserved_kg: number
          site_id: string
          start_at: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "site_capacity_slots"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_compost_batch_state: {
        Args: {
          p_batch_id: string
          p_output_kg?: number
          p_reason?: string
          p_status?: string
        }
        Returns: {
          created_at: string
          created_by: string
          exception_reason: string | null
          id: string
          notes: string | null
          output_kg: number | null
          ready_at: string | null
          reference: string
          site_id: string
          started_at: string | null
          status: string
          total_distributed_kg: number
          total_input_kg: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "compost_batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_recurring_pickup_state: {
        Args: {
          p_days_of_week?: number[]
          p_recurring_id: string
          p_status?: string
          p_timezone?: string
          p_window_end_local?: string
          p_window_start_local?: string
        }
        Returns: Json
      }
      updategeometrysrid: {
        Args: {
          catalogn_name: string
          column_name: string
          new_srid_in: number
          schema_name: string
          table_name: string
        }
        Returns: string
      }
      upsert_organization_coverage: {
        Args: { p_geojson: Json; p_label: string; p_organization_id: string }
        Returns: {
          active: boolean
          area_km2: number
          id: string
          label: string
          organization_id: string
          updated_at: string
        }[]
      }
    }
    Enums: {
      abuse_report_category:
        | "inappropriate"
        | "invalid_location"
        | "already_collected"
        | "contaminated"
        | "hazardous"
        | "privacy_exposure"
        | "spam"
      abuse_report_status: "open" | "reviewing" | "resolved" | "dismissed"
      invitation_status: "pending" | "accepted" | "revoked" | "expired"
      listing_source_type:
        | "source_separated"
        | "commercial"
        | "household"
        | "street_report"
      listing_status:
        | "draft"
        | "published"
        | "reserved"
        | "closed"
        | "cancelled"
        | "expired"
        | "hidden"
      material_risk_level: "low" | "medium" | "prohibited"
      material_stream: "organic" | "dry" | "reuse"
      measurement_method_type:
        | "estimated"
        | "scale_measured"
        | "container_volume"
      member_status: "active" | "inactive" | "revoked"
      organization_member_role:
        | "owner"
        | "dispatcher"
        | "collector"
        | "operator"
        | "member"
      organization_type:
        | "cooperative"
        | "business"
        | "condo"
        | "compost_operator"
        | "community"
      outbox_status: "pending" | "processing" | "sent" | "failed" | "dead"
      photo_moderation_status:
        | "pending_sanitization"
        | "ready"
        | "rejected"
        | "hidden"
      pickup_request_status:
        | "pending"
        | "accepted"
        | "rejected"
        | "expired"
        | "cancelled"
        | "fulfilled"
      pickup_status:
        | "scheduled"
        | "assigned"
        | "collected"
        | "delivered"
        | "cancelled"
        | "exception"
      platform_role_type: "moderator" | "admin"
      profile_status: "active" | "suspended" | "deleted"
      reception_status: "accepted" | "partial" | "rejected"
      verification_status: "pending" | "verified" | "rejected" | "suspended"
    }
    CompositeTypes: {
      geometry_dump: {
        path: number[] | null
        geom: unknown
      }
      valid_detail: {
        valid: boolean | null
        reason: string | null
        location: unknown
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      abuse_report_category: [
        "inappropriate",
        "invalid_location",
        "already_collected",
        "contaminated",
        "hazardous",
        "privacy_exposure",
        "spam",
      ],
      abuse_report_status: ["open", "reviewing", "resolved", "dismissed"],
      invitation_status: ["pending", "accepted", "revoked", "expired"],
      listing_source_type: [
        "source_separated",
        "commercial",
        "household",
        "street_report",
      ],
      listing_status: [
        "draft",
        "published",
        "reserved",
        "closed",
        "cancelled",
        "expired",
        "hidden",
      ],
      material_risk_level: ["low", "medium", "prohibited"],
      material_stream: ["organic", "dry", "reuse"],
      measurement_method_type: [
        "estimated",
        "scale_measured",
        "container_volume",
      ],
      member_status: ["active", "inactive", "revoked"],
      organization_member_role: [
        "owner",
        "dispatcher",
        "collector",
        "operator",
        "member",
      ],
      organization_type: [
        "cooperative",
        "business",
        "condo",
        "compost_operator",
        "community",
      ],
      outbox_status: ["pending", "processing", "sent", "failed", "dead"],
      photo_moderation_status: [
        "pending_sanitization",
        "ready",
        "rejected",
        "hidden",
      ],
      pickup_request_status: [
        "pending",
        "accepted",
        "rejected",
        "expired",
        "cancelled",
        "fulfilled",
      ],
      pickup_status: [
        "scheduled",
        "assigned",
        "collected",
        "delivered",
        "cancelled",
        "exception",
      ],
      platform_role_type: ["moderator", "admin"],
      profile_status: ["active", "suspended", "deleted"],
      reception_status: ["accepted", "partial", "rejected"],
      verification_status: ["pending", "verified", "rejected", "suspended"],
    },
  },
} as const
