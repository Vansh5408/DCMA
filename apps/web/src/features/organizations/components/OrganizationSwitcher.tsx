'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, ChevronDown, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NotificationBanner } from '@/components/ui/notification-banner';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { authKeys } from '@/features/auth/auth-api';
import { ApiClientError } from '@/lib/api-client';
import { organizationKeys, switchActiveOrganization } from '../organizations-api';

export function OrganizationSwitcher() {
  const queryClient = useQueryClient();
  const { status, authState, setAuthenticatedState } = useOptionalAuth();
  const [open, setOpen] = React.useState(false);
  const [switchError, setSwitchError] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const switchMutation = useMutation({
    mutationFn: (organizationId: string) => switchActiveOrganization(organizationId),
    onSuccess: async (nextAuthState) => {
      setSwitchError(null);
      setAuthenticatedState(nextAuthState);
      await queryClient.invalidateQueries({ queryKey: authKeys.all });
      await queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      setOpen(false);
    },
    onError: (err) => {
      setSwitchError(
        err instanceof ApiClientError ? err.message : 'Unable to switch active organization.',
      );
    },
  });

  React.useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  if (status !== 'authenticated' || !authState) {
    return null;
  }

  const activeMembership =
    authState.memberships.find((m) => m.tenantId === authState.activeTenantId) ?? null;

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        size="sm"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Switch active organization"
        className="flex max-w-[220px] items-center gap-1.5 text-xs"
        disabled={switchMutation.isPending}
        onClick={() => setOpen((prev) => !prev)}
      >
        {switchMutation.isPending ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : (
          <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
        )}
        <span className="truncate">
          {activeMembership ? activeMembership.tenantName : 'Select Organization'}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-label="Organization selector"
          className="absolute right-0 z-50 mt-2 w-80 rounded-lg border border-border bg-card p-3 text-card-foreground shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Authorized Organizations
            </p>
            <Link
              href="/organizations"
              className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              onClick={() => setOpen(false)}
            >
              View all
            </Link>
          </div>

          {switchError ? (
            <div className="mb-2">
              <NotificationBanner tone="error" title="Switch failed" description={switchError} />
            </div>
          ) : null}

          {authState.memberships.length === 0 ? (
            <p className="rounded-md bg-muted/50 px-3 py-3 text-xs text-muted-foreground">
              No organization memberships are assigned to your account yet.
            </p>
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto" role="listbox">
              {authState.memberships.map((membership) => {
                const isActive = authState.activeTenantId === membership.tenantId;
                const isEligible =
                  membership.membershipStatus === 'ACTIVE' && membership.tenantStatus === 'ACTIVE';

                return (
                  <button
                    key={membership.membershipId}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    disabled={!isEligible || switchMutation.isPending}
                    onClick={() => switchMutation.mutate(membership.tenantId)}
                    className="flex w-full items-start justify-between rounded-md border border-transparent px-2.5 py-2 text-left text-xs transition-colors hover:border-border hover:bg-muted disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium">{membership.tenantName}</span>
                        {membership.tenantStatus !== 'ACTIVE' ? (
                          <Badge variant="warning" className="text-[10px]">
                            {membership.tenantStatus}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {membership.tenantSlug}
                        {membership.roles.length > 0
                          ? ` • ${membership.roles.map((r) => r.name).join(', ')}`
                          : ''}
                      </p>
                    </div>
                    {isActive ? (
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 border-t border-border pt-2">
            <Link
              href="/organizations/new"
              onClick={() => setOpen(false)}
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-sky-600 hover:bg-muted dark:text-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create New Organization</span>
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
