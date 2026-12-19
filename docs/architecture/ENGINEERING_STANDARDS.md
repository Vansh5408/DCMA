# DCAM — Engineering Standards (Implemented Baseline)

> **Phase:** Phase 1 — Enterprise Project Foundation & Development Environment
> **Scope:** Tooling, strict TypeScript, linting, formatting, API contracts, and workspace conventions currently enforced in code.

---

## 1. TypeScript Strictness

All workspaces extend `packages/config/tsconfig.base.json`:

- `"strict": true`
- `"noUncheckedIndexedAccess": true`
- `"noImplicitOverride": true`
- `"noFallthroughCasesInSwitch": true`
- `"noImplicitReturns": true`
- `"forceConsistentCasingInFileNames": true`
- `"isolatedModules": true`

### Module Resolution Alignment

- `@dcam/contracts` and `@dcam/api` compile with `"module": "NodeNext"` and `"moduleResolution": "NodeNext"` (TypeScript `6.0.3`), using explicit `.js` relative import specifiers without legacy `node10` or `baseUrl` deprecations.
- `@dcam/web` uses `"module": "ESNext"` and `"moduleResolution": "Bundler"` aligned with Next.js `16.5.3` Turbopack and Vitest `5.1.2`.

---

## 2. Linting & Code Formatting

Shared ESLint 9 flat config (`packages/config/eslint.base.mjs`) enforces:

- `@typescript-eslint/no-explicit-any`: `error`
- `@typescript-eslint/no-unused-vars`: `error` (underscore `_` ignore pattern enabled)
- `@typescript-eslint/consistent-type-imports`: `error` in `packages/contracts` and `apps/web`; disabled in `apps/api/eslint.config.mjs` because NestJS dependency injection relies on TypeScript `emitDecoratorMetadata` runtime class references.
- `no-console`: `error` (allowing `console.warn` and `console.error` where needed; backend uses `nestjs-pino`).
- `sort-imports`: `error` (alphabetical member imports).
- Prettier formatting (`100` print width, single quotes, trailing commas, LF endings via `.editorconfig` and `.prettierrc`).

---

## 3. API & Error Conventions

- **Global Prefix:** All backend REST endpoints live under `/api/v1`.
- **Request Correlation:** `requestIdMiddleware` validates incoming `x-request-id` headers (alphanumeric/UUID characters up to 64 chars) or generates a UUIDv4, propagates it to Pino logs, and returns `x-request-id` on responses.
- **Success Envelope (`ResponseEnvelopeInterceptor`):**
  ```json
  {
    "data": {},
    "meta": { "requestId": "...", "timestamp": "..." }
  }
  ```
- **Error Envelope (`AllExceptionsFilter`):** Sanitizes unhandled exceptions, prevents stack trace leakage in HTTP responses, and formats errors against `ApiErrorResponseSchema` from `@dcam/contracts`.
- **Input Validation:** `ZodValidationPipe` parses payloads using Zod schemas and returns structured `VALIDATION_ERROR` details on failure.

---

## 4. Security Baseline Implemented in Phase 1

- **HTTP Headers:** `helmet` enabled in `apps/api` and explicit security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) configured in `apps/web/next.config.ts`.
- **CORS:** Explicit allowlist parsed from `CORS_ORIGINS`; wildcard `*` is rejected by `apiEnvSchema` when `NODE_ENV=production`.
- **Log Redaction:** `LoggerModule` redacts `authorization`, `cookie`, `x-api-key`, `set-cookie`, `password`, `token`, and `secret`.
- **Honest Health Reporting:** `/api/v1/health` checks actual registered dependency probes; unconfigured DB, Redis, and storage report `"unconfigured"`.
- **Supply-Chain Policy:** `pnpm-workspace.yaml` restricts lifecycle build scripts via `allowBuilds` (`@parcel/watcher: true`, `@scarf/scarf: false`).
