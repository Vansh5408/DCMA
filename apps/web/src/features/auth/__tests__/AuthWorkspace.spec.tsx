import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarNav } from '@/components/layout/SidebarNav';
import { AuthProvider } from '../AuthProvider';
import { AccountWorkspaceView } from '../components/AccountWorkspaceView';
import { ForgotPasswordForm } from '../components/ForgotPasswordForm';
import { LoginForm } from '../components/LoginForm';
import { RegisterForm } from '../components/RegisterForm';
import { ResetPasswordForm } from '../components/ResetPasswordForm';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/account',
  useSearchParams: () => new URLSearchParams('token=valid_reset_token_1234567890'),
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

describe('Frontend Authentication, Session & Permission-Aware UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    document.cookie = 'dcam_csrf_token=csrf_test_token_123; path=/';
  });

  it('validates login fields with Zod and submits HTTP-only cookie login with X-CSRF-Token', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'UNAUTHORIZED',
              message: 'Authentication required.',
              status: 401,
              requestId: 'req-1',
              timestamp: new Date().toISOString(),
              path: '/api/v1/auth/me',
            },
          }),
          { status: 401 },
        );
      }
      if (url.endsWith('/api/v1/auth/login')) {
        expect(init?.credentials).toBe('include');
        const headers = init?.headers as Record<string, string>;
        expect(headers['X-CSRF-Token']).toBe('csrf_test_token_123');
        return new Response(
          JSON.stringify({
            data: {
              user: {
                id: '11111111-1111-4111-8111-111111111111',
                email: 'ops@dcam.io',
                normalizedEmail: 'ops@dcam.io',
                displayName: 'Ops Engineer',
                accountStatus: 'ACTIVE',
                emailVerifiedAt: new Date().toISOString(),
                isPlatformAdmin: false,
                createdAt: new Date().toISOString(),
              },
              activeTenantId: null,
              activePermissions: [],
              memberships: [],
              session: {
                id: '22222222-2222-4222-8222-222222222222',
                status: 'ACTIVE',
                activeTenantId: null,
                userAgentSummary: 'Vitest',
                createdAt: new Date().toISOString(),
                lastUsedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 3600_000).toISOString(),
                isCurrent: true,
              },
            },
            meta: { requestId: 'req-2', timestamp: new Date().toISOString() },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(wrapWithProviders(<LoginForm />));

    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Email address is required.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: 'ops@dcam.io' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'ValidPass!1234' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith('/account');
    });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('validates registration, forgot password, and reset password forms', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: { message: 'Request processed.' },
            meta: { requestId: 'req-reset', timestamp: new Date().toISOString() },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(wrapWithProviders(<RegisterForm />));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Alex' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'alex@dcam.io' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'weak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByText(/Password must be at least 12 characters/i)).toBeInTheDocument();
    unmount();

    const forgot = render(wrapWithProviders(<ForgotPasswordForm />));
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'alex@dcam.io' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send Reset Instructions' }));
    expect(await screen.findByText('Request submitted')).toBeInTheDocument();
    forgot.unmount();

    render(wrapWithProviders(<ResetPasswordForm />));
    expect((screen.getByLabelText(/Reset Token/i) as HTMLInputElement).value).toBe(
      'valid_reset_token_1234567890',
    );
  });

  it('renders AccountWorkspaceView with organization selector, sessions, and permission-aware SidebarNav', async () => {
    const tenantA = '33333333-3333-4333-8333-333333333333';
    const tenantB = '44444444-4444-4444-8444-444444444444';
    const sessionId = '55555555-5555-4555-8555-555555555555';

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            data: {
              user: {
                id: '11111111-1111-4111-8111-111111111111',
                email: 'multi@dcam.io',
                normalizedEmail: 'multi@dcam.io',
                displayName: 'Multi Org User',
                accountStatus: 'ACTIVE',
                emailVerifiedAt: new Date().toISOString(),
                isPlatformAdmin: false,
                createdAt: new Date().toISOString(),
              },
              activeTenantId: tenantA,
              activePermissions: ['racks:read'],
              memberships: [
                {
                  membershipId: '66666666-6666-4666-8666-666666666666',
                  tenantId: tenantA,
                  tenantName: 'Alpha Core',
                  tenantSlug: 'alpha-core',
                  tenantStatus: 'ACTIVE',
                  membershipStatus: 'ACTIVE',
                  joinedAt: new Date().toISOString(),
                  roles: [
                    {
                      id: '77777777-7777-4777-8777-777777777777',
                      slug: 'client_viewer',
                      name: 'Client Viewer',
                      scope: 'SYSTEM',
                    },
                  ],
                },
                {
                  membershipId: '88888888-8888-4888-8888-888888888888',
                  tenantId: tenantB,
                  tenantName: 'Beta Ops',
                  tenantSlug: 'beta-ops',
                  tenantStatus: 'ACTIVE',
                  membershipStatus: 'ACTIVE',
                  joinedAt: new Date().toISOString(),
                  roles: [
                    {
                      id: '99999999-9999-4999-8999-999999999999',
                      slug: 'organization_owner',
                      name: 'Organization Owner',
                      scope: 'SYSTEM',
                    },
                  ],
                },
              ],
              session: {
                id: sessionId,
                status: 'ACTIVE',
                activeTenantId: tenantA,
                userAgentSummary: 'Chrome Desktop',
                createdAt: new Date().toISOString(),
                lastUsedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 3600_000).toISOString(),
                isCurrent: true,
              },
            },
            meta: { requestId: 'req-me', timestamp: new Date().toISOString() },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/auth/sessions')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: sessionId,
                status: 'ACTIVE',
                activeTenantId: tenantA,
                userAgentSummary: 'Chrome Desktop',
                createdAt: new Date().toISOString(),
                lastUsedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 3600_000).toISOString(),
                isCurrent: true,
              },
            ],
            meta: { requestId: 'req-sess', timestamp: new Date().toISOString() },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/auth/tenant/switch')) {
        return new Response(
          JSON.stringify({
            data: {
              user: {
                id: '11111111-1111-4111-8111-111111111111',
                email: 'multi@dcam.io',
                normalizedEmail: 'multi@dcam.io',
                displayName: 'Multi Org User',
                accountStatus: 'ACTIVE',
                emailVerifiedAt: new Date().toISOString(),
                isPlatformAdmin: false,
                createdAt: new Date().toISOString(),
              },
              activeTenantId: tenantB,
              activePermissions: ['racks:read', 'sites:read', 'audit:read', 'roles:read'],
              memberships: [
                {
                  membershipId: '66666666-6666-4666-8666-666666666666',
                  tenantId: tenantA,
                  tenantName: 'Alpha Core',
                  tenantSlug: 'alpha-core',
                  tenantStatus: 'ACTIVE',
                  membershipStatus: 'ACTIVE',
                  joinedAt: new Date().toISOString(),
                  roles: [
                    {
                      id: '77777777-7777-4777-8777-777777777777',
                      slug: 'client_viewer',
                      name: 'Client Viewer',
                      scope: 'SYSTEM',
                    },
                  ],
                },
                {
                  membershipId: '88888888-8888-4888-8888-888888888888',
                  tenantId: tenantB,
                  tenantName: 'Beta Ops',
                  tenantSlug: 'beta-ops',
                  tenantStatus: 'ACTIVE',
                  membershipStatus: 'ACTIVE',
                  joinedAt: new Date().toISOString(),
                  roles: [
                    {
                      id: '99999999-9999-4999-8999-999999999999',
                      slug: 'organization_owner',
                      name: 'Organization Owner',
                      scope: 'SYSTEM',
                    },
                  ],
                },
              ],
              session: {
                id: sessionId,
                status: 'ACTIVE',
                activeTenantId: tenantB,
                userAgentSummary: 'Chrome Desktop',
                createdAt: new Date().toISOString(),
                lastUsedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 3600_000).toISOString(),
                isCurrent: true,
              },
            },
            meta: { requestId: 'req-sw', timestamp: new Date().toISOString() },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(wrapWithProviders(<AccountWorkspaceView />));

    expect(await screen.findByText('Account & Security Center')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha Core').length).toBeGreaterThan(0);
    expect(await screen.findByText('Chrome Desktop')).toBeInTheDocument();

    // Only racks:read is active -> Audit & Compliance should NOT be visible in SidebarNav.
    expect(screen.queryByText('Audit & Compliance')).not.toBeInTheDocument();
    expect(screen.getByText('Rack Engine & Assets')).toBeInTheDocument();

    // Switch to Beta Ops -> Audit & Compliance becomes visible!
    fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
    expect(await screen.findByText('Audit & Compliance')).toBeInTheDocument();
  });

  it('shows navigation disclaimer inside SidebarNav', () => {
    render(wrapWithProviders(<SidebarNav appName="DCAM" />));
    expect(screen.getByText('AuthN & RBAC Foundation')).toBeInTheDocument();
  });
});
