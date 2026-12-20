'use client';

import type { OrganizationRoleSummary } from '@dcam/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Lock, Plus, Shield, Trash2, Users } from 'lucide-react';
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
import { FormField } from '@/components/ui/form-field';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { ApiClientError } from '@/lib/api-client';
import { deleteOrganizationRole, fetchOrganizationRoles, iamKeys } from '../iam-api';
import { TenantAccessGate } from './TenantAccessGate';

export function RolesDirectoryView({ organizationId }: { organizationId: string }) {
  const queryClient = useQueryClient();
  const { authState, hasPermission } = useOptionalAuth();
  const orgName =
    authState?.memberships.find((m) => m.tenantId === organizationId)?.tenantName ?? 'Organization';

  const canCreate = hasPermission('roles:create');
  const canDelete = hasPermission('roles:delete');

  const [roleToDelete, setRoleToDelete] = React.useState<OrganizationRoleSummary | null>(null);
  const [migrateToRoleId, setMigrateToRoleId] = React.useState('');
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: iamKeys.roles(organizationId),
    queryFn: ({ signal }) => fetchOrganizationRoles(organizationId, signal),
    enabled: authState?.activeTenantId === organizationId && hasPermission('roles:read'),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ roleId, replacement }: { roleId: string; replacement?: string }) =>
      deleteOrganizationRole(organizationId, roleId, replacement),
    onSuccess: async (res) => {
      const deletedName = roleToDelete?.name ?? 'Custom Role';
      setRoleToDelete(null);
      setMigrateToRoleId('');
      setBannerMessage(
        res.migratedMembershipCount > 0
          ? `Deleted "${deletedName}" and migrated ${res.migratedMembershipCount} member assignment(s).`
          : `Deleted custom role "${deletedName}".`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: iamKeys.roles(organizationId) }),
        queryClient.invalidateQueries({ queryKey: ['iam', 'members', organizationId] }),
      ]);
    },
  });

  const roles = rolesQuery.data ?? [];
  const systemRoles = roles.filter((r) => r.isSystemRole);
  const customRoles = roles.filter((r) => !r.isSystemRole);
  const migrationCandidates = roles.filter(
    (r) => roleToDelete && r.id !== roleToDelete.id && r.slug !== 'organization_owner',
  );

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[
        { label: 'DCAM', href: '/' },
        { label: 'Organizations', href: '/organizations' },
        { label: orgName, href: `/organizations/${organizationId}` },
        { label: 'Roles & Access' },
      ]}
    >
      <TenantAccessGate organizationId={organizationId} requiredPermission="roles:read">
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Shield className="h-6 w-6 text-sky-500" />
                <span>Roles &amp; Access Control</span>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect built-in DCAM system role templates and manage custom roles scoped strictly
                to <span className="font-medium text-foreground">{orgName}</span>.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/organizations/${organizationId}/members`}>
                  <Users className="h-4 w-4" />
                  <span>Members</span>
                </Link>
              </Button>
              {canCreate ? (
                <Button asChild size="sm">
                  <Link href={`/organizations/${organizationId}/roles/create`}>
                    <Plus className="h-4 w-4" />
                    <span>Create Custom Role</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>

          {bannerMessage ? <NotificationBanner tone="success" title={bannerMessage} /> : null}

          {rolesQuery.isPending ? (
            <LoadingState label="Loading RBAC roles..." />
          ) : rolesQuery.error ? (
            <ErrorState
              title="Unable to load RBAC roles"
              message={
                rolesQuery.error instanceof ApiClientError
                  ? rolesQuery.error.message
                  : 'Role list request failed.'
              }
              onRetry={() => void rolesQuery.refetch()}
            />
          ) : (
            <div className="space-y-8">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold">Custom Organization Roles</h2>
                  <Badge variant="outline">{customRoles.length} custom</Badge>
                </div>

                {customRoles.length === 0 ? (
                  <Card className="border-dashed">
                    <CardContent className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                      <p className="font-medium">No custom roles created yet</p>
                      <p className="text-sm text-muted-foreground">
                        Build organization-specific roles by combining granular permissions across
                        the 25 DCAM modules.
                      </p>
                      {canCreate ? (
                        <Button asChild size="sm" className="mt-2">
                          <Link href={`/organizations/${organizationId}/roles/create`}>
                            <Plus className="h-4 w-4" />
                            <span>Create Custom Role</span>
                          </Link>
                        </Button>
                      ) : null}
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {customRoles.map((role) => (
                      <Card key={role.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <CardTitle className="text-base">{role.name}</CardTitle>
                              <CardDescription className="mt-0.5 font-mono text-xs">
                                {role.slug}
                              </CardDescription>
                            </div>
                            <Badge variant="outline">Custom</Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <p className="text-sm text-muted-foreground">{role.description}</p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <Badge variant="muted">{role.permissionKeys.length} permissions</Badge>
                            <Badge variant="muted">
                              {role.assignedMemberCount} assigned members
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/organizations/${organizationId}/roles/${role.id}`}>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Inspect / Edit</span>
                              </Link>
                            </Button>
                            {canDelete ? (
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                onClick={() => {
                                  deleteMutation.reset();
                                  setMigrateToRoleId('');
                                  setRoleToDelete(role);
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </Button>
                            ) : null}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-semibold">Built-In System Role Templates</h2>
                    <p className="text-xs text-muted-foreground">
                      Platform-maintained immutable baseline roles protected against deletion or
                      modification
                    </p>
                  </div>
                  <Badge variant="healthy">{systemRoles.length} templates</Badge>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {systemRoles.map((role) => (
                    <Card key={role.id} className="bg-card/80">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <CardTitle className="text-base">{role.name}</CardTitle>
                          <Badge variant="muted" className="gap-1">
                            <Lock className="h-3 w-3" />
                            <span>System</span>
                          </Badge>
                        </div>
                        <CardDescription className="font-mono text-xs">{role.slug}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <p className="text-xs text-muted-foreground">{role.description}</p>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            {role.permissionKeys.length} perms • {role.assignedMemberCount} members
                          </span>
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/organizations/${organizationId}/roles/${role.id}`}>
                              View Permissions
                            </Link>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>

        <Dialog
          open={roleToDelete !== null}
          onOpenChange={(open) => {
            if (!open) setRoleToDelete(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete Custom Role</DialogTitle>
              <DialogDescription>
                {roleToDelete && roleToDelete.assignedMemberCount > 0
                  ? `"${roleToDelete.name}" is currently assigned to ${roleToDelete.assignedMemberCount} member(s). Select a replacement role to migrate affected members atomically before deletion.`
                  : `Permanently delete custom role "${roleToDelete?.name ?? ''}"?`}
              </DialogDescription>
            </DialogHeader>

            {deleteMutation.error ? (
              <NotificationBanner
                tone="error"
                title="Role deletion failed"
                description={
                  deleteMutation.error instanceof ApiClientError
                    ? deleteMutation.error.message
                    : 'Unable to delete role.'
                }
              />
            ) : null}

            {roleToDelete && roleToDelete.assignedMemberCount > 0 ? (
              <div className="mt-2">
                <FormField id="migrate-role-select" label="Migrate Assigned Members To" required>
                  <select
                    id="migrate-role-select"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                    value={migrateToRoleId}
                    onChange={(e) => setMigrateToRoleId(e.target.value)}
                  >
                    <option value="">Select replacement role...</option>
                    {migrationCandidates.map((cand) => (
                      <option key={cand.id} value={cand.id}>
                        {cand.name} ({cand.isSystemRole ? 'System' : 'Custom'})
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
            ) : null}

            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRoleToDelete(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={
                  deleteMutation.isPending ||
                  Boolean(roleToDelete && roleToDelete.assignedMemberCount > 0 && !migrateToRoleId)
                }
                onClick={() => {
                  if (!roleToDelete) return;
                  deleteMutation.mutate({
                    roleId: roleToDelete.id,
                    replacement: roleToDelete.assignedMemberCount > 0 ? migrateToRoleId : undefined,
                  });
                }}
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </TenantAccessGate>
    </AppShell>
  );
}
