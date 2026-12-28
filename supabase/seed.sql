-- ============================================================================
-- ReCircular — Seed sintético de desarrollo (100% DATOS FICTICIOS)
-- PROHIBIDO incluir domicilios reales, emails reales ni organizaciones reales.
-- Ejecutar únicamente en entornos locales o proyectos Supabase de desarrollo aislados.
-- ============================================================================

DO $$
DECLARE
  -- UUIDs deterministas de usuarios sintéticos
  v_user_neighbor   constant uuid := '11111111-1111-4111-8111-111111111101';
  v_user_neighbor_b constant uuid := '11111111-1111-4111-8111-111111111102';
  v_user_coop_owner constant uuid := '11111111-1111-4111-8111-111111111103';
  v_user_collector  constant uuid := '11111111-1111-4111-8111-111111111104';
  v_user_site_op    constant uuid := '11111111-1111-4111-8111-111111111105';
  v_user_pending    constant uuid := '11111111-1111-4111-8111-111111111106';
  v_user_mod        constant uuid := '11111111-1111-4111-8111-111111111107';
  v_user_admin      constant uuid := '11111111-1111-4111-8111-111111111108';

  -- Organizaciones sintéticas
  v_org_coop        constant uuid := '22222222-2222-4222-8222-222222222201';
  v_org_site        constant uuid := '22222222-2222-4222-8222-222222222202';
  v_org_pending     constant uuid := '22222222-2222-4222-8222-222222222203';

  -- Sitios, slots y publicaciones sintéticas
  v_site_demo       constant uuid := '33333333-3333-4333-8333-333333333301';
  v_slot_demo       constant uuid := '44444444-4444-4444-8444-444444444401';
  v_listing_demo    constant uuid := '55555555-5555-4555-8555-555555555501';
  v_coffee_id       uuid;
  v_precise_listing geography(Point, 4326);
  v_precise_site    geography(Point, 4326);
BEGIN
  -- 1. Usuarios sintéticos en auth.users (solo entorno dev/test)
  INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_user_neighbor,   'authenticated', 'authenticated', 'vecino.a@example.invalid',   '{}', '{}', now(), now()),
    (v_user_neighbor_b, 'authenticated', 'authenticated', 'vecino.b@example.invalid',   '{}', '{}', now(), now()),
    (v_user_coop_owner, 'authenticated', 'authenticated', 'coop.owner@example.invalid', '{}', '{}', now(), now()),
    (v_user_collector,  'authenticated', 'authenticated', 'recuperador@example.invalid','{}', '{}', now(), now()),
    (v_user_site_op,    'authenticated', 'authenticated', 'operador@example.invalid',   '{}', '{}', now(), now()),
    (v_user_pending,    'authenticated', 'authenticated', 'pendiente@example.invalid',  '{}', '{}', now(), now()),
    (v_user_mod,        'authenticated', 'authenticated', 'moderador@example.invalid',  '{}', '{}', now(), now()),
    (v_user_admin,      'authenticated', 'authenticated', 'admin@example.invalid',      '{}', '{}', now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- 2. Perfiles y preferencias
  INSERT INTO public.profiles (id, display_name, status)
  VALUES
    (v_user_neighbor,   'Vecino Sintético A',      'active'),
    (v_user_neighbor_b, 'Vecino Sintético B',      'active'),
    (v_user_coop_owner, 'Coordinación Coop Demo',  'active'),
    (v_user_collector,  'Recuperador Demo',        'active'),
    (v_user_site_op,    'Operador Compostera Demo','active'),
    (v_user_pending,    'Org Pendiente Demo',      'active'),
    (v_user_mod,        'Moderación Demo',         'active'),
    (v_user_admin,      'Administración Demo',     'active')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profile_preferences (user_id, email_notifications_opt_in)
  VALUES
    (v_user_neighbor, false),
    (v_user_coop_owner, false),
    (v_user_site_op, false)
  ON CONFLICT (user_id) DO NOTHING;

  -- 3. Roles de plataforma
  INSERT INTO public.platform_roles (user_id, role, granted_by)
  VALUES
    (v_user_mod,   'moderator', v_user_admin),
    (v_user_admin, 'admin',     v_user_admin)
  ON CONFLICT (user_id, role) DO NOTHING;

  -- 4. Organizaciones (2 verificadas + 1 pendiente)
  INSERT INTO public.organizations (id, name, type, verification_status, verified_at, verified_by, contact_public, created_by)
  VALUES
    (
      v_org_coop,
      'Cooperativa Sintética Centro Oeste (Demo)',
      'cooperative',
      'verified',
      now(),
      v_user_admin,
      '{"channel": "demo-only"}'::jsonb,
      v_user_coop_owner
    ),
    (
      v_org_site,
      'Compostera Comunitaria Sintética (Demo)',
      'compost_operator',
      'verified',
      now(),
      v_user_admin,
      '{"channel": "demo-only"}'::jsonb,
      v_user_site_op
    ),
    (
      v_org_pending,
      'Organización Sin Verificar (Demo)',
      'cooperative',
      'pending',
      NULL,
      NULL,
      '{}'::jsonb,
      v_user_pending
    )
  ON CONFLICT (id) DO NOTHING;

  -- Agregar recuperador a la cooperativa verificada
  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_org_coop, v_user_collector, 'collector', 'active')
  ON CONFLICT (organization_id, user_id) DO NOTHING;

  -- Cobertura sintética en zona centro-oeste CABA (MultiPolygon WGS84 lon/lat)
  INSERT INTO public.organization_areas (organization_id, label, coverage, active)
  VALUES (
    v_org_coop,
    'Polígono sintético piloto CABA',
    ST_GeogFromText(
      'SRID=4326;MULTIPOLYGON(((-58.485 -34.645, -58.430 -34.645, -58.430 -34.605, -58.485 -34.605, -58.485 -34.645)))'
    ),
    true
  )
  ON CONFLICT DO NOTHING;

  -- 5. Compostera verificada con ubicación pública derivada por grilla 500m
  v_precise_site := ST_SetSRID(ST_MakePoint(-58.4521, -34.6214), 4326)::geography(Point, 4326);

  INSERT INTO public.compost_sites (id, org_id, name, verification_status, verified_at, verified_by, public_location, active, restrictions)
  VALUES (
    v_site_demo,
    v_org_site,
    'Nodo Compostaje Demo Oeste',
    'verified',
    now(),
    v_user_admin,
    private.snap_to_public_grid(v_precise_site, 500),
    true,
    'Solo orgánicos vegetales limpios, borra de café y yerba. Datos sintéticos de prueba.'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.compost_site_private_locations (site_id, exact_location, address, access_instructions)
  VALUES (
    v_site_demo,
    v_precise_site,
    'Calle Ficticia 1000, CABA (Sintético)',
    'Portón de prueba sintético; coordinar por la app.'
  )
  ON CONFLICT (site_id) DO NOTHING;

  SELECT id INTO v_coffee_id FROM public.materials WHERE code = 'coffee_grounds';

  IF v_coffee_id IS NOT NULL THEN
    INSERT INTO public.site_material_rules (site_id, material_id, accepted, max_kg_per_delivery, instructions)
    VALUES (v_site_demo, v_coffee_id, true, 25.000, 'En recipiente limpio y escurrido.')
    ON CONFLICT (site_id, material_id) DO NOTHING;

    INSERT INTO public.site_capacity_slots (id, site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg)
    VALUES (
      v_slot_demo,
      v_site_demo,
      now() + interval '1 day',
      now() + interval '1 day 6 hours',
      40.000,
      0.000,
      0.000
    )
    ON CONFLICT (id) DO NOTHING;

    -- 6. Publicación orgánica sintética publicada + ubicación privada separada
    v_precise_listing := ST_SetSRID(ST_MakePoint(-58.4612, -34.6288), 4326)::geography(Point, 4326);

    INSERT INTO public.listings (
      id, author_id, material_id, title, description, estimated_kg,
      source_type, status, public_location, available_from, available_to, expires_at
    )
    VALUES (
      v_listing_demo,
      v_user_neighbor,
      v_coffee_id,
      'Borra de café separada en origen (Demo)',
      'Publicación sintética para pruebas de desarrollo y RLS.',
      8.000,
      'source_separated',
      'published',
      private.snap_to_public_grid(v_precise_listing, 500),
      now() + interval '1 day',
      now() + interval '1 day 4 hours',
      now() + interval '1 day 6 hours'
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES (
      v_listing_demo,
      v_precise_listing,
      'Dirección Sintética 450, CABA (No real)',
      'Nota privada sintética: tocar timbre de prueba.'
    )
    ON CONFLICT (listing_id) DO NOTHING;
  END IF;
END
$$;
