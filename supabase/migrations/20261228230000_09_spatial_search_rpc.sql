-- ============================================================================
-- ReCircular — Migración 09: Búsqueda espacial pública (PostGIS ST_DWithin)
-- Fase 2A (P05):
--   - Filtra y ordena ESTRICTAMENTE sobre `public_location` (anti-triangulación)
--   - Nunca consulta `listing_private_locations`
--   - Paginación estable por cursor `(cursor_distance_m, id)`
--   - Distancia devuelta cuantizada en bandas de 100 m (`approx_distance_m`)
-- ============================================================================

CREATE INDEX IF NOT EXISTS listings_published_material_expires_idx
  ON public.listings (material_id, expires_at DESC)
  WHERE status = 'published';

CREATE OR REPLACE FUNCTION public.search_public_listings(
  p_lat double precision,
  p_lon double precision,
  p_radius_m integer DEFAULT 3000,
  p_stream public.material_stream DEFAULT NULL,
  p_material_code text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_cursor_distance_m double precision DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  author_id uuid,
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
  approx_distance_m integer,
  cursor_distance_m double precision,
  available_from timestamptz,
  available_to timestamptz,
  expires_at timestamptz,
  created_at timestamptz,
  ready_photo_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_origin geography(Point, 4326);
BEGIN
  IF p_lat IS NULL OR p_lon IS NULL OR p_lat < -85.05 OR p_lat > 85.05 OR p_lon < -180 OR p_lon > 180 THEN
    RAISE EXCEPTION 'Coordenadas WGS84 fuera de rango.'
      USING ERRCODE = '22023';
  END IF;

  IF p_radius_m IS NULL OR p_radius_m < 100 OR p_radius_m > 10000 THEN
    RAISE EXCEPTION 'El radio de búsqueda pública debe estar entre 100 y 10000 metros.'
      USING ERRCODE = '22023';
  END IF;

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'El límite debe estar entre 1 y 100 resultados.'
      USING ERRCODE = '22023';
  END IF;

  IF (p_cursor_distance_m IS NULL) <> (p_cursor_id IS NULL) THEN
    RAISE EXCEPTION 'Cursor de paginación incompleto.'
      USING ERRCODE = '22023';
  END IF;

  -- Orden WGS84: lon, lat
  v_origin := ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography(Point, 4326);

  RETURN QUERY
  WITH matched AS (
    SELECT
      l.id,
      l.author_id,
      m.code AS material_code,
      m.label AS material_label,
      m.stream,
      l.title,
      l.description,
      l.estimated_kg,
      l.units,
      l.source_type,
      l.status,
      ST_Y(l.public_location::geometry) AS public_lat,
      ST_X(l.public_location::geometry) AS public_lon,
      ST_Distance(l.public_location, v_origin) AS raw_pub_dist_m,
      l.available_from,
      l.available_to,
      l.expires_at,
      l.created_at
    FROM public.listings l
    JOIN public.materials m ON m.id = l.material_id
    WHERE l.status = 'published'
      AND l.expires_at > now()
      AND ST_DWithin(l.public_location, v_origin, p_radius_m)
      AND (p_stream IS NULL OR m.stream = p_stream)
      AND (p_material_code IS NULL OR m.code = p_material_code)
  )
  SELECT
    matched.id,
    matched.author_id,
    matched.material_code,
    matched.material_label,
    matched.stream,
    matched.title,
    matched.description,
    matched.estimated_kg,
    matched.units,
    matched.source_type,
    matched.status,
    matched.public_lat,
    matched.public_lon,
    -- Distancia cuantizada a bandas de 100 m (mínimo 100 m) para evitar inferencias exactas
    GREATEST(100, (round(matched.raw_pub_dist_m / 100.0) * 100)::integer) AS approx_distance_m,
    matched.raw_pub_dist_m AS cursor_distance_m,
    matched.available_from,
    matched.available_to,
    matched.expires_at,
    matched.created_at,
    (
      SELECT count(*)::integer
        FROM public.listing_photos lp
       WHERE lp.listing_id = matched.id
         AND lp.moderation_status = 'ready'
    ) AS ready_photo_count
  FROM matched
  WHERE (
    p_cursor_distance_m IS NULL
    OR matched.raw_pub_dist_m > p_cursor_distance_m
    OR (matched.raw_pub_dist_m = p_cursor_distance_m AND matched.id > p_cursor_id)
  )
  ORDER BY matched.raw_pub_dist_m ASC, matched.id ASC
  LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.search_public_listings(
  double precision, double precision, integer, public.material_stream,
  text, integer, double precision, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.search_public_listings(
  double precision, double precision, integer, public.material_stream,
  text, integer, double precision, uuid
) TO anon, authenticated;
