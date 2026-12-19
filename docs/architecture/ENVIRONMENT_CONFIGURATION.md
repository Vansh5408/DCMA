# DCAM — Environment Configuration

> **Phase:** Phase 1 — Enterprise Project Foundation & Development Environment

---

## 1. Environment Segregation Policy

1. **Frontend vs. Backend Separation:**
   - `apps/web` accepts **only** browser-safe `NEXT_PUBLIC_*` variables.
   - `apps/api` holds server-only configuration and reserved secret variables.
   - `scripts/check-env-hygiene.mjs` (`pnpm verify:env`) fails if `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `OPENAI_API_KEY`, or AWS access keys appear inside `apps/web/.env.example`.
2. **Startup Validation:**
   - `apps/api/src/config/env.schema.ts` validates all environment variables via Zod on startup (`ConfigModule.forRoot`). Invalid values fail startup immediately.
   - `apps/web/src/config/env.ts` validates public `NEXT_PUBLIC_*` variables via Zod using static property reads so Next.js safely inlines values into client bundles.
3. **No Insecure Production Defaults:**
   - In `NODE_ENV=production`, `CORS_ORIGINS=*` is rejected.
   - When `JWT_SECRET` is provided, minimum length `>= 32` is enforced, and placeholder prefixes (`changeme`, `secret`, `dev`, `test`, `default`) are rejected in `production`.

---

## 2. Backend Variables (`apps/api/.env.example`)

| Variable                         |   Required in Phase 1   | Default (Dev)                      | Purpose / Phase                                                                                         |
| :------------------------------- | :---------------------: | :--------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                       |           No            | `development`                      | Runtime mode (`development`, `test`, `staging`, `production`).                                          |
| `API_PORT`                       |           No            | `4000`                             | HTTP port bound by NestJS.                                                                              |
| `API_URL`                        |           No            | `http://localhost:4000`            | Canonical API base URL.                                                                                 |
| `WEB_URL`                        |           No            | `http://localhost:3000`            | Primary frontend origin URL.                                                                            |
| `CORS_ORIGINS`                   |           No            | `http://localhost:3000`            | Comma-separated CORS allowlist (never `*` in production).                                               |
| `LOG_LEVEL`                      |           No            | `info`                             | Pino log threshold (`fatal`..`silent`).                                                                 |
| `SWAGGER_ENABLED`                |           No            | `true` (non-prod) / `false` (prod) | Toggles `/api/docs` Swagger UI exposure.                                                                |
| `DATABASE_URL`                   |   Optional (until DB)   | Unset                              | PostgreSQL connection string (`postgresql://...`). See `.env.test.example` & `.env.production.example`. |
| `DATABASE_POOL_MAX`              |           No            | `10`                               | Maximum `pg.Pool` connections (`1..100`).                                                               |
| `DATABASE_POOL_IDLE_TIMEOUT_MS`  |           No            | `30000`                            | Idle pool client timeout (ms).                                                                          |
| `DATABASE_CONNECTION_TIMEOUT_MS` |           No            | `5000`                             | Connection acquisition timeout (ms).                                                                    |
| `DATABASE_SSL_MODE`              |           No            | `disable` (dev) / `require` (prod) | PostgreSQL TLS mode (`disable`, `require`, `verify-full`; `disable` forbidden in production).           |
| `DATABASE_STRICT_STARTUP`        |           No            | `false`                            | When `true`, API startup throws if initial PostgreSQL probe fails.                                      |
| `REDIS_URL`                      | **Optional (Reserved)** | Unset                              | Phase 3+/7+ Redis URL for sessions, rate limits, BullMQ.                                                |
| `JWT_SECRET`                     | **Optional (Reserved)** | Unset                              | Phase 3+ cryptographic signing secret (`>= 32` chars).                                                  |
| `AWS_REGION`                     | **Optional (Reserved)** | Unset                              | Phase 6+ AWS S3-compatible region.                                                                      |
| `AWS_S3_BUCKET`                  | **Optional (Reserved)** | Unset                              | Phase 6+ S3 bucket for floor plans, labels, and documents.                                              |
| `OPENAI_API_KEY`                 | **Optional (Reserved)** | Unset                              | Phase 12+ OpenAI key (backend/AI service only).                                                         |

---

## 3. Frontend Variables (`apps/web/.env.example`)

| Variable               | Required in Phase 1 | Default                 | Purpose                                                 |
| :--------------------- | :-----------------: | :---------------------- | :------------------------------------------------------ |
| `NEXT_PUBLIC_APP_NAME` |         No          | `DCAM`                  | Displayed application title & brand label.              |
| `NEXT_PUBLIC_API_URL`  |         No          | `http://localhost:4000` | Backend API origin queried by the browser/health probe. |
| `NEXT_PUBLIC_WEB_URL`  |         No          | `http://localhost:3000` | Public frontend base URL.                               |

Database credentials are **never required** to develop, test, or build `apps/web`.
