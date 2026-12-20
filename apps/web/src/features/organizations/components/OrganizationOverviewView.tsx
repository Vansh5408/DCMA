'use client';

import { ORGANIZATION_TYPE_LABELS } from '@dcam/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  Building2,
  Calendar,
  Globe2,
  Mail,
  MapPin,
  Phone,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { authKeys } from '@/features/auth/auth-api';
import { ApiClientError } from '@/lib/api-client';
import {
  fetchOrganizationDetail,
  organizationKeys,
  switchActiveOrganization,
} from '../organizations-api';

export function OrganizationOverviewView({ organizationId }: { organizationId: string }) {
  const queryClient = useQueryClient();
  const { status: authStatus, authState, setAuthenticatedState, hasPermission } = useOptionalAuth();

  const matchingMembership =
    authState?.memberships.find((m) => m.tenantId === organizationId) ?? null;
  const isActiveTenant = authState?.activeTenantId === organizationId;

  const detailQuery = useQuery({
    queryKey: organizationKeys.detail(organizationId),
    queryFn: ({ signal }) => fetchOrganizationDetail(organizationId, signal),
    enabled: authStatus === 'authenticated' && isActiveTenant,
  });

  const switchMutation = useMutation({
    mutationFn: () => switchActiveOrganization(organizationId),
    onSuccess: async (nextState) => {
      setAuthenticatedState(nextState);
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
    },
  });

  const canManageOrg =
    detailQuery.data?.callerMembership.permissions.some(
      (p) => p === 'organization:update' || p === 'organization:settings:manage',
    ) ??
    (hasPermission('organization:update') || hasPermission('organization:settings:manage'));

  const canReadMembers =
    detailQuery.data?.callerMembership.permissions.includes('users:read') ??
    hasPermission('users:read');
  const canReadRoles =
    detailQuery.data?.callerMembership.permissions.includes('roles:read') ??
    hasPermission('roles:read');

  const pageTitle = detailQuery.data?.name ?? matchingMembership?.tenantName ?? 'Organization';

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: pageTitle },
      ]}
    >
      {authStatus === 'loading' ? (
        <LoadingState label="Verifying authenticated session..." />
      ) : authStatus !== 'authenticated' || !authState ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-500" />
              <span>Authentication Required</span>
            </CardTitle>
            <CardDescription>Sign in to inspect organization details.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
          </CardContent>
        </Card>
      ) : !isActiveTenant ? (
        <Card className="mx-auto max-w-xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-sky-500" />
              <span>Switch Active Organization Context</span>
            </CardTitle>
            <CardDescription>
              DCAM enforces backend tenant isolation on every request. Activate this organization in
              your server session to view its profile and settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {switchMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Unable to switch context"
                description={
                  switchMutation.error instanceof ApiClientError
                    ? switchMutation.error.message
                    : 'Organization context switch failed.'
                }
              />
            ) : null}

            {matchingMembership ? (
              <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                <p className="font-medium">{matchingMembership.tenantName}</p>
                <p className="text-xs text-muted-foreground">
                  Status: {matchingMembership.tenantStatus} • Membership:{' '}
                  {matchingMembership.membershipStatus}
                </p>
              </div>
            ) : (
              <NotificationBanner
                tone="warning"
                title="Organization not in active membership list"
                description="Your account does not show an accessible active membership for this organization identifier."
              />
            )}

            <div className="flex flex-wrap gap-2">
              {matchingMembership &&
              matchingMembership.membershipStatus === 'ACTIVE' &&
              matchingMembership.tenantStatus === 'ACTIVE' ? (
                <Button disabled={switchMutation.isPending} onClick={() => switchMutation.mutate()}>
                  <span>
                    {switchMutation.isPending
                      ? 'Switching Session Context...'
                      : 'Switch to This Organization'}
                  </span>
                </Button>
              ) : null}
              <Button asChild variant="outline">
                <Link href="/organizations">Back to Organizations</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : detailQuery.isPending ? (
        <LoadingState label="Loading organization overview..." />
      ) : detailQuery.error || !detailQuery.data ? (
        <ErrorState
          title="Unable to load organization overview"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : 'Organization access was denied or unavailable.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {detailQuery.data.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={detailQuery.data.logoUrl}
                  alt={`${detailQuery.data.name} logo`}
                  className="h-12 w-12 rounded-lg border border-border object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-900 text-sm font-semibold text-sky-300">
                  {detailQuery.data.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight">{detailQuery.data.name}</h1>
                  <Badge variant={detailQuery.data.status === 'ACTIVE' ? 'healthy' : 'warning'}>
                    {detailQuery.data.status}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {ORGANIZATION_TYPE_LABELS[detailQuery.data.organizationType]} •{' '}
                  <span className="font-mono">{detailQuery.data.slug}</span>
                  {detailQuery.data.organizationCode
                    ? ` • Code: ${detailQuery.data.organizationCode}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {canReadMembers ? (
                <Button asChild variant="outline">
                  <Link href={`/organizations/${detailQuery.data.id}/members`}>
                    <Users className="h-4 w-4" />
                    <span>Members &amp; Invitations</span>
                  </Link>
                </Button>
              ) : null}
              {canReadRoles ? (
                <Button asChild variant="outline">
                  <Link href={`/organizations/${detailQuery.data.id}/roles`}>
                    <Shield className="h-4 w-4" />
                    <span>Roles &amp; Access</span>
                  </Link>
                </Button>
              ) : null}
              {canManageOrg ? (
                <Button asChild variant="outline">
                  <Link href={`/organizations/${detailQuery.data.id}/settings`}>
                    <Settings className="h-4 w-4" />
                    <span>Organization Settings</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>

          {detailQuery.data.description ? (
            <p className="text-sm text-muted-foreground">{detailQuery.data.description}</p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-sky-500" />
                  <span>Registered Business Profile</span>
                </CardTitle>
                <CardDescription>Verified organization identity and contact record</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Legal Name</span>
                  <span className="font-medium">
                    {detailQuery.data.legalName ?? 'Not specified'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Organization Code</span>
                  <span className="font-mono text-xs">
                    {detailQuery.data.organizationCode ?? 'Not assigned'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Mail className="h-3.5 w-3.5" /> Primary Email
                  </span>
                  <span>{detailQuery.data.primaryEmail ?? 'Not configured'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5" /> Contact Phone
                  </span>
                  <span>{detailQuery.data.contactPhone ?? 'Not configured'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Globe2 className="h-3.5 w-3.5" /> Website
                  </span>
                  <span className="truncate">{detailQuery.data.website ?? 'Not configured'}</span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" /> Address
                  </span>
                  <span className="text-right">
                    {[
                      detailQuery.data.businessAddress,
                      detailQuery.data.city,
                      detailQuery.data.state,
                      detailQuery.data.postalCode,
                      detailQuery.data.country,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Not configured'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  <span>Membership, Roles &amp; Regional Defaults</span>
                </CardTitle>
                <CardDescription>
                  Server-verified tenant access &amp; operational preferences
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Membership Status</span>
                  <Badge variant="healthy">
                    {detailQuery.data.callerMembership.membershipStatus}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Assigned Roles</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {detailQuery.data.callerMembership.roles.map((role) => (
                      <Badge key={role.id} variant="outline">
                        {role.name}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Granted Permissions</span>
                  <span className="font-mono text-xs">
                    {detailQuery.data.callerMembership.permissions.length} capabilities
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5" /> Created On
                  </span>
                  <span>{new Date(detailQuery.data.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Timezone / Locale</span>
                  <span className="font-mono text-xs">
                    {detailQuery.data.settings.timezone} • {detailQuery.data.settings.defaultLocale}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Currency / Units</span>
                  <span className="font-mono text-xs">
                    {detailQuery.data.settings.defaultCurrency} •{' '}
                    {detailQuery.data.settings.powerUnit} / °
                    {detailQuery.data.settings.temperatureUnit}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          <NotificationBanner
            tone="info"
            title="Infrastructure telemetry modules pending"
            description="Data Center Sites, Racks, Power, and Asset counts are intentionally unpopulated until their dedicated DCAM modules are enabled. No simulated metrics are shown."
          />
        </div>
      )}
    </AppShell>
  );
}
