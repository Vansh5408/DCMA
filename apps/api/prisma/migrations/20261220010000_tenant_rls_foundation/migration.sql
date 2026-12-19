-- DCAM Multi-Tenant Security & PostgreSQL Row-Level Security Foundation
-- Applies RLS to tenant_memberships and creates fail-closed transaction-local setting helper.

-- Helper function that safely parses UUID session/transaction settings.
-- Returns NULL when unset, empty, whitespace-only, or malformed so RLS policies fail closed.
CREATE OR REPLACE FUNCTION public.dcam_current_setting_uuid(setting_name TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN NULLIF(BTRIM(current_setting(setting_name, true)), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN NULLIF(BTRIM(current_setting(setting_name, true)), '')::uuid
    ELSE NULL::uuid
  END;
$$;

-- Enforce Row-Level Security on tenant_memberships (including table owners via FORCE RLS).
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_memberships" FORCE ROW LEVEL SECURITY;

-- Restrict reads to memberships matching both verified tenant context and authenticated user context.
CREATE POLICY "tenant_memberships_select_policy"
  ON "tenant_memberships"
  FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
  );

-- Restrict inserts to the active verified tenant and user context.
CREATE POLICY "tenant_memberships_insert_policy"
  ON "tenant_memberships"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
  );

-- Restrict updates to rows owned by the active context and forbid tenant/user reassignment.
CREATE POLICY "tenant_memberships_update_policy"
  ON "tenant_memberships"
  FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
  );

-- Restrict deletes to memberships matching both verified tenant and user context.
CREATE POLICY "tenant_memberships_delete_policy"
  ON "tenant_memberships"
  FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
  );

-- Grant least-privilege runtime access to dcam_app when the role exists in the cluster,
-- while explicitly keeping migration metadata inaccessible to the runtime role.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenants" TO dcam_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "users" TO dcam_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenant_memberships" TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_current_setting_uuid(TEXT) TO dcam_app;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;
    END IF;
  END IF;
END
$$;
