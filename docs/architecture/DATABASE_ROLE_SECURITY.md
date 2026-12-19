# DCAM — PostgreSQL Database Role Security

> **Phase:** Phase 2B (Prompt 04)
> **Provisioning Templates:**
>
> - Local Docker: [init-roles.sql](file:///c:/Users/jinda/Desktop/dcam/infrastructure/docker/postgres/init-roles.sql)
> - Staging / Production Reference: [provision-roles.sql](file:///c:/Users/jinda/Desktop/dcam/infrastructure/docker/postgres/provision-roles.sql)
> - Prisma Migration Config: [prisma.config.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma.config.ts)

---

## 1. Principle of Least Privilege & Role Separation

PostgreSQL Row-Level Security is bypassed automatically by any role holding `SUPERUSER` or `BYPASSRLS`, and by table owners unless `FORCE ROW LEVEL SECURITY` is enabled. DCAM strictly separates database privileges into two distinct roles:

| Role            | Purpose                                     | Superuser | `BYPASSRLS` | Owns Tables | Allowed Privileges                                                                                |
| :-------------- | :------------------------------------------ | :-------: | :---------: | :---------: | :------------------------------------------------------------------------------------------------ |
| `dcam_migrator` | Schema DDL & `prisma migrate deploy`        |   `No`    |    `No`     |    `Yes`    | Schema `public` ownership, DDL (`CREATE`, `ALTER`), manages `_prisma_migrations`                  |
| `dcam_app`      | Runtime API (`apps/api`) & worker processes |   `No`    |    `No`     |    `No`     | `CONNECT`, `USAGE ON SCHEMA public`, DML (`SELECT, INSERT, UPDATE, DELETE`) on operational tables |

### Critical Runtime Role Constraints (`dcam_app`)

The runtime application role (`dcam_app`) MUST satisfy every constraint below:

1. `NOSUPERUSER` (not a PostgreSQL superuser).
2. `NOBYPASSRLS` (cannot bypass RLS policies).
3. `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`.
4. Does **not** own `public` schema or any protected application table (therefore cannot execute `ALTER TABLE ... DISABLE ROW LEVEL SECURITY` or alter policies).
5. Cannot create objects in `public` (`REVOKE CREATE ON SCHEMA public FROM PUBLIC` and `dcam_app`).
6. Has zero privileges on `_prisma_migrations` (`REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app`).

---

## 2. Migration vs. Runtime Connection Configuration

- **Runtime (`DATABASE_URL`):** Used by `apps/api` (`PrismaService`). Must always authenticate as `dcam_app` in staging and production ([.env.production.example](file:///c:/Users/jinda/Desktop/dcam/apps/api/.env.production.example)).
- **Migrations (`MIGRATION_DATABASE_URL`):** `apps/api/prisma.config.ts` checks `MIGRATION_DATABASE_URL` before falling back to `DATABASE_URL`. In CI/CD deployment pipelines, set `MIGRATION_DATABASE_URL` only for the `prisma migrate deploy` step using `dcam_migrator`, and never inject migration credentials into the runtime API container.

---

## 3. Required Provisioning SQL (Staging / Production / Managed RDS)

Run [provision-roles.sql](file:///c:/Users/jinda/Desktop/dcam/infrastructure/docker/postgres/provision-roles.sql) with secrets injected from AWS Secrets Manager / KMS:

```sql
CREATE ROLE dcam_migrator LOGIN PASSWORD 'REPLACE_MIGRATOR_PASSWORD'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;

CREATE ROLE dcam_app LOGIN PASSWORD 'REPLACE_RUNTIME_APP_PASSWORD'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO dcam_migrator;
GRANT USAGE ON SCHEMA public TO dcam_app;
REVOKE CREATE ON SCHEMA public FROM dcam_app;

ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO dcam_app;
```

_(For existing tables created prior to running `ALTER DEFAULT PRIVILEGES`, run explicit `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ... TO dcam_app` and `REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app`—included idempotently in [20261220010000_tenant_rls_foundation](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma/migrations/20261220010000_tenant_rls_foundation/migration.sql).)_

---

## 4. Verification Queries & Local Environment Notes

Verify role flags and RLS enforcement on any target PostgreSQL instance:

```sql
SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin
FROM pg_roles
WHERE rolname IN ('dcam_migrator', 'dcam_app');

SELECT t.tablename, t.tableowner, c.relrowsecurity, c.relforcerowsecurity
FROM pg_tables t
JOIN pg_class c ON c.relname = t.tablename
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.schemaname
WHERE t.schemaname = 'public' AND t.tablename = 'tenant_memberships';
```

### Environment Limitations & Honesty Policy

- Real RLS enforcement and role non-bypass guarantees require a live PostgreSQL instance where `dcam_app` exists as `NOSUPERUSER NOBYPASSRLS` and does not own tables.
- If a local workstation lacks a running PostgreSQL server (e.g., Docker Desktop daemon offline), `pnpm --filter @dcam/api test:db` cannot verify PostgreSQL RLS locally and those runtime database assertions must be reported as **unverified locally** until executed in Docker or CI (`database-integration` job in `.github/workflows/ci.yml`).
