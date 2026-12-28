-- ============================================================================
-- ReCircular — Migración 01: Extensiones, esquema privado y tipos enumerados
-- Fase 1 (P02) — MVP únicamente (sin tablas post-MVP de Fases 3–4)
-- Reversión / mitigación: migración fundacional; en entornos nuevos recrear DB.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- Tipos enumerados del dominio MVP
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'profile_status') THEN
    CREATE TYPE public.profile_status AS ENUM ('active', 'suspended', 'deleted');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'platform_role_type') THEN
    CREATE TYPE public.platform_role_type AS ENUM ('moderator', 'admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'organization_type') THEN
    CREATE TYPE public.organization_type AS ENUM (
      'cooperative',
      'business',
      'condo',
      'compost_operator',
      'community'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'verification_status') THEN
    CREATE TYPE public.verification_status AS ENUM (
      'pending',
      'verified',
      'rejected',
      'suspended'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'organization_member_role') THEN
    CREATE TYPE public.organization_member_role AS ENUM (
      'owner',
      'dispatcher',
      'collector',
      'operator',
      'member'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'member_status') THEN
    CREATE TYPE public.member_status AS ENUM ('active', 'inactive', 'revoked');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'invitation_status') THEN
    CREATE TYPE public.invitation_status AS ENUM (
      'pending',
      'accepted',
      'revoked',
      'expired'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'material_stream') THEN
    CREATE TYPE public.material_stream AS ENUM ('organic', 'dry', 'reuse');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'material_risk_level') THEN
    CREATE TYPE public.material_risk_level AS ENUM ('low', 'medium', 'prohibited');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'listing_source_type') THEN
    CREATE TYPE public.listing_source_type AS ENUM (
      'source_separated',
      'commercial',
      'household',
      'street_report'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'listing_status') THEN
    CREATE TYPE public.listing_status AS ENUM (
      'draft',
      'published',
      'reserved',
      'closed',
      'cancelled',
      'expired',
      'hidden'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'photo_moderation_status') THEN
    CREATE TYPE public.photo_moderation_status AS ENUM (
      'pending_sanitization',
      'ready',
      'rejected',
      'hidden'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'pickup_request_status') THEN
    CREATE TYPE public.pickup_request_status AS ENUM (
      'pending',
      'accepted',
      'rejected',
      'expired',
      'cancelled',
      'fulfilled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'pickup_status') THEN
    CREATE TYPE public.pickup_status AS ENUM (
      'scheduled',
      'assigned',
      'collected',
      'delivered',
      'cancelled',
      'exception'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'measurement_method_type') THEN
    CREATE TYPE public.measurement_method_type AS ENUM (
      'estimated',
      'scale_measured',
      'container_volume'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'reception_status') THEN
    CREATE TYPE public.reception_status AS ENUM ('accepted', 'partial', 'rejected');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'outbox_status') THEN
    CREATE TYPE public.outbox_status AS ENUM (
      'pending',
      'processing',
      'sent',
      'failed',
      'dead'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'abuse_report_category') THEN
    CREATE TYPE public.abuse_report_category AS ENUM (
      'inappropriate',
      'invalid_location',
      'already_collected',
      'contaminated',
      'hazardous',
      'privacy_exposure',
      'spam'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'abuse_report_status') THEN
    CREATE TYPE public.abuse_report_status AS ENUM (
      'open',
      'reviewing',
      'resolved',
      'dismissed'
    );
  END IF;
END
$$;
