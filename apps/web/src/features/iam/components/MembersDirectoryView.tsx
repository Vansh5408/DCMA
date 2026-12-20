'use client';

import type { MemberSortField } from '@dcam/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Crown,
  MailPlus,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { ApiClientError } from '@/lib/api-client';
import { fetchOrganizationMembers, fetchOrganizationRoles, iamKeys } from '../iam-api';
import {
  formatShortTimestamp,
  getMemberInitials,
  getMembershipBadgeVariant,
} from '../iam-ui.helpers';
import { InviteMemberDialog } from './InviteMemberDialog';
import { TenantAccessGate } from './TenantAccessGate';

export function MembersDirectoryView({ organizationId }: { organizationId: string }) {
  const { authState, hasPermission } = useOptionalAuth();
  const activeMembership = authState?.memberships.find((m) => m.tenantId === organizationId);
  const orgName = activeMembership?.tenantName ?? 'Organization';

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<string>('');
  const [roleIdFilter, setRoleIdFilter] = React.useState<string>('');
  const [sortBy, setSortBy] = React.useState<MemberSortField>('displayName');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('asc');
  const [page, setPage] = React.useState(1);
  const [inviteOpen, setInviteOpen] = React.useState(false);

  const canInvite = hasPermission('users:create');
  const canReadRoles = hasPermission('roles:read');

  const queryParams = React.useMemo(
    () => ({
      search: search.trim() || undefined,
      status: statusFilter
        ? (statusFilter as 'ACTIVE' | 'SUSPENDED' | 'REVOKED' | 'INVITED')
        : undefined,
      roleId: roleIdFilter || undefined,
      sortBy,
      sortOrder,
      page,
      limit: 15,
    }),
    [search, statusFilter, roleIdFilter, sortBy, sortOrder, page],
  );

  const membersQuery = useQuery({
    queryKey: iamKeys.members(organizationId, queryParams),
    queryFn: ({ signal }) => fetchOrganizationMembers(organizationId, queryParams, signal),
    enabled: authState?.activeTenantId === organizationId && hasPermission('users:read'),
  });

  const rolesQuery = useQuery({
    queryKey: iamKeys.roles(organizationId),
    queryFn: ({ signal }) => fetchOrganizationRoles(organizationId, signal),
    enabled: authState?.activeTenantId === organizationId && canReadRoles,
  });

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: orgName, href: `/organizations/${organizationId}` },
        { label: 'Members' },
      ]}
    >
      <TenantAccessGate organizationId={organizationId} requiredPermission="users:read">
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Users className="h-6 w-6 text-sky-500" />
                <span>Member Directory</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Tenant-scoped member access, assigned organization roles, and lifecycle controls for{' '}
                <span className="font-medium text-foreground">{orgName}</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/organizations/${organizationId}/members/invitations`}>
                  Invitations
                </Link>
              </Button>
              {canReadRoles ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/organizations/${organizationId}/roles`}>
                    <Shield className="h-4 w-4" />
                    <span>Roles &amp; Access</span>
                  </Link>
                </Button>
              ) : null}
              {canInvite ? (
                <Button size="sm" onClick={() => setInviteOpen(true)}>
                  <MailPlus className="h-4 w-4" />
                  <span>Invite Member</span>
                </Button>
              ) : null}
            </div>
          </div>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Directory Filters</CardTitle>
              <CardDescription>
                Filter members by name, email, role assignment, or membership lifecycle state
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Search members"
                  placeholder="Search name or email..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <select
                aria-label="Filter by membership status"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="REVOKED">REVOKED</option>
              </select>

              <select
                aria-label="Filter by organization role"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                disabled={!canReadRoles}
                value={roleIdFilter}
                onChange={(e) => {
                  setRoleIdFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Roles</option>
                {(rolesQuery.data ?? []).map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <select
                  aria-label="Sort members by"
                  className="flex h-9 flex-1 rounded-md border border-input bg-background px-3 py-1 text-sm"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as MemberSortField);
                    setPage(1);
                  }}
                >
                  <option value="displayName">Sort: Name</option>
                  <option value="email">Sort: Email</option>
                  <option value="joinedAt">Sort: Joined Date</option>
                  <option value="lastActivityAt">Sort: Last Activity</option>
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Toggle sort order"
                  onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                >
                  <ArrowDownUp className="h-4 w-4" />
                  <span className="ml-1 text-xs uppercase">{sortOrder}</span>
                </Button>
              </div>
            </CardContent>
          </Card>

          {membersQuery.isPending ? (
            <LoadingState label="Loading organization members..." />
          ) : membersQuery.error ? (
            <ErrorState
              title="Unable to load organization members"
              message={
                membersQuery.error instanceof ApiClientError
                  ? membersQuery.error.message
                  : 'Member directory request failed.'
              }
              onRetry={() => void membersQuery.refetch()}
            />
          ) : membersQuery.data.items.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <Users className="h-8 w-8 text-muted-foreground" />
                <div>
                  <p className="font-medium">No matching members found</p>
                  <p className="text-sm text-muted-foreground">
                    Adjust your search filters or invite new team members to join {orgName}.
                  </p>
                </div>
                {canInvite ? (
                  <Button size="sm" onClick={() => setInviteOpen(true)}>
                    <MailPlus className="h-4 w-4" />
                    <span>Invite Member</span>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Member</TableHead>
                        <TableHead>Roles</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Joined</TableHead>
                        <TableHead>Last Activity</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {membersQuery.data.items.map((member) => (
                        <TableRow key={member.membershipId}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-sky-300">
                                {getMemberInitials(member.displayName)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-medium">{member.displayName}</span>
                                  {member.isOwner ? (
                                    <Badge variant="healthy" className="gap-1 text-[10px]">
                                      <Crown className="h-2.5 w-2.5" />
                                      <span>Owner</span>
                                    </Badge>
                                  ) : null}
                                </div>
                                <p className="truncate text-xs text-muted-foreground">
                                  {member.email}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {member.roles.length === 0 ? (
                                <span className="text-xs text-muted-foreground">No roles</span>
                              ) : (
                                member.roles.map((role) => (
                                  <Badge key={role.id} variant="outline">
                                    {role.name}
                                  </Badge>
                                ))
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={getMembershipBadgeVariant(member.membershipStatus)}>
                              {member.membershipStatus}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatShortTimestamp(member.joinedAt)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatShortTimestamp(member.lastActivityAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button asChild variant="outline" size="sm">
                              <Link
                                href={`/organizations/${organizationId}/members/${member.membershipId}`}
                              >
                                Details
                              </Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="divide-y divide-border md:hidden">
                  {membersQuery.data.items.map((member) => (
                    <div key={member.membershipId} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-sky-300">
                            {getMemberInitials(member.displayName)}
                          </div>
                          <div>
                            <p className="text-sm font-medium">{member.displayName}</p>
                            <p className="text-xs text-muted-foreground">{member.email}</p>
                          </div>
                        </div>
                        <Badge variant={getMembershipBadgeVariant(member.membershipStatus)}>
                          {member.membershipStatus}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {member.roles.map((role) => (
                          <Badge key={role.id} variant="outline" className="text-xs">
                            {role.name}
                          </Badge>
                        ))}
                      </div>

                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Joined: {formatShortTimestamp(member.joinedAt)}</span>
                        <Button asChild variant="outline" size="sm">
                          <Link
                            href={`/organizations/${organizationId}/members/${member.membershipId}`}
                          >
                            View Member
                          </Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  <span>
                    Page {membersQuery.data.page} • Showing {membersQuery.data.items.length} of{' '}
                    {membersQuery.data.total} members
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>Previous</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!membersQuery.data.hasMore}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <InviteMemberDialog
          organizationId={organizationId}
          open={inviteOpen}
          onOpenChange={setInviteOpen}
        />
      </TenantAccessGate>
    </AppShell>
  );
}
