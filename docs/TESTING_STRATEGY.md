# DCAM — Testing & Quality Verification Strategy

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Existing Test Setup:** None (`0` test files or test configs exist in repository).

---

## 1. Testing Architecture Overview

DCAM enforces a strict, fast, multi-tier verification pyramid aligned with the Official Technology Stack—with **no overlapping unit test runners inside the same package**:

| Tier                            | Scope                                                                                                | Framework / Tooling                                                                     | Target Environment            |
| :------------------------------ | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :---------------------------- |
| **1. Static Analysis**          | Type checking, lint, schema parity, OpenAPI/Zod drift                                                | TypeScript `tsc --noEmit`, ESLint, Prisma validate, Ruff/Mypy (AI)                      | Local & CI pre-build          |
| **2. Pure Domain Unit**         | Rack collision geometry, power/weight headroom, cable trace graph, chargeback math                   | **Vitest** (`packages/domain-math`, `apps/web`) & **Jest** (`apps/api` domain services) | In-memory (0ms–50ms/test)     |
| **3. Component UI**             | Forms, rack elevation interaction, RBAC-aware UI states, error banners                               | **Vitest + React Testing Library + jsdom**                                              | `apps/web`                    |
| **4. API & RLS Integration**    | Full NestJS HTTP lifecycle, DTO validation, RBAC guards, **PostgreSQL RLS enforcement**, BullMQ jobs | **Jest + Supertest** against ephemeral PostgreSQL + Redis (Docker/Testcontainers)       | `apps/api`                    |
| **5. AI Pipeline Verification** | Pydantic structured output conformance, malformed document handling, deterministic validator         | **pytest** + mocked OpenAI responses + golden PDF/image fixture set                     | `apps/ai-service` (Phase 12+) |
| **6. End-to-End (E2E)**         | Critical multi-page journeys: login/MFA, org switch, rack drag-and-drop, client portal isolation     | **Playwright** against full booted stack                                                | CI (`main` / PR merge gate)   |

---

## 2. Mandatory Multi-Tenant & Security Test Matrix

Because multi-tenant data leaks are severity-0 defects, **every tenant-scoped module PR must include negative isolation tests** executed via Supertest against a real PostgreSQL instance running as the `dcam_app` (`NOBYPASSRLS`) role:

1. **Cross-Tenant Read/Write Rejection:** User in `Org A` requesting/mutating a resource ID belonging to `Org B` must return `404` / `403` and return **0 rows** at the SQL/RLS boundary.
2. **Client Portal Isolation:**
   - User bound to `Client 1` cannot read/list/mutate resources belonging to `Client 2` or operator-internal unallocated infrastructure.
   - Portal response snapshots assert that sensitive internal fields (`purchaseCost`, `vendorId`, internal margins, sibling-client names) are absent from JSON payloads.
3. **Site-Scope Enforcement:** User restricted to `Site 1` receives `403` when targeting `Site 2`.
4. **Connection-Pool Bleed Test:** Execute concurrent interleaved requests for `Org A` and `Org B` on a constrained pool (e.g., pool size `2`) to prove `SET LOCAL` inside `TenantDbContext` never leaks context across pooled connections.
5. **Unset-Context Fail-Closed Test:** Querying a tenant-protected table directly without setting `app.current_org_id` must return `0` rows (reads) and fail `WITH CHECK` (writes).

---

## 3. Domain-Critical Test Suites

### 3.1 Physical Rack Engine (`packages/domain-math` + `racks` Supertest)

- 42U & 48U boundary limits (`U0` rejected, `U43` on 42U rejected).
- `FULL`-depth front placement blocks `REAR` and `FULL` placement at overlapping U slots.
- Shallow `FRONT` (150mm) + shallow `REAR` (300mm) in a 900mm rack **succeeds**, while 500mm + 500mm fails with `RACK_DEPTH_EXCEEDED`.
- `HALF_LEFT` + `HALF_RIGHT` at identical U succeeds; `HALF_LEFT` + `FULL` fails.
- `ZERO_U_LEFT_REAR` PDU placement does not block horizontal EIA U slots.
- Concurrent `PUT /placements` requests with identical `version` resolve one success (`200`) and one optimistic concurrency rejection (`409 CONFLICT`)—never two overlapping rows.

### 3.2 Power & Network Graph Integrity

- Power feed A+B redundancy headroom calculations and breaker trip capacity checks.
- Cable endpoint uniqueness (a physical port cannot be patched to two active cables simultaneously) and loop/trace traversal correctness.

---

## 4. Test Data, Determinism & CI Pipeline

1. **Test Data Policy:**
   - Dedicated factory builders (`createTestOrg`, `createTestRack`, `createTestAsset`) generating deterministic UUIDv7/unique tags—zero reliance on mutable shared seeds across parallel tests.
   - Zero hardcoded real credentials/API keys in test files; test secrets injected dynamically in ephemeral test setups only.
2. **GitHub Actions CI Stages:**
   - **Stage 1 (Fast Gate < 3 min):** `pnpm install --frozen-lockfile` → Typecheck (`tsc --noEmit`) → Lint → Vitest unit/component tests → Jest unit tests.
   - **Stage 2 (DB & Security Integration):** Ephemeral PostgreSQL + Redis service containers → run `prisma migrate deploy` as `dcam_migrator` → run Jest + Supertest integration & RLS isolation suite as `dcam_app`.
   - **Stage 3 (Build & E2E):** Build Next.js + NestJS production bundles → run Playwright E2E smoke suite against containerized stack.
3. **Coverage Expectations:**
   - `packages/domain-math` & authorization/RLS guards: **>= 95% branch/line coverage**.
   - Backend domain services & API integration endpoints: **>= 85% coverage**, with 100% of permission-protected endpoints having negative auth/tenant tests.
