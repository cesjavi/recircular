-- ============================================================================
-- ReCircular — Migración 07: Revocar explícitamente EXECUTE a rol anon
-- Supabase otorga EXECUTE por defecto a `anon` en schema `public`; revocarlo
-- asegura que solo `authenticated` pueda invocar las RPCs de P03.
-- ============================================================================

REVOKE ALL ON FUNCTION public.admin_verify_organization(uuid, public.verification_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verify_organization(uuid, public.verification_status, text) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;
