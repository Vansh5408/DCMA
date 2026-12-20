'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, ShieldAlert } from 'lucide-react';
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
import { facilityKeys } from '../facilities-api';

export function FacilityTenantGate({
  requiredPermission,
  children,
}: {
  requiredPermission?: string;
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const { status: authStatus, authState, setAuthenticatedState, hasPermission } = useOptionalAuth();

  const switchMutation = useMutation({
    mutationFn: (tenantId: string) => switchActiveOrganization(tenantId),
    onSuccess: async (nextState) => {
      setAuthenticatedState(nextState);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: authKeys.all }),
        queryClient.invalidateQueries({ queryKey: organizationKeys.all }),
        queryClient.invalidateQueries({ queryKey: facilityKeys.all }),
      ]);
    },
  });

  if (authStatus === 'loading') {
    return <LoadingState label="Verifying authenticated session and active organization..." />;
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
            Sign in with an authorized account to manage data center sites and facilities.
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

  if (!authState.activeTenantId) {
    const activeEligible = authState.memberships.filter(
      (m) => m.membershipStatus === 'ACTIVE' && m.tenantStatus === 'ACTIVE',
    );
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-sky-500" />
            <span>Select Active Organization</span>
          </CardTitle>
          <CardDescription>
            Data center sites and facilities are strictly isolated per organization. Activate one of
            your organizations in your server session to proceed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {switchMutation.error ? (
            <NotificationBanner
              tone="error"
              title="Unable to switch active organization"
              description={
                switchMutation.error instanceof ApiClientError
                  ? switchMutation.error.message
                  : 'Organization switch failed.'
              }
            />
          ) : null}

          {activeEligible.length === 0 ? (
            <NotificationBanner
              tone="warning"
              title="No active organization memberships"
              description="Create a new organization or accept an organization invitation first."
            />
          ) : (
            <div className="space-y-2">
              {activeEligible.map((m) => (
                <div
                  key={m.membershipId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{m.tenantName}</p>
                    <p className="font-mono text-xs text-muted-foreground">{m.tenantSlug}</p>
                  </div>
                  <Button
                    size="sm"
                    disabled={switchMutation.isPending}
                    onClick={() => switchMutation.mutate(m.tenantId)}
                  >
                    Activate Context
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/organizations">Manage Organizations</Link>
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
            Your active role lacks the required{' '}
            <code className="font-mono text-xs">{requiredPermission}</code> permission.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/organizations">Back to Organizations</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
