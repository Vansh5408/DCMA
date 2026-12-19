# DCAM — Conceptual Future Database Domain Entities

> **Status:** Conceptual Architecture Blueprint Only (NOT implemented in `schema.prisma` yet).
> **Implemented Today:** Only `Tenant`, `User`, and `TenantMembership`.
> **Rule:** Every future tenant-owned table includes `tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT`, UTC `TIMESTAMPTZ` audit columns, and PostgreSQL RLS policies.

---

## Domain Map & Integrity Blueprint

### 1. Organization and Identity

- **Conceptual Entities:** `Tenant` _(implemented)_, `User` _(implemented)_, `TenantMembership` _(implemented)_, `Role`, `Permission`, `RolePermission`, `UserRole` (scoped by membership + optional site/client boundaries), `AuthCredential` (Argon2id hash kept separate from `User`), `MfaFactor`, `OidcProvider`, `Session`.
- **Ownership & Integrity:** `Tenant` is root; `User` is global identity; `Role` can be system-wide (`tenant_id IS NULL`) or org-custom (`tenant_id NOT NULL`). `UserRole` attaches to `TenantMembership` so suspending/revoking membership revokes all effective roles atomically.

### 2. Facility

- **Conceptual Entities:** `Site`, `Building`, `Floor`, `Room`, `Row`, `Rack`, plus `FloorPlan` and `ZoneCage` (for interactive floor plans & colocation security cages).
- **Ownership & Integrity:** Strictly tenant-owned (`tenant_id`, `site_id`). Cascading hierarchy (`Site → Building → Floor → Room → Row → Rack`) uses `ON DELETE RESTRICT` and unique codes scoped per parent (`UNIQUE (tenant_id, site_id, code)`).

### 3. Rack and Physical Infrastructure

- **Conceptual Entities:** `RackConfiguration`, `RackPosition` / `AssetMounting` (single shared physical occupancy ledger backing Front & Rear elevations), `EquipmentModel` (dimensions in integer mm, weight in grams, rated watts), `Asset`, `AssetComponent` (CPU/RAM/NIC/drives/transceivers), `RackSnapshot` (immutable JSONB + hash archive).
- **Ownership & Integrity:** `tenant_id` + `site_id` + optional `client_id`. `AssetMounting` uses database `FOR UPDATE` rack row locking, `UNIQUE (asset_id)` on active mounts, and 3D overlap validation (`u_start..u_end`, `depth_zone`, `width_slot`, `usable_depth_mm`). `RackSnapshot` is append-only (`UPDATE`/`DELETE` restricted).

### 4. Ownership and Lifecycle

- **Conceptual Entities:** `Client`, `AssetOwnership` (`OPERATOR_OWNED`, `CLIENT_OWNED`, `LEASED`, `CONSIGNED`), `Contract`, `Warranty`, `AMC`, `Vendor`.
- **Ownership & Integrity:** `tenant_id` required on all records; `client_id` enables Client Portal isolation. Date ranges enforce `CHECK (end_date >= start_date)`. Financial terms use `NUMERIC(14, 4)` + `currency_code`.

### 5. Electrical Infrastructure

- **Conceptual Entities:** `PowerFeed`, `PowerSource` / `UPS` / `Busway`, `PDU`, `ElectricalCircuit`, `PowerConnection` (asset PSU ↔ PDU outlet), `PowerReading` (time-series telemetry).
- **Ownership & Integrity:** `tenant_id` + `site_id`. Unique active outlet occupancy (`UNIQUE (pdu_id, outlet_number)` while connected). Decimal precision (`NUMERIC(10, 2)`) for amps, volts, kW, and kWh. `PowerReading` partitioned by month (`RANGE (measured_at)`).

### 6. Network Infrastructure

- **Conceptual Entities:** `Port`, `PatchPanel`, `Cable`, `CableConnection`, `VLAN`, `Subnet` (`CIDR`), `IPAddress` (`INET`).
- **Ownership & Integrity:** `tenant_id` + `site_id`. A physical `Port` has at most one active `CableConnection` termination. `IPAddress` uniqueness scoped per `(tenant_id, vrf_id, ip_address)` with PostgreSQL native `INET`/`CIDR` types for overlap prevention.

### 7. Maintenance and Operations

- **Conceptual Entities:** `WorkOrder`, `MaintenanceRecord`, `Incident`, `ChangeRequest`, `Approval`.
- **Ownership & Integrity:** `tenant_id` + `site_id` + optional `client_id`. Linked to `Asset`, `Rack`, or `PowerFeed` via join tables or nullable FKs with `RESTRICT`. Change approvals preserve immutable actor timestamps and decision reasons.

### 8. Commercial Operations

- **Conceptual Entities:** `PurchaseOrder`, `Invoice`, `SparePart`, `RMA`, `AssetDepreciation`, `BillingRecord`.
- **Ownership & Integrity:** `tenant_id` + `client_id`/`vendor_id`. Strict `NUMERIC(14, 4)` monetary arithmetic (`CHECK (amount >= 0)` where applicable). Issued invoices are immutable (`VOID`/credit-note adjustment pattern rather than mutating finalized lines).

### 9. AI and Analytics

- **Conceptual Entities:** `AIImportJob`, `AIImportRecord`, `AIInspection`, `AIRecommendation`, `DashboardPreference`, `Report`.
- **Ownership & Integrity:** `tenant_id` required. AI outputs remain staged (`PENDING_REVIEW`, `APPROVED`, `REJECTED`) with provenance (`model_id`, `confidence`, `source_attachment_id`) before committing mutations to physical inventory.

### 10. Platform Infrastructure

- **Conceptual Entities:** `AuditEvent` (partitioned immutable append-only ledger), `Notification`, `Attachment` (S3 metadata + SHA-256 checksum), `Integration` (webhooks/ITSM connectors), `APIKey` (prefix + SHA-256 hash), `Subscription` (SaaS plan & quotas).
- **Ownership & Integrity:** `AuditEvent` revokes `UPDATE`/`DELETE` from `dcam_app`. `APIKey` and webhook signing secrets are never stored in plaintext. `Attachment` enforces tenant-prefixed S3 keys (`tenants/{tenant_id}/...`).
