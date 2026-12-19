# DCAM — Data Center Asset Management Platform

> **Current Phase:** **Phase 3 (Prompt 05) — Enterprise Authentication, Sessions & Tenant-Scoped RBAC Implemented**
> **Implementation Scope:** `pnpm` workspace monorepo, Next.js 16 frontend (`apps/web`) with cookie/CSRF auth flows, organization switcher & session manager, NestJS 12 REST API (`apps/api`), Prisma ORM `7.10.1` (`@prisma/adapter-pg`), identity/session/RBAC models (`User`, `UserCredential`, `AuthSession`, `RefreshToken`, `PasswordResetToken`, `EmailVerificationToken`, `Role`, `Permission`, `RolePermission`, `MembershipRole`), Argon2id hashing, JWT + opaque refresh rotation with reuse detection, CSRF & rate limiting, 88-permission catalog across 25 modules with 11 system roles, PostgreSQL RLS, and Vitest/Jest/Supertest/Playwright QA harnesses.
> **Deferred Scope:** MFA & OIDC SSO (future IAM task), AuditEvent DB persistence (Phase 11), and DCAM domain business modules (Phases 4–15).

---

## Quick Start

```bash
# 1. Install dependencies (Node.js >= 24.11.1, pnpm 11.14.0)
pnpm install

# 2. Start frontend (http://localhost:3000) — no database required
pnpm dev:web

# 3. Start backend API (http://localhost:4000/api/v1/health & /api/docs)
pnpm dev:api

# Or run both together:
pnpm dev
```

---

## Verification & Build Commands

```bash
pnpm verify:env     # Validate .env.example templates and secret hygiene
pnpm format:check   # Verify Prettier formatting
pnpm typecheck      # Build contracts and run strict TypeScript checks
pnpm lint           # Run ESLint across contracts, API, and web
pnpm test           # Run Vitest (contracts & web) and Jest/Supertest (api)
pnpm test:cov       # Run tests with coverage reports
pnpm build          # Build contracts, NestJS API, and Next.js Web
pnpm test:e2e       # Run Playwright Chromium smoke test (requires `pnpm --filter @dcam/web exec playwright install chromium`)
```

---

## Architecture Documentation

### Phase 1–2 Operational & Database Guides (`docs/architecture/`)

- [PROJECT_STRUCTURE.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/PROJECT_STRUCTURE.md) — Implemented monorepo directory tree and workspace responsibilities.
- [ENGINEERING_STANDARDS.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/ENGINEERING_STANDARDS.md) — Enforced TypeScript, ESLint, API envelope, validation, and baseline security rules.
- [LOCAL_DEVELOPMENT.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/LOCAL_DEVELOPMENT.md) — Install, run, test, lint, build, Prisma, and Docker template instructions.
- [ENVIRONMENT_CONFIGURATION.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/ENVIRONMENT_CONFIGURATION.md) — Frontend/backend variable separation, PostgreSQL pool/SSL config, startup validation, and `.env.*` templates.
- [DATABASE_SCHEMA.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/DATABASE_SCHEMA.md) — Implemented foundational schema (`Tenant`, `User`, `TenantMembership`), constraints, and indexes.
- [DATABASE_MIGRATIONS.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/DATABASE_MIGRATIONS.md) — Prisma migration strategy, role separation, and execution commands.
- [DATABASE_CONVENTIONS.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/DATABASE_CONVENTIONS.md) — Modeling conventions, decimal/UTC standards, and NestJS `PrismaService` rules.
- [FUTURE_DOMAIN_ENTITIES.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/FUTURE_DOMAIN_ENTITIES.md) — Conceptual entity map across all 10 future DCAM database domains.
- [TENANT_ISOLATION.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/TENANT_ISOLATION.md) — Multi-tenant isolation boundaries, membership validation, failure handling, and repository rules.
- [POSTGRESQL_RLS.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/POSTGRESQL_RLS.md) — PostgreSQL transaction-local RLS policies, `tenant_memberships` isolation, and future table template.
- [TENANT_CONTEXT.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/TENANT_CONTEXT.md) — `AsyncLocalStorage` tenant context propagation, `AuthenticatedPrincipal` contract, and nested transaction safety.
- [DATABASE_ROLE_SECURITY.md](file:///c:/Users/jinda/Desktop/dcam/docs/architecture/DATABASE_ROLE_SECURITY.md) — `dcam_migrator` vs `dcam_app` least-privilege PostgreSQL role separation and verification.

### Phase 3 Security, Authentication & RBAC Guides (`docs/security/`)

- [AUTHENTICATION_ARCHITECTURE.md](file:///c:/Users/jinda/Desktop/dcam/docs/security/AUTHENTICATION_ARCHITECTURE.md) — Identity decoupling, registration/login/verification workflows, rate limiting, and MFA/SSO boundaries.
- [SESSION_SECURITY.md](file:///c:/Users/jinda/Desktop/dcam/docs/security/SESSION_SECURITY.md) — JWT access tokens, opaque refresh rotation + reuse detection, HTTP-only cookies, and CSRF defense.
- [RBAC_PERMISSION_MATRIX.md](file:///c:/Users/jinda/Desktop/dcam/docs/security/RBAC_PERMISSION_MATRIX.md) — 88-permission 25-module catalog, 11 system role templates, custom roles, and RLS enforcement.
- [PASSWORD_SECURITY.md](file:///c:/Users/jinda/Desktop/dcam/docs/security/PASSWORD_SECURITY.md) — Argon2id hashing parameters, password strength rules, reset flows, and token hashing.
- [TENANT_AUTHORIZATION.md](file:///c:/Users/jinda/Desktop/dcam/docs/security/TENANT_AUTHORIZATION.md) — 3-stage fail-closed guard chain (`AuthenticationGuard` → `TenantContextGuard` → `PermissionsGuard`) and tenant switching.

### Phase 0 Enterprise Architecture Foundation (`docs/`)

- [SYSTEM_ARCHITECTURE.md](file:///c:/Users/jinda/Desktop/dcam/docs/SYSTEM_ARCHITECTURE.md)
- [TECHNOLOGY_STACK.md](file:///c:/Users/jinda/Desktop/dcam/docs/TECHNOLOGY_STACK.md)
- [MASTER_MODULE_CATALOG.md](file:///c:/Users/jinda/Desktop/dcam/docs/MASTER_MODULE_CATALOG.md)
- [DATABASE_ARCHITECTURE.md](file:///c:/Users/jinda/Desktop/dcam/docs/DATABASE_ARCHITECTURE.md)
- [MULTI_TENANT_SECURITY.md](file:///c:/Users/jinda/Desktop/dcam/docs/MULTI_TENANT_SECURITY.md)
- [RACK_ENGINE_DESIGN.md](file:///c:/Users/jinda/Desktop/dcam/docs/RACK_ENGINE_DESIGN.md)
- [CODING_STANDARDS.md](file:///c:/Users/jinda/Desktop/dcam/docs/CODING_STANDARDS.md)
- [TESTING_STRATEGY.md](file:///c:/Users/jinda/Desktop/dcam/docs/TESTING_STRATEGY.md)
- [DEVELOPMENT_ROADMAP.md](file:///c:/Users/jinda/Desktop/dcam/docs/DEVELOPMENT_ROADMAP.md)
