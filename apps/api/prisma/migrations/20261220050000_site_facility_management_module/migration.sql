-- DCAM Module 04: Data Center Site and Facility Management
-- Establishes tenant-scoped physical location hierarchy:
--   Tenant -> Site -> Building -> Floor -> Room -> FacilityRow
-- plus MembershipSiteAssignment for backend-enforced site-level scope control.

-- CreateEnum
CREATE TYPE "SiteType" AS ENUM (
  'COLOCATION_DATA_CENTER',
  'ENTERPRISE_DATA_CENTER',
  'MANAGED_HOSTING_FACILITY',
  'DISASTER_RECOVERY_SITE',
  'EDGE_DATA_CENTER',
  'CORPORATE_SERVER_ROOM',
  'OTHER'
);

CREATE TYPE "SiteStatus" AS ENUM (
  'PLANNING',
  'UNDER_CONSTRUCTION',
  'ACTIVE',
  'MAINTENANCE',
  'SUSPENDED',
  'DECOMMISSIONED',
  'ARCHIVED'
);

CREATE TYPE "FacilityEntityStatus" AS ENUM (
  'PLANNING',
  'ACTIVE',
  'MAINTENANCE',
  'INACTIVE',
  'DECOMMISSIONED',
  'ARCHIVED'
);

CREATE TYPE "RoomType" AS ENUM (
  'DATA_HALL',
  'SERVER_ROOM',
  'NETWORK_ROOM',
  'MEET_ME_ROOM',
  'ELECTRICAL_ROOM',
  'UPS_ROOM',
  'BATTERY_ROOM',
  'COOLING_PLANT_ROOM',
  'STORAGE_ROOM',
  'OFFICE',
  'OTHER'
);

CREATE TYPE "RowOrientation" AS ENUM (
  'UNSPECIFIED',
  'NORTH_SOUTH',
  'EAST_WEST',
  'HOT_AISLE_CONTAINMENT',
  'COLD_AISLE_CONTAINMENT'
);

-- CreateTable
CREATE TABLE "sites" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "site_code" VARCHAR(40) NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "description" VARCHAR(1000),
  "site_type" "SiteType" NOT NULL,
  "status" "SiteStatus" NOT NULL DEFAULT 'PLANNING',
  "country" VARCHAR(100) NOT NULL,
  "state" VARCHAR(100),
  "city" VARCHAR(100) NOT NULL,
  "postal_code" VARCHAR(30),
  "address_line1" VARCHAR(250) NOT NULL,
  "address_line2" VARCHAR(250),
  "latitude" DECIMAL(9, 6),
  "longitude" DECIMAL(9, 6),
  "primary_contact_name" VARCHAR(150),
  "primary_contact_email" VARCHAR(320),
  "primary_contact_phone" VARCHAR(40),
  "emergency_contact_name" VARCHAR(150),
  "emergency_contact_phone" VARCHAR(40),
  "total_area_sqm" DECIMAL(12, 2),
  "usable_area_sqm" DECIMAL(12, 2),
  "total_power_capacity_kw" DECIMAL(12, 2),
  "available_power_capacity_kw" DECIMAL(12, 2),
  "cooling_capacity_kw" DECIMAL(12, 2),
  "floor_load_capacity_kg_per_sqm" DECIMAL(10, 2),
  "timezone" VARCHAR(64),
  "locale" VARCHAR(35),
  "operational_hours" VARCHAR(120),
  "documentation_reference" VARCHAR(300),
  "internal_notes" VARCHAR(2000),
  "metadata_json" JSONB,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "suspended_at" TIMESTAMPTZ(6),
  "decommissioned_at" TIMESTAMPTZ(6),
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "buildings" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "building_code" VARCHAR(40) NOT NULL,
  "description" VARCHAR(1000),
  "status" "FacilityEntityStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "buildings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "floors" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "building_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "floor_code" VARCHAR(40) NOT NULL,
  "floor_level" DECIMAL(5, 1) NOT NULL,
  "description" VARCHAR(1000),
  "status" "FacilityEntityStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "floors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rooms" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "floor_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "room_code" VARCHAR(40) NOT NULL,
  "room_type" "RoomType" NOT NULL,
  "description" VARCHAR(1000),
  "area_sqm" DECIMAL(12, 2),
  "status" "FacilityEntityStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "facility_rows" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "room_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "row_code" VARCHAR(40) NOT NULL,
  "description" VARCHAR(1000),
  "orientation" "RowOrientation" NOT NULL DEFAULT 'UNSPECIFIED',
  "status" "FacilityEntityStatus" NOT NULL DEFAULT 'ACTIVE',
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "facility_rows_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "membership_site_assignments" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "membership_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "assigned_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "membership_site_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_sites_id_tenant" ON "sites"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_sites_tenant_code" ON "sites"("tenant_id", "site_code");
CREATE UNIQUE INDEX "uq_sites_tenant_slug" ON "sites"("tenant_id", "slug");
CREATE UNIQUE INDEX "uq_sites_tenant_code_norm" ON "sites"("tenant_id", UPPER(BTRIM("site_code")));
CREATE UNIQUE INDEX "uq_sites_tenant_slug_norm" ON "sites"("tenant_id", LOWER(BTRIM("slug")));
CREATE INDEX "idx_sites_tenant_status" ON "sites"("tenant_id", "status");
CREATE INDEX "idx_sites_tenant_type" ON "sites"("tenant_id", "site_type");
CREATE INDEX "idx_sites_tenant_location" ON "sites"("tenant_id", "country", "city");

CREATE UNIQUE INDEX "uq_buildings_id_tenant" ON "buildings"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_buildings_site_code" ON "buildings"("site_id", "building_code");
CREATE UNIQUE INDEX "uq_buildings_site_code_norm" ON "buildings"("site_id", UPPER(BTRIM("building_code")));
CREATE INDEX "idx_buildings_tenant_site_status" ON "buildings"("tenant_id", "site_id", "status");

CREATE UNIQUE INDEX "uq_floors_id_tenant" ON "floors"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_floors_building_code" ON "floors"("building_id", "floor_code");
CREATE UNIQUE INDEX "uq_floors_building_code_norm" ON "floors"("building_id", UPPER(BTRIM("floor_code")));
CREATE UNIQUE INDEX "uq_floors_building_level" ON "floors"("building_id", "floor_level");
CREATE INDEX "idx_floors_tenant_building_level" ON "floors"("tenant_id", "building_id", "floor_level");

CREATE UNIQUE INDEX "uq_rooms_id_tenant" ON "rooms"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_rooms_floor_code" ON "rooms"("floor_id", "room_code");
CREATE UNIQUE INDEX "uq_rooms_floor_code_norm" ON "rooms"("floor_id", UPPER(BTRIM("room_code")));
CREATE INDEX "idx_rooms_tenant_floor_type_status" ON "rooms"("tenant_id", "floor_id", "room_type", "status");

CREATE UNIQUE INDEX "uq_facility_rows_id_tenant" ON "facility_rows"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_facility_rows_room_code" ON "facility_rows"("room_id", "row_code");
CREATE UNIQUE INDEX "uq_facility_rows_room_code_norm" ON "facility_rows"("room_id", UPPER(BTRIM("row_code")));
CREATE INDEX "idx_facility_rows_tenant_room_status" ON "facility_rows"("tenant_id", "room_id", "status");

CREATE UNIQUE INDEX "uq_membership_site_assignments_member_site" ON "membership_site_assignments"("membership_id", "site_id");
CREATE INDEX "idx_membership_site_assignments_tenant_member" ON "membership_site_assignments"("tenant_id", "membership_id");
CREATE INDEX "idx_membership_site_assignments_tenant_site" ON "membership_site_assignments"("tenant_id", "site_id");

-- AddForeignKey (composite tenant-scoped referential integrity prevents cross-tenant hierarchies)
ALTER TABLE "sites"
  ADD CONSTRAINT "sites_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "buildings"
  ADD CONSTRAINT "buildings_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "buildings_site_id_tenant_id_fkey"
  FOREIGN KEY ("site_id", "tenant_id") REFERENCES "sites"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "floors"
  ADD CONSTRAINT "floors_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "floors_building_id_tenant_id_fkey"
  FOREIGN KEY ("building_id", "tenant_id") REFERENCES "buildings"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "rooms"
  ADD CONSTRAINT "rooms_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "rooms_floor_id_tenant_id_fkey"
  FOREIGN KEY ("floor_id", "tenant_id") REFERENCES "floors"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "facility_rows"
  ADD CONSTRAINT "facility_rows_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "facility_rows_room_id_tenant_id_fkey"
  FOREIGN KEY ("room_id", "tenant_id") REFERENCES "rooms"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "membership_site_assignments"
  ADD CONSTRAINT "membership_site_assignments_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "membership_site_assignments_membership_id_tenant_id_fkey"
  FOREIGN KEY ("membership_id", "tenant_id") REFERENCES "tenant_memberships"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "membership_site_assignments_site_id_tenant_id_fkey"
  FOREIGN KEY ("site_id", "tenant_id") REFERENCES "sites"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain Integrity CHECK Constraints
ALTER TABLE "sites"
  ADD CONSTRAINT "chk_sites_code_format"
  CHECK ("site_code" = UPPER(BTRIM("site_code")) AND "site_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  ADD CONSTRAINT "chk_sites_slug_format"
  CHECK ("slug" = LOWER(BTRIM("slug")) AND "slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  ADD CONSTRAINT "chk_sites_lat_lng_pair"
  CHECK (("latitude" IS NULL) = ("longitude" IS NULL)),
  ADD CONSTRAINT "chk_sites_coordinates_range"
  CHECK (
    ("latitude" IS NULL OR ("latitude" BETWEEN -90.0 AND 90.0))
    AND ("longitude" IS NULL OR ("longitude" BETWEEN -180.0 AND 180.0))
  ),
  ADD CONSTRAINT "chk_sites_primary_contact_email"
  CHECK (
    "primary_contact_email" IS NULL
    OR ("primary_contact_email" = LOWER(BTRIM("primary_contact_email")) AND POSITION('@' IN "primary_contact_email") > 1)
  ),
  ADD CONSTRAINT "chk_sites_area_consistency"
  CHECK (
    ("total_area_sqm" IS NULL OR "total_area_sqm" >= 0)
    AND ("usable_area_sqm" IS NULL OR "usable_area_sqm" >= 0)
    AND ("total_area_sqm" IS NULL OR "usable_area_sqm" IS NULL OR "usable_area_sqm" <= "total_area_sqm")
  ),
  ADD CONSTRAINT "chk_sites_power_consistency"
  CHECK (
    ("total_power_capacity_kw" IS NULL OR "total_power_capacity_kw" >= 0)
    AND ("available_power_capacity_kw" IS NULL OR "available_power_capacity_kw" >= 0)
    AND ("total_power_capacity_kw" IS NULL OR "available_power_capacity_kw" IS NULL OR "available_power_capacity_kw" <= "total_power_capacity_kw")
    AND ("cooling_capacity_kw" IS NULL OR "cooling_capacity_kw" >= 0)
    AND ("floor_load_capacity_kg_per_sqm" IS NULL OR "floor_load_capacity_kg_per_sqm" >= 0)
  ),
  ADD CONSTRAINT "chk_sites_suspended_at"
  CHECK ("status" <> 'SUSPENDED' OR "suspended_at" IS NOT NULL),
  ADD CONSTRAINT "chk_sites_decommissioned_at"
  CHECK ("status" <> 'DECOMMISSIONED' OR "decommissioned_at" IS NOT NULL),
  ADD CONSTRAINT "chk_sites_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

ALTER TABLE "buildings"
  ADD CONSTRAINT "chk_buildings_code_format"
  CHECK ("building_code" = UPPER(BTRIM("building_code")) AND "building_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  ADD CONSTRAINT "chk_buildings_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

ALTER TABLE "floors"
  ADD CONSTRAINT "chk_floors_code_format"
  CHECK ("floor_code" = UPPER(BTRIM("floor_code")) AND "floor_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  ADD CONSTRAINT "chk_floors_level_range"
  CHECK ("floor_level" BETWEEN -50.0 AND 250.0),
  ADD CONSTRAINT "chk_floors_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

ALTER TABLE "rooms"
  ADD CONSTRAINT "chk_rooms_code_format"
  CHECK ("room_code" = UPPER(BTRIM("room_code")) AND "room_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  ADD CONSTRAINT "chk_rooms_area_nonneg"
  CHECK ("area_sqm" IS NULL OR "area_sqm" >= 0),
  ADD CONSTRAINT "chk_rooms_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

ALTER TABLE "facility_rows"
  ADD CONSTRAINT "chk_facility_rows_code_format"
  CHECK ("row_code" = UPPER(BTRIM("row_code")) AND "row_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
  ADD CONSTRAINT "chk_facility_rows_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

-- Strict Forced Row-Level Security on All Tenant-Owned Facility Tables
ALTER TABLE "sites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sites" FORCE ROW LEVEL SECURITY;

CREATE POLICY "sites_select_policy" ON "sites" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "sites_insert_policy" ON "sites" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "sites_update_policy" ON "sites" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "sites_delete_policy" ON "sites" FOR DELETE USING (false);

ALTER TABLE "buildings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "buildings" FORCE ROW LEVEL SECURITY;

CREATE POLICY "buildings_select_policy" ON "buildings" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "buildings_insert_policy" ON "buildings" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "sites" s
      WHERE s."id" = "buildings"."site_id" AND s."tenant_id" = "buildings"."tenant_id"
    )
  );

CREATE POLICY "buildings_update_policy" ON "buildings" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "buildings_delete_policy" ON "buildings" FOR DELETE USING (false);

ALTER TABLE "floors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "floors" FORCE ROW LEVEL SECURITY;

CREATE POLICY "floors_select_policy" ON "floors" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floors_insert_policy" ON "floors" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "buildings" b
      WHERE b."id" = "floors"."building_id" AND b."tenant_id" = "floors"."tenant_id"
    )
  );

CREATE POLICY "floors_update_policy" ON "floors" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floors_delete_policy" ON "floors" FOR DELETE USING (false);

ALTER TABLE "rooms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rooms" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rooms_select_policy" ON "rooms" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "rooms_insert_policy" ON "rooms" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floors" f
      WHERE f."id" = "rooms"."floor_id" AND f."tenant_id" = "rooms"."tenant_id"
    )
  );

CREATE POLICY "rooms_update_policy" ON "rooms" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "rooms_delete_policy" ON "rooms" FOR DELETE USING (false);

ALTER TABLE "facility_rows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "facility_rows" FORCE ROW LEVEL SECURITY;

CREATE POLICY "facility_rows_select_policy" ON "facility_rows" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "facility_rows_insert_policy" ON "facility_rows" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "rooms" rm
      WHERE rm."id" = "facility_rows"."room_id" AND rm."tenant_id" = "facility_rows"."tenant_id"
    )
  );

CREATE POLICY "facility_rows_update_policy" ON "facility_rows" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "facility_rows_delete_policy" ON "facility_rows" FOR DELETE USING (false);

ALTER TABLE "membership_site_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membership_site_assignments" FORCE ROW LEVEL SECURITY;

CREATE POLICY "membership_site_assignments_select_policy" ON "membership_site_assignments" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "membership_site_assignments_insert_policy" ON "membership_site_assignments" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "membership_site_assignments_delete_policy" ON "membership_site_assignments" FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- Extend Canonical RBAC Permission Catalog with Module 04 Granular Facility Permissions
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at")
VALUES
  ('c60f4a10-1b21-4d0e-9b11-110000000001', 'sites:manage', 'sites', 'manage', 'Administer site operational settings and facility policies', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000002', 'sites:suspend', 'sites', 'suspend', 'Suspend or resume data center site operational availability', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000003', 'sites:archive', 'sites', 'archive', 'Decommission or archive data center sites while retaining history', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000004', 'sites:contacts:read', 'sites', 'contacts:read', 'View primary and emergency site contact details', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000005', 'buildings:read', 'buildings', 'read', 'View buildings within authorized data center sites', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000006', 'buildings:create', 'buildings', 'create', 'Create buildings under data center sites', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000007', 'buildings:update', 'buildings', 'update', 'Update building configuration and lifecycle state', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000008', 'floors:read', 'floors', 'read', 'View building floors and level layouts', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000009', 'floors:create', 'floors', 'create', 'Create floors within data center buildings', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000010', 'floors:update', 'floors', 'update', 'Update floor metadata and lifecycle state', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000011', 'rooms:read', 'rooms', 'read', 'View rooms, data halls, meet-me, electrical, and cooling rooms', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000012', 'rooms:create', 'rooms', 'create', 'Create rooms and data halls on building floors', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000013', 'rooms:update', 'rooms', 'update', 'Update room metadata, area, and operational status', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000014', 'rows:read', 'rows', 'read', 'View physical cabinet rows inside rooms and data halls', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000015', 'rows:create', 'rows', 'create', 'Create physical cabinet rows inside rooms', CURRENT_TIMESTAMP),
  ('c60f4a10-1b21-4d0e-9b11-110000000016', 'rows:update', 'rows', 'update', 'Update physical row orientation, naming, and operational status', CURRENT_TIMESTAMP)
ON CONFLICT ("permission_key") DO NOTHING;

-- Attach new facility permissions deterministically to built-in System Role Templates
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'sites:manage', 'sites:suspend', 'sites:archive', 'sites:contacts:read',
  'buildings:read', 'buildings:create', 'buildings:update',
  'floors:read', 'floors:create', 'floors:update',
  'rooms:read', 'rooms:create', 'rooms:update',
  'rows:read', 'rows:create', 'rows:update'
)
WHERE r."is_system_role" = true
  AND r."slug" IN ('organization_owner', 'organization_admin', 'data_center_manager')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'sites:manage', 'sites:suspend', 'sites:contacts:read',
  'buildings:read', 'buildings:create', 'buildings:update',
  'floors:read', 'floors:create', 'floors:update',
  'rooms:read', 'rooms:create', 'rooms:update',
  'rows:read', 'rows:create', 'rows:update'
)
WHERE r."is_system_role" = true AND r."slug" = 'facility_admin'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'sites:contacts:read', 'buildings:read', 'floors:read', 'rooms:read', 'rows:read'
)
WHERE r."is_system_role" = true AND r."slug" = 'operations_manager'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'buildings:read', 'floors:read', 'rooms:read', 'rows:read'
)
WHERE r."is_system_role" = true
  AND r."slug" IN ('noc_engineer', 'on_site_technician', 'auditor', 'read_only_user')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Least-Privilege Runtime Role Grants (`dcam_app` cannot execute DELETE on facility hierarchy tables)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "sites",
      "buildings",
      "floors",
      "rooms",
      "facility_rows"
    TO dcam_app;
    GRANT SELECT, INSERT, DELETE ON TABLE "membership_site_assignments" TO dcam_app;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;
    END IF;
  END IF;
END
$$;
