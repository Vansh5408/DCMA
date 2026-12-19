# DCAM — Advanced Physical Rack Engine Design

> **Document Status:** Phase 0 — Architecture & Discovery Baseline
> **Existing Implementation:** None (`0` files in repository).

---

## 1. Core Architectural Invariant: Single Shared Physical Model

> **Non-Negotiable Rule:** A rack's **Front Elevation** and **Rear Elevation** are **two synchronized camera projections of the exact same physical 3D rack occupancy ledger** (`rack_placements`). Never store or maintain two separate occupancy grids for front and rear.

If a 2U full-depth server (`depth_zone = FULL`) is mounted at `U10–U11` on the Front view, the Rear view **automatically** displays that same server's rear chassis/ports/PSUs at `U10–U11` (blocking another full-depth or rear-only device from occupying `U10–U11`). Conversely, a shallow front patch panel (`depth_zone = FRONT`, `depth_mm = 150`) and a shallow rear PDU/switch (`depth_zone = REAR`, `depth_mm = 300`) **may** share `U20` if and only if their physical depth sum plus cable bend clearance fits within `rack.usable_depth_mm`!

---

## 2. Physical Coordinate System & Geometry

```text
         Side Cross-Section (Z-Axis Depth)              Front / Rear Elevation (X/Y-Axis)
     Front Rails                    Rear Rails
     |<- FRONT ->|                  |<- REAR ->|       +-------------------------------+
  U42| [Patch    ]   <-- gap -->    [Rear PDU ]|       | U42 | [    HALF_L ] [  HALF_R ] |
  U41| [============ FULL DEPTH ============= ]|       | U41 | [       FULL_WIDTH      ] |
  ...                                                  | ...                             |
  U01| [============ FULL DEPTH ============= ]|       | U01 | [       FULL_WIDTH      ] |
     +-----------------------------------------+       +-------------------------------+
     0 mm                            usable_depth_mm    LEFT_0U                    RIGHT_0U
```

### 2.1 Vertical Axis (Y-Axis — Rack Units)

- **Supported Standard Heights:** First-class support for **`42U`** and **`48U`**, plus configurable `u_height` (`12U`–`58U`) for wall cabinets or custom tall racks.
- **Canonical Storage Convention:** Always store canonical `u_start` (`1..rack.u_height`) counting **bottom-up** (`1` = lowest unit, `N` = highest unit), and `u_height >= 1` (`u_end = u_start + u_height - 1`).
- **Display Direction:** `racks.u_numbering_direction` (`BOTTOM_UP` | `TOP_DOWN`) affects UI/label display mapping only—never alters stored coordinates or collision math.

### 2.2 Depth Axis (Z-Axis — Front, Rear, Full, Zero-U)

Each placement carries a `depth_zone` and `actual_depth_mm`:

- `FULL`: Occupies front-to-rear envelope (`[0, usable_depth_mm]`). Blocks both Front and Rear at overlapping U & X bays.
- `FRONT`: Mounted on front rails extending inward (`[0, actual_depth_mm]`). Visible front-facing; shown as "rear-depth occluded / background shadow" in rear projection if deep enough, or available for shallow rear placement.
- `REAR`: Mounted on rear rails extending inward (`[usable_depth_mm - actual_depth_mm, usable_depth_mm]`). Ideal for rear-facing top-of-rack switches, fiber patch panels, and horizontal PDUs.
- `ZERO_U_LEFT_REAR`, `ZERO_U_RIGHT_REAR`, `ZERO_U_LEFT_FRONT`, `ZERO_U_RIGHT_FRONT`: Vertical side channels outside the main EIA 19" U-rail envelope for vertical 0U Rack PDUs and vertical cable managers (`u_start`/`u_height` optional or spanning rail range, never colliding with horizontal EIA U-mounted devices).

### 2.3 Horizontal Axis (X-Axis — Sub-Rack Bays & Multi-Node Chassis)

- `width_slot`: `FULL` (100% width), `HALF_LEFT` (left half-width tray/shelf), `HALF_RIGHT` (right half-width).
- Future-proofed for blade enclosures / 2U-4-node servers: Parent blade chassis occupies the `rack_placement`, while blade/node assets reference `parent_asset_id` + `slot_label` via `hardware_components` / child asset bay slots—preventing rack grid bloat while preserving complete placement traceability.

---

## 3. Deterministic Collision & Capacity Validation Engine

Implemented as a **pure isomorphic TypeScript package** (`packages/domain-math`) shared identically by:

1. Frontend (`apps/web`) for zero-latency drag-and-drop ghost previews (`@dnd-kit`), and
2. Backend (`apps/api`) inside serializable/locked PostgreSQL transactions as the authoritative enforcement gate.

### 3.1 Physical Placement Validation Rules (`validatePlacement`)

Given target `rack`, existing active `placements` (excluding the moving item itself), `reservations`, and candidate `placement`:

1. **Boundary Check:**
   - For EIA rail items (`FRONT` | `REAR` | `FULL`): `u_start >= 1` and `u_end <= rack.u_height`.
   - For `ZERO_U_*` items: slot count per rail channel <= `rack.zero_u_slots_per_side` (no U boundary overflow).
2. **Pairwise 3D Intersection Check** (for every existing active placement & active reservation):
   - **Y-Axis (U overlap):** `A.u_start <= B.u_end AND B.u_start <= A.u_end`
   - **X-Axis (Width overlap):**
     - `FULL` overlaps `FULL`, `HALF_LEFT`, `HALF_RIGHT`.
     - `HALF_LEFT` overlaps `FULL` and `HALF_LEFT` (does NOT overlap `HALF_RIGHT`).
     - `ZERO_U_*` only collides within the identical `ZERO_U_*` channel and vertical segment.
   - **Z-Axis (Depth overlap):**
     - `FULL` collides with `FULL`, `FRONT`, `REAR`.
     - `FRONT` collides with `FRONT` and `FULL`.
     - `REAR` collides with `REAR` and `FULL`.
     - `FRONT` vs `REAR` at overlapping U & X: **allowed ONLY IF** `front.actual_depth_mm + rear.actual_depth_mm + rack.cable_clearance_mm <= rack.usable_depth_mm`! Otherwise returns hard collision error `RACK_DEPTH_EXCEEDED`.
3. **Weight Capacity Check:**
   - `sum(existing_weights_grams) + candidate_weight_grams <= rack.max_weight_grams` (hard error `RACK_WEIGHT_EXCEEDED`; emits soft warning if utilization >= 85%).
4. **Power Envelope Check:**
   - `sum(existing_allocated_watts) + candidate_allocated_watts <= rack.max_power_watts` (configurable policy: hard block or override with `racks:capacity:override` permission + audit event; soft warning at >= 80%).
5. **Airflow Orientation Advisory:**
   - Compares `asset.model.airflow` (`FRONT_TO_BACK`, `BACK_TO_FRONT`, `SIDE_TO_SIDE`) against `rack.airflow_direction`. Emits structured warning (`AIRFLOW_MISMATCH`) when conflicting unless explicitly acknowledged.

---

## 4. Concurrency Control & Atomicity

Two operators dragging devices into the same rack simultaneously must never create overlapping placements:

```text
1. Client sends PUT /api/v1/racks/{rackId}/placements with expected rack.version
2. API opens PostgreSQL transaction (TenantDbContext + RLS SET LOCAL)
3. SELECT * FROM racks WHERE id = :rackId FOR UPDATE  -- acquires row-level lock on rack
4. Verify rack.version === expectedVersion (else return 409 CONFLICT with fresh state)
5. Load active rack_placements + active rack_reservations
6. Run isomorphic validatePlacement(...)
7. Upsert/insert rack_placements, update asset.status -> IN_RACK, increment rack.version
8. Write asset_lifecycle_events + audit_logs
9. COMMIT (releases lock) & broadcast delta to Socket.IO room `org:{orgId}:site:{siteId}`
```

_Database Safety Net:_ In addition to application-level `FOR UPDATE` locking, enforce partial uniqueness on active `asset_id` in `rack_placements` (`UNIQUE (asset_id) WHERE is_active = true`) so an asset can never physically exist in two racks simultaneously.

---

## 5. Rack Snapshots, Diffs & Audit History

Every rack supports both **granular event history** and **immutable point-in-time snapshots**:

- **Automatic Snapshots:** Triggered on Change Request execution, quarterly compliance audits, or explicit operator "Capture Baseline Snapshot" actions.
- **Snapshot Schema (`rack_snapshots`):**
  - Canonical sorted JSONB payload containing rack metadata, every active `rack_placement`, mounted asset serials/models, power links, and total weight/power rollups.
  - SHA-256 `snapshot_hash` verifying integrity.
- **Visual & API Diff Engine:** Compares any two `rack_snapshots` (or snapshot vs live state) returning structured `ADDED`, `REMOVED`, `MOVED_U`, `DEPTH_CHANGED`, and `CAPACITY_DELTA` entries—enabling clean audit evidence and change rollback inspection.

---

## 6. UI / Elevation Rendering & Drag-and-Drop Specification

- **Synchronized Dual-Elevation View:** Front and Rear views render side-by-side (or toggleable with mirrored U indices) backed by one TanStack Query key (`['racks', rackId, 'elevation']`).
- **Visual Depth Cues:**
  - Devices mounted on the active viewing face render solid with front/rear port/status indicators, asset tag, model, U height, and live/allocated wattage badge.
  - `FULL`-depth devices mounted from the opposite face appear in full color/rear chassis profile on the opposite view.
  - Shallow opposite-face devices (`FRONT` seen from `REAR`) render with a translucent ghost depth indicator showing remaining `usable_depth_mm` available on the current face.
- **Interactive `@dnd-kit` Workflow:**
  - Staging Dock (unplaced `STAGING` assets at the same `site_id`) → drag onto target U slot.
  - Live client-side collision feedback (green valid snap, red overlapping U/depth conflict reason tooltip, amber capacity warning) computed identically by `packages/domain-math`.
  - Accessible keyboard placement fallback (select asset → pick U/depth/bay via modal/dropdown) for non-pointer users and automated E2E precision.
