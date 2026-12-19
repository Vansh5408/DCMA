'use client';

import { Bell, Menu } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
        <Badge variant="outline">Phase 1 Baseline</Badge>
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
