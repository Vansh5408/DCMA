# `apps/api/src/security`

Implements DCAM's Multi-Tenant Security & Isolation Foundation (Prompt 04):

- `auth-principal.contract.ts`: Typed `AuthenticatedPrincipal` and `AUTH_PRINCIPAL_RESOLVER` integration contract for the future Authentication module, with fail-closed `UnconfiguredAuthPrincipalResolver` default.
- `context/`: `AsyncLocalStorage`-backed `TenantContextService`, sealed `AuthorizedTenantContext`, `TenantContextResolverService`, `TenantContextMiddleware`, and typed security exceptions.
- `membership/`: `TenantMembershipService` validating active memberships in `tenant_memberships` under PostgreSQL RLS.
- `guards/` & `decorators/`: Global fail-closed `TenantContextGuard`, `@CurrentTenant()`, and `@PublicEndpoint()`.
- `audit/`: Credential-safe `SecurityAuditService` and `SECURITY_AUDIT_SINK` extension point for future Phase 11 `AuditEvent` persistence.

Authentication (Argon2id, sessions, MFA, OIDC) and full RBAC remain deferred to the upcoming IAM phase.
