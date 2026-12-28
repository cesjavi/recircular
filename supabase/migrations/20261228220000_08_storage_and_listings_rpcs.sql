-- ============================================================================
-- ReCircular — Migración 08: Storage privado para fotos y RPCs de publicaciones
-- Fase 2A (P04):
--   - Bucket privado `listing-photos` (public = false, 10 MiB, jpeg/png/webp)
--   - Políticas RLS en `storage.objects` (aislamiento por autor en `raw/`,
--     lectura restringida en `sanitized/` únicamente si moderation_status = 'ready')
--   - RPCs transaccionales:
--       public.create_listing_with_private_location
--       public.publish_listing
--       public.cancel_listing
-- ============================================================================

-- 1. Bucket privado en Supabase Storage (nunca público)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'listing-photos',
  'listing-photos',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 10485760,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[];

-- Políticas RLS sobre storage.objects para bucket `listing-photos`
DROP POLICY IF EXISTS listing_photos_raw_insert_owner ON storage.objects;
CREATE POLICY listing_photos_raw_insert_owner ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'listing-photos'
    AND (storage.foldername(name))[1] = 'raw'
    AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
        FROM public.listings l
       WHERE l.id::text = (storage.foldername(name))[3]
         AND l.author_id = (SELECT auth.uid())
         AND l.status IN ('draft', 'published')
    )
  );

DROP POLICY IF EXISTS listing_photos_raw_select_owner_or_mod ON storage.objects;
CREATE POLICY listing_photos_raw_select_owner_or_mod ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'listing-photos'
    AND (storage.foldername(name))[1] = 'raw'
    AND (
      (storage.foldername(name))[2] = (SELECT auth.uid())::text
      OR private.is_moderator_or_admin()
    )
  );

DROP POLICY IF EXISTS listing_photos_raw_delete_owner_or_mod ON storage.objects;
CREATE POLICY listing_photos_raw_delete_owner_or_mod ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'listing-photos'
    AND (storage.foldername(name))[1] = 'raw'
    AND (
      (storage.foldername(name))[2] = (SELECT auth.uid())::text
      OR private.is_moderator_or_admin()
    )
  );

DROP POLICY IF EXISTS listing_photos_sanitized_select_authorized ON storage.objects;
CREATE POLICY listing_photos_sanitized_select_authorized ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'listing-photos'
    AND (storage.foldername(name))[1] = 'sanitized'
    AND EXISTS (
      SELECT 1
        FROM public.listing_photos lp
        JOIN public.listings l ON l.id = lp.listing_id
       WHERE lp.object_key = storage.objects.name
         AND (
           (
             lp.moderation_status = 'ready'
             AND l.status = 'published'
             AND l.expires_at > now()
           )
           OR lp.uploaded_by = (SELECT auth.uid())
           OR l.author_id = (SELECT auth.uid())
           OR private.is_moderator_or_admin()
         )
    )
  );

-- 2. RPC transaccional: crear borrador + ubicación privada + grilla pública 500m
CREATE OR REPLACE FUNCTION public.create_listing_with_private_location(
  p_material_code text,
  p_title text,
  p_description text,
  p_estimated_kg numeric,
  p_units integer,
  p_source_type public.listing_source_type,
  p_available_from timestamptz,
  p_available_to timestamptz,
  p_expires_at timestamptz,
  p_lat double precision,
  p_lon double precision,
  p_address text,
  p_pickup_notes text DEFAULT NULL,
  p_org_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  material_code text,
  material_label text,
  stream public.material_stream,
  title text,
  description text,
  estimated_kg numeric,
  units integer,
  source_type public.listing_source_type,
  status public.listing_status,
  public_lat double precision,
  public_lon double precision,
  available_from timestamptz,
  available_to timestamptz,
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_mat public.materials;
  v_precise geography(Point, 4326);
  v_public geography(Point, 4326);
  v_listing public.listings;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  IF p_lat IS NULL OR p_lon IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lon < -180 OR p_lon > 180 THEN
    RAISE EXCEPTION 'Coordenadas WGS84 fuera de rango.'
      USING ERRCODE = '22023';
  END IF;

  IF p_available_to <= p_available_from OR p_expires_at < p_available_to OR p_expires_at <= now() THEN
    RAISE EXCEPTION 'Ventana horaria o vencimiento inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF p_org_id IS NOT NULL AND NOT private.is_org_member(
    p_org_id,
    ARRAY['owner','dispatcher','member']::public.organization_member_role[]
  ) THEN
    RAISE EXCEPTION 'No tenés membresía activa para publicar en nombre de esta organización.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_mat
    FROM public.materials m
   WHERE m.code = p_material_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Material inexistente.'
      USING ERRCODE = '22023';
  END IF;

  IF v_mat.risk_level = 'prohibited' OR v_mat.enabled = false THEN
    RAISE EXCEPTION 'El material seleccionado no está admitido en ReCircular.'
      USING ERRCODE = '22023';
  END IF;

  IF v_mat.stream = 'organic' THEN
    IF p_estimated_kg IS NULL OR p_estimated_kg <= 0 THEN
      RAISE EXCEPTION 'Las publicaciones de orgánicos requieren peso estimado > 0 kg.'
        USING ERRCODE = '22023';
    END IF;
    IF p_source_type = 'street_report' THEN
      RAISE EXCEPTION 'No se admiten orgánicos recuperados de la vía pública.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Orden WGS84: lon, lat
  v_precise := ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography(Point, 4326);
  v_public := private.snap_to_public_grid(v_precise, 500);

  INSERT INTO public.listings (
    author_id,
    org_id,
    material_id,
    title,
    description,
    estimated_kg,
    units,
    source_type,
    status,
    public_location,
    available_from,
    available_to,
    expires_at
  )
  VALUES (
    v_actor_id,
    p_org_id,
    v_mat.id,
    btrim(p_title),
    NULLIF(btrim(COALESCE(p_description, '')), ''),
    p_estimated_kg,
    p_units,
    p_source_type,
    'draft',
    v_public,
    p_available_from,
    p_available_to,
    p_expires_at
  )
  RETURNING * INTO v_listing;

  INSERT INTO public.listing_private_locations (
    listing_id,
    precise_location,
    address,
    pickup_notes
  )
  VALUES (
    v_listing.id,
    v_precise,
    btrim(p_address),
    NULLIF(btrim(COALESCE(p_pickup_notes, '')), '')
  );

  INSERT INTO public.events (
    entity_type,
    entity_id,
    actor_id,
    event_type,
    old_status,
    new_status,
    metadata
  )
  VALUES (
    'listing',
    v_listing.id,
    v_actor_id,
    'listing.created',
    NULL,
    'draft',
    jsonb_build_object('material_code', v_mat.code, 'stream', v_mat.stream::text)
  );

  RETURN QUERY
  SELECT
    v_listing.id,
    v_mat.code,
    v_mat.label,
    v_mat.stream,
    v_listing.title,
    v_listing.description,
    v_listing.estimated_kg,
    v_listing.units,
    v_listing.source_type,
    v_listing.status,
    ST_Y(v_listing.public_location::geometry),
    ST_X(v_listing.public_location::geometry),
    v_listing.available_from,
    v_listing.available_to,
    v_listing.expires_at,
    v_listing.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_listing_with_private_location(
  text, text, text, numeric, integer, public.listing_source_type,
  timestamptz, timestamptz, timestamptz, double precision, double precision,
  text, text, uuid
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_listing_with_private_location(
  text, text, text, numeric, integer, public.listing_source_type,
  timestamptz, timestamptz, timestamptz, double precision, double precision,
  text, text, uuid
) TO authenticated;

-- 3. RPC transaccional: publicar borrador validando vigencia y reglas
CREATE OR REPLACE FUNCTION public.publish_listing(p_listing_id uuid)
RETURNS public.listings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_listing public.listings;
  v_mat public.materials;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_listing
    FROM public.listings
   WHERE id = p_listing_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publicación inexistente.'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    v_listing.author_id = v_actor_id
    OR (
      v_listing.org_id IS NOT NULL
      AND private.is_org_member(
        v_listing.org_id,
        ARRAY['owner','dispatcher']::public.organization_member_role[]
      )
    )
  ) THEN
    RAISE EXCEPTION 'No tenés permisos para publicar este borrador.'
      USING ERRCODE = '42501';
  END IF;

  IF v_listing.status <> 'draft' THEN
    RAISE EXCEPTION 'Solo un borrador puede pasar a publicado.'
      USING ERRCODE = '22023';
  END IF;

  IF v_listing.expires_at <= now() OR v_listing.available_to <= now() THEN
    UPDATE public.listings
       SET status = 'expired'
     WHERE id = p_listing_id;

    RAISE EXCEPTION 'La ventana de disponibilidad o vencimiento ya expiró.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_mat FROM public.materials WHERE id = v_listing.material_id;
  IF NOT FOUND OR v_mat.enabled = false OR v_mat.risk_level = 'prohibited' THEN
    RAISE EXCEPTION 'El material ya no está habilitado para publicación.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.listings
     SET status = 'published'
   WHERE id = p_listing_id
  RETURNING * INTO v_listing;

  INSERT INTO public.events (
    entity_type,
    entity_id,
    actor_id,
    event_type,
    old_status,
    new_status,
    metadata
  )
  VALUES (
    'listing',
    p_listing_id,
    v_actor_id,
    'listing.published',
    'draft',
    'published',
    '{}'::jsonb
  );

  RETURN v_listing;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_listing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_listing(uuid) TO authenticated;

-- 4. RPC transaccional: cancelar publicación en draft/published
CREATE OR REPLACE FUNCTION public.cancel_listing(
  p_listing_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS public.listings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_listing public.listings;
  v_old_status public.listing_status;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_listing
    FROM public.listings
   WHERE id = p_listing_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publicación inexistente.'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    v_listing.author_id = v_actor_id
    OR (
      v_listing.org_id IS NOT NULL
      AND private.is_org_member(
        v_listing.org_id,
        ARRAY['owner','dispatcher']::public.organization_member_role[]
      )
    )
    OR private.is_moderator_or_admin()
  ) THEN
    RAISE EXCEPTION 'No tenés permisos para cancelar esta publicación.'
      USING ERRCODE = '42501';
  END IF;

  IF v_listing.status NOT IN ('draft', 'published') THEN
    RAISE EXCEPTION 'La publicación no puede cancelarse en su estado actual.'
      USING ERRCODE = '22023';
  END IF;

  v_old_status := v_listing.status;

  UPDATE public.listings
     SET status = 'cancelled'
   WHERE id = p_listing_id
  RETURNING * INTO v_listing;

  INSERT INTO public.events (
    entity_type,
    entity_id,
    actor_id,
    event_type,
    old_status,
    new_status,
    metadata
  )
  VALUES (
    'listing',
    p_listing_id,
    v_actor_id,
    'listing.cancelled',
    v_old_status::text,
    'cancelled',
    jsonb_build_object('reason', left(COALESCE(NULLIF(btrim(p_reason), ''), 'cancelled_by_author'), 300))
  );

  RETURN v_listing;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_listing(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_listing(uuid, text) TO authenticated;
