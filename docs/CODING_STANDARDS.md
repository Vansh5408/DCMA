# DCAM — Engineering & Coding Standards

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Existing Tooling State:** No `tsconfig.json`, ESLint, Prettier, or CI files exist yet. These standards are mandatory starting in Phase 1.

---

## 1. TypeScript Strictness & Type Safety

All TypeScript packages (`apps/web`, `apps/api`, `packages/*`) must extend a shared strict base `tsconfig.base.json`:

- `"strict": true`
- `"noUncheckedIndexedAccess": true`
- `"noImplicitOverride": true`
- `"noFallthroughCasesInSwitch": true`
- `"forceConsistentCasingInFileNames": true`
- `"isolatedModules": true`
- **Forbidden Practices:**
  - Zero `any` (use `unknown` + runtime Zod narrowing or explicit generics).
  - Zero `@ts-ignore` / `@ts-expect-error` without an inline explanation and tracking issue.
  - Zero unvalidated type assertions (`as Foo`) at API or storage boundaries.

---

## 2. Naming Conventions

| Artifact                      | Convention                                               | Example                                                                 |
| :---------------------------- | :------------------------------------------------------- | :---------------------------------------------------------------------- |
| **NestJS Source Files**       | `kebab-case.<role>.ts`                                   | `rack-placement.service.ts`, `rack.controller.ts`, `create-rack.dto.ts` |
| **React Components**          | `PascalCase.tsx` (or `kebab-case` folder + `PascalCase`) | `RackElevationGrid.tsx`, `ClientPortalBanner.tsx`                       |
| **Hooks & Utilities**         | `camelCase.ts` (`use*.ts`)                               | `useRackElevation.ts`, `formatPowerKw.ts`                               |
| **Classes / Types / Enums**   | `PascalCase`                                             | `RackPlacementService`, `DepthZone`                                     |
| **Database Tables & Columns** | `snake_case` (plural tables)                             | `rack_placements`, `organization_id`                                    |
| **REST Endpoints**            | `/api/v1/<plural-kebab>`                                 | `/api/v1/sites/:siteId/racks`, `/api/v1/work-orders`                    |
| **Permission Keys**           | `<domain>:<resource>:<action>`                           | `racks:placement:write`, `assets:itad:approve`                          |
| **BullMQ Queues**             | `<domain>.<job-name>`                                    | `reporting.export-pdf`, `ai.extract-document`                           |

---

## 3. NestJS Backend Module Architecture

Every domain module under `apps/api/src/modules/<domain>/` follows an identical clean structure:

```text
modules/racks/
├── racks.module.ts
├── controllers/           # HTTP + Swagger OpenAPI + AuthZ decorators ONLY
├── gateways/              # Optional Socket.IO gateways (scoped rooms)
├── services/              # Pure orchestration & business rules
├── repositories/          # Prisma queries wrapped in TenantDbContext
├── dto/                   # Zod-backed DTOs & response serializers
├── policies/              # Fine-grained ABAC/scope policies (site/client checks)
├── events/                # Domain event contracts emitted on commit
└── __tests__/             # Unit tests colocated or in module tests
```

### Mandatory Backend Rules

1. **Thin Controllers:** Controllers validate DTOs, extract `@CurrentContext()`, call one service method, and return serialized DTOs—no Prisma imports in controllers.
2. **No Cross-Module Table Access:** Module A may never import Module B's repository or query Module B's tables directly; import Module B's exported query/application service instead.
3. **Transaction & RLS Rule:** Every service operation interacting with tenant data runs inside `tenantDb.runInTenantTx(ctx, async (tx) => ...)`. Never pass raw Prisma client bypassing `TenantDbContext` in domain modules.
4. **Input Validation:** Validate body, query, and path params via global `ZodValidationPipe` + UUID format pipes. Reject unknown properties (`strict()`).

---

## 4. Next.js Frontend Architecture

- **App Router Boundaries:**
  - Keep pages and layouts as **React Server Components** where appropriate; mark interactive components (`@dnd-kit`, forms, charts) cleanly with `'use client'`.
  - Feature modules under `apps/web/src/features/<domain>/` contain feature-specific components, TanStack Query hooks, key factories, and Zod form schemas.
- **Reusable Component Policy:**
  - Shared primitives (`Button`, `Dialog`, `DataTable`, `StatusBadge`, `FormField`, `ConfirmActionModal`) live in `components/ui` / `packages/ui`—never duplicated per feature.
- **Server State & Forms:**
  - Use deterministic TanStack Query key factories (`rackKeys.detail(orgId, rackId)`). Always include `organizationId` in query keys so tenant switching never flashes stale cache from another org!
  - All forms use `React Hook Form` + shared `Zod` schemas from `packages/contracts`.
- **Zero Fake Data Policy:**
  - Never hardcode dashboard metrics, fake telemetry trends, mock alerts, or simulated rack utilization in production views. Empty datasets must display explicit empty states ("No power telemetry ingested").

---

## 5. Standard API Response, Pagination & Error Contracts

### 5.1 Success Envelope

- Single Resource:
  ```json
  { "data": { "id": "..." }, "meta": { "requestId": "req_..." } }
  ```
- Paginated List (cursor pagination preferred for large tables; bounded offset allowed for admin grids with `limit <= 100`):
  ```json
  {
    "data": [],
    "meta": {
      "requestId": "req_...",
      "pagination": { "nextCursor": "...", "hasMore": true, "total": 240 }
    }
  }
  ```

### 5.2 Error Envelope (RFC 9457-Aligned Consistent Shape)

```json
{
  "error": {
    "code": "RACK_DEPTH_EXCEEDED",
    "message": "Combined front and rear device depth plus clearance exceeds rack usable depth.",
    "status": 422,
    "requestId": "req_...",
    "details": [{ "field": "actualDepthMm", "reason": "Max remaining depth is 280mm" }]
  }
}
```

- Never expose stack traces, SQL error text, internal hostnames, or secrets in HTTP responses.

---

## 6. Logging, Observability & Database Migrations

1. **Structured Logging:** JSON logs (Pino) enriched via AsyncLocalStorage with `requestId`, `traceId`, `organizationId`, and `userId`—never `console.log`. Automatic redaction of `password`, `token`, `cookie`, `authorization`, `secret`, `apiKey`.
2. **Error Tracking & Tracing:** OpenTelemetry SDK initialized prior to Sentry (`@sentry/nestjs`) with sanitized contexts.
3. **Database Migrations:**
   - Every schema change creates a versioned SQL migration reviewed in PRs.
   - Any new tenant-scoped table **must** include `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, policy SQL, and tenant-leading indexes in the same migration PR.
   - Expand-and-contract pattern for column renames/removals.

---

## 7. Code Review & PR Quality Gates

Every pull request must pass automated CI checks and peer review against:

1. Tenant isolation verified (`organization_id`, site scope, client portal redaction, RLS migration present).
2. Zero duplicated logic across services/components; shared math extracted to `packages/*`.
3. Every new endpoint documented in OpenAPI (`@ApiOperation`, `@ApiResponse`) with explicit RBAC permission decorator.
4. No unpinned floating dependencies or unauthorized package additions.
5. Unit + Supertest integration tests added for all new business logic and authorization rules.
