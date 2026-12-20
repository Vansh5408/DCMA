'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingState } from '@/components/ui/feedback-states';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { authKeys } from '@/features/auth/auth-api';
import {
  organizationKeys,
  switchActiveOrganization,
} from '@/features/organizations/organizations-api';
import { ApiClientError } from '@/lib/api-client';
import { iamKeys } from '../iam-api';

export interface TenantAccessGateProps {
  organizationId: string;
  requiredPermission?: string;
  children: React.ReactNode;
}

export function TenantAccessGate({
  organizationId,
  requiredPermission,
  children,
}: TenantAccessGateProps) {
  const queryClient = useQueryClient();
  const { status: authStatus, authState, setAuthenticatedState, hasPermission } = useOptionalAuth();

  const matchingMembership =
    authState?.memberships.find((m) => m.tenantId === organizationId) ?? null;
  const isActiveTenant = authState?.activeTenantId === organizationId;

  const switchMutation = useMutation({
    mutationFn: () => switchActiveOrganization(organizationId),
    onSuccess: async (nextState) => {
      setAuthenticatedState(nextState);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: authKeys.all }),
        queryClient.invalidateQueries({ queryKey: organizationKeys.all }),
        queryClient.invalidateQueries({ queryKey: iamKeys.all }),
      ]);
    },
  });

  if (authStatus === 'loading') {
    return <LoadingState label="Verifying authenticated organization session..." />;
  }

  if (authStatus !== 'authenticated' || !authState) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            <span>Authentication Required</span>
          </CardTitle>
          <CardDescription>
            Sign in with an authorized account to manage organization members and access policies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href="/login">Sign In</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!isActiveTenant) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-sky-500" />
            <span>Switch Active Organization Context</span>
          </CardTitle>
          <CardDescription>
            Activate this organization in your authenticated session before inspecting members,
            invitations, or RBAC role definitions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {switchMutation.error ? (
            <NotificationBanner
              tone="error"
              title="Unable to switch organization context"
              description={
                switchMutation.error instanceof ApiClientError
                  ? switchMutation.error.message
                  : 'Organization switch failed.'
              }
            />
          ) : null}

          {matchingMembership ? (
            <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
              <p className="font-medium">{matchingMembership.tenantName}</p>
              <p className="text-xs text-muted-foreground">
                Organization: {matchingMembership.tenantStatus} • Membership:{' '}
                {matchingMembership.membershipStatus}
              </p>
            </div>
          ) : (
            <NotificationBanner
              tone="warning"
              title="No matching membership"
              description="Your account does not hold an active membership for this organization identifier."
            />
          )}

          <div className="flex flex-wrap gap-2">
            {matchingMembership &&
            matchingMembership.membershipStatus === 'ACTIVE' &&
            matchingMembership.tenantStatus === 'ACTIVE' ? (
              <Button disabled={switchMutation.isPending} onClick={() => switchMutation.mutate()}>
                <span>
                  {switchMutation.isPending
                    ? 'Switching Organization Context...'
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
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <Card className="mx-auto max-w-lg border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="h-5 w-5" />
            <span>Access Restricted</span>
          </CardTitle>
          <CardDescription>
            Your active organization role does not include the required{' '}
            <code className="font-mono text-xs">{requiredPermission}</code> permission.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href={`/organizations/${organizationId}`}>Back to Organization Overview</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
