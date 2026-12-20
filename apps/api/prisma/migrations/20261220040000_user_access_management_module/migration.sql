-- DCAM Module 03: User, Identity and Access Management
-- Adds OrganizationInvitation, OrganizationInvitationRole, and append-only OrganizationAuditEvent
-- with strict PostgreSQL FORCE ROW LEVEL SECURITY, partial uniqueness, and owner-bound SECURITY DEFINER RPCs.

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

-- CreateTable
CREATE TABLE "organization_invitations" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "normalized_email" VARCHAR(320) NOT NULL,
  "invited_by_membership_id" UUID NOT NULL,
  "invited_by_user_id" UUID,
  "invitation_token_hash" CHAR(64) NOT NULL,
  "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
  "message" VARCHAR(500),
  "delivery_mode" VARCHAR(30) NOT NULL DEFAULT 'unconfigured',
  "resend_count" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "accepted_at" TIMESTAMPTZ(6),
  "accepted_by_user_id" UUID,
  "accepted_membership_id" UUID,
  "revoked_at" TIMESTAMPTZ(6),
  "revoked_by_user_id" UUID,
  "last_sent_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "organization_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_invitation_roles" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "invitation_id" UUID NOT NULL,
  "role_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "organization_invitation_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_audit_events" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "actor_user_id" UUID,
  "target_membership_id" UUID,
  "target_role_id" UUID,
  "target_invitation_id" UUID,
  "event_category" VARCHAR(80) NOT NULL,
  "outcome" VARCHAR(20) NOT NULL,
  "reason_code" VARCHAR(100) NOT NULL,
  "correlation_id" VARCHAR(120) NOT NULL,
  "resource" VARCHAR(255),
  "metadata_json" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "organization_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_org_invitations_token_hash" ON "organization_invitations"("invitation_token_hash");

-- CreateIndex
CREATE INDEX "idx_org_invitations_tenant_status_exp" ON "organization_invitations"("tenant_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "idx_org_invitations_email_status" ON "organization_invitations"("normalized_email", "status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_org_invitations_id_tenant" ON "organization_invitations"("id", "tenant_id");

-- Enforce zero duplicate PENDING invitations for the same normalized email within an organization
CREATE UNIQUE INDEX "uq_org_invitations_pending_tenant_email"
  ON "organization_invitations"("tenant_id", "normalized_email")
  WHERE "status" = 'PENDING'::"InvitationStatus";

-- CreateIndex
CREATE INDEX "idx_org_invitation_roles_tenant_inv" ON "organization_invitation_roles"("tenant_id", "invitation_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_org_invitation_roles_inv_role" ON "organization_invitation_roles"("invitation_id", "role_id");

-- CreateIndex
CREATE INDEX "idx_org_audit_tenant_created" ON "organization_audit_events"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_org_audit_tenant_member_created" ON "organization_audit_events"("tenant_id", "target_membership_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_org_audit_tenant_category" ON "organization_audit_events"("tenant_id", "event_category");

-- AddForeignKey
ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_invited_by_membership_id_tenant_i_fkey"
  FOREIGN KEY ("invited_by_membership_id", "tenant_id") REFERENCES "tenant_memberships"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_invited_by_user_id_fkey"
  FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_accepted_by_user_id_fkey"
  FOREIGN KEY ("accepted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_revoked_by_user_id_fkey"
  FOREIGN KEY ("revoked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "organization_invitation_roles"
  ADD CONSTRAINT "organization_invitation_roles_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "organization_invitation_roles"
  ADD CONSTRAINT "organization_invitation_roles_invitation_id_tenant_id_fkey"
  FOREIGN KEY ("invitation_id", "tenant_id") REFERENCES "organization_invitations"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "organization_invitation_roles"
  ADD CONSTRAINT "organization_invitation_roles_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "organization_audit_events"
  ADD CONSTRAINT "organization_audit_events_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "organization_audit_events"
  ADD CONSTRAINT "organization_audit_events_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "organization_audit_events"
  ADD CONSTRAINT "organization_audit_events_target_membership_id_fkey"
  FOREIGN KEY ("target_membership_id") REFERENCES "tenant_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Database-Level Constraints
ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "chk_org_invitations_email_normalized"
  CHECK ("normalized_email" = LOWER(BTRIM("normalized_email")) AND POSITION('@' IN "normalized_email") > 1),
  ADD CONSTRAINT "chk_org_invitations_resend_count"
  CHECK ("resend_count" >= 0),
  ADD CONSTRAINT "chk_org_invitations_expires_after_create"
  CHECK ("expires_at" > "created_at");

ALTER TABLE "organization_audit_events"
  ADD CONSTRAINT "chk_org_audit_outcome"
  CHECK ("outcome" IN ('ALLOWED', 'DENIED', 'ERROR'));

-- Allow SECURITY DEFINER administrative lifecycle helper to update memberships in active tenant
-- without weakening direct runtime RLS on tenant_memberships.
DROP POLICY IF EXISTS "tenant_memberships_update_policy" ON "tenant_memberships";
CREATE POLICY "tenant_memberships_update_policy"
  ON "tenant_memberships"
  FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND (
      "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
      OR (
        public.dcam_is_owner_auth_lookup()
        AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
      )
    )
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND (
      "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
      OR (
        public.dcam_is_owner_auth_lookup()
        AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
      )
    )
  );

-- Forced Row-Level Security on OrganizationInvitation
ALTER TABLE "organization_invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_invitations" FORCE ROW LEVEL SECURITY;

CREATE POLICY "organization_invitations_select_policy"
  ON "organization_invitations"
  FOR SELECT
  USING (
    (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
  );

CREATE POLICY "organization_invitations_insert_policy"
  ON "organization_invitations"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "organization_invitations_update_policy"
  ON "organization_invitations"
  FOR UPDATE
  USING (
    (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
  )
  WITH CHECK (
    (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
  );

CREATE POLICY "organization_invitations_delete_policy"
  ON "organization_invitations"
  FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Forced Row-Level Security on OrganizationInvitationRole
ALTER TABLE "organization_invitation_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_invitation_roles" FORCE ROW LEVEL SECURITY;

CREATE POLICY "organization_invitation_roles_select_policy"
  ON "organization_invitation_roles"
  FOR SELECT
  USING (
    (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
  );

CREATE POLICY "organization_invitation_roles_insert_policy"
  ON "organization_invitation_roles"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "roles" r
      WHERE r."id" = "organization_invitation_roles"."role_id"
        AND (r."is_system_role" = true OR r."tenant_id" = "organization_invitation_roles"."tenant_id")
        AND r."slug" <> 'organization_owner'
    )
  );

CREATE POLICY "organization_invitation_roles_update_policy"
  ON "organization_invitation_roles"
  FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "organization_invitation_roles_delete_policy"
  ON "organization_invitation_roles"
  FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Forced Append-Only Row-Level Security on OrganizationAuditEvent
ALTER TABLE "organization_audit_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_audit_events" FORCE ROW LEVEL SECURITY;

CREATE POLICY "organization_audit_events_select_policy"
  ON "organization_audit_events"
  FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "organization_audit_events_insert_policy"
  ON "organization_audit_events"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND (
      public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
      OR public.dcam_is_owner_auth_lookup()
    )
  );

CREATE POLICY "organization_audit_events_update_policy"
  ON "organization_audit_events"
  FOR UPDATE
  USING (false);

CREATE POLICY "organization_audit_events_delete_policy"
  ON "organization_audit_events"
  FOR DELETE
  USING (false);

-- Tenant-scoped member directory function restricted strictly to app.current_tenant_id
-- Never returns passwords, password hashes, refresh tokens, or unrelated tenant users.
CREATE OR REPLACE FUNCTION public.dcam_list_organization_members(
  p_search TEXT DEFAULT NULL,
  p_status "MembershipStatus" DEFAULT NULL,
  p_role_id UUID DEFAULT NULL,
  p_role_slug TEXT DEFAULT NULL,
  p_sort_by VARCHAR(30) DEFAULT 'displayName',
  p_sort_order VARCHAR(4) DEFAULT 'asc',
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  membership_id UUID,
  user_id UUID,
  display_name VARCHAR(150),
  email VARCHAR(320),
  user_status "UserStatus",
  membership_status "MembershipStatus",
  is_owner BOOLEAN,
  roles_json JSONB,
  joined_at TIMESTAMPTZ,
  last_activity_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  WITH tenant_members AS (
    SELECT
      tm.id AS membership_id,
      tm.user_id,
      u.display_name,
      u.email,
      u.status AS user_status,
      tm.status AS membership_status,
      (t.owner_membership_id = tm.id) AS is_owner,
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
      ) AS roles_json,
      tm.joined_at,
      (
        SELECT MAX(s.last_used_at)
        FROM public.auth_sessions s
        WHERE s.user_id = tm.user_id AND s.active_tenant_id = tm.tenant_id
      ) AS last_activity_at,
      tm.created_at
    FROM public.tenant_memberships tm
    INNER JOIN public.tenants t ON t.id = tm.tenant_id
    INNER JOIN public.users u ON u.id = tm.user_id
    WHERE tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_tenant_id') IS NOT NULL
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.tenant_memberships caller_tm
        WHERE caller_tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
          AND caller_tm.user_id = public.dcam_current_setting_uuid('app.current_user_id')
          AND caller_tm.status = 'ACTIVE'
      )
      AND (p_status IS NULL OR tm.status = p_status)
      AND (
        p_search IS NULL
        OR BTRIM(p_search) = ''
        OR LOWER(u.display_name) LIKE '%' || LOWER(BTRIM(p_search)) || '%'
        OR LOWER(u.email) LIKE '%' || LOWER(BTRIM(p_search)) || '%'
      )
      AND (
        p_role_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.membership_roles mr2
          WHERE mr2.membership_id = tm.id
            AND mr2.tenant_id = tm.tenant_id
            AND mr2.role_id = p_role_id
        )
      )
      AND (
        p_role_slug IS NULL
        OR BTRIM(p_role_slug) = ''
        OR EXISTS (
          SELECT 1
          FROM public.membership_roles mr3
          INNER JOIN public.roles r3 ON r3.id = mr3.role_id
          WHERE mr3.membership_id = tm.id
            AND mr3.tenant_id = tm.tenant_id
            AND r3.slug = LOWER(BTRIM(p_role_slug))
        )
      )
  )
  SELECT
    m.membership_id,
    m.user_id,
    m.display_name,
    m.email,
    m.user_status,
    m.membership_status,
    m.is_owner,
    m.roles_json,
    m.joined_at,
    m.last_activity_at,
    m.created_at,
    COUNT(*) OVER() AS total_count
  FROM tenant_members m
  ORDER BY
    CASE WHEN LOWER(p_sort_order) = 'desc' AND p_sort_by = 'displayName' THEN m.display_name END DESC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) <> 'desc' AND p_sort_by = 'displayName' THEN m.display_name END ASC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) = 'desc' AND p_sort_by = 'email' THEN m.email END DESC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) <> 'desc' AND p_sort_by = 'email' THEN m.email END ASC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) = 'desc' AND p_sort_by = 'joinedAt' THEN m.joined_at END DESC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) <> 'desc' AND p_sort_by = 'joinedAt' THEN m.joined_at END ASC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) = 'desc' AND p_sort_by = 'lastActivityAt' THEN m.last_activity_at END DESC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) <> 'desc' AND p_sort_by = 'lastActivityAt' THEN m.last_activity_at END ASC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) = 'desc' AND p_sort_by = 'createdAt' THEN m.created_at END DESC NULLS LAST,
    CASE WHEN LOWER(p_sort_order) <> 'desc' AND p_sort_by = 'createdAt' THEN m.created_at END ASC NULLS LAST,
    m.created_at ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 50))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

-- Tenant-scoped member detail lookup
CREATE OR REPLACE FUNCTION public.dcam_get_organization_member_detail(p_membership_id UUID)
RETURNS TABLE (
  membership_id UUID,
  user_id UUID,
  display_name VARCHAR(150),
  email VARCHAR(320),
  user_status "UserStatus",
  email_verified_at TIMESTAMPTZ,
  membership_status "MembershipStatus",
  is_owner BOOLEAN,
  roles_json JSONB,
  permissions_json JSONB,
  joined_at TIMESTAMPTZ,
  last_activity_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  SELECT
    tm.id AS membership_id,
    tm.user_id,
    u.display_name,
    u.email,
    u.status AS user_status,
    u.email_verified_at,
    tm.status AS membership_status,
    (t.owner_membership_id = tm.id) AS is_owner,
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
    ) AS roles_json,
    COALESCE(
      (
        SELECT jsonb_agg(DISTINCT p.permission_key ORDER BY p.permission_key ASC)
        FROM public.membership_roles mr
        INNER JOIN public.role_permissions rp ON rp.role_id = mr.role_id
        INNER JOIN public.permissions p ON p.id = rp.permission_id
        WHERE mr.membership_id = tm.id AND mr.tenant_id = tm.tenant_id
      ),
      '[]'::jsonb
    ) AS permissions_json,
    tm.joined_at,
    (
      SELECT MAX(s.last_used_at)
      FROM public.auth_sessions s
      WHERE s.user_id = tm.user_id AND s.active_tenant_id = tm.tenant_id
    ) AS last_activity_at,
    tm.created_at
  FROM public.tenant_memberships tm
  INNER JOIN public.tenants t ON t.id = tm.tenant_id
  INNER JOIN public.users u ON u.id = tm.user_id
  WHERE tm.id = p_membership_id
    AND tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_tenant_id') IS NOT NULL
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.tenant_memberships caller_tm
      WHERE caller_tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
        AND caller_tm.user_id = public.dcam_current_setting_uuid('app.current_user_id')
        AND caller_tm.status = 'ACTIVE'
    );
$$;

-- Check whether an email already holds a membership within the active tenant without exposing unrelated user records
CREATE OR REPLACE FUNCTION public.dcam_find_member_by_email_in_active_tenant(p_normalized_email TEXT)
RETURNS TABLE (
  membership_id UUID,
  membership_status "MembershipStatus"
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  SELECT tm.id AS membership_id, tm.status AS membership_status
  FROM public.tenant_memberships tm
  INNER JOIN public.users u ON u.id = tm.user_id
  WHERE tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND u.email = LOWER(BTRIM(p_normalized_email))
    AND public.dcam_current_setting_uuid('app.current_tenant_id') IS NOT NULL
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL;
$$;

-- Lists pending invitations addressed ONLY to the authenticated user's verified email (never exposes token hashes)
CREATE OR REPLACE FUNCTION public.dcam_list_pending_invitations_for_authenticated_user()
RETURNS TABLE (
  id UUID,
  tenant_id UUID,
  tenant_name VARCHAR(200),
  tenant_slug VARCHAR(100),
  normalized_email VARCHAR(320),
  status "InvitationStatus",
  roles_json JSONB,
  invited_by_display_name VARCHAR(150),
  message VARCHAR(500),
  delivery_mode VARCHAR(30),
  resend_count INTEGER,
  expires_at TIMESTAMPTZ,
  last_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  SELECT
    inv.id,
    inv.tenant_id,
    t.name AS tenant_name,
    t.slug AS tenant_slug,
    inv.normalized_email,
    inv.status,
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
        FROM public.organization_invitation_roles ir
        INNER JOIN public.roles r ON r.id = ir.role_id
        WHERE ir.invitation_id = inv.id AND ir.tenant_id = inv.tenant_id
      ),
      '[]'::jsonb
    ) AS roles_json,
    creator.display_name AS invited_by_display_name,
    inv.message,
    inv.delivery_mode,
    inv.resend_count,
    inv.expires_at,
    inv.last_sent_at,
    inv.created_at
  FROM public.organization_invitations inv
  INNER JOIN public.tenants t ON t.id = inv.tenant_id
  INNER JOIN public.users u ON u.id = public.dcam_current_setting_uuid('app.current_user_id')
  LEFT JOIN public.users creator ON creator.id = inv.invited_by_user_id
  WHERE inv.normalized_email = u.email
    AND u.status = 'ACTIVE'
    AND u.email_verified_at IS NOT NULL
    AND inv.status = 'PENDING'::"InvitationStatus"
    AND inv.expires_at > NOW()
    AND t.status = 'ACTIVE'::"TenantStatus"
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  ORDER BY inv.created_at DESC;
$$;

-- Atomic SECURITY DEFINER invitation acceptance with FOR UPDATE locking,
-- verified email matching, duplicate-membership protection, and owner-escalation blocking.
CREATE OR REPLACE FUNCTION public.dcam_accept_organization_invitation(
  p_token_hash CHAR(64),
  p_user_id UUID,
  p_new_membership_id UUID
)
RETURNS TABLE (
  outcome TEXT,
  invitation_id UUID,
  tenant_id UUID,
  organization_name VARCHAR(200),
  organization_slug VARCHAR(100),
  membership_id UUID,
  assigned_roles_json JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
DECLARE
  v_now TIMESTAMPTZ(6) := NOW();
  v_inv RECORD;
  v_user RECORD;
  v_tenant RECORD;
  v_existing_membership RECORD;
  v_roles_json JSONB := '[]'::jsonb;
  v_invalid_role_count INTEGER := 0;
BEGIN
  IF public.dcam_current_setting_uuid('app.current_user_id') IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Authenticated user context mismatch during invitation acceptance'
      USING ERRCODE = '42501';
  END IF;

  SELECT u.id, u.email, u.status, u.email_verified_at
  INTO v_user
  FROM public.users u
  WHERE u.id = p_user_id
  LIMIT 1;

  IF NOT FOUND OR v_user.status <> 'ACTIVE'::"UserStatus" THEN
    RETURN QUERY SELECT 'USER_INACTIVE'::text, NULL::uuid, NULL::uuid, NULL::varchar(200), NULL::varchar(100), NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  IF v_user.email_verified_at IS NULL THEN
    RETURN QUERY SELECT 'EMAIL_NOT_VERIFIED'::text, NULL::uuid, NULL::uuid, NULL::varchar(200), NULL::varchar(100), NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  SELECT inv.*
  INTO v_inv
  FROM public.organization_invitations inv
  WHERE inv.invitation_token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'NOT_FOUND'::text, NULL::uuid, NULL::uuid, NULL::varchar(200), NULL::varchar(100), NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  PERFORM set_config('app.current_tenant_id', v_inv.tenant_id::text, true);

  SELECT t.id, t.name, t.slug, t.status
  INTO v_tenant
  FROM public.tenants t
  WHERE t.id = v_inv.tenant_id
  LIMIT 1;

  IF LOWER(BTRIM(v_user.email)) <> v_inv.normalized_email THEN
    RETURN QUERY SELECT 'EMAIL_MISMATCH'::text, v_inv.id, v_inv.tenant_id, NULL::varchar(200), NULL::varchar(100), NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  IF v_inv.status = 'REVOKED'::"InvitationStatus" THEN
    RETURN QUERY SELECT 'REVOKED'::text, v_inv.id, v_inv.tenant_id, v_tenant.name, v_tenant.slug, NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  IF v_inv.status = 'ACCEPTED'::"InvitationStatus" THEN
    RETURN QUERY SELECT 'ALREADY_ACCEPTED'::text, v_inv.id, v_inv.tenant_id, v_tenant.name, v_tenant.slug, v_inv.accepted_membership_id, '[]'::jsonb;
    RETURN;
  END IF;

  IF v_inv.status = 'EXPIRED'::"InvitationStatus" OR v_inv.expires_at <= v_now THEN
    IF v_inv.status = 'PENDING'::"InvitationStatus" THEN
      UPDATE public.organization_invitations
      SET status = 'EXPIRED'::"InvitationStatus",
          updated_at = v_now
      WHERE id = v_inv.id;
    END IF;
    RETURN QUERY SELECT 'EXPIRED'::text, v_inv.id, v_inv.tenant_id, v_tenant.name, v_tenant.slug, NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  IF NOT FOUND OR v_tenant.status <> 'ACTIVE'::"TenantStatus" THEN
    RETURN QUERY SELECT 'ORGANIZATION_INACTIVE'::text, v_inv.id, v_inv.tenant_id, NULL::varchar(200), NULL::varchar(100), NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  SELECT tm.id, tm.status
  INTO v_existing_membership
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = v_inv.tenant_id AND tm.user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    RETURN QUERY SELECT 'ALREADY_MEMBER'::text, v_inv.id, v_inv.tenant_id, v_tenant.name, v_tenant.slug, v_existing_membership.id, '[]'::jsonb;
    RETURN;
  END IF;

  -- Ensure requested roles exist in scope and NEVER grant organization_owner via invitation.
  SELECT COUNT(*)
  INTO v_invalid_role_count
  FROM public.organization_invitation_roles ir
  LEFT JOIN public.roles r ON r.id = ir.role_id
  WHERE ir.invitation_id = v_inv.id
    AND ir.tenant_id = v_inv.tenant_id
    AND (
      r.id IS NULL
      OR r.slug = 'organization_owner'
      OR (r.is_system_role = false AND r.tenant_id <> v_inv.tenant_id)
    );

  IF v_invalid_role_count > 0 THEN
    RETURN QUERY SELECT 'INVALID_ROLES'::text, v_inv.id, v_inv.tenant_id, v_tenant.name, v_tenant.slug, NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'slug', r.slug,
        'name', r.name,
        'scope', r.scope
      )
      ORDER BY r.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_roles_json
  FROM public.organization_invitation_roles ir
  INNER JOIN public.roles r ON r.id = ir.role_id
  WHERE ir.invitation_id = v_inv.id AND ir.tenant_id = v_inv.tenant_id;

  IF jsonb_array_length(v_roles_json) = 0 THEN
    RETURN QUERY SELECT 'INVALID_ROLES'::text, v_inv.id, v_inv.tenant_id, v_tenant.name, v_tenant.slug, NULL::uuid, '[]'::jsonb;
    RETURN;
  END IF;

  INSERT INTO public.tenant_memberships (
    id,
    tenant_id,
    user_id,
    status,
    joined_at,
    created_at,
    updated_at
  ) VALUES (
    p_new_membership_id,
    v_inv.tenant_id,
    p_user_id,
    'ACTIVE'::"MembershipStatus",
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
  )
  SELECT
    md5(p_new_membership_id::text || ':' || ir.role_id::text)::uuid,
    v_inv.tenant_id,
    p_new_membership_id,
    ir.role_id,
    v_inv.invited_by_user_id,
    v_now,
    v_now
  FROM public.organization_invitation_roles ir
  WHERE ir.invitation_id = v_inv.id AND ir.tenant_id = v_inv.tenant_id;

  UPDATE public.organization_invitations
  SET status = 'ACCEPTED'::"InvitationStatus",
      accepted_at = v_now,
      accepted_by_user_id = p_user_id,
      accepted_membership_id = p_new_membership_id,
      updated_at = v_now
  WHERE id = v_inv.id;

  RETURN QUERY
  SELECT
    'ACCEPTED'::text,
    v_inv.id,
    v_inv.tenant_id,
    v_tenant.name,
    v_tenant.slug,
    p_new_membership_id,
    v_roles_json;
END;
$$;

-- Atomic SECURITY DEFINER membership lifecycle transition preserving last-owner & hierarchy invariants
CREATE OR REPLACE FUNCTION public.dcam_admin_update_membership_status(
  p_target_membership_id UUID,
  p_next_status "MembershipStatus",
  p_reason VARCHAR(500)
)
RETURNS TABLE (
  outcome TEXT,
  membership_id UUID,
  target_user_id UUID,
  previous_status "MembershipStatus",
  next_status "MembershipStatus"
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
DECLARE
  v_now TIMESTAMPTZ(6) := NOW();
  v_caller_user_id UUID := public.dcam_current_setting_uuid('app.current_user_id');
  v_tenant_id UUID := public.dcam_current_setting_uuid('app.current_tenant_id');
  v_target RECORD;
  v_tenant RECORD;
  v_target_is_owner BOOLEAN := false;
  v_active_owner_count INTEGER := 0;
BEGIN
  IF v_caller_user_id IS NULL OR v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Tenant and user context required' USING ERRCODE = '42501';
  END IF;

  SELECT t.id, t.owner_membership_id
  INTO v_tenant
  FROM public.tenants t
  WHERE t.id = v_tenant_id
  FOR UPDATE;

  SELECT tm.id, tm.user_id, tm.tenant_id, tm.status
  INTO v_target
  FROM public.tenant_memberships tm
  WHERE tm.id = p_target_membership_id AND tm.tenant_id = v_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'NOT_FOUND'::text, NULL::uuid, NULL::uuid, NULL::"MembershipStatus", NULL::"MembershipStatus";
    RETURN;
  END IF;

  IF p_next_status = 'INVITED'::"MembershipStatus" THEN
    RETURN QUERY SELECT 'INVALID_TRANSITION'::text, v_target.id, v_target.user_id, v_target.status, p_next_status;
    RETURN;
  END IF;

  IF v_target.status = 'REVOKED'::"MembershipStatus" AND p_next_status = 'SUSPENDED'::"MembershipStatus" THEN
    RETURN QUERY SELECT 'INVALID_TRANSITION'::text, v_target.id, v_target.user_id, v_target.status, p_next_status;
    RETURN;
  END IF;

  v_target_is_owner := (v_tenant.owner_membership_id = v_target.id) OR EXISTS (
    SELECT 1
    FROM public.membership_roles mr
    INNER JOIN public.roles r ON r.id = mr.role_id
    WHERE mr.membership_id = v_target.id AND mr.tenant_id = v_tenant_id AND r.slug = 'organization_owner'
  );

  IF v_target_is_owner AND p_next_status IN ('SUSPENDED'::"MembershipStatus", 'REVOKED'::"MembershipStatus") THEN
    SELECT COUNT(DISTINCT tm2.id)
    INTO v_active_owner_count
    FROM public.tenant_memberships tm2
    LEFT JOIN public.membership_roles mr2 ON mr2.membership_id = tm2.id AND mr2.tenant_id = tm2.tenant_id
    LEFT JOIN public.roles r2 ON r2.id = mr2.role_id
    WHERE tm2.tenant_id = v_tenant_id
      AND tm2.status = 'ACTIVE'::"MembershipStatus"
      AND (v_tenant.owner_membership_id = tm2.id OR r2.slug = 'organization_owner');

    IF v_tenant.owner_membership_id = v_target.id OR v_active_owner_count <= 1 THEN
      RETURN QUERY SELECT 'LAST_OWNER_PROTECTED'::text, v_target.id, v_target.user_id, v_target.status, p_next_status;
      RETURN;
    END IF;
  END IF;

  UPDATE public.tenant_memberships
  SET status = p_next_status,
      joined_at = CASE WHEN p_next_status = 'ACTIVE'::"MembershipStatus" AND joined_at IS NULL THEN v_now ELSE joined_at END,
      updated_at = v_now
  WHERE id = v_target.id AND tenant_id = v_tenant_id;

  -- Immediately clear suspended/revoked member active tenant focus from active auth sessions
  IF p_next_status IN ('SUSPENDED'::"MembershipStatus", 'REVOKED'::"MembershipStatus") THEN
    UPDATE public.auth_sessions
    SET active_tenant_id = NULL
    WHERE user_id = v_target.user_id
      AND active_tenant_id = v_tenant_id
      AND revoked_at IS NULL;
  END IF;

  RETURN QUERY SELECT 'UPDATED'::text, v_target.id, v_target.user_id, v_target.status, p_next_status;
END;
$$;

-- Least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "organization_invitations",
      "organization_invitation_roles"
    TO dcam_app;
    -- Append-only audit trail: SELECT and INSERT only (UPDATE/DELETE intentionally denied)
    GRANT SELECT, INSERT ON TABLE "organization_audit_events" TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_list_organization_members(
      TEXT, "MembershipStatus", UUID, TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER
    ) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_get_organization_member_detail(UUID) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_find_member_by_email_in_active_tenant(TEXT) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_list_pending_invitations_for_authenticated_user() TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_accept_organization_invitation(CHAR, UUID, UUID) TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_admin_update_membership_status(UUID, "MembershipStatus", VARCHAR) TO dcam_app;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;
    END IF;
  END IF;
END
$$;
