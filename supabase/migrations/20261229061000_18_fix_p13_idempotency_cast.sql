-- ============================================================================
-- ReCircular — Migración 18: Cast explícito text para save_idempotency en P13
-- Corrige la firma `private.save_idempotency(..., p_result_ref text, ...)` en
-- `allocate_reception_to_batch` y `record_compost_distribution`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.allocate_reception_to_batch(
  p_batch_id uuid,
  p_reception_id uuid,
  p_allocated_kg numeric,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_payload_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id          uuid := auth.uid();
  v_now               timestamptz := now();
  v_idem_key          text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_idem_hash         text := NULLIF(btrim(COALESCE(p_payload_hash, '')), '');
  v_replayed          jsonb;
  v_reception         public.receptions;
  v_batch             public.compost_batches;
  v_already_allocated numeric(12, 3);
  v_remaining_rec     numeric(12, 3);
  v_input             public.compost_batch_inputs;
  v_old_status        text;
  v_result            jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;
  IF p_allocated_kg IS NULL OR p_allocated_kg <= 0 THEN
    RAISE EXCEPTION 'El peso asignado al lote debe ser mayor a 0 kg.' USING ERRCODE = '22023';
  END IF;

  IF v_idem_key IS NOT NULL AND v_idem_hash IS NOT NULL THEN
    v_replayed := private.lookup_idempotency(v_actor_id, 'compost_batch.allocate_input', v_idem_key, v_idem_hash);
    IF v_replayed IS NOT NULL THEN
      RETURN v_replayed || jsonb_build_object('replayed', true);
    END IF;
  END IF;

  SELECT * INTO v_reception FROM public.receptions WHERE id = p_reception_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recepción no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_batch FROM public.compost_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote de compost no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT private.is_verified_site_operator(v_batch.site_id) THEN
    RAISE EXCEPTION 'Sin permisos de operador verificado sobre este sitio.' USING ERRCODE = '42501';
  END IF;
  IF v_reception.site_id <> v_batch.site_id THEN
    RAISE EXCEPTION 'La recepción pertenece a otra compostera y no puede asignarse a este lote.'
      USING ERRCODE = '42501';
  END IF;
  IF v_batch.status NOT IN ('planned', 'active', 'curing') THEN
    RAISE EXCEPTION 'No se pueden incorporar ingresos a un lote en estado %.', v_batch.status
      USING ERRCODE = '22023';
  END IF;
  IF v_reception.accepted_kg <= 0 THEN
    RAISE EXCEPTION 'La recepción no tiene kilogramos aceptados disponibles.' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(allocated_kg), 0)
    INTO v_already_allocated
    FROM public.compost_batch_inputs
   WHERE reception_id = v_reception.id;

  v_remaining_rec := v_reception.accepted_kg - v_already_allocated;
  IF p_allocated_kg > v_remaining_rec THEN
    RAISE EXCEPTION 'RECEPTION_ALLOCATION_EXCEEDED: Se intentan asignar % kg pero solo quedan % kg aceptados sin asignar de esta recepción (aceptados totales: % kg).',
      p_allocated_kg, v_remaining_rec, v_reception.accepted_kg
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.compost_batch_inputs (batch_id, reception_id, allocated_kg, operator_id, notes)
  VALUES (v_batch.id, v_reception.id, p_allocated_kg, v_actor_id, NULLIF(btrim(COALESCE(p_notes, '')), ''))
  RETURNING * INTO v_input;

  v_old_status := v_batch.status;
  UPDATE public.compost_batches
     SET total_input_kg = total_input_kg + p_allocated_kg,
         status = CASE WHEN status = 'planned' THEN 'active' ELSE status END,
         started_at = COALESCE(started_at, v_now)
   WHERE id = v_batch.id
   RETURNING * INTO v_batch;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata)
  VALUES (
    'compost_batch', v_batch.id, v_actor_id, 'compost_batch.input_allocated', v_old_status, v_batch.status, v_idem_key,
    jsonb_build_object(
      'inputId', v_input.id,
      'receptionId', v_reception.id,
      'allocatedKg', p_allocated_kg,
      'batchTotalInputKg', v_batch.total_input_kg,
      'receptionRemainingKg', v_remaining_rec - p_allocated_kg
    )
  );

  v_result := jsonb_build_object(
    'input', jsonb_build_object(
      'id', v_input.id,
      'batchId', v_input.batch_id,
      'receptionId', v_input.reception_id,
      'allocatedKg', v_input.allocated_kg,
      'createdAt', v_input.created_at
    ),
    'batch', jsonb_build_object(
      'id', v_batch.id,
      'status', v_batch.status,
      'totalInputKg', v_batch.total_input_kg
    ),
    'receptionRemainingKg', v_remaining_rec - p_allocated_kg,
    'replayed', false
  );

  IF v_idem_key IS NOT NULL AND v_idem_hash IS NOT NULL THEN
    PERFORM private.save_idempotency(
      v_actor_id, 'compost_batch.allocate_input'::text, v_idem_key, v_idem_hash, v_input.id::text, 201, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_compost_distribution(
  p_batch_id uuid,
  p_destination text,
  p_destination_type text,
  p_quantity_kg numeric,
  p_delivered_at timestamptz DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_payload_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id   uuid := auth.uid();
  v_idem_key   text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_idem_hash  text := NULLIF(btrim(COALESCE(p_payload_hash, '')), '');
  v_replayed   jsonb;
  v_batch      public.compost_batches;
  v_dist       public.compost_distributions;
  v_old_status text;
  v_remaining  numeric(12, 3);
  v_result     jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;
  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'La cantidad distribuida debe ser mayor a 0 kg.' USING ERRCODE = '22023';
  END IF;

  IF v_idem_key IS NOT NULL AND v_idem_hash IS NOT NULL THEN
    v_replayed := private.lookup_idempotency(v_actor_id, 'compost_batch.distribute', v_idem_key, v_idem_hash);
    IF v_replayed IS NOT NULL THEN
      RETURN v_replayed || jsonb_build_object('replayed', true);
    END IF;
  END IF;

  SELECT * INTO v_batch FROM public.compost_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote de compost no encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.is_verified_site_operator(v_batch.site_id) THEN
    RAISE EXCEPTION 'Solo operadores autorizados del sitio pueden registrar distribuciones.' USING ERRCODE = '42501';
  END IF;
  IF v_batch.status NOT IN ('ready', 'distributed') THEN
    RAISE EXCEPTION 'El lote debe estar en estado ready o distributed (validado por operador) antes de distribuir.'
      USING ERRCODE = '22023';
  END IF;
  IF v_batch.output_kg IS NULL OR v_batch.output_kg <= 0 THEN
    RAISE EXCEPTION 'Registrá primero la salida medida (output_kg) del lote antes de distribuir.'
      USING ERRCODE = '22023';
  END IF;

  v_remaining := v_batch.output_kg - v_batch.total_distributed_kg;
  IF p_quantity_kg > v_remaining THEN
    RAISE EXCEPTION 'DISTRIBUTION_EXCEEDS_OUTPUT: Se intentan distribuir % kg pero solo quedan % kg disponibles de salida medida (% kg totales).',
      p_quantity_kg, v_remaining, v_batch.output_kg
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.compost_distributions (
    batch_id, destination, destination_type, quantity_kg, delivered_at, operator_id, notes
  )
  VALUES (
    v_batch.id,
    btrim(p_destination),
    COALESCE(NULLIF(btrim(COALESCE(p_destination_type, '')), ''), 'community_garden'),
    p_quantity_kg,
    COALESCE(p_delivered_at, now()),
    v_actor_id,
    NULLIF(btrim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_dist;

  v_old_status := v_batch.status;
  UPDATE public.compost_batches
     SET total_distributed_kg = total_distributed_kg + p_quantity_kg,
         status = 'distributed'
   WHERE id = v_batch.id
   RETURNING * INTO v_batch;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, idempotency_key, metadata)
  VALUES (
    'compost_batch', v_batch.id, v_actor_id, 'compost_batch.distributed', v_old_status, v_batch.status, v_idem_key,
    jsonb_build_object(
      'distributionId', v_dist.id,
      'destination', v_dist.destination,
      'destinationType', v_dist.destination_type,
      'quantityKg', v_dist.quantity_kg,
      'totalDistributedKg', v_batch.total_distributed_kg,
      'remainingOutputKg', v_batch.output_kg - v_batch.total_distributed_kg
    )
  );

  v_result := jsonb_build_object(
    'distribution', jsonb_build_object(
      'id', v_dist.id,
      'batchId', v_dist.batch_id,
      'destination', v_dist.destination,
      'destinationType', v_dist.destination_type,
      'quantityKg', v_dist.quantity_kg,
      'deliveredAt', v_dist.delivered_at
    ),
    'batch', jsonb_build_object(
      'id', v_batch.id,
      'status', v_batch.status,
      'outputKg', v_batch.output_kg,
      'totalDistributedKg', v_batch.total_distributed_kg,
      'remainingOutputKg', v_batch.output_kg - v_batch.total_distributed_kg
    ),
    'replayed', false
  );

  IF v_idem_key IS NOT NULL AND v_idem_hash IS NOT NULL THEN
    PERFORM private.save_idempotency(
      v_actor_id, 'compost_batch.distribute'::text, v_idem_key, v_idem_hash, v_dist.id::text, 201, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_reception_to_batch(uuid, uuid, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_compost_distribution(uuid, text, text, numeric, timestamptz, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.allocate_reception_to_batch(uuid, uuid, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_compost_distribution(uuid, text, text, numeric, timestamptz, text, text, text) TO authenticated;
