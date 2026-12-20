'use client';

import {
  Building2,
  KeyRound,
  Layers,
  Lock,
  MailCheck,
  Map,
  MapPin,
  Server,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { useOptionalAuth } from '@/features/auth/AuthProvider';
import { cn } from '@/lib/utils';

export interface NavItem {
  label: string;
  href: string;
  plannedPhase?: string;
  requiredPermission?: string;
}

const CORE_NAV_ITEMS: NavItem[] = [
  { label: 'Foundation Status', href: '/' },
  { label: 'Organizations', href: '/organizations' },
  { label: 'Account & Security', href: '/account' },
];

const PLANNED_PERMISSION_GATED_ITEMS: NavItem[] = [
  {
    label: 'Rack Engine & Assets',
    href: '#planned-racks',
    plannedPhase: 'Phase 6',
    requiredPermission: 'racks:read',
  },
  {
    label: 'Audit & Compliance',
    href: '#planned-audit',
    plannedPhase: 'Phase 11',
    requiredPermission: 'audit:read',
  },
];

export function SidebarNav({ appName, onNavigate }: { appName: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { status, authState, hasPermission } = useOptionalAuth();

  const visibleModuleItems =
    status === 'authenticated'
      ? PLANNED_PERMISSION_GATED_ITEMS.filter(
          (item) => !item.requiredPermission || hasPermission(item.requiredPermission),
        )
      : PLANNED_PERMISSION_GATED_ITEMS;

  return (
    <div className="flex h-full flex-col bg-[var(--sidebar-bg)] text-[var(--sidebar-fg)]">
      <div className="flex h-14 items-center gap-2.5 border-b border-[var(--sidebar-border)] px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-sky-500/20 text-sky-300">
          <Server className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-wide">{appName}</p>
          <p className="truncate text-[11px] text-slate-400">Enterprise Platform</p>
        </div>
      </div>

      <div className="flex-1 space-y-1 p-3">
        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Workspace Navigation
        </p>

        {CORE_NAV_ITEMS.map((item) => {
          const isActive =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href || Boolean(pathname?.startsWith(`${item.href}/`));
          return (
            <Link
              key={item.label}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-sky-500/15 text-sky-200'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white',
              )}
            >
              <span className="flex items-center gap-2">
                {item.href === '/organizations' ? (
                  <Building2 className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {item.label}
              </span>
            </Link>
          );
        })}

        {status === 'authenticated' &&
        authState?.activeTenantId &&
        (hasPermission('organization:update') || hasPermission('organization:settings:manage')) ? (
          <Link
            href={`/organizations/${authState.activeTenantId}/settings`}
            onClick={onNavigate}
            className={cn(
              'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              pathname?.includes('/settings')
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white',
            )}
          >
            <span className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Organization Settings
            </span>
          </Link>
        ) : null}

        {status === 'authenticated' && authState?.activeTenantId && hasPermission('sites:read') ? (
          <Link
            href="/sites"
            onClick={onNavigate}
            className={cn(
              'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              pathname === '/sites' || Boolean(pathname?.startsWith('/sites/'))
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white',
            )}
          >
            <span className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Sites &amp; Facilities
            </span>
          </Link>
        ) : null}

        {status === 'authenticated' &&
        authState?.activeTenantId &&
        hasPermission('floor_plans:read') ? (
          <Link
            href="/floor-plans"
            onClick={onNavigate}
            className={cn(
              'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              pathname === '/floor-plans' || Boolean(pathname?.startsWith('/floor-plans/'))
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white',
            )}
          >
            <span className="flex items-center gap-2">
              <Map className="h-4 w-4" />
              Floor Plans
            </span>
          </Link>
        ) : null}

        {status === 'authenticated' && authState?.activeTenantId && hasPermission('users:read') ? (
          <Link
            href={`/organizations/${authState.activeTenantId}/members`}
            onClick={onNavigate}
            className={cn(
              'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              pathname?.includes('/members')
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white',
            )}
          >
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              Members &amp; Invitations
            </span>
          </Link>
        ) : null}

        {status === 'authenticated' && authState?.activeTenantId && hasPermission('roles:read') ? (
          <Link
            href={`/organizations/${authState.activeTenantId}/roles`}
            onClick={onNavigate}
            className={cn(
              'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              pathname?.includes('/roles')
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white',
            )}
          >
            <span className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Roles &amp; Access
            </span>
          </Link>
        ) : null}

        {status === 'authenticated' ? (
          <Link
            href="/invitations/accept"
            onClick={onNavigate}
            className={cn(
              'flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              pathname?.startsWith('/invitations')
                ? 'bg-sky-500/15 text-sky-200'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white',
            )}
          >
            <span className="flex items-center gap-2">
              <MailCheck className="h-4 w-4" />
              Accept Invitation
            </span>
          </Link>
        ) : null}

        {status !== 'authenticated' ? (
          <div className="space-y-1 pt-2">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Authentication
            </p>
            <Link
              href="/login"
              onClick={onNavigate}
              className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <KeyRound className="h-4 w-4" />
              <span>Sign In</span>
            </Link>
            <Link
              href="/register"
              onClick={onNavigate}
              className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <UserPlus className="h-4 w-4" />
              <span>Create Account</span>
            </Link>
          </div>
        ) : null}

        <div className="space-y-1 pt-2">
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Permission-Aware Modules
          </p>
          {visibleModuleItems.length === 0 ? (
            <p className="flex items-center gap-2 px-2.5 py-2 text-xs text-slate-400">
              <Lock className="h-3.5 w-3.5" />
              <span>No active tenant module permissions</span>
            </p>
          ) : (
            visibleModuleItems.map((item) => (
              <div
                key={item.label}
                aria-disabled="true"
                className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs text-slate-400/70"
              >
                <span className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5" />
                  {item.label}
                </span>
                <Badge
                  variant="muted"
                  className="border-slate-700 bg-slate-800 text-[10px] text-slate-300"
                >
                  {item.plannedPhase}
                </Badge>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="border-t border-[var(--sidebar-border)] p-3 text-xs text-slate-400">
        {status === 'authenticated'
          ? 'Navigation hints only; API enforces RBAC'
          : 'AuthN & RBAC Foundation'}
      </div>
    </div>
  );
}
