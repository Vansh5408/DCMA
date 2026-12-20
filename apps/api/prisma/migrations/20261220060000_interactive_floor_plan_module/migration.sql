-- DCAM Module 05: Interactive Floor Plan Management & Visual Editor
-- Establishes tenant-scoped spatial FloorPlan, immutable FloorPlanVersion, and FloorPlanElement
-- tables linked cleanly to existing Floor, Room, and FacilityRow entities without duplication.

-- CreateEnum
CREATE TYPE "FloorPlanStatus" AS ENUM (
  'DRAFT',
  'PUBLISHED',
  'ARCHIVED'
);

CREATE TYPE "FloorPlanVersionStatus" AS ENUM (
  'DRAFT',
  'PUBLISHED',
  'ARCHIVED'
);

CREATE TYPE "FloorPlanMeasurementUnit" AS ENUM (
  'METERS',
  'FEET'
);

CREATE TYPE "FloorPlanElementType" AS ENUM (
  'ROOM',
  'WALL',
  'DOOR',
  'WINDOW',
  'COLUMN',
  'AISLE',
  'RESTRICTED_ZONE',
  'UTILITY_ZONE',
  'ANNOTATION',
  'ROW_OUTLINE'
);

CREATE TYPE "FloorPlanShapeType" AS ENUM (
  'RECTANGLE',
  'POLYGON',
  'LINE',
  'POINT'
);

-- CreateTable
CREATE TABLE "floor_plans" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "floor_id" UUID NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "description" VARCHAR(1000),
  "status" "FloorPlanStatus" NOT NULL DEFAULT 'DRAFT',
  "measurement_unit" "FloorPlanMeasurementUnit" NOT NULL DEFAULT 'METERS',
  "width_meters" DECIMAL(10, 3) NOT NULL,
  "height_meters" DECIMAL(10, 3) NOT NULL,
  "grid_size_meters" DECIMAL(6, 3) NOT NULL DEFAULT 1.000,
  "published_version_id" UUID,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "floor_plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "floor_plan_versions" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "floor_plan_id" UUID NOT NULL,
  "version_number" INTEGER NOT NULL,
  "status" "FloorPlanVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "description" VARCHAR(1000),
  "source_version_id" UUID,
  "created_by_user_id" UUID,
  "updated_by_user_id" UUID,
  "published_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "published_at" TIMESTAMPTZ(6),
  "archived_at" TIMESTAMPTZ(6),

  CONSTRAINT "floor_plan_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "floor_plan_elements" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "floor_plan_version_id" UUID NOT NULL,
  "room_id" UUID,
  "row_id" UUID,
  "element_type" "FloorPlanElementType" NOT NULL,
  "shape_type" "FloorPlanShapeType" NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "x" DECIMAL(10, 3) NOT NULL,
  "y" DECIMAL(10, 3) NOT NULL,
  "width" DECIMAL(10, 3) NOT NULL,
  "height" DECIMAL(10, 3) NOT NULL,
  "rotation" DECIMAL(7, 3) NOT NULL DEFAULT 0,
  "geometry_json" JSONB,
  "layer" VARCHAR(40) NOT NULL DEFAULT 'FACILITY',
  "z_index" INTEGER NOT NULL DEFAULT 0,
  "is_visible" BOOLEAN NOT NULL DEFAULT true,
  "is_locked" BOOLEAN NOT NULL DEFAULT false,
  "metadata_json" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "floor_plan_elements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_floor_plans_id_tenant" ON "floor_plans"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_floor_plans_floor_name" ON "floor_plans"("floor_id", "name");
CREATE UNIQUE INDEX "uq_floor_plans_floor_name_norm" ON "floor_plans"("floor_id", LOWER(BTRIM("name")));
CREATE UNIQUE INDEX "uq_floor_plans_published_version" ON "floor_plans"("published_version_id");
CREATE UNIQUE INDEX "uq_floor_plans_pub_version_tenant" ON "floor_plans"("published_version_id", "tenant_id");
CREATE INDEX "idx_floor_plans_tenant_id" ON "floor_plans"("tenant_id");
CREATE INDEX "idx_floor_plans_floor_id" ON "floor_plans"("floor_id");
CREATE INDEX "idx_floor_plans_tenant_floor_status" ON "floor_plans"("tenant_id", "floor_id", "status");

CREATE UNIQUE INDEX "uq_floor_plan_versions_id_tenant" ON "floor_plan_versions"("id", "tenant_id");
CREATE UNIQUE INDEX "uq_floor_plan_versions_plan_ver" ON "floor_plan_versions"("floor_plan_id", "version_number");
CREATE UNIQUE INDEX "uq_floor_plan_versions_one_published_per_plan"
  ON "floor_plan_versions"("floor_plan_id")
  WHERE "status" = 'PUBLISHED';
CREATE INDEX "idx_floor_plan_versions_tenant_id" ON "floor_plan_versions"("tenant_id");
CREATE INDEX "idx_floor_plan_versions_plan_id" ON "floor_plan_versions"("floor_plan_id");
CREATE INDEX "idx_floor_plan_versions_version_number" ON "floor_plan_versions"("version_number");
CREATE INDEX "idx_floor_plan_versions_tenant_plan_status" ON "floor_plan_versions"("tenant_id", "floor_plan_id", "status");

CREATE INDEX "idx_floor_plan_elements_tenant_id" ON "floor_plan_elements"("tenant_id");
CREATE INDEX "idx_floor_plan_elements_version_id" ON "floor_plan_elements"("floor_plan_version_id");
CREATE INDEX "idx_floor_plan_elements_room_id" ON "floor_plan_elements"("room_id");
CREATE INDEX "idx_floor_plan_elements_row_id" ON "floor_plan_elements"("row_id");
CREATE INDEX "idx_floor_plan_elements_tenant_ver_z" ON "floor_plan_elements"("tenant_id", "floor_plan_version_id", "z_index");

-- Prevent duplicate Room or Row visual footprints within the same FloorPlanVersion
CREATE UNIQUE INDEX "uq_fp_elements_version_room"
  ON "floor_plan_elements"("floor_plan_version_id", "room_id")
  WHERE "room_id" IS NOT NULL AND "element_type" = 'ROOM';

CREATE UNIQUE INDEX "uq_fp_elements_version_row"
  ON "floor_plan_elements"("floor_plan_version_id", "row_id")
  WHERE "row_id" IS NOT NULL AND "element_type" = 'ROW_OUTLINE';

-- AddForeignKey (composite tenant-scoped referential integrity prevents cross-tenant links)
ALTER TABLE "floor_plans"
  ADD CONSTRAINT "floor_plans_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "floor_plans_floor_id_tenant_id_fkey"
  FOREIGN KEY ("floor_id", "tenant_id") REFERENCES "floors"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "floor_plan_versions"
  ADD CONSTRAINT "floor_plan_versions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "floor_plan_versions_floor_plan_id_tenant_id_fkey"
  FOREIGN KEY ("floor_plan_id", "tenant_id") REFERENCES "floor_plans"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "floor_plans"
  ADD CONSTRAINT "floor_plans_published_version_id_tenant_id_fkey"
  FOREIGN KEY ("published_version_id", "tenant_id") REFERENCES "floor_plan_versions"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "floor_plan_elements"
  ADD CONSTRAINT "floor_plan_elements_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "floor_plan_elements_floor_plan_version_id_tenant_id_fkey"
  FOREIGN KEY ("floor_plan_version_id", "tenant_id") REFERENCES "floor_plan_versions"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "floor_plan_elements_room_id_tenant_id_fkey"
  FOREIGN KEY ("room_id", "tenant_id") REFERENCES "rooms"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "floor_plan_elements_row_id_tenant_id_fkey"
  FOREIGN KEY ("row_id", "tenant_id") REFERENCES "facility_rows"("id", "tenant_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain Integrity CHECK Constraints
ALTER TABLE "floor_plans"
  ADD CONSTRAINT "chk_floor_plans_name_nonempty"
  CHECK (CHAR_LENGTH(BTRIM("name")) >= 2),
  ADD CONSTRAINT "chk_floor_plans_dimensions"
  CHECK (
    "width_meters" > 0 AND "width_meters" <= 5000
    AND "height_meters" > 0 AND "height_meters" <= 5000
    AND "grid_size_meters" >= 0.05 AND "grid_size_meters" <= 50
  ),
  ADD CONSTRAINT "chk_floor_plans_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL),
  ADD CONSTRAINT "chk_floor_plans_published_ref"
  CHECK ("status" <> 'PUBLISHED' OR "published_version_id" IS NOT NULL);

ALTER TABLE "floor_plan_versions"
  ADD CONSTRAINT "chk_fp_versions_positive_numbers"
  CHECK ("version_number" >= 1 AND "revision" >= 1),
  ADD CONSTRAINT "chk_fp_versions_published_meta"
  CHECK ("status" <> 'PUBLISHED' OR ("published_at" IS NOT NULL AND "published_by_user_id" IS NOT NULL)),
  ADD CONSTRAINT "chk_fp_versions_archived_at"
  CHECK ("status" <> 'ARCHIVED' OR "archived_at" IS NOT NULL);

ALTER TABLE "floor_plan_elements"
  ADD CONSTRAINT "chk_fp_elements_name_nonempty"
  CHECK (CHAR_LENGTH(BTRIM("name")) >= 1),
  ADD CONSTRAINT "chk_fp_elements_dimensions"
  CHECK (
    "x" >= -5000 AND "x" <= 10000
    AND "y" >= -5000 AND "y" <= 10000
    AND "width" >= 0 AND "width" <= 5000
    AND "height" >= 0 AND "height" <= 5000
    AND "rotation" >= -360 AND "rotation" <= 360
    AND "z_index" >= -10000 AND "z_index" <= 100000
  ),
  ADD CONSTRAINT "chk_fp_elements_type_links"
  CHECK (
    ("element_type" <> 'ROOM' OR ("room_id" IS NOT NULL AND "row_id" IS NULL))
    AND ("element_type" <> 'ROW_OUTLINE' OR "row_id" IS NOT NULL)
    AND ("element_type" IN ('ROOM', 'ROW_OUTLINE') OR "row_id" IS NULL)
  );

-- Database Triggers: Enforce Published Version Immutability & Cross-Floor Parent Integrity
CREATE OR REPLACE FUNCTION public.dcam_guard_floor_plan_version_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Published or archived floor plan versions cannot be deleted.'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status" = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Archived floor plan versions are immutable.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD."status" = 'PUBLISHED' THEN
    IF NEW."status" <> 'ARCHIVED'
      OR NEW."tenant_id" <> OLD."tenant_id"
      OR NEW."floor_plan_id" <> OLD."floor_plan_id"
      OR NEW."version_number" <> OLD."version_number"
      OR NEW."revision" <> OLD."revision"
      OR NEW."description" IS DISTINCT FROM OLD."description"
      OR NEW."source_version_id" IS DISTINCT FROM OLD."source_version_id"
      OR NEW."created_by_user_id" IS DISTINCT FROM OLD."created_by_user_id"
      OR NEW."published_by_user_id" IS DISTINCT FROM OLD."published_by_user_id"
      OR NEW."published_at" IS DISTINCT FROM OLD."published_at"
    THEN
      RAISE EXCEPTION 'Published floor plan versions are immutable and can only transition to ARCHIVED.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_floor_plan_versions_immutable"
  BEFORE UPDATE OR DELETE ON "floor_plan_versions"
  FOR EACH ROW
  EXECUTE FUNCTION public.dcam_guard_floor_plan_version_immutability();

CREATE OR REPLACE FUNCTION public.dcam_guard_floor_plan_element_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_version_status "FloorPlanVersionStatus";
  v_floor_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT v."status" INTO v_version_status
    FROM "floor_plan_versions" v
    WHERE v."id" = OLD."floor_plan_version_id"
      AND v."tenant_id" = OLD."tenant_id";

    IF v_version_status IS NULL OR v_version_status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Elements belonging to published or archived floor plan versions cannot be deleted.'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  SELECT v."status", fp."floor_id"
  INTO v_version_status, v_floor_id
  FROM "floor_plan_versions" v
  INNER JOIN "floor_plans" fp
    ON fp."id" = v."floor_plan_id" AND fp."tenant_id" = v."tenant_id"
  WHERE v."id" = NEW."floor_plan_version_id"
    AND v."tenant_id" = NEW."tenant_id";

  IF v_version_status IS NULL OR v_version_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Elements can only be created or modified inside DRAFT floor plan versions.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW."room_id" IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM "rooms" rm
      WHERE rm."id" = NEW."room_id"
        AND rm."tenant_id" = NEW."tenant_id"
        AND rm."floor_id" = v_floor_id
    ) THEN
      RAISE EXCEPTION 'Linked room does not belong to this floor plan floor and tenant.'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  IF NEW."row_id" IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM "facility_rows" rw
      INNER JOIN "rooms" rm
        ON rm."id" = rw."room_id" AND rm."tenant_id" = rw."tenant_id"
      WHERE rw."id" = NEW."row_id"
        AND rw."tenant_id" = NEW."tenant_id"
        AND rm."floor_id" = v_floor_id
        AND (NEW."room_id" IS NULL OR rw."room_id" = NEW."room_id")
    ) THEN
      RAISE EXCEPTION 'Linked row does not belong to the linked room, floor, and tenant.'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_floor_plan_elements_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "floor_plan_elements"
  FOR EACH ROW
  EXECUTE FUNCTION public.dcam_guard_floor_plan_element_mutations();

-- Strict Forced Row-Level Security on All Floor Plan Tables
ALTER TABLE "floor_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "floor_plans" FORCE ROW LEVEL SECURITY;

CREATE POLICY "floor_plans_select_policy" ON "floor_plans" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floor_plans_insert_policy" ON "floor_plans" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floors" fl
      WHERE fl."id" = "floor_plans"."floor_id" AND fl."tenant_id" = "floor_plans"."tenant_id"
    )
  );

CREATE POLICY "floor_plans_update_policy" ON "floor_plans" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floor_plans_delete_policy" ON "floor_plans" FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND "published_version_id" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "floor_plan_versions" v
      WHERE v."floor_plan_id" = "floor_plans"."id"
        AND v."status" <> 'DRAFT'
    )
  );

ALTER TABLE "floor_plan_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "floor_plan_versions" FORCE ROW LEVEL SECURITY;

CREATE POLICY "floor_plan_versions_select_policy" ON "floor_plan_versions" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floor_plan_versions_insert_policy" ON "floor_plan_versions" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floor_plans" fp
      WHERE fp."id" = "floor_plan_versions"."floor_plan_id"
        AND fp."tenant_id" = "floor_plan_versions"."tenant_id"
    )
  );

CREATE POLICY "floor_plan_versions_update_policy" ON "floor_plan_versions" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND "status" IN ('DRAFT', 'PUBLISHED')
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floor_plan_versions_delete_policy" ON "floor_plan_versions" FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND "status" = 'DRAFT'
  );

ALTER TABLE "floor_plan_elements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "floor_plan_elements" FORCE ROW LEVEL SECURITY;

CREATE POLICY "floor_plan_elements_select_policy" ON "floor_plan_elements" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "floor_plan_elements_insert_policy" ON "floor_plan_elements" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floor_plan_versions" v
      WHERE v."id" = "floor_plan_elements"."floor_plan_version_id"
        AND v."tenant_id" = "floor_plan_elements"."tenant_id"
        AND v."status" = 'DRAFT'
    )
  );

CREATE POLICY "floor_plan_elements_update_policy" ON "floor_plan_elements" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floor_plan_versions" v
      WHERE v."id" = "floor_plan_elements"."floor_plan_version_id"
        AND v."tenant_id" = "floor_plan_elements"."tenant_id"
        AND v."status" = 'DRAFT'
    )
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floor_plan_versions" v
      WHERE v."id" = "floor_plan_elements"."floor_plan_version_id"
        AND v."tenant_id" = "floor_plan_elements"."tenant_id"
        AND v."status" = 'DRAFT'
    )
  );

CREATE POLICY "floor_plan_elements_delete_policy" ON "floor_plan_elements" FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "floor_plan_versions" v
      WHERE v."id" = "floor_plan_elements"."floor_plan_version_id"
        AND v."tenant_id" = "floor_plan_elements"."tenant_id"
        AND v."status" = 'DRAFT'
    )
  );

-- Extend Canonical RBAC Permission Catalog with Module 05 Publish & Export Permissions
INSERT INTO "permissions" ("id", "permission_key", "module", "action", "description", "updated_at")
VALUES
  ('c60f5b20-2c31-4e1f-9c22-110000000001', 'floor_plans:publish', 'floor_plans', 'publish', 'Publish validated draft floor plan versions as official layouts', CURRENT_TIMESTAMP),
  ('c60f5b20-2c31-4e1f-9c22-110000000002', 'floor_plans:export', 'floor_plans', 'export', 'Export floor plan vector layouts (SVG)', CURRENT_TIMESTAMP)
ON CONFLICT ("permission_key") DO NOTHING;

-- Attach Module 05 permissions deterministically to built-in System Role Templates
INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'floor_plans:delete',
  'floor_plans:publish',
  'floor_plans:export'
)
WHERE r."is_system_role" = true
  AND r."slug" IN ('organization_owner', 'organization_admin', 'data_center_manager')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'floor_plans:publish',
  'floor_plans:export'
)
WHERE r."is_system_role" = true
  AND r."slug" = 'facility_admin'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "tenant_id")
SELECT md5(r."id"::text || ':' || p."id"::text)::uuid, r."id", p."id", NULL
FROM "roles" r
INNER JOIN "permissions" p ON p."permission_key" IN (
  'floor_plans:export'
)
WHERE r."is_system_role" = true
  AND r."slug" IN ('operations_manager', 'auditor')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Least-Privilege Runtime Role Grants (`dcam_app` receives scoped permissions enforced by RLS + immutability triggers)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "floor_plans",
      "floor_plan_versions",
      "floor_plan_elements"
    TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_guard_floor_plan_version_immutability() TO dcam_app;
    GRANT EXECUTE ON FUNCTION public.dcam_guard_floor_plan_element_mutations() TO dcam_app;
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;
    END IF;
  END IF;
END
$$;
