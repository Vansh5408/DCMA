# DCAM — Multi-Tenant Authorization & Guard Pipeline

> **Phase:** Phase 3 (Prompt 05) integrating with Phase 2B (Prompt 04)
> **Guards:** [authentication.guard.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/guards/authentication.guard.ts), [tenant-context.guard.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/guards/tenant-context.guard.ts), [permissions.guard.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/guards/permissions.guard.ts)

---

## 1. Three-Stage Fail-Closed Guard Chain

Every incoming HTTP request executes through three sequential global `APP_GUARD` layers in [app.module.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/app.module.ts):

```text
Request ─▶ 1. AuthenticationGuard (JWT / Session / CSRF -> 401/403)
        ─▶ 2. TenantContextGuard (TenantMembership + ALS -> 400/403)
        ─▶ 3. PermissionsGuard (DB MembershipRole -> @RequirePermissions -> Default Deny 403)
```

### Route Decorators

| Decorator                       | Auth Required | Tenant Required | Permission Evaluation                                         |
| :------------------------------ | :-----------: | :-------------: | :------------------------------------------------------------ |
| `@PublicEndpoint()`             |      No       |       No        | Skipped (health probes & login/register)                      |
| `@AuthenticatedOnly()`          |      Yes      |       No        | Skipped (`/auth/me`, `/auth/tenant/switch`, `/auth/sessions`) |
| `@RequireAnyTenantMembership()` |      Yes      |       Yes       | Any active membership (tenant-isolation probes)               |
| `@RequirePermissions(...keys)`  |      Yes      |       Yes       | All listed permissions verified in DB                         |
| _(Unannotated route)_           |      Yes      |       Yes       | **Default Deny (`403 Forbidden`)**                            |

---

## 2. Tenant Selection & Live Database RBAC Evaluation

1. **No Frontend Role or Tenant Trust:** `TenantContextGuard` ignores unverified client role arrays and treats `X-Tenant-Id` strictly as a selection hint validated against `TenantMembership` (`ACTIVE` user, `ACTIVE` tenant, `ACTIVE` membership, `joinedAt !== null`).
2. **Session-Bound Tenant Switching (`POST /api/v1/auth/tenant/switch`):** Multi-organization users switch tenants explicitly on the server, updating `AuthSession.activeTenantId` and minting an updated access cookie only after `TenantMembershipService.validateAndCreateContext()` succeeds.
3. **Zero Cross-Tenant Role Leakage:** `RbacEvaluationService` queries `membership_roles` → `role_permissions` → `permissions` inside `TenantTransactionService.withTenantContext(tenantContext, ...)` under PostgreSQL `FORCE ROW LEVEL SECURITY`. A user who is `Organization Owner` in Tenant A and `Client Viewer` in Tenant B immediately receives only `Client Viewer` permissions upon switching to Tenant B.
4. **Frontend Navigation Disclaimer:** `SidebarNav` uses `hasPermission()` solely for client UX filtering (`UI visibility only; API enforces RBAC`). Backend endpoints independently enforce `PermissionsGuard` and PostgreSQL RLS on every request.

---

## 3. Verification & Test Coverage

- **Unit Suites:** `password-hasher.service.spec.ts`, `csrf-protection.service.spec.ts`, `permissions.guard.spec.ts` (plus Prompt 04 context, membership, resolver, transaction, and audit unit suites).
- **API E2E Suite:** [auth-rbac.e2e-spec.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/test/auth-rbac.e2e-spec.ts) verifying registration, verification, Argon2id login, cookies, CSRF, refresh rotation & reuse revocation, password change/forgot/reset, session listing/revocation, multi-tenant RBAC differences, default-deny, and `429` rate limiting.
- **PostgreSQL RLS DB Suite:** [auth-rbac.db-spec.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/test/auth-rbac.db-spec.ts) (executes via `pnpm --filter @dcam/api test:db` against isolated `dcam_test` as `dcam_app`).
- **Frontend Suite:** [AuthWorkspace.spec.tsx](file:///c:/Users/jinda/Desktop/dcam/apps/web/src/features/auth/__tests__/AuthWorkspace.spec.tsx) verifying Zod validation, cookie+CSRF requests without browser storage, tenant switching, session revocation, and permission-aware navigation.
