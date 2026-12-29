-- ============================================================================
-- ReCircular — Migración 16: Recurrencias y logística cooperativa (Fase 3 / P12)
-- Criterio principal: AC-21
--   - Tablas: recurring_pickups, recurring_pickup_private_locations,
--     recurring_occurrences (UNIQUE recurring_id + scheduled_for), routes, route_stops
--   - RLS estricto con aislamiento entre organizaciones
--   - RPCs: create_recurring_pickup, update_recurring_pickup_state,
--     generate_recurring_occurrences_batch (SKIP LOCKED + idempotente),
--     create_cooperative_route, add_route_stop (valida capacidad max_load_kg y ventanas),
--     reorder_route_stops, confirm_route_availability
-- ============================================================================

-- 1. Tablas de recurrencias y logística cooperativa
CREATE TABLE public.recurring_pickups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  org_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  cooperative_org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  material_id uuid NOT NULL REFERENCES public.materials(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 4 AND 140),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  estimated_kg numeric(12, 3) NOT NULL CHECK (estimated_kg > 0 AND estimated_kg <= 10000),
  timezone text NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  days_of_week smallint[] NOT NULL CHECK (cardinality(days_of_week) BETWEEN 1 AND 7),
  window_start_local time NOT NULL,
  window_end_local time NOT NULL,
  public_location geography(Point, 4326) NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  next_run_at timestamptz,
  last_generated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recurring_pickups_window_chk CHECK (window_end_local > window_start_local)
);

CREATE INDEX recurring_pickups_active_next_idx
  ON public.recurring_pickups (status, next_run_at)
  WHERE status = 'active';

CREATE INDEX recurring_pickups_coop_idx
  ON public.recurring_pickups (cooperative_org_id, status);

CREATE TABLE public.recurring_pickup_private_locations (
  recurring_id uuid PRIMARY KEY REFERENCES public.recurring_pickups(id) ON DELETE CASCADE,
  precise_location geography(Point, 4326) NOT NULL,
  address text NOT NULL CHECK (char_length(btrim(address)) BETWEEN 4 AND 300),
  pickup_notes text CHECK (pickup_notes IS NULL OR char_length(pickup_notes) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.recurring_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recurring_id uuid NOT NULL REFERENCES public.recurring_pickups(id) ON DELETE CASCADE,
  scheduled_for timestamptz NOT NULL,
  listing_id uuid NOT NULL UNIQUE REFERENCES public.listings(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recurring_id, scheduled_for)
);

CREATE TABLE public.routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperative_org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  coordinator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  assigned_collector_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  collector_availability_confirmed boolean NOT NULL DEFAULT false,
  collector_confirmed_at timestamptz,
  service_date date NOT NULL,
  timezone text NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  max_load_kg numeric(12, 3) NOT NULL CHECK (max_load_kg > 0 AND max_load_kg <= 20000),
  planned_load_kg numeric(12, 3) NOT NULL DEFAULT 0 CHECK (planned_load_kg >= 0),
  ordering_mode text NOT NULL DEFAULT 'manual' CHECK (ordering_mode IN ('manual', 'heuristic_optional')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 800),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routes_load_cap_chk CHECK (planned_load_kg <= max_load_kg)
);

CREATE INDEX routes_coop_date_idx
  ON public.routes (cooperative_org_id, service_date DESC);

CREATE INDEX routes_collector_idx
  ON public.routes (assigned_collector_id, status)
  WHERE assigned_collector_id IS NOT NULL;

CREATE TABLE public.route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE,
  pickup_id uuid NOT NULL UNIQUE REFERENCES public.pickups(id) ON DELETE RESTRICT,
  stop_order integer NOT NULL CHECK (stop_order >= 1),
  planned_kg numeric(12, 3) NOT NULL CHECK (planned_kg > 0),
  window_from timestamptz NOT NULL,
  window_to timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'arrived', 'completed', 'skipped', 'exception')),
  exception_reason text CHECK (exception_reason IS NULL OR char_length(exception_reason) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT route_stops_window_chk CHECK (window_to > window_from),
  CONSTRAINT route_stops_order_uidx UNIQUE (route_id, stop_order) DEFERRABLE INITIALLY DEFERRED
);

-- Triggers de updated_at
CREATE TRIGGER trg_recurring_pickups_updated_at
  BEFORE UPDATE ON public.recurring_pickups
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_recurring_private_loc_updated_at
  BEFORE UPDATE ON public.recurring_pickup_private_locations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_routes_updated_at
  BEFORE UPDATE ON public.routes
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();
CREATE TRIGGER trg_route_stops_updated_at
  BEFORE UPDATE ON public.route_stops
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 2. Grants mínimos y RLS estricto
REVOKE ALL ON public.recurring_pickups FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.recurring_pickup_private_locations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.recurring_occurrences FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.routes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.route_stops FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.recurring_pickups TO authenticated;
GRANT SELECT ON public.recurring_occurrences TO authenticated;
GRANT SELECT ON public.routes TO authenticated;
GRANT SELECT ON public.route_stops TO authenticated;

ALTER TABLE public.recurring_pickups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_pickup_private_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_stops ENABLE ROW LEVEL SECURITY;

CREATE POLICY recurring_pickups_select_authorized ON public.recurring_pickups
  FOR SELECT TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    OR private.is_org_member(cooperative_org_id, NULL)
    OR (org_id IS NOT NULL AND private.is_org_member(org_id, NULL))
    OR private.is_moderator_or_admin()
  );

CREATE POLICY recurring_private_loc_select_authorized ON public.recurring_pickup_private_locations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.recurring_pickups rp
       WHERE rp.id = recurring_pickup_private_locations.recurring_id
         AND (
           rp.author_id = (SELECT auth.uid())
           OR private.is_org_member(rp.cooperative_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
           OR private.is_moderator_or_admin()
         )
    )
  );

CREATE POLICY recurring_occurrences_select_authorized ON public.recurring_occurrences
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.recurring_pickups rp
       WHERE rp.id = recurring_occurrences.recurring_id
         AND (
           rp.author_id = (SELECT auth.uid())
           OR private.is_org_member(rp.cooperative_org_id, NULL)
           OR private.is_moderator_or_admin()
         )
    )
  );

CREATE POLICY routes_select_coop_members ON public.routes
  FOR SELECT TO authenticated
  USING (
    assigned_collector_id = (SELECT auth.uid())
    OR private.is_org_member(cooperative_org_id, NULL)
    OR private.is_moderator_or_admin()
  );

CREATE POLICY route_stops_select_coop_members ON public.route_stops
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.routes r
       WHERE r.id = route_stops.route_id
         AND (
           r.assigned_collector_id = (SELECT auth.uid())
           OR private.is_org_member(r.cooperative_org_id, NULL)
           OR private.is_moderator_or_admin()
         )
    )
  );

-- 3. Helper para calcular el próximo instante UTC desde programación en zona local
CREATE OR REPLACE FUNCTION private.compute_next_recurring_run_utc(
  p_after_utc timestamptz,
  p_timezone text,
  p_days_of_week smallint[],
  p_window_start_local time
)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_local_now   timestamp := p_after_utc AT TIME ZONE p_timezone;
  v_base_date   date := v_local_now::date;
  v_offset      integer;
  v_candidate_d date;
  v_dow         smallint;
  v_cand_utc    timestamptz;
BEGIN
  FOR v_offset IN 0..14 LOOP
    v_candidate_d := v_base_date + v_offset;
    v_dow := EXTRACT(DOW FROM v_candidate_d)::smallint;
    IF v_dow = ANY(p_days_of_week) THEN
      v_cand_utc := (v_candidate_d + p_window_start_local) AT TIME ZONE p_timezone;
      IF v_cand_utc > p_after_utc THEN
        RETURN v_cand_utc;
      END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.compute_next_recurring_run_utc(timestamptz, text, smallint[], time) FROM PUBLIC;

-- 4. Crear plantilla de retiro recurrente
CREATE OR REPLACE FUNCTION public.create_recurring_pickup(
  p_cooperative_org_id uuid,
  p_material_code text,
  p_title text,
  p_description text,
  p_estimated_kg numeric,
  p_days_of_week smallint[],
  p_window_start_local time,
  p_window_end_local time,
  p_timezone text,
  p_lat double precision,
  p_lon double precision,
  p_address text,
  p_pickup_notes text DEFAULT NULL,
  p_org_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id  uuid := auth.uid();
  v_now       timestamptz := now();
  v_tz        text := COALESCE(NULLIF(btrim(COALESCE(p_timezone, '')), ''), 'America/Argentina/Buenos_Aires');
  v_coop      public.organizations;
  v_mat       public.materials;
  v_exact     geography(Point, 4326);
  v_public    geography(Point, 4326);
  v_next_utc  timestamptz;
  v_rec       public.recurring_pickups;
  v_dow       smallint;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_tz) THEN
    RAISE EXCEPTION 'Zona horaria IANA inválida: %.', v_tz USING ERRCODE = '22023';
  END IF;
  IF p_window_end_local <= p_window_start_local THEN
    RAISE EXCEPTION 'window_end_local debe ser posterior a window_start_local.' USING ERRCODE = '22023';
  END IF;
  IF p_days_of_week IS NULL OR cardinality(p_days_of_week) < 1 THEN
    RAISE EXCEPTION 'Debés indicar al menos un día de la semana (0..6).' USING ERRCODE = '22023';
  END IF;
  FOREACH v_dow IN ARRAY p_days_of_week LOOP
    IF v_dow < 0 OR v_dow > 6 THEN
      RAISE EXCEPTION 'Día de semana inválido (%): usar 0 (domingo) a 6 (sábado).', v_dow USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT * INTO v_coop FROM public.organizations WHERE id = p_cooperative_org_id;
  IF NOT FOUND OR v_coop.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'La cooperativa seleccionada no está verificada.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_mat FROM public.materials WHERE code = p_material_code AND enabled = true;
  IF NOT FOUND OR v_mat.stream <> 'organic' THEN
    RAISE EXCEPTION 'Las recurrencias de compostaje requieren un material orgánico habilitado.' USING ERRCODE = '22023';
  END IF;

  IF p_lat IS NULL OR p_lon IS NULL OR p_lat < -85.05 OR p_lat > 85.05 OR p_lon < -180 OR p_lon > 180 THEN
    RAISE EXCEPTION 'Coordenadas WGS84 fuera de rango.' USING ERRCODE = '22023';
  END IF;

  v_exact := ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography(Point, 4326);
  v_public := private.snap_to_public_grid(v_exact, 500);
  v_next_utc := private.compute_next_recurring_run_utc(v_now, v_tz, p_days_of_week, p_window_start_local);

  INSERT INTO public.recurring_pickups (
    author_id, org_id, cooperative_org_id, material_id, title, description,
    estimated_kg, timezone, days_of_week, window_start_local, window_end_local,
    public_location, status, next_run_at
  )
  VALUES (
    v_actor_id, p_org_id, p_cooperative_org_id, v_mat.id, btrim(p_title),
    NULLIF(btrim(COALESCE(p_description, '')), ''), p_estimated_kg, v_tz,
    p_days_of_week, p_window_start_local, p_window_end_local, v_public, 'active', v_next_utc
  )
  RETURNING * INTO v_rec;

  INSERT INTO public.recurring_pickup_private_locations (recurring_id, precise_location, address, pickup_notes)
  VALUES (v_rec.id, v_exact, btrim(p_address), NULLIF(btrim(COALESCE(p_pickup_notes, '')), ''));

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES ('recurring_pickup', v_rec.id, v_actor_id, 'recurring_pickup.created', NULL, 'active',
    jsonb_build_object('timezone', v_tz, 'nextRunAt', v_next_utc, 'estimatedKg', v_rec.estimated_kg));

  RETURN jsonb_build_object(
    'id', v_rec.id, 'cooperativeOrgId', v_rec.cooperative_org_id, 'title', v_rec.title,
    'estimatedKg', v_rec.estimated_kg, 'timezone', v_rec.timezone, 'daysOfWeek', v_rec.days_of_week,
    'windowStartLocal', v_rec.window_start_local, 'windowEndLocal', v_rec.window_end_local,
    'status', v_rec.status, 'nextRunAt', v_rec.next_run_at, 'createdAt', v_rec.created_at
  );
END;
$$;

-- 5. Pausar, reanudar, cancelar o cambiar zona/ventana de una recurrencia
CREATE OR REPLACE FUNCTION public.update_recurring_pickup_state(
  p_recurring_id uuid,
  p_status text DEFAULT NULL,
  p_timezone text DEFAULT NULL,
  p_window_start_local time DEFAULT NULL,
  p_window_end_local time DEFAULT NULL,
  p_days_of_week smallint[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id   uuid := auth.uid();
  v_now        timestamptz := now();
  v_rec        public.recurring_pickups;
  v_old_status text;
  v_next_tz    text;
  v_next_start time;
  v_next_end   time;
  v_next_days  smallint[];
  v_next_stat  text;
  v_next_run   timestamptz;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_rec FROM public.recurring_pickups WHERE id = p_recurring_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recurrencia no encontrada.' USING ERRCODE = 'P0002'; END IF;

  IF v_rec.author_id <> v_actor_id
     AND NOT private.is_org_member(v_rec.cooperative_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
     AND NOT private.is_moderator_or_admin() THEN
    RAISE EXCEPTION 'Sin permisos para modificar esta recurrencia.' USING ERRCODE = '42501';
  END IF;

  v_old_status := v_rec.status;
  v_next_stat := COALESCE(p_status, v_rec.status);
  v_next_tz := COALESCE(NULLIF(btrim(COALESCE(p_timezone, '')), ''), v_rec.timezone);
  v_next_start := COALESCE(p_window_start_local, v_rec.window_start_local);
  v_next_end := COALESCE(p_window_end_local, v_rec.window_end_local);
  v_next_days := COALESCE(p_days_of_week, v_rec.days_of_week);

  IF v_next_stat NOT IN ('active', 'paused', 'cancelled') THEN
    RAISE EXCEPTION 'Estado de recurrencia inválido.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_next_tz) THEN
    RAISE EXCEPTION 'Zona horaria IANA inválida.' USING ERRCODE = '22023';
  END IF;
  IF v_next_end <= v_next_start THEN
    RAISE EXCEPTION 'window_end_local debe ser posterior a window_start_local.' USING ERRCODE = '22023';
  END IF;

  IF v_next_stat = 'active' THEN
    v_next_run := private.compute_next_recurring_run_utc(v_now, v_next_tz, v_next_days, v_next_start);
  ELSE
    v_next_run := NULL;
  END IF;

  UPDATE public.recurring_pickups
     SET status = v_next_stat, timezone = v_next_tz, window_start_local = v_next_start,
         window_end_local = v_next_end, days_of_week = v_next_days, next_run_at = v_next_run
   WHERE id = v_rec.id
   RETURNING * INTO v_rec;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES ('recurring_pickup', v_rec.id, v_actor_id, 'recurring_pickup.updated', v_old_status, v_rec.status,
    jsonb_build_object('timezone', v_rec.timezone, 'nextRunAt', v_rec.next_run_at));

  RETURN jsonb_build_object(
    'id', v_rec.id, 'status', v_rec.status, 'timezone', v_rec.timezone,
    'windowStartLocal', v_rec.window_start_local, 'windowEndLocal', v_rec.window_end_local,
    'daysOfWeek', v_rec.days_of_week, 'nextRunAt', v_rec.next_run_at
  );
END;
$$;

-- 6. Generador idempotente por lotes de próximas ocurrencias (AC-21: seguro ante 2 jobs simultáneos)
CREATE OR REPLACE FUNCTION public.generate_recurring_occurrences_batch(
  p_horizon_hours integer DEFAULT 48,
  p_batch_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_now           timestamptz := now();
  v_horizon       timestamptz := v_now + make_interval(hours => LEAST(168, GREATEST(1, COALESCE(p_horizon_hours, 48))));
  v_limit         integer := LEAST(50, GREATEST(1, COALESCE(p_batch_size, 20)));
  v_rec           public.recurring_pickups;
  v_priv          public.recurring_pickup_private_locations;
  v_duration      interval;
  v_avail_to      timestamptz;
  v_new_listing   uuid;
  v_next_utc      timestamptz;
  v_generated     integer := 0;
  v_skipped       integer := 0;
BEGIN
  FOR v_rec IN
    SELECT *
      FROM public.recurring_pickups
     WHERE status = 'active'
       AND next_run_at IS NOT NULL
       AND next_run_at <= v_horizon
     ORDER BY next_run_at ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  LOOP
    -- Comprobar clave única (recurring_id, scheduled_for) antes de crear listing
    IF EXISTS (
      SELECT 1 FROM public.recurring_occurrences ro
       WHERE ro.recurring_id = v_rec.id AND ro.scheduled_for = v_rec.next_run_at
    ) THEN
      v_skipped := v_skipped + 1;
      v_next_utc := private.compute_next_recurring_run_utc(v_rec.next_run_at, v_rec.timezone, v_rec.days_of_week, v_rec.window_start_local);
      UPDATE public.recurring_pickups SET next_run_at = v_next_utc WHERE id = v_rec.id;
      CONTINUE;
    END IF;

    v_duration := v_rec.window_end_local - v_rec.window_start_local;
    v_avail_to := v_rec.next_run_at + v_duration;

    INSERT INTO public.listings (
      author_id, org_id, material_id, title, description, estimated_kg,
      source_type, status, public_location, available_from, available_to, expires_at
    )
    VALUES (
      v_rec.author_id, v_rec.org_id, v_rec.material_id, v_rec.title, v_rec.description,
      v_rec.estimated_kg, 'source_separated', 'published', v_rec.public_location,
      v_rec.next_run_at, v_avail_to, v_avail_to + interval '2 hours'
    )
    RETURNING id INTO v_new_listing;

    SELECT * INTO v_priv FROM public.recurring_pickup_private_locations WHERE recurring_id = v_rec.id;
    IF FOUND THEN
      INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
      VALUES (v_new_listing, v_priv.precise_location, v_priv.address, v_priv.pickup_notes);
    END IF;

    INSERT INTO public.recurring_occurrences (recurring_id, scheduled_for, listing_id)
    VALUES (v_rec.id, v_rec.next_run_at, v_new_listing);

    v_next_utc := private.compute_next_recurring_run_utc(v_rec.next_run_at, v_rec.timezone, v_rec.days_of_week, v_rec.window_start_local);

    UPDATE public.recurring_pickups
       SET last_generated_at = v_now,
           next_run_at = v_next_utc
     WHERE id = v_rec.id;

    INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
    VALUES ('recurring_pickup', v_rec.id, NULL, 'recurring_pickup.occurrence_generated', 'active', 'active',
      jsonb_build_object('listingId', v_new_listing, 'scheduledFor', v_rec.next_run_at, 'nextRunAt', v_next_utc));

    v_generated := v_generated + 1;
  END LOOP;

  RETURN jsonb_build_object('ranAt', v_now, 'generated', v_generated, 'skippedDuplicates', v_skipped);
END;
$$;

-- 7. Crear recorrido cooperativo (manual por defecto; no impone cargas ni asignación sin validación)
CREATE OR REPLACE FUNCTION public.create_cooperative_route(
  p_cooperative_org_id uuid,
  p_service_date date,
  p_max_load_kg numeric,
  p_assigned_collector_id uuid DEFAULT NULL,
  p_ordering_mode text DEFAULT 'manual',
  p_notes text DEFAULT NULL,
  p_timezone text DEFAULT 'America/Argentina/Buenos_Aires'
)
RETURNS public.routes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_route    public.routes;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501'; END IF;
  IF NOT private.is_verified_org_member(p_cooperative_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[]) THEN
    RAISE EXCEPTION 'Solo el coordinador o propietario de una cooperativa verificada puede crear recorridos.' USING ERRCODE = '42501';
  END IF;
  IF p_ordering_mode NOT IN ('manual', 'heuristic_optional') THEN
    RAISE EXCEPTION 'ordering_mode inválido.' USING ERRCODE = '22023';
  END IF;
  IF p_assigned_collector_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.organization_members om
     WHERE om.organization_id = p_cooperative_org_id AND om.user_id = p_assigned_collector_id
       AND om.status = 'active' AND om.role IN ('collector', 'dispatcher', 'owner')
  ) THEN
    RAISE EXCEPTION 'El recuperador asignado debe ser miembro activo de la misma cooperativa.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.routes (
    cooperative_org_id, coordinator_id, assigned_collector_id, service_date,
    timezone, max_load_kg, planned_load_kg, ordering_mode, status, notes
  )
  VALUES (
    p_cooperative_org_id, v_actor_id, p_assigned_collector_id, p_service_date,
    COALESCE(NULLIF(btrim(COALESCE(p_timezone, '')), ''), 'America/Argentina/Buenos_Aires'),
    p_max_load_kg, 0, p_ordering_mode, 'draft', NULLIF(btrim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_route;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES ('route', v_route.id, v_actor_id, 'route.created', NULL, 'draft',
    jsonb_build_object('serviceDate', v_route.service_date, 'maxLoadKg', v_route.max_load_kg, 'orderingMode', v_route.ordering_mode));

  RETURN v_route;
END;
$$;

-- 8. Agregar parada validando pertenencia a la cooperativa, capacidad max_load_kg y ventana horaria
CREATE OR REPLACE FUNCTION public.add_route_stop(
  p_route_id uuid,
  p_pickup_id uuid,
  p_stop_order integer DEFAULT NULL
)
RETURNS public.route_stops
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id   uuid := auth.uid();
  v_route      public.routes;
  v_pickup     public.pickups;
  v_stop       public.route_stops;
  v_next_order integer;
  v_kg         numeric(12, 3);
  v_day_start  timestamptz;
  v_day_end    timestamptz;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_route FROM public.routes WHERE id = p_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recorrido no encontrado.' USING ERRCODE = 'P0002'; END IF;

  IF NOT private.is_verified_org_member(v_route.cooperative_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[]) THEN
    RAISE EXCEPTION 'Solo el coordinador de la cooperativa puede modificar paradas de este recorrido.' USING ERRCODE = '42501';
  END IF;
  IF v_route.status NOT IN ('draft', 'confirmed') THEN
    RAISE EXCEPTION 'No se pueden agregar paradas a un recorrido cerrado o en curso.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002'; END IF;

  IF v_pickup.assigned_org_id <> v_route.cooperative_org_id THEN
    RAISE EXCEPTION 'El retiro pertenece a otra organización y no puede sumarse a este recorrido.' USING ERRCODE = '42501';
  END IF;
  IF v_pickup.status NOT IN ('scheduled', 'assigned') THEN
    RAISE EXCEPTION 'Solo retiros en estado scheduled o assigned pueden incluirse en un recorrido.' USING ERRCODE = '22023';
  END IF;

  -- Validar que la ventana del retiro coincida con el día operativo del recorrido en zona local
  v_day_start := (v_route.service_date::timestamp) AT TIME ZONE v_route.timezone;
  v_day_end := ((v_route.service_date + 1)::timestamp) AT TIME ZONE v_route.timezone;
  IF v_pickup.scheduled_to <= v_day_start OR v_pickup.scheduled_from >= v_day_end THEN
    RAISE EXCEPTION 'La ventana horaria del retiro no coincide con la fecha operativa del recorrido.' USING ERRCODE = '22023';
  END IF;

  v_kg := COALESCE(v_pickup.reserved_kg, 0);
  IF v_kg <= 0 THEN RAISE EXCEPTION 'El retiro no tiene peso reservado positivo.' USING ERRCODE = '22023'; END IF;
  IF (v_route.planned_load_kg + v_kg) > v_route.max_load_kg THEN
    RAISE EXCEPTION 'Capacidad máxima de carga del recorrido excedida (% + % > % kg).', v_route.planned_load_kg, v_kg, v_route.max_load_kg
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(MAX(stop_order), 0) + 1 INTO v_next_order FROM public.route_stops WHERE route_id = v_route.id;

  INSERT INTO public.route_stops (route_id, pickup_id, stop_order, planned_kg, window_from, window_to, status)
  VALUES (v_route.id, v_pickup.id, COALESCE(p_stop_order, v_next_order), v_kg, v_pickup.scheduled_from, v_pickup.scheduled_to, 'pending')
  RETURNING * INTO v_stop;

  UPDATE public.routes SET planned_load_kg = planned_load_kg + v_kg WHERE id = v_route.id;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES ('route', v_route.id, v_actor_id, 'route.stop_added', v_route.status, v_route.status,
    jsonb_build_object('stopId', v_stop.id, 'pickupId', v_pickup.id, 'stopOrder', v_stop.stop_order, 'plannedKg', v_kg));

  RETURN v_stop;
END;
$$;

-- 9. Reordenar paradas (manual o aceptando heurística opcional)
CREATE OR REPLACE FUNCTION public.reorder_route_stops(
  p_route_id uuid,
  p_stop_ids uuid[],
  p_ordering_mode text DEFAULT 'manual'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_route    public.routes;
  v_expected integer;
  v_idx      integer;
  v_sid      uuid;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_route FROM public.routes WHERE id = p_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recorrido no encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF NOT private.is_verified_org_member(v_route.cooperative_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[]) THEN
    RAISE EXCEPTION 'Sin permisos para reordenar este recorrido.' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::integer INTO v_expected FROM public.route_stops WHERE route_id = v_route.id;
  IF p_stop_ids IS NULL OR cardinality(p_stop_ids) <> v_expected THEN
    RAISE EXCEPTION 'Debés enviar exactamente las % paradas del recorrido.', v_expected USING ERRCODE = '22023';
  END IF;

  v_idx := 0;
  FOREACH v_sid IN ARRAY p_stop_ids LOOP
    v_idx := v_idx + 1;
    UPDATE public.route_stops SET stop_order = v_idx WHERE id = v_sid AND route_id = v_route.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Parada % no pertenece al recorrido.', v_sid USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE public.routes SET ordering_mode = COALESCE(p_ordering_mode, 'manual') WHERE id = v_route.id;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES ('route', v_route.id, v_actor_id, 'route.reordered', v_route.status, v_route.status,
    jsonb_build_object('orderingMode', p_ordering_mode, 'stopCount', v_expected));

  RETURN jsonb_build_object('routeId', v_route.id, 'orderingMode', p_ordering_mode, 'stopCount', v_expected);
END;
$$;

-- 10. Confirmación explícita de disponibilidad por el recuperador asignado
CREATE OR REPLACE FUNCTION public.confirm_route_availability(
  p_route_id uuid,
  p_confirmed boolean
)
RETURNS public.routes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_route    public.routes;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_route FROM public.routes WHERE id = p_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recorrido no encontrado.' USING ERRCODE = 'P0002'; END IF;
  IF v_route.assigned_collector_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'Solo el recuperador asignado puede confirmar su disponibilidad en el recorrido.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.routes
     SET collector_availability_confirmed = p_confirmed,
         collector_confirmed_at = CASE WHEN p_confirmed THEN now() ELSE NULL END,
         status = CASE WHEN p_confirmed AND status = 'draft' THEN 'confirmed' ELSE status END
   WHERE id = v_route.id
   RETURNING * INTO v_route;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES ('route', v_route.id, v_actor_id, 'route.availability_updated', NULL, v_route.status,
    jsonb_build_object('confirmed', p_confirmed));

  RETURN v_route;
END;
$$;

REVOKE ALL ON FUNCTION public.create_recurring_pickup(uuid, text, text, text, numeric, smallint[], time, time, text, double precision, double precision, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_recurring_pickup_state(uuid, text, text, time, time, smallint[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.generate_recurring_occurrences_batch(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_cooperative_route(uuid, date, numeric, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_route_stop(uuid, uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reorder_route_stops(uuid, uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_route_availability(uuid, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_recurring_pickup(uuid, text, text, text, numeric, smallint[], time, time, text, double precision, double precision, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_recurring_pickup_state(uuid, text, text, time, time, smallint[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_recurring_occurrences_batch(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_cooperative_route(uuid, date, numeric, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_route_stop(uuid, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_route_stops(uuid, uuid[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_route_availability(uuid, boolean) TO authenticated;
