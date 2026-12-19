# DCAM — Database Migrations & Lifecycle Management

> **Phase:** Phase 2 (Prompt 03)
> **Prisma CLI & Config:** [prisma.config.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma.config.ts)

---

## 1. Migration Artifacts

| Artifact                                                                                                                                                                      | Purpose                                                                                                                                                             |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [schema.prisma](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma/schema.prisma)                                                                                            | Authoritative Prisma schema (PostgreSQL provider, CJS generated client output to `src/generated/prisma`).                                                           |
| [migration_lock.toml](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma/migrations/migration_lock.toml)                                                                     | Locks provider to `postgresql`.                                                                                                                                     |
| [20261220000000_init_foundation_entities/migration.sql](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma/migrations/20261220000000_init_foundation_entities/migration.sql) | Initial baseline DDL generated via `prisma migrate diff --from-empty --to-schema` plus PostgreSQL `CHECK` constraints and normalized email functional unique index. |
| [init-roles.sql](file:///c:/Users/jinda/Desktop/dcam/infrastructure/docker/postgres/init-roles.sql)                                                                           | Local Docker init script creating `dcam_test` database and least-privilege non-superuser `dcam_app` (`NOBYPASSRLS`) role.                                           |

---

## 2. Migration Rules & Safety Controls

1. **Version-Controlled SQL Only:** Every schema change must produce an inspected, committed SQL migration directory under `apps/api/prisma/migrations/<timestamp>_<descriptive_name>/migration.sql`.
2. **No `prisma db push` in Shared Environments:** Never use `prisma db push` or forced synchronization against staging or production databases.
3. **No Destructive Resets:** Never execute `prisma migrate reset` or destructive `DROP TABLE` / `DROP COLUMN` statements on unknown, shared, or production databases. Use expand-and-contract migrations across releases.
4. **Target Verification Checklist Before Running Migrations:**
   - Confirm `DATABASE_URL` targets a disposable local or isolated CI test database (e.g., `dcam_dev` or `dcam_test`).
   - Confirm no production host or credentials are loaded in shell environment variables.
   - Review `migration.sql` line by line before executing `prisma migrate deploy`.
5. **Least-Privilege Runtime vs. Migrator Roles:**
   - Migrations execute under `dcam_migrator` (table owner, DDL privileges).
   - Runtime API connects under `dcam_app` (`NOSUPERUSER`, `NOBYPASSRLS`) in production templates ([.env.production.example](file:///c:/Users/jinda/Desktop/dcam/apps/api/.env.production.example)).

---

## 3. Local & CI Commands

```bash
# Validate Prisma schema syntax (offline)
pnpm --filter @dcam/api prisma:validate

# Regenerate Prisma Client into apps/api/src/generated/prisma (offline)
pnpm --filter @dcam/api prisma:generate

# Start local PostgreSQL container (requires Docker Desktop running)
docker compose -f infrastructure/docker/docker-compose.yml up -d postgres

# Apply committed migrations to local/test PostgreSQL
pnpm --filter @dcam/api prisma:migrate:deploy

# Inspect migration status
pnpm --filter @dcam/api prisma:migrate:status

# Run real PostgreSQL migration, constraint, and transaction tests against dcam_test
pnpm --filter @dcam/api test:db
```

### Verification Status

- **Offline Checks Verified:** `prisma validate`, `prisma generate`, and `prisma migrate diff --from-empty --to-schema --script` succeeded cleanly.
- **Live Migration Execution:** Pending on local workstation because Docker Desktop was offline and no PostgreSQL daemon was running on port `5432`. GitHub Actions `.github/workflows/ci.yml` (`database-integration` job) provisions `postgres:17-bookworm` automatically on pull requests to execute `prisma:migrate:deploy`, `prisma:migrate:status`, and `test:db`.
