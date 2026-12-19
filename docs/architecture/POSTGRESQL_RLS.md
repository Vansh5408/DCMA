# DCAM — PostgreSQL Row-Level Security (RLS) Specification

> **Phase:** Phase 2B (Prompt 04)
> **Migration:** [20261220010000_tenant_rls_foundation](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma/migrations/20261220010000_tenant_rls_foundation/migration.sql)
> **Constants:** [rls.constants.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/database/rls.constants.ts)

---

## 1. Transaction-Local Context Convention

DCAM standardizes on two PostgreSQL transaction-local GUC settings:

| Setting Name            | Type   | Scope             | Purpose                                                   |
| :---------------------- | :----- | :---------------- | :-------------------------------------------------------- |
| `app.current_user_id`   | `UUID` | Transaction-local | Verified authenticated user ID (`AuthenticatedPrincipal`) |
| `app.current_tenant_id` | `UUID` | Transaction-local | Membership-verified active `Tenant.id`                    |

All runtime queries set these via **parameterized** `set_config(..., true)`:

```sql
SELECT
  set_config('app.current_user_id', $1, true),
  set_config('app.current_tenant_id', $2, true);
```

Setting `is_local = true` behaves identically to `SET LOCAL`: settings automatically clear upon `COMMIT` or `ROLLBACK` and never persist across pooled connections. Untrusted values are never interpolated into raw SQL.

### Fail-Closed GUC Helper (`public.dcam_current_setting_uuid`)

Direct casts such as `current_setting('app.current_tenant_id', true)::uuid` throw `22P02` (`invalid input syntax for type uuid`) when a session variable is set to an empty string `''`. DCAM therefore enforces a fail-closed SQL helper:

```sql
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
```

- Unset (`NULL`), empty (`''`), whitespace-only, or malformed values evaluate to `NULL::uuid`, causing RLS predicates to evaluate false (**0 rows returned** on reads/updates/deletes and **`42501` RLS violation** on inserts/check failures).

---

## 2. Implemented Policies on `tenant_memberships`

`tenant_memberships` enables both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` (enforcing RLS even on table owners without `SUPERUSER`/`BYPASSRLS`):

- **`tenant_memberships_select_policy` (`FOR SELECT`):**
  `USING ("tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id') AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id'))`
- **`tenant_memberships_insert_policy` (`FOR INSERT`):**
  `WITH CHECK ("tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id') AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id'))`
- **`tenant_memberships_update_policy` (`FOR UPDATE`):**
  Enforces both `USING` and `WITH CHECK` on `tenant_id` and `user_id` so rows from other organizations/users cannot be updated and `tenant_id` / `user_id` cannot be reassigned.
- **`tenant_memberships_delete_policy` (`FOR DELETE`):**
  `USING ("tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id') AND "user_id" = public.dcam_current_setting_uuid('app.current_user_id'))`

### Why `users` and `tenants` Do Not Use Tenant-Only RLS

- **`users` (`User`):** Represents a global human identity across multiple customer organizations. Authentication (lookup by normalized email during login) occurs before an active tenant is chosen. Applying single-tenant RLS to `users` would break multi-organization login and cross-org identity uniqueness (`uq_users_email_normalized`).
- **`tenants` (`Tenant`):** Represents the root tenant registry (`slug` uniqueness and existence checks during membership verification). Access to `tenants` metadata is gated by application membership validation and future RBAC policies rather than row-level `tenant_id` self-filtering.

---

## 3. Standard Migration Pattern for Future Tenant-Owned Tables

Every future tenant-owned business table (`sites`, `buildings`, `rooms`, `racks`, `assets`, `clients`, `contracts`, `maintenance_records`, `cables`, `work_orders`, `reports`, `attachments`, `notifications`) MUST include the following migration template:

```sql
-- 1. Table definition with explicit tenant_id foreign key (ON DELETE RESTRICT)
CREATE TABLE "<table_name>" (
  "id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  -- domain columns...
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "<table_name>_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "<table_name>_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

-- 2. Tenant-leading indexes
CREATE INDEX "idx_<table_name>_tenant_id" ON "<table_name>"("tenant_id");

-- 3. Enable and force Row-Level Security
ALTER TABLE "<table_name>" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "<table_name>" FORCE ROW LEVEL SECURITY;

-- 4. Explicit SELECT / INSERT / UPDATE / DELETE policies
CREATE POLICY "<table_name>_select_policy" ON "<table_name>" FOR SELECT
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "<table_name>_insert_policy" ON "<table_name>" FOR INSERT
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "<table_name>_update_policy" ON "<table_name>" FOR UPDATE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  )
  WITH CHECK (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

CREATE POLICY "<table_name>_delete_policy" ON "<table_name>" FOR DELETE
  USING (
    "tenant_id" = public.dcam_current_setting_uuid('app.current_tenant_id')
    AND public.dcam_current_setting_uuid('app.current_user_id') IS NOT NULL
  );

-- 5. Least-privilege runtime role grants
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "<table_name>" TO dcam_app;
  END IF;
END
$$;
```

_(Note: When `Client Portal` and `Site Scope` RBAC rules are introduced in later phases, `USING`/`WITH CHECK` predicates will extend cleanly with optional `client_id` and `site_id` GUC checks.)_

---

## 4. Verification Procedures

Real PostgreSQL RLS tests live in [tenant-rls.db-spec.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/test/tenant-rls.db-spec.ts) and run via:

```bash
pnpm --filter @dcam/api test:db
```

These tests execute against an isolated `*test*` database connecting as the restricted non-owner `dcam_app` (`NOSUPERUSER`, `NOBYPASSRLS`) role to verify read/write/update/delete isolation, unset/mismatched context denial, rollback cleanup, and concurrent pool isolation.
