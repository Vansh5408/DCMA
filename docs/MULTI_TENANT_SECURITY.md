# DCAM — Multi-Tenant Security Architecture

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Existing Security State:** None implemented (`0` files in repository).

---

## 1. Threat Model & Non-Negotiable Security Principles

DCAM serves multiple independent data center operators, MSPs, and their colocation end-clients inside shared SaaS infrastructure. A single cross-tenant leak or Client Portal privilege bypass is a catastrophic severity-0 breach.

### Primary Threats Addressed

1. **Cross-Tenant IDOR / Parameter Tampering:** An authenticated user in Org A sends a UUID belonging to Org B (`/api/v1/racks/{orgB_rack_id}`).
2. **Client Portal Horizontal & Vertical Escalation:** A colocation client (`client_id = C1`) views racks/assets of `C2`, or reads operator internal purchase prices, vendor contracts, or sibling-tenant power alerts.
3. **Site-Scope Bypass:** A regional technician restricted to `Site Mumbai` accesses or modifies equipment at `Site Frankfurt`.
4. **Connection-Pool Context Leakage:** Pooled PostgreSQL connections retaining stale `app.current_org_id` session variables between requests.
5. **Account Takeover / Session Hijacking:** Weak password hashing, XSS token theft (`localStorage` JWTs), missing MFA on privileged actions.
6. **AI Prompt Injection & Data Exfiltration:** Malicious PDFs/images submitted to the AI Intelligence Center attempting to leak cross-tenant state or execute unauthorized mutations.
7. **SSRF & Webhook Abuse:** Tenant-configured outbound webhook URLs targeting internal AWS metadata (`169.254.169.254`) or private VPC services (`ai-service`, Redis).

### Core Security Rules

- **Never trust frontend filtering** for tenant, site, or client isolation.
- **Never trust client-supplied `organizationId` or `clientId` without server-side session/membership verification.**
- **Defense in Depth:** Enforce isolation independently at **AuthN/Session → AuthZ Policy Guard → Service Scope → PostgreSQL Row-Level Security (RLS) → S3 Key Prefix**.

---

## 2. Multi-Layer Tenant & Client Isolation Model

```mermaid
flowchart LR
    Req["Incoming HTTP / WS Request"] --> Cookie["1. HTTP-Only Session Cookie / Scoped API Key"]
    Cookie --> AuthN["2. AuthN Guard: Resolve User + Active Membership"]
    AuthN --> AuthZ["3. AuthZ Guard: RBAC Permission + Site Scope + Client Portal Check"]
    AuthZ --> Tx["4. TenantDbContext: BEGIN TX + SET LOCAL app.* vars"]
    Tx --> RLS["5. PostgreSQL FORCE ROW LEVEL SECURITY"]
    RLS --> Resp["6. DTO Projection / Field-Level Redaction (e.g. hide Cost in Portal)"]
```

### Layer 1: Authentication & Session Security

- **Password Hashing:** **Argon2id** (`memoryCost >= 65536 KiB`, `timeCost >= 3`, `parallelism = 1` tuned for production CPU budget) with unique per-user salt.
- **Browser Sessions:** Opaque cryptographically random 256-bit session tokens stored **hashed (SHA-256)** in Redis + PostgreSQL `sessions` table, delivered exclusively in `HttpOnly`, `Secure`, `SameSite=Lax` cookies (`__Host-dcam_sid` in HTTPS environments).
  - Why opaque server sessions over stateless JWTs in browser cookies? Instant single-session or org-wide revocation when a user is suspended, role changes, or password resets occur.
- **CSRF Protection:** `SameSite=Lax` cookie + custom anti-CSRF double-submit token or `Origin`/`Referer` strict allowlist validation on state-changing routes.
- **MFA:** TOTP (RFC 6238) + single-use Argon2-hashed recovery codes; tenant policy option to enforce MFA across all org admins and engineers; step-up MFA prompt for destructive operations (ITAD disposal approval, OIDC config, API key creation, bulk exports).
- **Enterprise SSO (OAuth 2.0 / OIDC):** Per-organization `oidc_providers` with verified domain ownership (DNS TXT record) so Org A cannot hijack login domains belonging to Org B. PKCE + state + nonce verification mandatory.

### Layer 2: RBAC, Site Scoping & Client-Level Restrictions

Every authenticated request resolves an immutable `RequestContext`:

```ts
interface RequestContext {
  requestId: string;
  userId: string;
  organizationId: string;
  membershipId: string;
  actorType: 'PLATFORM_ADMIN' | 'ORG_MEMBER' | 'CLIENT_PORTAL_USER' | 'API_KEY';
  clientId: string | null; // Non-null ONLY for Client Portal users
  allowedSiteIds: string[] | null; // null = unrestricted within org; array = restricted sites
  permissions: ReadonlySet<string>;
}
```

1. **RBAC Permission Strings:** Granular format `domain:resource:action` (e.g., `racks:placement:write`, `power:telemetry:read`, `commercial:invoice:approve`, `audit:log:read`).
2. **Site-Level Access:** If `allowedSiteIds !== null`, every site-bound query/command verifies `siteId IN allowedSiteIds` at both service level and PostgreSQL RLS.
3. **Client-Level Access (`Client Portal`):**
   - Portal users authenticate into a `CLIENT_PORTAL_USER` membership pinned to exactly one `client_id`.
   - Portal APIs reside in dedicated portal routes/serializers that enforce field-level allowlists (e.g., never serializing `purchase_cost`, `vendor_id`, `internal_notes`, or non-client infrastructure).
   - Shared racks/cages: If a client owns assets inside a shared colocation rack, they may only inspect their own assets and contracted U allocations—never sibling clients' equipment in the same rack.

### Layer 3: PostgreSQL Row-Level Security (RLS)

Every tenant-scoped table (`racks`, `assets`, `rack_placements`, `power_links`, `cables`, `work_orders`, `invoices`, etc.) enables strict RLS:

```sql
ALTER TABLE racks ENABLE ROW LEVEL SECURITY;
ALTER TABLE racks FORCE ROW LEVEL SECURITY;

CREATE POLICY racks_tenant_isolation ON racks
  USING (
    organization_id = current_setting('app.current_org_id', true)::uuid
    AND (
      NULLIF(current_setting('app.current_client_id', true), '') IS NULL
      OR client_id = NULLIF(current_setting('app.current_client_id', true), '')::uuid
    )
    AND (
      NULLIF(current_setting('app.allowed_site_ids', true), '') IS NULL
      OR site_id = ANY (string_to_array(current_setting('app.allowed_site_ids', true), ',')::uuid[])
    )
  )
  WITH CHECK (
    organization_id = current_setting('app.current_org_id', true)::uuid
  );
```

**Critical Pool-Safety Rules:**

- **Always use `SET LOCAL`** inside an explicit transaction (`BEGIN ... COMMIT/ROLLBACK`), **never session-level `SET`**, so pooled connections automatically reset variables at transaction end.
- **No `current_setting` fallback bypass:** If `app.current_org_id` is unset or empty, `current_setting(..., true)::uuid` yields `NULL` (or fails safely on empty string when wrapped with `NULLIF`), causing `organization_id = NULL` to evaluate false and return **0 rows** ("fail-closed by default").
- **Dedicated Non-Owner Runtime Role:** `apps/api` connects exclusively as `dcam_app` (`NOBYPASSRLS`). Only `dcam_migrator` owns tables.
- **System / Cross-Tenant Background Operations:** Platform-wide scheduled scanners (e.g., billing renewal dispatcher) iterate tenant IDs first via a strictly audited `PlatformSystemService`, then open a scoped `TenantDbContext` transaction per `organization_id` rather than running business logic with RLS bypassed.

---

## 3. Infrastructure, Storage, API & AI Security Controls

1. **Object Storage (S3-Compatible):**
   - Keys strictly partitioned: `orgs/{organization_id}/{module}/{year}/{uuid}.{ext}`.
   - Private bucket only (`Block Public Access = ON`); access only via server-authorized presigned URLs (max TTL 60–300 seconds) after RBAC + tenant + client-ownership verification.
   - Enforce content-type allowlists, byte limits, magic-byte sniffing, and malware scanning queue hooks on uploads (floor plan CAD/SVG/PNG, invoices, rack photos, ITAD wipe certificates).
2. **Rate Limiting & Abuse Protection:**
   - Redis sliding-window throttling partitioned by: IP (unauthenticated login/MFA/reset), User ID, Organization ID, and API Key ID.
   - Strict brute-force lockout & exponential backoff on login/TOTP/recovery code attempts.
3. **SSRF & Outbound Webhook Hardening:**
   - All tenant webhook targets and OIDC discovery URLs pass DNS resolution validation blocking RFC 1918 (`10/8`, `172.16/12`, `192.168/16`), loopback (`127/8`), link-local (`169.254/16`), and IPv6 private ranges before connection and upon redirects.
   - Outbound webhooks signed with HMAC-SHA256 (`X-DCAM-Signature`) + timestamp replay window.
4. **AI Service Isolation (Phase 12):**
   - `apps/ai-service` is never exposed to the public internet.
   - Document content extracted by OCR/LLM is treated as **untrusted data**; Pydantic Structured Outputs strictly validate types/enums, and AI proposals enter a human-review staging workflow (`ai_review_proposals`) rather than directly executing state transitions.
5. **Immutable Audit & Secret Hygiene:**
   - `audit_logs` permits `INSERT` and `SELECT` only for `dcam_app` (`UPDATE`/`DELETE` revoked at PostgreSQL privilege level).
   - Structured Pino logger + Sentry `beforeSend` scrubbers redact `password`, `token`, `cookie`, `authorization`, `apiKey`, `secret`, and sensitive PII fields before output.
