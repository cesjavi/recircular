-- ============================================================================
-- ReCircular — Migración 12: RPCs transaccionales de reservas, retiros e idempotencia
-- Fase 2B (P08 — AC-08, AC-09, AC-10, AC-11, AC-12, AC-18):
--   - Ajuste controlado del trigger prevent_direct_slot_balance_tampering para
--     permitir mutaciones de reserved_kg/accepted_kg únicamente desde RPCs
--     SECURITY DEFINER que activan el flag transaccional local.
--   - Helpers de idempotencia transaccional (actor, operation, key, payload_hash)
--     con bloqueo advisory anti-carrera.
--   - create_pickup_request
--   - accept_pickup_request (bloqueo listing -> slot -> request, AC-08 / AC-09)
--   - reject_pickup_request
--   - cancel_pickup_request
--   - assign_pickup_collector
--   - get_pickup_meeting_point (acceso temporal a ubicación exacta)
--   - collect_pickup (solo recuperador asignado, AC-12)
--   - cancel_pickup (prohibido tras collected; liberación única, AC-11)
--   - report_pickup_exception (resolución auditada tras retiro, AC-11)
--   - expire_stale_records (barrido seguro de vencimientos)
-- ============================================================================

-- 1. Trigger de saldos en site_capacity_slots:
--    bloquea siempre UPDATE directos de anon/authenticated, y exige además el flag
--    local de transacción recircular.allow_slot_balance_mutation='true' cuando un
--    usuario autenticado opera a través de una RPC SECURITY DEFINER.
CREATE OR REPLACE FUNCTION private.prevent_direct_slot_balance_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.reserved_kg IS DISTINCT FROM OLD.reserved_kg
     OR NEW.accepted_kg IS DISTINCT FROM OLD.accepted_kg THEN
    IF current_user IN ('anon', 'authenticated') THEN
      RAISE EXCEPTION 'reserved_kg y accepted_kg solo pueden modificarse mediante RPC transaccional.'
        USING ERRCODE = '42501';
    END IF;

    IF current_setting('role', true) IN ('anon', 'authenticated')
       AND current_setting('recircular.allow_slot_balance_mutation', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'reserved_kg y accepted_kg solo pueden modificarse mediante RPC transaccional autorizada.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_direct_slot_balance_tampering() FROM PUBLIC;

-- 2. Helpers internos de idempotencia (actor_id, operation, key, payload_hash)
CREATE OR REPLACE FUNCTION private.lookup_idempotency(
  p_actor_id uuid,
  p_operation text,
  p_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rec public.idempotency_records;
BEGIN
  IF p_key IS NULL OR char_length(btrim(p_key)) < 8 OR char_length(btrim(p_key)) > 128 THEN
    RAISE EXCEPTION 'Idempotency-Key inválida (debe tener entre 8 y 128 caracteres).'
      USING ERRCODE = '22023';
  END IF;

  IF p_payload_hash IS NULL OR char_length(btrim(p_payload_hash)) < 16 OR char_length(btrim(p_payload_hash)) > 128 THEN
    RAISE EXCEPTION 'Hash de payload de idempotencia inválido.'
      USING ERRCODE = '22023';
  END IF;

  -- Serializa reintentos simultáneos con la misma clave dentro de la transacción
  PERFORM pg_advisory_xact_lock(
    hashtext(p_actor_id::text || ':' || p_operation || ':' || btrim(p_key))
  );

  SELECT *
    INTO v_rec
    FROM public.idempotency_records
   WHERE actor_id = p_actor_id
     AND operation = p_operation
     AND key = btrim(p_key);

  IF FOUND THEN
    IF v_rec.payload_hash <> btrim(p_payload_hash) THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: La Idempotency-Key ya fue utilizada con un payload diferente.'
        USING ERRCODE = '23505';
    END IF;

    RETURN COALESCE(v_rec.response_body, '{}'::jsonb) || jsonb_build_object('replayed', true);
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private.save_idempotency(
  p_actor_id uuid,
  p_operation text,
  p_key text,
  p_payload_hash text,
  p_result_ref text,
  p_response_code integer,
  p_response_body jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.idempotency_records (
    actor_id,
    operation,
    key,
    payload_hash,
    result_ref,
    response_code,
    response_body,
    expires_at
  )
  VALUES (
    p_actor_id,
    p_operation,
    btrim(p_key),
    btrim(p_payload_hash),
    p_result_ref,
    p_response_code,
    p_response_body,
    now() + interval '24 hours'
  );
END;
$$;

REVOKE ALL ON FUNCTION private.lookup_idempotency(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.save_idempotency(uuid, text, text, text, text, integer, jsonb) FROM PUBLIC;

-- 3. Crear solicitud de retiro (cooperativa verificada con cobertura)
CREATE OR REPLACE FUNCTION public.create_pickup_request(
  p_listing_id uuid,
  p_requesting_org_id uuid,
  p_site_id uuid,
  p_slot_id uuid,
  p_requested_kg numeric,
  p_idempotency_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id   uuid := auth.uid();
  v_now        timestamptz := now();
  v_replay     jsonb;
  v_listing    record;
  v_org        public.organizations;
  v_site       public.compost_sites;
  v_site_org   public.organizations;
  v_rule       public.site_material_rules;
  v_slot       public.site_capacity_slots;
  v_req        public.pickup_requests;
  v_req_kg     numeric(12, 3);
  v_result     jsonb;
  v_op_user    uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  v_replay := private.lookup_idempotency(v_actor_id, 'pickup_request.create', p_idempotency_key, p_payload_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  -- Verificar membresía activa y verificación real de la cooperativa solicitante
  IF NOT private.is_org_member(
    p_requesting_org_id,
    ARRAY['owner','dispatcher']::public.organization_member_role[]
  ) THEN
    RAISE EXCEPTION 'Solo el propietario o coordinador activo de la organización puede crear solicitudes de retiro.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = p_requesting_org_id;
  IF NOT FOUND OR v_org.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'Una organización no verificada no puede solicitar retiros operativos.'
      USING ERRCODE = '42501';
  END IF;

  -- Bloquear publicación para evaluar vigencia y estado de forma consistente
  SELECT l.*, m.stream, m.code AS material_code, m.label AS material_label, m.enabled AS material_enabled
    INTO v_listing
    FROM public.listings l
    JOIN public.materials m ON m.id = l.material_id
   WHERE l.id = p_listing_id
   FOR UPDATE OF l;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publicación no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF v_listing.status = 'published' AND (v_listing.expires_at <= v_now OR v_listing.available_to <= v_now) THEN
    UPDATE public.listings SET status = 'expired' WHERE id = v_listing.id;
    RAISE EXCEPTION 'La publicación venció y ya no acepta solicitudes.' USING ERRCODE = '22023';
  END IF;

  IF v_listing.status <> 'published' THEN
    RAISE EXCEPTION 'La publicación no está disponible para nuevas solicitudes (estado actual: %).', v_listing.status
      USING ERRCODE = '23505';
  END IF;

  IF v_listing.stream = 'reuse' THEN
    RAISE EXCEPTION 'Los objetos reutilizables no utilizan solicitudes ni retiros coordinados en el MVP.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT v_listing.material_enabled THEN
    RAISE EXCEPTION 'El material de esta publicación no está habilitado.' USING ERRCODE = '22023';
  END IF;

  -- Cobertura territorial obligatoria sobre public_location
  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_areas oa
     WHERE oa.organization_id = p_requesting_org_id
       AND oa.active = true
       AND ST_Covers(oa.coverage, v_listing.public_location)
  ) THEN
    RAISE EXCEPTION 'La publicación está fuera de la cobertura territorial verificada de tu organización.'
      USING ERRCODE = '22023';
  END IF;

  IF v_listing.stream = 'organic' THEN
    IF p_site_id IS NULL OR p_slot_id IS NULL THEN
      RAISE EXCEPTION 'Para orgánicos es obligatorio indicar compostera verificada (siteId) y ventana de cupo (slotId).'
        USING ERRCODE = '22023';
    END IF;

    IF v_listing.source_type <> 'source_separated' OR v_listing.estimated_kg IS NULL THEN
      RAISE EXCEPTION 'Solo orgánicos separados en origen con peso estimado admiten reserva en compostera.'
        USING ERRCODE = '22023';
    END IF;

    v_req_kg := COALESCE(p_requested_kg, v_listing.estimated_kg);
    IF v_req_kg <> v_listing.estimated_kg THEN
      RAISE EXCEPTION 'En el MVP el peso solicitado debe coincidir con el peso estimado de la publicación (% kg).', v_listing.estimated_kg
        USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_site FROM public.compost_sites WHERE id = p_site_id;
    IF NOT FOUND OR NOT v_site.active OR v_site.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'El sitio receptor seleccionado no está verificado o no está activo.'
        USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_site_org FROM public.organizations WHERE id = v_site.org_id;
    IF NOT FOUND OR v_site_org.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'La organización operadora del sitio receptor no está verificada.'
        USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_rule
      FROM public.site_material_rules
     WHERE site_id = p_site_id
       AND material_id = v_listing.material_id;

    IF NOT FOUND OR NOT v_rule.accepted THEN
      RAISE EXCEPTION 'El sitio receptor no acepta este material.' USING ERRCODE = '22023';
    END IF;

    IF v_rule.max_kg_per_delivery IS NOT NULL AND v_req_kg > v_rule.max_kg_per_delivery THEN
      RAISE EXCEPTION 'El peso supera el máximo por entrega del sitio receptor.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_slot
      FROM public.site_capacity_slots
     WHERE id = p_slot_id
       AND site_id = p_site_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'La ventana de capacidad no existe para ese sitio receptor.' USING ERRCODE = 'P0002';
    END IF;

    IF v_slot.end_at <= v_now
       OR v_slot.start_at >= v_listing.available_to
       OR v_slot.end_at <= v_listing.available_from THEN
      RAISE EXCEPTION 'La ventana del cupo no se superpone con la disponibilidad de la publicación.'
        USING ERRCODE = '22023';
    END IF;

    IF (v_slot.max_kg - v_slot.reserved_kg - v_slot.accepted_kg) < v_req_kg THEN
      RAISE EXCEPTION 'Cupo insuficiente en la ventana seleccionada.' USING ERRCODE = '23505';
    END IF;
  ELSE
    -- Reciclables secos (dry): permite sin sitio/slot
    v_req_kg := COALESCE(p_requested_kg, v_listing.estimated_kg);
  END IF;

  INSERT INTO public.pickup_requests (
    listing_id,
    requesting_org_id,
    requested_by,
    site_id,
    slot_id,
    requested_kg,
    reserved_kg,
    status,
    expires_at
  )
  VALUES (
    p_listing_id,
    p_requesting_org_id,
    v_actor_id,
    p_site_id,
    p_slot_id,
    v_req_kg,
    NULL,
    'pending',
    LEAST(v_listing.expires_at, v_now + interval '2 hours')
  )
  RETURNING * INTO v_req;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata
  )
  VALUES (
    'pickup_request',
    v_req.id,
    v_actor_id,
    'pickup_request.created',
    NULL,
    'pending',
    btrim(p_idempotency_key),
    jsonb_build_object(
      'listingId', v_req.listing_id,
      'requestingOrgId', v_req.requesting_org_id,
      'siteId', v_req.site_id,
      'slotId', v_req.slot_id,
      'requestedKg', v_req.requested_kg
    )
  );

  -- Notificación in-app al autor de la publicación y al operador del sitio receptor (si aplica)
  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_listing.author_id,
    'pickup_request.created',
    'pickup_request',
    v_req.id,
    'Nueva solicitud de retiro para tu publicación',
    format('Una organización verificada solicitó retirar "%s".', v_listing.title)
  );

  IF v_site.id IS NOT NULL THEN
    FOR v_op_user IN
      SELECT om.user_id
        FROM public.organization_members om
       WHERE om.organization_id = v_site.org_id
         AND om.status = 'active'
         AND om.role IN ('owner', 'operator')
    LOOP
      INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
      VALUES (
        v_op_user,
        'pickup_request.pending_acceptance',
        'pickup_request',
        v_req.id,
        'Solicitud pendiente de aceptación de cupo',
        format('Se solicitaron %s kg en %s.', COALESCE(v_req.requested_kg::text, '0'), v_site.name)
      );
    END LOOP;
  END IF;

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'pickup_request.created',
    jsonb_build_object(
      'requestId', v_req.id,
      'listingId', v_req.listing_id,
      'siteId', v_req.site_id
    ),
    'pickup_request.created:' || v_req.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  v_result := jsonb_build_object(
    'id', v_req.id,
    'listingId', v_req.listing_id,
    'requestingOrgId', v_req.requesting_org_id,
    'requestedBy', v_req.requested_by,
    'siteId', v_req.site_id,
    'slotId', v_req.slot_id,
    'requestedKg', v_req.requested_kg,
    'reservedKg', v_req.reserved_kg,
    'status', v_req.status,
    'expiresAt', v_req.expires_at,
    'createdAt', v_req.created_at,
    'replayed', false
  );

  PERFORM private.save_idempotency(
    v_actor_id, 'pickup_request.create', p_idempotency_key, p_payload_hash,
    v_req.id::text, 201, v_result
  );

  RETURN v_result;
END;
$$;

-- 4. Aceptar solicitud de retiro en transacción atómica con bloqueo consistente (AC-08, AC-09, AC-10)
CREATE OR REPLACE FUNCTION public.accept_pickup_request(
  p_request_id uuid,
  p_idempotency_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id     uuid := auth.uid();
  v_now          timestamptz := now();
  v_replay       jsonb;
  v_req_ref      record;
  v_listing      record;
  v_slot         public.site_capacity_slots;
  v_req          public.pickup_requests;
  v_req_org      public.organizations;
  v_site         public.compost_sites;
  v_site_org     public.organizations;
  v_rule         public.site_material_rules;
  v_pickup       public.pickups;
  v_reserved_kg  numeric(12, 3);
  v_sched_from   timestamptz;
  v_sched_to     timestamptz;
  v_result       jsonb;
  v_notify_user  uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  v_replay := private.lookup_idempotency(v_actor_id, 'pickup_request.accept', p_idempotency_key, p_payload_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  -- Lectura inicial sin bloqueo solo para conocer IDs y adquirir locks en orden fijo (listing -> slot -> request)
  SELECT id, listing_id, slot_id, site_id, requesting_org_id
    INTO v_req_ref
    FROM public.pickup_requests
   WHERE id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud de retiro no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  -- ORDEN DE BLOQUEO CONSISTENTE (evita deadlocks): 1) listing, 2) slot, 3) pickup_request
  SELECT l.*, m.stream, m.enabled AS material_enabled
    INTO v_listing
    FROM public.listings l
    JOIN public.materials m ON m.id = l.material_id
   WHERE l.id = v_req_ref.listing_id
   FOR UPDATE OF l;

  IF v_req_ref.slot_id IS NOT NULL THEN
    SELECT *
      INTO v_slot
      FROM public.site_capacity_slots
     WHERE id = v_req_ref.slot_id
     FOR UPDATE;
  END IF;

  SELECT *
    INTO v_req
    FROM public.pickup_requests
   WHERE id = p_request_id
   FOR UPDATE;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'CONFLICT_REQUEST_STATE: La solicitud ya no está pendiente (estado: %).', v_req.status
      USING ERRCODE = '23505';
  END IF;

  IF v_req.expires_at <= v_now THEN
    UPDATE public.pickup_requests SET status = 'expired' WHERE id = v_req.id;
    RAISE EXCEPTION 'La solicitud venció antes de ser aceptada.' USING ERRCODE = '22023';
  END IF;

  -- Validar permisos del aceptador
  IF v_req.site_id IS NOT NULL THEN
    SELECT * INTO v_site FROM public.compost_sites WHERE id = v_req.site_id;
    IF NOT FOUND OR NOT v_site.active OR v_site.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'El sitio receptor ya no está verificado o activo.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_site_org FROM public.organizations WHERE id = v_site.org_id;
    IF NOT FOUND OR v_site_org.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'La organización del sitio receptor no está verificada.' USING ERRCODE = '42501';
    END IF;

    IF NOT private.is_org_member(
      v_site.org_id,
      ARRAY['owner','operator']::public.organization_member_role[]
    ) THEN
      RAISE EXCEPTION 'Solo el operador o propietario autorizado del sitio receptor puede aceptar la reserva.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Flujo dry sin compostera: autor o miembro autorizado de la org solicitante verificada
    IF v_listing.author_id <> v_actor_id
       AND NOT private.is_org_member(
         v_req.requesting_org_id,
         ARRAY['owner','dispatcher']::public.organization_member_role[]
       ) THEN
      RAISE EXCEPTION 'No tenés permisos para aceptar esta solicitud.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Revalidar cooperativa solicitante + cobertura vigente
  SELECT * INTO v_req_org FROM public.organizations WHERE id = v_req.requesting_org_id;
  IF NOT FOUND OR v_req_org.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'La organización solicitante no está verificada.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_areas oa
     WHERE oa.organization_id = v_req.requesting_org_id
       AND oa.active = true
       AND ST_Covers(oa.coverage, v_listing.public_location)
  ) THEN
    RAISE EXCEPTION 'La publicación ya no está dentro de la cobertura activa de la cooperativa.'
      USING ERRCODE = '22023';
  END IF;

  -- Revalidar publicación vigente y no reservada (AC-08)
  IF v_listing.status = 'published' AND (v_listing.expires_at <= v_now OR v_listing.available_to <= v_now) THEN
    UPDATE public.listings SET status = 'expired' WHERE id = v_listing.id;
    UPDATE public.pickup_requests SET status = 'expired' WHERE id = v_req.id;
    RAISE EXCEPTION 'La publicación venció antes de confirmar la reserva.' USING ERRCODE = '22023';
  END IF;

  IF v_listing.status <> 'published' THEN
    RAISE EXCEPTION 'CONFLICT_LISTING_RESERVED: La publicación ya fue reservada o cerrada.'
      USING ERRCODE = '23505';
  END IF;

  -- Revalidar regla de material y capacidad del slot bajo lock FOR UPDATE (AC-09)
  v_reserved_kg := v_req.requested_kg;
  IF v_req.site_id IS NOT NULL THEN
    IF v_slot.id IS NULL OR v_slot.site_id <> v_req.site_id THEN
      RAISE EXCEPTION 'Ventana de capacidad inválida para el sitio receptor.' USING ERRCODE = '22023';
    END IF;

    IF v_reserved_kg IS NULL OR v_reserved_kg <= 0 THEN
      RAISE EXCEPTION 'El peso a reservar debe ser mayor a cero.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_rule
      FROM public.site_material_rules
     WHERE site_id = v_req.site_id
       AND material_id = v_listing.material_id;

    IF NOT FOUND OR NOT v_rule.accepted THEN
      RAISE EXCEPTION 'El sitio receptor ya no acepta este material.' USING ERRCODE = '22023';
    END IF;

    IF v_rule.max_kg_per_delivery IS NOT NULL AND v_reserved_kg > v_rule.max_kg_per_delivery THEN
      RAISE EXCEPTION 'El peso supera el límite por entrega del sitio receptor.' USING ERRCODE = '22023';
    END IF;

    v_sched_from := GREATEST(v_now, v_listing.available_from, v_slot.start_at);
    v_sched_to := LEAST(v_listing.available_to, v_listing.expires_at, v_slot.end_at);

    IF v_sched_to <= v_sched_from THEN
      RAISE EXCEPTION 'No existe superposición horaria vigente entre la publicación y el cupo.'
        USING ERRCODE = '22023';
    END IF;

    IF (v_slot.reserved_kg + v_slot.accepted_kg + v_reserved_kg) > v_slot.max_kg THEN
      RAISE EXCEPTION 'CONFLICT_SLOT_CAPACITY: El cupo disponible en la ventana ya no alcanza para % kg.', v_reserved_kg
        USING ERRCODE = '23505';
    END IF;

    -- Habilitar flag local transaccional para actualizar reserved_kg en el slot bloqueado
    PERFORM set_config('recircular.allow_slot_balance_mutation', 'true', true);
    UPDATE public.site_capacity_slots
       SET reserved_kg = reserved_kg + v_reserved_kg
     WHERE id = v_slot.id;
  ELSE
    v_sched_from := GREATEST(v_now, v_listing.available_from);
    v_sched_to := LEAST(v_listing.available_to, v_listing.expires_at);
    IF v_sched_to <= v_sched_from THEN
      RAISE EXCEPTION 'La ventana de disponibilidad de la publicación ya finalizó.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Confirmar solicitud, rechazar solicitudes competidoras pendientes y reservar publicación
  UPDATE public.pickup_requests
     SET status = 'accepted',
         reserved_kg = v_reserved_kg
   WHERE id = v_req.id
   RETURNING * INTO v_req;

  UPDATE public.pickup_requests
     SET status = 'rejected',
         rejection_reason = 'Otra solicitud fue aceptada para esta publicación.'
   WHERE listing_id = v_listing.id
     AND id <> v_req.id
     AND status = 'pending';

  UPDATE public.listings
     SET status = 'reserved'
   WHERE id = v_listing.id;

  INSERT INTO public.pickups (
    request_id,
    listing_id,
    assigned_org_id,
    assigned_user_id,
    site_id,
    slot_id,
    reserved_kg,
    scheduled_from,
    scheduled_to,
    status
  )
  VALUES (
    v_req.id,
    v_listing.id,
    v_req.requesting_org_id,
    NULL,
    v_req.site_id,
    v_req.slot_id,
    v_reserved_kg,
    v_sched_from,
    v_sched_to,
    'scheduled'
  )
  RETURNING * INTO v_pickup;

  -- Auditoría append-only + notificaciones in-app + outbox dentro de la MISMA transacción
  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata
  )
  VALUES
    (
      'pickup_request', v_req.id, v_actor_id, 'pickup_request.accepted', 'pending', 'accepted',
      btrim(p_idempotency_key),
      jsonb_build_object('pickupId', v_pickup.id, 'reservedKg', v_reserved_kg, 'slotId', v_req.slot_id)
    ),
    (
      'pickup', v_pickup.id, v_actor_id, 'pickup.scheduled', NULL, 'scheduled',
      btrim(p_idempotency_key),
      jsonb_build_object('requestId', v_req.id, 'listingId', v_listing.id, 'reservedKg', v_reserved_kg)
    );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_listing.author_id,
    'pickup.scheduled',
    'pickup',
    v_pickup.id,
    'Tu publicación fue reservada',
    format('Se confirmó una reserva de retiro para "%s".', v_listing.title)
  );

  FOR v_notify_user IN
    SELECT om.user_id
      FROM public.organization_members om
     WHERE om.organization_id = v_req.requesting_org_id
       AND om.status = 'active'
       AND om.role IN ('owner', 'dispatcher')
  LOOP
    INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
    VALUES (
      v_notify_user,
      'pickup.scheduled',
      'pickup',
      v_pickup.id,
      'Reserva de cupo confirmada — asigná un recuperador',
      format('El retiro para "%s" quedó confirmado y listo para asignación.', v_listing.title)
    );
  END LOOP;

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'pickup.scheduled',
    jsonb_build_object(
      'pickupId', v_pickup.id,
      'requestId', v_req.id,
      'listingId', v_listing.id,
      'reservedKg', v_reserved_kg
    ),
    'pickup.scheduled:' || v_pickup.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  v_result := jsonb_build_object(
    'request', jsonb_build_object(
      'id', v_req.id,
      'status', v_req.status,
      'reservedKg', v_req.reserved_kg
    ),
    'pickup', jsonb_build_object(
      'id', v_pickup.id,
      'requestId', v_pickup.request_id,
      'listingId', v_pickup.listing_id,
      'assignedOrgId', v_pickup.assigned_org_id,
      'assignedUserId', v_pickup.assigned_user_id,
      'siteId', v_pickup.site_id,
      'slotId', v_pickup.slot_id,
      'reservedKg', v_pickup.reserved_kg,
      'scheduledFrom', v_pickup.scheduled_from,
      'scheduledTo', v_pickup.scheduled_to,
      'status', v_pickup.status,
      'createdAt', v_pickup.created_at
    ),
    'replayed', false
  );

  PERFORM private.save_idempotency(
    v_actor_id, 'pickup_request.accept', p_idempotency_key, p_payload_hash,
    v_pickup.id::text, 200, v_result
  );

  RETURN v_result;
END;
$$;

-- 5. Rechazar solicitud pendiente con motivo
CREATE OR REPLACE FUNCTION public.reject_pickup_request(
  p_request_id uuid,
  p_reason text
)
RETURNS public.pickup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_req      public.pickup_requests;
  v_site     public.compost_sites;
  v_listing  public.listings;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.pickup_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Solo se pueden rechazar solicitudes en estado pending.' USING ERRCODE = '23505';
  END IF;

  IF v_req.site_id IS NOT NULL THEN
    SELECT * INTO v_site FROM public.compost_sites WHERE id = v_req.site_id;
    IF NOT private.is_org_member(v_site.org_id, ARRAY['owner','operator']::public.organization_member_role[]) THEN
      RAISE EXCEPTION 'Solo el operador o propietario del sitio receptor puede rechazar la solicitud.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT * INTO v_listing FROM public.listings WHERE id = v_req.listing_id;
    IF v_listing.author_id <> v_actor_id AND NOT private.is_moderator_or_admin() THEN
      RAISE EXCEPTION 'Sin permisos para rechazar esta solicitud.' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.pickup_requests
     SET status = 'rejected',
         rejection_reason = btrim(p_reason)
   WHERE id = v_req.id
   RETURNING * INTO v_req;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'pickup_request', v_req.id, v_actor_id, 'pickup_request.rejected', 'pending', 'rejected',
    jsonb_build_object('reason', v_req.rejection_reason)
  );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_req.requested_by,
    'pickup_request.rejected',
    'pickup_request',
    v_req.id,
    'Solicitud de retiro rechazada',
    v_req.rejection_reason
  );

  RETURN v_req;
END;
$$;

-- 6. Cancelar solicitud pendiente (sin cupo comprometido todavía)
CREATE OR REPLACE FUNCTION public.cancel_pickup_request(
  p_request_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS public.pickup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_req      public.pickup_requests;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.pickup_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitud no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.requested_by <> v_actor_id
     AND NOT private.is_org_member(v_req.requesting_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[]) THEN
    RAISE EXCEPTION 'Solo la organización solicitante puede cancelar esta solicitud.' USING ERRCODE = '42501';
  END IF;

  IF v_req.status = 'accepted' THEN
    RAISE EXCEPTION 'La solicitud ya fue aceptada; cancelá el retiro asociado para liberar el cupo de forma segura.'
      USING ERRCODE = '22023';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'La solicitud ya se encuentra cerrada (estado: %).', v_req.status USING ERRCODE = '23505';
  END IF;

  UPDATE public.pickup_requests
     SET status = 'cancelled',
         rejection_reason = NULLIF(btrim(COALESCE(p_reason, '')), '')
   WHERE id = v_req.id
   RETURNING * INTO v_req;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'pickup_request', v_req.id, v_actor_id, 'pickup_request.cancelled', 'pending', 'cancelled',
    jsonb_build_object('reason', v_req.rejection_reason)
  );

  RETURN v_req;
END;
$$;

-- 7. Asignar recuperador activo de la cooperativa verificada
CREATE OR REPLACE FUNCTION public.assign_pickup_collector(
  p_pickup_id uuid,
  p_collector_user_id uuid
)
RETURNS public.pickups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id  uuid := auth.uid();
  v_pickup    public.pickups;
  v_old_stat  public.pickup_status;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.is_verified_org_member(
    v_pickup.assigned_org_id,
    ARRAY['owner','dispatcher']::public.organization_member_role[]
  ) THEN
    RAISE EXCEPTION 'Solo el coordinador o propietario de la cooperativa verificada puede asignar un recuperador.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pickup.status NOT IN ('scheduled', 'assigned') THEN
    RAISE EXCEPTION 'Solo se puede asignar recuperador a retiros en estado scheduled o assigned.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_members om
     WHERE om.organization_id = v_pickup.assigned_org_id
       AND om.user_id = p_collector_user_id
       AND om.status = 'active'
       AND om.role IN ('collector', 'dispatcher', 'owner')
  ) THEN
    RAISE EXCEPTION 'El usuario asignado debe ser un miembro activo habilitado de la misma cooperativa.'
      USING ERRCODE = '22023';
  END IF;

  v_old_stat := v_pickup.status;

  UPDATE public.pickups
     SET assigned_user_id = p_collector_user_id,
         status = 'assigned'
   WHERE id = v_pickup.id
   RETURNING * INTO v_pickup;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'pickup', v_pickup.id, v_actor_id, 'pickup.assigned', v_old_stat::text, 'assigned',
    jsonb_build_object('assignedUserId', p_collector_user_id)
  );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    p_collector_user_id,
    'pickup.assigned',
    'pickup',
    v_pickup.id,
    'Tenés un retiro asignado',
    'Ya podés ver el punto de encuentro y confirmar el retiro desde Mis retiros.'
  );

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'pickup.assigned',
    jsonb_build_object('pickupId', v_pickup.id, 'assignedUserId', p_collector_user_id),
    'pickup.assigned:' || v_pickup.id::text || ':' || p_collector_user_id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_pickup;
END;
$$;

-- 8. Punto de encuentro preciso (acceso temporal estricto para intervinientes de retiros activos)
CREATE OR REPLACE FUNCTION public.get_pickup_meeting_point(
  p_pickup_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
DECLARE
  v_actor_id    uuid := auth.uid();
  v_pickup      public.pickups;
  v_listing     public.listings;
  v_list_priv   record;
  v_site_priv   record;
  v_authorized  boolean := false;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  -- Acceso temporal: solo durante la ventana operativa activa
  IF v_pickup.status NOT IN ('scheduled', 'assigned', 'collected') THEN
    RAISE EXCEPTION 'El acceso al punto de encuentro ya expiró porque el retiro no está activo.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id = v_pickup.listing_id;

  IF v_listing.author_id = v_actor_id
     OR v_pickup.assigned_user_id = v_actor_id
     OR private.is_org_member(v_pickup.assigned_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
     OR (
       v_pickup.site_id IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.compost_sites cs
          WHERE cs.id = v_pickup.site_id
            AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
       )
     ) THEN
    v_authorized := true;
  END IF;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'No tenés permiso para ver el punto de encuentro de este retiro.'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    lpl.address,
    lpl.pickup_notes,
    ST_Y(lpl.precise_location::geometry) AS lat,
    ST_X(lpl.precise_location::geometry) AS lon
    INTO v_list_priv
    FROM public.listing_private_locations lpl
   WHERE lpl.listing_id = v_pickup.listing_id;

  IF v_pickup.site_id IS NOT NULL THEN
    SELECT
      cspl.address,
      cspl.access_instructions,
      ST_Y(cspl.exact_location::geometry) AS lat,
      ST_X(cspl.exact_location::geometry) AS lon
      INTO v_site_priv
      FROM public.compost_site_private_locations cspl
     WHERE cspl.site_id = v_pickup.site_id;
  END IF;

  RETURN jsonb_build_object(
    'pickupId', v_pickup.id,
    'status', v_pickup.status,
    'scheduledFrom', v_pickup.scheduled_from,
    'scheduledTo', v_pickup.scheduled_to,
    'origin', CASE
      WHEN v_list_priv IS NOT NULL THEN jsonb_build_object(
        'address', v_list_priv.address,
        'pickupNotes', v_list_priv.pickup_notes,
        'lat', v_list_priv.lat,
        'lon', v_list_priv.lon
      )
      ELSE NULL
    END,
    'destinationSite', CASE
      WHEN v_site_priv IS NOT NULL THEN jsonb_build_object(
        'siteId', v_pickup.site_id,
        'address', v_site_priv.address,
        'accessInstructions', v_site_priv.access_instructions,
        'lat', v_site_priv.lat,
        'lon', v_site_priv.lon
      )
      ELSE NULL
    END
  );
END;
$$;

-- 9. Confirmar retiro en calle (SOLO recuperador asignado, AC-10 y AC-12)
CREATE OR REPLACE FUNCTION public.collect_pickup(
  p_pickup_id uuid,
  p_collected_kg numeric,
  p_measurement_method public.measurement_method_type,
  p_idempotency_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_now      timestamptz := now();
  v_replay   jsonb;
  v_pickup   public.pickups;
  v_listing  public.listings;
  v_result   jsonb;
  v_op_user  uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  v_replay := private.lookup_idempotency(v_actor_id, 'pickup.collect', p_idempotency_key, p_payload_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF v_pickup.assigned_user_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'Solo el recuperador asignado puede registrar el retiro en calle.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pickup.status <> 'assigned' THEN
    RAISE EXCEPTION 'El retiro debe estar en estado assigned para confirmar recolección (actual: %).', v_pickup.status
      USING ERRCODE = '22023';
  END IF;

  IF p_collected_kg IS NULL OR p_collected_kg <= 0 THEN
    RAISE EXCEPTION 'El peso retirado debe ser mayor a cero.' USING ERRCODE = '22023';
  END IF;

  IF p_measurement_method IS NULL THEN
    RAISE EXCEPTION 'Debe indicarse el método de medición (estimated, scale_measured o container_volume).'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id = v_pickup.listing_id;

  UPDATE public.pickups
     SET status = 'collected',
         collected_kg = p_collected_kg,
         measurement_method = p_measurement_method,
         collected_at = v_now
   WHERE id = v_pickup.id
   RETURNING * INTO v_pickup;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata
  )
  VALUES (
    'pickup', v_pickup.id, v_actor_id, 'pickup.collected', 'assigned', 'collected',
    btrim(p_idempotency_key),
    jsonb_build_object(
      'collectedKg', v_pickup.collected_kg,
      'measurementMethod', v_pickup.measurement_method,
      'estimatedListingKg', v_listing.estimated_kg
    )
  );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_listing.author_id,
    'pickup.collected',
    'pickup',
    v_pickup.id,
    'Material retirado en camino a destino',
    format('Se registró el retiro de %s kg (%s).', v_pickup.collected_kg, v_pickup.measurement_method)
  );

  IF v_pickup.site_id IS NOT NULL THEN
    FOR v_op_user IN
      SELECT om.user_id
        FROM public.compost_sites cs
        JOIN public.organization_members om ON om.organization_id = cs.org_id
       WHERE cs.id = v_pickup.site_id
         AND om.status = 'active'
         AND om.role IN ('owner', 'operator')
    LOOP
      INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
      VALUES (
        v_op_user,
        'pickup.collected',
        'pickup',
        v_pickup.id,
        'Retiro en tránsito hacia tu compostera',
        format('El recuperador retiró %s kg estimados/medidos en camino al sitio.', v_pickup.collected_kg)
      );
    END LOOP;
  END IF;

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'pickup.collected',
    jsonb_build_object(
      'pickupId', v_pickup.id,
      'collectedKg', v_pickup.collected_kg,
      'measurementMethod', v_pickup.measurement_method
    ),
    'pickup.collected:' || v_pickup.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  v_result := jsonb_build_object(
    'id', v_pickup.id,
    'status', v_pickup.status,
    'collectedKg', v_pickup.collected_kg,
    'measurementMethod', v_pickup.measurement_method,
    'collectedAt', v_pickup.collected_at,
    'replayed', false
  );

  PERFORM private.save_idempotency(
    v_actor_id, 'pickup.collect', p_idempotency_key, p_payload_hash,
    v_pickup.id::text, 200, v_result
  );

  RETURN v_result;
END;
$$;

-- 10. Cancelar retiro antes de recolección con liberación ÚNICA de reserved_kg (AC-11)
CREATE OR REPLACE FUNCTION public.cancel_pickup(
  p_pickup_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id         uuid := auth.uid();
  v_now              timestamptz := now();
  v_replay           jsonb;
  v_pick_ref         record;
  v_listing          public.listings;
  v_slot             public.site_capacity_slots;
  v_pickup           public.pickups;
  v_old_status       public.pickup_status;
  v_next_list_status public.listing_status;
  v_released_kg      numeric(12, 3) := 0;
  v_authorized       boolean := false;
  v_result           jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  v_replay := private.lookup_idempotency(v_actor_id, 'pickup.cancel', p_idempotency_key, p_payload_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  SELECT id, listing_id, slot_id, request_id
    INTO v_pick_ref
    FROM public.pickups
   WHERE id = p_pickup_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  -- Orden consistente de bloqueo: listing -> slot -> pickup -> request
  SELECT * INTO v_listing FROM public.listings WHERE id = v_pick_ref.listing_id FOR UPDATE;
  IF v_pick_ref.slot_id IS NOT NULL THEN
    SELECT * INTO v_slot FROM public.site_capacity_slots WHERE id = v_pick_ref.slot_id FOR UPDATE;
  END IF;
  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id FOR UPDATE;
  PERFORM 1 FROM public.pickup_requests WHERE id = v_pick_ref.request_id FOR UPDATE;

  IF v_listing.author_id = v_actor_id
     OR v_pickup.assigned_user_id = v_actor_id
     OR private.is_org_member(v_pickup.assigned_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
     OR (
       v_pickup.site_id IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.compost_sites cs
          WHERE cs.id = v_pickup.site_id
            AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
       )
     )
     OR private.is_moderator_or_admin() THEN
    v_authorized := true;
  END IF;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'No tenés permisos para cancelar este retiro.' USING ERRCODE = '42501';
  END IF;

  IF v_pickup.status IN ('collected', 'delivered') THEN
    RAISE EXCEPTION 'No se permite cancelación ordinaria después del retiro; registrá una excepción auditada.'
      USING ERRCODE = '22023';
  END IF;

  IF v_pickup.status IN ('cancelled', 'exception') THEN
    RAISE EXCEPTION 'El retiro ya fue cancelado o cerrado por excepción.' USING ERRCODE = '23505';
  END IF;

  v_old_status := v_pickup.status;

  -- Liberar reserved_kg exactamente una vez
  IF v_pickup.slot_id IS NOT NULL AND v_pickup.reserved_kg IS NOT NULL AND v_pickup.reserved_kg > 0 THEN
    v_released_kg := v_pickup.reserved_kg;
    PERFORM set_config('recircular.allow_slot_balance_mutation', 'true', true);
    UPDATE public.site_capacity_slots
       SET reserved_kg = GREATEST(0, reserved_kg - v_released_kg)
     WHERE id = v_pickup.slot_id;
  END IF;

  UPDATE public.pickups
     SET status = 'cancelled',
         exception_reason = NULLIF(btrim(COALESCE(p_reason, '')), '')
   WHERE id = v_pickup.id
   RETURNING * INTO v_pickup;

  UPDATE public.pickup_requests
     SET status = 'cancelled'
   WHERE id = v_pickup.request_id;

  -- La publicación vuelve a published SOLO si sigue vigente; si no, pasa a expired
  IF v_listing.available_to > v_now AND v_listing.expires_at > v_now THEN
    v_next_list_status := 'published';
  ELSE
    v_next_list_status := 'expired';
  END IF;

  UPDATE public.listings
     SET status = v_next_list_status
   WHERE id = v_listing.id;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata
  )
  VALUES (
    'pickup', v_pickup.id, v_actor_id, 'pickup.cancelled', v_old_status::text, 'cancelled',
    btrim(p_idempotency_key),
    jsonb_build_object(
      'reason', v_pickup.exception_reason,
      'releasedKg', v_released_kg,
      'listingNextStatus', v_next_list_status
    )
  );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_listing.author_id,
    'pickup.cancelled',
    'pickup',
    v_pickup.id,
    'Retiro cancelado',
    CASE
      WHEN v_next_list_status = 'published' THEN 'El retiro fue cancelado y tu publicación volvió a estar disponible.'
      ELSE 'El retiro fue cancelado y la publicación cerró por vencimiento de ventana.'
    END
  );

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'pickup.cancelled',
    jsonb_build_object(
      'pickupId', v_pickup.id,
      'releasedKg', v_released_kg,
      'listingNextStatus', v_next_list_status
    ),
    'pickup.cancelled:' || v_pickup.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  v_result := jsonb_build_object(
    'id', v_pickup.id,
    'status', v_pickup.status,
    'releasedKg', v_released_kg,
    'listingStatus', v_next_list_status,
    'replayed', false
  );

  PERFORM private.save_idempotency(
    v_actor_id, 'pickup.cancel', p_idempotency_key, p_payload_hash,
    v_pickup.id::text, 200, v_result
  );

  RETURN v_result;
END;
$$;

-- 11. Registrar excepción auditada (habilitada incluso tras retiro collected, AC-11)
CREATE OR REPLACE FUNCTION public.report_pickup_exception(
  p_pickup_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_payload_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id         uuid := auth.uid();
  v_now              timestamptz := now();
  v_replay           jsonb;
  v_pick_ref         record;
  v_listing          public.listings;
  v_pickup           public.pickups;
  v_old_status       public.pickup_status;
  v_released_kg      numeric(12, 3) := 0;
  v_next_list_status public.listing_status;
  v_authorized       boolean := false;
  v_result           jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 5 THEN
    RAISE EXCEPTION 'Debe indicarse un motivo detallado de la excepción.' USING ERRCODE = '22023';
  END IF;

  v_replay := private.lookup_idempotency(v_actor_id, 'pickup.exception', p_idempotency_key, p_payload_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  SELECT id, listing_id, slot_id, request_id
    INTO v_pick_ref
    FROM public.pickups
   WHERE id = p_pickup_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id = v_pick_ref.listing_id FOR UPDATE;
  IF v_pick_ref.slot_id IS NOT NULL THEN
    PERFORM 1 FROM public.site_capacity_slots WHERE id = v_pick_ref.slot_id FOR UPDATE;
  END IF;
  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id FOR UPDATE;
  PERFORM 1 FROM public.pickup_requests WHERE id = v_pick_ref.request_id FOR UPDATE;

  IF v_pickup.assigned_user_id = v_actor_id
     OR private.is_org_member(v_pickup.assigned_org_id, ARRAY['owner','dispatcher']::public.organization_member_role[])
     OR (
       v_pickup.site_id IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.compost_sites cs
          WHERE cs.id = v_pickup.site_id
            AND private.is_org_member(cs.org_id, ARRAY['owner','operator']::public.organization_member_role[])
       )
     )
     OR private.is_moderator_or_admin() THEN
    v_authorized := true;
  END IF;

  IF NOT v_authorized THEN
    RAISE EXCEPTION 'No tenés permisos para registrar una excepción sobre este retiro.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pickup.status NOT IN ('scheduled', 'assigned', 'collected') THEN
    RAISE EXCEPTION 'El retiro ya se encuentra cerrado (estado: %).', v_pickup.status
      USING ERRCODE = '23505';
  END IF;

  v_old_status := v_pickup.status;

  -- Liberar cupo reservado no entregado una sola vez
  IF v_pickup.slot_id IS NOT NULL AND v_pickup.reserved_kg IS NOT NULL AND v_pickup.reserved_kg > 0 THEN
    v_released_kg := v_pickup.reserved_kg;
    PERFORM set_config('recircular.allow_slot_balance_mutation', 'true', true);
    UPDATE public.site_capacity_slots
       SET reserved_kg = GREATEST(0, reserved_kg - v_released_kg)
     WHERE id = v_pickup.slot_id;
  END IF;

  UPDATE public.pickups
     SET status = 'exception',
         exception_reason = btrim(p_reason)
   WHERE id = v_pickup.id
   RETURNING * INTO v_pickup;

  UPDATE public.pickup_requests
     SET status = 'cancelled',
         rejection_reason = btrim(p_reason)
   WHERE id = v_pickup.request_id;

  -- Si ya había sido retirado (collected), NO re-publicar el lote; cerrarlo con auditoría
  IF v_old_status = 'collected' THEN
    v_next_list_status := 'closed';
  ELSIF v_listing.available_to > v_now AND v_listing.expires_at > v_now THEN
    v_next_list_status := 'published';
  ELSE
    v_next_list_status := 'expired';
  END IF;

  UPDATE public.listings
     SET status = v_next_list_status
   WHERE id = v_listing.id;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata
  )
  VALUES (
    'pickup', v_pickup.id, v_actor_id, 'pickup.exception', v_old_status::text, 'exception',
    btrim(p_idempotency_key),
    jsonb_build_object(
      'reason', v_pickup.exception_reason,
      'releasedKg', v_released_kg,
      'wasCollected', (v_old_status = 'collected'),
      'listingNextStatus', v_next_list_status
    )
  );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_listing.author_id,
    'pickup.exception',
    'pickup',
    v_pickup.id,
    'Incidencia registrada en el retiro',
    v_pickup.exception_reason
  );

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'pickup.exception',
    jsonb_build_object(
      'pickupId', v_pickup.id,
      'reason', v_pickup.exception_reason,
      'wasCollected', (v_old_status = 'collected')
    ),
    'pickup.exception:' || v_pickup.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  v_result := jsonb_build_object(
    'id', v_pickup.id,
    'status', v_pickup.status,
    'exceptionReason', v_pickup.exception_reason,
    'releasedKg', v_released_kg,
    'listingStatus', v_next_list_status,
    'replayed', false
  );

  PERFORM private.save_idempotency(
    v_actor_id, 'pickup.exception', p_idempotency_key, p_payload_hash,
    v_pickup.id::text, 200, v_result
  );

  RETURN v_result;
END;
$$;

-- 12. Barrido seguro de vencimientos (solo service_role / jobs)
CREATE OR REPLACE FUNCTION public.expire_stale_records()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now                 timestamptz := now();
  v_expired_listings    integer := 0;
  v_expired_requests    integer := 0;
  v_expired_pickups     integer := 0;
  v_rec                 record;
  v_next_list_status    public.listing_status;
BEGIN
  -- 1. Expirar publicaciones publicadas cuya ventana o vigencia terminó
  UPDATE public.listings
     SET status = 'expired'
   WHERE status = 'published'
     AND (expires_at <= v_now OR available_to <= v_now);
  GET DIAGNOSTICS v_expired_listings = ROW_COUNT;

  -- 2. Expirar solicitudes pendientes vencidas
  UPDATE public.pickup_requests
     SET status = 'expired'
   WHERE status = 'pending'
     AND expires_at <= v_now;
  GET DIAGNOSTICS v_expired_requests = ROW_COUNT;

  -- 3. Liberar retiros no recolectados cuya ventana programada venció (orden consistente)
  FOR v_rec IN
    SELECT p.id, p.listing_id, p.slot_id, p.request_id, p.reserved_kg, p.status
      FROM public.pickups p
     WHERE p.status IN ('scheduled', 'assigned')
       AND p.scheduled_to <= v_now
     ORDER BY p.listing_id, p.id
  LOOP
    PERFORM 1 FROM public.listings WHERE id = v_rec.listing_id FOR UPDATE;
    IF v_rec.slot_id IS NOT NULL THEN
      PERFORM 1 FROM public.site_capacity_slots WHERE id = v_rec.slot_id FOR UPDATE;
    END IF;
    PERFORM 1 FROM public.pickups WHERE id = v_rec.id AND status IN ('scheduled', 'assigned') FOR UPDATE;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    IF v_rec.slot_id IS NOT NULL AND v_rec.reserved_kg IS NOT NULL AND v_rec.reserved_kg > 0 THEN
      PERFORM set_config('recircular.allow_slot_balance_mutation', 'true', true);
      UPDATE public.site_capacity_slots
         SET reserved_kg = GREATEST(0, reserved_kg - v_rec.reserved_kg)
       WHERE id = v_rec.slot_id;
    END IF;

    UPDATE public.pickups
       SET status = 'cancelled',
           exception_reason = 'Vencimiento automático de ventana sin recolección.'
     WHERE id = v_rec.id;

    UPDATE public.pickup_requests
       SET status = 'expired'
     WHERE id = v_rec.request_id;

    SELECT CASE
             WHEN l.available_to > v_now AND l.expires_at > v_now THEN 'published'::public.listing_status
             ELSE 'expired'::public.listing_status
           END
      INTO v_next_list_status
      FROM public.listings l
     WHERE l.id = v_rec.listing_id;

    UPDATE public.listings
       SET status = v_next_list_status
     WHERE id = v_rec.listing_id;

    INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
    VALUES (
      'pickup', v_rec.id, NULL, 'pickup.expired_released', v_rec.status::text, 'cancelled',
      jsonb_build_object('releasedKg', COALESCE(v_rec.reserved_kg, 0), 'listingNextStatus', v_next_list_status)
    );

    v_expired_pickups := v_expired_pickups + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'ranAt', v_now,
    'expiredListings', v_expired_listings,
    'expiredRequests', v_expired_requests,
    'expiredPickups', v_expired_pickups
  );
END;
$$;

-- Permisos estrictos: revocar PUBLIC y anon en TODAS las RPCs
REVOKE ALL ON FUNCTION public.create_pickup_request(uuid, uuid, uuid, uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_pickup_request(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_pickup_request(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_pickup_request(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_pickup_collector(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_pickup_meeting_point(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.collect_pickup(uuid, numeric, public.measurement_method_type, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_pickup(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.report_pickup_exception(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.expire_stale_records() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_pickup_request(uuid, uuid, uuid, uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_pickup_request(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_pickup_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_pickup_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_pickup_collector(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pickup_meeting_point(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.collect_pickup(uuid, numeric, public.measurement_method_type, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_pickup(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_pickup_exception(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_records() TO service_role;
