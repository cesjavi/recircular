-- ============================================================================
-- ReCircular — Migración 13: RPCs de recepción en compostera y métricas MVP
-- Fase 2B (P09 — AC-10, AC-12, AC-13, AC-14):
--   - public.receive_pickup: recepción transaccional idempotente por operador
--     autorizado del sitio receptor verificado. Reconcilia reserved_kg -> accepted_kg,
--     registra rejected_kg de forma inmutable sin consumir cupo operativo ni borrar
--     rechazos, cierra listing/pickup/request y escribe evento + notificación + outbox.
--   - public.get_impact_metrics: agregados sin doble conteo, separando peso
--     estimado vs. medido/aceptado/rechazado, con denominadores explícitos y sin
--     estimaciones de CO2 sin metodología verificada.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.receive_pickup(
  p_pickup_id uuid,
  p_received_kg numeric,
  p_accepted_kg numeric,
  p_rejected_kg numeric,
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
  v_actor_id       uuid := auth.uid();
  v_now            timestamptz := now();
  v_replay         jsonb;
  v_pick_ref       record;
  v_listing        public.listings;
  v_slot           public.site_capacity_slots;
  v_pickup         public.pickups;
  v_site           public.compost_sites;
  v_site_org       public.organizations;
  v_reception      public.receptions;
  v_rec_status     public.reception_status;
  v_clean_reason   text;
  v_rel_reserved   numeric(12, 3) := 0;
  v_new_reserved   numeric(12, 3) := 0;
  v_new_accepted   numeric(12, 3) := 0;
  v_delta_col      numeric(12, 3);
  v_delta_est      numeric(12, 3);
  v_result         jsonb;
  v_notify_user    uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  v_replay := private.lookup_idempotency(
    v_actor_id, 'pickup.receive', p_idempotency_key, p_payload_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;

  -- Validar consistencia matemática básica antes de adquirir locks
  IF p_received_kg IS NULL OR p_received_kg <= 0 THEN
    RAISE EXCEPTION 'El peso recibido debe ser mayor a cero.' USING ERRCODE = '22023';
  END IF;
  IF p_accepted_kg IS NULL OR p_accepted_kg < 0 OR p_rejected_kg IS NULL OR p_rejected_kg < 0 THEN
    RAISE EXCEPTION 'Los pesos aceptado y rechazado deben ser mayores o iguales a cero.' USING ERRCODE = '22023';
  END IF;
  IF (p_accepted_kg + p_rejected_kg) <> p_received_kg THEN
    RAISE EXCEPTION 'La suma de peso aceptado (%) y rechazado (%) debe coincidir exactamente con el peso recibido (%).',
      p_accepted_kg, p_rejected_kg, p_received_kg
      USING ERRCODE = '22023';
  END IF;

  v_clean_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

  IF p_rejected_kg = 0 AND p_accepted_kg > 0 THEN
    v_rec_status := 'accepted';
  ELSIF p_accepted_kg = 0 AND p_rejected_kg > 0 THEN
    v_rec_status := 'rejected';
    IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 4 THEN
      RAISE EXCEPTION 'Debés indicar el motivo real del rechazo.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_rec_status := 'partial';
    IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 4 THEN
      RAISE EXCEPTION 'En recepciones parciales debés indicar el motivo del peso rechazado.' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT id, listing_id, slot_id, site_id, request_id
    INTO v_pick_ref
    FROM public.pickups
   WHERE id = p_pickup_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retiro no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF v_pick_ref.site_id IS NULL THEN
    RAISE EXCEPTION 'Este retiro no tiene una compostera receptora asociada.' USING ERRCODE = '22023';
  END IF;

  -- Orden consistente de bloqueo: listing -> slot -> pickup -> request
  SELECT * INTO v_listing FROM public.listings WHERE id = v_pick_ref.listing_id FOR UPDATE;
  IF v_pick_ref.slot_id IS NOT NULL THEN
    SELECT * INTO v_slot FROM public.site_capacity_slots WHERE id = v_pick_ref.slot_id FOR UPDATE;
  END IF;
  SELECT * INTO v_pickup FROM public.pickups WHERE id = p_pickup_id FOR UPDATE;
  PERFORM 1 FROM public.pickup_requests WHERE id = v_pick_ref.request_id FOR UPDATE;

  -- Validar sitio/organización verificados y rol de operador autorizado (AC-12)
  SELECT * INTO v_site FROM public.compost_sites WHERE id = v_pickup.site_id;
  IF NOT FOUND OR v_site.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'El sitio receptor no está verificado para registrar recepciones.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_site_org FROM public.organizations WHERE id = v_site.org_id;
  IF NOT FOUND OR v_site_org.verification_status <> 'verified' THEN
    RAISE EXCEPTION 'La organización operadora del sitio receptor no está verificada.' USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_org_member(
    v_site.org_id,
    ARRAY['owner','operator']::public.organization_member_role[]
  ) THEN
    RAISE EXCEPTION 'Solo un operador o propietario autorizado del sitio receptor puede registrar la recepción.'
      USING ERRCODE = '42501';
  END IF;

  -- Verificar recepción única y estado válido
  IF EXISTS (SELECT 1 FROM public.receptions WHERE pickup_id = v_pickup.id) THEN
    RAISE EXCEPTION 'CONFLICT_RECEPTION_EXISTS: Ya existe una recepción registrada para este retiro.'
      USING ERRCODE = '23505';
  END IF;

  IF v_pickup.status <> 'collected' THEN
    RAISE EXCEPTION 'El retiro debe estar en estado collected para registrar recepción (actual: %).', v_pickup.status
      USING ERRCODE = '22023';
  END IF;

  -- Reconciliación exacta de cupo: libera reserved_kg original y suma accepted_kg (rechazado NO consume cupo)
  v_rel_reserved := COALESCE(v_pickup.reserved_kg, 0);
  IF v_slot.id IS NOT NULL THEN
    v_new_reserved := GREATEST(0, v_slot.reserved_kg - v_rel_reserved);
    v_new_accepted := v_slot.accepted_kg + p_accepted_kg;

    IF (v_new_reserved + v_new_accepted) > v_slot.max_kg THEN
      RAISE EXCEPTION 'CAPACITY_EXCEEDED_REQUIRES_INCIDENT: El peso aceptado (% kg) excede el cupo máximo disponible del slot (% kg libres). Aceptá solo hasta el cupo autorizado y registrá el remanente en rechazado con motivo.',
        p_accepted_kg, GREATEST(0, v_slot.max_kg - v_new_reserved - v_slot.accepted_kg)
        USING ERRCODE = '22023';
    END IF;

    PERFORM set_config('recircular.allow_slot_balance_mutation', 'true', true);
    UPDATE public.site_capacity_slots
       SET reserved_kg = v_new_reserved,
           accepted_kg = v_new_accepted
     WHERE id = v_slot.id;
  END IF;

  INSERT INTO public.receptions (
    pickup_id,
    site_id,
    received_kg,
    accepted_kg,
    rejected_kg,
    status,
    reason,
    measured_at,
    operator_id
  )
  VALUES (
    v_pickup.id,
    v_pickup.site_id,
    p_received_kg,
    p_accepted_kg,
    p_rejected_kg,
    v_rec_status,
    v_clean_reason,
    v_now,
    v_actor_id
  )
  RETURNING * INTO v_reception;

  UPDATE public.pickups
     SET status = 'delivered'
   WHERE id = v_pickup.id;

  UPDATE public.pickup_requests
     SET status = 'fulfilled'
   WHERE id = v_pickup.request_id;

  UPDATE public.listings
     SET status = 'closed'
   WHERE id = v_listing.id;

  v_delta_col := CASE
    WHEN v_pickup.collected_kg IS NOT NULL THEN p_received_kg - v_pickup.collected_kg
    ELSE NULL
  END;
  v_delta_est := CASE
    WHEN v_listing.estimated_kg IS NOT NULL THEN p_received_kg - v_listing.estimated_kg
    ELSE NULL
  END;

  INSERT INTO public.events (
    entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata
  )
  VALUES
    (
      'reception', v_reception.id, v_actor_id, 'reception.recorded', NULL, v_rec_status::text,
      btrim(p_idempotency_key),
      jsonb_build_object(
        'pickupId', v_pickup.id,
        'siteId', v_pickup.site_id,
        'receivedKg', v_reception.received_kg,
        'acceptedKg', v_reception.accepted_kg,
        'rejectedKg', v_reception.rejected_kg,
        'reason', v_reception.reason,
        'estimatedListingKg', v_listing.estimated_kg,
        'collectedKg', v_pickup.collected_kg,
        'deltaFromCollectedKg', v_delta_col,
        'deltaFromEstimatedKg', v_delta_est
      )
    ),
    (
      'pickup', v_pickup.id, v_actor_id, 'pickup.delivered', 'collected', 'delivered',
      btrim(p_idempotency_key),
      jsonb_build_object(
        'receptionId', v_reception.id,
        'receptionStatus', v_rec_status,
        'releasedReservedKg', v_rel_reserved,
        'addedAcceptedKg', p_accepted_kg
      )
    );

  INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
  VALUES (
    v_listing.author_id,
    'reception.recorded',
    'reception',
    v_reception.id,
    'Recepción registrada en compostera',
    format(
      'Recibido: %s kg · Aceptado: %s kg · Rechazado: %s kg (%s).',
      v_reception.received_kg, v_reception.accepted_kg, v_reception.rejected_kg, v_rec_status
    )
  );

  FOR v_notify_user IN
    SELECT DISTINCT uid FROM (
      SELECT om.user_id AS uid
        FROM public.organization_members om
       WHERE om.organization_id = v_pickup.assigned_org_id
         AND om.status = 'active'
         AND om.role IN ('owner', 'dispatcher')
      UNION
      SELECT v_pickup.assigned_user_id AS uid WHERE v_pickup.assigned_user_id IS NOT NULL
    ) t
  LOOP
    INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
    VALUES (
      v_notify_user,
      'reception.recorded',
      'reception',
      v_reception.id,
      'Entrega recibida en compostera',
      format(
        'Estado: %s · Aceptado: %s kg · Rechazado: %s kg.',
        v_rec_status, v_reception.accepted_kg, v_reception.rejected_kg
      )
    );
  END LOOP;

  INSERT INTO public.outbox (topic, payload, dedupe_key)
  VALUES (
    'reception.recorded',
    jsonb_build_object(
      'receptionId', v_reception.id,
      'pickupId', v_pickup.id,
      'status', v_rec_status,
      'acceptedKg', v_reception.accepted_kg,
      'rejectedKg', v_reception.rejected_kg
    ),
    'reception.recorded:' || v_reception.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  v_result := jsonb_build_object(
    'reception', jsonb_build_object(
      'id', v_reception.id,
      'pickupId', v_reception.pickup_id,
      'siteId', v_reception.site_id,
      'receivedKg', v_reception.received_kg,
      'acceptedKg', v_reception.accepted_kg,
      'rejectedKg', v_reception.rejected_kg,
      'status', v_reception.status,
      'reason', v_reception.reason,
      'measuredAt', v_reception.measured_at,
      'operatorId', v_reception.operator_id
    ),
    'slotReconciliation', jsonb_build_object(
      'slotId', v_pickup.slot_id,
      'releasedReservedKg', v_rel_reserved,
      'addedAcceptedKg', p_accepted_kg,
      'slotReservedKg', CASE WHEN v_slot.id IS NOT NULL THEN v_new_reserved ELSE NULL END,
      'slotAcceptedKg', CASE WHEN v_slot.id IS NOT NULL THEN v_new_accepted ELSE NULL END
    ),
    'weightComparison', jsonb_build_object(
      'estimatedListingKg', v_listing.estimated_kg,
      'collectedKg', v_pickup.collected_kg,
      'receivedKg', v_reception.received_kg,
      'deltaFromCollectedKg', v_delta_col,
      'deltaFromEstimatedKg', v_delta_est
    ),
    'replayed', false
  );

  PERFORM private.save_idempotency(
    v_actor_id, 'pickup.receive', p_idempotency_key, p_payload_hash,
    v_reception.id::text, 201, v_result
  );

  RETURN v_result;
END;
$$;

-- Métricas de impacto MVP sin doble conteo, con denominadores y sin CO2 sin respaldo
CREATE OR REPLACE FUNCTION public.get_impact_metrics(
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_org_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id              uuid := auth.uid();
  v_from                  timestamptz := COALESCE(p_from, now() - interval '30 days');
  v_to                    timestamptz := COALESCE(p_to, now());
  v_is_staff              boolean;
  v_scope                 text;
  v_estimated_pub_kg      numeric(12, 3) := 0;
  v_listings_total        integer := 0;
  v_eligible_closed_den   integer := 0;
  v_eligible_completed    integer := 0;
  v_collected_kg          numeric(12, 3) := 0;
  v_collected_measured_kg numeric(12, 3) := 0;
  v_collected_est_kg      numeric(12, 3) := 0;
  v_pickups_collected     integer := 0;
  v_received_kg           numeric(12, 3) := 0;
  v_accepted_kg           numeric(12, 3) := 0;
  v_rejected_kg           numeric(12, 3) := 0;
  v_receptions_count      integer := 0;
  v_rejection_reasons     jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  IF v_to <= v_from THEN
    RAISE EXCEPTION 'El rango de fechas es inválido (to debe ser mayor que from).' USING ERRCODE = '22023';
  END IF;

  v_is_staff := private.is_moderator_or_admin();

  IF p_org_id IS NOT NULL THEN
    IF NOT v_is_staff AND NOT private.is_org_member(p_org_id, NULL) THEN
      RAISE EXCEPTION 'No tenés acceso a las métricas de esta organización.' USING ERRCODE = '42501';
    END IF;
    v_scope := 'organization';
  ELSIF v_is_staff THEN
    v_scope := 'platform';
  ELSE
    v_scope := 'actor';
  END IF;

  -- 1. Publicaciones (kg estimados contados una sola vez por publicación)
  WITH scoped_listings AS (
    SELECT l.id, l.estimated_kg, l.status, l.expires_at, l.available_to
      FROM public.listings l
      JOIN public.materials m ON m.id = l.material_id
     WHERE l.created_at >= v_from
       AND l.created_at <= v_to
       AND l.status <> 'draft'
       AND m.stream = 'organic'
       AND (
         v_scope = 'platform'
         OR (
           v_scope = 'organization' AND (
             l.org_id = p_org_id
             OR EXISTS (SELECT 1 FROM public.pickups p WHERE p.listing_id = l.id AND p.assigned_org_id = p_org_id)
             OR EXISTS (
               SELECT 1 FROM public.pickups p
               JOIN public.compost_sites cs ON cs.id = p.site_id
               WHERE p.listing_id = l.id AND cs.org_id = p_org_id
             )
           )
         )
         OR (
           v_scope = 'actor' AND (
             l.author_id = v_actor_id
             OR EXISTS (
               SELECT 1 FROM public.pickups p
                WHERE p.listing_id = l.id
                  AND (
                    p.assigned_user_id = v_actor_id
                    OR private.is_org_member(p.assigned_org_id, NULL)
                    OR (p.site_id IS NOT NULL AND EXISTS (
                      SELECT 1 FROM public.compost_sites cs WHERE cs.id = p.site_id AND private.is_org_member(cs.org_id, NULL)
                    ))
                  )
             )
           )
         )
       )
  )
  SELECT
    COALESCE(SUM(estimated_kg), 0),
    COUNT(*)::integer,
    COUNT(*) FILTER (
      WHERE status IN ('closed', 'expired', 'cancelled') OR expires_at <= now() OR available_to <= now()
    )::integer,
    COUNT(*) FILTER (
      WHERE status = 'closed' AND EXISTS (
        SELECT 1 FROM public.pickups p WHERE p.listing_id = scoped_listings.id AND p.status = 'delivered'
      )
    )::integer
    INTO v_estimated_pub_kg, v_listings_total, v_eligible_closed_den, v_eligible_completed
    FROM scoped_listings;

  -- 2. Retiros recolectados (contados una sola vez por pickup, separando medido vs estimado)
  WITH scoped_pickups AS (
    SELECT p.id, p.collected_kg, p.measurement_method
      FROM public.pickups p
     WHERE p.collected_at IS NOT NULL
       AND p.collected_at >= v_from
       AND p.collected_at <= v_to
       AND (
         v_scope = 'platform'
         OR (
           v_scope = 'organization' AND (
             p.assigned_org_id = p_org_id
             OR (p.site_id IS NOT NULL AND EXISTS (
               SELECT 1 FROM public.compost_sites cs WHERE cs.id = p.site_id AND cs.org_id = p_org_id
             ))
           )
         )
         OR (
           v_scope = 'actor' AND (
             p.assigned_user_id = v_actor_id
             OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = p.listing_id AND l.author_id = v_actor_id)
             OR private.is_org_member(p.assigned_org_id, NULL)
             OR (p.site_id IS NOT NULL AND EXISTS (
               SELECT 1 FROM public.compost_sites cs WHERE cs.id = p.site_id AND private.is_org_member(cs.org_id, NULL)
             ))
           )
         )
       )
  )
  SELECT
    COALESCE(SUM(collected_kg), 0),
    COALESCE(SUM(collected_kg) FILTER (WHERE measurement_method = 'scale_measured'), 0),
    COALESCE(SUM(collected_kg) FILTER (WHERE measurement_method <> 'scale_measured'), 0),
    COUNT(*)::integer
    INTO v_collected_kg, v_collected_measured_kg, v_collected_est_kg, v_pickups_collected
    FROM scoped_pickups;

  -- 3. Recepciones inmutables (contadas una sola vez por recepción; nunca se ocultan rechazos)
  WITH scoped_receptions AS (
    SELECT r.id, r.received_kg, r.accepted_kg, r.rejected_kg, COALESCE(r.reason, 'Sin motivo especificado') AS reason_label
      FROM public.receptions r
      JOIN public.pickups p ON p.id = r.pickup_id
     WHERE r.measured_at >= v_from
       AND r.measured_at <= v_to
       AND (
         v_scope = 'platform'
         OR (
           v_scope = 'organization' AND (
             p.assigned_org_id = p_org_id
             OR EXISTS (SELECT 1 FROM public.compost_sites cs WHERE cs.id = r.site_id AND cs.org_id = p_org_id)
           )
         )
         OR (
           v_scope = 'actor' AND (
             r.operator_id = v_actor_id
             OR p.assigned_user_id = v_actor_id
             OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = p.listing_id AND l.author_id = v_actor_id)
             OR private.is_org_member(p.assigned_org_id, NULL)
             OR EXISTS (SELECT 1 FROM public.compost_sites cs WHERE cs.id = r.site_id AND private.is_org_member(cs.org_id, NULL))
           )
         )
       )
  )
  SELECT
    COALESCE(SUM(received_kg), 0),
    COALESCE(SUM(accepted_kg), 0),
    COALESCE(SUM(rejected_kg), 0),
    COUNT(*)::integer
    INTO v_received_kg, v_accepted_kg, v_rejected_kg, v_receptions_count
    FROM scoped_receptions;

  WITH scoped_rejections AS (
    SELECT COALESCE(r.reason, 'Sin motivo especificado') AS reason_label, r.rejected_kg
      FROM public.receptions r
      JOIN public.pickups p ON p.id = r.pickup_id
     WHERE r.measured_at >= v_from
       AND r.measured_at <= v_to
       AND r.rejected_kg > 0
       AND (
         v_scope = 'platform'
         OR (
           v_scope = 'organization' AND (
             p.assigned_org_id = p_org_id
             OR EXISTS (SELECT 1 FROM public.compost_sites cs WHERE cs.id = r.site_id AND cs.org_id = p_org_id)
           )
         )
         OR (
           v_scope = 'actor' AND (
             r.operator_id = v_actor_id
             OR p.assigned_user_id = v_actor_id
             OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = p.listing_id AND l.author_id = v_actor_id)
             OR private.is_org_member(p.assigned_org_id, NULL)
             OR EXISTS (SELECT 1 FROM public.compost_sites cs WHERE cs.id = r.site_id AND private.is_org_member(cs.org_id, NULL))
           )
         )
       )
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('reason', reason_label, 'rejectedKg', total_kg, 'count', cnt)
      ORDER BY total_kg DESC, reason_label ASC
    ),
    '[]'::jsonb
  )
  INTO v_rejection_reasons
  FROM (
    SELECT reason_label, SUM(rejected_kg) AS total_kg, COUNT(*)::integer AS cnt
      FROM scoped_rejections
     GROUP BY reason_label
  ) agg;

  RETURN jsonb_build_object(
    'scope', v_scope,
    'orgId', p_org_id,
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'weightsKg', jsonb_build_object(
      'publishedEstimatedKg', v_estimated_pub_kg,
      'collectedTotalKg', v_collected_kg,
      'collectedMeasuredKg', v_collected_measured_kg,
      'collectedEstimatedKg', v_collected_est_kg,
      'receivedMeasuredKg', v_received_kg,
      'acceptedMeasuredKg', v_accepted_kg,
      'rejectedMeasuredKg', v_rejected_kg
    ),
    'counts', jsonb_build_object(
      'publishedListings', v_listings_total,
      'pickupsCollected', v_pickups_collected,
      'receptionsRecorded', v_receptions_count
    ),
    'pickupRate', jsonb_build_object(
      'numerator', v_eligible_completed,
      'denominator', v_eligible_closed_den,
      'rate', CASE WHEN v_eligible_closed_den > 0 THEN ROUND((v_eligible_completed::numeric / v_eligible_closed_den::numeric), 4) ELSE NULL END
    ),
    'rejectionRate', jsonb_build_object(
      'numeratorKg', v_rejected_kg,
      'denominatorKg', v_received_kg,
      'rate', CASE WHEN v_received_kg > 0 THEN ROUND((v_rejected_kg / v_received_kg), 4) ELSE NULL END,
      'byReason', v_rejection_reasons
    ),
    'co2AvoidedKg', NULL,
    'co2Disclaimer', 'No se estima CO₂ evitado hasta contar con metodología verificada, alcance y factores publicados.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.receive_pickup(uuid, numeric, numeric, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_impact_metrics(timestamptz, timestamptz, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.receive_pickup(uuid, numeric, numeric, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_impact_metrics(timestamptz, timestamptz, uuid) TO authenticated;
