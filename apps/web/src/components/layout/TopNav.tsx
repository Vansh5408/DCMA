'use client';

import { Bell, Menu } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { type BreadcrumbItem, Breadcrumbs } from './Breadcrumbs';

export function TopNav({
  breadcrumbs,
  onToggleMobileNav,
  onOpenSystemDialog,
}: {
  breadcrumbs: BreadcrumbItem[];
  onToggleMobileNav: () => void;
  onOpenSystemDialog?: () => void;
}) {
  const { status, authState } = useOptionalAuth();
  const activeMembership =
    authState?.memberships.find((m) => m.tenantId === authState.activeTenantId) ?? null;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="icon"
          aria-label="Toggle navigation menu"
          className="lg:hidden"
          onClick={onToggleMobileNav}
        >
          <Menu className="h-4 w-4" />
        </Button>
        <Breadcrumbs items={breadcrumbs} />
      </div>

      <div className="flex items-center gap-2">
        {status === 'authenticated' && authState ? (
          <>
            <Badge variant="healthy">
              {activeMembership ? activeMembership.tenantName : 'No Tenant Selected'}
            </Badge>
            <Link
              href="/account"
              className="hidden rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted sm:inline-block"
            >
              {authState.user.displayName}
            </Link>
          </>
        ) : (
          <Link
            href="/login"
            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
          >
            Sign In
          </Link>
        )}
        {onOpenSystemDialog ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="System notifications"
            onClick={onOpenSystemDialog}
          >
            <Bell className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </header>
  );
}
