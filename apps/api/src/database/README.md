# `apps/api/src/database`

Provides PostgreSQL and Prisma ORM infrastructure:

- `prisma.module.ts`: Global `PrismaModule` exporting a single shared `PrismaService`.
- `prisma.service.ts`: Injectable `PrismaClient` (`@prisma/adapter-pg` + bounded `pg.Pool`) with startup validation, `checkHealth()` probe, and `onModuleDestroy()` graceful pool shutdown.
- `database.utils.ts`: Email/slug normalization, credential-redacting URL formatter, and safe Prisma/PostgreSQL error translation.
