'use client';

import {
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  PASSWORD_MIN_LENGTH,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, KeyRound, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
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
import { webEnv } from '@/config/env';
import { ApiClientError } from '@/lib/api-client';
import { useOptionalAuth } from '../AuthProvider';
import {
  authKeys,
  changePassword,
  fetchActiveSessions,
  logoutAllDevices,
  revokeSessionById,
  switchTenant,
} from '../auth-api';

export function AccountWorkspaceView() {
  const queryClient = useQueryClient();
  const { status, authState, setAuthenticatedState, signOut } = useOptionalAuth();

  const sessionsQuery = useQuery({
    queryKey: authKeys.sessions(authState?.user.id ?? null),
    queryFn: ({ signal }) => fetchActiveSessions(signal),
    enabled: status === 'authenticated' && Boolean(authState),
  });

  const switchTenantMutation = useMutation({
    mutationFn: (tenantId: string) => switchTenant({ tenantId }),
    onSuccess: async (nextState) => {
      setAuthenticatedState(nextState);
      await queryClient.invalidateQueries({ queryKey: authKeys.sessions(nextState.user.id) });
    },
  });

  const revokeSessionMutation = useMutation({
    mutationFn: revokeSessionById,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: logoutAllDevices,
    onSuccess: () => {
      void signOut();
    },
  });

  const passwordForm = useForm<ChangePasswordRequest>({
    resolver: zodResolver(ChangePasswordRequestSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const changePasswordMutation = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      passwordForm.reset();
      void signOut();
    },
  });

  const actionError =
    switchTenantMutation.error instanceof ApiClientError
      ? switchTenantMutation.error.message
      : revokeSessionMutation.error instanceof ApiClientError
        ? revokeSessionMutation.error.message
        : changePasswordMutation.error instanceof ApiClientError
          ? changePasswordMutation.error.message
          : null;

  return (
    <AppShell
      appName={webEnv.NEXT_PUBLIC_APP_NAME}
      breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Account & Security' }]}
    >
      {status === 'loading' ? (
        <Card>
          <CardHeader>
            <CardTitle>Loading Account Session</CardTitle>
            <CardDescription>
              Verifying active HTTP-only session with backend API...
            </CardDescription>
          </CardHeader>
        </Card>
      ) : status !== 'authenticated' || !authState ? (
        <Card>
          <CardHeader>
            <CardTitle>Authentication Required</CardTitle>
            <CardDescription>
              {status === 'expired'
                ? 'Your session expired or was revoked. Please sign in again.'
                : 'Sign in with a verified DCAM account to inspect your memberships and active sessions.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              Register Account
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Account & Security Center</h1>
              <p className="text-sm text-muted-foreground">
                Manage organization context, active sessions, and credentials. Backend RBAC
                permissions are always enforced server-side.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void signOut()}>
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={logoutAllMutation.isPending}
                onClick={() => logoutAllMutation.mutate()}
              >
                <span>{logoutAllMutation.isPending ? 'Revoking...' : 'Logout All Devices'}</span>
              </Button>
            </div>
          </div>

          {actionError ? (
            <NotificationBanner
              tone="error"
              title="Security operation failed"
              description={actionError}
            />
          ) : null}

          {changePasswordMutation.isSuccess ? (
            <NotificationBanner
              tone="success"
              title="Password changed"
              description={changePasswordMutation.data.message}
            />
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Identity Profile</span>
                </CardTitle>
                <CardDescription>Global DCAM identity decoupled from tenant roles</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Display Name</span>
                  <span className="font-medium">{authState.user.displayName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-mono text-xs">{authState.user.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Account Status</span>
                  <Badge
                    variant={authState.user.accountStatus === 'ACTIVE' ? 'healthy' : 'warning'}
                  >
                    {authState.user.accountStatus}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Email Verified</span>
                  <Badge variant={authState.user.emailVerifiedAt ? 'healthy' : 'muted'}>
                    {authState.user.emailVerifiedAt ? 'Verified' : 'Unverified'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Platform Admin</span>
                  <Badge variant="outline">
                    {authState.user.isPlatformAdmin ? 'Platform Super-Admin' : 'Standard User'}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  <span>Organization Selector</span>
                </CardTitle>
                <CardDescription>
                  Select an authorized organization; server verifies active TenantMembership before
                  switching
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {authState.memberships.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    You do not belong to any organization yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {authState.memberships.map((membership) => {
                      const isActive = authState.activeTenantId === membership.tenantId;
                      const isSelectable =
                        membership.membershipStatus === 'ACTIVE' &&
                        membership.tenantStatus === 'ACTIVE';
                      return (
                        <div
                          key={membership.membershipId}
                          className="flex items-center justify-between rounded-md border border-border p-3 text-sm"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{membership.tenantName}</span>
                              <Badge variant={isActive ? 'healthy' : 'muted'}>
                                {isActive ? 'Active Context' : membership.membershipStatus}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Roles:{' '}
                              {membership.roles.length > 0
                                ? membership.roles.map((r) => r.name).join(', ')
                                : 'No roles assigned'}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant={isActive ? 'outline' : 'default'}
                            disabled={isActive || !isSelectable || switchTenantMutation.isPending}
                            onClick={() => switchTenantMutation.mutate(membership.tenantId)}
                          >
                            {isActive ? 'Selected' : 'Switch'}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="border-t border-border pt-3">
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                    Active Tenant Permissions ({authState.activePermissions.length})
                  </p>
                  {authState.activePermissions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No active tenant permissions evaluated.
                    </p>
                  ) : (
                    <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                      {authState.activePermissions.map((perm) => (
                        <Badge key={perm} variant="outline" className="font-mono text-[10px]">
                          {perm}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Active Authenticated Sessions</CardTitle>
                <CardDescription>
                  Sessions scoped strictly to your identity. Revoking a session invalidates its
                  refresh token family immediately.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {sessionsQuery.isPending ? (
                  <p className="text-sm text-muted-foreground">Loading active sessions...</p>
                ) : sessionsQuery.error ? (
                  <NotificationBanner
                    tone="error"
                    title="Unable to load sessions"
                    description={
                      sessionsQuery.error instanceof Error
                        ? sessionsQuery.error.message
                        : 'Session query failed.'
                    }
                  />
                ) : !sessionsQuery.data || sessionsQuery.data.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No active sessions found.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Device / Client</TableHead>
                        <TableHead>Last Active</TableHead>
                        <TableHead>Expires</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sessionsQuery.data.map((session) => (
                        <TableRow key={session.id}>
                          <TableCell className="text-xs">
                            <div className="flex items-center gap-2">
                              <span className="max-w-[220px] truncate font-medium">
                                {session.userAgentSummary ?? 'API / Unknown client'}
                              </span>
                              {session.isCurrent ? <Badge variant="healthy">Current</Badge> : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(session.lastUsedAt).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(session.expiresAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Revoke session ${session.id}`}
                              disabled={revokeSessionMutation.isPending}
                              onClick={() => revokeSessionMutation.mutate(session.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Revoke</span>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4" />
                  <span>Change Password</span>
                </CardTitle>
                <CardDescription>
                  Updating your password revokes all active sessions across devices.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={passwordForm.handleSubmit((values) =>
                    changePasswordMutation.mutate(values),
                  )}
                  className="space-y-3"
                  noValidate
                >
                  <FormField
                    id="current-password"
                    label="Current Password"
                    error={passwordForm.formState.errors.currentPassword?.message}
                    required
                  >
                    <Input
                      id="current-password"
                      type="password"
                      autoComplete="current-password"
                      {...passwordForm.register('currentPassword')}
                    />
                  </FormField>

                  <FormField
                    id="new-password"
                    label="New Password"
                    hint={`At least ${PASSWORD_MIN_LENGTH} characters with upper, lower, digit, and symbol.`}
                    error={passwordForm.formState.errors.newPassword?.message}
                    required
                  >
                    <Input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      {...passwordForm.register('newPassword')}
                    />
                  </FormField>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={changePasswordMutation.isPending}
                  >
                    {changePasswordMutation.isPending ? 'Updating...' : 'Update Password'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
