'use client';

import { Bell, Menu } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { OrganizationSwitcher } from '@/features/organizations/components/OrganizationSwitcher';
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

  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Button
          variant="outline"
          size="icon"
          aria-label="Toggle navigation menu"
          className="shrink-0 lg:hidden"
          onClick={onToggleMobileNav}
        >
          <Menu className="h-4 w-4" />
        </Button>
        <Breadcrumbs items={breadcrumbs} />
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {status === 'authenticated' && authState ? (
          <>
            <OrganizationSwitcher />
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
            className="shrink-0 whitespace-nowrap rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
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
