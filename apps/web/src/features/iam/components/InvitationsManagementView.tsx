'use client';

import { INVITATION_STATUSES, type InvitationStatus } from '@dcam/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MailCheck,
  MailPlus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, LoadingState } from '@/components/ui/feedback-states';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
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
import {
  fetchOrganizationInvitations,
  iamKeys,
  resendOrganizationInvitation,
  revokeOrganizationInvitation,
} from '../iam-api';
import { formatShortTimestamp, getInvitationBadgeVariant } from '../iam-ui.helpers';
import { InviteMemberDialog } from './InviteMemberDialog';
import { TenantAccessGate } from './TenantAccessGate';

export function InvitationsManagementView({ organizationId }: { organizationId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const orgName =
    authState?.memberships.find((m) => m.tenantId === organizationId)?.tenantName ?? 'Organization';

  const [statusFilter, setStatusFilter] = React.useState<InvitationStatus | ''>('');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = React.useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);

  const canInvite = hasPermission('users:create');
  const canRevoke = hasPermission('users:disable');

  const queryParams = React.useMemo(
    () => ({
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      page,
      limit: 15,
    }),
    [search, statusFilter, page],
  );

  const invitationsQuery = useQuery({
    queryKey: iamKeys.invitations(organizationId, queryParams),
    queryFn: ({ signal }) => fetchOrganizationInvitations(organizationId, queryParams, signal),
    enabled: authState?.activeTenantId === organizationId && hasPermission('users:read'),
  });

  const resendMutation = useMutation({
    mutationFn: (invitationId: string) =>
      resendOrganizationInvitation(organizationId, invitationId),
    onSuccess: async (updated) => {
      setBannerMessage(
        `Rotated invitation token for ${updated.normalizedEmail} (resend #${updated.resendCount}, delivery: ${updated.deliveryMode}).`,
      );
      await queryClient.invalidateQueries({ queryKey: ['iam', 'invitations', organizationId] });
      await queryClient.invalidateQueries({ queryKey: ['iam', 'org-audit', organizationId] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) =>
      revokeOrganizationInvitation(organizationId, invitationId),
    onSuccess: async (revoked) => {
      setConfirmRevokeId(null);
      setBannerMessage(`Revoked invitation for ${revoked.normalizedEmail}.`);
      await queryClient.invalidateQueries({ queryKey: ['iam', 'invitations', organizationId] });
      await queryClient.invalidateQueries({ queryKey: ['iam', 'org-audit', organizationId] });
    },
  });

  const activeError = resendMutation.error ?? revokeMutation.error;

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: orgName, href: `/organizations/${organizationId}` },
        { label: 'Members', href: `/organizations/${organizationId}/members` },
        { label: 'Invitations' },
      ]}
    >
      <TenantAccessGate organizationId={organizationId} requiredPermission="users:read">
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <MailCheck className="h-6 w-6 text-sky-500" />
                <span>Organization Invitations</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Track pending, accepted, expired, and revoked invitations for{' '}
                <span className="font-medium text-foreground">{orgName}</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/organizations/${organizationId}/members`}>
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Members</span>
                </Link>
              </Button>
              {canInvite ? (
                <Button size="sm" onClick={() => setInviteOpen(true)}>
                  <MailPlus className="h-4 w-4" />
                  <span>Invite Member</span>
                </Button>
              ) : null}
            </div>
          </div>

          {bannerMessage ? <NotificationBanner tone="success" title={bannerMessage} /> : null}

          {activeError ? (
            <NotificationBanner
              tone="error"
              title="Invitation action failed"
              description={
                activeError instanceof ApiClientError
                  ? activeError.message
                  : 'Unexpected invitation operation error.'
              }
            />
          ) : null}

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">Filter Invitations</CardTitle>
              <CardDescription>Search recipient email or inspect lifecycle tabs</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={statusFilter === '' ? 'default' : 'outline'}
                  onClick={() => {
                    setStatusFilter('');
                    setPage(1);
                  }}
                >
                  All
                </Button>
                {INVITATION_STATUSES.map((st) => (
                  <Button
                    key={st}
                    type="button"
                    size="sm"
                    variant={statusFilter === st ? 'default' : 'outline'}
                    onClick={() => {
                      setStatusFilter(st);
                      setPage(1);
                    }}
                  >
                    {st}
                  </Button>
                ))}
              </div>

              <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Search invitation email"
                  placeholder="Search recipient email..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </CardContent>
          </Card>

          {invitationsQuery.isPending ? (
            <LoadingState label="Loading organization invitations..." />
          ) : invitationsQuery.error ? (
            <ErrorState
              title="Unable to load invitations"
              message={
                invitationsQuery.error instanceof ApiClientError
                  ? invitationsQuery.error.message
                  : 'Failed to retrieve invitations.'
              }
              onRetry={() => void invitationsQuery.refetch()}
            />
          ) : invitationsQuery.data.items.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <MailCheck className="h-8 w-8 text-muted-foreground" />
                <div>
                  <p className="font-medium">No invitations match the selected filter</p>
                  <p className="text-sm text-muted-foreground">
                    Create a new invitation or switch the status filter tab.
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Recipient Email</TableHead>
                        <TableHead>Invited Roles</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Expires</TableHead>
                        <TableHead>Delivery</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invitationsQuery.data.items.map((inv) => {
                        const actionable = inv.status === 'PENDING' || inv.status === 'EXPIRED';
                        return (
                          <TableRow key={inv.id}>
                            <TableCell>
                              <p className="font-medium">{inv.normalizedEmail}</p>
                              <p className="text-xs text-muted-foreground">
                                Invited by {inv.invitedByDisplayName ?? 'Administrator'} • Resends:{' '}
                                {inv.resendCount}
                              </p>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {inv.roles.map((role) => (
                                  <Badge key={role.id} variant="outline">
                                    {role.name}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant={getInvitationBadgeVariant(inv.status)}>
                                {inv.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatShortTimestamp(inv.expiresAt)}
                            </TableCell>
                            <TableCell>
                              <Badge variant="muted" className="font-mono text-[11px]">
                                {inv.deliveryMode}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                {canInvite && actionable ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={resendMutation.isPending}
                                    onClick={() => resendMutation.mutate(inv.id)}
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    <span>Resend</span>
                                  </Button>
                                ) : null}
                                {canRevoke && actionable ? (
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={revokeMutation.isPending}
                                    onClick={() => setConfirmRevokeId(inv.id)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Revoke</span>
                                  </Button>
                                ) : null}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <div className="divide-y divide-border md:hidden">
                  {invitationsQuery.data.items.map((inv) => {
                    const actionable = inv.status === 'PENDING' || inv.status === 'EXPIRED';
                    return (
                      <div key={inv.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium">{inv.normalizedEmail}</p>
                            <p className="text-xs text-muted-foreground">
                              Expires: {formatShortTimestamp(inv.expiresAt)}
                            </p>
                          </div>
                          <Badge variant={getInvitationBadgeVariant(inv.status)}>
                            {inv.status}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {inv.roles.map((r) => (
                            <Badge key={r.id} variant="outline" className="text-xs">
                              {r.name}
                            </Badge>
                          ))}
                        </div>
                        {actionable ? (
                          <div className="flex gap-2 pt-1">
                            {canInvite ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => resendMutation.mutate(inv.id)}
                              >
                                Resend
                              </Button>
                            ) : null}
                            {canRevoke ? (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setConfirmRevokeId(inv.id)}
                              >
                                Revoke
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  <span>
                    Page {invitationsQuery.data.page} • {invitationsQuery.data.total} invitations
                  </span>
                  <div className="flex gap-2">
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
                      disabled={!invitationsQuery.data.hasMore}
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

        <Dialog
          open={confirmRevokeId !== null}
          onOpenChange={(open) => {
            if (!open) setConfirmRevokeId(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Revoke Organization Invitation</DialogTitle>
              <DialogDescription>
                Revoking immediately invalidates this invitation token so it can no longer be
                accepted.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmRevokeId(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={revokeMutation.isPending}
                onClick={() => {
                  if (confirmRevokeId) {
                    revokeMutation.mutate(confirmRevokeId);
                  }
                }}
              >
                {revokeMutation.isPending ? 'Revoking...' : 'Confirm Revoke'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </TenantAccessGate>
    </AppShell>
  );
}
