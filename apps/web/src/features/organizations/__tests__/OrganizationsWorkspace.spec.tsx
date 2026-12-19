import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TopNav } from '@/components/layout/TopNav';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { OrganizationListView } from '../components/OrganizationListView';
import { OrganizationOnboardingWizard } from '../components/OrganizationOnboardingWizard';
import { OrganizationOverviewView } from '../components/OrganizationOverviewView';
import { OrganizationSettingsView } from '../components/OrganizationSettingsView';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/organizations',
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
const ORG_A_ID = '22222222-2222-4222-8222-222222222222';
const ORG_B_ID = '33333333-3333-4333-8333-333333333333';
const MEM_A_ID = '44444444-4444-4444-8444-444444444444';
const MEM_B_ID = '55555555-5555-4555-8555-555555555555';
const ROLE_OWNER_ID = '66666666-6666-4666-8666-666666666666';
const ROLE_VIEWER_ID = '77777777-7777-4777-8777-777777777777';
const SETTINGS_A_ID = '88888888-8888-4888-8888-888888888888';
const SESSION_ID = '99999999-9999-4999-8999-999999999999';

function buildAuthState(activeTenantId: string | null, permissions: string[]) {
  const now = new Date().toISOString();
  return {
    user: {
      id: USER_ID,
      email: 'ops.lead@dcam.io',
      normalizedEmail: 'ops.lead@dcam.io',
      displayName: 'Ops Lead',
      accountStatus: 'ACTIVE',
      emailVerifiedAt: now,
      isPlatformAdmin: false,
      createdAt: now,
    },
    activeTenantId,
    activePermissions: permissions,
    memberships: [
      {
        membershipId: MEM_A_ID,
        tenantId: ORG_A_ID,
        tenantName: 'Equinix Core East',
        tenantSlug: 'equinix-core-east',
        tenantStatus: 'ACTIVE',
        membershipStatus: 'ACTIVE',
        joinedAt: now,
        roles: [
          {
            id: ROLE_OWNER_ID,
            slug: 'organization_owner',
            name: 'Organization Owner',
            scope: 'SYSTEM',
          },
        ],
      },
      {
        membershipId: MEM_B_ID,
        tenantId: ORG_B_ID,
        tenantName: 'Beta Cloud Colocation',
        tenantSlug: 'beta-cloud-colo',
        tenantStatus: 'ACTIVE',
        membershipStatus: 'ACTIVE',
        joinedAt: now,
        roles: [
          {
            id: ROLE_VIEWER_ID,
            slug: 'client_viewer',
            name: 'Client Viewer',
            scope: 'SYSTEM',
          },
        ],
      },
    ],
    session: {
      id: SESSION_ID,
      status: 'ACTIVE',
      activeTenantId,
      userAgentSummary: 'Vitest',
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      isCurrent: true,
    },
  };
}

function buildOrgDetail(permissions: string[], isOwner: boolean) {
  const now = new Date().toISOString();
  return {
    id: ORG_A_ID,
    name: 'Equinix Core East',
    slug: 'equinix-core-east',
    legalName: 'Equinix East LLC',
    organizationCode: 'EQX_EAST',
    organizationType: 'COLOCATION_PROVIDER',
    logoUrl: null,
    description: 'Primary production east colocation footprint.',
    primaryEmail: 'dc-east@equinix.example',
    contactPhone: '+1-555-0199',
    website: 'https://equinix.example',
    country: 'United States',
    state: 'Virginia',
    city: 'Ashburn',
    postalCode: '20147',
    businessAddress: '21715 Filigree Court',
    status: 'ACTIVE',
    ownerMembershipId: MEM_A_ID,
    suspendedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    callerMembership: {
      membershipId: MEM_A_ID,
      membershipStatus: 'ACTIVE',
      joinedAt: now,
      isOwner,
      roles: [
        {
          id: ROLE_OWNER_ID,
          slug: isOwner ? 'organization_owner' : 'client_viewer',
          name: isOwner ? 'Organization Owner' : 'Client Viewer',
          scope: 'SYSTEM',
        },
      ],
      permissions,
    },
    settings: {
      id: SETTINGS_A_ID,
      tenantId: ORG_A_ID,
      timezone: 'America/New_York',
      defaultLocale: 'en-US',
      defaultCurrency: 'USD',
      dateFormat: 'YYYY-MM-DD',
      powerUnit: 'kW',
      temperatureUnit: 'C',
      weekStartsOn: 'MONDAY',
      updatedAt: now,
    },
  };
}

describe('Module 02 Frontend Organizations Workspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    document.cookie = 'dcam_csrf_token=csrf_org_token; path=/';
  });

  it('renders organization list from API, filters empty state, and recovers on retry', async () => {
    let failFirstList = true;
    const now = new Date().toISOString();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            data: buildAuthState(ORG_A_ID, ['organization:read', 'organization:update']),
            meta: { requestId: 'r-me', timestamp: now },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v1/organizations')) {
        if (failFirstList) {
          failFirstList = false;
          return new Response(
            JSON.stringify({
              error: {
                code: 'SERVICE_UNAVAILABLE',
                message: 'Temporary API failure.',
                status: 503,
                requestId: 'r-err',
                timestamp: now,
                path: '/api/v1/organizations',
              },
            }),
            { status: 503 },
          );
        }
        return new Response(
          JSON.stringify({
            data: {
              items: [
                {
                  id: ORG_A_ID,
                  name: 'Equinix Core East',
                  slug: 'equinix-core-east',
                  organizationCode: 'EQX_EAST',
                  organizationType: 'COLOCATION_PROVIDER',
                  logoUrl: null,
                  status: 'ACTIVE',
                  membershipId: MEM_A_ID,
                  membershipStatus: 'ACTIVE',
                  joinedAt: now,
                  roles: [
                    {
                      id: ROLE_OWNER_ID,
                      slug: 'organization_owner',
                      name: 'Organization Owner',
                      scope: 'SYSTEM',
                    },
                  ],
                  isOwner: true,
                  createdAt: now,
                  updatedAt: now,
                },
              ],
              total: 1,
              page: 1,
              limit: 10,
              hasMore: false,
            },
            meta: { requestId: 'r-list', timestamp: now },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(wrapWithProviders(<OrganizationListView />));

    expect(await screen.findByText('Failed to load organizations')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText(/EQX_EAST/)).toBeInTheDocument();
    expect(screen.getAllByText('Equinix Core East').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Open Organization' })).toBeInTheDocument();
  });

  it('validates 4-step organization onboarding wizard and provisions via POST /api/v1/organizations', async () => {
    const now = new Date().toISOString();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            data: buildAuthState(null, []),
            meta: { requestId: 'r-me', timestamp: now },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v1/organizations/slug-availability')) {
        return new Response(
          JSON.stringify({
            data: {
              normalizedSlug: 'acme-colo-dc',
              validFormat: true,
              reserved: false,
              available: true,
              reason: 'Slug is available.',
            },
            meta: { requestId: 'r-slug', timestamp: now },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/organizations') && init?.method === 'POST') {
        const headers = init.headers as Record<string, string>;
        expect(headers['X-CSRF-Token']).toBe('csrf_org_token');
        return new Response(
          JSON.stringify({
            data: {
              organization: buildOrgDetail(['organization:read', 'organization:update'], true),
              authState: buildAuthState(ORG_A_ID, ['organization:read', 'organization:update']),
            },
            meta: { requestId: 'r-create', timestamp: now },
          }),
          { status: 201 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(wrapWithProviders(<OrganizationOnboardingWizard />));

    expect(await screen.findByLabelText(/Organization Name/i)).toBeInTheDocument();

    // Step 1 validation rejects empty organization name.
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('Organization name must be at least 2 characters.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Organization Name/i), {
      target: { value: 'Acme Colo DC' },
    });
    expect(await screen.findByText('Slug is available.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 2: Business Details
    expect(await screen.findByLabelText(/Legal Company Name/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Organization Code/i), {
      target: { value: 'acme_dc1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 3: Location & Locale
    expect(await screen.findByLabelText(/IANA Timezone/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 4: Review & Create
    expect(await screen.findByText('Provisioning Summary')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create Organization' }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith(`/organizations/${ORG_A_ID}`);
    });
  });

  it('enforces read-only controls when user lacks update permissions and renders TopNav organization switcher', async () => {
    const now = new Date().toISOString();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            data: buildAuthState(ORG_A_ID, ['organization:read']),
            meta: { requestId: 'r-me', timestamp: now },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_A_ID}`)) {
        return new Response(
          JSON.stringify({
            data: buildOrgDetail(['organization:read'], false),
            meta: { requestId: 'r-det', timestamp: now },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_B_ID}/switch`) && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            data: buildAuthState(ORG_B_ID, ['racks:read']),
            meta: { requestId: 'r-sw', timestamp: now },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    // 1. Read-only settings check (zero Save Profile / Save Preferences buttons rendered)
    const { unmount } = render(
      wrapWithProviders(<OrganizationSettingsView organizationId={ORG_A_ID} />),
    );
    expect(await screen.findByText('Read-only membership access')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Preferences' })).not.toBeInTheDocument();
    unmount();

    // 2. Overview renders zero fabricated metrics notice + real fields
    const ov = render(wrapWithProviders(<OrganizationOverviewView organizationId={ORG_A_ID} />));
    expect(await screen.findByText('Infrastructure telemetry modules pending')).toBeInTheDocument();
    expect(screen.getByText('Equinix East LLC')).toBeInTheDocument();
    ov.unmount();

    // 3. TopNav organization switcher invokes backend /organizations/:id/switch
    render(
      wrapWithProviders(
        <TopNav breadcrumbs={[{ label: 'DCAM', href: '/' }]} onToggleMobileNav={vi.fn()} />,
      ),
    );
    const switcherBtn = await screen.findByRole('button', { name: 'Switch active organization' });
    fireEvent.click(switcherBtn);
    const optionB = await screen.findByText('Beta Cloud Colocation');
    fireEvent.click(optionB);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/organizations/${ORG_B_ID}/switch`),
        expect.objectContaining({ method: 'POST', credentials: 'include' }),
      );
    });
  });
});
