-- DCAM Module 02: Organization and Multi-Tenant Management
-- Extends Tenant with organization metadata, adds RLS-protected OrganizationSettings,
-- and provisions organizations atomically without exposing unrestricted runtime writes.

-- CreateEnum
CREATE TYPE "OrganizationType" AS ENUM (
  'COLOCATION_PROVIDER',
  'MANAGED_SERVICE_PROVIDER',
  'ENTERPRISE_IT',
  'CORPORATE_DATA_CENTER',
  'HOSTING_PROVIDER',
  'FINANCIAL_INSTITUTION',
  'HEALTHCARE_INFRASTRUCTURE',
  'OTHER'
);

-- AlterTable
ALTER TABLE "tenants"
  ADD COLUMN "business_address" VARCHAR(500),
  ADD COLUMN "city" VARCHAR(100),
  ADD COLUMN "contact_phone" VARCHAR(40),
  ADD COLUMN "country" VARCHAR(100),
  ADD COLUMN "description" VARCHAR(1000),
  ADD COLUMN "legal_name" VARCHAR(250),
  ADD COLUMN "logo_url" VARCHAR(500),
  ADD COLUMN "organization_code" VARCHAR(40),
  ADD COLUMN "organization_type" "OrganizationType" NOT NULL DEFAULT 'ENTERPRISE_IT',
  ADD COLUMN "owner_membership_id" UUID,
  ADD COLUMN "postal_code" VARCHAR(30),
  ADD COLUMN "primary_email" VARCHAR(320),
  ADD COLUMN "state" VARCHAR(100),
  ADD COLUMN "suspended_at" TIMESTAMPTZ(6),
  ADD COLUMN "website" VARCHAR(300);

-- CreateTable
CREATE TABLE "organization_settings" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
  "default_locale" VARCHAR(35) NOT NULL DEFAULT 'en-US',
  "default_currency" CHAR(3) NOT NULL DEFAULT 'USD',
  "date_format" VARCHAR(20) NOT NULL DEFAULT 'YYYY-MM-DD',
  "power_unit" VARCHAR(10) NOT NULL DEFAULT 'kW',
  "temperature_unit" VARCHAR(10) NOT NULL DEFAULT 'C',
  "week_starts_on" VARCHAR(10) NOT NULL DEFAULT 'MONDAY',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "organization_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_organization_settings_tenant_id" ON "organization_settings"("tenant_id");

-- CreateIndex
CREATE INDEX "idx_organization_settings_tenant_id" ON "organization_settings"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tenants_owner_membership" ON "tenants"("owner_membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tenants_org_code_normalized"
  ON "tenants" (UPPER(BTRIM("organization_code")))
  WHERE "organization_code" IS NOT NULL;

-- CreateIndex
CREATE INDEX "idx_tenants_org_type" ON "tenants"("organization_type");

-- AddForeignKey
ALTER TABLE "tenants"
  ADD CONSTRAINT "tenants_owner_membership_id_id_fkey"
  FOREIGN KEY ("owner_membership_id", "id")
  REFERENCES "tenant_memberships"("id", "tenant_id")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_settings"
  ADD CONSTRAINT "organization_settings_tenant_id_fkey"
  FOREIGN KEY ("tenant_id")
  REFERENCES "tenants"("id")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;

-- Database-Level Integrity & Lifecycle Constraints
ALTER TABLE "tenants"
  ADD CONSTRAINT "chk_tenants_org_code_format"
  CHECK (
    "organization_code" IS NULL
    OR (
      "organization_code" = UPPER(BTRIM("organization_code"))
      AND "organization_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'
    )
  ),
  ADD CONSTRAINT "chk_tenants_primary_email"
  CHECK (
    "primary_email" IS NULL
    OR ("primary_email" = LOWER(BTRIM("primary_email")) AND POSITION('@' IN "primary_email") > 1)
  ),
  ADD CONSTRAINT "chk_tenants_suspended_at"
  CHECK ("status" <> 'SUSPENDED' OR "suspended_at" IS NOT NULL),
  ADD CONSTRAINT "chk_tenants_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

ALTER TABLE "organization_settings"
  ADD CONSTRAINT "chk_org_settings_currency"
  CHECK ("default_currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "chk_org_settings_date_format"
  CHECK ("date_format" IN ('YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY', 'DD MMM YYYY')),
  ADD CONSTRAINT "chk_org_settings_power_unit"
  CHECK ("power_unit" IN ('kW', 'W')),
  ADD CONSTRAINT "chk_org_settings_temp_unit"
  CHECK ("temperature_unit" IN ('C', 'F')),
  ADD CONSTRAINT "chk_org_settings_week_starts"
  CHECK ("week_starts_on" IN ('MONDAY', 'SUNDAY'));

-- Strict Forced Row-Level Security on Tenant-Owned OrganizationSettings
ALTER TABLE "organization_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_settings" FORCE ROW LEVEL SECURITY;

CREATE POLICY "organization_settings_select_policy"
  ON "organization_settings"
  FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "organization_settings_insert_policy"
  ON "organization_settings"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "organization_settings_update_policy"
  ON "organization_settings"
  FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "organization_settings_delete_policy"
  ON "organization_settings"
  FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Helper set strictly inside atomic SECURITY DEFINER organization provisioning
CREATE OR REPLACE FUNCTION public.dcam_is_owner_org_provisioning()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT current_setting('app.internal_org_provisioning', true) = '1';
$$;

-- Row-Level Security on Tenants for non-owner runtime role `dcam_app`
-- (Not FORCEd on table owner so migration/fixture owner scripts can reset test databases cleanly.)
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tenants_select_policy"
  ON "tenants"
  FOR SELECT
  USING (
    (
      "id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR public.dcam_is_owner_auth_lookup()
    OR public.dcam_is_owner_org_provisioning()
  );

CREATE POLICY "tenants_insert_policy"
  ON "tenants"
  FOR INSERT
  WITH CHECK (public.dcam_is_owner_org_provisioning());

CREATE POLICY "tenants_update_policy"
  ON "tenants"
  FOR UPDATE
  USING (
    (
      "id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR public.dcam_is_owner_org_provisioning()
  )
  WITH CHECK (
    (
      "id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR public.dcam_is_owner_org_provisioning()
  );

CREATE POLICY "tenants_delete_policy"
  ON "tenants"
  FOR DELETE
  USING (false);

-- Narrow slug-availability lookup revealing zero organization details
CREATE OR REPLACE FUNCTION public.dcam_check_organization_slug_available(p_slug TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.slug = LOWER(BTRIM(p_slug))
  );
$$;

-- Atomic SECURITY DEFINER organization bootstrap creating Tenant + Owner Membership + Owner Role + Settings
CREATE OR REPLACE FUNCTION public.dcam_provision_organization(
  p_tenant_id UUID,
  p_membership_id UUID,
  p_membership_role_id UUID,
  p_settings_id UUID,
  p_user_id UUID,
  p_name VARCHAR(200),
  p_slug VARCHAR(100),
  p_organization_type "OrganizationType",
  p_legal_name VARCHAR(250),
  p_organization_code VARCHAR(40),
  p_logo_url VARCHAR(500),
  p_description VARCHAR(1000),
  p_primary_email VARCHAR(320),
  p_contact_phone VARCHAR(40),
  p_website VARCHAR(300),
  p_country VARCHAR(100),
  p_state VARCHAR(100),
  p_city VARCHAR(100),
  p_postal_code VARCHAR(30),
  p_business_address VARCHAR(500),
  p_timezone VARCHAR(64),
  p_default_locale VARCHAR(35),
  p_default_currency CHAR(3),
  p_date_format VARCHAR(20)
)
RETURNS TABLE (
  tenant_id UUID,
  membership_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now TIMESTAMPTZ(6) := NOW();
  v_owner_role_id UUID;
BEGIN
  IF public.dcam_current_setting_uuid('app.current_user_id') IS DISTINCT FROM p_user_id
     OR public.dcam_current_setting_uuid('app.current_tenant_id') IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'Transaction tenant/user context mismatch during organization provisioning'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = p_user_id AND u.status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Active authenticated user required for organization creation'
      USING ERRCODE = '42501';
  END IF;

  SELECT r.id
  INTO v_owner_role_id
  FROM public.roles r
  WHERE r.slug = 'organization_owner' AND r.is_system_role = true
  LIMIT 1;

  IF v_owner_role_id IS NULL THEN
    RAISE EXCEPTION 'Required system role organization_owner is missing'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM set_config('app.internal_org_provisioning', '1', true);

  INSERT INTO public.tenants (
    id,
    name,
    slug,
    legal_name,
    organization_code,
    organization_type,
    logo_url,
    description,
    primary_email,
    contact_phone,
    website,
    country,
    state,
    city,
    postal_code,
    business_address,
    status,
    owner_membership_id,
    created_at,
    updated_at
  ) VALUES (
    p_tenant_id,
    p_name,
    p_slug,
    p_legal_name,
    p_organization_code,
    p_organization_type,
    p_logo_url,
    p_description,
    p_primary_email,
    p_contact_phone,
    p_website,
    p_country,
    p_state,
    p_city,
    p_postal_code,
    p_business_address,
    'ACTIVE',
    NULL,
    v_now,
    v_now
  );

  INSERT INTO public.tenant_memberships (
    id,
    tenant_id,
    user_id,
    status,
    joined_at,
    created_at,
    updated_at
  ) VALUES (
    p_membership_id,
    p_tenant_id,
    p_user_id,
    'ACTIVE',
    v_now,
    v_now,
    v_now
  );

  INSERT INTO public.membership_roles (
    id,
    tenant_id,
    membership_id,
    role_id,
    assigned_by_user_id,
    created_at,
    updated_at
  ) VALUES (
    p_membership_role_id,
    p_tenant_id,
    p_membership_id,
    v_owner_role_id,
    p_user_id,
    v_now,
    v_now
  );

  INSERT INTO public.organization_settings (
    id,
    tenant_id,
    timezone,
    default_locale,
    default_currency,
    date_format,
    created_at,
    updated_at
  ) VALUES (
    p_settings_id,
    p_tenant_id,
    COALESCE(p_timezone, 'UTC'),
    COALESCE(p_default_locale, 'en-US'),
    COALESCE(p_default_currency, 'USD'),
    COALESCE(p_date_format, 'YYYY-MM-DD'),
    v_now,
    v_now
  );

  UPDATE public.tenants
  SET owner_membership_id = p_membership_id,
      updated_at = v_now
  WHERE id = p_tenant_id;

  PERFORM set_config('app.internal_org_provisioning', '', true);

  RETURN QUERY SELECT p_tenant_id, p_membership_id;
END;
$$;

-- Parameterized SECURITY DEFINER query returning only organizations accessible to app.current_user_id
CREATE OR REPLACE FUNCTION public.dcam_list_authenticated_user_organizations(
  p_search TEXT DEFAULT NULL,
  p_status "TenantStatus" DEFAULT NULL,
  p_org_type "OrganizationType" DEFAULT NULL,
  p_include_archived BOOLEAN DEFAULT false,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  name VARCHAR(200),
  slug VARCHAR(100),
  organization_code VARCHAR(40),
  organization_type "OrganizationType",
  logo_url VARCHAR(500),
  status "TenantStatus",
  owner_membership_id UUID,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  membership_id UUID,
  membership_status "MembershipStatus",
  joined_at TIMESTAMPTZ,
  roles_json JSONB,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  WITH filtered AS (
    SELECT
      t.id,
      t.name,
      t.slug,
      t.organization_code,
      t.organization_type,
      t.logo_url,
      t.status,
      t.owner_membership_id,
      t.created_at,
      t.updated_at,
      tm.id AS membership_id,
      tm.status AS membership_status,
      tm.joined_at,
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', r.id,
              'slug', r.slug,
              'name', r.name,
              'scope', r.scope
            )
            ORDER BY r.name ASC
          )
          FROM public.membership_roles mr
          INNER JOIN public.roles r ON r.id = mr.role_id
          WHERE mr.membership_id = tm.id AND mr.tenant_id = tm.tenant_id
        ),
        '[]'::jsonb
      ) AS roles_json
    FROM public.tenant_memberships tm
    INNER JOIN public.tenants t ON t.id = tm.tenant_id
    WHERE tm.user_id = public.dcam_current_setting_uuid('app.current_user_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
      AND (
        p_include_archived = true
        OR p_status = 'ARCHIVED'::"TenantStatus"
        OR t.status <> 'ARCHIVED'::"TenantStatus"
      )
      AND (p_status IS NULL OR t.status = p_status)
      AND (p_org_type IS NULL OR t.organization_type = p_org_type)
      AND (
        p_search IS NULL
        OR BTRIM(p_search) = ''
        OR LOWER(t.name) LIKE '%' || LOWER(BTRIM(p_search)) || '%'
        OR LOWER(t.slug) LIKE '%' || LOWER(BTRIM(p_search)) || '%'
        OR UPPER(COALESCE(t.organization_code, '')) LIKE '%' || UPPER(BTRIM(p_search)) || '%'
      )
  )
  SELECT
    f.id,
    f.name,
    f.slug,
    f.organization_code,
    f.organization_type,
    f.logo_url,
    f.status,
    f.owner_membership_id,
    f.created_at,
    f.updated_at,
    f.membership_id,
    f.membership_status,
    f.joined_at,
    f.roles_json,
    COUNT(*) OVER() AS total_count
  FROM filtered f
  ORDER BY f.name ASC, f.created_at ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 50))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

-- Owner-scoped SECURITY DEFINER helper returning eligible active members in active tenant for ownership transfer
CREATE OR REPLACE FUNCTION public.dcam_list_active_org_transfer_candidates()
RETURNS TABLE (
  membership_id UUID,
  user_id UUID,
  display_name VARCHAR(150),
  email VARCHAR(320)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  SELECT
    tm.id AS membership_id,
    u.id AS user_id,
    u.display_name,
    u.email
  FROM public.tenant_memberships tm
  INNER JOIN public.users u ON u.id = tm.user_id
  WHERE tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND tm.status = 'ACTIVE'
    AND u.status = 'ACTIVE'
    AND tm.user_id <> public.dcam_current_setting_uuid('app.current_user_id')
    AND EXISTS (
      SELECT 1
      FROM public.tenant_memberships caller_tm
      INNER JOIN public.membership_roles mr ON mr.membership_id = caller_tm.id AND mr.tenant_id = caller_tm.tenant_id
      INNER JOIN public.roles r ON r.id = mr.role_id
      WHERE caller_tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
        AND caller_tm.user_id = public.dcam_current_setting_uuid('app.current_user_id')
        AND caller_tm.status = 'ACTIVE'
        AND r.slug = 'organization_owner'
    )
  ORDER BY u.display_name ASC, u.email ASC;
$$;

-- Least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "organization_settings" TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_is_owner_org_provisioning() TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_check_organization_slug_available(TEXT) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_provision_organization(
      UUID, UUID, UUID, UUID, UUID,
      VARCHAR, VARCHAR, "OrganizationType", VARCHAR, VARCHAR,
      VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR,
      VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR,
      VARCHAR, VARCHAR, CHAR, VARCHAR
    ) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_list_authenticated_user_organizations(
      TEXT, "TenantStatus", "OrganizationType", BOOLEAN, INTEGER, INTEGER
    ) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_list_active_org_transfer_candidates() TO dcam_app;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;
    END IF;
  END IF;
END
$$;
