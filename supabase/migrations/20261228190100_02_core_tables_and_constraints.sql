-- ============================================================================
-- ReCircular — Migración 02: Tablas MVP, constraints, índices GiST y triggers
-- Referencias: docs/ROADMAP.md (Sec. 5 y 6), docs/adr/0002-pickup-flow-and-capacity.md
-- ============================================================================

-- 1. Identidad, preferencias separadas y roles globales de plataforma
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 100),
  status public.profile_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.profile_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email_notifications_opt_in boolean NOT NULL DEFAULT false,
  preferred_timezone text NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.platform_roles (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.platform_role_type NOT NULL,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

-- 2. Organizaciones, membresías, invitaciones y cobertura espacial
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 140),
  type public.organization_type NOT NULL,
  verification_status public.verification_status NOT NULL DEFAULT 'pending',
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_public jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organizations_verified_metadata_chk CHECK (
    (verification_status = 'verified' AND verified_at IS NOT NULL)
    OR (verification_status <> 'verified')
  )
);

CREATE TABLE public.organization_members (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.organization_member_role NOT NULL,
  status public.member_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX organization_members_user_active_idx
  ON public.organization_members (user_id)
  WHERE status = 'active';

CREATE TABLE public.organization_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (position('@' in email) > 1 AND char_length(email) <= 254),
  role public.organization_member_role NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) >= 32),
  status public.invitation_status NOT NULL DEFAULT 'pending',
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_invitations_expiry_chk CHECK (expires_at > created_at)
);

CREATE INDEX organization_invitations_org_status_idx
  ON public.organization_invitations (organization_id, status);

CREATE TABLE public.organization_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 120),
  coverage geography(MultiPolygon, 4326) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_areas_valid_geom_chk CHECK (
    ST_IsValid(coverage::geometry) AND NOT ST_IsEmpty(coverage::geometry)
  )
);

CREATE INDEX organization_areas_coverage_gist_idx
  ON public.organization_areas USING gist (coverage);

CREATE INDEX organization_areas_org_active_idx
  ON public.organization_areas (organization_id)
  WHERE active = true;

-- 3. Catálogo de materiales
CREATE TABLE public.materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]{2,63}$'),
  stream public.material_stream NOT NULL,
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 120),
  description text,
  risk_level public.material_risk_level NOT NULL DEFAULT 'low',
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT materials_prohibited_disabled_chk CHECK (
    risk_level <> 'prohibited' OR enabled = false
  )
);

-- 4. Publicaciones públicas y ubicaciones privadas separadas
CREATE TABLE public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  material_id uuid NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 4 AND 140),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  estimated_kg numeric(12, 3) CHECK (estimated_kg IS NULL OR estimated_kg > 0),
  units integer CHECK (units IS NULL OR units > 0),
  source_type public.listing_source_type NOT NULL DEFAULT 'source_separated',
  status public.listing_status NOT NULL DEFAULT 'draft',
  public_location geography(Point, 4326) NOT NULL,
  available_from timestamptz NOT NULL,
  available_to timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT listings_window_chk CHECK (available_to > available_from),
  CONSTRAINT listings_expiry_chk CHECK (expires_at >= available_to)
);

CREATE INDEX listings_public_location_gist_idx
  ON public.listings USING gist (public_location);

CREATE INDEX listings_status_expires_idx
  ON public.listings (status, expires_at DESC);

CREATE INDEX listings_author_idx
  ON public.listings (author_id, created_at DESC);

CREATE TABLE public.listing_private_locations (
  listing_id uuid PRIMARY KEY REFERENCES public.listings(id) ON DELETE CASCADE,
  precise_location geography(Point, 4326) NOT NULL,
  address text NOT NULL CHECK (char_length(btrim(address)) BETWEEN 4 AND 240),
  pickup_notes text CHECK (pickup_notes IS NULL OR char_length(pickup_notes) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX listing_private_locations_gist_idx
  ON public.listing_private_locations USING gist (precise_location);

CREATE TABLE public.listing_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  object_key text NOT NULL UNIQUE CHECK (char_length(btrim(object_key)) BETWEEN 5 AND 300),
  raw_object_key text UNIQUE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes integer NOT NULL CHECK (bytes > 0 AND bytes <= 10485760),
  width integer CHECK (width IS NULL OR (width > 0 AND width <= 8000)),
  height integer CHECK (height IS NULL OR (height > 0 AND height <= 8000)),
  moderation_status public.photo_moderation_status NOT NULL DEFAULT 'pending_sanitization',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX listing_photos_listing_idx
  ON public.listing_photos (listing_id, moderation_status);

-- 5. Composteras / sitios receptores, reglas por material y cupos sin solapamiento
CREATE TABLE public.compost_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 140),
  verification_status public.verification_status NOT NULL DEFAULT 'pending',
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  public_location geography(Point, 4326) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  restrictions text CHECK (restrictions IS NULL OR char_length(restrictions) <= 2000),
  operating_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  timezone text NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT compost_sites_verified_metadata_chk CHECK (
    (verification_status = 'verified' AND verified_at IS NOT NULL)
    OR (verification_status <> 'verified')
  )
);

CREATE INDEX compost_sites_public_location_gist_idx
  ON public.compost_sites USING gist (public_location);

CREATE INDEX compost_sites_org_idx
  ON public.compost_sites (org_id);

CREATE TABLE public.compost_site_private_locations (
  site_id uuid PRIMARY KEY REFERENCES public.compost_sites(id) ON DELETE CASCADE,
  exact_location geography(Point, 4326) NOT NULL,
  address text NOT NULL CHECK (char_length(btrim(address)) BETWEEN 4 AND 240),
  access_instructions text CHECK (
    access_instructions IS NULL OR char_length(access_instructions) <= 800
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX compost_site_private_locations_gist_idx
  ON public.compost_site_private_locations USING gist (exact_location);

CREATE TABLE public.site_material_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.compost_sites(id) ON DELETE CASCADE,
  material_id uuid NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  accepted boolean NOT NULL DEFAULT false,
  max_kg_per_delivery numeric(12, 3) CHECK (
    max_kg_per_delivery IS NULL OR max_kg_per_delivery > 0
  ),
  instructions text CHECK (instructions IS NULL OR char_length(instructions) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, material_id)
);

CREATE TABLE public.site_capacity_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.compost_sites(id) ON DELETE CASCADE,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  max_kg numeric(12, 3) NOT NULL CHECK (max_kg > 0),
  reserved_kg numeric(12, 3) NOT NULL DEFAULT 0 CHECK (reserved_kg >= 0),
  accepted_kg numeric(12, 3) NOT NULL DEFAULT 0 CHECK (accepted_kg >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_capacity_slots_window_chk CHECK (end_at > start_at),
  CONSTRAINT site_capacity_slots_balance_chk CHECK (reserved_kg + accepted_kg <= max_kg),
  CONSTRAINT site_capacity_slots_no_overlap EXCLUDE USING gist (
    site_id WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  )
);

CREATE INDEX site_capacity_slots_site_window_idx
  ON public.site_capacity_slots (site_id, start_at, end_at);

-- 6. Solicitudes de retiro, retiros y recepciones
CREATE TABLE public.pickup_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  requesting_org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  site_id uuid REFERENCES public.compost_sites(id) ON DELETE RESTRICT,
  slot_id uuid REFERENCES public.site_capacity_slots(id) ON DELETE RESTRICT,
  requested_kg numeric(12, 3) CHECK (requested_kg IS NULL OR requested_kg > 0),
  reserved_kg numeric(12, 3) CHECK (reserved_kg IS NULL OR reserved_kg > 0),
  status public.pickup_request_status NOT NULL DEFAULT 'pending',
  rejection_reason text CHECK (
    rejection_reason IS NULL OR char_length(rejection_reason) <= 600
  ),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pickup_requests_slot_requires_site_chk CHECK (
    slot_id IS NULL OR site_id IS NOT NULL
  ),
  CONSTRAINT pickup_requests_expiry_chk CHECK (expires_at > created_at)
);

-- En MVP, a lo sumo una solicitud aceptada activa por publicación
CREATE UNIQUE INDEX pickup_requests_one_accepted_per_listing_uidx
  ON public.pickup_requests (listing_id)
  WHERE status = 'accepted';

CREATE INDEX pickup_requests_org_status_idx
  ON public.pickup_requests (requesting_org_id, status);

CREATE INDEX pickup_requests_site_status_idx
  ON public.pickup_requests (site_id, status)
  WHERE site_id IS NOT NULL;

CREATE TABLE public.pickups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.pickup_requests(id) ON DELETE RESTRICT,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  assigned_org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  assigned_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  site_id uuid REFERENCES public.compost_sites(id) ON DELETE RESTRICT,
  slot_id uuid REFERENCES public.site_capacity_slots(id) ON DELETE RESTRICT,
  reserved_kg numeric(12, 3) CHECK (reserved_kg IS NULL OR reserved_kg > 0),
  scheduled_from timestamptz NOT NULL,
  scheduled_to timestamptz NOT NULL,
  status public.pickup_status NOT NULL DEFAULT 'scheduled',
  collected_kg numeric(12, 3) CHECK (collected_kg IS NULL OR collected_kg > 0),
  measurement_method public.measurement_method_type,
  collected_at timestamptz,
  exception_reason text CHECK (
    exception_reason IS NULL OR char_length(exception_reason) <= 800
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pickups_window_chk CHECK (scheduled_to > scheduled_from),
  CONSTRAINT pickups_collected_fields_chk CHECK (
    status <> 'collected'
    OR (collected_kg IS NOT NULL AND measurement_method IS NOT NULL AND collected_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX pickups_one_active_per_listing_uidx
  ON public.pickups (listing_id)
  WHERE status IN ('scheduled', 'assigned', 'collected');

CREATE INDEX pickups_assigned_user_idx
  ON public.pickups (assigned_user_id, status)
  WHERE assigned_user_id IS NOT NULL;

CREATE INDEX pickups_org_status_idx
  ON public.pickups (assigned_org_id, status);

CREATE TABLE public.receptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pickup_id uuid NOT NULL UNIQUE REFERENCES public.pickups(id) ON DELETE RESTRICT,
  site_id uuid NOT NULL REFERENCES public.compost_sites(id) ON DELETE RESTRICT,
  received_kg numeric(12, 3) NOT NULL CHECK (received_kg > 0),
  accepted_kg numeric(12, 3) NOT NULL CHECK (accepted_kg >= 0),
  rejected_kg numeric(12, 3) NOT NULL CHECK (rejected_kg >= 0),
  status public.reception_status NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 800),
  measured_at timestamptz NOT NULL DEFAULT now(),
  operator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT receptions_weight_sum_chk CHECK (accepted_kg + rejected_kg = received_kg),
  CONSTRAINT receptions_status_coherence_chk CHECK (
    (status = 'accepted' AND rejected_kg = 0 AND accepted_kg > 0)
    OR (status = 'rejected' AND accepted_kg = 0 AND rejected_kg > 0)
    OR (status = 'partial' AND accepted_kg > 0 AND rejected_kg > 0)
  )
);

CREATE INDEX receptions_site_measured_idx
  ON public.receptions (site_id, measured_at DESC);

-- 7. Idempotencia, auditoría append-only, notificaciones, outbox, moderación y rate limit
CREATE TABLE public.idempotency_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation text NOT NULL CHECK (char_length(btrim(operation)) BETWEEN 2 AND 100),
  key text NOT NULL CHECK (char_length(btrim(key)) BETWEEN 8 AND 128),
  payload_hash text NOT NULL CHECK (char_length(btrim(payload_hash)) BETWEEN 16 AND 128),
  result_ref text,
  response_code integer NOT NULL CHECK (response_code BETWEEN 100 AND 599),
  response_body jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (actor_id, operation, key)
);

CREATE INDEX idempotency_records_expires_idx
  ON public.idempotency_records (expires_at);

CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (char_length(btrim(entity_type)) BETWEEN 2 AND 64),
  entity_id uuid NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (char_length(btrim(event_type)) BETWEEN 2 AND 80),
  old_status text,
  new_status text,
  idempotency_key text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX events_entity_idx
  ON public.events (entity_type, entity_id, created_at DESC);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (char_length(btrim(type)) BETWEEN 2 AND 80),
  entity_type text,
  entity_id uuid,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 160),
  body text CHECK (body IS NULL OR char_length(body) <= 600),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_unread_idx
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE TABLE public.outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic text NOT NULL CHECK (char_length(btrim(topic)) BETWEEN 2 AND 80),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text NOT NULL UNIQUE CHECK (char_length(btrim(dedupe_key)) BETWEEN 4 AND 200),
  status public.outbox_status NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX outbox_dispatch_idx
  ON public.outbox (status, next_attempt_at)
  WHERE status IN ('pending', 'failed');

CREATE TABLE public.abuse_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  category public.abuse_report_category NOT NULL,
  details text CHECK (details IS NULL OR char_length(details) <= 1000),
  status public.abuse_report_status NOT NULL DEFAULT 'open',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_notes text CHECK (
    resolution_notes IS NULL OR char_length(resolution_notes) <= 1000
  ),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX abuse_reports_status_idx
  ON public.abuse_reports (status, created_at DESC);

CREATE TABLE public.rate_limit_buckets (
  key text PRIMARY KEY CHECK (char_length(btrim(key)) BETWEEN 3 AND 200),
  window_started_at timestamptz NOT NULL,
  hit_count integer NOT NULL CHECK (hit_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Triggers de integridad de dominio y sellado de timestamps
-- ============================================================================

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.enforce_listing_material_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_material record;
BEGIN
  SELECT stream, risk_level, enabled
    INTO v_material
    FROM public.materials
   WHERE id = NEW.material_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Material inexistente para la publicación.'
      USING ERRCODE = '23503';
  END IF;

  IF v_material.risk_level = 'prohibited' OR v_material.enabled = false THEN
    RAISE EXCEPTION 'El material seleccionado está prohibido o deshabilitado.'
      USING ERRCODE = '22023';
  END IF;

  IF v_material.stream = 'organic' THEN
    IF NEW.estimated_kg IS NULL OR NEW.estimated_kg <= 0 THEN
      RAISE EXCEPTION 'Las publicaciones de orgánicos requieren estimated_kg > 0.'
        USING ERRCODE = '22023';
    END IF;

    IF NEW.source_type = 'street_report' THEN
      RAISE EXCEPTION 'No se admiten orgánicos recuperados de la vía pública en ReCircular.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.prevent_non_admin_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_admin boolean := false;
BEGIN
  -- Permitir servicio interno / superusuario cuando no hay rol 'authenticated' activo
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.platform_roles pr
     WHERE pr.user_id = auth.uid()
       AND pr.role = 'admin'
  ) INTO v_is_admin;

  IF TG_OP = 'INSERT' THEN
    IF NOT v_is_admin AND (
      NEW.verification_status <> 'pending'
      OR NEW.verified_at IS NOT NULL
      OR NEW.verified_by IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'No se permite autoverificación de organizaciones o sitios.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NOT v_is_admin AND (
      NEW.verification_status IS DISTINCT FROM OLD.verification_status
      OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
      OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
    ) THEN
      RAISE EXCEPTION 'Solo un administrador de plataforma puede cambiar verification_status.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.register_org_creator_as_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (NEW.id, NEW.created_by, 'owner', 'active')
  ON CONFLICT (organization_id, user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.block_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'La tabla %.% es inmutable (append-only).', TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

-- Aplicar triggers updated_at
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_profile_preferences_updated_at BEFORE UPDATE ON public.profile_preferences
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_organization_members_updated_at BEFORE UPDATE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_organization_invitations_updated_at BEFORE UPDATE ON public.organization_invitations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_organization_areas_updated_at BEFORE UPDATE ON public.organization_areas
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_materials_updated_at BEFORE UPDATE ON public.materials
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_listings_updated_at BEFORE UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_listing_private_locations_updated_at BEFORE UPDATE ON public.listing_private_locations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_listing_photos_updated_at BEFORE UPDATE ON public.listing_photos
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_compost_sites_updated_at BEFORE UPDATE ON public.compost_sites
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_compost_site_private_locations_updated_at BEFORE UPDATE ON public.compost_site_private_locations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_site_material_rules_updated_at BEFORE UPDATE ON public.site_material_rules
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_site_capacity_slots_updated_at BEFORE UPDATE ON public.site_capacity_slots
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_pickup_requests_updated_at BEFORE UPDATE ON public.pickup_requests
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_pickups_updated_at BEFORE UPDATE ON public.pickups
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_outbox_updated_at BEFORE UPDATE ON public.outbox
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_abuse_reports_updated_at BEFORE UPDATE ON public.abuse_reports
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Triggers de negocio y seguridad
CREATE TRIGGER trg_listings_material_rules
  BEFORE INSERT OR UPDATE OF material_id, estimated_kg, source_type ON public.listings
  FOR EACH ROW EXECUTE FUNCTION private.enforce_listing_material_rules();

CREATE TRIGGER trg_organizations_no_self_verify
  BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.prevent_non_admin_verification_change();

CREATE TRIGGER trg_organizations_register_owner
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.register_org_creator_as_owner();

CREATE TRIGGER trg_compost_sites_no_self_verify
  BEFORE INSERT OR UPDATE ON public.compost_sites
  FOR EACH ROW EXECUTE FUNCTION private.prevent_non_admin_verification_change();

CREATE TRIGGER trg_events_append_only
  BEFORE UPDATE OR DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION private.block_append_only_mutation();

CREATE TRIGGER trg_receptions_append_only
  BEFORE UPDATE OR DELETE ON public.receptions
  FOR EACH ROW EXECUTE FUNCTION private.block_append_only_mutation();

REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.enforce_listing_material_rules() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.prevent_non_admin_verification_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.register_org_creator_as_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.block_append_only_mutation() FROM PUBLIC;
