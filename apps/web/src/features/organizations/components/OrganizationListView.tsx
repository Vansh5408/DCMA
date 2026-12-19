'use client';

import {
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  ORGANIZATION_TYPE_LABELS,
  type OrganizationStatus,
  type OrganizationSummary,
  type OrganizationType,
} from '@dcam/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Building2, Plus, Search, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { authKeys } from '@/features/auth/auth-api';
import { ApiClientError } from '@/lib/api-client';
import {
  fetchOrganizations,
  organizationKeys,
  switchActiveOrganization,
} from '../organizations-api';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ORG';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function getStatusVariant(status: OrganizationStatus): 'healthy' | 'warning' | 'muted' {
  if (status === 'ACTIVE') return 'healthy';
  if (status === 'SUSPENDED') return 'warning';
  return 'muted';
}

export function OrganizationListView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status: authStatus, authState, setAuthenticatedState } = useOptionalAuth();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<OrganizationStatus | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = React.useState<OrganizationType | 'ALL'>('ALL');
  const [page, setPage] = React.useState(1);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const limit = 10;

  const queryParams = React.useMemo(
    () => ({
      search: search.trim() || undefined,
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      organizationType: typeFilter === 'ALL' ? undefined : typeFilter,
      page,
      limit,
    }),
    [search, statusFilter, typeFilter, page],
  );

  const listQuery = useQuery({
    queryKey: organizationKeys.list(queryParams),
    queryFn: ({ signal }) => fetchOrganizations(queryParams, signal),
    enabled: authStatus === 'authenticated',
  });

  const switchMutation = useMutation({
    mutationFn: ({ organizationId }: { organizationId: string; redirectAfter?: boolean }) =>
      switchActiveOrganization(organizationId),
    onSuccess: async (nextState, vars) => {
      setActionError(null);
      setAuthenticatedState(nextState);
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      if (vars.redirectAfter) {
        router.push(`/organizations/${vars.organizationId}`);
      }
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Unable to switch active organization.',
      );
    },
  });

  const handleOpenOrganization = (org: OrganizationSummary) => {
    if (org.status !== 'ACTIVE' || org.membershipStatus !== 'ACTIVE') {
      setActionError(
        `Cannot open "${org.name}" because organization status is ${org.status} and membership is ${org.membershipStatus}.`,
      );
      return;
    }

    if (authState?.activeTenantId === org.id) {
      router.push(`/organizations/${org.id}`);
      return;
    }

    switchMutation.mutate({ organizationId: org.id, redirectAfter: true });
  };

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Organizations' }]}
    >
      {authStatus === 'loading' ? (
        <LoadingState label="Checking authenticated session..." />
      ) : authStatus !== 'authenticated' || !authState ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-500" />
              <span>Authentication Required</span>
            </CardTitle>
            <CardDescription>
              Sign in with a verified DCAM account to view, create, or manage customer
              organizations.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/register">Create Account</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Organizations</h1>
              <p className="text-sm text-muted-foreground">
                Independent multi-tenant customer organizations accessible through your verified
                memberships.
              </p>
            </div>
            <Button asChild>
              <Link href="/organizations/new">
                <Plus className="h-4 w-4" />
                <span>New Organization</span>
              </Link>
            </Button>
          </div>

          {actionError ? (
            <NotificationBanner
              tone="error"
              title="Organization access notice"
              description={actionError}
            />
          ) : null}

          <Card>
            <CardContent className="pt-5">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    aria-label="Search organizations"
                    placeholder="Search name, slug, or org code..."
                    value={search}
                    className="pl-9"
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>

                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as OrganizationStatus | 'ALL');
                    setPage(1);
                  }}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="ALL">All Active &amp; Operational Statuses</option>
                  {ORGANIZATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by organization type"
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value as OrganizationType | 'ALL');
                    setPage(1);
                  }}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="ALL">All Organization Types</option>
                  {ORGANIZATION_TYPES.map((orgType) => (
                    <option key={orgType} value={orgType}>
                      {ORGANIZATION_TYPE_LABELS[orgType]}
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>

          {listQuery.isPending ? (
            <LoadingState label="Loading accessible organizations..." />
          ) : listQuery.error ? (
            <ErrorState
              title="Failed to load organizations"
              message={
                listQuery.error instanceof ApiClientError
                  ? listQuery.error.message
                  : 'Unable to fetch organizations from API.'
              }
              onRetry={() => void listQuery.refetch()}
            />
          ) : !listQuery.data || listQuery.data.items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Building2 className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold">No organizations found</h2>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  {search || statusFilter !== 'ALL' || typeFilter !== 'ALL'
                    ? 'No accessible organizations match your current search or filter criteria.'
                    : 'You do not belong to any organization yet. Provision a customer organization to become its initial Organization Owner.'}
                </p>
                <div className="mt-4 flex gap-2">
                  {search || statusFilter !== 'ALL' || typeFilter !== 'ALL' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearch('');
                        setStatusFilter('ALL');
                        setTypeFilter('ALL');
                        setPage(1);
                      }}
                    >
                      Clear Filters
                    </Button>
                  ) : null}
                  <Button asChild size="sm">
                    <Link href="/organizations/new">Create Organization</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                {listQuery.data.items.map((org) => {
                  const isActiveContext = authState.activeTenantId === org.id;
                  const canSwitch = org.status === 'ACTIVE' && org.membershipStatus === 'ACTIVE';

                  return (
                    <Card
                      key={org.id}
                      className={isActiveContext ? 'border-sky-500/60 shadow-sm' : undefined}
                    >
                      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                        <div className="flex items-start gap-3">
                          {org.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={org.logoUrl}
                              alt={`${org.name} logo`}
                              className="h-10 w-10 shrink-0 rounded-md border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-900 text-xs font-semibold text-sky-300">
                              {getInitials(org.name)}
                            </div>
                          )}
                          <div className="min-w-0 space-y-1">
                            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                              <span className="truncate">{org.name}</span>
                              {isActiveContext ? (
                                <Badge variant="healthy">Active Context</Badge>
                              ) : null}
                            </CardTitle>
                            <CardDescription className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-mono">{org.slug}</span>
                              {org.organizationCode ? <span>• {org.organizationCode}</span> : null}
                            </CardDescription>
                          </div>
                        </div>

                        <Badge variant={getStatusVariant(org.status)}>{org.status}</Badge>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <p className="text-muted-foreground">Type</p>
                            <p className="font-medium">
                              {ORGANIZATION_TYPE_LABELS[org.organizationType]}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Membership</p>
                            <p className="font-medium">
                              {org.membershipStatus}
                              {org.isOwner ? ' (Owner)' : ''}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Assigned Roles</p>
                            <p className="truncate font-medium">
                              {org.roles.length > 0
                                ? org.roles.map((r) => r.name).join(', ')
                                : 'No role'}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Created</p>
                            <p className="font-medium">
                              {new Date(org.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                          {!isActiveContext && canSwitch ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={switchMutation.isPending}
                              onClick={() => switchMutation.mutate({ organizationId: org.id })}
                            >
                              Set Active
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            disabled={!canSwitch || switchMutation.isPending}
                            onClick={() => handleOpenOrganization(org)}
                          >
                            <span>Open Organization</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Showing page {listQuery.data.page} ({listQuery.data.items.length} of{' '}
                  {listQuery.data.total} accessible organizations)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!listQuery.data.hasMore}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
