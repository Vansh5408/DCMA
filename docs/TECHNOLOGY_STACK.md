# DCAM — Technology Stack & Compatibility Assessment

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Last Updated:** 2026-12-20

---

## 1. Existing Stack & Local Environment Inspection (Observed Facts)

### 1.1 Repository Inspection (`c:\Users\jinda\Desktop\dcam`)

- **Application Files:** None (`0` files prior to documentation generation).
- **Frontend / Backend / Database / CI / Docker:** Not present.
- **Lockfiles:** None (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `poetry.lock`, `uv.lock` absent).

### 1.2 Local Workstation Toolchain (Observed via Read-Only CLI Probe)

| Tool                         | Observed Local Status                           | Architectural Implication                                                                                                                       |
| :--------------------------- | :---------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js**                  | `v24.11.1` (`C:\Program Files\nodejs\node.exe`) | Maintenance LTS 24.x line; check patch floor (`24.24.0+` security baseline recommended before production) and Prisma/NestJS minimum Node floor. |
| **npm**                      | `11.6.2`                                        | Available globally.                                                                                                                             |
| **pnpm**                     | `11.14.0`                                       | Installed locally; ideal for workspace monorepo strict dependency isolation and lockfile determinism.                                           |
| **yarn**                     | Not installed                                   | Not needed; standardizing on `pnpm` avoids duplicate package managers.                                                                          |
| **Python (`python` / `py`)** | Not installed (Windows Store alias only)        | Must install Python 3.12+ (or run `apps/ai-service` via Docker) before Phase 12 AI development.                                                 |
| **Docker / Compose**         | Docker `29.6.1`, Compose `v5.3.0`               | Ready for local PostgreSQL, Redis, S3-compatible object storage (MinIO/RustFS/Garage), and containerized AI service.                            |
| **Git**                      | `2.51.2.windows.1`                              | Ready to initialize repository and enforce branch/commit hooks in Phase 1.                                                                      |

---

## 2. Technology Selection Policy

Per DCAM's official technology policy:

1. Because the repository is **empty**, the Official Technology Stack is adopted as the **Target Architecture**.
2. **One Tool Per Problem:** Do not introduce competing tools that solve the same problem (e.g., no mixing Redux + Zustand + TanStack Query for server state; no mixing Jest + Vitest inside the same app; no mixing TypeORM + Prisma).
3. **Deterministic Dependency Pinning:** Every package must be pinned in `pnpm-lock.yaml` (and Python `uv.lock` / hashed lockfile) upon Phase 1 initialization. Avoid floating `*` or unverified major upgrades.

---

## 3. Target Technology Stack Matrix

### 3.1 Frontend (`apps/web`)

| Capability                     | Selected Technology          | Target Baseline / Compatibility Notes                                                                                                                             |
| :----------------------------- | :--------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework & Runtime**        | Next.js + React + TypeScript | Next.js 16.x (patched `16.5.2+`) with React 19.x and TypeScript strict mode (`5.x`/`6.x` aligned with toolchain).                                                 |
| **Styling & Design System**    | Tailwind CSS + shadcn/ui     | Tailwind CSS v4.x (CSS-first `@theme` tokens) + `shadcn/ui` CLI v4 components (Radix/Base UI primitives).                                                         |
| **Server State & Caching**     | TanStack Query               | `@tanstack/react-query` v5.x (natively compatible with React 19).                                                                                                 |
| **Forms & Validation**         | React Hook Form + Zod        | `react-hook-form` v7.x + `@hookform/resolvers` + `zod` v4.x (shared schemas from `packages/contracts`).                                                           |
| **Data Visualization**         | Recharts                     | Latest React 19-compatible Recharts release; ensure matching `react-is` peer alignment during Phase 1 install.                                                    |
| **Drag & Drop (Rack & Floor)** | `@dnd-kit`                   | Prefer modern `@dnd-kit/react` (`0.5.x+`) over legacy `@dnd-kit/core` v6.x to avoid React 19 `JSX` namespace / strict TS friction; validate during Phase 1 spike. |

### 3.2 Backend (`apps/api`)

| Capability              | Selected Technology           | Target Baseline / Compatibility Notes                                                                                                                                                                                           |
| :---------------------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Runtime & Framework** | Node.js + NestJS + TypeScript | Node.js 24 LTS (recommend updating local `24.11.1` to latest `24.x` security patch), NestJS `11.x` (CJS default, mature Jest/ecosystem parity) or `12.x` (ESM-first — evaluate Jest/Prisma friction in Phase 1 before locking). |
| **API Style & Docs**    | REST + Swagger / OpenAPI      | `@nestjs/swagger` generating OpenAPI 3.1 spec + DTO/Zod validation boundary.                                                                                                                                                    |
| **Real-Time Transport** | Socket.IO                     | `@nestjs/platform-socket.io` + `@socket.io/redis-adapter` for horizontally scaled tenant-scoped rooms.                                                                                                                          |

### 3.3 Database, Caching, Queues & Storage

| Capability                          | Selected Technology       | Target Baseline / Compatibility Notes                                                                                                                       |
| :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Primary Database**                | PostgreSQL                | PostgreSQL `17.x` / `18.x` (aligned with AWS RDS availability; `19.0` is newest major — target RDS-supported LTS major `17` or `18` for production parity). |
| **ORM & Migrations**                | Prisma ORM                | Prisma `7.x` (with `@prisma/adapter-pg` driver adapter) + SQL migration scripts for PostgreSQL RLS policies, exclusion constraints, and partial indexes.    |
| **Cache, Sessions & Rate Limiting** | Redis                     | Redis `7.x`/`8.x` (or Valkey-compatible wire protocol if targeting AWS ElastiCache Serverless/Valkey — verify BullMQ Lua script compatibility).             |
| **Background Job Queues**           | BullMQ                    | `bullmq` v5.x/6.x backed by Redis; supports retries, backoff, rate limits, repeatable jobs, and dead-letter queues.                                         |
| **Object Storage**                  | AWS S3-compatible storage | AWS S3 in production; local dev uses an S3-compatible container (e.g., MinIO or LocalStack S3) accessed exclusively via `@aws-sdk/client-s3`.               |

### 3.4 AI Processing Service (`apps/ai-service`) — Phase 12

| Capability                   | Selected Technology                | Target Baseline / Compatibility Notes                                                                                                          |
| :--------------------------- | :--------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| **Language & Web Framework** | Python 3.12+ + FastAPI             | `fastapi[standard]` (`0.168.x` tier), `uvicorn`, `pydantic` v2.                                                                                |
| **LLM & Vision**             | OpenAI API                         | Official `openai` Python SDK utilizing **Structured Outputs** (`response_format` JSON Schema via Pydantic) and Vision-capable models.          |
| **Document Pipeline**        | PDF/Image Preprocessor + Validator | PyMuPDF/pdf2image/Pillow + deterministic cross-check layer (serial/part-number/rack-U sanity checks) before returning proposals to `apps/api`. |

### 3.5 Authentication & Security

| Capability                | Selected Technology                           | Notes                                                                                                                             |
| :------------------------ | :-------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| **Password Hashing**      | Argon2id (`argon2`)                           | Native C++ bindings (`argon2` npm package); requires matching ABI builds inside Debian-slim Docker containers.                    |
| **Session Transport**     | HTTP-only Secure Cookies                      | Opaque hashed session tokens stored in Redis/PostgreSQL; `HttpOnly`, `Secure`, `SameSite=Lax` (or `Strict` for sensitive routes). |
| **MFA & Enterprise SSO**  | TOTP + OAuth 2.0 / OIDC                       | Standard TOTP (`otplib` / WebCrypto) + recovery codes; `openid-client` for tenant OIDC SSO.                                       |
| **Rate Limiting & Audit** | `@nestjs/throttler` + Redis + DB Audit Ledger | Redis-backed sliding-window throttler; append-only PostgreSQL `audit_logs`.                                                       |

### 3.6 Testing, CI/CD & Observability

| Capability                         | Selected Technology            | Notes                                                                                                                                                                                                                               |
| :--------------------------------- | :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Testing**               | Vitest + React Testing Library | Fast native ESM runner aligned with Next.js/React components and `packages/domain-math`.                                                                                                                                            |
| **Backend Unit & API Integration** | Jest + Supertest               | `@nestjs/testing` + `supertest` against real PostgreSQL/Redis test containers. (Keep Jest on `apps/api` unless Phase 1 benchmark proves clean NestJS + Vitest DI compatibility without workarounds; do not run both in `apps/api`). |
| **E2E Browser Testing**            | Playwright                     | Full-stack browser flows including multi-tenant isolation, RBAC, and drag-and-drop rack elevations.                                                                                                                                 |
| **Container & Cloud**              | Docker + GitHub Actions + AWS  | Multi-stage Dockerfiles, GitHub Actions CI/CD, AWS (ECS Fargate / EKS, RDS PostgreSQL, ElastiCache, S3, CloudFront/ALB).                                                                                                            |
| **Observability**                  | Sentry + OpenTelemetry         | `@opentelemetry/sdk-node` initialized _before_ `@sentry/nestjs` + `@sentry/nextjs` using OTLP trace bridge to prevent duplicate span collisions.                                                                                    |

---

## 4. Compatibility Risks & Phase 1 Verification Gates

1. **NestJS v11 (CommonJS) vs NestJS v12 (ESM-first) with Jest + Prisma:**
   - _Risk:_ NestJS v12 shifts core packages to ESM-first, and Jest + `ts-jest` with ESM + Prisma v7 driver adapters can require `--experimental-vm-modules` or SWC workarounds.
   - _Recommendation:_ During Phase 1 scaffolding, validate whether NestJS `11.x` LTS (CommonJS) or NestJS `12.x` (with SWC/ESM Jest config) compiles, runs Supertest, and executes Prisma migrations cleanly with zero fragile flags, then pin the proven pair in `pnpm-lock.yaml`.
2. **Node.js `24.11.1` vs Current Node 24 Patch Baseline:**
   - _Risk:_ Local workstation runs `v24.11.1`; security advisories in HTTP/2 & TLS require staying patched (`24.24.0+` or current 24.x LTS security release) in CI and Docker images.
   - _Recommendation:_ Pin Docker base images and `.nvmrc` to the latest patched Node 24 LTS image and declare `"engines": { "node": ">=24.11.1 <25" }` (upgrading local Node before production rollout).
3. **React 19 + Recharts + `@dnd-kit` Peer Dependencies:**
   - _Risk:_ Legacy `@dnd-kit/core` v6 and older Recharts builds hit React 19 `JSX` namespace / `react-is` peer mismatches under strict TypeScript.
   - _Recommendation:_ Evaluate `@dnd-kit/react` and latest Recharts during Phase 1 dependency lock; enforce strict `pnpm` peer dependency checks rather than silencing errors with `--force`.
4. **Native `argon2` Builds on Windows vs Linux Docker:**
   - _Risk:_ Prebuilt binaries differ between Windows x64 (`win32`) and Linux containers (`glibc` vs Alpine `musl`).
   - _Recommendation:_ Use `node:24-bookworm-slim` (glibc) for `apps/api` Docker images so `argon2` and Prisma native/WASM bindings work reliably without `musl` compilation failures.
5. **Redis vs AWS ElastiCache Valkey Compatibility for BullMQ:**
   - _Risk:_ BullMQ depends on specific Redis Lua/cluster hash-tag semantics (`{prefix}`).
   - _Recommendation:_ Use Redis 7/8 locally and configure BullMQ `prefix: '{dcam}'` hash tags from Day 1 so cluster/Valkey deployments never fail with `CROSSSLOT` errors.
6. **Missing Host Python Toolchain:**
   - _Risk:_ Python is not currently installed on the host workstation.
   - _Recommendation:_ Containerize `apps/ai-service` via Docker Compose from Phase 12 (or install Python 3.12+ locally with `uv`), keeping Node/TS development completely independent of Python until Phase 12.

---

## 5. Single-Tool Decisions (Avoiding Redundancy)

| Concern                 | Chosen Tool                                                                | Explicitly Excluded Redundancies                                                                                                                                            |
| :---------------------- | :------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package Manager         | `pnpm`                                                                     | Do not mix `npm` or `yarn` lockfiles.                                                                                                                                       |
| Validation              | `Zod` (shared contracts) + NestJS `class-validator`/`nestjs-zod`           | Pick **one** canonical DTO/validation pipeline in Phase 1 (recommended: `nestjs-zod` or Zod-backed shared contracts so schemas are defined once across frontend & backend). |
| Data Fetching / Cache   | `TanStack Query`                                                           | Do not add Redux Toolkit, SWR, or Apollo Client.                                                                                                                            |
| UI Styling              | `Tailwind CSS` + `shadcn/ui`                                               | Do not add MUI, Ant Design, Chakra UI, or CSS-in-JS libraries.                                                                                                              |
| ORM                     | `Prisma ORM`                                                               | Do not mix TypeORM, Sequelize, or Drizzle alongside Prisma.                                                                                                                 |
| Unit/Integration Runner | `Vitest` (web/packages), `Jest` + `Supertest` (api), `pytest` (ai-service) | Never configure two unit runners inside the same package.                                                                                                                   |
