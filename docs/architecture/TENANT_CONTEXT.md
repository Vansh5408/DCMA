# DCAM — Tenant Context Management & Transaction Safety

> **Phase:** Phase 2B (Prompt 04)
> **Core Files:**
>
> - [tenant-context.types.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/context/tenant-context.types.ts)
> - [tenant-context.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/context/tenant-context.service.ts)
> - [tenant-context.middleware.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/context/tenant-context.middleware.ts)
> - [tenant-transaction.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/database/tenant-transaction.service.ts)

---

## 1. `AuthorizedTenantContext` Contract

`AuthorizedTenantContext` is an immutable, frozen TypeScript structure sealed via `sealAuthorizedTenantContext()` and tracked in an internal `WeakSet`:

```ts
export interface AuthorizedTenantContext {
  readonly userId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantStatus: TenantStatus;
  readonly membershipId: string;
  readonly membershipStatus: MembershipStatus;
  readonly joinedAt: Date;
  readonly actorType: AuthActorType;
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
  readonly correlationId: string;
  readonly authSessionId?: string;
  readonly resolvedAt: Date;
}
```

- **Anti-Forgery & Immutability:** `Object.freeze()` (including `roles` and `permissions` arrays) combined with `WeakSet` registration ensures plain object literals or spread-cloned objects (`{ ...ctx, tenantId: otherTenant }`) fail `isAuthorizedTenantContext()` immediately.

---

## 2. Authentication Principal Integration Contract

Defined in [auth-principal.contract.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/auth-principal.contract.ts):

- `AuthenticatedPrincipal` represents the verified identity produced by the future Authentication module (`userId`, `userStatus`, `actorType`, optional pinned `sessionTenantId`, `authSessionId`, `roles`, `permissions`).
- `AUTH_PRINCIPAL_RESOLVER` is the NestJS DI token consumed by `TenantContextGuard`.
- Until Prompt 05 (Authentication), `UnconfiguredAuthPrincipalResolver` is bound by default and always returns `null` (fail-closed `401 Unauthorized`). No fake authentication or header-trusted identity exists.
- Automated tests override `AUTH_PRINCIPAL_RESOLVER` inside isolated `Test.createTestingModule` harnesses—never in production controllers.

---

## 3. Asynchronous Context Propagation (`AsyncLocalStorage`)

`TenantContextService` uses Node.js `AsyncLocalStorage<RequestScopeStore>` rather than NestJS `Scope.REQUEST` so providers remain singletons while maintaining strict per-request async isolation:

1. **HTTP Scope Initialization:** `configureApp()` ([app.setup.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/app.setup.ts)) mounts `createTenantContextMiddleware()` immediately after `requestIdMiddleware`, wrapping `next()` in `tenantContextService.runRequestScope(correlationId, ...)`.
2. **One-Time Request Sealing:** `TenantContextGuard` validates the principal and membership via `TenantContextResolverService`, attaches the sealed context onto a non-enumerable symbol (`REQUEST_TENANT_CONTEXT_SYMBOL`) for `@CurrentTenant()`, and calls `bindRequestContext(authorizedContext)`. Re-binding a different tenant inside the same request throws `CrossTenantTransactionConflictException`.
3. **Programmatic / Background Job Propagation:** `tenantContextService.runWithContext(authorizedContext, callback)` binds an isolated `AsyncLocalStorage` frame for background jobs or unit tests and cleans up automatically when `callback` resolves or rejects.
4. **Fail-Closed Accessors:** `getRequiredContext()`, `getTenantId()`, and `getUserId()` throw `TenantContextMissingException` (`403 Forbidden`) when invoked outside an authorized scope.

---

## 4. Tenant-Scoped Transactions (`TenantTransactionService`)

`TenantTransactionService` ([tenant-transaction.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/database/tenant-transaction.service.ts)) provides `withTenantContext(context, callback, options)` (aliased as `runInTenantTx`):

1. **Context Verification:** Calls `isAuthorizedTenantContext(context)` before opening any database connection.
2. **Single-Transaction GUC Binding:** Opens `prismaService.$transaction(...)` and executes parameterized `set_config('app.current_user_id', userId, true)` and `set_config('app.current_tenant_id', tenantId, true)` before invoking `callback(tx)`.
3. **Connection Pool Safety:** Because `set_config(..., true)` is strictly transaction-local, PostgreSQL discards both variables upon `COMMIT` or `ROLLBACK` before the connection returns to `pg.Pool`. Persistent session `SET` commands are prohibited.
4. **No Unsafe Global Prisma Middleware:** DCAM intentionally avoids global Prisma query-extension/middleware auto-injection of `tenantId`, which could obscure authorization checks or leak outside explicit transaction boundaries.

### Nested Transactions & Propagation Behavior

`TenantTransactionService` tracks the active transaction in an internal `AsyncLocalStorage<ActiveTenantTransaction>`:

- **Same `(userId, tenantId)` Nesting (`REQUIRED` Propagation):** If service A calls service B inside `withTenantContext(ctx, ...)`, the inner call detects the matching `(userId, tenantId)` transaction and propagates the existing `PrismaTransactionClient` (`depth + 1`) so both share the exact ACID transaction and `SET LOCAL` context without deadlocking or opening an uncoordinated outer connection. An exception in any inner call aborts and rolls back the outer transaction cleanly.
- **Conflicting Isolation Level:** Attempting to change `isolationLevel` inside a nested call throws `CrossTenantTransactionConflictException`.
- **Cross-Tenant Nesting Prohibited:** Attempting to open `withTenantContext(ctxB, ...)` while inside an active transaction for `ctxA` immediately rejects with `CrossTenantTransactionConflictException` (`403 Forbidden`) and logs `CROSS_TENANT_ACCESS_ATTEMPT`.
