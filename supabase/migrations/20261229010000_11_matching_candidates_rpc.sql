-- ============================================================================
-- ReCircular — Migración 11: RPC de lectura de candidatos para matching (P07)
-- Fase 2A (P07 — Motor de matching determinista):
--   - public.get_listing_matching_context(p_listing_id uuid, p_max_distance_m int)
--   - Solo lectura (STABLE): jamás reserva cupo ni crea solicitudes.
--   - Opera estrictamente sobre public_location (grilla 500 m) y cuantiza distancias
--     en bandas de 100 m para evitar triangulación (AC-04).
--   - Evalúa cobertura territorial de organizaciones verificadas con ST_Covers
--     (incluye bordes exactos, AC-05).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_listing_matching_context(
  p_listing_id uuid,
  p_max_distance_m integer DEFAULT 10000
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id       uuid := auth.uid();
  v_now            timestamptz := now();
  v_listing        record;
  v_is_author      boolean;
  v_is_staff       boolean;
  v_in_verif_org   boolean;
  v_has_accepted   boolean;
  v_covering_orgs  jsonb;
  v_sites          jsonb;
  v_verified_count integer;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  IF p_max_distance_m IS NULL OR p_max_distance_m < 100 OR p_max_distance_m > 25000 THEN
    RAISE EXCEPTION 'La distancia máxima de matching debe estar entre 100 y 25000 metros.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    l.id,
    l.author_id,
    l.status,
    l.material_id,
    m.code AS material_code,
    m.label AS material_label,
    m.enabled AS material_enabled,
    m.stream,
    l.source_type,
    l.estimated_kg,
    l.public_location,
    l.available_from,
    l.available_to,
    l.expires_at
  INTO v_listing
  FROM public.listings l
  JOIN public.materials m ON m.id = l.material_id
  WHERE l.id = p_listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publicación no encontrada.'
      USING ERRCODE = 'P0002';
  END IF;

  v_is_author := (v_listing.author_id = v_actor_id);
  v_is_staff := private.is_moderator_or_admin();
  v_in_verif_org := EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.organizations o ON o.id = om.organization_id
    WHERE om.user_id = v_actor_id
      AND om.status = 'active'
      AND o.verification_status = 'verified'
  );

  IF NOT (v_is_author OR v_is_staff OR v_in_verif_org) THEN
    RAISE EXCEPTION 'Solo el autor de la publicación o un miembro de una organización verificada puede consultar sitios compatibles.'
      USING ERRCODE = '42501';
  END IF;

  -- Terceros no pueden inspeccionar borradores ajenos
  IF v_listing.status = 'draft' AND NOT (v_is_author OR v_is_staff) THEN
    RAISE EXCEPTION 'Publicación no encontrada.'
      USING ERRCODE = 'P0002';
  END IF;

  v_has_accepted := EXISTS (
    SELECT 1
    FROM public.pickup_requests pr
    WHERE pr.listing_id = v_listing.id
      AND pr.status = 'accepted'
  );

  -- Organizaciones verificadas con cobertura territorial activa que cubre public_location (ST_Covers incluye bordes)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'name', sub.name,
        'type', sub.type,
        'coverageLabel', sub.coverage_label
      )
      ORDER BY sub.name ASC, sub.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_covering_orgs
  FROM (
    SELECT DISTINCT ON (o.id)
      o.id,
      o.name,
      o.type,
      oa.label AS coverage_label
    FROM public.organization_areas oa
    JOIN public.organizations o ON o.id = oa.organization_id
    WHERE oa.active = true
      AND o.verification_status = 'verified'
      AND o.type IN ('cooperative', 'compost_operator')
      AND ST_Covers(oa.coverage, v_listing.public_location)
    ORDER BY o.id, oa.created_at DESC
  ) sub;

  -- Conteo agregado de composteras verificadas activas en el sistema (sin divulgar datos privados)
  SELECT count(*)::integer
  INTO v_verified_count
  FROM public.compost_sites cs
  JOIN public.organizations o ON o.id = cs.org_id
  WHERE cs.active = true
    AND cs.verification_status = 'verified'
    AND o.verification_status = 'verified';

  -- Sitios candidatos verificados y activos dentro del radio (exclusivamente sobre public_location)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'orgId', s.org_id,
        'orgName', s.org_name,
        'name', s.name,
        'verificationStatus', s.verification_status,
        'orgVerificationStatus', s.org_verification_status,
        'active', s.active,
        'approxDistanceM', s.approx_distance_m,
        'publicLat', s.public_lat,
        'publicLon', s.public_lon,
        'restrictions', s.restrictions,
        'operatingHours', s.operating_hours,
        'timezone', s.timezone,
        'materialRule', s.material_rule,
        'slots', s.slots
      )
      ORDER BY s.approx_distance_m ASC, s.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_sites
  FROM (
    SELECT
      cs.id,
      cs.org_id,
      o.name AS org_name,
      cs.name,
      cs.verification_status,
      o.verification_status AS org_verification_status,
      cs.active,
      GREATEST(
        100,
        (CEIL(ST_Distance(v_listing.public_location, cs.public_location) / 100.0) * 100)::integer
      ) AS approx_distance_m,
      ST_Y(cs.public_location::geometry) AS public_lat,
      ST_X(cs.public_location::geometry) AS public_lon,
      cs.restrictions,
      cs.operating_hours,
      cs.timezone,
      (
        SELECT jsonb_build_object(
          'accepted', smr.accepted,
          'maxKgPerDelivery', smr.max_kg_per_delivery,
          'instructions', smr.instructions
        )
        FROM public.site_material_rules smr
        WHERE smr.site_id = cs.id
          AND smr.material_id = v_listing.material_id
        LIMIT 1
      ) AS material_rule,
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', sl.id,
              'startAt', sl.start_at,
              'endAt', sl.end_at,
              'maxKg', sl.max_kg,
              'reservedKg', sl.reserved_kg,
              'acceptedKg', sl.accepted_kg
            )
            ORDER BY sl.start_at ASC, sl.id ASC
          )
          FROM public.site_capacity_slots sl
          WHERE sl.site_id = cs.id
            AND sl.end_at > v_now
        ),
        '[]'::jsonb
      ) AS slots
    FROM public.compost_sites cs
    JOIN public.organizations o ON o.id = cs.org_id
    WHERE cs.active = true
      AND cs.verification_status = 'verified'
      AND o.verification_status = 'verified'
      AND ST_DWithin(cs.public_location, v_listing.public_location, p_max_distance_m)
  ) s;

  RETURN jsonb_build_object(
    'evaluatedAt', v_now,
    'maxDistanceM', p_max_distance_m,
    'listing', jsonb_build_object(
      'id', v_listing.id,
      'status', v_listing.status,
      'materialId', v_listing.material_id,
      'materialCode', v_listing.material_code,
      'materialLabel', v_listing.material_label,
      'materialEnabled', v_listing.material_enabled,
      'stream', v_listing.stream,
      'sourceType', v_listing.source_type,
      'estimatedKg', v_listing.estimated_kg,
      'availableFrom', v_listing.available_from,
      'availableTo', v_listing.available_to,
      'expiresAt', v_listing.expires_at,
      'hasActiveAcceptedRequest', v_has_accepted
    ),
    'coveringOrganizations', v_covering_orgs,
    'verifiedSiteCount', v_verified_count,
    'sites', v_sites
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_listing_matching_context(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_listing_matching_context(uuid, integer) TO authenticated;
