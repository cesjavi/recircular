-- ============================================================================
-- ReCircular — Migración 06: Trigger de alta de perfil y RPCs auditadas de P03
-- - Auto-creación segura de profiles y profile_preferences en auth.users
-- - RPC transaccional public.admin_verify_organization (solo admin + auditoría + notificación)
-- - RPC transaccional public.accept_organization_invitation (verificación por email real)
-- ============================================================================

-- 1. Provisionamiento automático de perfil al registrarse un usuario en auth.users
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_name text;
  v_display_name text;
BEGIN
  v_raw_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(btrim(split_part(COALESCE(NEW.email, ''), '@', 1)), ''),
    'Usuario ReCircular'
  );

  v_display_name := left(v_raw_name, 100);
  IF char_length(v_display_name) < 2 THEN
    v_display_name := 'Usuario ReCircular';
  END IF;

  INSERT INTO public.profiles (id, display_name, status)
  VALUES (NEW.id, v_display_name, 'active')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profile_preferences (user_id, email_notifications_opt_in)
  VALUES (NEW.id, false)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_auth_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_auth_user();

-- 2. RPC transaccional: verificación administrativa auditada de organización (solo admin)
CREATE OR REPLACE FUNCTION public.admin_verify_organization(
  p_organization_id uuid,
  p_status public.verification_status,
  p_reason text DEFAULT NULL
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_org public.organizations;
  v_old_status public.verification_status;
  v_clean_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_owner_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.is_platform_role('admin') THEN
    RAISE EXCEPTION 'Solo un administrador de plataforma puede verificar organizaciones.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('verified', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Estado de verificación inválido para resolución administrativa.'
      USING ERRCODE = '22023';
  END IF;

  IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'Se requiere un motivo auditable (mínimo 3 caracteres).'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_org
    FROM public.organizations
   WHERE id = p_organization_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organización inexistente.'
      USING ERRCODE = 'P0002';
  END IF;

  v_old_status := v_org.verification_status;

  UPDATE public.organizations
     SET verification_status = p_status,
         verified_at = CASE WHEN p_status = 'verified' THEN now() ELSE NULL END,
         verified_by = v_actor_id
   WHERE id = p_organization_id
  RETURNING * INTO v_org;

  INSERT INTO public.events (
    entity_type,
    entity_id,
    actor_id,
    event_type,
    old_status,
    new_status,
    metadata
  )
  VALUES (
    'organization',
    p_organization_id,
    v_actor_id,
    'organization.verification_updated',
    v_old_status::text,
    p_status::text,
    jsonb_build_object('reason', left(v_clean_reason, 500))
  );

  FOR v_owner_id IN
    SELECT om.user_id
      FROM public.organization_members om
     WHERE om.organization_id = p_organization_id
       AND om.role = 'owner'
       AND om.status = 'active'
  LOOP
    INSERT INTO public.notifications (
      user_id,
      type,
      entity_type,
      entity_id,
      title,
      body
    )
    VALUES (
      v_owner_id,
      'organization_verification_updated',
      'organization',
      p_organization_id,
      'Actualización de verificación de organización',
      format('La organización "%s" pasó a estado %s.', v_org.name, p_status::text)
    );
  END LOOP;

  RETURN v_org;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_verify_organization(uuid, public.verification_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_verify_organization(uuid, public.verification_status, text) TO authenticated;

-- 3. RPC transaccional: aceptación de invitación por token SHA-256 + validación de email real
CREATE OR REPLACE FUNCTION public.accept_organization_invitation(
  p_token_hash text
)
RETURNS public.organization_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_user_email text;
  v_inv public.organization_invitations;
  v_member public.organization_members;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.'
      USING ERRCODE = '42501';
  END IF;

  IF p_token_hash IS NULL OR char_length(btrim(p_token_hash)) < 32 THEN
    RAISE EXCEPTION 'Token de invitación inválido.'
      USING ERRCODE = '22023';
  END IF;

  SELECT u.email
    INTO v_user_email
    FROM auth.users u
   WHERE u.id = v_actor_id;

  IF v_user_email IS NULL THEN
    RAISE EXCEPTION 'La cuenta autenticada no posee un correo verificable.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_inv
    FROM public.organization_invitations
   WHERE token_hash = btrim(p_token_hash)
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitación inexistente o inválida.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'La invitación ya no está pendiente.'
      USING ERRCODE = '22023';
  END IF;

  IF v_inv.expires_at <= now() THEN
    UPDATE public.organization_invitations
       SET status = 'expired'
     WHERE id = v_inv.id;

    RAISE EXCEPTION 'La invitación venció.'
      USING ERRCODE = '22023';
  END IF;

  IF lower(btrim(v_inv.email)) <> lower(btrim(v_user_email)) THEN
    RAISE EXCEPTION 'La invitación corresponde a otro correo electrónico.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role, status)
  VALUES (v_inv.organization_id, v_actor_id, v_inv.role, 'active')
  ON CONFLICT (organization_id, user_id)
  DO UPDATE SET role = EXCLUDED.role, status = 'active'
  RETURNING * INTO v_member;

  UPDATE public.organization_invitations
     SET status = 'accepted',
         accepted_by = v_actor_id,
         accepted_at = now()
   WHERE id = v_inv.id;

  INSERT INTO public.events (
    entity_type,
    entity_id,
    actor_id,
    event_type,
    old_status,
    new_status,
    metadata
  )
  VALUES (
    'organization_invitation',
    v_inv.id,
    v_actor_id,
    'organization.invitation_accepted',
    'pending',
    'accepted',
    jsonb_build_object('organization_id', v_inv.organization_id, 'role', v_inv.role::text)
  );

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;
