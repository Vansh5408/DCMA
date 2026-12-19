# DCAM — Master Module Catalog (All 25 Modules)

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Current Implementation Status:** **0 of 25 modules implemented** (repository is empty).

This catalog establishes the authoritative boundary, domain ownership, key entities, external integrations, and target roadmap phase for all **25 mandatory modules** of DCAM.

---

## Module Summary Matrix

|   #    | Module Name                              | NestJS / Domain Boundary                             | Primary Consumers                       |              Target Phase               |
| :----: | :--------------------------------------- | :--------------------------------------------------- | :-------------------------------------- | :-------------------------------------: |
| **01** | Executive Dashboard                      | `DashboardModule` (Aggregation Read Models)          | Executives, Site Ops, MSP Admins        | Phase 4 (initial), expanded Phases 5–14 |
| **02** | Organization and Multi-Tenant Management | `TenancyModule`                                      | Platform Admin, Org Admin               |            Phase 2 & Phase 4            |
| **03** | User, Identity and Access Management     | `IamModule`                                          | All Users, Security Admins              |                 Phase 3                 |
| **04** | Data Center Site Management              | `SitesModule`                                        | Facilities, Ops Engineers               |                 Phase 4                 |
| **05** | Interactive Floor Plan                   | `FloorPlanModule`                                    | Space Planners, Ops Engineers           |                 Phase 5                 |
| **06** | Advanced Rack Management Engine          | `RackEngineModule`                                   | DC Engineers, Colocation Ops            |                 Phase 5                 |
| **07** | Asset Inventory Management               | `AssetsModule`                                       | IT Ops, Asset Managers                  |                 Phase 6                 |
| **08** | Hardware Component Management            | `ComponentsModule`                                   | Hardware Techs, Inventory Ops           |                 Phase 6                 |
| **09** | Client and Ownership Management          | `ClientsModule`                                      | Colocation/MSP Account Managers         |            Phase 4 / Phase 6            |
| **10** | Electrical and Power Management          | `PowerModule`                                        | Electrical/Facility Engineers           |                 Phase 7                 |
| **11** | Network and Cable Management             | `NetworkModule`                                      | Network Engineers, Cabling Techs        |                 Phase 8                 |
| **12** | Warranty, AMC and EOL Management         | `LifecycleComplianceModule`                          | Procurement, Asset Managers             |            Phase 6 / Phase 9            |
| **13** | QR Code and Barcode Management           | `LabelingModule`                                     | Field Technicians, Warehouse Ops        |                 Phase 6                 |
| **14** | Maintenance and Work Orders              | `MaintenanceModule`                                  | Field Techs, Facility Managers          |                 Phase 9                 |
| **15** | Incident and Change Management           | `OperationsModule`                                   | NOC, Change Advisory Board (CAB)        |                 Phase 9                 |
| **16** | Client Portal                            | `ClientPortalModule` (Portal Gateway + Scoped Views) | Colocation & MSP End-Clients            |                Phase 10                 |
| **17** | Procurement and Vendor Management        | `ProcurementModule`                                  | Procurement, Finance, Ops               |                Phase 13                 |
| **18** | Spare Parts, Repair and ITAD             | `SparesItadModule`                                   | Logistics, Field Techs, Compliance      |                Phase 13                 |
| **19** | Financial and Commercial Management      | `CommercialModule`                                   | Finance, Billing Ops, Account Leads     |           Phase 10 & Phase 13           |
| **20** | AI Intelligence Center                   | `AiCenterModule` + `apps/ai-service`                 | Ops, Architects, Intake Teams           |                Phase 12                 |
| **21** | Reporting and Business Intelligence      | `ReportingModule`                                    | Execs, Auditors, Clients, Ops           |                Phase 11                 |
| **22** | Audit, Security and Compliance Center    | `AuditComplianceModule`                              | CISOs, Auditors, Org Admins             |     Phase 2 (audit core) & Phase 11     |
| **23** | SaaS Subscription and Billing            | `BillingModule`                                      | Platform Super-Admin, Tenant Owners     |                Phase 15                 |
| **24** | Integrations and Automation              | `IntegrationsModule`                                 | DevOps, ITSM Admins, Automation         |                Phase 15                 |
| **25** | Digital Twin and Energy Intelligence     | `DigitalTwinModule`                                  | Sustainability Leads, Capacity Planners |                Phase 14                 |

---

## Detailed Domain Specifications

### 01. Executive Dashboard

- **Purpose:** Real-time operational & capacity command view across multi-site infrastructure (rack U utilization, power headroom, PUE trends, open critical incidents, expiring AMCs, SLA posture).
- **Architectural Rule:** Consumes read-only aggregated projections/KPI services from peer modules; **zero hardcoded or simulated metrics**. Displays exact empty/zero/unconfigured states when telemetry or optional modules are unpopulated.

### 02. Organization and Multi-Tenant Management

- **Purpose:** Tenant provisioning, organization hierarchy, tenant-specific settings (units, naming policies, retention rules, security policies), feature flags, and resource quotas.
- **Core Entities:** `Organization`, `OrganizationSettings`, `TenantFeatureEntitlement`.

### 03. User, Identity and Access Management

- **Purpose:** Authentication (Argon2id, HTTP-only sessions), MFA (TOTP + recovery codes), Enterprise SSO (OAuth 2.0 / OIDC), granular RBAC, site-scoped memberships, client-user bindings, and scoped API keys.
- **Core Entities:** `User`, `Session`, `MfaFactor`, `OidcProvider`, `Role`, `Permission`, `Membership`, `SiteScope`, `ApiKey`.

### 04. Data Center Site Management

- **Purpose:** Physical hierarchy: Site / Campus → Building / Data Hall / Room → Zone / Cage → Row / Aisle. Tracks address, tier classification, utility capacity, cooling capacity, and regional compliance tags.
- **Core Entities:** `Site`, `Hall`, `ZoneCage`, `AisleRow`.

### 05. Interactive Floor Plan

- **Purpose:** 2D spatial layout editor and viewer for data halls—placing racks, cages, CRAC/CRAH cooling units, UPS/PDUs, and floor tiles on scaled coordinates with hot/cold aisle orientation and overlay layers (power density, thermal, client cage boundaries).
- **Core Entities:** `FloorPlan`, `FloorPlanLayer`, `FloorPlanObject`.

### 06. Advanced Rack Management Engine

- **Purpose:** Authoritative shared physical rack model (42U/48U and configurable heights) synchronizing Front & Rear elevations from a single placement ledger, with 3D-bounding collision checks (U-range, depth zone, horizontal bay, zero-U rails), weight & power capacity checks, and immutable snapshots.
- **Core Entities:** `Rack`, `RackPlacement`, `RackReservation`, `RackSnapshot`.
- _See [RACK_ENGINE_DESIGN.md](file:///c:/Users/jinda/Desktop/dcam/docs/RACK_ENGINE_DESIGN.md)._

### 07. Asset Inventory Management

- **Purpose:** Complete CMDB lifecycle for servers, switches, routers, firewalls, storage arrays, PDUs, UPS, and ancillary equipment—model catalog vs serialized physical asset instances, ownership linkage, custody history, and state transitions (`ORDERED`, `STAGING`, `IN_RACK`, `MAINTENANCE`, `DECOMMISSIONED`, `DISPOSED`).
- **Core Entities:** `DeviceModel`, `Asset`, `AssetLifecycleEvent`.

### 08. Hardware Component Management

- **Purpose:** Sub-asset bill-of-materials tracking inside chassis/servers/switches: CPUs, DIMMs, NVMe/SAS drives, NICs, HBAs, optical transceivers (SFP+/QSFP28), power supply units, and line cards, with slot mapping and serial tracking.
- **Core Entities:** `HardwareComponent`, `ComponentSlotAssignment`.

### 09. Client and Ownership Management

- **Purpose:** Tracks customer/business-unit tenants (for colocation & MSPs), dedicated cages/racks, cross-connect entitlements, and distinguishes asset ownership (`OPERATOR_OWNED`, `CLIENT_OWNED`, `LEASED`, `CONSIGNED`).
- **Core Entities:** `Client`, `ClientContract`, `AssetOwnership`.

### 10. Electrical and Power Management

- **Purpose:** End-to-end power chain topology (`Utility Feed → Transformer/ATS → UPS → Busway/Panel → Rack PDU → Outlet → Asset PSU`), A+B redundancy modeling, breaker/circuit load monitoring, kW/kVA/Amps headroom validation, and telemetry ingestion.
- **Core Entities:** `PowerFeed`, `UpsUnit`, `Busway`, `Pdu`, `PowerCircuit`, `PowerLink`, `PowerReading`.

### 11. Network and Cable Management

- **Purpose:** Physical port modeling, patch panels, structured cabling (Cat6a, OM4/OS2 fiber, DAC/AOC, trunks), point-to-point cable tracing, port utilization, VLAN/subnet IPAM, and interactive network/physical topology graphs.
- **Core Entities:** `NetworkPort`, `PatchPanel`, `Cable`, `CableEndpoint`, `IpPrefix`, `IpAddress`, `Vlan`.

### 12. Warranty, AMC and EOL Management

- **Purpose:** Tracks OEM warranties, Annual Maintenance Contracts (AMCs), support SLAs, End-of-Sale (EOS), and End-of-Life (EOL) dates per model/asset with automated renewal alerts and risk dashboards.
- **Core Entities:** `SupportContract`, `AssetSupportCoverage`, `EolAdvisory`.

### 13. QR Code and Barcode Management

- **Purpose:** Deterministic asset/rack/cable/part label encoding, batch thermal/PDF print sheet generation, mobile-friendly scan resolution routes, and field verification/audit scan logs.
- **Core Entities:** `AssetLabel`, `LabelTemplate`, `ScanAuditEvent`.

### 14. Maintenance and Work Orders

- **Purpose:** Preventive maintenance (PM) schedules, corrective work orders, technician assignments, rack/asset checklists, parts consumption, SLA timers, and sign-off evidence attachments.
- **Core Entities:** `MaintenancePlan`, `WorkOrder`, `WorkOrderTask`, `WorkOrderAttachment`.

### 15. Incident and Change Management

- **Purpose:** Operational incident tracking (power trips, link downs, thermal alerts), root-cause analysis (RCA), Request for Change (RFC) workflows, impact analysis (leveraging Rack/Power/Network dependency graphs), CAB approvals, and change windows.
- **Core Entities:** `Incident`, `ChangeRequest`, `ChangeApproval`, `ChangeImpactLink`.

### 16. Client Portal

- **Purpose:** Hard-isolated external portal for colocation/MSP customers to view _only_ their contracted cages, racks (elevation read-only), owned/assigned assets, power draw vs committed kW, open tickets/remote-hands requests, and invoices.
- **Architectural Rule:** Enforced at both RBAC/Policy layer and PostgreSQL RLS (`client_id` row scoping). Never leaks operator internal costs, vendor contracts, or sibling client data.

### 17. Procurement and Vendor Management

- **Purpose:** Supplier directory, vendor performance & SLA tracking, RFQs, Purchase Orders (POs), Goods Receipt Notes (GRNs) that feed directly into Asset Inventory (`STAGING`) and Spare Parts warehouses.
- **Core Entities:** `Vendor`, `PurchaseOrder`, `PurchaseOrderLine`, `GoodsReceipt`.

### 18. Spare Parts, Repair and ITAD

- **Purpose:** Site-level spares storerooms, min/max reorder thresholds, stock movements linked to work orders, RMA/repair workflows with vendors, and certified IT Asset Disposition (ITAD) including NIST 800-88 wipe certificates & recycling chain-of-custody.
- **Core Entities:** `SparePartSku`, `SpareStock`, `SpareTransaction`, `RmaRecord`, `ItadCertificate`.

### 19. Financial and Commercial Management

- **Purpose:** Colocation space/power/cross-connect recurring contracts, metered power overage calculations, MSP chargebacks, TCO/depreciation per asset, CapEx/OpEx summaries, and client commercial invoicing.
- **Core Entities:** `CommercialRateCard`, `ClientBillingSchedule`, `UsageMeterRecord`, `Invoice`, `InvoiceLine`.

### 20. AI Intelligence Center

- **Purpose:** Document intelligence (extracting BOMs from vendor invoices/POs, reading warranty/AMC PDFs, validating nameplate photos), Rack Audit Vision (detecting unlogged hardware or U mismatches from rack photos), predictive anomaly/capacity insights—all operating with OpenAI Structured Outputs and mandatory validation/human-review gates.
- **Core Entities:** `AiExtractionJob`, `AiReviewProposal`, `AiConfidenceMetric`.

### 21. Reporting and Business Intelligence

- **Purpose:** Pre-built operational, capacity, power, financial, and audit reports; custom filterable query builder; scheduled CSV/XLSX/PDF exports queued via BullMQ and stored securely in S3.
- **Core Entities:** `ReportDefinition`, `ScheduledReport`, `ReportRunArtifact`.

### 22. Audit, Security and Compliance Center

- **Purpose:** Immutable append-only audit ledger covering auth events, RBAC changes, rack placements, data exports, and configuration changes; compliance evidence tracking (SOC 2, ISO 27001, PCI-DSS physical controls, Tier uptime audits).
- **Core Entities:** `AuditLog`, `ComplianceFramework`, `ControlEvidence`, `AccessReview`.

### 23. SaaS Subscription and Billing

- **Purpose:** Commercial SaaS control plane for DCAM itself: tenant plans (Starter, Enterprise, Colocation Pro), seat/site/rack quota enforcement, metered AI/storage add-ons, payment provider webhooks (Stripe/enterprise invoicing), and dunning/grace workflows.
- **Core Entities:** `SubscriptionPlan`, `TenantSubscription`, `EntitlementQuota`, `SaaSBillingEvent`.

### 24. Integrations and Automation

- **Purpose:** Outbound signed webhooks with retry/DLQ, incoming ITSM/CMDB connectors (ServiceNow, Jira, NetBox import), SNMP/Redfish/Modbus/BACnet collector hooks, and event-driven automation rules (`When power > 85% -> create incident & notify`).
- **Core Entities:** `WebhookEndpoint`, `WebhookDelivery`, `IntegrationConnector`, `AutomationRule`.

### 25. Digital Twin and Energy Intelligence

- **Purpose:** Interactive simulation ("what-if" rack deployment thermal/power load impact before physical install), real-time PUE/DCiE analytics, stranded capacity discovery, carbon/ESG energy reporting, and AI-assisted cooling/load optimization recommendations.
- **Core Entities:** `SimulationScenario`, `ThermalZone`, `EnergyKpiRollup`, `CarbonFactor`.
