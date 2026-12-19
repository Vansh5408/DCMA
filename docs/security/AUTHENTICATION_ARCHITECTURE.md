# DCAM — Authentication Architecture

> **Phase:** Phase 3 (Prompt 05) — Enterprise Authentication, Sessions & RBAC
> **Controller & Service:** [auth.controller.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/modules/auth/auth.controller.ts), [auth.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/modules/auth/auth.service.ts)
> **Principal Resolver:** [session-jwt-principal.resolver.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/auth-session/session-jwt-principal.resolver.ts)

---

## 1. Identity Separation Model

Global human identities (`User`) are strictly separated from credentials (`UserCredential`), sessions (`AuthSession`), and organization memberships (`TenantMembership`):

- **`User` (`users`):** Global platform identity (`email` normalized via `chk_users_email_normalized`, `displayName`, `status`, `emailVerifiedAt`, `isPlatformAdmin`). No organization owns a `User`.
- **`UserCredential` (`user_credentials`):** Stores Argon2id PHC password hashes separately from `User` so future OAuth 2.0 / OIDC SSO and WebAuthn/Passkeys plug in without altering core user identity.
- **`TenantMembership` (`tenant_memberships`):** Connects a `User` to one or more `Tenant` organizations.

---

## 2. Authentication Workflows

| Endpoint                                 | Guard Scope            | Purpose                                                                                                |
| :--------------------------------------- | :--------------------- | :----------------------------------------------------------------------------------------------------- |
| `POST /api/v1/auth/register`             | `@PublicEndpoint()`    | Creates `PENDING_VERIFICATION` user (`isPlatformAdmin=false`) + `UserCredential` + verification token. |
| `POST /api/v1/auth/verify-email/request` | `@PublicEndpoint()`    | Issues single-use hashed email verification token via `AuthEmailDeliveryService` (generic response).   |
| `POST /api/v1/auth/verify-email/confirm` | `@PublicEndpoint()`    | Validates single-use verification token (`FOR UPDATE`) and activates `PENDING_VERIFICATION` user.      |
| `POST /api/v1/auth/login`                | `@PublicEndpoint()`    | Verifies Argon2id hash, creates `AuthSession` + `RefreshToken`, sets HTTP-only cookies + CSRF cookie.  |
| `POST /api/v1/auth/refresh`              | `@PublicEndpoint()`    | Validates CSRF + `FOR UPDATE` single-use refresh token rotation and reuse detection.                   |
| `GET /api/v1/auth/me`                    | `@AuthenticatedOnly()` | Returns verified user profile, authorized memberships, active tenant, and live DB permissions.         |
| `POST /api/v1/auth/tenant/switch`        | `@AuthenticatedOnly()` | Validates active `TenantMembership` and updates `AuthSession.activeTenantId` + access cookie.          |

### Request Authentication Pipeline

1. **Passport JWT & Session Resolver (`SessionJwtPrincipalResolver` + `JwtAuthStrategy`):**
   Extracts JWT from `dcam_access_token` HTTP-only cookie (or `Authorization: Bearer` header for machine/test calls), verifies signature, issuer, audience, expiration, and validates live `AuthSession` (`status='ACTIVE'`, `revokedAt IS NULL`, `expiresAt > now`) and `User` (`status='ACTIVE'`) in PostgreSQL.
2. **Global Guard Chain (`AppModule`):**
   `AuthenticationGuard` → `TenantContextGuard` → `PermissionsGuard`.

---

## 3. Rate Limiting & Email Delivery Boundaries

- **Rate Limiting (`AuthThrottlerGuard`):** Backed by `@nestjs/throttler` (`AUTH_RATE_LIMIT_TTL_MS`, `AUTH_RATE_LIMIT_MAX`, plus `@AuthRateLimitScale` fractional ceilings of `0.5x` on registration, verification, and password reset and `0.75x` on login), emitting `RATE_LIMIT_EXCEEDED` audit events and `429 RATE_LIMITED` envelopes.
- **Email Provider Abstraction (`AUTH_EMAIL_PROVIDER`):** `AuthEmailDeliveryService` integrates future SMTP/SES providers without hardcoding credentials. In `development`/`test` without an external provider, tokens queue in an in-memory test-only buffer (`development_sink`) and are never logged or returned in HTTP responses; in `staging`/`production`, unconfigured delivery honestly returns `mode: 'unconfigured'`.

---

## 4. Future MFA & Enterprise SSO Integration Boundaries

- **MFA (TOTP / Recovery Codes / WebAuthn):** Future `mfa_factors` and `mfa_verified_at` fields on `AuthSession` will gate step-up challenges inside `AuthService.login()` before setting full session status.
- **Enterprise SSO (OAuth 2.0 / OIDC):** Future `oidc_providers` and federated identity link tables will attach directly to `User.id`, authenticating into `AuthSession` without redesigning `User`, `TenantMembership`, or `MembershipRole`.
- **Current Status:** MFA and OIDC SSO are **not implemented** in Prompt 05; only the extension boundaries are prepared.
