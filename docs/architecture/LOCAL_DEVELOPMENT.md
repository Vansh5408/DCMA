# DCAM — Local Development Guide

> **Phase:** Phase 1 — Enterprise Project Foundation & Development Environment
> **Prerequisites:** Node.js `>=24.11.1 <25`, `pnpm` (`11.14.0`), and optionally Docker Desktop for future Phase 2+ services.

---

## 1. Install Dependencies

From the repository root (`c:\Users\jinda\Desktop\dcam`):

```bash
pnpm install
```

This installs all workspace dependencies (`packages/config`, `packages/contracts`, `apps/api`, `apps/web`) using the pinned `pnpm-lock.yaml`.

To run Playwright browser E2E tests locally, also install Chromium once:

```bash
pnpm --filter @dcam/web exec playwright install chromium
```

---

## 2. Environment Setup (Optional for Local Defaults)

Both `apps/web` and `apps/api` run out-of-the-box in `development` mode without database credentials. To customize settings locally:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Never commit `.env` or `.env.local` files.

---

## 3. Running Applications

### Start Frontend Only (No Database Required)

```bash
pnpm dev:web
```

Opens Next.js on `http://localhost:3000`.

### Start Backend API Only

```bash
pnpm dev:api
```

Starts NestJS on `http://localhost:4000`:

- Health Endpoint: `GET http://localhost:4000/api/v1/health`
- Swagger / OpenAPI UI: `http://localhost:4000/api/docs`

### Start Both Frontend & Backend Together

```bash
pnpm dev
```

---

## 4. Quality Assurance Commands

| Command             | Scope                 | Description                                                                                       |
| :------------------ | :-------------------- | :------------------------------------------------------------------------------------------------ |
| `pnpm verify:env`   | Repo root             | Verifies `.env.example` presence and ensures no private secrets exist in `apps/web/.env.example`. |
| `pnpm format:check` | Entire workspace      | Checks Prettier formatting compliance.                                                            |
| `pnpm format`       | Entire workspace      | Applies Prettier formatting fixes.                                                                |
| `pnpm typecheck`    | Contracts + API + Web | Builds `@dcam/contracts` and runs strict TypeScript checks across all packages.                   |
| `pnpm lint`         | Contracts + API + Web | Runs ESLint 9 checks across all source and test directories.                                      |
| `pnpm test`         | Contracts + API + Web | Runs Vitest (`@dcam/contracts`, `@dcam/web`) and Jest + Supertest (`@dcam/api`).                  |
| `pnpm test:cov`     | API + Web             | Generates Jest and Vitest V8 coverage reports.                                                    |
| `pnpm build`        | Contracts + API + Web | Produces production builds (`tsc`, `nest build`, `next build`).                                   |
| `pnpm test:e2e`     | Web                   | Runs Playwright Chromium smoke tests against a production `next start` server.                    |

---

## 5. Local PostgreSQL & Prisma Commands

Start PostgreSQL via Docker Compose (requires Docker Desktop running):

```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d postgres
pnpm --filter @dcam/api prisma:validate
pnpm --filter @dcam/api prisma:generate
pnpm --filter @dcam/api prisma:migrate:deploy
pnpm --filter @dcam/api test:db
```

The API exposes both `GET /api/v1/health` (liveness + dependency states) and `GET /api/v1/health/ready` (strict `200`/`503` PostgreSQL readiness probe).
