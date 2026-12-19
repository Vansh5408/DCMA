# DCAM — Password & Verification Token Security

> **Phase:** Phase 3 (Prompt 05)
> **Implementation:** [password-hasher.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/crypto/password-hasher.service.ts), [token-crypto.utils.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/security/crypto/token-crypto.utils.ts), [auth.service.ts](file:///c:/Users/jinda/Desktop/dcam/apps/api/src/modules/auth/auth.service.ts)

---

## 1. Argon2id Password Hashing

DCAM uses **Argon2id** via Node.js 24's built-in OpenSSL Argon2 implementation (`node:crypto` `argon2('argon2id', ...)`):

- **Parameters:** `memory = 65536` KiB (64 MiB), `passes = 3`, `parallelism = 1`, `tagLength = 32` bytes, unique CSPRNG `16`-byte salt per password.
- **Storage Format:** Standard PHC string `$argon2id$v=19$m=65536,t=3,p=1$<salt>$<hash>` stored exclusively in `user_credentials.password_hash`.
- **Verification Hardening:** Constant-time digest comparison via `crypto.timingSafeEqual`, strict parameter bounds on PHC parsing, and dummy Argon2id execution (`verifyDummyPassword`) on unknown-email logins to mitigate timing enumeration.

---

## 2. Password Strength & Hygiene Policy

Enforced identically across frontend (`RegisterForm`, `ResetPasswordForm`, `AccountWorkspaceView`) and backend (`ZodValidationPipe` + `PasswordHasherService`):

- Length: `12` to `128` characters.
- Complexity: At least 1 lowercase letter, 1 uppercase letter, 1 digit, and 1 special character, with no leading/trailing spaces.
- Context & Common Checks: Rejects passwords containing the user's email, email local-part (`>= 4` chars), display name (`>= 4` chars), or common weak dictionary values.

---

## 3. Password Change, Reset & Email Verification Flows

### Change Password (`POST /api/v1/auth/password/change`)

- Requires authenticated session (`@AuthenticatedOnly()`) + CSRF verification when cookie-authenticated.
- Verifies `currentPassword` against `UserCredential.passwordHash`.
- Rejects identical `newPassword === currentPassword`.
- Updates `passwordHash` and **revokes all active `AuthSession`s and `RefreshToken`s** transactionally.

### Forgot & Reset Password (`POST /api/v1/auth/password/forgot`, `POST /api/v1/auth/password/reset`)

- **Non-Enumerating Forgot Response:** Always returns `200 OK` with the exact same generic message regardless of email existence.
- **Single-Use Hashed Tokens:** Generates a 256-bit random token (`generateOpaqueToken(32)`), stores only its SHA-256 hex hash in `password_reset_tokens` with a `30`-minute expiry (`PASSWORD_RESET_TTL_SECONDS=1800`), revoking any prior unused tokens.
- **Reset Consumption:** Locks token row (`FOR UPDATE`), verifies unused/unrevoked/unexpired state, updates `UserCredential`, marks `consumedAt`, and revokes all user sessions & refresh tokens.

### Email Verification (`POST /api/v1/auth/verify-email/request`, `POST /api/v1/auth/verify-email/confirm`)

- Stores SHA-256 token hashes in `email_verification_tokens` (`EMAIL_VERIFICATION_TTL_SECONDS=86400`).
- Confirmation consumes token atomically (`FOR UPDATE`), sets `emailVerifiedAt`, and transitions `PENDING_VERIFICATION` → `ACTIVE` (never reactivating `SUSPENDED` or `DEACTIVATED` accounts).
- Raw tokens are never exposed in API responses or logs.
