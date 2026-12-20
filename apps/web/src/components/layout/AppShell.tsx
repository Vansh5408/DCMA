'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import type { BreadcrumbItem } from './Breadcrumbs';
import { SidebarNav } from './SidebarNav';
import { TopNav } from './TopNav';

export function AppShell({
  appName,
  breadcrumbs,
  onOpenSystemDialog,
  mainClassName,
  children,
}: {
  appName: string;
  breadcrumbs: BreadcrumbItem[];
  onOpenSystemDialog?: () => void;
  mainClassName?: string;
  children: React.ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-64 shrink-0 border-r border-border lg:block">
        <SidebarNav appName={appName} />
      </aside>

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-border">
            <SidebarNav appName={appName} onNavigate={() => setMobileNavOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNav
          breadcrumbs={breadcrumbs}
          onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
          onOpenSystemDialog={onOpenSystemDialog}
        />
        <main className={cn('mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6', mainClassName)}>
          {children}
        </main>
      </div>
    </div>
  );
}
