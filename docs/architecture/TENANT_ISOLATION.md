# DCAM — Multi-Tenant Isolation Architecture

> **Phase:** Phase 2B (Prompt 04) — Multi-Tenant Security Architecture & Row-Level Security
> **Status:** Implemented Foundation (Authentication, RBAC, and Business Modules Deferred)

---

## 1. Isolation Hierarchy & Core Principles

Every customer organization in DCAM is represented by a `Tenant` (`tenants` table). Human users (`User`, `users` table) are global identities linked to one or more organizations via `TenantMembership` (`tenant_memberships` table):

```text
Tenant (tenants) ──< TenantMembership (tenant_memberships) >── User (users)
```

### Non-Negotiable Security Boundaries

1. **Frontend Filtering Is Never a Security Boundary:** UI route guards or client state never isolate data.
2. **Untrusted Tenant Identifiers:** Values from `X-Tenant-Id` headers, URL params, query strings, or request bodies are treated strictly as untrusted selection hints—never as authenticated identity or authorization.
3. **Fail-Closed By Default:** `TenantContextGuard` is registered globally via `APP_GUARD` in [app.module.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/app.module.ts). Every route fails closed (`401 Unauthorized` or `403 Forbidden`) unless explicitly decorated with `@PublicEndpoint()` (currently only `HealthController`).
4. **Defense in Depth:** Isolation is enforced independently at:
   - **Principal Verification (`AUTH_PRINCIPAL_RESOLVER`):** Consumes verified identity from the future Authentication module (default `UnconfiguredAuthPrincipalResolver` fails closed).
   - **Membership Validation (`TenantMembershipService`):** Verifies `ACTIVE` membership, `ACTIVE` user, `ACTIVE` tenant, and `joinedAt !== null` in PostgreSQL before sealing `AuthorizedTenantContext`.
   - **Application Repository Scoping (`TenantScopedRepositoryBase`):** Enforces explicit `tenantId` filters, rejects `tenantId` reassignment, and validates cross-tenant foreign keys.
   - **PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`):** Enforces `app.current_tenant_id` and `app.current_user_id` at the SQL engine layer under non-owner runtime role `dcam_app`.

---

## 2. Tenant Identification & Membership Validation

Implemented in [tenant-context-resolver.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/context/tenant-context-resolver.service.ts) and [tenant-membership.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/membership/tenant-membership.service.ts):

1. `TenantContextGuard` extracts the verified `AuthenticatedPrincipal` via `AUTH_PRINCIPAL_RESOLVER` and reads an optional `x-tenant-id` header as an untrusted hint (rejecting duplicate array headers or malformed/empty strings).
2. If `principal` is `null` or `principal.userId` is not a valid UUID → logs `AUTH_MISSING` / `AUTHORIZATION_FAILURE` and rejects with `401 Unauthorized`.
3. If `principal.sessionTenantId` is pinned and differs from `x-tenant-id` → logs `CROSS_TENANT_ACCESS_ATTEMPT` and rejects with `403 Forbidden`.
4. If neither `sessionTenantId` nor `x-tenant-id` is supplied → logs `TENANT_CONTEXT_MISSING` and rejects with `403 Forbidden` (never falls back to global queries).
5. `TenantMembershipService.validateAndCreateContext()` runs inside `TenantTransactionService.executeScopedVerificationTransaction({ userId, tenantId })` and verifies:
   - Membership exists for `(tenantId, userId)` (rejects unknown tenants, missing memberships, and multi-row anomalies).
   - `user.status === 'ACTIVE'` and `tenant.status === 'ACTIVE'`.
   - `membership.status === 'ACTIVE'` (rejects `INVITED`, `SUSPENDED` as `INACTIVE_MEMBERSHIP_ACCESS` and `REVOKED` as `REVOKED_MEMBERSHIP_ACCESS`) and `membership.joinedAt !== null`.
6. **Tenant Enumeration Prevention:** Unknown tenants, cross-tenant lookups, and suspended/revoked memberships all return an identical external HTTP payload (`403 Forbidden`, `"Access to the requested tenant is denied."`), while recording exact failure categories in `SecurityAuditService`.

---

## 3. Failure Handling & Security Audit Foundation

Implemented in [security-audit.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/audit/security-audit.service.ts) and [database.utils.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/database/database.utils.ts):

- **Safe Metadata Logging:** `SecurityAuditService` emits structured logs containing `eventCategory`, `outcome`, `reasonCode`, `correlationId`, `timestamp`, `userId`, `tenantId`, `requestedTenantId`, and `membershipId`. Keys matching `password`, `token`, `secret`, `cookie`, `authorization`, `apiKey`, `credential`, `privateKey`, or `rawBody` are automatically redacted.
- **Future `AuditEvent` Integration Point:** Exposes `SECURITY_AUDIT_SINK` (`SecurityAuditSink`) so the future Phase 11 Audit module can persist events into immutable `audit_logs` without altering security services.
- **Sanitized Database Errors:** `mapDatabaseError()` translates PostgreSQL `42501` (`insufficient_privilege` / RLS violations) to a sanitized `403 Forbidden` (`"Operation denied by database security policy."`) without exposing SQL queries, table names, or policy names.

---

## 4. Mandatory Standards for Future Modules

Every future tenant-owned module (`Sites`, `Buildings`, `Rooms`, `Racks`, `Assets`, `Clients`, `Contracts`, `Maintenance`, `Cables`, `WorkOrders`, `Reports`, `Attachments`, `Notifications`) MUST follow these rules:

1. **Extend `TenantScopedRepositoryBase`** ([tenant-scoped-repository.base.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/database/tenant-scoped-repository.base.ts)):
   - Wrap all DB operations in `this.executeInTenantTx(context, async (tx) => ...)`.
   - Never call `prismaService.<tenantModel>` directly outside `TenantTransactionService`.
   - Always pass `AuthorizedTenantContext` obtained from `@CurrentTenant()` or `TenantContextService.getRequiredContext()`.
2. **Use Provided Enforcement Helpers:**
   - `scopeWhere(context, where)` on reads/filters (rejects mismatched `where.tenantId`).
   - `bindCreateData(context, data)` on inserts (sets `tenantId` exclusively from verified context).
   - `sanitizeUpdateData(context, data)` on updates (prevents `tenantId` reassignment).
   - `assertBelongsToTenant(context, record, resourceName)` before returning loaded entities.
   - `assertRelatedRecordInTenant(context, lookup, relationName)` before creating foreign-key links (e.g., verifying a `siteId` or `portId` belongs to `context.tenantId`).
3. **Database Schema & Migrations:** Every new tenant-owned table must include `tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT`, composite indexes leading with `tenant_id`, `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and explicit `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies.

---

## 5. Remaining Dependencies & Limitations

- **Authentication Deferred:** `UnconfiguredAuthPrincipalResolver` rejects all non-public HTTP routes with `401` until the Authentication module (sessions/Argon2id/OIDC/API keys) provides a real `AUTH_PRINCIPAL_RESOLVER` implementation.
- **RBAC & Site/Client Scopes Deferred:** `roles` and `permissions` on `AuthorizedTenantContext` are typed placeholders pending the RBAC module; site-level and Client Portal (`client_id`) RLS predicates will extend the standard RLS policies when those modules are introduced.
- **Audit Persistence Deferred:** `SecurityAuditService` logs via NestJS/Pino and forwards to `SECURITY_AUDIT_SINK`; database-backed `AuditEvent` storage will be attached in Phase 11.
