import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { FloorPlanEditorView } from '../components/FloorPlanEditorView';
import { FloorPlansDirectoryView } from '../components/FloorPlansDirectoryView';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/floor-plans',
}));

function wrapWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>{ui}</AuthProvider>
    </QueryClientProvider>
  );
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const MEM_ID = '33333333-3333-4333-8333-333333333333';
const SITE_ID = '44444444-4444-4444-8444-444444444444';
const BLDG_ID = '55555555-5555-4555-8555-555555555555';
const FLOOR_ID = '66666666-6666-4666-8666-666666666666';
const ROOM1_ID = '77777777-7777-4777-8777-777777777777';
const ROOM2_ID = '77777777-7777-4777-8777-777777777778';
const ROW1_ID = '88888888-8888-4888-8888-888888888888';
const PLAN_ID = '99999999-9999-4999-8999-999999999991';
const VER1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const EL_ROOM_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const EL_COL_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const SESSION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ROLE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function buildAuthState(permissions: string[]) {
  const now = new Date().toISOString();
  return {
    user: {
      id: USER_ID,
      email: 'lead@dcam.io',
      normalizedEmail: 'lead@dcam.io',
      displayName: 'Facility Lead',
      accountStatus: 'ACTIVE',
      emailVerifiedAt: now,
      isPlatformAdmin: false,
      createdAt: now,
    },
    activeTenantId: ORG_ID,
    activePermissions: permissions,
    memberships: [
      {
        membershipId: MEM_ID,
        tenantId: ORG_ID,
        tenantName: 'Equinix Core',
        tenantSlug: 'equinix-core',
        tenantStatus: 'ACTIVE',
        membershipStatus: 'ACTIVE',
        joinedAt: now,
        roles: [
          {
            id: ROLE_ID,
            slug: 'data_center_manager',
            name: 'Data Center Manager',
            scope: 'SYSTEM',
          },
        ],
      },
    ],
    session: {
      id: SESSION_ID,
      status: 'ACTIVE',
      activeTenantId: ORG_ID,
      userAgentSummary: 'Vitest',
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      isCurrent: true,
    },
  };
}

function jsonOk(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      meta: { requestId: 'req-vitest', timestamp: new Date().toISOString() },
    }),
    {
      status,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

function jsonErr(status: number, code: string, message: string) {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
        status,
        requestId: 'req-err',
        timestamp: new Date().toISOString(),
        path: '/api/v1/floor-plans',
      },
    }),
    {
      status,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

function buildPlanDetail(overrides: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  return {
    id: PLAN_ID,
    tenantId: ORG_ID,
    siteId: SITE_ID,
    siteName: 'Ashburn One',
    buildingId: BLDG_ID,
    buildingName: 'Building A',
    floorId: FLOOR_ID,
    floorName: 'Ground Floor',
    floorCode: 'FL-0',
    name: 'Ground Master Layout',
    description: 'Primary data hall footprint',
    status: 'DRAFT',
    measurementUnit: 'METERS',
    widthMeters: 40,
    heightMeters: 25,
    gridSizeMeters: 1,
    publishedVersionId: null,
    latestVersionNumber: 1,
    latestDraftVersionId: VER1_ID,
    versionCount: 1,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    backgroundStorageConfigured: false,
    versions: [
      {
        id: VER1_ID,
        tenantId: ORG_ID,
        floorPlanId: PLAN_ID,
        versionNumber: 1,
        status: 'DRAFT',
        revision: 1,
        description: 'Initial draft',
        sourceVersionId: null,
        createdByUserId: USER_ID,
        createdByDisplayName: 'Facility Lead',
        publishedByUserId: null,
        publishedByDisplayName: null,
        elementCount: 2,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
        archivedAt: null,
      },
    ],
    ...overrides,
  };
}

function buildVersionDetail() {
  const now = new Date().toISOString();
  const plan = buildPlanDetail();
  return {
    version: plan.versions[0],
    floorPlan: plan,
    elements: [
      {
        id: EL_ROOM_ID,
        tenantId: ORG_ID,
        floorPlanVersionId: VER1_ID,
        roomId: ROOM1_ID,
        rowId: null,
        elementType: 'ROOM',
        shapeType: 'RECTANGLE',
        name: 'Data Hall 1',
        x: 2,
        y: 2,
        width: 14,
        height: 10,
        rotation: 0,
        geometryJson: null,
        layer: 'ROOMS',
        zIndex: 1,
        isVisible: true,
        isLocked: false,
        metadataJson: { color: '#0284c7', fillOpacity: 0.2 },
        linkedRoom: {
          id: ROOM1_ID,
          name: 'Data Hall 1',
          roomCode: 'DH-1',
          roomType: 'DATA_HALL',
          status: 'ACTIVE',
        },
        linkedRow: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: EL_COL_ID,
        tenantId: ORG_ID,
        floorPlanVersionId: VER1_ID,
        roomId: null,
        rowId: null,
        elementType: 'COLUMN',
        shapeType: 'RECTANGLE',
        name: 'Pillar P1',
        x: 22,
        y: 12,
        width: 1,
        height: 1,
        rotation: 0,
        geometryJson: null,
        layer: 'STRUCTURE',
        zIndex: 2,
        isVisible: true,
        isLocked: false,
        metadataJson: { columnShape: 'RECTANGLE' },
        linkedRoom: null,
        linkedRow: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    validation: { valid: true, errors: [], warnings: [] },
  };
}

describe('Module 05 Interactive Floor Plan Frontend Workspace (Vitest)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    document.cookie = 'dcam_csrf_token=csrf_fp_test; path=/';

    // Provide deterministic geometry bounding box for SVG canvas pointer math in jsdom
    vi.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 600,
      right: 1000,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-svg');
    globalThis.URL.revokeObjectURL = vi.fn();
  });

  it('renders FloorPlansDirectoryView with cascading Site->Building->Floor selector and handles API error retry', async () => {
    let failPlansOnce = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(
          buildAuthState([
            'sites:read',
            'buildings:read',
            'floors:read',
            'floor_plans:read',
            'floor_plans:create',
          ]),
        );
      }
      if (url.includes('/api/v1/sites?')) {
        return jsonOk({
          items: [
            {
              id: SITE_ID,
              tenantId: ORG_ID,
              name: 'Ashburn One',
              siteCode: 'IAD-1',
              slug: 'ashburn-one',
              siteType: 'COLOCATION_DATA_CENTER',
              status: 'ACTIVE',
              country: 'US',
              state: 'VA',
              city: 'Ashburn',
              buildingCount: 1,
              floorCount: 1,
              roomCount: 2,
              rowCount: 1,
              effectiveTimezone: 'UTC',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          hasMore: false,
          restrictedSiteIds: null,
        });
      }
      if (url.includes(`/api/v1/sites/${SITE_ID}/buildings`)) {
        return jsonOk({
          items: [
            {
              id: BLDG_ID,
              tenantId: ORG_ID,
              siteId: SITE_ID,
              name: 'Building A',
              buildingCode: 'BLDG-A',
              description: null,
              status: 'ACTIVE',
              floorCount: 1,
              roomCount: 2,
              archivedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          hasMore: false,
        });
      }
      if (url.includes(`/api/v1/buildings/${BLDG_ID}/floors`)) {
        return jsonOk({
          items: [
            {
              id: FLOOR_ID,
              tenantId: ORG_ID,
              buildingId: BLDG_ID,
              name: 'Ground Floor',
              floorCode: 'FL-0',
              floorLevel: 0,
              description: null,
              status: 'ACTIVE',
              roomCount: 2,
              archivedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          hasMore: false,
        });
      }
      if (url.includes(`/api/v1/floors/${FLOOR_ID}/floor-plans`)) {
        if (failPlansOnce) {
          failPlansOnce = false;
          return jsonErr(500, 'INTERNAL_ERROR', 'Simulated API outage');
        }
        return jsonOk({
          items: [buildPlanDetail()],
          total: 1,
          page: 1,
          limit: 50,
          hasMore: false,
        });
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<FloorPlansDirectoryView />));

    expect(await screen.findByText('Failed to load floor plans')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Ground Master Layout')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Editor' })).toHaveAttribute(
      'href',
      `/floor-plans/${PLAN_ID}`,
    );
  });

  it('supports SVG selection, drag with snap, resize, rotation, zoom, unit switch, property sync, undo/redo, room/row linking, draft save, publish, and SVG export', async () => {
    let savedBulkPayload: Record<string, unknown> | null = null;
    let publishCalled = false;
    let exportCalled = false;

    const now = new Date().toISOString();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(
          buildAuthState([
            'floor_plans:read',
            'floor_plans:create',
            'floor_plans:update',
            'floor_plans:publish',
            'floor_plans:export',
          ]),
        );
      }
      if (url.endsWith(`/api/v1/floor-plans/${PLAN_ID}`)) {
        if (publishCalled) {
          const base = buildPlanDetail({ status: 'PUBLISHED', publishedVersionId: VER1_ID });
          return jsonOk({
            ...base,
            versions: [
              {
                ...base.versions[0]!,
                status: 'PUBLISHED',
                revision: 3,
                publishedAt: now,
              },
            ],
          });
        }
        return jsonOk(buildPlanDetail());
      }
      if (url.endsWith(`/api/v1/floor-plans/${PLAN_ID}/facility-context`)) {
        return jsonOk({
          floorPlanId: PLAN_ID,
          siteId: SITE_ID,
          siteName: 'Ashburn One',
          buildingId: BLDG_ID,
          buildingName: 'Building A',
          floorId: FLOOR_ID,
          floorName: 'Ground Floor',
          floorCode: 'FL-0',
          rooms: [
            {
              id: ROOM1_ID,
              name: 'Data Hall 1',
              roomCode: 'DH-1',
              roomType: 'DATA_HALL',
              status: 'ACTIVE',
              areaSqm: '400.00',
              rows: [
                {
                  id: ROW1_ID,
                  roomId: ROOM1_ID,
                  name: 'Row A',
                  rowCode: 'ROW-A',
                  orientation: 'COLD_AISLE_CONTAINMENT',
                  status: 'ACTIVE',
                },
              ],
            },
            {
              id: ROOM2_ID,
              name: 'Battery Room',
              roomCode: 'BAT-1',
              roomType: 'BATTERY_ROOM',
              status: 'ACTIVE',
              areaSqm: '100.00',
              rows: [],
            },
          ],
        });
      }
      if (url.endsWith(`/api/v1/floor-plan-versions/${VER1_ID}`)) {
        const verDetail = buildVersionDetail();
        if (publishCalled) {
          return jsonOk({
            ...verDetail,
            version: {
              ...verDetail.version,
              status: 'PUBLISHED',
              revision: 3,
              publishedAt: now,
            },
            floorPlan: {
              ...verDetail.floorPlan,
              status: 'PUBLISHED',
              publishedVersionId: VER1_ID,
            },
          });
        }
        return jsonOk(verDetail);
      }
      if (url.endsWith(`/api/v1/floor-plan-versions/${VER1_ID}/elements/bulk`)) {
        savedBulkPayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonOk({
          versionId: VER1_ID,
          revision: 2,
          elements: buildVersionDetail().elements,
          validation: { valid: true, errors: [], warnings: [] },
        });
      }
      if (url.endsWith(`/api/v1/floor-plan-versions/${VER1_ID}/publish`)) {
        publishCalled = true;
        const verDetail = buildVersionDetail();
        return jsonOk({
          ...verDetail,
          version: {
            ...verDetail.version,
            status: 'PUBLISHED',
            revision: 3,
            publishedAt: now,
          },
          floorPlan: {
            ...verDetail.floorPlan,
            status: 'PUBLISHED',
            publishedVersionId: VER1_ID,
          },
        });
      }
      if (url.endsWith(`/api/v1/floor-plan-versions/${VER1_ID}/export/svg`)) {
        exportCalled = true;
        return jsonOk({
          floorPlanId: PLAN_ID,
          versionId: VER1_ID,
          versionNumber: 1,
          status: 'DRAFT',
          filename: 'ground-master-layout-v1.svg',
          mimeType: 'image/svg+xml',
          widthMeters: 40,
          heightMeters: 25,
          elementCount: 2,
          svg: '<svg viewBox="0 0 40 25"></svg>',
          exportedAt: now,
        });
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<FloorPlanEditorView floorPlanId={PLAN_ID} />));

    const canvas = await screen.findByTestId('floor-plan-svg-canvas');
    expect(canvas).toBeInTheDocument();

    // Select Pillar P1 via SVG element
    const colEl = screen.getByTestId(`fp-element-${EL_COL_ID}`);
    fireEvent.pointerDown(colEl, { button: 0, clientX: 500, clientY: 300 });
    fireEvent.pointerUp(canvas);

    // Property panel synchronizes with selected element
    const nameInput = (await screen.findByLabelText(/Label \/ Name/i)) as HTMLInputElement;
    expect(nameInput.value).toBe('Pillar P1');

    // Drag Pillar P1 via Pointer Events (+2m X)
    fireEvent.pointerDown(colEl, { button: 0, clientX: 500, clientY: 300 });
    fireEvent.pointerMove(canvas, { clientX: 545, clientY: 300 });
    fireEvent.pointerUp(canvas);
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

    // Resize via SE handle
    const seHandle = screen.getByTestId('resize-handle-se');
    fireEvent.pointerDown(seHandle, { button: 0, clientX: 550, clientY: 310 });
    fireEvent.pointerMove(canvas, { clientX: 575, clientY: 335 });
    fireEvent.pointerUp(canvas);

    // Rotate via rotation handle
    const rotHandle = screen.getByTestId('rotate-handle');
    fireEvent.pointerDown(rotHandle, { button: 0, clientX: 550, clientY: 250 });
    fireEvent.pointerMove(canvas, { clientX: 600, clientY: 300 });
    fireEvent.pointerUp(canvas);

    // Two-way Property Panel -> Canvas update (Rename Pillar P1 -> Main Pillar)
    fireEvent.change(nameInput, { target: { value: 'Main Pillar' } });
    expect(screen.getAllByText('Main Pillar').length).toBeGreaterThanOrEqual(1);

    // Undo and Redo
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(((await screen.findByLabelText(/Label \/ Name/i)) as HTMLInputElement).value).toBe(
      'Pillar P1',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(((await screen.findByLabelText(/Label \/ Name/i)) as HTMLInputElement).value).toBe(
      'Main Pillar',
    );

    // Zoom controls & Unit conversion (METERS -> FEET)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit to screen' }));
    fireEvent.change(screen.getByLabelText('Measurement unit'), { target: { value: 'FEET' } });
    expect(screen.getByLabelText(/X Position \(ft\)/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Measurement unit'), { target: { value: 'METERS' } });

    // Place existing Room 2 and Row A via facility pickers (no duplicate facility record creation)
    fireEvent.click(screen.getByRole('button', { name: /Place Existing Room/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Place Room' }));
    expect(screen.getAllByText('BAT-1 · Battery Room').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Place Existing Row/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Place Row' }));
    expect(screen.getAllByText('ROW-A · Row A').length).toBeGreaterThanOrEqual(1);

    // Save Draft -> persists via PATCH .../elements/bulk
    fireEvent.click(screen.getByRole('button', { name: /Save Draft/i }));
    await waitFor(() => {
      expect(savedBulkPayload).not.toBeNull();
      expect(screen.getByText('Saved')).toBeInTheDocument();
    });

    // Export SVG
    fireEvent.click(screen.getByRole('button', { name: /Export SVG/i }));
    await waitFor(() => {
      expect(exportCalled).toBe(true);
    });

    // Publish workflow
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirm & Publish/i }));
    await waitFor(() => {
      expect(publishCalled).toBe(true);
      expect(screen.getByText('Read-Only View')).toBeInTheDocument();
    });
  });

  it('surfaces 409 optimistic concurrency conflict and allows reloading latest server state', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['floor_plans:read', 'floor_plans:update']));
      }
      if (url.endsWith(`/api/v1/floor-plans/${PLAN_ID}`)) {
        return jsonOk(buildPlanDetail());
      }
      if (url.endsWith(`/api/v1/floor-plans/${PLAN_ID}/facility-context`)) {
        return jsonOk({
          floorPlanId: PLAN_ID,
          siteId: SITE_ID,
          siteName: 'Ashburn One',
          buildingId: BLDG_ID,
          buildingName: 'Building A',
          floorId: FLOOR_ID,
          floorName: 'Ground Floor',
          floorCode: 'FL-0',
          rooms: [],
        });
      }
      if (url.endsWith(`/api/v1/floor-plan-versions/${VER1_ID}`)) {
        return jsonOk(buildVersionDetail());
      }
      if (url.endsWith(`/api/v1/floor-plan-versions/${VER1_ID}/elements/bulk`)) {
        return jsonErr(
          409,
          'CONFLICT',
          'Draft revision conflict: expected revision 1, but server is at revision 2.',
        );
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<FloorPlanEditorView floorPlanId={PLAN_ID} />));

    const colEl = await screen.findByTestId(`fp-element-${EL_COL_ID}`);
    fireEvent.pointerDown(colEl, { button: 0, clientX: 500, clientY: 300 });
    fireEvent.pointerUp(screen.getByTestId('floor-plan-svg-canvas'));
    fireEvent.change(await screen.findByLabelText(/Label \/ Name/i), {
      target: { value: 'Updated Locally' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Draft/i }));

    expect(await screen.findByText('Version conflict detected')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reload Latest Server Version' }),
    ).toBeInTheDocument();
  });
});
