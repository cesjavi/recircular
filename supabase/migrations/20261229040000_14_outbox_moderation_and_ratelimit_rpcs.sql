-- ============================================================================
-- ReCircular — Migración 14: Outbox concurrente, moderación auditada y rate limit
-- Fase 2B (P10 — AC-11, AC-15, AC-16, AC-18):
--   - public.claim_outbox_batch (FOR UPDATE SKIP LOCKED + recuperación de locks vencidos; solo service_role)
--   - public.complete_outbox_item (sent / failed con backoff exponencial / dead; solo service_role)
--   - public.moderate_abuse_report (solo moderator/admin; ocultamiento + auditoría en events)
--   - public.consume_rate_limit (ventana persistente en PostgreSQL)
-- ============================================================================

-- 1. Reclamar lote de outbox seguro para múltiples workers concurrentes (AC-15)
CREATE OR REPLACE FUNCTION public.claim_outbox_batch(
  p_batch_size integer DEFAULT 20,
  p_lock_seconds integer DEFAULT 60
)
RETURNS SETOF public.outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now   timestamptz := now();
  v_limit integer := LEAST(50, GREATEST(1, COALESCE(p_batch_size, 20)));
  v_lock  integer := LEAST(300, GREATEST(10, COALESCE(p_lock_seconds, 60)));
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT o.id
      FROM public.outbox o
     WHERE (
       (o.status IN ('pending', 'failed') AND o.next_attempt_at <= v_now AND o.attempts < 5)
       OR (o.status = 'processing' AND o.locked_until IS NOT NULL AND o.locked_until <= v_now AND o.attempts < 5)
     )
     ORDER BY o.next_attempt_at ASC, o.created_at ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.outbox o
     SET status = 'processing',
         locked_until = v_now + make_interval(secs => v_lock),
         attempts = o.attempts + 1
    FROM candidates c
   WHERE o.id = c.id
  RETURNING o.*;
END;
$$;

-- 2. Completar o reprogramar con backoff exponencial un elemento de outbox
CREATE OR REPLACE FUNCTION public.complete_outbox_item(
  p_outbox_id uuid,
  p_success boolean,
  p_error text DEFAULT NULL
)
RETURNS public.outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now         timestamptz := now();
  v_item        public.outbox;
  v_backoff_sec integer;
  v_next_status public.outbox_status;
BEGIN
  SELECT * INTO v_item FROM public.outbox WHERE id = p_outbox_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registro de outbox no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF p_success THEN
    UPDATE public.outbox
       SET status = 'sent',
           locked_until = NULL,
           last_error = NULL
     WHERE id = v_item.id
     RETURNING * INTO v_item;
  ELSE
    IF v_item.attempts >= 5 THEN
      v_next_status := 'dead';
      v_backoff_sec := 0;
    ELSE
      v_next_status := 'failed';
      v_backoff_sec := LEAST(3600, (30 * power(2, GREATEST(0, v_item.attempts - 1)))::integer);
    END IF;

    UPDATE public.outbox
       SET status = v_next_status,
           locked_until = NULL,
           next_attempt_at = CASE
             WHEN v_next_status = 'failed' THEN v_now + make_interval(secs => v_backoff_sec)
             ELSE v_now
           END,
           last_error = left(COALESCE(NULLIF(btrim(COALESCE(p_error, '')), ''), 'Error externo no especificado'), 400)
     WHERE id = v_item.id
     RETURNING * INTO v_item;
  END IF;

  RETURN v_item;
END;
$$;

-- 3. Moderar reporte de abuso con motivo obligatorio, ocultamiento opcional y auditoría (AC-16)
CREATE OR REPLACE FUNCTION public.moderate_abuse_report(
  p_report_id uuid,
  p_status public.abuse_report_status,
  p_resolution_notes text,
  p_hide_listing boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_id       uuid := auth.uid();
  v_now            timestamptz := now();
  v_report         public.abuse_reports;
  v_listing        public.listings;
  v_old_rep_status public.abuse_report_status;
  v_old_lst_status public.listing_status;
  v_notes          text := NULLIF(btrim(COALESCE(p_resolution_notes, '')), '');
  v_hidden_now     boolean := false;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_moderator_or_admin() THEN
    RAISE EXCEPTION 'Solo un moderador o administrador de plataforma puede resolver reportes.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Estado de moderación inválido.' USING ERRCODE = '22023';
  END IF;

  IF v_notes IS NULL OR char_length(v_notes) < 5 THEN
    RAISE EXCEPTION 'Debés indicar un motivo de resolución de al menos 5 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_report FROM public.abuse_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reporte no encontrado.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_listing FROM public.listings WHERE id = v_report.listing_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publicación asociada no encontrada.' USING ERRCODE = 'P0002';
  END IF;

  v_old_rep_status := v_report.status;
  v_old_lst_status := v_listing.status;

  UPDATE public.abuse_reports
     SET status = p_status,
         reviewed_by = v_actor_id,
         resolution_notes = v_notes,
         resolved_at = CASE WHEN p_status IN ('resolved', 'dismissed') THEN v_now ELSE NULL END
   WHERE id = v_report.id
   RETURNING * INTO v_report;

  IF p_hide_listing AND v_listing.status <> 'hidden' THEN
    UPDATE public.listings
       SET status = 'hidden'
     WHERE id = v_listing.id
     RETURNING * INTO v_listing;

    UPDATE public.listing_photos
       SET moderation_status = 'hidden'
     WHERE listing_id = v_listing.id
       AND moderation_status = 'ready';

    v_hidden_now := true;

    INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
    VALUES (
      'listing',
      v_listing.id,
      v_actor_id,
      'listing.hidden_by_moderation',
      v_old_lst_status::text,
      'hidden',
      jsonb_build_object('reportId', v_report.id, 'reason', v_notes)
    );

    INSERT INTO public.notifications (user_id, type, entity_type, entity_id, title, body)
    VALUES (
      v_listing.author_id,
      'listing.hidden',
      'listing',
      v_listing.id,
      'Publicación ocultada por moderación',
      v_notes
    );
  END IF;

  INSERT INTO public.events (entity_type, entity_id, actor_id, event_type, old_status, new_status, metadata)
  VALUES (
    'abuse_report',
    v_report.id,
    v_actor_id,
    'abuse_report.moderated',
    v_old_rep_status::text,
    v_report.status::text,
    jsonb_build_object(
      'listingId', v_listing.id,
      'reason', v_notes,
      'hideListing', p_hide_listing,
      'listingHiddenNow', v_hidden_now
    )
  );

  RETURN jsonb_build_object(
    'report', jsonb_build_object(
      'id', v_report.id,
      'listingId', v_report.listing_id,
      'status', v_report.status,
      'reviewedBy', v_report.reviewed_by,
      'resolutionNotes', v_report.resolution_notes,
      'resolvedAt', v_report.resolved_at
    ),
    'listingStatus', v_listing.status,
    'listingHiddenNow', v_hidden_now
  );
END;
$$;

-- 4. Rate limiting persistente en PostgreSQL (MVP)
CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_scope text,
  p_window_seconds integer,
  p_max_hits integer,
  p_subject text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now         timestamptz := now();
  v_actor_id    uuid := auth.uid();
  v_active_role text := COALESCE(NULLIF(current_setting('role', true), ''), current_user);
  v_bucket_key  text;
  v_rec         public.rate_limit_buckets;
  v_window      interval;
  v_allowed     boolean;
BEGIN
  IF p_scope IS NULL OR char_length(btrim(p_scope)) < 2 OR char_length(btrim(p_scope)) > 60 THEN
    RAISE EXCEPTION 'Ámbito de rate limit inválido.' USING ERRCODE = '22023';
  END IF;
  IF p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'Ventana de rate limit inválida.' USING ERRCODE = '22023';
  END IF;
  IF p_max_hits IS NULL OR p_max_hits < 1 OR p_max_hits > 10000 THEN
    RAISE EXCEPTION 'Límite de hits inválido.' USING ERRCODE = '22023';
  END IF;

  -- Si llama un usuario autenticado, forzar clave aislada a su propio auth.uid()
  IF v_active_role = 'authenticated' THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION 'Autenticación requerida.' USING ERRCODE = '42501';
    END IF;
    v_bucket_key := btrim(p_scope) || ':u:' || v_actor_id::text;
  ELSE
    v_bucket_key := btrim(p_scope) || ':' || left(COALESCE(NULLIF(btrim(COALESCE(p_subject, '')), ''), 'system'), 120);
  END IF;

  v_window := make_interval(secs => p_window_seconds);

  INSERT INTO public.rate_limit_buckets (key, window_started_at, hit_count)
  VALUES (v_bucket_key, v_now, 1)
  ON CONFLICT (key) DO UPDATE
    SET window_started_at = CASE
          WHEN public.rate_limit_buckets.window_started_at + v_window <= v_now THEN v_now
          ELSE public.rate_limit_buckets.window_started_at
        END,
        hit_count = CASE
          WHEN public.rate_limit_buckets.window_started_at + v_window <= v_now THEN 1
          ELSE public.rate_limit_buckets.hit_count + 1
        END
  RETURNING * INTO v_rec;

  v_allowed := (v_rec.hit_count <= p_max_hits);

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'currentHits', v_rec.hit_count,
    'remaining', GREATEST(0, p_max_hits - v_rec.hit_count),
    'resetAt', v_rec.window_started_at + v_window
  );
END;
$$;

-- Permisos mínimos estrictos
REVOKE ALL ON FUNCTION public.claim_outbox_batch(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_outbox_item(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.moderate_abuse_report(uuid, public.abuse_report_status, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.claim_outbox_batch(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_outbox_item(uuid, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.moderate_abuse_report(uuid, public.abuse_report_status, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer, text) TO authenticated, service_role;
