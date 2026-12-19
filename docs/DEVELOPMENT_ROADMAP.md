# DCAM — Master Development Roadmap (Phases 0–15)

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Completed:** Phase 0 (Inspection & Architecture Documentation).
> **Next Recommended Phase:** Phase 1 — Project Foundation and Engineering Standards.

This roadmap sequences all **25 mandatory modules** across **Phases 0–15** so foundational security, multi-tenancy, spatial modeling, and core asset graphs are solid before higher-level operational, AI, commercial, and digital twin capabilities layer on top without refactoring.

---

## Dependency Overview

```mermaid
flowchart TD
    P0["Phase 0: Discovery & Docs"] --> P1["Phase 1: Monorepo & Standards"]
    P1 --> P2["Phase 2: PostgreSQL, Prisma & RLS"]
    P2 --> P3["Phase 3: AuthN, RBAC & MFA/OIDC"]
    P3 --> P4["Phase 4: Orgs, Sites, Clients & Exec Shell (Mods 1,2,4,9)"]
    P4 --> P5["Phase 5: Floor Plan & Rack Engine (Mods 5,6)"]
    P5 --> P6["Phase 6: Assets, Components, Warranties & QR (Mods 7,8,12,13)"]
    P6 --> P7["Phase 7: Power & Electrical (Mod 10)"]
    P6 --> P8["Phase 8: Network, Cabling & IPAM (Mod 11)"]
    P7 --> P9["Phase 9: Maintenance, Incidents & Changes (Mods 14,15)"]
    P8 --> P9
    P9 --> P10["Phase 10: Client Portal & Commercial Base (Mods 16,19)"]
    P9 --> P11["Phase 11: Reporting, Audit & Compliance (Mods 21,22)"]
    P10 --> P12["Phase 12: AI Intelligence Center (Mod 20)"]
    P10 --> P13["Phase 13: Procurement, Spares, ITAD & Full Finance (Mods 17,18,19)"]
    P7 --> P14["Phase 14: Digital Twin & Energy Intelligence (Mod 25)"]
    P12 --> P14
    P11 --> P15["Phase 15: SaaS Billing, Integrations & Prod Deploy (Mods 23,24)"]
    P13 --> P15
    P14 --> P15
```

---

## Phase-by-Phase Execution Plan

### Phase 0: Architecture and Discovery _(COMPLETED)_

- **Scope:** Full repository audit, toolchain evaluation, 25-module catalog, database/RLS design, physical rack engine design, coding/testing standards, and roadmap.
- **Deliverables:** 9 architecture documents under `docs/` + `README.md`.

### Phase 1: Project Foundation and Engineering Standards

- **Scope:** Initialize Git & `pnpm` monorepo (`apps/web`, `apps/api`, `packages/contracts`, `packages/domain-math`, `packages/config`), strict TypeScript configs, Tailwind CSS v4 + shadcn/ui base shell, NestJS app skeleton with Swagger/OpenAPI + Pino logging + health endpoints, Docker Compose (PostgreSQL, Redis, S3-compatible local storage), ESLint/Prettier, Vitest + Jest + Playwright harnesses, GitHub Actions CI.
- **Exit Gate:** `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `docker compose up` pass cleanly with zero business hacks.

### Phase 2: Database and Multi-Tenant Security _(Module 02 Core + Module 22 Audit Core)_

- **Scope:** Initialize Prisma ORM + PostgreSQL `dcam_migrator` / `dcam_app` roles, `organizations`, `organization_settings`, `audit_logs` (immutable partitioned table), `TenantDbContext` (`SET LOCAL` transaction wrapper), and PostgreSQL RLS policies.
- **Exit Gate:** Automated Supertest/PostgreSQL RLS suite proves fail-closed isolation and zero pool-bleeding under concurrent requests.

### Phase 3: Authentication and Authorization _(Module 03)_

- **Scope:** `users`, `sessions` (HTTP-only secure opaque cookies), Argon2id password hashing, TOTP MFA + recovery codes, OAuth 2.0 / OIDC per-tenant SSO, RBAC roles/permissions, site-scoped guards, rate limiting, and auth audit logging.
- **Exit Gate:** Auth, MFA, OIDC mock flow, session revocation, and RBAC negative tests pass 100%.

### Phase 4: Organization and Facility Management _(Modules 01 Shell, 02, 04, 09 Base)_

- **Scope:** Organization management UI/API, Sites → Buildings/Halls → Zones/Cages → Rows hierarchy, base Client entities & site-level access filtering, and initial Executive Dashboard shell pulling real database counts (zero fake KPIs).
- **Exit Gate:** Multi-site tenant management and site-scoped authorization tests pass.

### Phase 5: Floor Plan and Rack Management _(Modules 05, 06)_

- **Scope:** `packages/domain-math` isomorphic 3D rack collision engine, `racks` (42U/48U/custom), unified `rack_placements` (Front/Rear/Full/Zero-U/Half-width), optimistic concurrency `FOR UPDATE`, `rack_snapshots` & diffing, synchronized Front/Rear elevation UI (`@dnd-kit`), and 2D Interactive Floor Plan editor/viewer (`floor_plans`, `floor_plan_items`).
- **Exit Gate:** Dual-elevation sync, depth collision math, concurrent placement locking, and Playwright rack drag-and-drop tests pass.

### Phase 6: Asset Inventory and Lifecycle _(Modules 07, 08, 09 Ownership, 12 Base, 13)_

- **Scope:** `device_models` catalog, serialized `assets`, `asset_ownerships` (colocation/MSP/operator), `hardware_components` (CPU/RAM/NIC/drives/SFPs), `asset_lifecycle_events`, Warranty/AMC & EOS/EOL base tracking, QR/Barcode label generation & mobile scan resolution routes, and S3-backed asset documents/photos.
- **Exit Gate:** Asset onboarding → rack mounting → component tracking → QR scan audit flow verified end-to-end.

### Phase 7: Power and Electrical Management _(Module 10)_

- **Scope:** Facility power chain (`power_feeds`, `ups_units`, `busways`, `pdus`, `power_circuits`), Rack PDU outlet mapping (`power_links`), A+B feed redundancy validation, breaker/rack wattage capacity alerts, BullMQ telemetry rollup jobs, and Recharts power utilization visuals.
- **Exit Gate:** End-to-end power chain tracing and rack power budget enforcement verified.

### Phase 8: Network and Cable Management _(Module 11)_

- **Scope:** `network_ports`, `patch_panels`, `cables` & `cable_endpoints`, multi-hop physical cable tracing (`Server NIC -> Patch Panel -> Core Switch`), VLAN/IPAM (`vlans`, `ip_prefixes`, `ip_addresses`) with CIDR overlap checks, and interactive topology graph view.
- **Exit Gate:** Point-to-point cable trace accuracy and double-termination prevention tests pass.

### Phase 9: Maintenance and Operations _(Modules 12 Alerts, 14, 15)_

- **Scope:** Preventive maintenance schedules, Work Orders with task checklists & SLA timers, Incident Management, Change Requests (RFC) with automated dependency impact preview (reading Rack/Power/Network links) & CAB approval gates, plus BullMQ Warranty/AMC/EOL renewal alerts.
- **Exit Gate:** Full RFC impact analysis → approval → rack/asset execution → snapshot audit trail verified.

### Phase 10: Client Portal and Commercial Management _(Modules 16, 19 Base)_

- **Scope:** Dedicated Client Portal route group & scoped API serializers (`client_id` RLS + cost/vendor redaction), colocation client rack/asset/power/ticket views, commercial space/power rate cards, and usage metering foundations.
- **Exit Gate:** Comprehensive Client Portal penetration/isolation test suite proves zero sibling-client or operator-cost leakage.

### Phase 11: Reports, Audit and Compliance _(Modules 21, 22 Full, 01 Expansion)_

- **Scope:** Custom report definitions, scheduled BullMQ async CSV/XLSX/PDF exports to S3, Compliance Center (SOC 2 / ISO 27001 / Tier evidence vault & periodic access reviews), immutable audit log explorer & export, and Executive Dashboard BI rollups.
- **Exit Gate:** Async exports enforce RBAC + tenant + client scopes and clean audit trails.

### Phase 12: AI Intelligence Center _(Module 20)_

- **Scope:** Containerized `apps/ai-service` (Python FastAPI + OpenAI API Structured Outputs & Vision), rack elevation photo audit pipeline, packing slip / invoice / warranty PDF extraction, deterministic cross-validation rules, and mandatory human-review staging queue (`ai_review_proposals`).
- **Exit Gate:** Signed internal service auth, SSRF-free S3 presigned reads, and golden-file extraction accuracy suite verified.

### Phase 13: Procurement and Financial Management _(Modules 17, 18, 19 Full)_

- **Scope:** Vendors, RFQs, Purchase Orders & Goods Receipts (auto-creating `STAGING` assets/spares), Spare Parts warehouses & reorder alerts, RMA repairs, ITAD disposition with S3 wipe certificates, and full commercial client invoicing & asset TCO/depreciation.
- **Exit Gate:** PO → GRN → Asset/Spare → Work Order consumption → Client Billing / ITAD chain verified.

### Phase 14: Digital Twin and Energy Intelligence _(Module 25)_

- **Scope:** Thermal zones, PUE/DCiE analytics, stranded space/power/cooling discovery, "What-If" rack placement & failure-domain simulation engine (simulating UPS/feed loss or high-density AI/GPU rack additions), and ESG carbon reporting.
- **Exit Gate:** Simulation runs purely in read-only sandbox projections without mutating live production inventory.

### Phase 15: SaaS Billing, Integrations and Production Deployment _(Modules 23, 24)_

- **Scope:** SaaS subscription plans, tenant quota enforcement (sites/racks/users/AI credits), billing provider webhooks, outbound signed webhooks with SSRF protection & DLQ, ITSM/DCIM connectors (ServiceNow/Jira/SNMP/Redfish collectors), automation rules engine, and AWS production IaC + Sentry/OpenTelemetry observability dashboards.
- **Exit Gate:** Load/soak testing, disaster recovery drill, security penetration verification, and production readiness sign-off.
