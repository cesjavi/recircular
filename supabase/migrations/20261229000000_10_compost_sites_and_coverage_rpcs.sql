-- ============================================================================
-- ReCircular — Migración 10: RPCs de composteras, capacidad segura y cobertura
-- Fase 2A (P06):
--   - public.create_compost_site_with_private_location (grilla 500 m, pending)
--   - public.admin_verify_compost_site (solo admin + org verificada + auditoría)
--   - public.upsert_organization_coverage (MultiPolygon validado con ST_IsValid)
--   - public.update_capacity_slot_safe (FOR UPDATE, no reducir max bajo compromisos)
--   - public.check_point_in_org_coverage (ST_Covers incluyendo bordes)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_compost_site_with_private_location(
  p_org_id uuid,
  p_name text,
  p_lat double precision,
  p_lon double precision,
  p_address text,
  p_access_instructions text DEFAULT NULL,
  p_restrictions text DEFAULT NULL,
  p_operating_hours jsonb DEFAULT '{}'::jsonb,
  p_timezone text DEFAULT 'America/Argentina/Buenos_Aires'
)
RETURNS TABLE (
  id uuid,
  org_id uuid,
  name text,
  verification_status public.verification_status,
  active boolean,
  restrictions text,
  operating_hours jsonb,
  timezone text,
  public_lat double precision,
  public_lon double precision,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_exact geography(Point, 4326);
  v_public geography(Point, 4326);
  v_site public.compost_sites;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_org_member(
    p_org_id,
    ARRAY['owner','operator']::public.organization_member_role[]
  ) THEN
    RAISE EXCEPTION 'Solo el propietario u operador activo de la organización puede registrar una compostera.'
      USING ERRCODE = '42501';
  END IF;

  IF p_lat IS NULL OR p_lon IS NULL OR p_lat < -85.05 OR p_lat > 85.05 OR p_lon < -180 OR p_lon > 180 THEN
    RAISE EXCEPTION 'Coordenadas WGS84 fuera de rango.'
      USING ERRCODE = '22023';
  END IF;

  v_exact := ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography(Point, 4326);
  v_public := private.snap_to_public_grid(v_exact, 500);

  INSERT INTO public.compost_sites (
    org_id,
    name,
    verification_status,
    verified_at,
    verified_by,
    public_location,
    active,
    restrictions,
    operating_hours,
    timezone
  )
  VALUES (
    p_org_id,
    btrim(p_name),
    'pending',
    NULL,
    NULL,
    v_public,
    true,
    NULLIF(btrim(COALESCE(p_restrictions, '')), ''),
    COALESCE(p_operating_hours, '{}'::jsonb),
    COALESCE(NULLIF(btrim(p_timezone), ''), 'America/Argentina/Buenos_Aires')
  )
  RETURNING * INTO v_site;

  INSERT INTO public.compost_site_private_locations (
    site_id,
    exact_location,
    address,
    access_instructions
  )
  VALUES (
    v_site.id,
    v_exact,
    btrim(p_address),
    NULLIF(btrim(COALESCE(p_access_instructions, '')), '')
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
    'compost_site',
    v_site.id,
    v_actor_id,
    'compost_site.created',
    NULL,
    'pending',
    jsonb_build_object('org_id', p_org_id)
  );

  RETURN QUERY
  SELECT
    v_site.id,
    v_site.org_id,
    v_site.name,
    v_site.verification_status,
    v_site.active,
    v_site.restrictions,
    v_site.operating_hours,
    v_site.timezone,
    ST_Y(v_site.public_location::geometry),
    ST_X(v_site.public_location::geometry),
    v_site.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_compost_site_with_private_location(
  uuid, text, double precision, double precision, text, text, text, jsonb, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_compost_site_with_private_location(
  uuid, text, double precision, double precision, text, text, text, jsonb, text
) TO authenticated;

-- Verificación administrativa auditada de compostera (solo admin; exige org verificada)
CREATE OR REPLACE FUNCTION public.admin_verify_compost_site(
  p_site_id uuid,
  p_status public.verification_status,
  p_reason text
)
RETURNS public.compost_sites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_site public.compost_sites;
  v_org_status public.verification_status;
  v_old_status public.verification_status;
  v_clean_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_member_id uuid;
BEGIN
  IF v_actor_id IS NULL OR NOT private.is_platform_role('admin') THEN
    RAISE EXCEPTION 'Solo un administrador de plataforma puede verificar composteras.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('verified', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Estado de verificación inválido.'
      USING ERRCODE = '22023';
  END IF;

  IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'Se requiere un motivo auditable (mínimo 3 caracteres).'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_site FROM public.compost_sites WHERE id = p_site_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compostera inexistente.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT o.verification_status INTO v_org_status
    FROM public.organizations o
   WHERE o.id = v_site.org_id;

  IF p_status = 'verified' AND v_org_status <> 'verified' THEN
    RAISE EXCEPTION 'No se puede verificar una compostera cuya organización aún no está verificada.'
      USING ERRCODE = '22023';
  END IF;

  v_old_status := v_site.verification_status;

  UPDATE public.compost_sites
     SET verification_status = p_status,
         verified_at = CASE WHEN p_status = 'verified' THEN now() ELSE NULL END,
         verified_by = v_actor_id
   WHERE id = p_site_id
  RETURNING * INTO v_site;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata
  )
  VALUES (
    'compost_site',
    p_site_id,
    v_actor_id,
    'compost_site.verification_updated',
    v_old_status::text,
    p_status::text,
    jsonb_build_object('reason', left(v_clean_reason, 500))
  );

  FOR v_member_id IN
    SELECT om.user_id
      FROM public.organization_members om
     WHERE om.organization_id = v_site.org_id
       AND om.role IN ('owner', 'operator')
       AND om.status = 'active'
  LOOP
    INSERT INTO public.notifications (
      user_id, type, entity_type, entity_id, title, body
    )
    VALUES (
      v_member_id,
      'compost_site_verification_updated',
      'compost_site',
      p_site_id,
      'Actualización de verificación de compostera',
      format('La compostera "%s" pasó a estado %s.', v_site.name, p_status::text)
    );
  END LOOP;

  RETURN v_site;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_verify_compost_site(uuid, public.verification_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verify_compost_site(uuid, public.verification_status, text) TO authenticated;

-- Cobertura espacial de cooperativa validada como MultiPolygon WGS84
CREATE OR REPLACE FUNCTION public.upsert_organization_coverage(
  p_organization_id uuid,
  p_label text,
  p_geojson jsonb
)
RETURNS TABLE (
  id uuid,
  organization_id uuid,
  label text,
  active boolean,
  area_km2 double precision,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_geom geometry;
  v_geog geography(MultiPolygon, 4326);
  v_row public.organization_areas;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_org_member(
    p_organization_id,
    ARRAY['owner','dispatcher']::public.organization_member_role[]
  ) THEN
    RAISE EXCEPTION 'Solo el propietario o coordinador activo puede configurar la cobertura de esta organización.'
      USING ERRCODE = '42501';
  END IF;

  BEGIN
    v_geom := ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(p_geojson::text), 4326));
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'El GeoJSON de cobertura no pudo parsearse como polígono válido.'
      USING ERRCODE = '22023';
  END;

  IF v_geom IS NULL OR ST_IsEmpty(v_geom) OR NOT ST_IsValid(v_geom) THEN
    RAISE EXCEPTION 'La geometría de cobertura está vacía o es inválida (auto-intersección).'
      USING ERRCODE = '22023';
  END IF;

  IF GeometryType(v_geom) <> 'MULTIPOLYGON' THEN
    RAISE EXCEPTION 'La cobertura debe ser un Polygon o MultiPolygon.'
      USING ERRCODE = '22023';
  END IF;

  v_geog := v_geom::geography(MultiPolygon, 4326);

  -- Desactivar coberturas anteriores de la organización y guardar la nueva versión activa
  UPDATE public.organization_areas
     SET active = false
   WHERE public.organization_areas.organization_id = p_organization_id
     AND public.organization_areas.active = true;

  INSERT INTO public.organization_areas (organization_id, label, coverage, active)
  VALUES (p_organization_id, btrim(p_label), v_geog, true)
  RETURNING * INTO v_row;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata
  )
  VALUES (
    'organization_area',
    v_row.id,
    v_actor_id,
    'organization.coverage_updated',
    NULL,
    'active',
    jsonb_build_object('organization_id', p_organization_id, 'label', v_row.label)
  );

  RETURN QUERY
  SELECT
    v_row.id,
    v_row.organization_id,
    v_row.label,
    v_row.active,
    round((ST_Area(v_row.coverage) / 1000000.0)::numeric, 3)::double precision,
    v_row.updated_at;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_organization_coverage(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_organization_coverage(uuid, text, jsonb) TO authenticated;

-- Ajuste transaccional de capacidad con bloqueo FOR UPDATE (nunca reducir max_kg bajo compromisos)
CREATE OR REPLACE FUNCTION public.update_capacity_slot_safe(
  p_slot_id uuid,
  p_max_kg numeric,
  p_start_at timestamptz DEFAULT NULL,
  p_end_at timestamptz DEFAULT NULL
)
RETURNS public.site_capacity_slots
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_slot public.site_capacity_slots;
  v_site public.compost_sites;
  v_next_start timestamptz;
  v_next_end timestamptz;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_slot
    FROM public.site_capacity_slots
   WHERE id = p_slot_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ventana de capacidad inexistente.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_site
    FROM public.compost_sites
   WHERE id = v_slot.site_id;

  IF v_site.verification_status <> 'verified'
     OR NOT private.is_verified_org_member(
       v_site.org_id,
       ARRAY['owner','operator']::public.organization_member_role[]
     ) THEN
    RAISE EXCEPTION 'Solo un operador de una compostera y organización verificadas puede modificar cupos.'
      USING ERRCODE = '42501';
  END IF;

  IF p_max_kg IS NULL OR p_max_kg <= 0 THEN
    RAISE EXCEPTION 'max_kg debe ser mayor a 0.'
      USING ERRCODE = '22023';
  END IF;

  IF p_max_kg < (v_slot.reserved_kg + v_slot.accepted_kg) THEN
    RAISE EXCEPTION 'No se puede reducir max_kg por debajo del cupo ya comprometido (reserved_kg + accepted_kg).'
      USING ERRCODE = '22023';
  END IF;

  v_next_start := COALESCE(p_start_at, v_slot.start_at);
  v_next_end := COALESCE(p_end_at, v_slot.end_at);

  IF v_next_end <= v_next_start THEN
    RAISE EXCEPTION 'La ventana horaria del slot es inválida.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.site_capacity_slots
     SET max_kg = p_max_kg,
         start_at = v_next_start,
         end_at = v_next_end
   WHERE id = p_slot_id
  RETURNING * INTO v_slot;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata
  )
  VALUES (
    'site_capacity_slot',
    p_slot_id,
    v_actor_id,
    'capacity_slot.updated',
    NULL,
    'updated',
    jsonb_build_object(
      'max_kg', v_slot.max_kg,
      'reserved_kg', v_slot.reserved_kg,
      'accepted_kg', v_slot.accepted_kg
    )
  );

  RETURN v_slot;
END;
$$;

REVOKE ALL ON FUNCTION public.update_capacity_slot_safe(uuid, numeric, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_capacity_slot_safe(uuid, numeric, timestamptz, timestamptz) TO authenticated;

-- Predicado espacial de cobertura (ST_Covers incluye bordes del polígono; AC-05)
CREATE OR REPLACE FUNCTION public.check_point_in_org_coverage(
  p_organization_id uuid,
  p_lat double precision,
  p_lon double precision
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, extensions, public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.organization_areas oa
     WHERE oa.organization_id = p_organization_id
       AND oa.active = true
       AND ST_Covers(
         oa.coverage,
         ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography(Point, 4326)
       )
  );
$$;

REVOKE ALL ON FUNCTION public.check_point_in_org_coverage(uuid, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_point_in_org_coverage(uuid, double precision, double precision) TO anon, authenticated;
