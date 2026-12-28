-- ============================================================================
-- ReCircular — Seed sintético de desarrollo (100% DATOS FICTICIOS)
-- PROHIBIDO incluir domicilios reales, emails reales ni organizaciones reales.
-- Ejecutar únicamente en entornos locales o proyectos Supabase de desarrollo aislados.
-- Idempotente: puede re-ejecutarse para renovar ventanas vigentes de demostración.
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

  -- Organizaciones sintéticas (claramente marcadas como Demo)
  v_org_coop        constant uuid := '22222222-2222-4222-8222-222222222201';
  v_org_site        constant uuid := '22222222-2222-4222-8222-222222222202';
  v_org_pending     constant uuid := '22222222-2222-4222-8222-222222222203';

  -- Sitios y slots sintéticos
  v_site_demo_1     constant uuid := '33333333-3333-4333-8333-333333333301';
  v_site_demo_2     constant uuid := '33333333-3333-4333-8333-333333333302';
  v_slot_demo_1     constant uuid := '44444444-4444-4444-8444-444444444401';
  v_slot_demo_2     constant uuid := '44444444-4444-4444-8444-444444444402';

  -- IDs del catálogo de materiales
  v_coffee_id       uuid;
  v_veggies_id      uuid;
  v_yerba_id        uuid;
  v_leaves_id       uuid;
  v_cardboard_id    uuid;
  v_plastics_id     uuid;
  v_furniture_id    uuid;

  v_pt              geography(Point, 4326);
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
    (v_user_neighbor,   'Vecino Sintético A',       'active'),
    (v_user_neighbor_b, 'Vecino Sintético B',       'active'),
    (v_user_coop_owner, 'Coordinación Coop Demo',   'active'),
    (v_user_collector,  'Recuperador Demo',         'active'),
    (v_user_site_op,    'Operador Compostera Demo', 'active'),
    (v_user_pending,    'Org Pendiente Demo',       'active'),
    (v_user_mod,        'Moderación Demo',          'active'),
    (v_user_admin,      'Administración Demo',      'active')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profile_preferences (user_id, email_notifications_opt_in)
  VALUES
    (v_user_neighbor, false),
    (v_user_neighbor_b, false),
    (v_user_coop_owner, false),
    (v_user_site_op, false)
  ON CONFLICT (user_id) DO NOTHING;

  -- 3. Roles de plataforma
  INSERT INTO public.platform_roles (user_id, role, granted_by)
  VALUES
    (v_user_mod,   'moderator', v_user_admin),
    (v_user_admin, 'admin',     v_user_admin)
  ON CONFLICT (user_id, role) DO NOTHING;

  -- 4. Organizaciones sintéticas (2 verificadas + 1 pendiente)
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

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_org_coop, v_user_collector, 'collector', 'active')
  ON CONFLICT (organization_id, user_id) DO NOTHING;

  -- Cobertura sintética en zona centro-oeste CABA (MultiPolygon WGS84 lon/lat)
  DELETE FROM public.organization_areas WHERE organization_id = v_org_coop;
  INSERT INTO public.organization_areas (organization_id, label, coverage, active)
  VALUES (
    v_org_coop,
    'Caballito, Almagro y Villa Crespo (Demo)',
    ST_GeogFromText(
      'SRID=4326;MULTIPOLYGON(((-58.470 -34.632, -58.412 -34.632, -58.412 -34.588, -58.470 -34.588, -58.470 -34.632)))'
    ),
    true
  );

  -- 5. Composteras verificadas de demostración con ubicación pública en grilla 500 m
  v_pt := ST_SetSRID(ST_MakePoint(-58.4452, -34.6204), 4326)::geography(Point, 4326);
  INSERT INTO public.compost_sites (id, org_id, name, verification_status, verified_at, verified_by, public_location, active, operating_hours, restrictions)
  VALUES (
    v_site_demo_1,
    v_org_site,
    'Nodo Compostaje Caballito (Demo)',
    'verified',
    now(),
    v_user_admin,
    private.snap_to_public_grid(v_pt, 500),
    true,
    '{"lun_vie": "09:00 a 18:00", "sab": "10:00 a 14:00"}'::jsonb,
    'Datos sintéticos de demostración. Recibe restos vegetales crudos, borra de café, yerba mate y hojas secas.'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.compost_site_private_locations (site_id, exact_location, address, access_instructions)
  VALUES (
    v_site_demo_1,
    v_pt,
    'Dirección Sintética Demo 1000, Caballito (No real)',
    'Portón de prueba sintético; coordinar por la app.'
  )
  ON CONFLICT (site_id) DO NOTHING;

  v_pt := ST_SetSRID(ST_MakePoint(-58.4265, -34.5862), 4326)::geography(Point, 4326);
  INSERT INTO public.compost_sites (id, org_id, name, verification_status, verified_at, verified_by, public_location, active, operating_hours, restrictions)
  VALUES (
    v_site_demo_2,
    v_org_site,
    'Huerta Comunitaria Palermo (Demo)',
    'verified',
    now(),
    v_user_admin,
    private.snap_to_public_grid(v_pt, 500),
    true,
    '{"mar_sab": "09:30 a 17:30"}'::jsonb,
    'Datos sintéticos de demostración. Solo orgánicos limpios separados en origen, sin lácteos ni aceites.'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.compost_site_private_locations (site_id, exact_location, address, access_instructions)
  VALUES (
    v_site_demo_2,
    v_pt,
    'Dirección Sintética Demo 2400, Palermo (No real)',
    'Acceso lateral de prueba sintético.'
  )
  ON CONFLICT (site_id) DO NOTHING;

  -- Resolver catálogo de materiales
  SELECT id INTO v_coffee_id    FROM public.materials WHERE code = 'coffee_grounds';
  SELECT id INTO v_veggies_id   FROM public.materials WHERE code = 'vegetable_scraps';
  SELECT id INTO v_yerba_id     FROM public.materials WHERE code = 'yerba_mate';
  SELECT id INTO v_leaves_id    FROM public.materials WHERE code = 'dry_leaves';
  SELECT id INTO v_cardboard_id FROM public.materials WHERE code = 'cardboard_paper';
  SELECT id INTO v_plastics_id  FROM public.materials WHERE code = 'clean_plastics';
  SELECT id INTO v_furniture_id FROM public.materials WHERE code = 'reusable_furniture';

  -- Reglas por material en sitios demo
  IF v_coffee_id IS NOT NULL THEN
    INSERT INTO public.site_material_rules (site_id, material_id, accepted, max_kg_per_delivery, instructions)
    VALUES
      (v_site_demo_1, v_coffee_id,  true, 25.000, 'Borra escurrida en recipiente cerrado sin filtros plásticos.'),
      (v_site_demo_1, v_veggies_id, true, 30.000, 'Restos vegetales crudos sin aceites ni condimentos.'),
      (v_site_demo_1, v_yerba_id,   true, 15.000, 'Yerba mate usada escurrida, sin colillas ni plásticos.'),
      (v_site_demo_1, v_leaves_id,  true, 40.000, 'Hojas secas y poda fina trozada.'),
      (v_site_demo_2, v_coffee_id,  true, 20.000, 'Borra de café limpia sin cápsulas.'),
      (v_site_demo_2, v_veggies_id, true, 25.000, 'Cáscaras y restos vegetales crudos separados en origen.')
    ON CONFLICT (site_id, material_id) DO NOTHING;

    -- Cupos vigentes de demostración
    INSERT INTO public.site_capacity_slots (id, site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg)
    VALUES
      (v_slot_demo_1, v_site_demo_1, now() + interval '1 hour', now() + interval '14 days', 120.000, 0.000, 0.000),
      (v_slot_demo_2, v_site_demo_2, now() + interval '1 hour', now() + interval '14 days',  85.000, 0.000, 0.000)
    ON CONFLICT (id) DO UPDATE
      SET start_at = EXCLUDED.start_at,
          end_at = EXCLUDED.end_at;

    -- 6. Publicaciones sintéticas (Demo) distribuidas en barrios de CABA
    --    Todas cuantizadas con private.snap_to_public_grid(..., 500) y con direcciones ficticias.
    PERFORM 1;

    -- 6.1 Caballito — Borra de café (Orgánico)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4428, -34.6186), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555501', v_user_neighbor, v_coffee_id,
      'Borra de café separada en origen — Caballito (Demo)',
      'Ejemplo sintético: balde limpio de 8 kg con borra de café escurrida, sin filtros ni cápsulas.',
      8.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, title = EXCLUDED.title, description = EXCLUDED.description, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555501', v_pt, 'Dirección Sintética Demo 101, Caballito (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.2 Caballito Norte — Restos vegetales crudos (Orgánico)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4486, -34.6118), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555502', v_user_neighbor_b, v_veggies_id,
      'Restos vegetales crudos de verdulería — Caballito (Demo)',
      'Ejemplo sintético: hojas verdes, cáscaras de frutas y verduras crudas sin bolsas plásticas.',
      18.500, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555502', v_pt, 'Dirección Sintética Demo 202, Caballito (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.3 Almagro — Yerba mate y café de oficina (Orgánico)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4214, -34.6098), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555503', v_user_neighbor, v_yerba_id,
      'Yerba mate escurrida de espacio comunitario — Almagro (Demo)',
      'Ejemplo sintético: recipiente reutilizable con yerba mate usada y seca, apta para compostaje.',
      4.500, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555503', v_pt, 'Dirección Sintética Demo 303, Almagro (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.4 Villa Crespo — Borra de café de tostador (Orgánico)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4385, -34.5994), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555504', v_user_neighbor_b, v_coffee_id,
      'Borra de café de cafetería de barrio — Villa Crespo (Demo)',
      'Ejemplo sintético: 12 kg de borra fresca del día separada en origen, lista para retiro.',
      12.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555504', v_pt, 'Dirección Sintética Demo 404, Villa Crespo (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.5 Flores — Hojas secas y poda fina (Orgánico carbono)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4628, -34.6279), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555505', v_user_neighbor, v_leaves_id,
      'Hojas secas y poda fina para estructurante — Flores (Demo)',
      'Ejemplo sintético: 3 bolsas de hojas secas limpias sin tierra ni plásticos, ideal aporte de carbono.',
      14.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555505', v_pt, 'Dirección Sintética Demo 505, Flores (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.6 Boedo — Restos vegetales crudos hogareños (Orgánico)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4202, -34.6295), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555506', v_user_neighbor_b, v_veggies_id,
      'Cáscaras y restos vegetales crudos — Boedo (Demo)',
      'Ejemplo sintético: 5 kg de restos vegetales crudos separados en origen por consorcio.',
      5.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555506', v_pt, 'Dirección Sintética Demo 606, Boedo (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.7 Palermo — Borra de café y cáscaras de juguería (Orgánico)
    v_pt := ST_SetSRID(ST_MakePoint(-58.4268, -34.5882), 4326)::geography(Point, 4326);
    INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
    VALUES (
      '55555555-5555-4555-8555-555555555507', v_user_neighbor, v_coffee_id,
      'Borra de café de especialidad — Palermo (Demo)',
      'Ejemplo sintético: 15 kg de borra separada en origen, sin leche ni aditivos.',
      15.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
      now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
    )
    ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
    INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
    VALUES ('55555555-5555-4555-8555-555555555507', v_pt, 'Dirección Sintética Demo 707, Palermo (No real)', 'Nota privada demo.')
    ON CONFLICT (listing_id) DO NOTHING;

    -- 6.8 Caballito — Cartón y papel limpios (Seco)
    IF v_cardboard_id IS NOT NULL THEN
      v_pt := ST_SetSRID(ST_MakePoint(-58.4368, -34.6224), 4326)::geography(Point, 4326);
      INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
      VALUES (
        '55555555-5555-4555-8555-555555555508', v_user_neighbor, v_cardboard_id,
        'Cajas de cartón corrugado plegadas — Caballito (Demo)',
        'Ejemplo sintético: cartón limpio y seco atado en fardos, sin restos de grasa.',
        10.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
        now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
      )
      ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
      INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
      VALUES ('55555555-5555-4555-8555-555555555508', v_pt, 'Dirección Sintética Demo 808, Caballito (No real)', 'Nota privada demo.')
      ON CONFLICT (listing_id) DO NOTHING;
    END IF;

    -- 6.9 Almagro — Plásticos limpios y secos (Seco)
    IF v_plastics_id IS NOT NULL THEN
      v_pt := ST_SetSRID(ST_MakePoint(-58.4242, -34.6145), 4326)::geography(Point, 4326);
      INSERT INTO public.listings (id, author_id, material_id, title, description, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
      VALUES (
        '55555555-5555-4555-8555-555555555509', v_user_neighbor_b, v_plastics_id,
        'Envases PET y tapitas limpios — Almagro (Demo)',
        'Ejemplo sintético: botellas enjuagadas y aplastadas en bolsa reutilizable.',
        6.000, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
        now() - interval '1 hour', now() + interval '14 days', now() + interval '14 days'
      )
      ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
      INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
      VALUES ('55555555-5555-4555-8555-555555555509', v_pt, 'Dirección Sintética Demo 909, Almagro (No real)', 'Nota privada demo.')
      ON CONFLICT (listing_id) DO NOTHING;
    END IF;

    -- 6.10 Villa Crespo — Mueble recuperable (Reutilizable, vencimiento corto 48h)
    IF v_furniture_id IS NOT NULL THEN
      v_pt := ST_SetSRID(ST_MakePoint(-58.4425, -34.6022), 4326)::geography(Point, 4326);
      INSERT INTO public.listings (id, author_id, material_id, title, description, units, source_type, status, public_location, available_from, available_to, expires_at)
      VALUES (
        '55555555-5555-4555-8555-555555555510', v_user_neighbor, v_furniture_id,
        'Estantería de madera recuperable — Villa Crespo (Demo)',
        'Ejemplo sintético: objeto reutilizable en buen estado estructural, sin garantía de retiro.',
        1, 'source_separated', 'published', private.snap_to_public_grid(v_pt, 500),
        now() - interval '1 hour', now() + interval '48 hours', now() + interval '48 hours'
      )
      ON CONFLICT (id) DO UPDATE SET status = 'published', available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to, expires_at = EXCLUDED.expires_at, public_location = EXCLUDED.public_location;
      INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
      VALUES ('55555555-5555-4555-8555-555555555510', v_pt, 'Dirección Sintética Demo 1010, Villa Crespo (No real)', 'Nota privada demo.')
      ON CONFLICT (listing_id) DO NOTHING;
    END IF;
  END IF;
END
$$;
