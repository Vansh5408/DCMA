# DCAM — Database Modeling & Integration Conventions

> **Phase:** Phase 2 (Prompt 03)
> **Scope:** Binding rules for all current and future Prisma models, PostgreSQL migrations, and NestJS database access.

---

## 1. Data Modeling Standards

1. **Consistent UUIDv7 Primary Keys:** Every entity uses `@id @default(uuid(7)) @db.Uuid` stored as native PostgreSQL `UUID` for sequential B-tree locality without exposing auto-increment sequences.
2. **Explicit Foreign Keys & Constraint Names:** Declare explicit `references`, `onDelete`, `onUpdate`, and deterministic `map:` names on constraints and indexes (`uq_*`, `idx_*`, `chk_*`).
3. **Avoid Destructive Cascades:** Default to `onDelete: Restrict` on operational/identity relationships (`Tenant`, `User`, `Rack`, `Asset`, `WorkOrder`, `Invoice`) so deleting a parent cannot silently wipe operational audit history.
4. **Archival Over Permanent Deletion:** Prefer `status` lifecycle states (`ARCHIVED`, `DEACTIVATED`) and `archived_at TIMESTAMPTZ` over hard deletes on master records.
5. **UTC Timestamps Everywhere:** Use `@db.Timestamptz(6)` for all timestamp columns (`created_at`, `updated_at`, lifecycle timestamps).
6. **Decimal & Integer Precision (No Floats):**
   - Physical rack/equipment dimensions & weights: integer millimeters (`depth_mm INT`), integer grams (`weight_grams INT`), integer watts/milliwatts (`rated_power_watts INT`).
   - Electrical measurements (amps/volts/kW/PUE): `Decimal` (`NUMERIC(10, 2)` / `NUMERIC(8, 2)`).
   - Financial & commercial amounts: `Decimal` (`NUMERIC(14, 4)`) paired with ISO-4217 `currency_code CHAR(3)`.
   - Never use IEEE-754 floating-point `Float` for money, power billing, or U-slot geometry.
7. **Database-Level Integrity:** Enforce uniqueness (`uq_*`), normalized case/format invariants (`chk_*` + functional indexes), and lifecycle state checks in PostgreSQL DDL—never rely solely on frontend or Prisma TypeScript input types.
8. **Avoid Unnecessary Nullables & Stale Derived Columns:** Default non-optional states cleanly; compute counts/headroom dynamically or maintain explicitly documented rollup projections rather than storing stale derived values in transactional tables.
9. **Indexing Discipline:** Index frequently filtered columns (`status`, `created_at`) and lead all multi-tenant composite indexes with `tenant_id` (e.g., `(tenant_id, site_id, status)`).
10. **Multi-Record Transactions:** Wrap multi-entity mutations (`Tenant` + initial `TenantMembership`, rack placement + asset status + lifecycle event) inside `prisma.$transaction(...)`.

---

## 2. NestJS Integration & Connection Pooling Standards

- **Single Shared Instance:** Only `PrismaService` (exported globally by `PrismaModule`) instantiates `PrismaClient` and `pg.Pool`. Modules must never instantiate `new PrismaClient()` or raw `Pool` instances.
- **Driver Adapter & Pool Sizing:** `PrismaService` uses `@prisma/adapter-pg` backed by a bounded `pg.Pool` (`DATABASE_POOL_MAX`, `DATABASE_POOL_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`).
- **Lifecycle & Graceful Shutdown:** `PrismaService` implements `OnModuleInit` (connecting & verifying `SELECT 1` when `DATABASE_URL` is configured) and `OnModuleDestroy` (calling `$disconnect()` and `pool.end()` cleanly).
- **Credential Hygiene:** `redactDatabaseUrl()` strips username and password before logging pool diagnostics. Unconfigured or unreachable DB states are surfaced safely via `HealthService` (`unconfigured` / `unavailable`) and `mapDatabaseError()` (`503 SERVICE_UNAVAILABLE`).
- **Separation of Concerns:** Keep Prisma client plumbing in `apps/api/src/database/` and domain rules in `apps/api/src/modules/*`.
