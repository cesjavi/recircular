-- ============================================================================
-- ReCircular — Migración 05: Hardening de triggers SECURITY DEFINER,
-- optimización de políticas RLS ((SELECT auth.uid()) + split FOR ALL) y extensiones
-- ============================================================================

-- 1. Mover btree_gist al esquema extensions (relocatable = true)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
     WHERE e.extname = 'btree_gist'
       AND n.nspname = 'public'
  ) THEN
    ALTER EXTENSION btree_gist SET SCHEMA extensions;
  END IF;
END
$$;

-- 2. Revocar EXECUTE público sobre st_estimatedextent si PostGIS está en public
DO $$
BEGIN
  IF to_regprocedure('public.st_estimatedextent(text,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text) FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regprocedure('public.st_estimatedextent(text,text,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text) FROM PUBLIC, anon, authenticated';
  END IF;
  IF to_regprocedure('public.st_estimatedextent(text,text,text,boolean)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.st_estimatedextent(text, text, text, boolean) FROM PUBLIC, anon, authenticated';
  END IF;
END
$$;

-- 3. Corregir trigger de protección de saldos en site_capacity_slots:
--    usar SECURITY INVOKER para evaluar el rol real que invoca el UPDATE.
CREATE OR REPLACE FUNCTION private.prevent_direct_slot_balance_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     OR current_setting('role', true) IN ('anon', 'authenticated') THEN
    IF NEW.reserved_kg IS DISTINCT FROM OLD.reserved_kg
       OR NEW.accepted_kg IS DISTINCT FROM OLD.accepted_kg THEN
      RAISE EXCEPTION 'reserved_kg y accepted_kg solo pueden modificarse mediante RPC transaccional.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_direct_slot_balance_tampering() FROM PUBLIC;

-- 4. Corregir trigger anti-autoverificación:
--    no confiar en current_user dentro de SECURITY DEFINER (siempre es el owner).
--    Evaluar current_setting('role', true) y auth.uid().
CREATE OR REPLACE FUNCTION private.prevent_non_admin_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_admin boolean := false;
  v_active_role text := coalesce(nullif(current_setting('role', true), ''), current_user);
BEGIN
  IF v_active_role NOT IN ('anon', 'authenticated') AND auth.uid() IS NULL THEN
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

REVOKE ALL ON FUNCTION private.prevent_non_admin_verification_change() FROM PUBLIC;

-- 5. Eliminar políticas múltiples permisivas en SELECT (separar FOR ALL en INSERT/UPDATE/DELETE)
DROP POLICY IF EXISTS org_areas_write_owner_or_dispatcher ON public.organization_areas;
CREATE POLICY org_areas_insert_owner_or_dispatcher ON public.organization_areas
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
  );
CREATE POLICY org_areas_update_owner_or_dispatcher ON public.organization_areas
  FOR UPDATE TO authenticated
  USING (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
  )
  WITH CHECK (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
  );
CREATE POLICY org_areas_delete_owner_or_dispatcher ON public.organization_areas
  FOR DELETE TO authenticated
  USING (
    private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
  );

DROP POLICY IF EXISTS site_material_rules_write_operator ON public.site_material_rules;
CREATE POLICY site_material_rules_insert_operator ON public.site_material_rules
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_material_rules.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );
CREATE POLICY site_material_rules_update_operator ON public.site_material_rules
  FOR UPDATE TO authenticated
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
CREATE POLICY site_material_rules_delete_operator ON public.site_material_rules
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = site_material_rules.site_id
         AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

-- 6. Optimizar initPlan de RLS envolviendo auth.uid() en (SELECT auth.uid())
ALTER POLICY profiles_select_self_or_admin ON public.profiles
  USING (id = (SELECT auth.uid()) OR private.is_moderator_or_admin());
ALTER POLICY profiles_insert_self ON public.profiles
  WITH CHECK (id = (SELECT auth.uid()) AND status = 'active');
ALTER POLICY profiles_update_self ON public.profiles
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()) AND status = 'active');

ALTER POLICY profile_preferences_select_self ON public.profile_preferences
  USING (user_id = (SELECT auth.uid()));
ALTER POLICY profile_preferences_insert_self ON public.profile_preferences
  WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY profile_preferences_update_self ON public.profile_preferences
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY platform_roles_select_self_or_admin ON public.platform_roles
  USING (user_id = (SELECT auth.uid()) OR private.is_platform_role('admin'));

ALTER POLICY organizations_select_authenticated ON public.organizations
  USING (
    verification_status = 'verified'
    OR created_by = (SELECT auth.uid())
    OR private.is_org_member(id)
    OR private.is_moderator_or_admin()
  );
ALTER POLICY organizations_insert_pending ON public.organizations
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND verification_status = 'pending'
    AND verified_at IS NULL
    AND verified_by IS NULL
  );

ALTER POLICY org_members_select_member_or_admin ON public.organization_members
  USING (
    user_id = (SELECT auth.uid())
    OR private.is_org_member(organization_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
    OR private.is_moderator_or_admin()
  );

ALTER POLICY org_invitations_insert_owner ON public.organization_invitations
  WITH CHECK (
    invited_by = (SELECT auth.uid())
    AND private.is_org_member(organization_id, ARRAY['owner']::public.organization_member_role[])
  );

ALTER POLICY listings_select_authenticated ON public.listings
  USING (
    (status = 'published' AND expires_at > now())
    OR author_id = (SELECT auth.uid())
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
           p.assigned_user_id = (SELECT auth.uid())
           OR private.is_org_member(p.assigned_org_id)
         )
    )
    OR private.is_moderator_or_admin()
  );
ALTER POLICY listings_insert_author ON public.listings
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND status IN ('draft', 'published')
    AND (
      org_id IS NULL
      OR private.is_org_member(org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[])
    )
  );
ALTER POLICY listings_update_author_or_mod ON public.listings
  USING (
    (
      (author_id = (SELECT auth.uid()) OR (org_id IS NOT NULL AND private.is_org_member(org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])))
      AND status IN ('draft', 'published')
    )
    OR private.is_moderator_or_admin()
  )
  WITH CHECK (
    (
      (author_id = (SELECT auth.uid()) OR (org_id IS NOT NULL AND private.is_org_member(org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])))
      AND status IN ('draft', 'published', 'cancelled')
    )
    OR private.is_moderator_or_admin()
  );

ALTER POLICY listing_private_loc_insert_author ON public.listing_private_locations
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status IN ('draft', 'published')
         AND (
           l.author_id = (SELECT auth.uid())
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[]))
         )
    )
  );
ALTER POLICY listing_private_loc_update_author ON public.listing_private_locations
  USING (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status IN ('draft', 'published')
         AND (
           l.author_id = (SELECT auth.uid())
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[]))
         )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status IN ('draft', 'published')
         AND (
           l.author_id = (SELECT auth.uid())
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, ARRAY['owner','dispatcher','member']::public.organization_member_role[]))
         )
    )
  );
ALTER POLICY listing_private_loc_delete_draft_author ON public.listing_private_locations
  USING (
    EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_private_locations.listing_id
         AND l.status = 'draft'
         AND l.author_id = (SELECT auth.uid())
    )
    OR private.is_moderator_or_admin()
  );

ALTER POLICY listing_photos_select_authenticated ON public.listing_photos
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
    OR uploaded_by = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_photos.listing_id
         AND l.author_id = (SELECT auth.uid())
    )
    OR private.is_moderator_or_admin()
  );
ALTER POLICY listing_photos_insert_owner ON public.listing_photos
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND moderation_status = 'pending_sanitization'
    AND EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = listing_photos.listing_id
         AND l.author_id = (SELECT auth.uid())
         AND l.status IN ('draft', 'published')
    )
  );

ALTER POLICY pickup_requests_select_participants ON public.pickup_requests
  USING (
    private.is_org_member(requesting_org_id)
    OR EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = pickup_requests.listing_id
         AND (
           l.author_id = (SELECT auth.uid())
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
ALTER POLICY pickup_requests_insert_verified_org ON public.pickup_requests
  WITH CHECK (
    requested_by = (SELECT auth.uid())
    AND status = 'pending'
    AND reserved_kg IS NULL
    AND private.is_verified_org_member(
      requesting_org_id,
      ARRAY['owner','dispatcher']::public.organization_member_role[]
    )
  );

ALTER POLICY pickups_select_participants ON public.pickups
  USING (
    assigned_user_id = (SELECT auth.uid())
    OR private.is_org_member(assigned_org_id)
    OR EXISTS (
      SELECT 1 FROM public.listings l
       WHERE l.id = pickups.listing_id
         AND (
           l.author_id = (SELECT auth.uid())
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

ALTER POLICY receptions_select_participants ON public.receptions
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
           p.assigned_user_id = (SELECT auth.uid())
           OR private.is_org_member(p.assigned_org_id)
         )
    )
    OR EXISTS (
      SELECT 1
        FROM public.pickups p
        JOIN public.listings l ON l.id = p.listing_id
       WHERE p.id = receptions.pickup_id
         AND (
           l.author_id = (SELECT auth.uid())
           OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id))
         )
    )
    OR private.is_moderator_or_admin()
  );
ALTER POLICY receptions_insert_verified_site_operator ON public.receptions
  WITH CHECK (
    operator_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.compost_sites cs
       WHERE cs.id = receptions.site_id
         AND cs.verification_status = 'verified'
         AND private.is_verified_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
    )
  );

ALTER POLICY events_select_actor_or_admin ON public.events
  USING (actor_id = (SELECT auth.uid()) OR private.is_moderator_or_admin());

ALTER POLICY notifications_select_own ON public.notifications
  USING (user_id = (SELECT auth.uid()));
ALTER POLICY notifications_update_own_read ON public.notifications
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY abuse_reports_select_reporter_or_mod ON public.abuse_reports
  USING (reporter_id = (SELECT auth.uid()) OR private.is_moderator_or_admin());
ALTER POLICY abuse_reports_insert_authenticated ON public.abuse_reports
  WITH CHECK (
    reporter_id = (SELECT auth.uid())
    AND status = 'open'
    AND reviewed_by IS NULL
    AND resolved_at IS NULL
  );
