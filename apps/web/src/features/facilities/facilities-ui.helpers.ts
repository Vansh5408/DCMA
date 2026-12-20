import type { FacilityEntityStatus, SiteStatus } from '@dcam/contracts';

export function getSiteStatusBadgeVariant(
  status: SiteStatus,
): 'healthy' | 'warning' | 'muted' | 'outline' {
  if (status === 'ACTIVE') return 'healthy';
  if (status === 'PLANNING' || status === 'UNDER_CONSTRUCTION' || status === 'MAINTENANCE') {
    return 'warning';
  }
  return 'muted';
}

export function getEntityStatusBadgeVariant(
  status: FacilityEntityStatus,
): 'healthy' | 'warning' | 'muted' | 'outline' {
  if (status === 'ACTIVE') return 'healthy';
  if (status === 'PLANNING' || status === 'MAINTENANCE') return 'warning';
  return 'muted';
}

export function formatFloorLevelLabel(level: number): string {
  if (level < 0) return `B${Math.abs(level)} (${level})`;
  if (level === 0) return 'Ground (0)';
  if (!Number.isInteger(level)) return `Mezzanine (${level})`;
  return `Level ${level}`;
}

export function sanitizeSiteSlugInput(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function formatFacilityTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
