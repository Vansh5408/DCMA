'use client';

import {
  type AcceptOrganizationInvitationPayload,
  type AcceptOrganizationInvitationRequest,
  AcceptOrganizationInvitationRequestSchema,
} from '@dcam/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, MailCheck, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/feedback-states';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { authKeys } from '@/features/auth/auth-api';
import {
  organizationKeys,
  switchActiveOrganization,
} from '@/features/organizations/organizations-api';
import { ApiClientError } from '@/lib/api-client';
import { acceptOrganizationInvitation, fetchMyPendingInvitations, iamKeys } from '../iam-api';
import { formatShortTimestamp } from '../iam-ui.helpers';

export function AcceptInvitationView() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token')?.trim() ?? '';

  const { status: authStatus, authState, setAuthenticatedState } = useOptionalAuth();
  const [acceptedResult, setAcceptedResult] =
    React.useState<AcceptOrganizationInvitationPayload | null>(null);

  const pendingMineQuery = useQuery({
    queryKey: iamKeys.pendingMine(),
    queryFn: ({ signal }) => fetchMyPendingInvitations(signal),
    enabled: authStatus === 'authenticated',
  });

  const form = useForm<AcceptOrganizationInvitationRequest>({
    resolver: zodResolver(AcceptOrganizationInvitationRequestSchema),
    defaultValues: {
      token: initialToken,
    },
  });

  const acceptMutation = useMutation({
    mutationFn: (payload: AcceptOrganizationInvitationRequest) =>
      acceptOrganizationInvitation(payload),
    onSuccess: async (result) => {
      setAcceptedResult(result);
      form.reset({ token: '' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: authKeys.all }),
        queryClient.invalidateQueries({ queryKey: organizationKeys.all }),
        queryClient.invalidateQueries({ queryKey: iamKeys.pendingMine() }),
      ]);
    },
  });

  const switchMutation = useMutation({
    mutationFn: (tenantId: string) => switchActiveOrganization(tenantId),
    onSuccess: async (nextState) => {
      setAuthenticatedState(nextState);
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
    },
  });

  return (
    <AppShell
      appName="DCAM"
      breadcrumbs={[{ label: 'DCAM', href: '/' }, { label: 'Accept Invitation' }]}
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <MailCheck className="h-6 w-6 text-sky-500" />
            <span>Accept Organization Invitation</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Join a DCAM customer organization using your verified email address and single-use
            invitation token.
          </p>
        </div>

        {authStatus === 'loading' ? (
          <LoadingState label="Checking authentication state..." />
        ) : authStatus !== 'authenticated' || !authState ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-amber-500" />
                <span>Sign In to Accept Invitation</span>
              </CardTitle>
              <CardDescription>
                Invitations are bound strictly to your verified user identity. Sign in or register
                an account matching the invited email address before submitting your token.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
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
            {!authState.user.emailVerifiedAt ? (
              <NotificationBanner
                tone="warning"
                title="Verified email required"
                description="Your account email must be verified before accepting an organization invitation. Complete verification under Account & Security first."
              />
            ) : null}

            {acceptedResult ? (
              <Card className="border-emerald-500/40">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-5 w-5" />
                    <span>Invitation Accepted</span>
                  </CardTitle>
                  <CardDescription>{acceptedResult.message}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="text-muted-foreground">Assigned Roles:</span>
                    {acceptedResult.assignedRoles.map((role) => (
                      <Badge key={role.id} variant="outline">
                        {role.name}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={switchMutation.isPending}
                      onClick={() => switchMutation.mutate(acceptedResult.tenantId)}
                    >
                      <span>
                        {switchMutation.isPending
                          ? 'Switching Session Context...'
                          : `Activate ${acceptedResult.organizationName}`}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <Button asChild variant="outline">
                      <Link href={`/organizations/${acceptedResult.tenantId}`}>
                        Open Organization
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Enter Invitation Token</CardTitle>
                <CardDescription>
                  Signed in as <strong>{authState.user.email}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {acceptMutation.error ? (
                  <NotificationBanner
                    tone="error"
                    title="Unable to accept invitation"
                    description={
                      acceptMutation.error instanceof ApiClientError
                        ? acceptMutation.error.message
                        : 'Invitation acceptance failed.'
                    }
                  />
                ) : null}

                <form
                  className="space-y-4"
                  onSubmit={form.handleSubmit((values) => acceptMutation.mutate(values))}
                >
                  <FormField
                    id="accept-invitation-token"
                    label="Single-Use Invitation Token"
                    required
                    error={form.formState.errors.token?.message}
                  >
                    <Input
                      id="accept-invitation-token"
                      autoComplete="off"
                      placeholder="Paste invitation token..."
                      {...form.register('token')}
                    />
                  </FormField>

                  <Button
                    type="submit"
                    disabled={acceptMutation.isPending || !authState.user.emailVerifiedAt}
                  >
                    {acceptMutation.isPending ? 'Accepting...' : 'Accept Invitation'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pending Invitations For Your Email</CardTitle>
                <CardDescription>
                  Organizations that have pending invitations addressed to {authState.user.email}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {pendingMineQuery.isPending ? (
                  <p className="text-xs text-muted-foreground">Checking pending invitations...</p>
                ) : !pendingMineQuery.data || pendingMineQuery.data.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No active pending invitations match your verified email right now.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {pendingMineQuery.data.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-md border border-border bg-muted/20 p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{inv.tenantName ?? inv.tenantId}</span>
                          <Badge variant="warning">{inv.status}</Badge>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {inv.roles.map((r) => (
                            <Badge key={r.id} variant="outline" className="text-xs">
                              {r.name}
                            </Badge>
                          ))}
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Invited by {inv.invitedByDisplayName ?? 'Administrator'} • Expires{' '}
                          {formatShortTimestamp(inv.expiresAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
