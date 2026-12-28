-- ============================================================================
-- ReCircular — Migración 15: Romper recursión mutua de políticas RLS entre
-- listings, listing_photos, pickup_requests y pickups mediante helpers
-- SECURITY DEFINER en esquema private (STABLE, search_path fijo).
-- ============================================================================

CREATE OR REPLACE FUNCTION private.is_listing_participant(target_listing_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM public.pickup_requests pr
     WHERE pr.listing_id = target_listing_id
       AND private.is_org_member(pr.requesting_org_id, NULL)
  )
  OR EXISTS (
    SELECT 1
      FROM public.pickups p
     WHERE p.listing_id = target_listing_id
       AND (
         p.assigned_user_id = auth.uid()
         OR private.is_org_member(p.assigned_org_id, NULL)
         OR (
           p.site_id IS NOT NULL
           AND EXISTS (
             SELECT 1
               FROM public.compost_sites cs
              WHERE cs.id = p.site_id
                AND private.is_org_member(cs.org_id, NULL)
           )
         )
       )
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.is_listing_owner_or_org_member(target_listing_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM public.listings l
     WHERE l.id = target_listing_id
       AND (
         l.author_id = auth.uid()
         OR (l.org_id IS NOT NULL AND private.is_org_member(l.org_id, NULL))
       )
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.is_listing_publicly_visible(target_listing_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM public.listings l
     WHERE l.id = target_listing_id
       AND l.status = 'published'
       AND l.expires_at > now()
  );
END;
$$;

REVOKE ALL ON FUNCTION private.is_listing_participant(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_listing_owner_or_org_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_listing_publicly_visible(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.is_listing_participant(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_listing_owner_or_org_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_listing_publicly_visible(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS listings_select_authenticated ON public.listings;
CREATE POLICY listings_select_authenticated ON public.listings
  FOR SELECT TO authenticated
  USING (
    (status = 'published' AND expires_at > now())
    OR author_id = (SELECT auth.uid())
    OR (org_id IS NOT NULL AND private.is_org_member(org_id, NULL))
    OR private.is_listing_participant(id)
    OR private.is_moderator_or_admin()
  );

DROP POLICY IF EXISTS listing_photos_select_authenticated ON public.listing_photos;
CREATE POLICY listing_photos_select_authenticated ON public.listing_photos
  FOR SELECT TO authenticated
  USING (
    (moderation_status = 'ready' AND private.is_listing_publicly_visible(listing_id))
    OR uploaded_by = (SELECT auth.uid())
    OR private.is_listing_owner_or_org_member(listing_id)
    OR private.is_moderator_or_admin()
  );

DROP POLICY IF EXISTS pickup_requests_select_participants ON public.pickup_requests;
CREATE POLICY pickup_requests_select_participants ON public.pickup_requests
  FOR SELECT TO authenticated
  USING (
    private.is_org_member(requesting_org_id, NULL)
    OR private.is_listing_owner_or_org_member(listing_id)
    OR (
      site_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.compost_sites cs
         WHERE cs.id = pickup_requests.site_id
           AND private.is_org_member(cs.org_id, NULL)
      )
    )
    OR private.is_moderator_or_admin()
  );

DROP POLICY IF EXISTS pickups_select_participants ON public.pickups;
CREATE POLICY pickups_select_participants ON public.pickups
  FOR SELECT TO authenticated
  USING (
    assigned_user_id = (SELECT auth.uid())
    OR private.is_org_member(assigned_org_id, NULL)
    OR private.is_listing_owner_or_org_member(listing_id)
    OR (
      site_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.compost_sites cs
         WHERE cs.id = pickups.site_id
           AND private.is_org_member(cs.org_id, NULL)
      )
    )
    OR private.is_moderator_or_admin()
  );
