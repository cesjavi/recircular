-- ============================================================================
-- ReCircular — Migración 17: Trazabilidad de compost y lotes (Fase 4 / P13)
-- Criterios principales: AC-20 y AC-14
--   - Tablas: compost_batches, compost_batch_inputs (append-only),
--     compost_measurements (append-only), compost_distributions (append-only)
--   - RLS estricto por organización del sitio receptor y moderador/admin
--   - Transacciones con bloqueo FOR UPDATE que impiden:
--       1) asignar más kg que `receptions.accepted_kg` (sin doble asignación)
--       2) distribuir más kg que `compost_batches.output_kg` medido
--       3) modificar `output_kg` previo sin corrección auditada con motivo
--   - Sin decisiones sanitarias ni umbrales automáticos: solo registro factual
--     por operadores competentes.
--   - Reporte de balance de masa separando kg orgánicos aceptados de kg de
--     compost producido y distribuido.
-- ============================================================================

-- 1. Tablas de Fase 4
CREATE TABLE public.compost_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.compost_sites(id) ON DELETE RESTRICT,
  reference text NOT NULL CHECK (char_length(btrim(reference)) BETWEEN 2 AND 80),
  status text NOT NULL DEFAULT 'planned' CHECK (
    status IN ('planned', 'active', 'curing', 'ready', 'distributed', 'closed', 'exception')
  ),
  started_at timestamptz,
  ready_at timestamptz,
  total_input_kg numeric(12, 3) NOT NULL DEFAULT 0 CHECK (total_input_kg >= 0),
  output_kg numeric(12, 3) CHECK (output_kg IS NULL OR output_kg >= 0),
  total_distributed_kg numeric(12, 3) NOT NULL DEFAULT 0 CHECK (total_distributed_kg >= 0),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  exception_reason text CHECK (exception_reason IS NULL OR char_length(exception_reason) <= 600),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, reference),
  CONSTRAINT compost_batches_dist_le_output_chk CHECK (total_distributed_kg <= COALESCE(output_kg, 0))
);

CREATE INDEX compost_batches_site_status_idx
  ON public.compost_batches (site_id, status, created_at DESC);

CREATE TABLE public.compost_batch_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.compost_batches(id) ON DELETE RESTRICT,
  reception_id uuid NOT NULL REFERENCES public.receptions(id) ON DELETE RESTRICT,
  allocated_kg numeric(12, 3) NOT NULL CHECK (allocated_kg > 0),
  operator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (batch_id, reception_id)
);

CREATE INDEX compost_batch_inputs_reception_idx
  ON public.compost_batch_inputs (reception_id);

CREATE TABLE public.compost_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.compost_batches(id) ON DELETE RESTRICT,
  measured_at timestamptz NOT NULL DEFAULT now(),
  temperature_c numeric(5, 2) CHECK (temperature_c IS NULL OR temperature_c BETWEEN -20 AND 110),
  moisture_pct numeric(5, 2) CHECK (moisture_pct IS NULL OR moisture_pct BETWEEN 0 AND 100),
  observations text CHECK (observations IS NULL OR char_length(observations) <= 1000),
  operator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT compost_measurements_non_empty_chk CHECK (
    temperature_c IS NOT NULL OR moisture_pct IS NOT NULL OR (observations IS NOT NULL AND char_length(btrim(observations)) > 0)
  )
);

CREATE INDEX compost_measurements_batch_time_idx
  ON public.compost_measurements (batch_id, measured_at DESC);

CREATE TABLE public.compost_distributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.compost_batches(id) ON DELETE RESTRICT,
  destination text NOT NULL CHECK (char_length(btrim(destination)) BETWEEN 2 AND 200),
  destination_type text NOT NULL DEFAULT 'community_garden' CHECK (
    destination_type IN ('community_garden', 'neighbors', 'school', 'urban_park', 'cooperative', 'other')
  ),
  quantity_kg numeric(12, 3) NOT NULL CHECK (quantity_kg > 0),
  delivered_at timestamptz NOT NULL DEFAULT now(),
  operator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 600),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX compost_distributions_batch_time_idx
  ON public.compost_distributions (batch_id, delivered_at DESC);

-- Triggers de updated_at e inmutabilidad append-only
CREATE TRIGGER trg_compost_batches_updated_at
  BEFORE UPDATE ON public.compost_batches
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_compost_batch_inputs_append_only
  BEFORE UPDATE OR DELETE ON public.compost_batch_inputs
  FOR EACH ROW EXECUTE FUNCTION private.block_append_only_mutation();

CREATE TRIGGER trg_compost_measurements_append_only
  BEFORE UPDATE OR DELETE ON public.compost_measurements
  FOR EACH ROW EXECUTE FUNCTION private.block_append_only_mutation();

CREATE TRIGGER trg_compost_distributions_append_only
  BEFORE UPDATE OR DELETE ON public.compost_distributions
  FOR EACH ROW EXECUTE FUNCTION private.block_append_only_mutation();

-- 2. Grants mínimos y RLS estricto
REVOKE ALL ON public.compost_batches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.compost_batch_inputs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.compost_measurements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.compost_distributions FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.compost_batches TO authenticated;
GRANT SELECT ON public.compost_batch_inputs TO authenticated;
GRANT SELECT ON public.compost_measurements TO authenticated;
GRANT SELECT ON public.compost_distributions TO authenticated;

ALTER TABLE public.compost_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compost_batch_inputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compost_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compost_distributions ENABLE ROW LEVEL SECURITY;

-- Helpers privados de autorización para sitios receptores verificados
CREATE OR REPLACE FUNCTION private.can_read_compost_site_batches(p_site_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  IF private.is_moderator_or_admin() THEN
    RETURN true;
  END IF;
  SELECT cs.org_id INTO v_org_id FROM public.compost_sites cs WHERE cs.id = p_site_id;
  IF v_org_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN private.is_org_member(v_org_id, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION private.is_verified_site_operator(p_site_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_site public.compost_sites;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  SELECT * INTO v_site FROM public.compost_sites WHERE id = p_site_id;
  IF NOT FOUND OR v_site.verification_status <> 'verified' OR v_site.active IS NOT TRUE THEN
    RETURN false;
  END IF;
  RETURN private.is_verified_org_member(
    v_site.org_id,
    ARRAY['owner', 'operator']::public.organization_member_role[]
  );
END;
$$;

REVOKE ALL ON FUNCTION private.can_read_compost_site_batches(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_verified_site_operator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_compost_site_batches(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_verified_site_operator(uuid) TO authenticated;

CREATE POLICY compost_batches_select_authorized ON public.compost_batches
  FOR SELECT TO authenticated
  USING (private.can_read_compost_site_batches(site_id));

CREATE POLICY compost_batch_inputs_select_authorized ON public.compost_batch_inputs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_batches cb
       WHERE cb.id = compost_batch_inputs.batch_id
         AND private.can_read_compost_site_batches(cb.site_id)
    )
  );

CREATE POLICY compost_measurements_select_authorized ON public.compost_measurements
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_batches cb
       WHERE cb.id = compost_measurements.batch_id
         AND private.can_read_compost_site_batches(cb.site_id)
    )
  );

CREATE POLICY compost_distributions_select_authorized ON public.compost_distributions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.compost_batches cb
       WHERE cb.id = compost_distributions.batch_id
         AND private.can_read_compost_site_batches(cb.site_id)
    )
  );

-- 3. Crear lote de compostaje
CREATE OR REPLACE FUNCTION public.create_compost_batch(
  p_site_id uuid,
  p_reference text,
  p_notes text DEFAULT NULL
)
RETURNS public.compost_batches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_ref      text := btrim(COALESCE(p_reference, ''));
  v_batch    public.compost_batches;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;
  IF NOT private.is_verified_site_operator(p_site_id) THEN
    RAISE EXCEPTION 'Solo operadores autorizados de una compostera verificada pueden crear lotes.'
      USING ERRCODE = '42501';
  END IF;
  IF char_length(v_ref) < 2 OR char_length(v_ref) > 80 THEN
    RAISE EXCEPTION 'La referencia del lote debe tener entre 2 y 80 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.compost_batches (site_id, reference, status, notes, created_by)
  VALUES (p_site_id, v_ref, 'planned', NULLIF(btrim(COALESCE(p_notes, '')), ''), v_actor_id)
  RETURNING * INTO v_batch;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'compost_batch', v_batch.id, v_actor_id, 'compost_batch.created', NULL, 'planned',
    jsonb_build_object('siteId', v_batch.site_id, 'reference', v_batch.reference)
  );

  RETURN v_batch;
END;
$$;

-- 4. Asignar kg aceptados de una recepción a un lote (transaccional, idempotente, AC-20)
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

  -- Orden consistente de bloqueo: reception -> batch (evita deadlocks y doble asignación)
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
      v_actor_id, 'compost_batch.allocate_input', v_idem_key, v_idem_hash, v_input.id, 201, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

-- 5. Registrar medición operativa (sin automatizar decisiones sanitarias)
CREATE OR REPLACE FUNCTION public.record_compost_measurement(
  p_batch_id uuid,
  p_temperature_c numeric DEFAULT NULL,
  p_moisture_pct numeric DEFAULT NULL,
  p_observations text DEFAULT NULL,
  p_measured_at timestamptz DEFAULT NULL
)
RETURNS public.compost_measurements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_batch    public.compost_batches;
  v_meas     public.compost_measurements;
  v_obs      text := NULLIF(btrim(COALESCE(p_observations, '')), '');
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_batch FROM public.compost_batches WHERE id = p_batch_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote de compost no encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.is_verified_site_operator(v_batch.site_id) THEN
    RAISE EXCEPTION 'Solo operadores autorizados del sitio pueden registrar mediciones.' USING ERRCODE = '42501';
  END IF;
  IF p_temperature_c IS NULL AND p_moisture_pct IS NULL AND v_obs IS NULL THEN
    RAISE EXCEPTION 'Indicá al menos temperatura, humedad u observaciones.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.compost_measurements (batch_id, measured_at, temperature_c, moisture_pct, observations, operator_id)
  VALUES (v_batch.id, COALESCE(p_measured_at, now()), p_temperature_c, p_moisture_pct, v_obs, v_actor_id)
  RETURNING * INTO v_meas;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'compost_batch', v_batch.id, v_actor_id, 'compost_batch.measurement_recorded', v_batch.status, v_batch.status,
    jsonb_build_object(
      'measurementId', v_meas.id,
      'temperatureC', v_meas.temperature_c,
      'moisturePct', v_meas.moisture_pct,
      'sanitaryDecisionAutomated', false
    )
  );

  RETURN v_meas;
END;
$$;

-- 6. Actualizar estado de lote, registrar salida medida o corrección auditada con motivo
CREATE OR REPLACE FUNCTION public.update_compost_batch_state(
  p_batch_id uuid,
  p_status text DEFAULT NULL,
  p_output_kg numeric DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS public.compost_batches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id   uuid := auth.uid();
  v_now        timestamptz := now();
  v_batch      public.compost_batches;
  v_old_status text;
  v_old_output numeric(12, 3);
  v_next_stat  text;
  v_next_out   numeric(12, 3);
  v_reason     text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_valid_tr   boolean := true;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_batch FROM public.compost_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote de compost no encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.is_verified_site_operator(v_batch.site_id) THEN
    RAISE EXCEPTION 'Solo operadores autorizados del sitio pueden actualizar el lote.' USING ERRCODE = '42501';
  END IF;

  v_old_status := v_batch.status;
  v_old_output := v_batch.output_kg;
  v_next_stat := COALESCE(p_status, v_batch.status);
  v_next_out := COALESCE(p_output_kg, v_batch.output_kg);

  IF v_next_stat NOT IN ('planned', 'active', 'curing', 'ready', 'distributed', 'closed', 'exception') THEN
    RAISE EXCEPTION 'Estado de lote inválido.' USING ERRCODE = '22023';
  END IF;

  IF v_next_stat <> v_old_status THEN
    v_valid_tr := CASE v_old_status
      WHEN 'planned' THEN v_next_stat IN ('active', 'exception', 'closed')
      WHEN 'active' THEN v_next_stat IN ('curing', 'ready', 'exception')
      WHEN 'curing' THEN v_next_stat IN ('ready', 'exception')
      WHEN 'ready' THEN v_next_stat IN ('distributed', 'closed', 'exception')
      WHEN 'distributed' THEN v_next_stat IN ('closed', 'exception')
      WHEN 'exception' THEN v_next_stat IN ('curing', 'closed')
      WHEN 'closed' THEN false
      ELSE false
    END;
    IF NOT v_valid_tr THEN
      RAISE EXCEPTION 'Transición de estado de lote no permitida (% -> %).', v_old_status, v_next_stat
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_next_stat = 'exception' AND v_reason IS NULL THEN
    RAISE EXCEPTION 'Debés indicar un motivo explícito al marcar una excepción en el lote.' USING ERRCODE = '22023';
  END IF;

  IF p_output_kg IS NOT NULL THEN
    IF p_output_kg < 0 THEN
      RAISE EXCEPTION 'La salida medida de compost no puede ser negativa.' USING ERRCODE = '22023';
    END IF;
    IF p_output_kg < v_batch.total_distributed_kg THEN
      RAISE EXCEPTION 'La salida medida (% kg) no puede ser menor a lo ya distribuido (% kg).',
        p_output_kg, v_batch.total_distributed_kg
        USING ERRCODE = '22023';
    END IF;
    IF v_old_output IS NOT NULL AND p_output_kg <> v_old_output AND v_reason IS NULL THEN
      RAISE EXCEPTION 'AUDIT_REASON_REQUIRED: Corregir una salida medida previa (% -> % kg) exige un motivo auditado.',
        v_old_output, p_output_kg
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.compost_batches
     SET status = v_next_stat,
         output_kg = v_next_out,
         started_at = CASE WHEN v_next_stat = 'active' THEN COALESCE(started_at, v_now) ELSE started_at END,
         ready_at = CASE WHEN v_next_stat = 'ready' THEN COALESCE(ready_at, v_now) ELSE ready_at END,
         exception_reason = CASE WHEN v_next_stat = 'exception' THEN v_reason ELSE exception_reason END
   WHERE id = v_batch.id
   RETURNING * INTO v_batch;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'compost_batch',
    v_batch.id,
    v_actor_id,
    CASE
      WHEN v_old_output IS NOT NULL AND p_output_kg IS NOT NULL AND p_output_kg <> v_old_output
        THEN 'compost_batch.output_corrected'
      ELSE 'compost_batch.state_updated'
    END,
    v_old_status,
    v_batch.status,
    jsonb_build_object(
      'previousOutputKg', v_old_output,
      'newOutputKg', v_batch.output_kg,
      'reason', v_reason
    )
  );

  RETURN v_batch;
END;
$$;

-- 7. Registrar distribución de compost (transaccional, idempotente, nunca excede output_kg — AC-20)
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
      v_actor_id, 'compost_batch.distribute', v_idem_key, v_idem_hash, v_dist.id, 201, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

-- 8. Balance de masa autorizado (separa estrictamente kg orgánicos aceptados de kg de compost producido — AC-14 / AC-20)
CREATE OR REPLACE FUNCTION public.get_compost_site_mass_balance(
  p_site_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id          uuid := auth.uid();
  v_accepted_kg       numeric(12, 3) := 0;
  v_allocated_kg      numeric(12, 3) := 0;
  v_produced_kg       numeric(12, 3) := 0;
  v_distributed_kg    numeric(12, 3) := 0;
  v_batch_count       integer := 0;
  v_ready_count       integer := 0;
  v_exception_count   integer := 0;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;
  IF p_site_id IS NOT NULL AND NOT private.can_read_compost_site_batches(p_site_id) THEN
    RAISE EXCEPTION 'Sin permisos para consultar el balance de masa de este sitio.' USING ERRCODE = '42501';
  END IF;

  -- Conteo único de recepciones aceptadas en sitios autorizados
  SELECT COALESCE(SUM(r.accepted_kg), 0)
    INTO v_accepted_kg
    FROM public.receptions r
   WHERE (p_site_id IS NULL OR r.site_id = p_site_id)
     AND private.can_read_compost_site_batches(r.site_id);

  -- Total de orgánicos aceptados ya asignados a lotes
  SELECT COALESCE(SUM(cbi.allocated_kg), 0)
    INTO v_allocated_kg
    FROM public.compost_batch_inputs cbi
    JOIN public.compost_batches cb ON cb.id = cbi.batch_id
   WHERE (p_site_id IS NULL OR cb.site_id = p_site_id)
     AND private.can_read_compost_site_batches(cb.site_id);

  -- Compost producido (output_kg medido) y distribuido — estrictamente separado de orgánicos aceptados
  SELECT
    COALESCE(SUM(COALESCE(cb.output_kg, 0)), 0),
    COALESCE(SUM(cb.total_distributed_kg), 0),
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE cb.status IN ('ready', 'distributed'))::integer,
    COUNT(*) FILTER (WHERE cb.status = 'exception')::integer
    INTO v_produced_kg, v_distributed_kg, v_batch_count, v_ready_count, v_exception_count
    FROM public.compost_batches cb
   WHERE (p_site_id IS NULL OR cb.site_id = p_site_id)
     AND private.can_read_compost_site_batches(cb.site_id);

  RETURN jsonb_build_object(
    'siteId', p_site_id,
    'organicAcceptedKg', v_accepted_kg,
    'organicAllocatedToBatchesKg', v_allocated_kg,
    'organicUnallocatedKg', GREATEST(0, v_accepted_kg - v_allocated_kg),
    'compostProducedKg', v_produced_kg,
    'compostDistributedKg', v_distributed_kg,
    'compostRemainingKg', GREATEST(0, v_produced_kg - v_distributed_kg),
    'conversionRatio', CASE
      WHEN v_allocated_kg > 0 AND v_produced_kg > 0 THEN ROUND((v_produced_kg / v_allocated_kg)::numeric, 4)
      ELSE NULL
    END,
    'batchCounts', jsonb_build_object(
      'total', v_batch_count,
      'readyOrDistributed', v_ready_count,
      'exception', v_exception_count
    ),
    'note', 'Los kg de compost producido (output_kg) se reportan siempre separados de los kg orgánicos aceptados en recepción.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_compost_batch(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.allocate_reception_to_batch(uuid, uuid, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_compost_measurement(uuid, numeric, numeric, text, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_compost_batch_state(uuid, text, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_compost_distribution(uuid, text, text, numeric, timestamptz, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_compost_site_mass_balance(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_compost_batch(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_reception_to_batch(uuid, uuid, numeric, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_compost_measurement(uuid, numeric, numeric, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_compost_batch_state(uuid, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_compost_distribution(uuid, text, text, numeric, timestamptz, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_compost_site_mass_balance(uuid) TO authenticated;
