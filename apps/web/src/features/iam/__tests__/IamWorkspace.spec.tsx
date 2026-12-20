import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { AcceptInvitationView } from '../components/AcceptInvitationView';
import { CustomRoleBuilderView } from '../components/CustomRoleBuilderView';
import { InvitationsManagementView } from '../components/InvitationsManagementView';
import { MemberDetailView } from '../components/MemberDetailView';
import { MembersDirectoryView } from '../components/MembersDirectoryView';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/organizations/22222222-2222-4222-8222-222222222222/members',
  useSearchParams: () => new URLSearchParams('token=vitest_invite_token_12345678'),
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
const MEM_SELF_ID = '33333333-3333-4333-8333-333333333333';
const MEM_TECH_ID = '44444444-4444-4444-8444-444444444444';
const ROLE_ADMIN_ID = '55555555-5555-4555-8555-555555555555';
const ROLE_OWNER_ID = '66666666-6666-4666-8666-666666666666';
const ROLE_NOC_ID = '77777777-7777-4777-8777-777777777777';
const INV_ID = '88888888-8888-4888-8888-888888888888';
const PERM_SUB_ID = '99999999-9999-4999-8999-999999999999';
const PERM_SITE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PERM_AUDIT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SESSION_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function buildAuthState(permissions: string[]) {
  const now = new Date().toISOString();
  return {
    user: {
      id: USER_ID,
      email: 'admin@dcam.io',
      normalizedEmail: 'admin@dcam.io',
      displayName: 'Org Admin',
      accountStatus: 'ACTIVE',
      emailVerifiedAt: now,
      isPlatformAdmin: false,
      createdAt: now,
    },
    activeTenantId: ORG_ID,
    activePermissions: permissions,
    memberships: [
      {
        membershipId: MEM_SELF_ID,
        tenantId: ORG_ID,
        tenantName: 'Equinix Core East',
        tenantSlug: 'equinix-core-east',
        tenantStatus: 'ACTIVE',
        membershipStatus: 'ACTIVE',
        joinedAt: now,
        roles: [
          {
            id: ROLE_ADMIN_ID,
            slug: 'organization_admin',
            name: 'Organization Administrator',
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

const SAMPLE_ROLES = [
  {
    id: ROLE_OWNER_ID,
    tenantId: null,
    slug: 'organization_owner',
    name: 'Organization Owner',
    description: 'Full control',
    scope: 'SYSTEM',
    isSystemRole: true,
    permissionKeys: ['sites:read', 'audit:read', 'subscription:manage'],
    assignedMemberCount: 1,
  },
  {
    id: ROLE_NOC_ID,
    tenantId: null,
    slug: 'noc_engineer',
    name: 'NOC Engineer',
    description: 'Telemetry and incident management',
    scope: 'SYSTEM',
    isSystemRole: true,
    permissionKeys: ['sites:read'],
    assignedMemberCount: 1,
  },
];

describe('Module 03 IAM Workspace UI Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
  });

  it('renders Member Directory, search filter, and opens Invite Member dialog with only delegable roles', async () => {
    let seenSearch = '';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['users:read', 'users:create', 'roles:read', 'roles:assign']));
      }
      if (url.includes('/members') && (!init?.method || init.method === 'GET')) {
        const parsed = new URL(url, 'http://localhost');
        seenSearch = parsed.searchParams.get('search') ?? '';
        return jsonOk({
          items: [
            {
              membershipId: MEM_TECH_ID,
              userId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              displayName: 'Nadia NOC',
              email: 'nadia@dcam.io',
              userStatus: 'ACTIVE',
              membershipStatus: 'ACTIVE',
              isOwner: false,
              roles: [
                {
                  id: ROLE_NOC_ID,
                  slug: 'noc_engineer',
                  name: 'NOC Engineer',
                  scope: 'SYSTEM',
                },
              ],
              joinedAt: new Date().toISOString(),
              lastActivityAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          limit: 15,
          hasMore: false,
        });
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_ID}/roles`)) {
        return jsonOk(SAMPLE_ROLES);
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_ID}/permissions`)) {
        return jsonOk({
          catalog: [
            {
              id: PERM_SITE_ID,
              permissionKey: 'sites:read',
              module: 'sites',
              action: 'read',
              description: 'Read sites',
            },
          ],
          delegablePermissionKeys: ['sites:read'],
          callerIsOwner: false,
        });
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_ID}/invitations`) && init?.method === 'POST') {
        return jsonOk(
          {
            id: INV_ID,
            tenantId: ORG_ID,
            normalizedEmail: 'new.hire@dcam.io',
            status: 'PENDING',
            roles: [
              {
                id: ROLE_NOC_ID,
                slug: 'noc_engineer',
                name: 'NOC Engineer',
                scope: 'SYSTEM',
              },
            ],
            invitedByDisplayName: 'Org Admin',
            message: null,
            deliveryMode: 'development_sink',
            resendCount: 0,
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
            acceptedAt: null,
            revokedAt: null,
            lastSentAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          },
          201,
        );
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<MembersDirectoryView organizationId={ORG_ID} />));

    await waitFor(() => {
      expect(screen.getAllByText('Nadia NOC').length).toBeGreaterThanOrEqual(1);
    });

    const searchBox = screen.getByLabelText('Search members');
    fireEvent.change(searchBox, { target: { value: 'nadia' } });
    await waitFor(() => {
      expect(seenSearch).toBe('nadia');
    });

    fireEvent.click(screen.getByRole('button', { name: /Invite Member/i }));

    await waitFor(() => {
      expect(screen.getByText('Invite Organization Member')).toBeInTheDocument();
    });

    // Organization Owner must not appear as an invitable role inside the dialog once roles load
    const dialog = screen.getByRole('dialog');
    const dialogCheckboxes = await within(dialog).findAllByRole('checkbox');
    expect(within(dialog).queryByText('Organization Owner')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Work Email Address/i), {
      target: { value: 'new.hire@dcam.io' },
    });
    fireEvent.click(dialogCheckboxes[0]!);
    fireEvent.click(within(dialog).getByRole('button', { name: /Send Invitation/i }));

    await waitFor(() => {
      expect(screen.getByText(/Invitation created for new\.hire@dcam\.io/i)).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('hides administrative actions for read-only users and displays error recovery on failure', async () => {
    let failOnce = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['users:read']));
      }
      if (url.includes('/members')) {
        if (failOnce) {
          failOnce = false;
          return new Response(
            JSON.stringify({
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Transient query timeout',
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
          items: [],
          total: 0,
          page: 1,
          limit: 15,
          hasMore: false,
        });
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<MembersDirectoryView organizationId={ORG_ID} />));

    await waitFor(() => {
      expect(screen.getByText(/Transient query timeout/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Invite Member/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
    await waitFor(() => {
      expect(screen.getByText('No matching members found')).toBeInTheDocument();
    });
  });

  it('renders Custom Role Builder with category Select All / Clear Selection and delegation locking', async () => {
    let createdPayload: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['roles:read', 'roles:create']));
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_ID}/permissions`)) {
        return jsonOk({
          catalog: [
            {
              id: PERM_SITE_ID,
              permissionKey: 'sites:read',
              module: 'sites',
              action: 'read',
              description: 'View sites',
            },
            {
              id: PERM_AUDIT_ID,
              permissionKey: 'audit:read',
              module: 'audit',
              action: 'read',
              description: 'View audit logs',
            },
            {
              id: PERM_SUB_ID,
              permissionKey: 'subscription:manage',
              module: 'subscription',
              action: 'manage',
              description: 'Manage billing plan',
            },
          ],
          delegablePermissionKeys: ['sites:read', 'audit:read'],
          callerIsOwner: false,
        });
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_ID}/roles`) && init?.method === 'POST') {
        createdPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonOk(
          {
            id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            tenantId: ORG_ID,
            slug: createdPayload['slug'],
            name: createdPayload['name'],
            description: createdPayload['description'],
            scope: 'TENANT',
            isSystemRole: false,
            permissionKeys: createdPayload['permissionKeys'],
          },
          201,
        );
      }
      return jsonOk({});
    });

    render(wrapWithProviders(<CustomRoleBuilderView organizationId={ORG_ID} mode="create" />));

    await waitFor(() => {
      expect(screen.getByText('Create Custom Organization Role')).toBeInTheDocument();
    });

    // Un-delegable permission checkbox is disabled
    expect(screen.getByLabelText('subscription:manage')).toBeDisabled();
    expect(screen.getByLabelText('sites:read')).not.toBeDisabled();

    // Select All (sites) & Clear (sites)
    fireEvent.click(screen.getByRole('button', { name: /Select All \(sites\)/i }));
    expect(screen.getByLabelText('sites:read')).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Clear \(sites\)/i }));
    expect(screen.getByLabelText('sites:read')).not.toBeChecked();

    fireEvent.click(screen.getByLabelText('sites:read'));
    fireEvent.change(screen.getByLabelText(/Role Name/i), {
      target: { value: 'Facility Observer' },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: 'Read-only access to data center sites' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Custom Role/i }));

    await waitFor(() => {
      expect(createdPayload).not.toBeNull();
    });
    expect(createdPayload?.['slug']).toBe('facility_observer');
    expect(createdPayload?.['permissionKeys']).toEqual(['sites:read']);
  });

  it('renders Invitations Management, Member Detail, and Accept Invitation prefill', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return jsonOk(buildAuthState(['users:read', 'users:create', 'users:disable']));
      }
      if (url.includes('/invitations/mine')) {
        return jsonOk([]);
      }
      if (url.includes(`/organizations/${ORG_ID}/invitations`)) {
        return jsonOk({
          items: [
            {
              id: INV_ID,
              tenantId: ORG_ID,
              normalizedEmail: 'pending.tech@dcam.io',
              status: 'PENDING',
              roles: [
                {
                  id: ROLE_NOC_ID,
                  slug: 'noc_engineer',
                  name: 'NOC Engineer',
                  scope: 'SYSTEM',
                },
              ],
              invitedByDisplayName: 'Org Admin',
              message: null,
              deliveryMode: 'development_sink',
              resendCount: 0,
              expiresAt: new Date(Date.now() + 86400_000).toISOString(),
              acceptedAt: null,
              revokedAt: null,
              lastSentAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          limit: 15,
          hasMore: false,
        });
      }
      if (url.endsWith(`/api/v1/organizations/${ORG_ID}/members/${MEM_TECH_ID}`)) {
        return jsonOk({
          membershipId: MEM_TECH_ID,
          userId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          displayName: 'Nadia NOC',
          email: 'nadia@dcam.io',
          userStatus: 'ACTIVE',
          emailVerifiedAt: new Date().toISOString(),
          membershipStatus: 'ACTIVE',
          isOwner: false,
          roles: [
            {
              id: ROLE_NOC_ID,
              slug: 'noc_engineer',
              name: 'NOC Engineer',
              scope: 'SYSTEM',
            },
          ],
          effectivePermissions: ['sites:read'],
          joinedAt: new Date().toISOString(),
          lastActivityAt: null,
          createdAt: new Date().toISOString(),
          recentActivity: [],
        });
      }
      return jsonOk({});
    });

    const { unmount } = render(
      wrapWithProviders(<InvitationsManagementView organizationId={ORG_ID} />),
    );
    await waitFor(() => {
      expect(screen.getAllByText('pending.tech@dcam.io').length).toBeGreaterThanOrEqual(1);
    });
    unmount();

    const detailRender = render(
      wrapWithProviders(<MemberDetailView organizationId={ORG_ID} membershipId={MEM_TECH_ID} />),
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Nadia NOC' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Suspend Membership/i })).toBeInTheDocument();
    });
    detailRender.unmount();

    render(wrapWithProviders(<AcceptInvitationView />));
    await waitFor(() => {
      expect(screen.getByLabelText(/Single-Use Invitation Token/i)).toHaveValue(
        'vitest_invite_token_12345678',
      );
    });
  });
});
