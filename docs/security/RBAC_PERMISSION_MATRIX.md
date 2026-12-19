# DCAM — RBAC Role & Granular Permission Matrix

> **Phase:** Phase 3 (Prompt 05)
> **Shared Catalog:** [rbac.ts](file:///c:/Users/jinda/Desktop/dcam/packages/contracts/src/rbac.ts)
> **Migration Seed:** [migration.sql](file:///c:/Users/jinda/Desktop/dcam/apps/api/prisma/migrations/20261220020000_auth_sessions_rbac_foundation/migration.sql)

---

## 1. RBAC Data Model & Isolation Rules

- **`Permission` (`permissions`):** Global read-only catalog (`88` granular keys across all `25` DCAM modules). Runtime role `dcam_app` holds `SELECT`-only privilege.
- **`Role` (`roles`):** Supports `SYSTEM` templates (`isSystemRole = true`, `tenantId = NULL`) and `TENANT` custom roles (`isSystemRole = false`, `tenantId NOT NULL`). Enforced by `chk_roles_scope_tenant_consistency` and PostgreSQL `FORCE ROW LEVEL SECURITY` (`dcam_app` cannot create, modify, or delete system roles).
- **`RolePermission` (`role_permissions`):** Maps roles to permissions with tenant-scoped RLS on custom roles.
- **`MembershipRole` (`membership_roles`):** Assigns roles strictly to a `TenantMembership` (`membershipId`, `tenantId`), never globally to `User`. Protected by composite FK `(membership_id, tenant_id)` and PostgreSQL RLS `WITH CHECK` guaranteeing a Tenant B role can never be assigned to a Tenant A membership.
- **Platform Super-Admin Separation:** `User.isPlatformAdmin` is completely separate from tenant `Role`s. Tenant administrators can never grant or escalate `isPlatformAdmin` via RBAC endpoints.

---

## 2. Granular Permission Namespaces (All 25 DCAM Modules)

| Module | Domain                    | Permission Keys                                                                                                                             |
| :----- | :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------ |
| **01** | Executive Dashboard       | `dashboard:read`, `dashboard:manage`                                                                                                        |
| **02** | Organization              | `organization:read`, `organization:update`, `organization:settings:manage`                                                                  |
| **03** | Users & RBAC              | `users:read`, `users:create`, `users:update`, `users:disable`, `roles:read`, `roles:create`, `roles:update`, `roles:delete`, `roles:assign` |
| **04** | Sites & Facilities        | `sites:read`, `sites:create`, `sites:update`, `sites:delete`                                                                                |
| **05** | Floor Plans               | `floor_plans:read`, `floor_plans:create`, `floor_plans:update`, `floor_plans:delete`                                                        |
| **06** | Rack Engine               | `racks:read`, `racks:create`, `racks:update`, `racks:delete`, `racks:place`                                                                 |
| **07** | Asset Inventory           | `assets:read`, `assets:create`, `assets:update`, `assets:delete`, `assets:move`                                                             |
| **08** | Hardware Components       | `components:read`, `components:create`, `components:update`, `components:delete`                                                            |
| **09** | Clients & Ownership       | `clients:read`, `clients:create`, `clients:update`, `clients:delete`                                                                        |
| **10** | Power & Electrical        | `power:read`, `power:create`, `power:update`, `power:delete`                                                                                |
| **11** | Network & Cabling         | `network:read`, `network:create`, `network:update`, `network:delete`                                                                        |
| **12** | Warranty, AMC & EOL       | `lifecycle:read`, `lifecycle:create`, `lifecycle:update`                                                                                    |
| **13** | QR & Barcode Labels       | `labels:read`, `labels:generate`, `labels:scan`                                                                                             |
| **14** | Maintenance & Work Orders | `maintenance:read`, `maintenance:create`, `maintenance:update`, `maintenance:approve`                                                       |
| **15** | Incidents & Changes       | `incidents:read`, `incidents:create`, `incidents:manage`, `changes:read`, `changes:create`, `changes:approve`                               |
| **16** | Client Portal             | `portal:read`, `portal:tickets:create`                                                                                                      |
| **17** | Procurement & Vendors     | `procurement:read`, `procurement:create`, `procurement:approve`                                                                             |
| **18** | Spares & ITAD             | `spares:read`, `spares:manage`, `itad:read`, `itad:approve`                                                                                 |
| **19** | Billing & Commercial      | `billing:read`, `billing:manage`                                                                                                            |
| **20** | AI Intelligence Center    | `AI:read`, `AI:execute`, `AI:approve`                                                                                                       |
| **21** | Reports & BI              | `reports:read`, `reports:export`                                                                                                            |
| **22** | Audit & Compliance        | `audit:read`, `compliance:manage`                                                                                                           |
| **23** | SaaS Subscription         | `subscription:read`, `subscription:manage`                                                                                                  |
| **24** | Integrations & Automation | `integrations:read`, `integrations:manage`                                                                                                  |
| **25** | Digital Twin & Energy     | `digital_twin:read`, `digital_twin:simulate`                                                                                                |

---

## 3. Initial System Role Templates (`11` Roles)

| Slug                  | Display Name               | Scope & Access Summary                                                                                                                                                                    |
| :-------------------- | :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `organization_owner`  | Organization Owner         | All `88` tenant permissions across all 25 modules (including `subscription:manage`).                                                                                                      |
| `organization_admin`  | Organization Administrator | All tenant permissions except `subscription:manage` (owner billing control).                                                                                                              |
| `data_center_manager` | Data Center Manager        | Full facility, rack, asset, power, network, maintenance, change, AI, report, and digital twin permissions.                                                                                |
| `facility_admin`      | Facility Administrator     | Sites, floor plans, racks, power, lifecycle, maintenance, incidents/changes, reports, digital twin read.                                                                                  |
| `operations_manager`  | Operations Manager         | Maintenance approval, incident management, change approval, procurement/spares read, AI, reports.                                                                                         |
| `noc_engineer`        | NOC Engineer               | Operational monitoring, power/network updates, incident management, change submission, QR scan.                                                                                           |
| `on_site_technician`  | On-Site Technician         | Physical rack placement (`racks:place`), asset moves (`assets:move`), cabling updates, QR scan/generate, work order execution.                                                            |
| `auditor`             | Auditor                    | Strictly read-only across operational inventory, billing, `audit:read`, and `reports:export`. Zero mutations.                                                                             |
| `read_only_user`      | Read-Only User             | Operational read-only views (`dashboard:read`, `sites:read`, `racks:read`, `assets:read`, etc.). No audit/admin permissions.                                                              |
| `client_admin`        | Client Administrator       | Colocation portal (`portal:read`, `portal:tickets:create`) plus client-scoped read views (`racks:read`, `assets:read`, `power:read`, `maintenance:read`, `billing:read`, `reports:read`). |
| `client_viewer`       | Client Viewer              | Minimal read-only portal (`portal:read`, `racks:read`, `assets:read`, `reports:read`).                                                                                                    |

---

## 4. Custom Roles & Assignment Rules

- `GET /api/v1/rbac/permissions` (`@RequirePermissions('roles:read')`)
- `GET /api/v1/rbac/roles` (`@RequirePermissions('roles:read')`)
- `POST /api/v1/rbac/roles` (`@RequirePermissions('roles:create')`) — Rejects unknown permission keys and reserved system role slugs.
- `PUT /api/v1/rbac/memberships/:membershipId/roles` (`@RequirePermissions('roles:assign')`) — Verifies target membership exists inside active `tenantId` (`public.dcam_verify_tenant_membership_in_active_tenant`) and rejects any cross-tenant role IDs.
