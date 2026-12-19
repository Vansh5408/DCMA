# DCAM — Project Structure

> **Phase:** Phase 1 — Enterprise Project Foundation & Development Environment
> **Status:** Implemented Foundation (No business modules, database schemas, or auth yet)

---

## 1. Monorepo Layout (`pnpm` Workspaces)

```text
dcam/
├── .github/
│   └── workflows/
│       └── ci.yml                          # GitHub Actions CI (lint, typecheck, test, build, Playwright E2E)
├── apps/
│   ├── api/                                # NestJS 12 REST API foundation (/api/v1, Swagger, Helmet, Pino)
│   │   ├── src/
│   │   │   ├── common/                     # Shared filters, response envelope interceptor, pipes, middleware
│   │   │   ├── config/                     # Zod environment validation & typed AppConfig builder
│   │   │   ├── database/                   # Reserved for Phase 2 (Prisma + PostgreSQL RLS context)
│   │   │   ├── infrastructure/             # Reserved for Phase 7 & 15 (BullMQ, Redis, telemetry)
│   │   │   ├── integrations/               # Reserved for Phase 12 & 15 (webhooks, S3, AI gateway)
│   │   │   ├── modules/                    # Domain modules (currently only HealthModule)
│   │   │   ├── security/                   # Reserved for Phase 3 (Argon2id, sessions, MFA, OIDC, RBAC)
│   │   │   ├── app.module.ts
│   │   │   ├── app.setup.ts                # Shared app pipeline reused by main.ts and Supertest specs
│   │   │   └── main.ts
│   │   ├── test/                           # Supertest integration tests
│   │   ├── .env.example
│   │   ├── eslint.config.mjs
│   │   ├── jest.config.cjs
│   │   ├── nest-cli.json
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsconfig.build.json
│   └── web/                                # Next.js 16 App Router + React 19 + Tailwind CSS v4 + shadcn/ui
│       ├── src/
│       │   ├── app/                        # App Router entry, loading, error, not-found boundaries
│       │   ├── components/
│       │   │   ├── layout/                 # AppShell, SidebarNav, TopNav, Breadcrumbs
│       │   │   └── ui/                     # Reusable shadcn/ui primitives & feedback states
│       │   ├── config/                     # Zod-validated public frontend environment config
│       │   ├── features/                   # Feature-oriented modules (currently system-status entry)
│       │   ├── lib/                        # Utility helpers and typed API health client
│       │   └── styles/                     # Tailwind CSS v4 @theme design tokens (globals.css)
│       ├── tests/e2e/                      # Playwright smoke E2E suite
│       ├── .env.example
│       ├── components.json                 # shadcn/ui CLI registry config
│       ├── eslint.config.mjs
│       ├── next.config.ts                  # Security headers & workspace package transpilation
│       ├── package.json
│       ├── playwright.config.ts
│       ├── postcss.config.mjs
│       ├── tsconfig.json
│       ├── vitest.config.ts
│       └── vitest.setup.ts
├── packages/
│   ├── config/                             # Shared @dcam/config TypeScript base & ESLint 9 flat preset
│   └── contracts/                          # Shared @dcam/contracts Zod schemas & API response envelopes
├── services/
│   └── ai/                                 # Reserved architecture directory for Phase 12 Python FastAPI service
├── docs/
│   ├── architecture/                       # Operational Phase 1 guides (this directory)
│   └── *.md                                # Phase 0 Discovery & Enterprise Architecture Foundation docs (preserved)
├── infrastructure/
│   ├── docker/
│   │   └── docker-compose.yml              # Local development container template for future PostgreSQL/Redis/S3
│   └── deployment/                         # Reserved for Phase 15 cloud IaC manifests
├── scripts/
│   └── check-env-hygiene.mjs               # Verifies env templates exist and contain no secret leaks in web templates
├── .editorconfig
├── .env.example
├── .gitignore
├── .nvmrc
├── .prettierignore
├── .prettierrc
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── README.md
```

---

## 2. Package & Directory Responsibilities

- **`packages/config` (`@dcam/config`):** Single source of truth for strict TypeScript compiler flags (`tsconfig.base.json`) and ESLint 9 flat rules (`eslint.base.mjs`).
- **`packages/contracts` (`@dcam/contracts`):** Shared Zod validation schemas (`ApiErrorResponseSchema`, `HealthApiResponseSchema`, `ERROR_CODES`) compiled to `dist/` using TypeScript `NodeNext` CommonJS emission so both `apps/api` and `apps/web` consume identical runtime validators and TypeScript types.
- **`apps/api` (`@dcam/api`):** NestJS modular monolith backend mounted under `/api/v1`. Currently implements process health verification (`GET /api/v1/health`), Swagger/OpenAPI (`/api/docs`), Helmet security headers, restrictive CORS, request ID propagation, Pino structured logging with secret redaction, and standardized JSON response/error envelopes.
- **`apps/web` (`@dcam/web`):** Next.js App Router frontend with Tailwind CSS v4 design tokens, `shadcn/ui`-compatible component primitives, responsive `AppShell` navigation layout, reusable loading/error boundaries, and a minimal entry screen verifying runtime rendering and `/api/v1/health` probing.
- **`services/ai`:** Reserved directory for the future Phase 12 Python FastAPI document/vision service. No Python packages or AI code are implemented yet.
- **`docs/`:** Phase 0 foundational architecture suite (`docs/*.md`) is preserved intact alongside the Phase 1 operational architecture guides in `docs/architecture/*.md`.
