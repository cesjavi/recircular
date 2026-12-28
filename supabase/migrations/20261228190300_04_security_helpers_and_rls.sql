-- ============================================================================
-- ReCircular — Migración 04: Helpers de autorización, grilla pública y RLS
-- Principios:
--   - RLS habilitada en TODAS las tablas expuestas en public.
--   - Nunca confiar en user_metadata editable por el usuario.
--   - Grants mínimos explícitos por tabla y rol (anon / authenticated).
--   - Funciones SECURITY DEFINER con search_path fijo y EXECUTE revocado a PUBLIC.
-- ============================================================================

-- ============================================================================
-- 1. Funciones auxiliares de autorización y privacidad espacial
-- ============================================================================

CREATE OR REPLACE FUNCTION private.is_platform_role(target_role public.platform_role_type)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.platform_roles pr
     WHERE pr.user_id = auth.uid()
       AND pr.role = target_role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_moderator_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.platform_roles pr
     WHERE pr.user_id = auth.uid()
       AND pr.role IN ('moderator', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION private.is_org_member(
  target_org_id uuid,
  allowed_roles public.organization_member_role[] DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.organization_members om
     WHERE om.organization_id = target_org_id
       AND om.user_id = auth.uid()
       AND om.status = 'active'
       AND (allowed_roles IS NULL OR om.role = ANY(allowed_roles))
  );
$$;

CREATE OR REPLACE FUNCTION private.is_verified_org_member(
  target_org_id uuid,
  allowed_roles public.organization_member_role[] DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.organization_members om
      JOIN public.organizations o ON o.id = om.organization_id
     WHERE om.organization_id = target_org_id
       AND om.user_id = auth.uid()
       AND om.status = 'active'
       AND o.verification_status = 'verified'
       AND (allowed_roles IS NULL OR om.role = ANY(allowed_roles))
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_listing_private_location(target_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    private.is_moderator_or_admin()
    OR EXISTS (
      SELECT 1
        FROM public.listings l
       WHERE l.id = target_listing_id
         AND (
           l.author_id = auth.uid()
           OR (
             l.org_id IS NOT NULL
             AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[])
           )
         )
    )
    OR EXISTS (
      SELECT 1
        FROM public.pickups p
       WHERE p.listing_id = target_listing_id
         AND p.status IN ('scheduled', 'assigned', 'collected')
         AND (
           p.assigned_user_id = auth.uid()
           OR private.is_verified_org_member(
             p.assigned_org_id,
             ARRAY['owner','dispatcher']::public.organization_member_role[]
           )
         )
    );
$$;

CREATE OR REPLACE FUNCTION private.can_access_site_private_location(target_site_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    private.is_moderator_or_admin()
    OR EXISTS (
      SELECT 1
        FROM public.compost_sites cs
       WHERE cs.id = target_site_id
         AND private.is_org_member(
           cs.org_id,
           ARRAY['owner','operator','dispatcher']::public.organization_member_role[]
         )
    )
    OR EXISTS (
      SELECT 1
        FROM public.pickups p
       WHERE p.site_id = target_site_id
         AND p.status IN ('scheduled', 'assigned', 'collected')
         AND (
           p.assigned_user_id = auth.uid()
           OR private.is_verified_org_member(
             p.assigned_org_id,
             ARRAY['owner','dispatcher']::public.organization_member_role[]
           )
         )
    );
$$;

-- Grilla determinista de privacidad (por defecto 500 m) en EPSG:3857 -> WGS84
CREATE OR REPLACE FUNCTION private.snap_to_public_grid(
  precise_point geography(Point, 4326),
  grid_meters double precision DEFAULT 500
)
RETURNS geography(Point, 4326)
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = pg_catalog, extensions, public
AS $$
  SELECT ST_Transform(
    ST_SetSRID(
      ST_MakePoint(
        floor(ST_X(ST_Transform(precise_point::geometry, 3857)) / grid_meters) * grid_meters + (grid_meters / 2.0),
        floor(ST_Y(ST_Transform(precise_point::geometry, 3857)) / grid_meters) * grid_meters + (grid_meters / 2.0)
      ),
      3857
    ),
    4326
  )::geography(Point, 4326);
$$;

REVOKE ALL ON FUNCTION private.is_platform_role(public.platform_role_type) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_moderator_or_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_org_member(uuid, public.organization_member_role[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_verified_org_member(uuid, public.organization_member_role[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_access_listing_private_location(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_access_site_private_location(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.snap_to_public_grid(geography, double precision) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.is_platform_role(public.platform_role_type) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_moderator_or_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_org_member(uuid, public.organization_member_role[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_verified_org_member(uuid, public.organization_member_role[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_listing_private_location(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_site_private_location(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.snap_to_public_grid(geography, double precision) TO authenticated, service_role;

-- ============================================================================
-- 2. Grants mínimos explícitos (principio de menor privilegio)
-- ============================================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Lecturas públicas sanitizadas permitidas a anon
GRANT SELECT ON public.materials TO anon, authenticated;
GRANT SELECT ON public.organizations TO anon, authenticated;
GRANT SELECT ON public.organization_areas TO anon, authenticated;
GRANT SELECT ON public.listings TO anon, authenticated;
GRANT SELECT ON public.listing_photos TO anon, authenticated;
GRANT SELECT ON public.compost_sites TO anon, authenticated;
GRANT SELECT ON public.site_material_rules TO anon, authenticated;
GRANT SELECT ON public.site_capacity_slots TO anon, authenticated;

-- Operaciones permitidas a authenticated (siempre filtradas por RLS)
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profile_preferences TO authenticated;
GRANT SELECT ON public.platform_roles TO authenticated;

GRANT INSERT, UPDATE ON public.organizations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.organization_members TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.organization_invitations TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.organization_areas TO authenticated;

GRANT INSERT, UPDATE ON public.listings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.listing_private_locations TO authenticated;
GRANT INSERT, UPDATE ON public.listing_photos TO authenticated;

GRANT INSERT, UPDATE ON public.compost_sites TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.compost_site_private_locations TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.site_material_rules TO authenticated;
GRANT INSERT, UPDATE ON public.site_capacity_slots TO authenticated;

GRANT SELECT, INSERT ON public.pickup_requests TO authenticated;
GRANT SELECT ON public.pickups TO authenticated;
GRANT SELECT, INSERT ON public.receptions TO authenticated;

GRANT SELECT ON public.events TO authenticated;
GRANT SELECT, UPDATE (read_at) ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.abuse_reports TO authenticated;

-- Proteger columnas sensibles de mutación directa por rol authenticated
CREATE OR REPLACE FUNCTION private.prevent_direct_slot_balance_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NEW.reserved_kg IS DISTINCT FROM OLD.reserved_kg
     OR NEW.accepted_kg IS DISTINCT FROM OLD.accepted_kg THEN
    RAISE EXCEPTION 'reserved_kg y accepted_kg solo pueden modificarse mediante RPC transaccional.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_direct_slot_balance_tampering() FROM PUBLIC;

CREATE TRIGGER trg_site_capacity_slots_protect_balances
  BEFORE UPDATE ON public.site_capacity_slots
  FOR EACH ROW EXECUTE FUNCTION private.prevent_direct_slot_balance_tampering();

-- Tablas internas (sin acceso directo para anon ni authenticated)
-- idempotency_records, outbox, rate_limit_buckets: solo service_role / RPC controlada

-- ============================================================================
-- 3. Activación de RLS en todas las tablas de public
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_private_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compost_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compost_site_private_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_material_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_capacity_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pickup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pickups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abuse_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. Políticas RLS por tabla
-- ============================================================================

-- PROFILES
CREATE POLICY profiles_select_self_or_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR private.is_moderator_or_admin());

CREATE POLICY profiles_insert_self ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND status = 'active');

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND status = 'active');

-- PROFILE_PREFERENCES
CREATE POLICY profile_preferences_select_self ON public.profile_preferences
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY profile_preferences_insert_self ON public.profile_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY profile_preferences_update_self ON public.profile_preferences
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- PLATFORM_ROLES (solo lectura propia o admin; mutación bloqueada a authenticated)
CREATE POLICY platform_roles_select_self_or_admin ON public.platform_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR private.is_platform_role('admin'));

-- MATERIALS (catálogo público de lectura; solo habilitados para anon)
CREATE POLICY materials_select_public ON public.materials
  FOR SELECT TO anon
  USING (enabled = true);

CREATE POLICY materials_select_authenticated ON public.materials
  FOR SELECT TO authenticated
  USING (enabled = true OR private.is_moderator_or_admin());

-- ORGANIZATIONS
CREATE POLICY organizations_select_public_verified ON public.organizations
  FOR SELECT TO anon
  USING (verification_status = 'verified');

CREATE POLICY organizations_select_authenticated ON public.organizations
  FOR SELECT TO authenticated
  USING (
    verification_status = 'verified'
    OR created_by = auth.uid()
    OR private.is_org_member(id)
    OR private.is_moderator_or_admin()
  );

CREATE POLICY organizations_insert_pending ON public.organizations
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND verification_status = 'pending'
    AND verified_at IS NULL
    AND verified_by IS NULL
  );

CREATE POLICY organizations_update_owner_or_admin ON public.organizations
  FOR UPDATE TO authenticated
  USING (
    private.is_org_member(id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  )
  WITH CHECK (
    private.is_org_member(id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  );

-- ORGANIZATION_MEMBERS
CREATE POLICY org_members_select_member_or_admin ON public.organization_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
    OR private.is_moderator_or_admin()
  );

CREATE POLICY org_members_insert_owner ON public.organization_members
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  );

CREATE POLICY org_members_update_owner ON public.organization_members
  FOR UPDATE TO authenticated
  USING (
    private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  )
  WITH CHECK (
    private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  );

-- ORGANIZATION_INVITATIONS
CREATE POLICY org_invitations_select_owner_or_admin ON public.organization_invitations
  FOR SELECT TO authenticated
  USING (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  );

CREATE POLICY org_invitations_insert_owner ON public.organization_invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    invited_by = auth.uid()
    AND private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
  );

CREATE POLICY org_invitations_update_owner ON public.organization_invitations
  FOR UPDATE TO authenticated
  USING (
    private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  )
  WITH CHECK (
    private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  );

-- ORGANIZATION_AREAS
CREATE POLICY org_areas_select_public_verified ON public.organization_areas
  FOR SELECT TO anon
  USING (
    active = true
    AND EXISTS (
      SELECT 1 FROM public.organizations o
       WHERE o.id = organization_areas.organization_id
         AND o.verification_status = 'verified'
    )
  );

CREATE POLICY org_areas_select_authenticated ON public.organization_areas
  FOR SELECT TO authenticated
  USING (
    (
      active = true
      AND EXISTS (
        SELECT 1 FROM public.organizations o
         WHERE o.id = organization_areas.organization_id
           AND o.verification_status = 'verified'
      )
    )
    OR private.is_org_member(organization_id)
    OR private.is_moderator_or_admin()
  );

CREATE POLICY org_areas_write_owner_or_dispatcher ON public.organization_areas
  FOR ALL TO authenticated
  USING (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
  )
  WITH CHECK (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
  );

-- LISTINGS (solo ubicación pública derivada; sin dirección exacta)
CREATE POLICY listings_select_public ON public.listings
  FOR SELECT TO anon
  USING (status = 'published' AND expires_at > now());

CREATE POLICY listings_select_authenticated ON public.listings
  FOR SELECT TO authenticated
  USING (
    (status = 'published' AND expires_at > now())
    OR author_id = auth.uid()
    OR (org_id IS NOT NULL AND private.is_org_member(org_id))
    OR EXISTS (
      SELECT 1 FROM public.pickup_requests pr
       WHERE pr.listing_id = listings.id
         AND private.is_org_member(pr.requesting_org_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.pickups p
       WHERE p.listing_id = listings.id
         AND (
           p.assigned_user_id = auth.uid()
           OR private.is_org_member(p.assigned_org_id)
         )
    )
    OR private.is_moderator_or_admin()
  );

CREATE POLICY listings_insert_author ON public.listings
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND status IN ('draft', 'published')
    AND (
      org_id IS NULL
      OR private.is_org_member(org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[])
    )
  );

CREATE POLICY listings_update_author_or_mod ON public.listings
  FOR UPDATE TO authenticated
  USING (
    (
      (author_id = auth.uid() OR (org_id IS NOT NULL AND private.is_org_member(org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])))
      AND status IN ('draft', 'published')
    )
    OR private.is_moderator_or_admin()
  )
  WITH CHECK (
    (
      (author_id = auth.uid() OR (org_id IS NOT NULL AND private.is_org_member(org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])))
      AND status IN ('draft', 'published', 'cancelled')
    )
    OR private.is_moderator_or_admin()
  );

-- LISTING_PRIVATE_LOCATIONS (estrictamente restringido; cero acceso a anon o terceros)
CREATE POLICY listing_private_loc_select_authorized ON public.listing_private_locations
  FOR SELECT TO authenticated
  USING (private.can_access_listing_private_location(listing_id));

CREATE POLICY listing_private_loc_insert_author ON public.listing_private_locations
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status IN ('draft', 'published')
         AND (
           l.author_id = auth.uid()
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[]))
         )
    )
  );

CREATE POLICY listing_private_loc_update_author ON public.listing_private_locations
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status IN ('draft', 'published')
         AND (
           l.author_id = auth.uid()
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher']::public.organization_member_role[]))
         )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status IN ('draft', 'published')
         AND (
           l.author_id = auth.uid()
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher']::public.organization_member_role[]))
         )
    )
  );

CREATE POLICY listing_private_loc_delete_draft_author ON public.listing_private_locations
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status = 'draft'
         AND l.author_id = auth.uid()
    )
    OR private.is_moderator_or_admin()
  );

-- LISTING_PHOTOS (solo fotos saneadas 'ready' en vistas públicas)
CREATE POLICY listing_photos_select_public_ready ON public.listing_photos
  FOR SELECT TO anon
  USING (
    moderation_status = 'ready'
    AND EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_photos.listing_id
         AND l.status = 'published'
         AND l.expires_at > now()
    )
  );

CREATE POLICY listing_photos_select_authenticated ON public.listing_photos
  FOR SELECT TO authenticated
  USING (
    (
      moderation_status = 'ready'
      AND EXISTS (
        SELECT 1 FROM public.listings l
         WHERE l.id = listing_photos.listing_id
           AND l.status = 'published'
           AND l.expires_at > now()
      )
    )
    OR uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_photos.listing_id
         AND l.author_id = auth.uid()
    )
    OR private.is_moderator_or_admin()
  );

CREATE POLICY listing_photos_insert_owner ON public.listing_photos
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND moderation_status = 'pending_sanitization'
    AND EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_photos.listing_id
         AND l.author_id = auth.uid()
         AND l.status IN ('draft', 'published')
    )
  );

CREATE POLICY listing_photos_update_mod ON public.listing_photos
  FOR UPDATE TO authenticated
  USING (private.is_moderator_or_admin())
  WITH CHECK (private.is_moderator_or_admin());

-- COMPOST_SITES
CREATE POLICY compost_sites_select_public ON public.compost_sites
  FOR SELECT TO anon
  USING (verification_status = 'verified' AND active = true);

CREATE POLICY compost_sites_select_authenticated ON public.compost_sites
  FOR SELECT TO authenticated
  USING (
    (verification_status = 'verified' AND active = true)
    OR private.is_org_member(org_id)
    OR private.is_moderator_or_admin()
  );

CREATE POLICY compost_sites_insert_org_operator ON public.compost_sites
  FOR INSERT TO authenticated
  WITH CHECK (
    verification_status = 'pending'
    AND verified_at IS NULL
    AND verified_by IS NULL
    AND private.is_org_member(org_id, ARRAY['owner','operator']::public.organization_member_role[])
  );

CREATE POLICY compost_sites_update_org_or_admin ON public.compost_sites
  FOR UPDATE TO authenticated
  USING (
    private.is_org_member(org_id, ARRAY['owner','operator']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  )
  WITH CHECK (
    private.is_org_member(org_id, ARRAY['owner','operator']::public.organization_member_role[])
    OR private.is_platform_role('admin')
  );

-- COMPOST_SITE_PRIVATE_LOCATIONS
CREATE POLICY site_private_loc_select_authorized ON public.compost_site_private_locations
  FOR SELECT TO authenticated
  USING (private.can_access_site_private_location(site_id));

CREATE POLICY site_private_loc_write_operator ON public.compost_site_private_locations
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = compost_site_private_locations.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

CREATE POLICY site_private_loc_update_operator ON public.compost_site_private_locations
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = compost_site_private_locations.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = compost_site_private_locations.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

-- SITE_MATERIAL_RULES
CREATE POLICY site_material_rules_select_public ON public.site_material_rules
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_material_rules.site_id
         AND cs.verification_status = 'verified'
         AND cs.active = true
    )
  );

CREATE POLICY site_material_rules_select_authenticated ON public.site_material_rules
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_material_rules.site_id
         AND (
           (cs.verification_status = 'verified' AND cs.active = true)
           OR private.is_org_member(cs.org_id)
         )
    )
    OR private.is_moderator_or_admin()
  );

CREATE POLICY site_material_rules_write_operator ON public.site_material_rules
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_material_rules.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_material_rules.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

-- SITE_CAPACITY_SLOTS (solo sitios verificados pueden abrir cupos operativos; operadores gestionan)
CREATE POLICY site_capacity_slots_select_public ON public.site_capacity_slots
  FOR SELECT TO anon
  USING (
    end_at > now()
    AND EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_capacity_slots.site_id
         AND cs.verification_status = 'verified'
         AND cs.active = true
    )
  );

CREATE POLICY site_capacity_slots_select_authenticated ON public.site_capacity_slots
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_capacity_slots.site_id
         AND (
           (cs.verification_status = 'verified' AND cs.active = true)
           OR private.is_org_member(cs.org_id)
         )
    )
    OR private.is_moderator_or_admin()
  );

CREATE POLICY site_capacity_slots_insert_verified_operator ON public.site_capacity_slots
  FOR INSERT TO authenticated
  WITH CHECK (
    reserved_kg = 0
    AND accepted_kg = 0
    AND EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_capacity_slots.site_id
         AND cs.verification_status = 'verified'
         AND private.is_verified_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

CREATE POLICY site_capacity_slots_update_verified_operator ON public.site_capacity_slots
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_capacity_slots.site_id
         AND cs.verification_status = 'verified'
         AND private.is_verified_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_capacity_slots.site_id
         AND cs.verification_status = 'verified'
         AND private.is_verified_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

-- PICKUP_REQUESTS (gate de verificación obligatorio para solicitar retiros)
CREATE POLICY pickup_requests_select_participants ON public.pickup_requests
  FOR SELECT TO authenticated
  USING (
    private.is_org_member(requesting_org_id)
    OR EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = pickup_requests.listing_id
         AND (
           l.author_id = auth.uid()
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id))
         )
    )
    OR (
      site_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.compost_sites cs
         WHERE cs.id = pickup_requests.site_id
           AND private.is_org_member(cs.org_id)
      )
    )
    OR private.is_moderator_or_admin()
  );

CREATE POLICY pickup_requests_insert_verified_org ON public.pickup_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = auth.uid()
    AND status = 'pending'
    AND reserved_kg IS NULL
    AND private.is_verified_org_member(
      requesting_org_id,
      ARRAY['owner','dispatcher']::public.organization_member_role[]
    )
  );

-- PICKUPS (creación únicamente vía RPC transaccional; visibilidad restringida a participantes)
CREATE POLICY pickups_select_participants ON public.pickups
  FOR SELECT TO authenticated
  USING (
    assigned_user_id = auth.uid()
    OR private.is_org_member(assigned_org_id)
    OR EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = pickups.listing_id
         AND (
           l.author_id = auth.uid()
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id))
         )
    )
    OR (
      site_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.compost_sites cs
         WHERE cs.id = pickups.site_id
           AND private.is_org_member(cs.org_id)
      )
    )
    OR private.is_moderator_or_admin()
  );

-- RECEPTIONS (solo operadores verificados del sitio y participantes de lectura)
CREATE POLICY receptions_select_participants ON public.receptions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = receptions.site_id
         AND private.is_org_member(cs.org_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.pickups p
       WHERE p.id = receptions.pickup_id
         AND (
           p.assigned_user_id = auth.uid()
           OR private.is_org_member(p.assigned_org_id)
         )
    )
    OR EXISTS (
      SELECT 1
        FROM public.pickups p
        JOIN public.listings l ON l.id = p.listing_id
       WHERE p.id = receptions.pickup_id
         AND (
           l.author_id = auth.uid()
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id))
         )
    )
    OR private.is_moderator_or_admin()
  );

CREATE POLICY receptions_insert_verified_site_operator ON public.receptions
  FOR INSERT TO authenticated
  WITH CHECK (
    operator_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = receptions.site_id
         AND cs.verification_status = 'verified'
         AND private.is_verified_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

-- EVENTS (auditoría append-only; solo lectura por moderadores/admin o actor propio)
CREATE POLICY events_select_actor_or_admin ON public.events
  FOR SELECT TO authenticated
  USING (actor_id = auth.uid() OR private.is_moderator_or_admin());

-- NOTIFICATIONS
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY notifications_update_own_read ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ABUSE_REPORTS
CREATE POLICY abuse_reports_select_reporter_or_mod ON public.abuse_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR private.is_moderator_or_admin());

CREATE POLICY abuse_reports_insert_authenticated ON public.abuse_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    reporter_id = auth.uid()
    AND status = 'open'
    AND reviewed_by IS NULL
    AND resolved_at IS NULL
  );

CREATE POLICY abuse_reports_update_mod ON public.abuse_reports
  FOR UPDATE TO authenticated
  USING (private.is_moderator_or_admin())
  WITH CHECK (private.is_moderator_or_admin());
