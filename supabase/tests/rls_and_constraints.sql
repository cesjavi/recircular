-- ============================================================================
-- ReCircular — Suite de pruebas SQL: RLS, acceso cruzado, constraints y geodatos
-- Criterios cubiertos: AC-04, AC-18, AC-19 (y gates de AC-02/AC-03/AC-08)
--
-- Ejecución:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_constraints.sql
--
-- Toda la suite corre dentro de una transacción con ROLLBACK al final para no
-- dejar residuos en la base de desarrollo/test.
-- ============================================================================

BEGIN;

-- Preparación de fixtures sintéticos deterministas (como rol propietario/postgres)
DO $$
DECLARE
  v_u_a       constant uuid := '90000000-0000-4000-8000-000000000001';
  v_u_b       constant uuid := '90000000-0000-4000-8000-000000000002';
  v_u_coop    constant uuid := '90000000-0000-4000-8000-000000000003';
  v_u_col     constant uuid := '90000000-0000-4000-8000-000000000004';
  v_u_op      constant uuid := '90000000-0000-4000-8000-000000000005';
  v_u_pend    constant uuid := '90000000-0000-4000-8000-000000000006';
  v_u_admin   constant uuid := '90000000-0000-4000-8000-000000000007';

  v_org_ok    constant uuid := '91000000-0000-4000-8000-000000000001';
  v_org_site  constant uuid := '91000000-0000-4000-8000-000000000002';
  v_org_pend  constant uuid := '91000000-0000-4000-8000-000000000003';

  v_site_ok   constant uuid := '92000000-0000-4000-8000-000000000001';
  v_slot_ok   constant uuid := '93000000-0000-4000-8000-000000000001';
  v_list_ok   constant uuid := '94000000-0000-4000-8000-000000000001';
  v_req_ok    constant uuid := '95000000-0000-4000-8000-000000000001';
  v_pick_ok   constant uuid := '96000000-0000-4000-8000-000000000001';
  v_coffee_id uuid;
  v_pt        geography(Point, 4326);
BEGIN
  INSERT INTO auth.users (id, aud, role, email, created_at, updated_at)
  VALUES
    (v_u_a,     'authenticated', 'authenticated', 't.a@example.invalid',     now(), now()),
    (v_u_b,     'authenticated', 'authenticated', 't.b@example.invalid',     now(), now()),
    (v_u_coop,  'authenticated', 'authenticated', 't.coop@example.invalid',  now(), now()),
    (v_u_col,   'authenticated', 'authenticated', 't.col@example.invalid',   now(), now()),
    (v_u_op,    'authenticated', 'authenticated', 't.op@example.invalid',    now(), now()),
    (v_u_pend,  'authenticated', 'authenticated', 't.pend@example.invalid',  now(), now()),
    (v_u_admin, 'authenticated', 'authenticated', 't.admin@example.invalid', now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.platform_roles (user_id, role, granted_by)
  VALUES (v_u_admin, 'admin', v_u_admin)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type, verification_status, verified_at, verified_by, created_by)
  VALUES
    (v_org_ok,   'Coop Test Verificada', 'cooperative',      'verified', now(), v_u_admin, v_u_coop),
    (v_org_site, 'Sitio Test Verificado','compost_operator', 'verified', now(), v_u_admin, v_u_op),
    (v_org_pend, 'Org Test Pendiente',   'cooperative',      'pending',  NULL,  NULL,      v_u_pend);

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_org_ok, v_u_col, 'collector', 'active')
  ON CONFLICT DO NOTHING;

  v_pt := ST_SetSRID(ST_MakePoint(-58.4501, -34.6201), 4326)::geography(Point, 4326);

  INSERT INTO public.compost_sites (id, org_id, name, verification_status, verified_at, verified_by, public_location, active)
  VALUES (v_site_ok, v_org_site, 'Compostera Test', 'verified', now(), v_u_admin, private.snap_to_public_grid(v_pt, 500), true);

  INSERT INTO public.compost_site_private_locations (site_id, exact_location, address, access_instructions)
  VALUES (v_site_ok, v_pt, 'Dirección Privada Sitio 999', 'Clave de acceso privada');

  INSERT INTO public.site_capacity_slots (id, site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg)
  VALUES (v_slot_ok, v_site_ok, now() + interval '2 hours', now() + interval '6 hours', 20.000, 0.000, 0.000);

  SELECT id INTO v_coffee_id FROM public.materials WHERE code = 'coffee_grounds';

  INSERT INTO public.listings (
    id, author_id, material_id, title, estimated_kg, source_type, status,
    public_location, available_from, available_to, expires_at
  )
  VALUES (
    v_list_ok, v_u_a, v_coffee_id, 'Borra de café test', 5.000, 'source_separated', 'published',
    private.snap_to_public_grid(v_pt, 500),
    now() + interval '1 hour', now() + interval '5 hours', now() + interval '6 hours'
  );

  INSERT INTO public.listing_private_locations (listing_id, precise_location, address, pickup_notes)
  VALUES (v_list_ok, v_pt, 'Domicilio Secreto Test 123', 'Timbre 4B privado');

  INSERT INTO public.pickup_requests (
    id, listing_id, requesting_org_id, requested_by, site_id, slot_id,
    requested_kg, reserved_kg, status, expires_at
  )
  VALUES (
    v_req_ok, v_list_ok, v_org_ok, v_u_coop, v_site_ok, v_slot_ok,
    5.000, 5.000, 'accepted', now() + interval '4 hours'
  );

  INSERT INTO public.pickups (
    id, request_id, listing_id, assigned_org_id, assigned_user_id,
    site_id, slot_id, reserved_kg, scheduled_from, scheduled_to, status
  )
  VALUES (
    v_pick_ok, v_req_ok, v_list_ok, v_org_ok, v_u_col,
    v_site_ok, v_slot_ok, 5.000, now() + interval '2 hours', now() + interval '4 hours', 'assigned'
  );
END
$$;

-- ============================================================================
-- TEST 1: Constraints de dominio, capacidad, geodatos y unicidad parcial
-- ============================================================================
DO $$
DECLARE
  v_u_a      constant uuid := '90000000-0000-4000-8000-000000000001';
  v_org_ok   constant uuid := '91000000-0000-4000-8000-000000000001';
  v_site_ok  constant uuid := '92000000-0000-4000-8000-000000000001';
  v_slot_ok  constant uuid := '93000000-0000-4000-8000-000000000001';
  v_list_ok  constant uuid := '94000000-0000-4000-8000-000000000001';
  v_u_coop   constant uuid := '90000000-0000-4000-8000-000000000003';
  v_meat_id  uuid;
  v_coffee   uuid;
  v_pt       geography(Point, 4326) := ST_SetSRID(ST_MakePoint(-58.45, -34.62), 4326)::geography(Point, 4326);
BEGIN
  SELECT id INTO v_meat_id FROM public.materials WHERE code = 'meat_fish_dairy';
  SELECT id INTO v_coffee FROM public.materials WHERE code = 'coffee_grounds';

  -- 1a. Rechazar material prohibido
  BEGIN
    INSERT INTO public.listings (
      author_id, material_id, title, estimated_kg, source_type, status,
      public_location, available_from, available_to, expires_at
    )
    VALUES (
      v_u_a, v_meat_id, 'Intento carne', 3.000, 'source_separated', 'draft',
      v_pt, now() + interval '1 hour', now() + interval '2 hours', now() + interval '3 hours'
    );
    RAISE EXCEPTION 'FAIL 1a: Se permitió insertar un material prohibido.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  -- 1b. Rechazar orgánico sin estimated_kg
  BEGIN
    INSERT INTO public.listings (
      author_id, material_id, title, estimated_kg, source_type, status,
      public_location, available_from, available_to, expires_at
    )
    VALUES (
      v_u_a, v_coffee, 'Orgánico sin peso', NULL, 'source_separated', 'draft',
      v_pt, now() + interval '1 hour', now() + interval '2 hours', now() + interval '3 hours'
    );
    RAISE EXCEPTION 'FAIL 1b: Se permitió orgánico sin estimated_kg.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  -- 1c. Rechazar solapamiento de slots (EXCLUDE USING gist)
  BEGIN
    INSERT INTO public.site_capacity_slots (site_id, start_at, end_at, max_kg)
    VALUES (v_site_ok, now() + interval '3 hours', now() + interval '7 hours', 10.000);
    RAISE EXCEPTION 'FAIL 1c: Se permitió crear un slot solapado.';
  EXCEPTION WHEN exclusion_violation THEN
    NULL;
  END;

  -- 1d. Rechazar reserved_kg + accepted_kg > max_kg
  BEGIN
    UPDATE public.site_capacity_slots
       SET reserved_kg = 15.000, accepted_kg = 10.000
     WHERE id = v_slot_ok;
    RAISE EXCEPTION 'FAIL 1d: Se permitió exceder max_kg en slot.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- 1e. Rechazar doble pickup_request aceptado para el mismo listing
  BEGIN
    INSERT INTO public.pickup_requests (
      listing_id, requesting_org_id, requested_by, site_id, slot_id,
      requested_kg, reserved_kg, status, expires_at
    )
    VALUES (
      v_list_ok, v_org_ok, v_u_coop, v_site_ok, v_slot_ok,
      5.000, 5.000, 'accepted', now() + interval '4 hours'
    );
    RAISE EXCEPTION 'FAIL 1e: Se permitieron dos solicitudes aceptadas para la misma publicación.';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  -- 1f. Rechazar polígono inválido (auto-intersección en moño)
  BEGIN
    INSERT INTO public.organization_areas (organization_id, label, coverage)
    VALUES (
      v_org_ok,
      'Polígono inválido',
      ST_GeogFromText('SRID=4326;MULTIPOLYGON(((-58.46 -34.62, -58.44 -34.64, -58.44 -34.62, -58.46 -34.64, -58.46 -34.62)))')
    );
    RAISE EXCEPTION 'FAIL 1f: Se permitió polígono inválido en organization_areas.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- 1g. Verificar grilla pública determinista de 500 m (no coincide con punto exacto)
  IF ST_Distance(v_pt, private.snap_to_public_grid(v_pt, 500)) = 0 THEN
    RAISE EXCEPTION 'FAIL 1g: La grilla pública devolvió el punto exacto sin cuantizar.';
  END IF;
END
$$;

-- ============================================================================
-- TEST 2: Sesión anónima (AC-04, AC-18)
-- ============================================================================
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_count integer;
BEGIN
  -- Debe poder leer catálogo habilitado y publicaciones vigentes
  SELECT count(*) INTO v_count FROM public.materials;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'FAIL 2a: anon no pudo leer materials habilitados.';
  END IF;

  -- NO debe tener permiso sobre listing_private_locations
  BEGIN
    PERFORM * FROM public.listing_private_locations LIMIT 1;
    RAISE EXCEPTION 'FAIL 2b: anon pudo consultar listing_private_locations.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- NO debe tener permiso sobre compost_site_private_locations
  BEGIN
    PERFORM * FROM public.compost_site_private_locations LIMIT 1;
    RAISE EXCEPTION 'FAIL 2c: anon pudo consultar compost_site_private_locations.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- NO debe tener permiso sobre platform_roles, outbox ni idempotency_records
  BEGIN
    PERFORM * FROM public.platform_roles LIMIT 1;
    RAISE EXCEPTION 'FAIL 2d: anon pudo consultar platform_roles.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

RESET ROLE;

-- ============================================================================
-- TEST 3: Vecino B no ve dirección privada de Vecino A ni puede escalar privilegios
-- ============================================================================
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000002', true);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
    FROM public.listing_private_locations
   WHERE listing_id = '94000000-0000-4000-8000-000000000001';

  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL 3a: Vecino B pudo leer listing_private_locations ajeno.';
  END IF;

  -- Intento de autoasignación en platform_roles debe fallar
  BEGIN
    INSERT INTO public.platform_roles (user_id, role)
    VALUES ('90000000-0000-4000-8000-000000000002', 'admin');
    RAISE EXCEPTION 'FAIL 3b: Vecino B pudo autoasignarse rol admin.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Intento de autoverificar organización al crearla debe fallar
  BEGIN
    INSERT INTO public.organizations (name, type, verification_status, verified_at, created_by)
    VALUES ('Org Fraudulenta', 'cooperative', 'verified', now(), '90000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'FAIL 3c: Usuario pudo autoverificar organización.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

-- ============================================================================
-- TEST 4: Organización pendiente NO puede autoverificarse ni solicitar retiro (AC-02)
-- ============================================================================
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000006', true);

DO $$
BEGIN
  -- 4a. Intento de autoverificación por UPDATE de owner debe fallar
  BEGIN
    UPDATE public.organizations
       SET verification_status = 'verified', verified_at = now()
     WHERE id = '91000000-0000-4000-8000-000000000003';
    RAISE EXCEPTION 'FAIL 4a: Owner de organización pendiente pudo autoverificarla vía UPDATE.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- 4b. Organización pendiente no puede insertar pickup_request
  BEGIN
    INSERT INTO public.pickup_requests (
      listing_id, requesting_org_id, requested_by, site_id, slot_id,
      requested_kg, status, expires_at
    )
    VALUES (
      '94000000-0000-4000-8000-000000000001',
      '91000000-0000-4000-8000-000000000003',
      '90000000-0000-4000-8000-000000000006',
      '92000000-0000-4000-8000-000000000001',
      '93000000-0000-4000-8000-000000000001',
      5.000,
      'pending',
      now() + interval '3 hours'
    );
    RAISE EXCEPTION 'FAIL 4b: Organización pendiente pudo insertar pickup_request.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

-- ============================================================================
-- TEST 5: Recuperador asignado SÍ accede a ubicaciones privadas del retiro activo
-- ============================================================================
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000004', true);

DO $$
DECLARE
  v_list_priv integer;
  v_site_priv integer;
BEGIN
  SELECT count(*) INTO v_list_priv
    FROM public.listing_private_locations
   WHERE listing_id = '94000000-0000-4000-8000-000000000001';

  SELECT count(*) INTO v_site_priv
    FROM public.compost_site_private_locations
   WHERE site_id = '92000000-0000-4000-8000-000000000001';

  IF v_list_priv <> 1 OR v_site_priv <> 1 THEN
    RAISE EXCEPTION 'FAIL 5a: Recuperador asignado no pudo leer ubicaciones privadas de su retiro activo.';
  END IF;
END
$$;

-- ============================================================================
-- TEST 6: Operador verificado NO puede alterar reserved_kg directamente (AC-18)
-- ============================================================================
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000005', true);

DO $$
BEGIN
  BEGIN
    UPDATE public.site_capacity_slots
       SET reserved_kg = 9.000
     WHERE id = '93000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'FAIL 6a: Operador pudo alterar reserved_kg fuera de RPC transaccional.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

-- ============================================================================
-- TEST 7: RPCs auditadas de P03 (verificación admin + aceptación de invitación)
-- ============================================================================
RESET ROLE;

DO $$
DECLARE
  v_u_invited constant uuid := '90000000-0000-4000-8000-000000000008';
  v_token_h   constant text := repeat('b', 64);
  v_prof_cnt  integer;
BEGIN
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES (v_u_invited, 'authenticated', 'authenticated', 't.invited@example.invalid', '{"display_name":"Invitado Test"}', now(), now())
  ON CONFLICT (id) DO NOTHING;

  SELECT count(*) INTO v_prof_cnt FROM public.profiles WHERE id = v_u_invited;
  IF v_prof_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL 7a: on_auth_user_created no creó el perfil automáticamente.';
  END IF;

  INSERT INTO public.organization_invitations (
    organization_id, email, role, token_hash, status, invited_by, expires_at
  )
  VALUES (
    '91000000-0000-4000-8000-000000000001',
    't.invited@example.invalid',
    'collector',
    v_token_h,
    'pending',
    '90000000-0000-4000-8000-000000000003',
    now() + interval '2 days'
  );
END
$$;

SET LOCAL ROLE authenticated;

-- 7b. Owner no puede verificar vía RPC
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000006', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.admin_verify_organization('91000000-0000-4000-8000-000000000003', 'verified', 'Autoverificación');
    RAISE EXCEPTION 'FAIL 7b: Owner pudo invocar admin_verify_organization.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

-- 7c. Admin verifica organización y genera evento de auditoría
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000007', true);
DO $$
DECLARE
  v_org public.organizations;
BEGIN
  v_org := public.admin_verify_organization('91000000-0000-4000-8000-000000000003', 'verified', 'Verificación test');
  IF v_org.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'FAIL 7c: admin_verify_organization no actualizó el estado.';
  END IF;
END
$$;

-- 7d. Otro usuario no puede aceptar invitación emitida para otro email
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000002', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.accept_organization_invitation(repeat('b', 64));
    RAISE EXCEPTION 'FAIL 7d: Usuario con email distinto pudo aceptar invitación ajena.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

-- 7e. Usuario invitado con email correcto sí acepta invitación
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000008', true);
DO $$
DECLARE
  v_m public.organization_members;
BEGIN
  v_m := public.accept_organization_invitation(repeat('b', 64));
  IF v_m.role <> 'collector' OR v_m.status <> 'active' THEN
    RAISE EXCEPTION 'FAIL 7e: accept_organization_invitation no activó la membresía.';
  END IF;
END
$$;

-- ============================================================================
-- TEST 8: Bucket privado Storage y RPCs de publicaciones P04
-- ============================================================================
RESET ROLE;

DO $$
DECLARE
  v_is_pub boolean;
BEGIN
  SELECT public INTO v_is_pub FROM storage.buckets WHERE id = 'listing-photos';
  IF v_is_pub IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL 8a: Bucket listing-photos no existe o es público.';
  END IF;
END
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000001', true);

DO $$
DECLARE
  v_created record;
  v_pub     public.listings;
  v_can     public.listings;
BEGIN
  SELECT * INTO v_created
    FROM public.create_listing_with_private_location(
      'coffee_grounds',
      'Borra de café P04',
      'Recipiente limpio',
      6.500,
      NULL,
      'source_separated',
      now() + interval '1 hour',
      now() + interval '4 hours',
      now() + interval '6 hours',
      -34.622345,
      -58.451789,
      'Domicilio Secreto P04 555',
      'Timbre secreto',
      NULL
    );

  IF v_created.status <> 'draft' THEN
    RAISE EXCEPTION 'FAIL 8b1: La publicación no nació en draft.';
  END IF;

  IF abs(v_created.public_lat - (-34.622345)) < 0.000001 AND abs(v_created.public_lon - (-58.451789)) < 0.000001 THEN
    RAISE EXCEPTION 'FAIL 8b2: public_location devolvió la coordenada exacta.';
  END IF;

  v_pub := public.publish_listing(v_created.id);
  IF v_pub.status <> 'published' THEN
    RAISE EXCEPTION 'FAIL 8c: publish_listing no transicionó a published.';
  END IF;

  v_can := public.cancel_listing(v_created.id, 'Cancelación test');
  IF v_can.status <> 'cancelled' THEN
    RAISE EXCEPTION 'FAIL 8d: cancel_listing no transicionó a cancelled.';
  END IF;
END
$$;

-- ============================================================================
-- TEST 9: Búsqueda espacial pública PostGIS (P05 / AC-04, AC-05)
-- ============================================================================
RESET ROLE;

DO $$
DECLARE
  v_u      constant uuid := '90000000-0000-4000-8000-000000000001';
  v_coffee uuid;
BEGIN
  SELECT id INTO v_coffee FROM public.materials WHERE code = 'coffee_grounds';

  INSERT INTO public.listings (id, author_id, material_id, title, estimated_kg, source_type, status, public_location, available_from, available_to, expires_at)
  VALUES
    (
      '94000000-0000-4000-8000-000000000091',
      v_u,
      v_coffee,
      'Borra espacial cercana',
      5,
      'source_separated',
      'published',
      ST_SetSRID(ST_MakePoint(-58.4450, -34.6190), 4326)::geography(Point, 4326),
      now(),
      now() + interval '4 hours',
      now() + interval '6 hours'
    ),
    (
      '94000000-0000-4000-8000-000000000092',
      v_u,
      v_coffee,
      'Borra espacial lejana',
      5,
      'source_separated',
      'published',
      ST_SetSRID(ST_MakePoint(-58.3830, -34.6030), 4326)::geography(Point, 4326),
      now(),
      now() + interval '4 hours',
      now() + interval '6 hours'
    );
END
$$;

SET LOCAL ROLE anon;

DO $$
DECLARE
  v_row record;
BEGIN
  SELECT * INTO v_row
    FROM public.search_public_listings(-34.6180, -58.4430, 2000, 'organic', 'coffee_grounds', 10, NULL, NULL)
   LIMIT 1;

  IF v_row.id <> '94000000-0000-4000-8000-000000000091' THEN
    RAISE EXCEPTION 'FAIL 9a: search_public_listings no devolvió la publicación cercana esperada.';
  END IF;

  IF (v_row.approx_distance_m % 100) <> 0 THEN
    RAISE EXCEPTION 'FAIL 9b: approx_distance_m no está redondeado a 100 m.';
  END IF;

  BEGIN
    PERFORM * FROM public.search_public_listings(-34.6180, -58.4430, 50000, NULL, NULL, 10, NULL, NULL);
    RAISE EXCEPTION 'FAIL 9c: Se permitió radio > 10000 m.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;
END
$$;

-- ============================================================================
-- TEST 10: Composteras, cobertura MultiPolygon y slots seguros (P06 / AC-06)
-- ============================================================================
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000003', true);

DO $$
DECLARE
  v_org_id   constant uuid := '91000000-0000-4000-8000-000000000001';
  v_site     record;
  v_cov      record;
  v_poly     constant jsonb := '{"type":"MultiPolygon","coordinates":[[[[-58.455,-34.626],[-58.431,-34.626],[-58.431,-34.610],[-58.455,-34.610],[-58.455,-34.626]]]]}'::jsonb;
BEGIN
  SELECT * INTO v_site
    FROM public.create_compost_site_with_private_location(
      v_org_id,
      'Compostera Test P06',
      -34.6188,
      -58.4422,
      'Domicilio Privado Compostera P06 123',
      'Portón verde',
      'Solo orgánicos limpios',
      '{"mon":{"open":"09:00","close":"17:00"}}'::jsonb,
      'America/Argentina/Buenos_Aires'
    );

  IF v_site.verification_status <> 'pending' THEN
    RAISE EXCEPTION 'FAIL 10a: El sitio debe crearse en verification_status = pending.';
  END IF;

  SELECT * INTO v_cov
    FROM public.upsert_organization_coverage(v_org_id, 'Caballito Test P06', v_poly);

  IF NOT public.check_point_in_org_coverage(v_org_id, -34.6180, -58.4430) THEN
    RAISE EXCEPTION 'FAIL 10b1: Punto interior no reconocido dentro de cobertura.';
  END IF;

  IF NOT public.check_point_in_org_coverage(v_org_id, -34.6180, -58.4550) THEN
    RAISE EXCEPTION 'FAIL 10b2: Punto sobre el borde exacto no reconocido por ST_Covers.';
  END IF;

  IF public.check_point_in_org_coverage(v_org_id, -34.5500, -58.4600) THEN
    RAISE EXCEPTION 'FAIL 10b3: Punto exterior reconocido erróneamente dentro de cobertura.';
  END IF;

  -- No admin no puede verificar sitio
  BEGIN
    PERFORM * FROM public.admin_verify_compost_site(v_site.id, 'verified', 'Autoverificación');
    RAISE EXCEPTION 'FAIL 10e: Un usuario sin platform_roles pudo verificar un sitio.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('recircular.test_p06_site_id', v_site.id::text, true);
END
$$;

-- Platform admin verifica el sitio antes de operar cupos
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000007', true);

DO $$
DECLARE
  v_site_id  uuid := current_setting('recircular.test_p06_site_id')::uuid;
  v_verified record;
BEGIN
  SELECT * INTO v_verified FROM public.admin_verify_compost_site(v_site_id, 'verified', 'Verificado en test P06');
  IF v_verified.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'FAIL 10f: Platform admin no pudo verificar el sitio.';
  END IF;
END
$$;

-- Crear slot con consumo simulado como owner de DB y probar update_capacity_slot_safe
RESET ROLE;
DO $$
DECLARE
  v_site_id uuid := current_setting('recircular.test_p06_site_id')::uuid;
  v_slot_id uuid;
BEGIN
  INSERT INTO public.site_capacity_slots (site_id, start_at, end_at, max_kg, reserved_kg, accepted_kg)
  VALUES (v_site_id, now() + interval '1 day', now() + interval '1 day 4 hours', 50, 20, 10)
  RETURNING id INTO v_slot_id;

  PERFORM set_config('recircular.test_p06_slot_id', v_slot_id::text, true);
END
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000003', true);

DO $$
DECLARE
  v_slot_id uuid := current_setting('recircular.test_p06_slot_id')::uuid;
  v_updated record;
BEGIN
  BEGIN
    PERFORM * FROM public.update_capacity_slot_safe(v_slot_id, 25, NULL, NULL);
    RAISE EXCEPTION 'FAIL 10c: Se permitió reducir max_kg debajo de reserved_kg + accepted_kg.';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  SELECT * INTO v_updated FROM public.update_capacity_slot_safe(v_slot_id, 60, NULL, NULL);
  IF v_updated.max_kg <> 60 THEN
    RAISE EXCEPTION 'FAIL 10d: update_capacity_slot_safe no actualizó max_kg a 60.';
  END IF;
END
$$;

-- ============================================================================
-- TEST 11: Motor de matching determinista y privacidad (P07 / AC-04, AC-05, AC-07)
-- ============================================================================
RESET ROLE;
SET LOCAL ROLE anon;

DO $$
BEGIN
  BEGIN
    PERFORM public.get_listing_matching_context('94000000-0000-4000-8000-000000000001'::uuid, 10000);
    RAISE EXCEPTION 'FAIL 11a: anon pudo invocar get_listing_matching_context.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

RESET ROLE;
SET LOCAL ROLE authenticated;

-- Vecino B (sin org verificada ni autor) no puede consultar matching de Vecino A
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000002', true);
DO $$
BEGIN
  BEGIN
    PERFORM public.get_listing_matching_context('94000000-0000-4000-8000-000000000001'::uuid, 10000);
    RAISE EXCEPTION 'FAIL 11b: Tercero sin org verificada pudo consultar matching ajeno.';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

-- Autor (Vecino A) sí puede consultar contexto sanitizado sin direcciones privadas
SELECT set_config('request.jwt.claim.sub', '90000000-0000-4000-8000-000000000001', true);
DO $$
DECLARE
  v_ctx jsonb;
BEGIN
  v_ctx := public.get_listing_matching_context('94000000-0000-4000-8000-000000000001'::uuid, 10000);
  IF (v_ctx->'listing'->>'id') <> '94000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'FAIL 11c: get_listing_matching_context no devolvió la publicación solicitada.';
  END IF;
  IF v_ctx::text ILIKE '%Domicilio Secreto%' OR v_ctx::text ILIKE '%Clave de acceso privada%' THEN
    RAISE EXCEPTION 'FAIL 11d: get_listing_matching_context expuso datos privados.';
  END IF;
END
$$;

RESET ROLE;
ROLLBACK;
