-- DCAM Enterprise Authentication, Sessions & Tenant-Scoped RBAC Foundation
-- Generated from Prisma schema diff + PostgreSQL constraints, RBAC catalog seed, and RLS policies.

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('SYSTEM', 'TENANT');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "is_platform_admin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "last_login_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "user_credentials" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "password_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "active_tenant_id" UUID,
    "refresh_token_family_id" UUID NOT NULL,
    "csrf_token_hash" CHAR(64),
    "user_agent_summary" VARCHAR(256),
    "ip_address_hash" CHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_reason" VARCHAR(100),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "token_family_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "replaced_by_token_id" UUID,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "scope" "RoleScope" NOT NULL DEFAULT 'TENANT',
    "is_system_role" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "permission_key" VARCHAR(120) NOT NULL,
    "module" VARCHAR(60) NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "tenant_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_roles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "membership_roles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_user_credentials_user_id" ON "user_credentials"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_auth_sessions_token_family" ON "auth_sessions"("refresh_token_family_id");

-- CreateIndex
CREATE INDEX "idx_auth_sessions_user_status" ON "auth_sessions"("user_id", "status");

-- CreateIndex
CREATE INDEX "idx_auth_sessions_expires_at" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "idx_auth_sessions_active_tenant" ON "auth_sessions"("active_tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_refresh_tokens_token_hash" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_session_revoked" ON "refresh_tokens"("session_id", "revoked_at");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_family_consumed" ON "refresh_tokens"("token_family_id", "consumed_at");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_expires_at" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_password_reset_tokens_hash" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "idx_password_reset_tokens_user_expires" ON "password_reset_tokens"("user_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_email_verification_tokens_hash" ON "email_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "idx_email_verification_tokens_user_expires" ON "email_verification_tokens"("user_id", "expires_at");

-- CreateIndex
CREATE INDEX "idx_roles_scope_system" ON "roles"("scope", "is_system_role");

-- CreateIndex
CREATE INDEX "idx_roles_tenant_id" ON "roles"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_roles_tenant_slug" ON "roles"("tenant_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "uq_permissions_key" ON "permissions"("permission_key");

-- CreateIndex
CREATE INDEX "idx_permissions_module" ON "permissions"("module");

-- CreateIndex
CREATE INDEX "idx_role_permissions_tenant_role" ON "role_permissions"("tenant_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_role_permissions_role_perm" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE INDEX "idx_membership_roles_tenant_membership" ON "membership_roles"("tenant_id", "membership_id");

-- CreateIndex
CREATE INDEX "idx_membership_roles_tenant_role" ON "membership_roles"("tenant_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_membership_roles_membership_role" ON "membership_roles"("membership_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tenant_memberships_id_tenant" ON "tenant_memberships"("id", "tenant_id");

-- AddForeignKey
ALTER TABLE "user_credentials" ADD CONSTRAINT "user_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_active_tenant_id_fkey" FOREIGN KEY ("active_tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "auth_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_membership_id_tenant_id_fkey" FOREIGN KEY ("membership_id", "tenant_id") REFERENCES "tenant_memberships"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_roles" ADD CONSTRAINT "membership_roles_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Database-Level Integrity Constraints & Partial Indexes for Auth & RBAC
CREATE UNIQUE INDEX "uq_roles_system_slug" ON "roles"("slug") WHERE "tenant_id" IS NULL;

ALTER TABLE "roles"
  ADD CONSTRAINT "chk_roles_scope_tenant_consistency"
  CHECK (
    ("is_system_role" = true AND "tenant_id" IS NULL AND "scope" = 'SYSTEM')
    OR ("is_system_role" = false AND "tenant_id" IS NOT NULL AND "scope" = 'TENANT')
  ),
  ADD CONSTRAINT "chk_roles_slug_format"
  CHECK ("slug" = LOWER(BTRIM("slug")) AND "slug" ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  ADD CONSTRAINT "chk_roles_name_nonempty"
  CHECK (CHAR_LENGTH(BTRIM("name")) > 0);

ALTER TABLE "permissions"
  ADD CONSTRAINT "chk_permissions_key_nonempty"
  CHECK (CHAR_LENGTH(BTRIM("permission_key")) > 2);

-- Deterministic RBAC Permission Catalog Seed (matches @dcam/contracts DCAM_PERMISSION_CATALOG)
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('5d9cf291-b898-4923-8a97-f293f6dbe2ca', 'dashboard:read', 'dashboard', 'read', 'View executive dashboard metrics and capacity summaries', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('65b9e64a-53a2-4b11-8ee2-2cb05290c6bc', 'dashboard:manage', 'dashboard', 'manage', 'Configure executive dashboard widgets and preferences', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('fc843225-00ba-4384-8d6e-7b62313abef9', 'organization:read', 'organization', 'read', 'View organization profile and tenant settings', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('b589ee59-5076-49fb-8cc1-036f5b7bbe8d', 'organization:update', 'organization', 'update', 'Update organization metadata and operational policies', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('8391f6e5-3c2a-4530-8adf-5ee89086d0d7', 'organization:settings:manage', 'organization', 'settings:manage', 'Manage organization security, naming, and retention settings', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('5a2673a9-bc2b-43f0-8f8a-36de79dc9b5c', 'users:read', 'users', 'read', 'List and inspect organization members', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('ca785fb8-232d-4198-8acd-05837edc021e', 'users:create', 'users', 'create', 'Invite or provision organization members', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('7ff6d258-6515-409b-80bd-c33b2f1ba18b', 'users:update', 'users', 'update', 'Update organization member status or attributes', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('e7c2a947-20e9-44e8-8692-35378106832f', 'users:disable', 'users', 'disable', 'Suspend or revoke organization memberships', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('081ba8f8-75b0-4a8c-873b-12b06b221d23', 'roles:read', 'roles', 'read', 'Inspect system and custom tenant RBAC roles', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('09013886-39c2-4332-81eb-961296f00b0d', 'roles:create', 'roles', 'create', 'Create custom tenant-scoped RBAC roles', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('d6fcf6ba-e166-4e41-8f01-cc0c581b1f75', 'roles:update', 'roles', 'update', 'Modify custom tenant-scoped RBAC roles', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('6758cc0f-be46-47de-8301-a83d8718663b', 'roles:delete', 'roles', 'delete', 'Delete unused custom tenant-scoped RBAC roles', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('4823bb44-cde0-4e3a-8108-f4a0d04b8749', 'roles:assign', 'roles', 'assign', 'Assign tenant-scoped roles to organization memberships', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('87f3a41a-22b2-4596-885f-56b5463da9ee', 'sites:read', 'sites', 'read', 'View data center sites, halls, cages, and rows', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('0a21be01-82d7-466d-85b4-3cbbe0d77055', 'sites:create', 'sites', 'create', 'Create data center sites, halls, and cages', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('27a1c762-f81c-40df-80c0-6a6c3869f9bc', 'sites:update', 'sites', 'update', 'Modify data center sites and facility metadata', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('01cc6d7f-bf84-418c-8f6f-1fd940a7b2cd', 'sites:delete', 'sites', 'delete', 'Decommission or archive data center sites', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('07264202-7fc0-4f1d-8d71-256c98b2400d', 'floor_plans:read', 'floor_plans', 'read', 'View 2D data hall floor plans and layouts', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('829305d1-5a48-4920-889a-01223db346a1', 'floor_plans:create', 'floor_plans', 'create', 'Create floor plans and placed facility items', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('0d785436-9f78-4e2e-8c5d-e2d5839a3a44', 'floor_plans:update', 'floor_plans', 'update', 'Edit floor plan geometry and item positions', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('973eeecc-ea36-479a-89d9-079100bccb6f', 'floor_plans:delete', 'floor_plans', 'delete', 'Archive or remove floor plans', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('03339c57-041f-4f82-8b12-127ecaf3da11', 'racks:read', 'racks', 'read', 'View racks, front/rear elevations, and occupancy snapshots', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('73d82727-c9e8-4fe7-82da-ca06af56f373', 'racks:create', 'racks', 'create', 'Provision physical racks and power/weight limits', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('aa0e0a85-ea3e-4edf-813e-652c7f88e090', 'racks:update', 'racks', 'update', 'Update rack configuration and capacity metadata', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('295c5cff-3835-43e3-823e-df7505a1cdb5', 'racks:delete', 'racks', 'delete', 'Decommission racks', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('103319c2-e5a4-47cf-8ad5-8633e599dde4', 'racks:place', 'racks', 'place', 'Mount, reserve, or reposition equipment inside racks', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('24896c63-c0c6-436b-8d60-600b6a213579', 'assets:read', 'assets', 'read', 'View serialized IT and facility assets', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('f7a8a7f7-45ad-408c-810b-af01ca29bcd8', 'assets:create', 'assets', 'create', 'Register new physical assets and device models', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('67f59054-d6f4-42de-8f22-deca29505c11', 'assets:update', 'assets', 'update', 'Update asset attributes and lifecycle state', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('aced79ea-d6b1-4d66-8c66-a31bc64081a5', 'assets:delete', 'assets', 'delete', 'Decommission or dispose assets', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('174a35c9-805d-4538-8c89-9b2da79ef2f8', 'assets:move', 'assets', 'move', 'Relocate assets across racks, rooms, or sites', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('f227083c-88cf-4f2c-8e45-8cbb08544113', 'components:read', 'components', 'read', 'View sub-asset BOM components (CPU, RAM, NIC, drives)', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('379895a3-ef0e-404d-8256-36cef232047e', 'components:create', 'components', 'create', 'Add hardware components to assets', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('cc16eb21-0a42-46ca-896d-785f391a277f', 'components:update', 'components', 'update', 'Modify component slots or serials', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('924ed95e-4b16-4752-8b20-9a8d4d98e1ce', 'components:delete', 'components', 'delete', 'Remove hardware components from assets', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('19eceb04-6ebb-4f0d-897a-1b7d07572017', 'clients:read', 'clients', 'read', 'View colocation clients and asset ownership records', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('d4e964ab-bb85-41c3-84b6-7270f67d4add', 'clients:create', 'clients', 'create', 'Create colocation/MSP client accounts', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('a4c272a1-5878-4388-8c19-5a50dbc9cc92', 'clients:update', 'clients', 'update', 'Update client profiles and contracts', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('21d070f5-2220-4d1e-877e-51db8e8dc651', 'clients:delete', 'clients', 'delete', 'Archive client accounts', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('616a80e8-9622-43ed-8f29-811a29343fde', 'power:read', 'power', 'read', 'View power feeds, UPS, PDUs, circuits, and telemetry', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('44e89a89-2008-4aa5-8f87-0feb65a52731', 'power:create', 'power', 'create', 'Create power feeds, PDUs, and power links', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('f0b83485-baf5-427a-80f3-aa7eec94bf7f', 'power:update', 'power', 'update', 'Update power topology and circuit allocations', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('2b217ae0-2761-4f8b-8adf-4a94957d6e80', 'power:delete', 'power', 'delete', 'Remove power links or decommission PDUs', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('380493d0-7bdd-4a5c-85fd-69163bfe697a', 'network:read', 'network', 'read', 'View ports, cables, patch traces, VLANs, and IPAM', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('b0354f0a-caa3-400c-8061-e06f1d829346', 'network:create', 'network', 'create', 'Create cables, ports, VLANs, and IP allocations', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('4c2924e7-0633-4053-812c-72550a5d397e', 'network:update', 'network', 'update', 'Modify patch terminations and IP assignments', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('4da204c7-0685-4201-81da-33db50a6b921', 'network:delete', 'network', 'delete', 'Disconnect cables or release IP allocations', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('88a3b90d-bd43-4fe8-8a2f-0640a37c0038', 'lifecycle:read', 'lifecycle', 'read', 'View warranties, AMCs, and EOS/EOL advisories', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('1e7cc67e-6ed2-4db3-84e9-dee93ebc163c', 'lifecycle:create', 'lifecycle', 'create', 'Create support contracts and warranty records', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('80ec083f-e0a6-4fa1-8f79-b96435450fa3', 'lifecycle:update', 'lifecycle', 'update', 'Update support renewals and lifecycle notices', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('4b0db1e5-0d0d-4558-856d-a8b80db6906a', 'labels:read', 'labels', 'read', 'View QR/barcode asset tags and scan history', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('a7f95738-1d29-404f-85b5-82d8f097a373', 'labels:generate', 'labels', 'generate', 'Generate printable QR/barcode labels', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('5d969e38-cb9f-4e06-8710-0faed3a4c7a7', 'labels:scan', 'labels', 'scan', 'Record mobile field verification scans', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('0e8c0888-d5a2-4617-8415-599b8804be16', 'maintenance:read', 'maintenance', 'read', 'View preventive maintenance plans and work orders', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('367a263c-18cb-4814-8fc3-1486482b9f95', 'maintenance:create', 'maintenance', 'create', 'Create work orders and maintenance tasks', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('e8e8e093-00af-4e22-8dfe-60e019574738', 'maintenance:update', 'maintenance', 'update', 'Execute work order checklists and log technician notes', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('687bcddc-5a44-4939-8178-20ff4a056d29', 'maintenance:approve', 'maintenance', 'approve', 'Approve maintenance completion and sign-off', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('4e0abf46-37ce-4900-8e3b-ac4aedf797cf', 'incidents:read', 'incidents', 'read', 'View operational incidents and root-cause records', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('c95fff3c-36fa-4669-8e08-6667b07a485b', 'incidents:create', 'incidents', 'create', 'Open operational incidents', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('275a40a7-6afe-4f8e-8e0c-0811242bf467', 'incidents:manage', 'incidents', 'manage', 'Triage, assign, escalate, and resolve incidents', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('94228a7b-a44f-431b-8f83-42132dc68da1', 'changes:read', 'changes', 'read', 'View change requests (RFCs) and dependency impact graphs', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('4d95e021-0b1e-485b-8f7d-0406dd9b2e19', 'changes:create', 'changes', 'create', 'Submit change requests (RFCs)', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('d33c1fd8-1f11-42e3-86ce-1d590694fb28', 'changes:approve', 'changes', 'approve', 'Approve or reject CAB change requests', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('9af0330f-d540-4259-8305-fa397425b40a', 'portal:read', 'portal', 'read', 'View scoped colocation client portal resources', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('bb2125b7-1f5d-47c9-88c9-93580fb2b03e', 'portal:tickets:create', 'portal', 'tickets:create', 'Submit remote-hands or support tickets from client portal', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('5c879f68-4f1b-41d6-8a96-bab055d41991', 'procurement:read', 'procurement', 'read', 'View vendors, purchase orders, and goods receipts', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('80a009c7-5232-45de-854d-02d4de1988d0', 'procurement:create', 'procurement', 'create', 'Create purchase orders and receive goods', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('3b240975-b9a7-4b25-823b-8f52880a813c', 'procurement:approve', 'procurement', 'approve', 'Approve purchase orders and vendor onboarding', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('0323fe54-f8e6-432b-8480-cc0732475914', 'spares:read', 'spares', 'read', 'View spare parts stock and warehouse levels', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('45948301-34c8-42f0-82d7-2b417b148007', 'spares:manage', 'spares', 'manage', 'Issue, replenish, or transfer spare parts and RMAs', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('bbc1b9eb-a12b-49d5-8376-72ebde1bbf9e', 'itad:read', 'itad', 'read', 'View ITAD disposal batches and wipe certificates', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('e72939fa-fb9a-4194-8642-6a8a193cb8a9', 'itad:approve', 'itad', 'approve', 'Approve certified IT asset disposition', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('9d0a88de-deaa-4176-8e0d-b2538149300f', 'billing:read', 'billing', 'read', 'View commercial rate cards, usage meters, and invoices', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('c37093b5-8f4a-4d6f-83da-ec98937172fd', 'billing:manage', 'billing', 'manage', 'Manage commercial pricing schedules and issue invoices', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('b02c5dbe-0615-4bcc-8edd-d251b0e9eb32', 'AI:read', 'AI', 'read', 'View AI extraction jobs and staged review proposals', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('a5466843-c1d0-452b-8897-a1b5cd889a6d', 'AI:execute', 'AI', 'execute', 'Trigger AI document and rack vision analysis jobs', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('8aa44637-215e-450f-8714-53514cb25b25', 'AI:approve', 'AI', 'approve', 'Approve or reject AI review proposals into inventory', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('e55f792f-88c9-422d-8953-ed2f2305efca', 'reports:read', 'reports', 'read', 'View operational, capacity, and compliance reports', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('1d48ee8f-1840-403d-8583-09a8389ea3cd', 'reports:export', 'reports', 'export', 'Export CSV, XLSX, and PDF reports', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('60a44ebe-8521-47ab-872e-6bccf63106a1', 'audit:read', 'audit', 'read', 'Inspect immutable security and operational audit logs', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('8019f6e6-03da-4828-89ed-0c72cfee7101', 'compliance:manage', 'compliance', 'manage', 'Manage compliance frameworks and access reviews', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('f478027b-8cdd-43c0-8eaa-833095c25e2e', 'subscription:read', 'subscription', 'read', 'View organization SaaS plan and quota consumption', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('9af6ad3d-8f0f-42cf-806f-a634abbec9a2', 'subscription:manage', 'subscription', 'manage', 'Manage tenant subscription tier and billing profile', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('3212ff9a-f657-46c4-8aaf-b2e884739bdb', 'integrations:read', 'integrations', 'read', 'View webhooks, ITSM connectors, and automation rules', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('73bea644-c600-4ead-88fa-f2e89abf1939', 'integrations:manage', 'integrations', 'manage', 'Configure webhooks, external connectors, and automation rules', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('a13b996b-3bb6-4dde-82fb-436da912a0be', 'digital_twin:read', 'digital_twin', 'read', 'View thermal zones, PUE analytics, and stranded capacity', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at") VALUES ('557e8ff0-0c0e-4e6e-8e79-f4bbbf8be38f', 'digital_twin:simulate', 'digital_twin', 'simulate', 'Run what-if capacity and failure-domain simulations', CURRENT_TIMESTAMP) ON CONFLICT ("permission_key") DO NOTHING;

-- Deterministic 11 System Tenant Role Templates (matches @dcam/contracts SYSTEM_ROLE_TEMPLATES)
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('1853c95d-70c2-4105-82ca-22243d3e484d', NULL, 'organization_owner', 'Organization Owner', 'Full tenant control across all DCAM organization, facility, commercial, and security capabilities.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('31e109f7-2abc-4078-8628-4dd05cfdb0d8', '1853c95d-70c2-4105-82ca-22243d3e484d', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bc3b8494-7cb3-432e-8ebc-43d71ccd59b5', '1853c95d-70c2-4105-82ca-22243d3e484d', '65b9e64a-53a2-4b11-8ee2-2cb05290c6bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3cad82a8-0778-4596-8b55-5a831237314d', '1853c95d-70c2-4105-82ca-22243d3e484d', 'fc843225-00ba-4384-8d6e-7b62313abef9', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('920fa053-7c65-442a-8b57-0201716bd064', '1853c95d-70c2-4105-82ca-22243d3e484d', 'b589ee59-5076-49fb-8cc1-036f5b7bbe8d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5a5ef077-bb15-4fb1-8522-67a87a265be1', '1853c95d-70c2-4105-82ca-22243d3e484d', '8391f6e5-3c2a-4530-8adf-5ee89086d0d7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bd3f2ed2-1c0f-471e-8926-ec13419310b9', '1853c95d-70c2-4105-82ca-22243d3e484d', '5a2673a9-bc2b-43f0-8f8a-36de79dc9b5c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1d166512-a553-4cd7-8614-70d96f5aec71', '1853c95d-70c2-4105-82ca-22243d3e484d', 'ca785fb8-232d-4198-8acd-05837edc021e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1117ca4e-0ab6-4507-8dcf-a6123698cf39', '1853c95d-70c2-4105-82ca-22243d3e484d', '7ff6d258-6515-409b-80bd-c33b2f1ba18b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0cf76934-011b-4681-8139-b5400c4a9e65', '1853c95d-70c2-4105-82ca-22243d3e484d', 'e7c2a947-20e9-44e8-8692-35378106832f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('cc567220-4a93-4702-886f-ab9be9915e33', '1853c95d-70c2-4105-82ca-22243d3e484d', '081ba8f8-75b0-4a8c-873b-12b06b221d23', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('67e3636e-adca-4107-8d2d-73d2e373c137', '1853c95d-70c2-4105-82ca-22243d3e484d', '09013886-39c2-4332-81eb-961296f00b0d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d70a81b4-862d-48f9-8d36-e9503f4cf201', '1853c95d-70c2-4105-82ca-22243d3e484d', 'd6fcf6ba-e166-4e41-8f01-cc0c581b1f75', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ce69a13d-7fa7-4750-8564-60c76821d00b', '1853c95d-70c2-4105-82ca-22243d3e484d', '6758cc0f-be46-47de-8301-a83d8718663b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('83e5df82-cd9f-40d2-882f-bc308ef275ca', '1853c95d-70c2-4105-82ca-22243d3e484d', '4823bb44-cde0-4e3a-8108-f4a0d04b8749', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0e183c9d-3878-43bd-8d91-fa071dfd813b', '1853c95d-70c2-4105-82ca-22243d3e484d', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('837bc716-7288-4e9c-844a-1b5df6d934cd', '1853c95d-70c2-4105-82ca-22243d3e484d', '0a21be01-82d7-466d-85b4-3cbbe0d77055', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('558ce417-62c8-4cb9-81d3-fab134c40c7c', '1853c95d-70c2-4105-82ca-22243d3e484d', '27a1c762-f81c-40df-80c0-6a6c3869f9bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e203c83e-c2b3-4310-84a1-74dc67e22c8d', '1853c95d-70c2-4105-82ca-22243d3e484d', '01cc6d7f-bf84-418c-8f6f-1fd940a7b2cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ca4be9da-1678-4239-8559-26d3146efb37', '1853c95d-70c2-4105-82ca-22243d3e484d', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('891475e2-5837-43b1-81aa-18dc0f30a45f', '1853c95d-70c2-4105-82ca-22243d3e484d', '829305d1-5a48-4920-889a-01223db346a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a32b3317-5937-4648-8b9f-50c6caeb44b8', '1853c95d-70c2-4105-82ca-22243d3e484d', '0d785436-9f78-4e2e-8c5d-e2d5839a3a44', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('07d12760-acc7-4490-8a46-d02469577764', '1853c95d-70c2-4105-82ca-22243d3e484d', '973eeecc-ea36-479a-89d9-079100bccb6f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ec88fbc6-2f2b-4124-8040-fda652d56a85', '1853c95d-70c2-4105-82ca-22243d3e484d', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ded5706d-4c40-49d8-8ceb-41b7d2c58ed7', '1853c95d-70c2-4105-82ca-22243d3e484d', '73d82727-c9e8-4fe7-82da-ca06af56f373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7231c59d-192b-4c0f-8b1b-29cd51cf5268', '1853c95d-70c2-4105-82ca-22243d3e484d', 'aa0e0a85-ea3e-4edf-813e-652c7f88e090', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3a42a6dc-ad7b-4e54-8b48-237b6e65fcf0', '1853c95d-70c2-4105-82ca-22243d3e484d', '295c5cff-3835-43e3-823e-df7505a1cdb5', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0c3ff0c8-4938-42e9-8534-db4fbe038f9e', '1853c95d-70c2-4105-82ca-22243d3e484d', '103319c2-e5a4-47cf-8ad5-8633e599dde4', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c14ec130-6579-4012-8fdd-4e5374cf8e75', '1853c95d-70c2-4105-82ca-22243d3e484d', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('da051973-a1ac-480a-8c25-50b040811ff4', '1853c95d-70c2-4105-82ca-22243d3e484d', 'f7a8a7f7-45ad-408c-810b-af01ca29bcd8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f16fa07b-a393-4e19-8b2c-58f21d364270', '1853c95d-70c2-4105-82ca-22243d3e484d', '67f59054-d6f4-42de-8f22-deca29505c11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6e466089-aa4a-41f1-86ee-b14556f94a20', '1853c95d-70c2-4105-82ca-22243d3e484d', 'aced79ea-d6b1-4d66-8c66-a31bc64081a5', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9208aefc-c965-4058-8266-7d4a21cea36a', '1853c95d-70c2-4105-82ca-22243d3e484d', '174a35c9-805d-4538-8c89-9b2da79ef2f8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ec1dcf91-839c-485a-8948-1962035c55b7', '1853c95d-70c2-4105-82ca-22243d3e484d', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('76349e1d-ae55-4c09-841c-661bf7f8b448', '1853c95d-70c2-4105-82ca-22243d3e484d', '379895a3-ef0e-404d-8256-36cef232047e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('28a16958-dde4-46eb-8290-b8ab500d79a4', '1853c95d-70c2-4105-82ca-22243d3e484d', 'cc16eb21-0a42-46ca-896d-785f391a277f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('346323a6-f941-4802-8f32-96b73ca405a1', '1853c95d-70c2-4105-82ca-22243d3e484d', '924ed95e-4b16-4752-8b20-9a8d4d98e1ce', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1d2b8c13-3205-46eb-81e3-b6bba3d4bf03', '1853c95d-70c2-4105-82ca-22243d3e484d', '19eceb04-6ebb-4f0d-897a-1b7d07572017', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a7c13d86-5371-468d-86e1-8c14590067d8', '1853c95d-70c2-4105-82ca-22243d3e484d', 'd4e964ab-bb85-41c3-84b6-7270f67d4add', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2cb40161-ace1-4554-800f-ed370a6a400e', '1853c95d-70c2-4105-82ca-22243d3e484d', 'a4c272a1-5878-4388-8c19-5a50dbc9cc92', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('10dd7329-f5a7-4edb-8e05-395b78697e3d', '1853c95d-70c2-4105-82ca-22243d3e484d', '21d070f5-2220-4d1e-877e-51db8e8dc651', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6ca6a305-4fec-41fa-8efe-433455b88e49', '1853c95d-70c2-4105-82ca-22243d3e484d', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6d7deb81-da7f-425f-8d69-462cb2a3e8d6', '1853c95d-70c2-4105-82ca-22243d3e484d', '44e89a89-2008-4aa5-8f87-0feb65a52731', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1b5b067d-6003-4eba-8db0-2a4e10a3d635', '1853c95d-70c2-4105-82ca-22243d3e484d', 'f0b83485-baf5-427a-80f3-aa7eec94bf7f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b7b48987-d9af-44c0-89b8-70b9459d7577', '1853c95d-70c2-4105-82ca-22243d3e484d', '2b217ae0-2761-4f8b-8adf-4a94957d6e80', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7df9262c-11eb-4492-8131-635010919a02', '1853c95d-70c2-4105-82ca-22243d3e484d', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3120cb31-4f03-48af-818e-e7cab50c08e1', '1853c95d-70c2-4105-82ca-22243d3e484d', 'b0354f0a-caa3-400c-8061-e06f1d829346', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f3049b23-a446-4dda-8d26-8e12919093e6', '1853c95d-70c2-4105-82ca-22243d3e484d', '4c2924e7-0633-4053-812c-72550a5d397e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('78d9c625-b810-4782-84a3-1f49729082d1', '1853c95d-70c2-4105-82ca-22243d3e484d', '4da204c7-0685-4201-81da-33db50a6b921', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4c6a083e-1a2d-47cf-8e94-ef57accfabc9', '1853c95d-70c2-4105-82ca-22243d3e484d', '88a3b90d-bd43-4fe8-8a2f-0640a37c0038', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('76b31a4e-1626-4277-8367-53b1a463fdce', '1853c95d-70c2-4105-82ca-22243d3e484d', '1e7cc67e-6ed2-4db3-84e9-dee93ebc163c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1d993804-252a-4e2b-8e28-b131755758b0', '1853c95d-70c2-4105-82ca-22243d3e484d', '80ec083f-e0a6-4fa1-8f79-b96435450fa3', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('70a301a6-2da7-4880-8af6-e7ee72cb8262', '1853c95d-70c2-4105-82ca-22243d3e484d', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ad5566c2-acd1-47c5-813a-378368dd73b8', '1853c95d-70c2-4105-82ca-22243d3e484d', 'a7f95738-1d29-404f-85b5-82d8f097a373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7b4a0b46-ae01-48e3-8ece-3bdd71b06df5', '1853c95d-70c2-4105-82ca-22243d3e484d', '5d969e38-cb9f-4e06-8710-0faed3a4c7a7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d91e51f1-86fb-4473-8f24-456308124d91', '1853c95d-70c2-4105-82ca-22243d3e484d', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8f97f0ca-9af4-4f5b-8a3a-afc4636d84de', '1853c95d-70c2-4105-82ca-22243d3e484d', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6b30775a-8903-4bbf-8908-b1984c0b4a5c', '1853c95d-70c2-4105-82ca-22243d3e484d', 'e8e8e093-00af-4e22-8dfe-60e019574738', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7e3b892f-2bb6-4d15-839c-4188ed76b2cc', '1853c95d-70c2-4105-82ca-22243d3e484d', '687bcddc-5a44-4939-8178-20ff4a056d29', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('fad180c1-05e0-46e5-89f7-1c751e55fc0c', '1853c95d-70c2-4105-82ca-22243d3e484d', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1133e2e5-ee21-4e1a-8656-fa5747793da6', '1853c95d-70c2-4105-82ca-22243d3e484d', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4baa6854-a8dc-465d-8923-71bf5467bfd9', '1853c95d-70c2-4105-82ca-22243d3e484d', '275a40a7-6afe-4f8e-8e0c-0811242bf467', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b73ebc24-ef9f-4676-89dd-99d8cfad1272', '1853c95d-70c2-4105-82ca-22243d3e484d', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2c16ce10-6768-4ec4-8582-7cc1ce9a8ff2', '1853c95d-70c2-4105-82ca-22243d3e484d', '4d95e021-0b1e-485b-8f7d-0406dd9b2e19', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('37e117f2-8d0b-41aa-87b1-537fae381cf4', '1853c95d-70c2-4105-82ca-22243d3e484d', 'd33c1fd8-1f11-42e3-86ce-1d590694fb28', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2c3bbc07-f092-46e8-87f5-4944397c8ed9', '1853c95d-70c2-4105-82ca-22243d3e484d', '9af0330f-d540-4259-8305-fa397425b40a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d6c912da-a094-4e04-8d5c-5f17e35e44aa', '1853c95d-70c2-4105-82ca-22243d3e484d', 'bb2125b7-1f5d-47c9-88c9-93580fb2b03e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ed4b1310-7f02-4cb8-8b56-9aeb555a4647', '1853c95d-70c2-4105-82ca-22243d3e484d', '5c879f68-4f1b-41d6-8a96-bab055d41991', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e0a02cc9-eddd-402f-811a-f43962e330b5', '1853c95d-70c2-4105-82ca-22243d3e484d', '80a009c7-5232-45de-854d-02d4de1988d0', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('83cfc098-d233-4e37-8706-01bf0e10c046', '1853c95d-70c2-4105-82ca-22243d3e484d', '3b240975-b9a7-4b25-823b-8f52880a813c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6608eac8-66c9-46b8-84c2-6fc0475f5d0f', '1853c95d-70c2-4105-82ca-22243d3e484d', '0323fe54-f8e6-432b-8480-cc0732475914', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('663522b7-ae57-4f2b-8e43-d60f9024f598', '1853c95d-70c2-4105-82ca-22243d3e484d', '45948301-34c8-42f0-82d7-2b417b148007', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('71a63950-d922-4496-8569-35048252e1eb', '1853c95d-70c2-4105-82ca-22243d3e484d', 'bbc1b9eb-a12b-49d5-8376-72ebde1bbf9e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('20c9324e-4d8c-4052-827f-63dea764c0b6', '1853c95d-70c2-4105-82ca-22243d3e484d', 'e72939fa-fb9a-4194-8642-6a8a193cb8a9', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5616af12-dc94-4013-8775-4a50de799e1f', '1853c95d-70c2-4105-82ca-22243d3e484d', '9d0a88de-deaa-4176-8e0d-b2538149300f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('79952b10-69de-47ed-8465-b6b1746ee908', '1853c95d-70c2-4105-82ca-22243d3e484d', 'c37093b5-8f4a-4d6f-83da-ec98937172fd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9ee710b3-c89b-4344-8265-493dfbd8555b', '1853c95d-70c2-4105-82ca-22243d3e484d', 'b02c5dbe-0615-4bcc-8edd-d251b0e9eb32', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a03833af-5bb6-4a44-8e99-277d69e3b8b2', '1853c95d-70c2-4105-82ca-22243d3e484d', 'a5466843-c1d0-452b-8897-a1b5cd889a6d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9ae9f73e-dc1e-41a1-8724-d4a21a15a2c1', '1853c95d-70c2-4105-82ca-22243d3e484d', '8aa44637-215e-450f-8714-53514cb25b25', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9ce8fe0d-b4a0-49c5-8670-b05af9b001df', '1853c95d-70c2-4105-82ca-22243d3e484d', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('53243dca-576a-48b6-8a73-ef8709df5916', '1853c95d-70c2-4105-82ca-22243d3e484d', '1d48ee8f-1840-403d-8583-09a8389ea3cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('47c41abb-7b7e-416f-8dac-f46e8120a3b2', '1853c95d-70c2-4105-82ca-22243d3e484d', '60a44ebe-8521-47ab-872e-6bccf63106a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7452649c-441f-4915-8d14-d3bc6924b5f6', '1853c95d-70c2-4105-82ca-22243d3e484d', '8019f6e6-03da-4828-89ed-0c72cfee7101', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f84dbb28-b202-4f03-8dc1-4957d643b058', '1853c95d-70c2-4105-82ca-22243d3e484d', 'f478027b-8cdd-43c0-8eaa-833095c25e2e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('96e3e0a4-419c-4475-810c-392ccf8bbf37', '1853c95d-70c2-4105-82ca-22243d3e484d', '9af6ad3d-8f0f-42cf-806f-a634abbec9a2', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f816f79d-c673-4aad-817e-9e8627aae140', '1853c95d-70c2-4105-82ca-22243d3e484d', '3212ff9a-f657-46c4-8aaf-b2e884739bdb', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('48d9843e-2c8b-41b9-8692-04cf2b506f1e', '1853c95d-70c2-4105-82ca-22243d3e484d', '73bea644-c600-4ead-88fa-f2e89abf1939', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c366dbb6-998b-4fb1-89dd-aacf44b8f769', '1853c95d-70c2-4105-82ca-22243d3e484d', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c506cda7-3f70-4bc3-8a3d-cecf67478322', '1853c95d-70c2-4105-82ca-22243d3e484d', '557e8ff0-0c0e-4e6e-8e79-f4bbbf8be38f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('8d2013a0-da89-4790-8dbb-57bd0675f744', NULL, 'organization_admin', 'Organization Administrator', 'Manages users, RBAC roles, facilities, assets, operations, integrations, and security compliance.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b3e4c253-b84f-44cf-8163-5b148ab52300', '8d2013a0-da89-4790-8dbb-57bd0675f744', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1202df67-3910-4d2b-8fad-1a92ac0dce2b', '8d2013a0-da89-4790-8dbb-57bd0675f744', '65b9e64a-53a2-4b11-8ee2-2cb05290c6bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9118bf31-295d-4c6f-8170-15f3a88cb950', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'fc843225-00ba-4384-8d6e-7b62313abef9', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bf998531-b924-4681-8db1-92d5f9448f5b', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'b589ee59-5076-49fb-8cc1-036f5b7bbe8d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5e5d6726-d48c-4e05-808b-8e2537c6e59c', '8d2013a0-da89-4790-8dbb-57bd0675f744', '8391f6e5-3c2a-4530-8adf-5ee89086d0d7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('03e01359-844a-4b2c-86fa-d903d9ba65f9', '8d2013a0-da89-4790-8dbb-57bd0675f744', '5a2673a9-bc2b-43f0-8f8a-36de79dc9b5c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('95c58ab9-4d29-4ab7-8de6-df5da849f48a', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'ca785fb8-232d-4198-8acd-05837edc021e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('047fa089-35a1-464a-8a4d-81b8d645666f', '8d2013a0-da89-4790-8dbb-57bd0675f744', '7ff6d258-6515-409b-80bd-c33b2f1ba18b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ad18e57e-1684-4941-86ec-d3291bf87bac', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'e7c2a947-20e9-44e8-8692-35378106832f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e3b33baa-ce74-4773-8203-d81f8be0487a', '8d2013a0-da89-4790-8dbb-57bd0675f744', '081ba8f8-75b0-4a8c-873b-12b06b221d23', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8ab99a33-3877-46f1-80d0-15dfe99cbd2c', '8d2013a0-da89-4790-8dbb-57bd0675f744', '09013886-39c2-4332-81eb-961296f00b0d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('00f2431b-a2f8-4e03-82d3-77643743a75a', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'd6fcf6ba-e166-4e41-8f01-cc0c581b1f75', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3acb2fd4-d3ff-4649-8cc1-7f766c200a5c', '8d2013a0-da89-4790-8dbb-57bd0675f744', '6758cc0f-be46-47de-8301-a83d8718663b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e383d09e-870a-4fb9-8199-99e782c9fcbe', '8d2013a0-da89-4790-8dbb-57bd0675f744', '4823bb44-cde0-4e3a-8108-f4a0d04b8749', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5f644722-5488-4e90-8281-b5c6c52d07ec', '8d2013a0-da89-4790-8dbb-57bd0675f744', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('75674d24-efb9-4f1c-85b0-1656cea6429e', '8d2013a0-da89-4790-8dbb-57bd0675f744', '0a21be01-82d7-466d-85b4-3cbbe0d77055', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a66e2100-4441-4451-80e6-9c40b5f092be', '8d2013a0-da89-4790-8dbb-57bd0675f744', '27a1c762-f81c-40df-80c0-6a6c3869f9bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f81bb1f2-2305-4cd1-82f6-dacc36553c05', '8d2013a0-da89-4790-8dbb-57bd0675f744', '01cc6d7f-bf84-418c-8f6f-1fd940a7b2cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('de533abc-e1b9-4c19-8e03-0beeb27767ae', '8d2013a0-da89-4790-8dbb-57bd0675f744', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e6d6d9ab-e835-473b-8df1-b55cbc5e831e', '8d2013a0-da89-4790-8dbb-57bd0675f744', '829305d1-5a48-4920-889a-01223db346a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7b159c90-a4f3-4b0f-8db3-2201fdbd533c', '8d2013a0-da89-4790-8dbb-57bd0675f744', '0d785436-9f78-4e2e-8c5d-e2d5839a3a44', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ae8bb1dd-089e-4147-8b5a-5f2f87258dee', '8d2013a0-da89-4790-8dbb-57bd0675f744', '973eeecc-ea36-479a-89d9-079100bccb6f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7a71c171-0d33-4b89-8562-81eca1f86788', '8d2013a0-da89-4790-8dbb-57bd0675f744', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('366e25c2-fae5-4788-8b59-040a518656ae', '8d2013a0-da89-4790-8dbb-57bd0675f744', '73d82727-c9e8-4fe7-82da-ca06af56f373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b8d8875a-ec61-4ed6-898f-cd920a622e1e', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'aa0e0a85-ea3e-4edf-813e-652c7f88e090', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('65d03e6c-23f5-4944-8d7f-bf84eaf8d64e', '8d2013a0-da89-4790-8dbb-57bd0675f744', '295c5cff-3835-43e3-823e-df7505a1cdb5', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('160774c0-1569-4a4d-8b04-8524d81dcf7c', '8d2013a0-da89-4790-8dbb-57bd0675f744', '103319c2-e5a4-47cf-8ad5-8633e599dde4', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7cc15e48-0121-4393-8f7b-f9fb15e23798', '8d2013a0-da89-4790-8dbb-57bd0675f744', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2a296783-1572-48b3-87ec-61fb26d50932', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'f7a8a7f7-45ad-408c-810b-af01ca29bcd8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d2a5c1de-b9c0-45a5-829c-d067f3f3d644', '8d2013a0-da89-4790-8dbb-57bd0675f744', '67f59054-d6f4-42de-8f22-deca29505c11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('07d704fe-a5e2-44f9-8db3-b8315694115f', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'aced79ea-d6b1-4d66-8c66-a31bc64081a5', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7e3a46e0-4f6c-4737-8aff-283f5fb8cd75', '8d2013a0-da89-4790-8dbb-57bd0675f744', '174a35c9-805d-4538-8c89-9b2da79ef2f8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c4bee6c9-22c5-411f-8903-6fe88c2fe693', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('960f8a73-155c-4c25-81cf-eb19d827bc87', '8d2013a0-da89-4790-8dbb-57bd0675f744', '379895a3-ef0e-404d-8256-36cef232047e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c5e058b1-9b88-4412-86af-aca49ee6b185', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'cc16eb21-0a42-46ca-896d-785f391a277f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('df137665-d542-425e-88b6-488c4a073d09', '8d2013a0-da89-4790-8dbb-57bd0675f744', '924ed95e-4b16-4752-8b20-9a8d4d98e1ce', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c1560443-66cf-425b-861a-23c1e1bbe269', '8d2013a0-da89-4790-8dbb-57bd0675f744', '19eceb04-6ebb-4f0d-897a-1b7d07572017', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ef790d29-a9b7-43a5-8e79-b49dbe0f62a3', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'd4e964ab-bb85-41c3-84b6-7270f67d4add', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0d362d3b-2f01-4139-811d-d21d823b5b31', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'a4c272a1-5878-4388-8c19-5a50dbc9cc92', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1c2c8410-d668-4216-894d-095d8ce88af2', '8d2013a0-da89-4790-8dbb-57bd0675f744', '21d070f5-2220-4d1e-877e-51db8e8dc651', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1aadc875-2bef-4410-84d2-4f5a5d46ac7a', '8d2013a0-da89-4790-8dbb-57bd0675f744', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('cfe31fb1-9577-457b-897a-a5a2361dddca', '8d2013a0-da89-4790-8dbb-57bd0675f744', '44e89a89-2008-4aa5-8f87-0feb65a52731', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('82c12ccd-f3dd-4b55-821d-b806fc626f61', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'f0b83485-baf5-427a-80f3-aa7eec94bf7f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('64d9c1f8-e598-4f40-8529-2b9b91d94283', '8d2013a0-da89-4790-8dbb-57bd0675f744', '2b217ae0-2761-4f8b-8adf-4a94957d6e80', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a56a875b-3a26-442f-83e7-a4c023ddd1d1', '8d2013a0-da89-4790-8dbb-57bd0675f744', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5c2f71d9-67b4-44ff-87ad-7dfd4e353a5c', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'b0354f0a-caa3-400c-8061-e06f1d829346', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0a98676a-aba0-457b-8162-11ebc1a42298', '8d2013a0-da89-4790-8dbb-57bd0675f744', '4c2924e7-0633-4053-812c-72550a5d397e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d31b1e56-7718-4c14-85bf-828bb24c5db9', '8d2013a0-da89-4790-8dbb-57bd0675f744', '4da204c7-0685-4201-81da-33db50a6b921', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('433c5b88-7b48-438a-8497-18cbb38cc7a9', '8d2013a0-da89-4790-8dbb-57bd0675f744', '88a3b90d-bd43-4fe8-8a2f-0640a37c0038', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('11bb5ede-fc5c-4b0d-898d-07d780d9a6e2', '8d2013a0-da89-4790-8dbb-57bd0675f744', '1e7cc67e-6ed2-4db3-84e9-dee93ebc163c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('64531237-762c-4424-80ab-32e459aded04', '8d2013a0-da89-4790-8dbb-57bd0675f744', '80ec083f-e0a6-4fa1-8f79-b96435450fa3', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('cb7dd9da-3110-447d-8d50-2613382ab73e', '8d2013a0-da89-4790-8dbb-57bd0675f744', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7fd7bb3c-2da9-4a4d-8861-4bb58df989f9', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'a7f95738-1d29-404f-85b5-82d8f097a373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('04575e98-dac4-448e-8ae9-4d11252b3213', '8d2013a0-da89-4790-8dbb-57bd0675f744', '5d969e38-cb9f-4e06-8710-0faed3a4c7a7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c5a178f2-548c-4c0a-8ca2-9f48d1abfb0c', '8d2013a0-da89-4790-8dbb-57bd0675f744', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('55836e4c-42e2-46a6-8f52-646f8e0e96fd', '8d2013a0-da89-4790-8dbb-57bd0675f744', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6528efd8-29a1-44f1-88c1-d4b76b247e1e', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'e8e8e093-00af-4e22-8dfe-60e019574738', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e5301a82-5548-4d24-89a6-e45efcd055ba', '8d2013a0-da89-4790-8dbb-57bd0675f744', '687bcddc-5a44-4939-8178-20ff4a056d29', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2278a649-a50f-42c4-800a-f85079e33dc4', '8d2013a0-da89-4790-8dbb-57bd0675f744', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c0e4b1e8-2333-4b8e-80e0-226d2d7ab07f', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8d7ccea5-9751-4435-8931-b24d44026655', '8d2013a0-da89-4790-8dbb-57bd0675f744', '275a40a7-6afe-4f8e-8e0c-0811242bf467', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b719cb0d-7197-4c29-8e00-7e2771f47052', '8d2013a0-da89-4790-8dbb-57bd0675f744', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('da3d1c70-a3e8-4798-8a17-e80b3ce65d08', '8d2013a0-da89-4790-8dbb-57bd0675f744', '4d95e021-0b1e-485b-8f7d-0406dd9b2e19', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3d57efa5-0751-46d6-8563-f6fe8beb63b8', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'd33c1fd8-1f11-42e3-86ce-1d590694fb28', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9f3933e2-324e-4df0-8e55-0aefca45d97b', '8d2013a0-da89-4790-8dbb-57bd0675f744', '9af0330f-d540-4259-8305-fa397425b40a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('53954a0d-b03a-442c-84a9-da9a3d7d82aa', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'bb2125b7-1f5d-47c9-88c9-93580fb2b03e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b81f4c27-8a16-4149-836c-a5726cf1dd9b', '8d2013a0-da89-4790-8dbb-57bd0675f744', '5c879f68-4f1b-41d6-8a96-bab055d41991', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f4d65a3e-94f7-49be-8011-e000fbe7a536', '8d2013a0-da89-4790-8dbb-57bd0675f744', '80a009c7-5232-45de-854d-02d4de1988d0', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('771490ad-ba08-424f-836e-ed9a86bd09f5', '8d2013a0-da89-4790-8dbb-57bd0675f744', '3b240975-b9a7-4b25-823b-8f52880a813c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b181526a-b2bf-4b3f-8d13-148c0d81bc2b', '8d2013a0-da89-4790-8dbb-57bd0675f744', '0323fe54-f8e6-432b-8480-cc0732475914', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4a6d957d-c688-454e-838f-cae54507e5b1', '8d2013a0-da89-4790-8dbb-57bd0675f744', '45948301-34c8-42f0-82d7-2b417b148007', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6046a4ab-cad0-4434-86b8-2d051c0da880', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'bbc1b9eb-a12b-49d5-8376-72ebde1bbf9e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2ab208ed-df0c-4b08-8f0a-9c8160f1c0e8', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'e72939fa-fb9a-4194-8642-6a8a193cb8a9', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c6006cbb-2a92-4b79-8f2f-8324121f609d', '8d2013a0-da89-4790-8dbb-57bd0675f744', '9d0a88de-deaa-4176-8e0d-b2538149300f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f4937323-392c-4e59-8f79-dea36f81b96d', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'c37093b5-8f4a-4d6f-83da-ec98937172fd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c1bd13fd-df93-4f5e-8da5-eb8881e01b71', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'b02c5dbe-0615-4bcc-8edd-d251b0e9eb32', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('41fb57e3-106c-43c6-8188-f1500a1f74c7', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'a5466843-c1d0-452b-8897-a1b5cd889a6d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('be7cce22-6203-43c7-8518-1f1ffc7d6b31', '8d2013a0-da89-4790-8dbb-57bd0675f744', '8aa44637-215e-450f-8714-53514cb25b25', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0b183747-7089-4f01-8b3c-50f583e9e515', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8199abf5-ed43-4fc7-8044-3f98c57d6153', '8d2013a0-da89-4790-8dbb-57bd0675f744', '1d48ee8f-1840-403d-8583-09a8389ea3cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9a1079c1-2e5b-40d2-8a94-87328e2a4f5b', '8d2013a0-da89-4790-8dbb-57bd0675f744', '60a44ebe-8521-47ab-872e-6bccf63106a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4472fac6-8c92-4129-8463-39dce4426899', '8d2013a0-da89-4790-8dbb-57bd0675f744', '8019f6e6-03da-4828-89ed-0c72cfee7101', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d2cf6919-c403-406b-8534-07e7232e4f18', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'f478027b-8cdd-43c0-8eaa-833095c25e2e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('dd758391-c10f-44db-8035-b686d1647e26', '8d2013a0-da89-4790-8dbb-57bd0675f744', '3212ff9a-f657-46c4-8aaf-b2e884739bdb', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('10e27fdd-5c4c-41c1-8060-4790ef54feb3', '8d2013a0-da89-4790-8dbb-57bd0675f744', '73bea644-c600-4ead-88fa-f2e89abf1939', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d77dcfab-4f27-4427-8a36-5117beb405f7', '8d2013a0-da89-4790-8dbb-57bd0675f744', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('fad6c8fd-c761-4124-806c-77c7052858a9', '8d2013a0-da89-4790-8dbb-57bd0675f744', '557e8ff0-0c0e-4e6e-8e79-f4bbbf8be38f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('947af763-7993-4488-8256-cb83f00bd64e', NULL, 'data_center_manager', 'Data Center Manager', 'Full oversight of sites, floor plans, racks, assets, power, network, maintenance, changes, and capacity intelligence.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ca50055d-49b6-49cb-82b7-8b56fe657483', '947af763-7993-4488-8256-cb83f00bd64e', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('089f763f-74c2-4d88-82be-3330a8250c2c', '947af763-7993-4488-8256-cb83f00bd64e', '65b9e64a-53a2-4b11-8ee2-2cb05290c6bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0d65b8b4-3cbd-4522-835e-8956b0f1bc59', '947af763-7993-4488-8256-cb83f00bd64e', 'fc843225-00ba-4384-8d6e-7b62313abef9', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bfc67061-1490-4ff1-8baf-9842fb8871e5', '947af763-7993-4488-8256-cb83f00bd64e', '5a2673a9-bc2b-43f0-8f8a-36de79dc9b5c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0391160a-b521-47a0-8306-988526570b35', '947af763-7993-4488-8256-cb83f00bd64e', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('723718a9-d6b8-4d5a-86be-ccfd616b72b5', '947af763-7993-4488-8256-cb83f00bd64e', '0a21be01-82d7-466d-85b4-3cbbe0d77055', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('dfa8ae71-5f19-4d6b-8b29-3ab18592d8f5', '947af763-7993-4488-8256-cb83f00bd64e', '27a1c762-f81c-40df-80c0-6a6c3869f9bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5bb121aa-d866-4460-883f-5e462b9f1c5c', '947af763-7993-4488-8256-cb83f00bd64e', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('926e11df-0f4a-4652-8b0a-15badbe16329', '947af763-7993-4488-8256-cb83f00bd64e', '829305d1-5a48-4920-889a-01223db346a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a9653f13-2994-4a15-8c67-5e1371aedb98', '947af763-7993-4488-8256-cb83f00bd64e', '0d785436-9f78-4e2e-8c5d-e2d5839a3a44', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1edd1715-1e98-41e2-881e-efbb59fe0701', '947af763-7993-4488-8256-cb83f00bd64e', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3a07cd2e-6963-46ed-8b16-ca0b0cb1bf71', '947af763-7993-4488-8256-cb83f00bd64e', '73d82727-c9e8-4fe7-82da-ca06af56f373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ac04efcc-6356-4b58-83af-47e4d60ee694', '947af763-7993-4488-8256-cb83f00bd64e', 'aa0e0a85-ea3e-4edf-813e-652c7f88e090', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('783e0adf-9c30-4fa8-89da-549f60ede4eb', '947af763-7993-4488-8256-cb83f00bd64e', '103319c2-e5a4-47cf-8ad5-8633e599dde4', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9841e10b-5f6f-4596-844b-fa4be5074ddc', '947af763-7993-4488-8256-cb83f00bd64e', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8768c929-b83c-4e5e-83e1-8d4a4aee602a', '947af763-7993-4488-8256-cb83f00bd64e', 'f7a8a7f7-45ad-408c-810b-af01ca29bcd8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7dc87ce0-ba24-44ef-88ba-8535c920e5f3', '947af763-7993-4488-8256-cb83f00bd64e', '67f59054-d6f4-42de-8f22-deca29505c11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a31dd426-114c-44a2-8ab2-a3c7f015be88', '947af763-7993-4488-8256-cb83f00bd64e', '174a35c9-805d-4538-8c89-9b2da79ef2f8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6b67ae42-3ea2-4bc0-8b28-011316611ee8', '947af763-7993-4488-8256-cb83f00bd64e', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5da1627e-9ede-4134-8864-68c3880127a8', '947af763-7993-4488-8256-cb83f00bd64e', '379895a3-ef0e-404d-8256-36cef232047e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('965dd6ac-da63-4ee8-8ae9-53b2c44ad002', '947af763-7993-4488-8256-cb83f00bd64e', 'cc16eb21-0a42-46ca-896d-785f391a277f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d7a73d80-3a53-48e0-89e5-26edc3074d0f', '947af763-7993-4488-8256-cb83f00bd64e', '19eceb04-6ebb-4f0d-897a-1b7d07572017', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('503736a7-7977-404c-88ce-b8d30b61f8fc', '947af763-7993-4488-8256-cb83f00bd64e', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('70f5a929-941b-4c22-86d3-085ddcaee75d', '947af763-7993-4488-8256-cb83f00bd64e', '44e89a89-2008-4aa5-8f87-0feb65a52731', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1aae8584-6fea-45e1-8091-89e651f7d706', '947af763-7993-4488-8256-cb83f00bd64e', 'f0b83485-baf5-427a-80f3-aa7eec94bf7f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0f0eaa12-fcc2-49e1-8208-169fd093b16e', '947af763-7993-4488-8256-cb83f00bd64e', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6f95c836-4325-400f-8eb2-aa5a3a001674', '947af763-7993-4488-8256-cb83f00bd64e', 'b0354f0a-caa3-400c-8061-e06f1d829346', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5c2d18bb-bce7-4b49-8f9f-908cc50760a9', '947af763-7993-4488-8256-cb83f00bd64e', '4c2924e7-0633-4053-812c-72550a5d397e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1044e9ff-c066-4245-873b-6de88af14cec', '947af763-7993-4488-8256-cb83f00bd64e', '88a3b90d-bd43-4fe8-8a2f-0640a37c0038', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6a2da5d8-7023-4508-8e0d-c8726651e03d', '947af763-7993-4488-8256-cb83f00bd64e', '1e7cc67e-6ed2-4db3-84e9-dee93ebc163c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6ad7a7d9-e917-40d1-848a-c4d371142ee5', '947af763-7993-4488-8256-cb83f00bd64e', '80ec083f-e0a6-4fa1-8f79-b96435450fa3', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('eafa4b24-a781-44bb-8743-b3763b43bdd9', '947af763-7993-4488-8256-cb83f00bd64e', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1d1492a8-2b00-4949-8547-456936f7a5fe', '947af763-7993-4488-8256-cb83f00bd64e', 'a7f95738-1d29-404f-85b5-82d8f097a373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('411b0021-79e2-41ee-8402-d61ba61daf8c', '947af763-7993-4488-8256-cb83f00bd64e', '5d969e38-cb9f-4e06-8710-0faed3a4c7a7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('44e14c25-8c39-4e33-8ca3-7c9c3fa7bb3c', '947af763-7993-4488-8256-cb83f00bd64e', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('24f26662-4c31-4d1c-8ab4-98183ac8d4d7', '947af763-7993-4488-8256-cb83f00bd64e', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('064573db-d33b-418b-8660-27756cfd223f', '947af763-7993-4488-8256-cb83f00bd64e', 'e8e8e093-00af-4e22-8dfe-60e019574738', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('dd85399e-64a9-46e8-81d1-58babf022b87', '947af763-7993-4488-8256-cb83f00bd64e', '687bcddc-5a44-4939-8178-20ff4a056d29', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('374ce74f-794b-4818-8488-adbb2e92d91e', '947af763-7993-4488-8256-cb83f00bd64e', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('794540a5-1070-4c6b-828c-5a03a3dba0cf', '947af763-7993-4488-8256-cb83f00bd64e', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9932e237-49d6-4d49-8c85-fd609e5550e2', '947af763-7993-4488-8256-cb83f00bd64e', '275a40a7-6afe-4f8e-8e0c-0811242bf467', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('34b793fa-de5c-4cd3-8788-603d896f90f8', '947af763-7993-4488-8256-cb83f00bd64e', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('130904a0-6c1c-41db-85a9-b0fac7823f4c', '947af763-7993-4488-8256-cb83f00bd64e', '4d95e021-0b1e-485b-8f7d-0406dd9b2e19', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ece4fe70-5a76-4f2d-8358-157317e73a8b', '947af763-7993-4488-8256-cb83f00bd64e', 'd33c1fd8-1f11-42e3-86ce-1d590694fb28', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f39e7942-923f-4287-8926-3f0aac15ce91', '947af763-7993-4488-8256-cb83f00bd64e', '0323fe54-f8e6-432b-8480-cc0732475914', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b01d9fae-8648-4600-8c5b-9e74aa1422e7', '947af763-7993-4488-8256-cb83f00bd64e', '45948301-34c8-42f0-82d7-2b417b148007', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b4d4d8cf-1bda-4624-861b-10fb7a391e75', '947af763-7993-4488-8256-cb83f00bd64e', 'b02c5dbe-0615-4bcc-8edd-d251b0e9eb32', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('fca2fb14-e012-4a69-8e7b-2b95ca78fac1', '947af763-7993-4488-8256-cb83f00bd64e', 'a5466843-c1d0-452b-8897-a1b5cd889a6d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f2d24f6c-07da-475d-8d62-c06f7df5a663', '947af763-7993-4488-8256-cb83f00bd64e', '8aa44637-215e-450f-8714-53514cb25b25', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c6ef960a-be75-4680-8dfe-8a3ccc23884b', '947af763-7993-4488-8256-cb83f00bd64e', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9eedec23-07fb-47ae-8e2f-cc59596e9e97', '947af763-7993-4488-8256-cb83f00bd64e', '1d48ee8f-1840-403d-8583-09a8389ea3cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('12a450a8-5eee-47c5-8e0f-d09d9a42f803', '947af763-7993-4488-8256-cb83f00bd64e', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('db943458-8d7a-4f7e-8dde-b4c22ed247ae', '947af763-7993-4488-8256-cb83f00bd64e', '557e8ff0-0c0e-4e6e-8e79-f4bbbf8be38f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('dc1ae02e-69f1-47e7-802b-b9157cc149c8', NULL, 'facility_admin', 'Facility Administrator', 'Administers sites, halls, floor plans, racks, electrical power infrastructure, and facility maintenance.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3e05725a-6010-4222-837c-817af3bfde37', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('07e6d3ef-3497-4c5a-8256-b3fe0ea02dca', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6a666edd-0ad1-4378-86c6-b741e70ec9f1', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '0a21be01-82d7-466d-85b4-3cbbe0d77055', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('624986cb-9f89-48da-8a86-8886f94afa94', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '27a1c762-f81c-40df-80c0-6a6c3869f9bc', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d2043f72-4b2a-4cb6-80f1-93e2ca9ad80f', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('61c34ffc-881c-4471-857e-b1eaa2070eed', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '829305d1-5a48-4920-889a-01223db346a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bfb394b1-c3c0-4fa3-8042-fc814f6ec7f0', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '0d785436-9f78-4e2e-8c5d-e2d5839a3a44', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f5327637-43ec-44f9-847f-13a385dcafe2', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('416d7c08-9bc1-4ab4-820c-a54d75f652a7', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '73d82727-c9e8-4fe7-82da-ca06af56f373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('04c9131a-1c43-4c8b-8b8b-b6ceb7e1b1ac', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'aa0e0a85-ea3e-4edf-813e-652c7f88e090', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ba3cea97-f073-4723-8f7f-506db9bf483c', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '103319c2-e5a4-47cf-8ad5-8633e599dde4', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('665fcb80-04a1-4351-8692-ae4617b9406a', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f0bbeb2e-282a-4216-8a1c-21ba1dd44c68', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('47570812-1464-461b-8321-e328d5689448', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '44e89a89-2008-4aa5-8f87-0feb65a52731', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ddc12512-72fa-4bd6-8602-7d861902bb2c', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'f0b83485-baf5-427a-80f3-aa7eec94bf7f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8aeb125f-526a-4f33-872d-e8b3857f2e8a', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '88a3b90d-bd43-4fe8-8a2f-0640a37c0038', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a00bf59d-155b-485d-8f67-1dba090fdbc0', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('45327179-ad6d-4fe3-887c-5b0359c0b6fa', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'a7f95738-1d29-404f-85b5-82d8f097a373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f5c23cfc-df9a-40d8-8b0b-46aee8375bcc', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('805b57b7-0eca-465e-8779-082a34aff677', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bd8d6c19-4807-4cfd-86e7-2b785604d249', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'e8e8e093-00af-4e22-8dfe-60e019574738', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('21b7e8eb-cdc7-4dc7-809c-542843a4ae55', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f61857c0-dfcd-484a-8e7b-99ba7c92c5c4', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('405c6ee2-a57e-47d3-8b4f-f69b85e68be9', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('99cf6f13-3979-49f9-8111-586322f03f42', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', '4d95e021-0b1e-485b-8f7d-0406dd9b2e19', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('70ecd5db-4828-4871-8e3c-b626d00832df', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a4aa4183-a17f-4f32-8bd8-3f8ac853bedf', 'dc1ae02e-69f1-47e7-802b-b9157cc149c8', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('b8ce328a-85d0-4ba5-8797-030e77007abc', NULL, 'operations_manager', 'Operations Manager', 'Leads incident response, change approvals, maintenance workflows, and operational reporting.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b09ede25-d289-4029-8993-ac973476fe52', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1c020412-67e8-482f-8568-fcd49377f461', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('33f03c92-920d-40be-86d2-704eeea6950b', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8fcd4209-6eb4-4cae-8c39-044a1cb86631', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9861f13b-d5dc-4f21-8f25-a5032ed0b93f', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('41bccedc-cc2c-4c2f-841f-882788e52224', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3e0e482b-a551-4bd1-8d83-73a0b925bd62', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '19eceb04-6ebb-4f0d-897a-1b7d07572017', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('69791eb6-d184-425c-85d7-920587bb7c2f', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f83c1a34-73bf-48f8-8125-fb6db8a774bd', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f1891f87-89a1-4487-81e8-03dff1469bdc', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '88a3b90d-bd43-4fe8-8a2f-0640a37c0038', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('37799820-7eb4-4a84-8db1-75b4e4413c6f', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('aaed2dbe-6250-4170-8241-79624de91a4b', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2016d5e8-c08e-4f0a-84ad-e55a50c66785', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('68f4f042-967f-4693-8948-20101186cc9b', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'e8e8e093-00af-4e22-8dfe-60e019574738', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('57db6216-176e-41eb-8d4b-e431ebba57bb', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '687bcddc-5a44-4939-8178-20ff4a056d29', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9a067be8-3b1c-4e43-8f87-e2823cd4cb13', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7d13c23f-55fd-4d16-80cb-3e43e495096b', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d1942f79-e3eb-41d8-88a9-e7f4cf10f0f7', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '275a40a7-6afe-4f8e-8e0c-0811242bf467', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('09f58ea6-9498-4645-8532-e2c17787c0f0', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('051d6b63-e672-4e5d-8b93-fec576c51036', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '4d95e021-0b1e-485b-8f7d-0406dd9b2e19', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e6868068-340f-403e-8140-a35674c34275', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'd33c1fd8-1f11-42e3-86ce-1d590694fb28', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('de7b83e9-a8bb-4a42-8c3d-b16dcc214d9a', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '0323fe54-f8e6-432b-8480-cc0732475914', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('5cad7e35-fdbc-4f95-8b9c-562a45b339dc', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '5c879f68-4f1b-41d6-8a96-bab055d41991', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('da940f51-d102-4d82-83af-b925da3d57a6', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'b02c5dbe-0615-4bcc-8edd-d251b0e9eb32', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('db71122e-61ad-41c8-81dd-822f2cf2dd0f', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'a5466843-c1d0-452b-8897-a1b5cd889a6d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b29a1f2f-6b55-40bb-80b0-51ab71614d83', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3e16bb84-7076-45ad-8cb8-7cb060071d6f', 'b8ce328a-85d0-4ba5-8797-030e77007abc', '1d48ee8f-1840-403d-8583-09a8389ea3cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('77b5f796-7d65-425a-8072-7924c74010dc', 'b8ce328a-85d0-4ba5-8797-030e77007abc', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('252f9c98-3218-44b4-810e-833d4e639f1e', NULL, 'noc_engineer', 'NOC Engineer', 'Monitors infrastructure telemetry, manages incidents, updates network/power states, and submits change requests.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('42bff7f0-61e2-48a8-86ca-8bdd46d650f3', '252f9c98-3218-44b4-810e-833d4e639f1e', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0333e96a-eb42-48c1-8d4b-cd25b833caba', '252f9c98-3218-44b4-810e-833d4e639f1e', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4987293b-41ee-422c-84be-4b0715d4c23d', '252f9c98-3218-44b4-810e-833d4e639f1e', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d9bc58e9-1b0e-4ca8-8386-37490449e4d9', '252f9c98-3218-44b4-810e-833d4e639f1e', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('a785a3b7-808d-4031-8040-7e958fe83f43', '252f9c98-3218-44b4-810e-833d4e639f1e', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7ce01fad-f18f-4e7e-85e2-fc83ec973e98', '252f9c98-3218-44b4-810e-833d4e639f1e', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8eec98a6-8c5e-4c38-8ae4-97f6a5c44257', '252f9c98-3218-44b4-810e-833d4e639f1e', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('af651092-135b-4bf8-87be-ed8a4f7fc7d6', '252f9c98-3218-44b4-810e-833d4e639f1e', 'f0b83485-baf5-427a-80f3-aa7eec94bf7f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4a8ec7ce-3b41-41e0-85cc-4ec5c7d9ad4e', '252f9c98-3218-44b4-810e-833d4e639f1e', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f82c095b-88db-4d07-8944-545c9bf37dfc', '252f9c98-3218-44b4-810e-833d4e639f1e', '4c2924e7-0633-4053-812c-72550a5d397e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('490e9808-5ad1-4eca-876b-8356ff3f20c6', '252f9c98-3218-44b4-810e-833d4e639f1e', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('02af7fba-d844-426b-81af-716a351fce0a', '252f9c98-3218-44b4-810e-833d4e639f1e', '5d969e38-cb9f-4e06-8710-0faed3a4c7a7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('69bbcdf6-bf96-4180-8bd8-8ee75986e205', '252f9c98-3218-44b4-810e-833d4e639f1e', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e2ff5158-467e-44fa-8d85-5503845c8b1d', '252f9c98-3218-44b4-810e-833d4e639f1e', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('175f4ce2-2c41-4fa1-8fe6-53aef48a4805', '252f9c98-3218-44b4-810e-833d4e639f1e', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d17ac2aa-e897-4e2b-8d5a-551095c1b4cf', '252f9c98-3218-44b4-810e-833d4e639f1e', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('39697648-8f4f-4be9-82bc-784df34faf6b', '252f9c98-3218-44b4-810e-833d4e639f1e', '275a40a7-6afe-4f8e-8e0c-0811242bf467', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('50206b03-2908-41db-8ae2-3579fe665130', '252f9c98-3218-44b4-810e-833d4e639f1e', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0bf8501f-f691-4d82-8bbb-55f700de96f1', '252f9c98-3218-44b4-810e-833d4e639f1e', '4d95e021-0b1e-485b-8f7d-0406dd9b2e19', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('26d6a9d0-5b4e-4083-82ba-a3cc6a59571e', '252f9c98-3218-44b4-810e-833d4e639f1e', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3f78d437-6832-4f1a-8620-9eee40f63374', '252f9c98-3218-44b4-810e-833d4e639f1e', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('ead8a754-e2ec-4e42-8e88-31461e6aa950', NULL, 'on_site_technician', 'On-Site Technician', 'Executes physical rack placements, asset moves, cabling tasks, QR scans, and field work orders.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f1a142cc-f9b6-4d1d-83a4-c871c385dd43', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ce29e644-3eae-474f-8056-acaaa8cc02c1', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e60f6435-fe1d-472e-8133-ac8cce4ec5b7', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2b118e07-ab57-4883-827e-1583c484ebd8', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('534f979d-3321-4fab-8376-a0fb6c9d4bf1', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '103319c2-e5a4-47cf-8ad5-8633e599dde4', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7606ff52-aa03-45c7-8472-e3089fac6622', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f65a9f5f-9470-48ed-8626-1bb226c0b253', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '174a35c9-805d-4538-8c89-9b2da79ef2f8', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7cd47255-1ba8-4922-8b68-c446fc5dd6d7', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('af44e0ac-0063-4168-8f87-254228be99f9', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', 'cc16eb21-0a42-46ca-896d-785f391a277f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8043f6c9-6451-44ae-8e38-56ab20e9fedb', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d5434aac-7397-4e4e-867f-e1929e66facb', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('28e9dc10-55fd-4653-8640-665730099a10', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '4c2924e7-0633-4053-812c-72550a5d397e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('84678088-ee0c-4748-8d84-0da1636a0f03', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b3a951d9-cd61-4f39-8639-daa6cd03ccca', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', 'a7f95738-1d29-404f-85b5-82d8f097a373', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('9e05f211-0cbb-46d4-8c29-7010fc96249e', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '5d969e38-cb9f-4e06-8710-0faed3a4c7a7', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('b245dcd5-8965-4484-8825-cb3659436d76', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4eb5064c-792c-4f11-8b40-f8374b60f437', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '367a263c-18cb-4814-8fc3-1486482b9f95', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8bb683c7-2358-448c-80e7-87458a83dc98', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', 'e8e8e093-00af-4e22-8dfe-60e019574738', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('e3b73fcb-a7d7-4e27-85bd-3dbdf4d77d20', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d50bd397-838d-4688-899a-d25280a67dac', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', 'c95fff3c-36fa-4669-8e08-6667b07a485b', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4e7382d2-119c-45f3-800a-f963472c02df', 'ead8a754-e2ec-4e42-8e88-31461e6aa950', '0323fe54-f8e6-432b-8480-cc0732475914', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', NULL, 'auditor', 'Auditor', 'Read-only access across inventory, security audit trails, compliance evidence, billing, and reports.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('fbd9f26e-fb6f-417c-8e5c-7ef15e6fdebc', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('408aa6e0-c924-473f-8c1f-ac8305089a89', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'fc843225-00ba-4384-8d6e-7b62313abef9', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0caa5650-4bfb-47c3-820a-cc24758dc027', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '5a2673a9-bc2b-43f0-8f8a-36de79dc9b5c', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('7f5b7e95-f9cf-4944-8a7a-f03e0fe9cbd3', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '081ba8f8-75b0-4a8c-873b-12b06b221d23', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3cf1ca38-f9f3-4021-848f-b2ef5eb9049a', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('60ec80de-df95-43b7-8161-c2aa006f1471', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('72cb36dd-8f33-4d54-8d2e-2412913585e7', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('88c659d3-2321-4789-8ead-cc2b1bf4c47c', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8e7fe534-f55b-4174-8df2-4b0df666b231', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3fdece2d-ab42-45c0-8c21-e82d5f80f9ee', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '19eceb04-6ebb-4f0d-897a-1b7d07572017', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d5f7005e-5f65-499e-8117-5dfca853e4b9', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('735e671d-e3e6-4fa6-8ab0-8675b3f317a3', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4a8bed49-1a11-4f67-89a3-9eca9a801204', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '88a3b90d-bd43-4fe8-8a2f-0640a37c0038', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('302a193a-acf4-482e-8643-8120a5b9935d', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '4b0db1e5-0d0d-4558-856d-a8b80db6906a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6adfdf4a-ec63-4082-8fc6-9a885ec3e059', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('0f8097d2-740f-4580-88f8-6cb37463f4f2', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('21044443-480b-407c-8e45-a0c56c1b1aed', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '94228a7b-a44f-431b-8f83-42132dc68da1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ab401ab8-3f11-4611-8859-8127b882b31c', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '5c879f68-4f1b-41d6-8a96-bab055d41991', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('aa3c3233-83b9-4e45-8888-2256adf2e6e1', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '0323fe54-f8e6-432b-8480-cc0732475914', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bb4aa4e1-1137-456a-8c2f-06fb825ef5cd', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'bbc1b9eb-a12b-49d5-8376-72ebde1bbf9e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('236c68e6-ec80-4287-80c1-d1515cbf4e4a', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '9d0a88de-deaa-4176-8e0d-b2538149300f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('bf01f77a-3c09-4cfc-83fa-cc42f22c26e9', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'b02c5dbe-0615-4bcc-8edd-d251b0e9eb32', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('07e661c0-0af1-47ea-89d9-da7b91af5584', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('95f1268d-f15e-4fce-88cc-d07f47b1c19d', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '1d48ee8f-1840-403d-8583-09a8389ea3cd', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('130845e7-b645-4b07-87bf-3fbe690c9083', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '60a44ebe-8521-47ab-872e-6bccf63106a1', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('68a4802d-06b6-437c-8d11-5ab1e12521c3', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'f478027b-8cdd-43c0-8eaa-833095c25e2e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('ea494936-d3ca-429f-8de2-35b6bf852cef', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', '3212ff9a-f657-46c4-8aaf-b2e884739bdb', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('c10ed58b-6b72-4b00-8eed-53919ee8c09e', '5b0bc24b-15ed-45e8-8e64-c5536d1f3e59', 'a13b996b-3bb6-4dde-82fb-436da912a0be', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('40bfedcf-d89f-4361-84aa-30e4079782c9', NULL, 'read_only_user', 'Read-Only User', 'Standard read-only operational visibility with zero administrative, audit, or mutation capabilities.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('efa55c95-6936-4e4e-8f06-4485db001ce2', '40bfedcf-d89f-4361-84aa-30e4079782c9', '5d9cf291-b898-4923-8a97-f293f6dbe2ca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('83cbbb33-584a-4513-854e-3447c6eb7de3', '40bfedcf-d89f-4361-84aa-30e4079782c9', '87f3a41a-22b2-4596-885f-56b5463da9ee', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('dbb0dab9-7ec0-4217-8708-fecf78b16088', '40bfedcf-d89f-4361-84aa-30e4079782c9', '07264202-7fc0-4f1d-8d71-256c98b2400d', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3fd8629f-92dc-4137-85eb-5285cc987135', '40bfedcf-d89f-4361-84aa-30e4079782c9', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('831d9941-5ba3-48f7-84ab-98d088108b14', '40bfedcf-d89f-4361-84aa-30e4079782c9', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4bee22bd-4a04-4a08-8560-5ad1b9641b37', '40bfedcf-d89f-4361-84aa-30e4079782c9', 'f227083c-88cf-4f2c-8e45-8cbb08544113', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('043b37a2-d963-4ba5-8dbd-7c8f4e9e0952', '40bfedcf-d89f-4361-84aa-30e4079782c9', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('fcafd670-815f-430d-86ba-ddc0b7a52000', '40bfedcf-d89f-4361-84aa-30e4079782c9', '380493d0-7bdd-4a5c-85fd-69163bfe697a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('1ed80d9d-d86d-43e7-8180-1752c8c719c9', '40bfedcf-d89f-4361-84aa-30e4079782c9', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('70b16254-ca2b-4793-8878-eeb4f7dc6d00', '40bfedcf-d89f-4361-84aa-30e4079782c9', '4e0abf46-37ce-4900-8e3b-ac4aedf797cf', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('dc0656a0-eed5-4039-843f-810558dd9d9d', '40bfedcf-d89f-4361-84aa-30e4079782c9', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('eb802027-5efe-4dc7-8622-a62dbd37968e', NULL, 'client_admin', 'Client Administrator', 'Colocation/MSP customer administrator scoped strictly to client-owned portal assets, tickets, and billing.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('86e9b823-afe4-4258-8362-bad315660687', 'eb802027-5efe-4dc7-8622-a62dbd37968e', '9af0330f-d540-4259-8305-fa397425b40a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('f6e37348-4926-4818-8cfb-5ad244566f52', 'eb802027-5efe-4dc7-8622-a62dbd37968e', 'bb2125b7-1f5d-47c9-88c9-93580fb2b03e', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('d64776a6-cafa-4c17-8f5b-8b9d76cecbc4', 'eb802027-5efe-4dc7-8622-a62dbd37968e', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('2d13d8bd-96f0-4f35-824d-39ce3f1d3213', 'eb802027-5efe-4dc7-8622-a62dbd37968e', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4754a806-689e-4a47-859b-cd86348f9906', 'eb802027-5efe-4dc7-8622-a62dbd37968e', '616a80e8-9622-43ed-8f29-811a29343fde', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('6bd12ab0-1222-4967-87c2-c7f686fb5feb', 'eb802027-5efe-4dc7-8622-a62dbd37968e', '0e8c0888-d5a2-4617-8415-599b8804be16', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('3aa111bd-f797-4876-87ae-d773272501c8', 'eb802027-5efe-4dc7-8622-a62dbd37968e', '9d0a88de-deaa-4176-8e0d-b2538149300f', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8dc968f3-7b42-48d4-87c4-899a806ffec8', 'eb802027-5efe-4dc7-8622-a62dbd37968e', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "roles" ("id", "tenant_id", "slug", "name", "description", "scope", "is_system_role", "updated_at") VALUES ('51c5f7c8-f4f7-4068-85a3-4600e1353ac1', NULL, 'client_viewer', 'Client Viewer', 'Read-only colocation/MSP portal viewer scoped strictly to client-allocated space and assets.', 'SYSTEM', true, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('8c61157e-817a-4198-80ca-85761446dd8f', '51c5f7c8-f4f7-4068-85a3-4600e1353ac1', '9af0330f-d540-4259-8305-fa397425b40a', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('937156df-4e87-4a4a-8b88-a6b8bdcf2e04', '51c5f7c8-f4f7-4068-85a3-4600e1353ac1', '03339c57-041f-4f82-8b12-127ecaf3da11', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('4b8e80cd-5af0-4e51-8792-4145fb482c8c', '51c5f7c8-f4f7-4068-85a3-4600e1353ac1', '24896c63-c0c6-436b-8d60-600b6a213579', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id") VALUES ('cdb2d9e0-f545-48ad-859b-49086e9436c2', '51c5f7c8-f4f7-4068-85a3-4600e1353ac1', 'e55f792f-88c9-422d-8953-ed2f2305efca', NULL) ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Internal owner-bound helper used strictly inside SECURITY DEFINER membership discovery
-- so direct queries on tenant_memberships and membership_roles continue failing closed.
CREATE OR REPLACE FUNCTION public.dcam_is_owner_auth_lookup()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT current_setting('app.internal_auth_lookup', true) = '1'
    AND EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'tenant_memberships'
        AND pg_get_userbyid(c.relowner) = current_user
    );
$$;

-- Update tenant_memberships SELECT policy so direct queries still require both tenant and user context,
-- while the owner-bound SECURITY DEFINER discovery function can list only the caller's own memberships.
DROP POLICY IF EXISTS "tenant_memberships_select_policy" ON "tenant_memberships";
CREATE POLICY "tenant_memberships_select_policy"
  ON "tenant_memberships"
  FOR SELECT
  USING (
    (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND (
        "user_id" = public.dcam_current_setting_uuid('app.current_user_id')
        OR (
          "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
          AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
        )
      )
    )
  );

-- Row-Level Security for tenant-scoped Roles
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;

CREATE POLICY "roles_select_policy"
  ON "roles"
  FOR SELECT
  USING (
    ("is_system_role" = true AND "tenant_id" IS NULL)
    OR (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
  );

CREATE POLICY "roles_insert_policy"
  ON "roles"
  FOR INSERT
  WITH CHECK (
    "is_system_role" = false
    AND "scope" = 'TENANT'
    AND "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "roles_update_policy"
  ON "roles"
  FOR UPDATE
  USING (
    "is_system_role" = false
    AND "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "is_system_role" = false
    AND "scope" = 'TENANT'
    AND "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "roles_delete_policy"
  ON "roles"
  FOR DELETE
  USING (
    "is_system_role" = false
    AND "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Row-Level Security for RolePermission
ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "role_permissions" FORCE ROW LEVEL SECURITY;

CREATE POLICY "role_permissions_select_policy"
  ON "role_permissions"
  FOR SELECT
  USING (
    (
      "tenant_id" IS NULL
      AND EXISTS (
        SELECT 1 FROM "roles" r
        WHERE r."id" = "role_id" AND r."is_system_role" = true AND r."tenant_id" IS NULL
      )
    )
    OR (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
  );

CREATE POLICY "role_permissions_insert_policy"
  ON "role_permissions"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "roles" r
      WHERE r."id" = "role_permissions"."role_id"
        AND r."is_system_role" = false
        AND r."tenant_id" = "role_permissions"."tenant_id"
    )
  );

CREATE POLICY "role_permissions_update_policy"
  ON "role_permissions"
  FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "roles" r
      WHERE r."id" = "role_permissions"."role_id"
        AND r."is_system_role" = false
        AND r."tenant_id" = "role_permissions"."tenant_id"
    )
  );

CREATE POLICY "role_permissions_delete_policy"
  ON "role_permissions"
  FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Row-Level Security for MembershipRole (prevents cross-tenant role assignment & leakage)
ALTER TABLE "membership_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership_roles" FORCE ROW LEVEL SECURITY;

CREATE POLICY "membership_roles_select_policy"
  ON "membership_roles"
  FOR SELECT
  USING (
    (
      "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
      AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    )
    OR (
      public.dcam_is_owner_auth_lookup()
      AND EXISTS (
        SELECT 1 FROM "tenant_memberships" tm
        WHERE tm."id" = "membership_roles"."membership_id"
          AND tm."tenant_id" = "membership_roles"."tenant_id"
          AND tm."user_id" = public.dcam_current_setting_uuid('app.current_user_id')
      )
    )
  );

CREATE POLICY "membership_roles_insert_policy"
  ON "membership_roles"
  FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "roles" r
      WHERE r."id" = "membership_roles"."role_id"
        AND (r."is_system_role" = true OR r."tenant_id" = "membership_roles"."tenant_id")
    )
  );

CREATE POLICY "membership_roles_update_policy"
  ON "membership_roles"
  FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "roles" r
      WHERE r."id" = "membership_roles"."role_id"
        AND (r."is_system_role" = true OR r."tenant_id" = "membership_roles"."tenant_id")
    )
  );

CREATE POLICY "membership_roles_delete_policy"
  ON "membership_roles"
  FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Parameterless SECURITY DEFINER function returning ONLY the authenticated user's own memberships and roles
-- for login & /auth/me without relaxing direct-query RLS on tenant_memberships or membership_roles.
CREATE OR REPLACE FUNCTION public.dcam_list_authenticated_user_memberships()
RETURNS TABLE (
  membership_id UUID,
  tenant_id UUID,
  tenant_name VARCHAR(200),
  tenant_slug VARCHAR(100),
  tenant_status "TenantStatus",
  membership_status "MembershipStatus",
  joined_at TIMESTAMPTZ,
  roles_json JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  SELECT
    tm.id AS membership_id,
    tm.tenant_id,
    t.name AS tenant_name,
    t.slug AS tenant_slug,
    t.status AS tenant_status,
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
  ORDER BY t.name ASC;
$$;

-- Checks whether a target membershipId exists inside the active app.current_tenant_id without exposing other tenants.
CREATE OR REPLACE FUNCTION public.dcam_verify_tenant_membership_in_active_tenant(p_membership_id UUID)
RETURNS TABLE (
  membership_id UUID,
  user_id UUID,
  tenant_id UUID,
  membership_status "MembershipStatus"
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET app.internal_auth_lookup = '1'
AS $$
  SELECT tm.id AS membership_id, tm.user_id, tm.tenant_id, tm.status AS membership_status
  FROM public.tenant_memberships tm
  WHERE tm.id = p_membership_id
    AND tm.tenant_id = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_tenant_id') IS NOT NULL
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL;
$$;

-- Least-privilege runtime role grants (read-only on global permissions catalog)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "user_credentials",
      "auth_sessions",
      "refresh_tokens",
      "password_reset_tokens",
      "email_verification_tokens",
      "roles",
      "role_permissions",
      "membership_roles"
    TO dcam_app;
    GRANT SELECT ON TABLE "permissions" TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_is_owner_auth_lookup() TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_list_authenticated_user_memberships() TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_verify_tenant_membership_in_active_tenant(UUID) TO dcam_app;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;
    END IF;
  END IF;
END
$$;
