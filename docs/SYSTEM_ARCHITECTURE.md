# DCAM — System Architecture

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Last Updated:** 2026-12-20

---

## 1. Current Repository State (Observed Facts)

An exhaustive read-only inspection of `c:\Users\jinda\Desktop\dcam` on **2026-12-20** confirmed:

| Aspect                      | Observed State                                                                                                     |
| :-------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| **Directory Contents**      | Completely empty (`0` files, `0` folders) prior to creation of this `/docs` architecture suite.                    |
| **Version Control**         | No `.git` directory or commit history exists yet.                                                                  |
| **Frontend / Backend / DB** | None exist. No `package.json`, lockfiles, Prisma schemas, NestJS/Next.js apps, Dockerfiles, or CI workflows exist. |
| **Environment & Secrets**   | No `.env` or secret configuration files exist.                                                                     |

> **Important Distinction:** Every architectural component described below represents the **Proposed Target Architecture** for DCAM, designed from a greenfield baseline to accommodate all 25 enterprise modules progressively without structural rewrites.

---

## 2. Architectural Style & Evolution Strategy

### 2.1 Modular Monolith First (with Isolated AI Service)

DCAM will launch as a **pnpm monorepo** running a **Modular Monolith** backend (`apps/api`), a modern full-stack React frontend (`apps/web`), and a dedicated Python **AI Processing Service** (`apps/ai-service`) added when Phase 12 (AI Intelligence Center) begins—or scaffolded as a lightweight internal worker boundary earlier if document parsing is needed.

**Why Modular Monolith over Microservices?**

1. **Transactional Integrity Across Core Domains:** Placing an asset in a rack (`Rack Engine`) while updating asset status (`Asset Inventory`), reserving power capacity (`Power Management`), creating an audit record (`Audit Center`), and recording a rack snapshot must happen inside a single ACID PostgreSQL transaction with Row-Level Security (RLS). Distributed sagas across microservices would add massive complexity with zero early scale benefit.
2. **Enforced Module Boundaries Inside NestJS:** Each business domain is an isolated NestJS module exposing explicit public service interfaces and domain events—never importing another module's internal Prisma queries or tables directly.
3. **Clear Extraction Seam:** If any capability (such as high-throughput SNMP/Modbus telemetry ingestion in Phase 14 or heavy PDF/report rendering) outgrows the monolith, its clean module boundary and BullMQ queue interface permit extracting it into an independent worker process without changing domain contracts.

**Why a Separate Python FastAPI AI Service?**

- The AI Intelligence Center (Module 20) requires OpenAI Structured Outputs, Vision-enabled multimodal inspection (rack photos, equipment nameplates, packing slips, power single-line diagrams), OCR/PDF parsing, and deterministic Pydantic validation pipelines.
- Python (`FastAPI` + `Pydantic` + official `openai` SDK) is the native ecosystem for document and vision AI workloads and isolates CPU/memory-heavy image/PDF parsing and long-running LLM calls from the Node.js API event loop.
- The Python service is **not** a general-purpose backend: it owns zero primary business state and holds no direct credentials to mutate tenant operational tables. It receives signed internal job payloads from `apps/api` (or an internal queue/webhook), reads authorized S3 object references via short-lived presigned URLs, and returns structured JSON + confidence/validation outputs back to `apps/api`, which enforces RBAC, tenant ownership, and human-in-the-loop confirmation before persistence.

---

## 3. High-Level System Architecture

```mermaid
flowchart TB
    User["Operator / MSP / Client User Browser"] -->|"HTTPS + HTTP-only Cookie"| Web["apps/web (Next.js + React + Tailwind + shadcn/ui)"]
    Web -->|"REST /api/v1/* + OpenAPI"| Api["apps/api (NestJS Modular Monolith)"]
    Web <-->|"Socket.IO (Tenant-Scoped Rooms)"| Api

    subgraph BackendBoundaries["apps/api — Strict Internal Layering"]
        AuthN["AuthN Layer (Session, Argon2id, MFA, OIDC)"]
        AuthZ["AuthZ & Tenant Context (RBAC, Site/Client Scopes)"]
        Modules["Bounded Domain Modules (25-Module Catalog)"]
        DBAccess["TenantDbContext (Prisma + PostgreSQL RLS Session Vars)"]
        Jobs["BullMQ Producers & Async Workers"]
        Notifier["Notification Dispatcher (Email, Webhook, In-App, WS)"]
    end

    Api --> AuthN --> AuthZ --> Modules --> DBAccess
    Modules --> Jobs
    Modules --> Notifier

    DBAccess -->|"PostgreSQL Wire + SET LOCAL RLS"| PG[("PostgreSQL (Primary System of Record)")]
    Jobs <-->|"Queues / Cache / Rate Limits / Sessions"| Redis[("Redis")]
    Api -->|"Presigned URLs + Server Upload Validation"| S3[("S3-Compatible Object Storage")]
    Jobs -->|"Signed Internal HTTP / Job Payload"| AI["apps/ai-service (Python FastAPI + OpenAI Vision/Structured Outputs)"]
    AI -->|"Read Authorized Docs via Presigned URL"| S3
    AI -->|"Structured JSON + Validation Result"| Api
    Api -->|"Errors + Distributed Traces"| Obs["Sentry + OpenTelemetry Collector"]
```

---

## 4. Explicit Architectural Boundaries

DCAM enforces strict separation of responsibilities across 12 horizontal and vertical layers:

| Layer / Boundary                                              | Responsibility                                                                                                                                                               | Allowed Dependencies                                                                    | Forbidden Coupling                                                                                                        |
| :------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| **1. Frontend (`apps/web`)**                                  | UI rendering, Next.js App Router, client cache (`TanStack Query`), form validation (`React Hook Form` + `Zod`), rack/floor interactive UI (`@dnd-kit`), charts (`Recharts`). | `packages/contracts`, `packages/ui`, REST/WS APIs of `apps/api`.                        | Direct PostgreSQL/Prisma access, secret keys, trusting UI filtering for security.                                         |
| **2. Backend API Edge (`apps/api` Controllers & Gateways)**   | HTTP routing, Swagger/OpenAPI schemas, DTO validation, response serialization, rate limiting, Socket.IO room authorization.                                                  | Auth guards, Domain Services, shared DTO contracts.                                     | Raw SQL/Prisma calls inside controllers, embedding complex business algorithms.                                           |
| **3. Authentication (`AuthModule`)**                          | Argon2id password verification, HTTP-only session management, TOTP MFA, OAuth2/OIDC SSO flows, API key verification.                                                         | Session store (Redis/PG), `Users`/`Identity` repo, Audit emitter.                       | Bypassing tenant/membership resolution or minting unverified sessions.                                                    |
| **4. Authorization (`AuthzModule`)**                          | RBAC permission checks, site-scope filtering, client-ownership boundaries (`Client Portal` isolation), step-up MFA checks.                                                   | Request AuthContext, Permission registry, Policy evaluators.                            | Relying solely on route prefix or client-provided `organizationId` headers without membership check.                      |
| **5. Tenant Management (`TenancyModule`)**                    | Organization lifecycle, org settings, subscription entitlement enforcement, site/tier quotas.                                                                                | `Tenancy` repo, Billing entitlements, Audit emitter.                                    | Cross-tenant aggregations exposed to non-platform-admin actors.                                                           |
| **6. Business Logic (Domain Modules)**                        | Rack physics/collisions, power budgets, cable path tracing, asset lifecycle state machines, work order workflows, billing/chargeback rules.                                  | Own module repository, exported services of peer modules, `EventEmitter`/Domain Events. | Direct reads/writes to another domain module's private tables.                                                            |
| **7. Database Access (`DatabaseModule`)**                     | Prisma client lifecycle, `TenantDbContext` transaction wrapper applying `SET LOCAL` RLS parameters, repository abstractions.                                                 | PostgreSQL via `@prisma/adapter-pg` / Prisma client.                                    | Running `apps/api` queries as PostgreSQL superuser or skipping tenant context outside explicitly audited system routines. |
| **8. Background Jobs (`JobsModule`)**                         | BullMQ queues, retry/backoff policies, DLQ handling, scheduled sweeps (warranty expiry, EOL checks, billing cycles, telemetry rollups).                                      | Redis, Domain Services, Notification/Reporting/AI modules.                              | Long blocking operations inside HTTP request handlers.                                                                    |
| **9. File Storage (`StorageModule`)**                         | S3-compatible object storage adapter, tenant-prefixed key generation, MIME/size validation, short-lived presigned URLs, document metadata ledger.                            | S3 SDK, Virus/MIME scan hooks, `Tenancy` context.                                       | Public unauthenticated bucket ACLs or predictable sequential file paths.                                                  |
| **10. AI Processing (`AiGatewayModule` + `apps/ai-service`)** | Job orchestration, prompt/version management, OpenAI Vision & Structured Outputs, confidence scoring, human-review queue.                                                    | `StorageModule` (presigned read), `apps/ai-service`, target domain validator.           | Autonomous unreviewed writes to critical infrastructure state (racks/power/cables).                                       |
| **11. Notifications (`NotificationsModule`)**                 | Email templates, Slack/Teams/webhook fan-out, Socket.IO real-time updates, alert deduplication/digests.                                                                      | `JobsModule` (async delivery), `AuditModule`, `Tenancy` settings.                       | Synchronous SMTP/webhook calls inside core DB transactions.                                                               |
| **12. Reporting (`ReportingModule`)**                         | Executive KPIs, scheduled PDF/CSV/XLSX exports, tenant-scoped BI read models and materialized views.                                                                         | Read-only replica/DB queries under RLS, `StorageModule` for export artifacts.           | Returning unpaginated raw dumps or leaking cost fields to Client Portal users.                                            |

---

## 5. Proposed Monorepo Folder Structure

```text
dcam/
├── .github/
│   └── workflows/                 # CI pipelines (lint, typecheck, test, build, docker, deploy)
├── apps/
│   ├── web/                       # Next.js (App Router, TypeScript, Tailwind CSS, shadcn/ui)
│   │   ├── src/
│   │   │   ├── app/               # Route groups: (auth), (platform), (portal), (admin)
│   │   │   ├── components/        # App-level layouts, navigation, providers
│   │   │   ├── features/          # Feature modules matching the 25 DCAM domains
│   │   │   ├── lib/               # API client, query client, auth helpers, formatting
│   │   │   └── styles/            # Tailwind v4 CSS theme tokens
│   │   ├── tests/                 # Vitest unit/component & Playwright E2E suites
│   │   └── package.json
│   ├── api/                       # NestJS Modular Monolith (REST + OpenAPI + Socket.IO + BullMQ)
│   │   ├── src/
│   │   │   ├── core/              # Config, logger, telemetry, prisma/RLS context, health, filters
│   │   │   ├── common/            # Guards, decorators, pipes, interceptors, base pagination
│   │   │   ├── modules/           # Bounded domain modules (iam, tenancy, sites, racks, assets, ...)
│   │   │   ├── workers/           # BullMQ worker entrypoint / processors
│   │   │   ├── main.ts
│   │   │   └── app.module.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma      # Prisma data model
│   │   │   ├── migrations/        # SQL migrations + RLS policies + triggers
│   │   │   └── seed.ts            # Deterministic dev/test seed
│   │   ├── test/                  # Supertest integration & RLS isolation suites
│   │   └── package.json
│   └── ai-service/                # Python FastAPI AI Document & Vision Service (Phase 12+)
│       ├── app/
│       │   ├── api/               # Internal versioned endpoints (/internal/v1/...)
│       │   ├── pipelines/         # Rack photo vision, invoice/PO OCR, SLA/EOL extraction
│       │   ├── schemas/           # Pydantic Structured Output schemas
│       │   ├── services/          # OpenAI client, image/PDF preprocessors, validators
│       │   └── main.py
│       ├── tests/                 # pytest + golden document fixtures
│       └── pyproject.toml
├── packages/
│   ├── contracts/                 # Shared Zod schemas, OpenAPI-aligned DTO types, enums, error codes
│   ├── domain-math/               # Pure isomorphic domain logic (rack collision, U-slot & power math)
│   ├── ui/                        # Shared shadcn/ui primitives & design system tokens (optional extraction)
│   └── config/                    # Shared tsconfig, eslint, prettier presets
├── infra/
│   ├── docker/                    # Dockerfiles (web, api, worker, ai-service) & local compose
│   ├── postgres/                  # Init scripts (app/migrator roles, extensions)
│   └── terraform/                 # AWS IaC (VPC, ECS/EKS, RDS PG, ElastiCache, S3, KMS) - later phase
├── docs/                          # Enterprise architecture documentation (this folder)
├── pnpm-workspace.yaml
├── turbo.json                     # Task orchestration & build caching (optional, Phase 1 decision)
├── package.json
├── pnpm-lock.yaml
└── README.md
```

---

## 6. Inter-Module Communication & Naming Standards

1. **Synchronous Domain Collaboration:** Module A calls Module B's exported NestJS Application Service (`RackPlacementService` calling `AssetQueryService.verifyAssetsAssignableToRack(...)`). Direct cross-module repository imports are prohibited.
2. **Asynchronous Domain Events:** Side-effects (audit logging, webhook dispatch, search re-indexing, snapshot creation triggers, alert generation) propagate via a typed internal domain event bus (or Transactional Outbox table processed by BullMQ for guaranteed delivery).
3. **Real-Time Updates:** `apps/api` hosts a Socket.IO gateway using Redis Adapter (`@socket.io/redis-adapter`) for horizontal scale. Clients join strictly authenticated rooms scoped by `org:{organizationId}:site:{siteId}` or `org:{organizationId}:client:{clientId}`—never global rooms.
4. **Canonical Route Prefix:** All REST APIs live under `/api/v1/...` with OpenAPI 3.1 metadata automatically generated via `@nestjs/swagger` and synchronized with frontend TypeScript types.
5. **Internal AI Boundary:** `apps/api` calls `apps/ai-service` over private VPC/Docker network using HMAC/mTLS or short-lived service JWTs, passing `correlationId`, `organizationId` (for quota/cost attribution only), `jobId`, and a short-lived presigned read URL—never raw DB credentials.

---

## 7. Real-Time & Async Workload Topology

- **Synchronous Request Path (< 250 ms target):** Auth, CRUD, rack collision validation, rack elevation reads, asset search, cable trace graph queries.
- **Background Queue Path (BullMQ on Redis):** Bulk CSV/XLSX imports, QR label batch PDF generation, floor plan export rendering, AI document/vision analysis orchestration, scheduled warranty/EOL alerts, billing invoice runs, outgoing webhook delivery with exponential backoff.
- **High-Frequency Telemetry Path (Phase 7 / 14):** Aggregated/downsampled telemetry ingestion buffered via queue/batch workers into time-partitioned PostgreSQL tables (evaluating TimescaleDB/pg_partman when metric cardinality warrants it), with live critical threshold alerts pushed over Socket.IO.
