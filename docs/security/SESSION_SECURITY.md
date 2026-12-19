# DCAM — Session, Token, Cookie & CSRF Security Policy

> **Phase:** Phase 3 (Prompt 05)
> **Core Components:** [auth-cookie.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/http/auth-cookie.service.ts), [csrf-protection.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/http/csrf-protection.service.ts), [auth.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/modules/auth/auth.service.ts)

---

## 1. Access & Refresh Token Lifecycle

### Access Token (Short-Lived Signed JWT)

- **Default TTL:** `900` seconds (`15` minutes, configurable via `JWT_ACCESS_TTL_SECONDS`).
- **Signing & Claims:** Signed via `@nestjs/jwt` (`JWT_SECRET` mandatory `>= 32` chars in `staging`/`production`; ephemeral CSPRNG per-process key in local `dev`/`test` if unset). Validated for `iss` (`JWT_ISSUER`), `aud` (`JWT_AUDIENCE`), `exp`, and `typ === 'access'`.
- **Minimal Claims:** `sub` (User ID), `sid` (`AuthSession.id`), `jti` (unique UUID), `tid` (informational `activeTenantId`), `typ`. Never embeds passwords, refresh tokens, or stale authorization role arrays.

### Opaque Refresh Token & Reuse Detection

- **Storage:** 256-bit cryptographically random opaque token (`generateOpaqueToken(32)`); only its SHA-256 hex digest (`tokenHash`) is stored in `refresh_tokens`. Raw refresh tokens are never persisted or logged.
- **Rotation & Concurrency Safety:** `POST /api/v1/auth/refresh` locks the `refresh_tokens` row using PostgreSQL `SELECT ... FOR UPDATE`, marks the presented token `consumedAt = now`, links `replacedByTokenId`, and issues a fresh child token in the same `tokenFamilyId`.
- **Reuse Detection:** Presenting an already consumed (`consumedAt !== null`) or revoked (`revokedAt !== null`) refresh token revokes the **entire `tokenFamilyId`** and marks `AuthSession.status = 'REVOKED'` (`revokedReason = 'REFRESH_TOKEN_REUSE_DETECTED'`), recording an `AUTH_REFRESH_REUSE_DETECTED` security event.

---

## 2. HTTP-Only Cookie & CSRF Protection Strategy

Browser authentication uses cookies exclusively (`credentials: 'include'`); tokens are **never** stored in `localStorage` or `sessionStorage`:

| Cookie Name          | `HttpOnly` | `Secure`                                  | `SameSite`         | `Path`         | Purpose                                           |
| :------------------- | :--------: | :---------------------------------------- | :----------------- | :------------- | :------------------------------------------------ |
| `dcam_access_token`  |   `true`   | `true` in prod/staging or `SameSite=None` | `COOKIE_SAME_SITE` | `/`            | Short-lived signed JWT access token               |
| `dcam_refresh_token` |   `true`   | `true` in prod/staging or `SameSite=None` | `COOKIE_SAME_SITE` | `/api/v1/auth` | Opaque refresh token scoped strictly to auth      |
| `dcam_csrf_token`    |  `false`   | `true` in prod/staging or `SameSite=None` | `COOKIE_SAME_SITE` | `/`            | Double-submit CSRF token echoed in `X-CSRF-Token` |

### CSRF Safeguards (`CsrfProtectionService`)

1. **Origin / Referer Allowlist Validation:** All state-changing (`POST`, `PUT`, `PATCH`, `DELETE`) requests supplying `Origin` or `Referer` must match configured `CORS_ORIGINS`. Wildcard `*` CORS is forbidden in production.
2. **Session-Bound Double-Submit Verification:** Cookie-authenticated state-changing requests (including `/auth/refresh` and `/auth/logout`) require `X-CSRF-Token` matching both the `dcam_csrf_token` cookie (constant-time) and `SHA-256(token) === AuthSession.csrfTokenHash` in PostgreSQL.

---

## 3. Session Management & Revocation Controls

- `GET /api/v1/auth/sessions` — Lists active sessions for the current user (`userAgentSummary`, timestamps, `isCurrent`), omitting `csrfTokenHash`, `ipAddressHash`, and `refreshTokenFamilyId`.
- `DELETE /api/v1/auth/sessions/:sessionId` — Verifies `session.userId === principal.userId` (returning `404` for cross-user attempts) and revokes the session + all child refresh tokens.
- `POST /api/v1/auth/logout` — Revokes the current session + refresh tokens and clears cookies.
- `POST /api/v1/auth/logout-all` — Revokes all active sessions + refresh tokens across all devices for the user.
- **Automatic Global Revocation:** Changing password (`/auth/password/change`) and resetting password (`/auth/password/reset`) atomically revoke all active sessions and refresh tokens.
