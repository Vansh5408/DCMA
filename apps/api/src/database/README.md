# `apps/api/src/database`

Provides PostgreSQL, Prisma ORM, and tenant-scoped transaction infrastructure:

- `prisma.module.ts`: Global `PrismaModule` exporting a single shared `PrismaService` and `TenantTransactionService`.
- `prisma.service.ts`: Injectable `PrismaClient` (`@prisma/adapter-pg` + bounded `pg.Pool`) with startup validation, `checkHealth()` probe, and `onModuleDestroy()` graceful pool shutdown.
- `tenant-transaction.service.ts`: Transaction-local PostgreSQL RLS context manager (`withTenantContext` / `runInTenantTx`) setting `app.current_user_id` and `app.current_tenant_id` via parameterized `set_config(..., true)`.
- `tenant-scoped-repository.base.ts`: Reusable abstract repository pattern for future tenant-owned DCAM modules (Sites, Racks, Assets, Clients, Cables, Maintenance).
- `rls.constants.ts`: Canonical PostgreSQL GUC names and SQLSTATE constants.
- `database.utils.ts`: Email/slug normalization, credential-redacting URL formatter, and safe Prisma/PostgreSQL error translation (including `42501` RLS policy violations).
