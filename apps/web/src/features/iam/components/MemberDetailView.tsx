'use client';

import {
  type OrganizationAuditEventItem,
  type OrganizationMemberDetail,
  type OrganizationRoleSummary,
  SYSTEM_ROLE_SLUGS,
  type SiteSummary,
  type UpdateMemberStatusRequest,
  UpdateMemberStatusRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  History,
  KeyRound,
  MapPin,
  ShieldAlert,
  UserCheck,
  UserX,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useForm } from 'react-hook-form';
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
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import {
  facilityKeys,
  fetchMembershipSiteAssignments,
  fetchSites,
  setMembershipSiteAssignments,
} from '@/features/facilities/facilities-api';
import { ApiClientError } from '@/lib/api-client';
import {
  assignMemberRoles,
  fetchOrganizationMemberAudit,
  fetchOrganizationMemberDetail,
  fetchOrganizationPermissions,
  fetchOrganizationRoles,
  iamKeys,
  updateMemberStatus,
} from '../iam-api';
import {
  canCallerDelegateRole,
  formatShortTimestamp,
  getMemberInitials,
  getMembershipBadgeVariant,
} from '../iam-ui.helpers';
import { TenantAccessGate } from './TenantAccessGate';

function MemberRoleAssignmentEditor({
  organizationId,
  member,
  roles,
  delegablePermissions,
  callerIsOwner,
  isSelf,
  onSuccessMessage,
}: {
  organizationId: string;
  member: OrganizationMemberDetail;
  roles: OrganizationRoleSummary[];
  delegablePermissions: ReadonlySet<string>;
  callerIsOwner: boolean;
  isSelf: boolean;
  onSuccessMessage: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [selectedRoleIds, setSelectedRoleIds] = React.useState<string[]>(() =>
    member.roles.map((r) => r.id),
  );

  const assignMutation = useMutation({
    mutationFn: (roleIds: string[]) =>
      assignMemberRoles(organizationId, member.membershipId, { roleIds }),
    onSuccess: async () => {
      onSuccessMessage(`Updated role assignments for ${member.displayName}.`);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: iamKeys.memberDetail(organizationId, member.membershipId),
        }),
        queryClient.invalidateQueries({ queryKey: ['iam', 'members', organizationId] }),
        queryClient.invalidateQueries({ queryKey: iamKeys.roles(organizationId) }),
        queryClient.invalidateQueries({
          queryKey: ['iam', 'member-audit', organizationId, member.membershipId],
        }),
      ]);
    },
  });

  const isTargetRevoked = member.membershipStatus === 'REVOKED';
  const lockedByOwnerPolicy = isSelf || isTargetRevoked || (member.isOwner && !callerIsOwner);

  const toggleRole = (role: OrganizationRoleSummary) => {
    if (lockedByOwnerPolicy) return;
    if (
      role.slug !== SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER &&
      !canCallerDelegateRole(role, delegablePermissions, callerIsOwner)
    ) {
      return;
    }
    if (role.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER && !member.isOwner) {
      return;
    }
    setSelectedRoleIds((prev) =>
      prev.includes(role.id) ? prev.filter((id) => id !== role.id) : [...prev, role.id],
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-sky-500" />
          <span>Assigned Organization Roles</span>
        </CardTitle>
        <CardDescription>
          Tenant-scoped role bindings evaluated live by backend RBAC guards
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isSelf ? (
          <NotificationBanner
            tone="info"
            title="Self-role editing disabled"
            description="To prevent accidental privilege elevation or lockout, ask another authorized administrator to change your roles."
          />
        ) : member.isOwner && !callerIsOwner ? (
          <NotificationBanner
            tone="warning"
            title="Organization Owner protection"
            description="Only an active Organization Owner can adjust roles attached to another owner."
          />
        ) : isTargetRevoked ? (
          <NotificationBanner
            tone="warning"
            title="Revoked membership"
            description="Reactivate this membership before changing assigned roles."
          />
        ) : null}

        {assignMutation.error ? (
          <NotificationBanner
            tone="error"
            title="Unable to update member roles"
            description={
              assignMutation.error instanceof ApiClientError
                ? assignMutation.error.message
                : 'Role update failed.'
            }
          />
        ) : null}

        <div className="grid gap-2.5 sm:grid-cols-2">
          {roles.map((role) => {
            const isChecked = selectedRoleIds.includes(role.id);
            const isOwnerRole = role.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER;
            const canToggle =
              !lockedByOwnerPolicy &&
              (isOwnerRole && member.isOwner && isChecked
                ? false
                : !isOwnerRole && canCallerDelegateRole(role, delegablePermissions, callerIsOwner));

            return (
              <label
                key={role.id}
                className={`flex items-start gap-2.5 rounded-md border p-3 text-sm ${
                  !canToggle
                    ? 'cursor-not-allowed border-border/60 bg-muted/30 opacity-70'
                    : isChecked
                      ? 'cursor-pointer border-sky-500/60 bg-sky-500/10'
                      : 'cursor-pointer border-border hover:bg-muted/40'
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded border-input"
                  checked={isChecked}
                  disabled={!canToggle}
                  onChange={() => toggleRole(role)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{role.name}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {role.isSystemRole ? 'System' : 'Custom'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {role.permissionKeys.length} permissions
                  </p>
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            disabled={
              lockedByOwnerPolicy || selectedRoleIds.length === 0 || assignMutation.isPending
            }
            onClick={() => assignMutation.mutate(selectedRoleIds)}
          >
            {assignMutation.isPending ? 'Saving Roles...' : 'Save Role Assignments'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function MemberSiteScopeEditor({
  member,
  sites,
  initialAssignedSiteIds,
  onSuccessMessage,
}: {
  member: OrganizationMemberDetail;
  sites: SiteSummary[];
  initialAssignedSiteIds: string[];
  onSuccessMessage: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [selectedSiteIds, setSelectedSiteIds] = React.useState<string[]>(initialAssignedSiteIds);

  const saveMutation = useMutation({
    mutationFn: (siteIds: string[]) =>
      setMembershipSiteAssignments(member.membershipId, { siteIds }),
    onSuccess: async (payload) => {
      await queryClient.invalidateQueries({ queryKey: facilityKeys.all });
      onSuccessMessage(
        payload.assignedSites.length === 0
          ? `Cleared site restrictions for ${member.displayName} (organization-wide access).`
          : `Updated site scope for ${member.displayName} (${payload.assignedSites.length} site${payload.assignedSites.length === 1 ? '' : 's'}).`,
      );
    },
  });

  const toggleSite = (siteId: string) => {
    setSelectedSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((id) => id !== siteId) : [...prev, siteId],
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MapPin className="h-4 w-4 text-sky-500" />
          <span>Data Center Site Access Scope</span>
        </CardTitle>
        <CardDescription>
          Leave all sites unchecked for organization-wide facility visibility. Selecting specific
          sites restricts non-owner members exclusively to those facilities.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {member.isOwner ? (
          <NotificationBanner
            tone="info"
            title="Organization Owner unrestricted"
            description="Organization Owners maintain organization-wide facility access and cannot be scoped to a subset of sites."
          />
        ) : null}

        {saveMutation.error ? (
          <NotificationBanner
            tone="error"
            title="Unable to update site assignments"
            description={
              saveMutation.error instanceof ApiClientError
                ? saveMutation.error.message
                : 'Site scope update failed.'
            }
          />
        ) : null}

        {sites.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No data center sites registered yet in this organization.
          </p>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {sites.map((site) => (
              <label
                key={site.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-sm hover:bg-muted/30"
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  disabled={member.isOwner}
                  checked={selectedSiteIds.includes(site.id)}
                  onChange={() => toggleSite(site.id)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{site.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{site.siteCode}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {site.city}, {site.country}
                  </p>
                </div>
              </label>
            ))}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={member.isOwner || selectedSiteIds.length === 0 || saveMutation.isPending}
            onClick={() => {
              setSelectedSiteIds([]);
              saveMutation.mutate([]);
            }}
          >
            Clear Restrictions (All Sites)
          </Button>
          <Button
            type="button"
            disabled={member.isOwner || sites.length === 0 || saveMutation.isPending}
            onClick={() => saveMutation.mutate(selectedSiteIds)}
          >
            {saveMutation.isPending ? 'Saving Scope...' : 'Save Site Scope'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function MemberDetailView({
  organizationId,
  membershipId,
}: {
  organizationId: string;
  membershipId: string;
}) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const orgName =
    authState?.memberships.find((m) => m.tenantId === organizationId)?.tenantName ?? 'Organization';

  const canAssignRoles = hasPermission('roles:assign');
  const canReadRoles = hasPermission('roles:read');
  const canManageStatus = hasPermission('users:disable');
  const canReadAudit = hasPermission('audit:read');
  const canReadSites = hasPermission('sites:read');

  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);
  const [lifecycleTarget, setLifecycleTarget] = React.useState<
    'ACTIVE' | 'SUSPENDED' | 'REVOKED' | null
  >(null);

  const memberQuery = useQuery({
    queryKey: iamKeys.memberDetail(organizationId, membershipId),
    queryFn: ({ signal }) => fetchOrganizationMemberDetail(organizationId, membershipId, signal),
    enabled: authState?.activeTenantId === organizationId && hasPermission('users:read'),
  });

  const rolesQuery = useQuery({
    queryKey: iamKeys.roles(organizationId),
    queryFn: ({ signal }) => fetchOrganizationRoles(organizationId, signal),
    enabled: authState?.activeTenantId === organizationId && canReadRoles,
  });

  const permsQuery = useQuery({
    queryKey: iamKeys.permissions(organizationId),
    queryFn: ({ signal }) => fetchOrganizationPermissions(organizationId, signal),
    enabled: authState?.activeTenantId === organizationId && canAssignRoles && canReadRoles,
  });

  const auditQuery = useQuery({
    queryKey: iamKeys.memberAudit(organizationId, membershipId, { page: 1, limit: 20 }),
    queryFn: ({ signal }) =>
      fetchOrganizationMemberAudit(organizationId, membershipId, { page: 1, limit: 20 }, signal),
    enabled: authState?.activeTenantId === organizationId && canReadAudit,
  });

  const sitesQuery = useQuery({
    queryKey: facilityKeys.sites({ includeArchived: false, limit: 50 }),
    queryFn: ({ signal }) => fetchSites({ includeArchived: false, limit: 50 }, signal),
    enabled: authState?.activeTenantId === organizationId && canAssignRoles && canReadSites,
  });

  const siteAssignmentsQuery = useQuery({
    queryKey: facilityKeys.membershipAssignments(membershipId),
    queryFn: ({ signal }) => fetchMembershipSiteAssignments(membershipId, signal),
    enabled: authState?.activeTenantId === organizationId && canAssignRoles && canReadSites,
  });

  const statusForm = useForm<UpdateMemberStatusRequest>({
    resolver: zodResolver(UpdateMemberStatusRequestSchema),
    defaultValues: {
      status: 'SUSPENDED',
      reason: '',
    },
  });

  const statusMutation = useMutation({
    mutationFn: (payload: UpdateMemberStatusRequest) =>
      updateMemberStatus(organizationId, membershipId, payload),
    onSuccess: async (updated) => {
      setLifecycleTarget(null);
      statusForm.reset({ status: 'SUSPENDED', reason: '' });
      setBannerMessage(
        `Updated membership status for ${updated.displayName} to ${updated.membershipStatus}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: iamKeys.memberDetail(organizationId, membershipId),
        }),
        queryClient.invalidateQueries({ queryKey: ['iam', 'members', organizationId] }),
        queryClient.invalidateQueries({
          queryKey: ['iam', 'member-audit', organizationId, membershipId],
        }),
      ]);
    },
  });

  const openLifecycleDialog = (target: 'ACTIVE' | 'SUSPENDED' | 'REVOKED') => {
    statusMutation.reset();
    statusForm.reset({ status: target, reason: '' });
    setLifecycleTarget(target);
  };

  const detail = memberQuery.data;
  const isSelf = Boolean(detail && authState?.user.id === detail.userId);
  const delegableSet = React.useMemo(
    () => new Set(permsQuery.data?.delegablePermissionKeys ?? []),
    [permsQuery.data?.delegablePermissionKeys],
  );
  const callerIsOwner = Boolean(permsQuery.data?.callerIsOwner);
  const roleSignature = detail
    ? detail.roles
        .map((r) => r.id)
        .sort()
        .join(',')
    : 'empty';
  const siteScopeSignature = siteAssignmentsQuery.data
    ? siteAssignmentsQuery.data.assignedSites
        .map((s) => s.id)
        .sort()
        .join(',')
    : 'unrestricted';

  const auditItems: readonly OrganizationAuditEventItem[] =
    auditQuery.data?.items ?? detail?.recentActivity ?? [];

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: orgName, href: `/organizations/${organizationId}` },
        { label: 'Members', href: `/organizations/${organizationId}/members` },
        { label: detail?.displayName ?? 'Member Detail' },
      ]}
    >
      <TenantAccessGate organizationId={organizationId} requiredPermission="users:read">
        {memberQuery.isPending ? (
          <LoadingState label="Loading member access profile..." />
        ) : memberQuery.error || !detail ? (
          <ErrorState
            title="Unable to load member details"
            message={
              memberQuery.error instanceof ApiClientError
                ? memberQuery.error.message
                : 'Organization member record could not be loaded.'
            }
            onRetry={() => void memberQuery.refetch()}
          />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-sky-300">
                  {getMemberInitials(detail.displayName)}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-semibold tracking-tight">{detail.displayName}</h1>
                    <Badge variant={getMembershipBadgeVariant(detail.membershipStatus)}>
                      {detail.membershipStatus}
                    </Badge>
                    {detail.isOwner ? (
                      <Badge variant="healthy" className="gap-1">
                        <Crown className="h-3 w-3" />
                        <span>Organization Owner</span>
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {detail.email} • User account: {detail.userStatus} •{' '}
                    {detail.emailVerifiedAt ? 'Email Verified' : 'Email Unverified'}
                  </p>
                </div>
              </div>

              <Button asChild variant="outline" size="sm">
                <Link href={`/organizations/${organizationId}/members`}>
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Members</span>
                </Link>
              </Button>
            </div>

            {bannerMessage ? <NotificationBanner tone="success" title={bannerMessage} /> : null}

            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Joined Organization</CardDescription>
                  <CardTitle className="text-base">
                    {formatShortTimestamp(detail.joinedAt)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Last Tenant Session Activity</CardDescription>
                  <CardTitle className="text-base">
                    {formatShortTimestamp(detail.lastActivityAt)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Effective Permissions</CardDescription>
                  <CardTitle className="text-base font-mono">
                    {detail.effectivePermissions.length} capabilities
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>

            {canAssignRoles && rolesQuery.data ? (
              <MemberRoleAssignmentEditor
                key={`${detail.membershipId}:${roleSignature}`}
                organizationId={organizationId}
                member={detail}
                roles={rolesQuery.data}
                delegablePermissions={delegableSet}
                callerIsOwner={callerIsOwner}
                isSelf={isSelf}
                onSuccessMessage={setBannerMessage}
              />
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Assigned Organization Roles</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {detail.roles.map((role) => (
                    <Badge key={role.id} variant="outline">
                      {role.name}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            )}

            {canAssignRoles && canReadSites && sitesQuery.data && siteAssignmentsQuery.data ? (
              <MemberSiteScopeEditor
                key={`${detail.membershipId}:${siteScopeSignature}`}
                member={detail}
                sites={sitesQuery.data.items}
                initialAssignedSiteIds={siteAssignmentsQuery.data.assignedSites.map((s) => s.id)}
                onSuccessMessage={setBannerMessage}
              />
            ) : null}

            {canManageStatus ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-amber-500" />
                    <span>Membership Lifecycle Controls</span>
                  </CardTitle>
                  <CardDescription>
                    Suspend, reactivate, or revoke organization access. Historical records remain
                    preserved and active sessions for this organization are cleared immediately.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {detail.isOwner ? (
                    <NotificationBanner
                      tone="warning"
                      title="Last-owner protection enforced"
                      description="If this member is the last active Organization Owner, suspension or revocation is blocked until ownership is transferred."
                    />
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {detail.membershipStatus === 'ACTIVE' ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSelf}
                        onClick={() => openLifecycleDialog('SUSPENDED')}
                      >
                        <UserX className="h-4 w-4" />
                        <span>Suspend Membership</span>
                      </Button>
                    ) : null}
                    {detail.membershipStatus === 'SUSPENDED' ||
                    detail.membershipStatus === 'REVOKED' ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSelf}
                        onClick={() => openLifecycleDialog('ACTIVE')}
                      >
                        <UserCheck className="h-4 w-4" />
                        <span>Reactivate Membership</span>
                      </Button>
                    ) : null}
                    {detail.membershipStatus !== 'REVOKED' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={isSelf}
                        onClick={() => openLifecycleDialog('REVOKED')}
                      >
                        <UserX className="h-4 w-4" />
                        <span>Revoke Membership</span>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>Effective Permissions Summary</span>
                </CardTitle>
                <CardDescription>
                  Union of permissions granted by assigned tenant roles
                </CardDescription>
              </CardHeader>
              <CardContent>
                {detail.effectivePermissions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No permissions granted.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {detail.effectivePermissions.map((perm) => (
                      <Badge key={perm} variant="muted" className="font-mono text-[11px]">
                        {perm}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-sky-500" />
                  <span>Access &amp; Role Change History</span>
                </CardTitle>
                <CardDescription>
                  Immutable append-only organization audit log events referencing this membership
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!canReadAudit ? (
                  <p className="text-sm text-muted-foreground">
                    Hold <code className="font-mono text-xs">audit:read</code> permission to inspect
                    detailed access history records.
                  </p>
                ) : auditItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No recorded audit events for this membership yet.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {auditItems.map((evt) => (
                      <div
                        key={evt.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold">{evt.eventCategory}</span>
                            <Badge variant={evt.outcome === 'ALLOWED' ? 'healthy' : 'warning'}>
                              {evt.outcome}
                            </Badge>
                            <span className="text-muted-foreground">{evt.reasonCode}</span>
                          </div>
                          <p className="mt-0.5 text-muted-foreground">
                            Actor: {evt.actorDisplayName ?? 'System'} • Correlation:{' '}
                            <span className="font-mono">{evt.correlationId}</span>
                          </p>
                        </div>
                        <span className="text-muted-foreground">
                          {formatShortTimestamp(evt.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <Dialog
          open={lifecycleTarget !== null}
          onOpenChange={(open) => {
            if (!open) setLifecycleTarget(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Membership Status Transition</DialogTitle>
              <DialogDescription>
                Transitioning membership status to{' '}
                <strong className="font-mono">{lifecycleTarget}</strong> requires an audit reason.
              </DialogDescription>
            </DialogHeader>

            {statusMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Status transition rejected"
                description={
                  statusMutation.error instanceof ApiClientError
                    ? statusMutation.error.message
                    : 'Unable to update membership status.'
                }
              />
            ) : null}

            <form
              className="mt-3 space-y-4"
              onSubmit={statusForm.handleSubmit((values) => statusMutation.mutate(values))}
            >
              <FormField
                id="lifecycle-reason"
                label="Audit Reason"
                required
                error={statusForm.formState.errors.reason?.message}
              >
                <Input
                  id="lifecycle-reason"
                  placeholder="Document business justification (min 5 characters)..."
                  {...statusForm.register('reason')}
                />
              </FormField>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setLifecycleTarget(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={lifecycleTarget === 'ACTIVE' ? 'default' : 'destructive'}
                  disabled={statusMutation.isPending}
                >
                  {statusMutation.isPending ? 'Updating...' : `Confirm ${lifecycleTarget ?? ''}`}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </TenantAccessGate>
    </AppShell>
  );
}
