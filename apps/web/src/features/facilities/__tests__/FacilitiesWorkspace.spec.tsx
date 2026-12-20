import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { BuildingDetailView } from '../components/BuildingDetailView';
import { CreateSiteWizard } from '../components/CreateSiteWizard';
import { FloorDetailView } from '../components/FloorDetailView';
import { RoomDetailView } from '../components/RoomDetailView';
import { SiteDetailView } from '../components/SiteDetailView';
import { SitesDirectoryView } from '../components/SitesDirectoryView';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/sites',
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
const ROOM_ID = '77777777-7777-4777-8777-777777777777';
const ROW_ID = '88888888-8888-4888-8888-888888888888';
const SESSION_ID = '99999999-9999-4999-8999-999999999999';
const ROLE_MGR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function buildAuthState(permissions: string[]) {
  const now = new Date().toISOString();
  return {
    user: {
      id: USER_ID,
      email: 'ops@dcam.io',
      normalizedEmail: 'ops@dcam.io',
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
        tenantName: 'Equinix Core East',
        tenantSlug: 'equinix-core-east',
        tenantStatus: 'ACTIVE',
        membershipStatus: 'ACTIVE',
        joinedAt: now,
        roles: [
          {
            id: ROLE_MGR_ID,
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

const sampleSiteDetail = {
  id: SITE_ID,
  tenantId: ORG_ID,
  name: 'Ashburn Campus One',
  siteCode: 'IAD-01',
  slug: 'ashburn-campus-1',
  siteType: 'COLOCATION_DATA_CENTER',
  status: 'ACTIVE',
  country: 'United States',
  state: 'VA',
  city: 'Ashburn',
  buildingCount: 1,
  floorCount: 2,
  roomCount: 1,
  rowCount: 1,
  effectiveTimezone: 'America/New_York',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  description: 'Primary East Coast core campus',
  postalCode: '20147',
  addressLine1: '21715 Filigree Court',
  addressLine2: null,
  latitude: '39.016500',
  longitude: '-77.459000',
  contactsVisible: false,
  primaryContactName: null,
  primaryContactEmail: null,
  primaryContactPhone: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
  totalAreaSqm: '25000.00',
  usableAreaSqm: '18500.50',
  totalPowerCapacityKw: '40000.00',
  availablePowerCapacityKw: '12500.25',
  coolingCapacityKw: '38000.00',
  floorLoadCapacityKgPerSqm: '1450.00',
  timezone: 'America/New_York',
  locale: 'en-US',
  effectiveLocale: 'en-US',
  operationalHours: '24x7',
  documentationReference: null,
  internalNotes: null,
  suspendedAt: null,
  decommissionedAt: null,
  archivedAt: null,
  allowedNextStatuses: ['MAINTENANCE', 'SUSPENDED', 'DECOMMISSIONED', 'ARCHIVED'],
};

describe('Module 04 Data Center Site & Facility Management UI (Vitest)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
  });

  it('renders Site Directory with restricted access notice, permission-hiding for read-only users, and error recovery', async () => {
    let failOnce = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['sites:read']));
      }
      if (url.includes('/api/v1/sites')) {
        if (failOnce) {
          failOnce = false;
          return new Response(
            JSON.stringify({
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Temporary site index delay',
                status: 500,
                requestId: 'r1',
                timestamp: new Date().toISOString(),
                path: url,
              },
            }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return jsonOk({
          items: [
            {
              id: SITE_ID,
              tenantId: ORG_ID,
              name: 'Ashburn Campus One',
              siteCode: 'IAD-01',
              slug: 'ashburn-campus-1',
              siteType: 'COLOCATION_DATA_CENTER',
              status: 'ACTIVE',
              country: 'United States',
              state: 'VA',
              city: 'Ashburn',
              buildingCount: 1,
              floorCount: 2,
              roomCount: 1,
              rowCount: 1,
              effectiveTimezone: 'America/New_York',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          limit: 15,
          hasMore: false,
          restrictedSiteIds: [SITE_ID],
        });
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<SitesDirectoryView />));

    await waitFor(() => {
      expect(screen.getByText(/Temporary site index delay/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByRole('link', { name: /Create Data Center Site/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Ashburn Campus One').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText(/Site-scoped access policy active/i)).toBeInTheDocument();
  });

  it('walks through 5-step Create Site Wizard retaining form state and submits site creation', async () => {
    let createdBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['sites:read', 'sites:create']));
      }
      if (url.includes('/api/v1/sites/slug-availability')) {
        return jsonOk({ slug: 'tokyo-core-ty1', available: true });
      }
      if (url.endsWith('/api/v1/sites') && init?.method === 'POST') {
        createdBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonOk(
          {
            ...sampleSiteDetail,
            name: String(createdBody['name']),
            siteCode: String(createdBody['siteCode']).toUpperCase(),
          },
          201,
        );
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<CreateSiteWizard />));

    await waitFor(() => {
      expect(screen.getByText('Step 1: Basic Site Information')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Site Name/i), {
      target: { value: 'Tokyo Core TY1' },
    });
    fireEvent.change(screen.getByLabelText(/Site Code/i), {
      target: { value: 'tyo-01' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByText(/Step 2: Physical Address/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Country/i), { target: { value: 'Japan' } });
    fireEvent.change(screen.getByLabelText(/City/i), { target: { value: 'Tokyo' } });
    fireEvent.change(screen.getByLabelText(/Address Line 1/i), {
      target: { value: '2-1-1 Toyosu Koto-ku' },
    });

    // Navigate Back then Forward verifying state persistence
    fireEvent.click(screen.getByRole('button', { name: /Previous/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Site Name/i)).toHaveValue('Tokyo Core TY1');
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/City/i)).toHaveValue('Tokyo');
    });

    // Advance Steps 2 -> 3 -> 4 -> 5
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Primary Contact Name/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Total Facility Area/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/Step 5: Review/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Tokyo Core TY1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Create Data Center Site/i }));

    await waitFor(() => {
      expect(createdBody).not.toBeNull();
      expect(pushMock).toHaveBeenCalledWith(`/sites/${SITE_ID}`);
    });
    expect(createdBody?.['city']).toBe('Tokyo');
    expect(createdBody?.['siteCode']).toBe('TYO-01');
  });

  it('displays Site Detail redacted contacts banner and full Building -> Floor -> Room -> Row hierarchy views', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(
          buildAuthState([
            'sites:read',
            'buildings:read',
            'floors:read',
            'floors:create',
            'rooms:read',
            'rows:read',
          ]),
        );
      }
      if (url.endsWith(`/api/v1/sites/${SITE_ID}`)) {
        return jsonOk(sampleSiteDetail);
      }
      if (url.includes(`/api/v1/sites/${SITE_ID}/hierarchy`)) {
        return jsonOk({
          site: sampleSiteDetail,
          buildings: [
            {
              id: BLDG_ID,
              tenantId: ORG_ID,
              siteId: SITE_ID,
              name: 'Building Alpha',
              buildingCode: 'BLDG-A',
              description: 'Main campus hall',
              status: 'ACTIVE',
              floorCount: 1,
              roomCount: 1,
              archivedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              floors: [
                {
                  id: FLOOR_ID,
                  tenantId: ORG_ID,
                  buildingId: BLDG_ID,
                  name: 'Ground Concourse',
                  floorCode: 'FL-00',
                  floorLevel: 0,
                  description: null,
                  status: 'ACTIVE',
                  roomCount: 1,
                  archivedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  rooms: [
                    {
                      id: ROOM_ID,
                      tenantId: ORG_ID,
                      floorId: FLOOR_ID,
                      name: 'Data Hall 1',
                      roomCode: 'DH-01',
                      roomType: 'DATA_HALL',
                      description: null,
                      areaSqm: '1800.00',
                      status: 'ACTIVE',
                      rowCount: 1,
                      archivedAt: null,
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                      rows: [
                        {
                          id: ROW_ID,
                          tenantId: ORG_ID,
                          roomId: ROOM_ID,
                          name: 'Row Alpha',
                          rowCode: 'ROW-A',
                          description: null,
                          orientation: 'COLD_AISLE_CONTAINMENT',
                          status: 'ACTIVE',
                          archivedAt: null,
                          createdAt: new Date().toISOString(),
                          updatedAt: new Date().toISOString(),
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        });
      }
      if (url.endsWith(`/api/v1/buildings/${BLDG_ID}`)) {
        return jsonOk({
          id: BLDG_ID,
          tenantId: ORG_ID,
          siteId: SITE_ID,
          name: 'Building Alpha',
          buildingCode: 'BLDG-A',
          description: null,
          status: 'ACTIVE',
          floorCount: 2,
          roomCount: 1,
          archivedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      if (url.includes(`/api/v1/buildings/${BLDG_ID}/floors`)) {
        return jsonOk({
          items: [
            {
              id: FLOOR_ID,
              tenantId: ORG_ID,
              buildingId: BLDG_ID,
              name: 'Basement Vault',
              floorCode: 'FL-B1',
              floorLevel: -1,
              description: null,
              status: 'ACTIVE',
              roomCount: 0,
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
      if (url.endsWith(`/api/v1/floors/${FLOOR_ID}`)) {
        return jsonOk({
          id: FLOOR_ID,
          tenantId: ORG_ID,
          siteId: SITE_ID,
          buildingId: BLDG_ID,
          name: 'Ground Concourse',
          floorCode: 'FL-00',
          floorLevel: 0,
          description: null,
          status: 'ACTIVE',
          roomCount: 1,
          archivedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      if (url.includes(`/api/v1/floors/${FLOOR_ID}/rooms`)) {
        return jsonOk({
          items: [
            {
              id: ROOM_ID,
              tenantId: ORG_ID,
              siteId: SITE_ID,
              buildingId: BLDG_ID,
              floorId: FLOOR_ID,
              name: 'Data Hall 1',
              roomCode: 'DH-01',
              roomType: 'DATA_HALL',
              description: null,
              areaSqm: '1800.00',
              status: 'ACTIVE',
              rowCount: 1,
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
      if (url.endsWith(`/api/v1/rooms/${ROOM_ID}`)) {
        return jsonOk({
          id: ROOM_ID,
          tenantId: ORG_ID,
          siteId: SITE_ID,
          buildingId: BLDG_ID,
          floorId: FLOOR_ID,
          name: 'Data Hall 1',
          roomCode: 'DH-01',
          roomType: 'DATA_HALL',
          description: null,
          areaSqm: '1800.00',
          status: 'ACTIVE',
          rowCount: 1,
          archivedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      if (url.includes(`/api/v1/rooms/${ROOM_ID}/rows`)) {
        return jsonOk({
          items: [
            {
              id: ROW_ID,
              tenantId: ORG_ID,
              roomId: ROOM_ID,
              name: 'Row Alpha',
              rowCode: 'ROW-A',
              description: null,
              orientation: 'COLD_AISLE_CONTAINMENT',
              status: 'ACTIVE',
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
      return jsonOk({});
    });

    const siteRender = render(wrapWithProviders(<SiteDetailView siteId={SITE_ID} />));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Ashburn Campus One' })).toBeInTheDocument();
      expect(screen.getByText('Building Alpha')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Contacts$/i }));
    await waitFor(() => {
      expect(screen.getByText('Contact details restricted')).toBeInTheDocument();
    });
    siteRender.unmount();

    const bldgRender = render(
      wrapWithProviders(<BuildingDetailView siteId={SITE_ID} buildingId={BLDG_ID} />),
    );
    await waitFor(() => {
      expect(screen.getAllByText('Basement Vault').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('B1 (-1)').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('button', { name: /Add Floor/i })).toBeInTheDocument();
    });
    bldgRender.unmount();

    const floorRender = render(
      wrapWithProviders(
        <FloorDetailView siteId={SITE_ID} buildingId={BLDG_ID} floorId={FLOOR_ID} />,
      ),
    );
    await waitFor(() => {
      expect(screen.getAllByText('Data Hall 1').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByRole('button', { name: /Add Room/i })).not.toBeInTheDocument();
    });
    floorRender.unmount();

    render(wrapWithProviders(<RoomDetailView siteId={SITE_ID} roomId={ROOM_ID} />));
    await waitFor(() => {
      expect(screen.getAllByText('Row Alpha').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByRole('button', { name: /Add Row/i })).not.toBeInTheDocument();
    });
  });
});
