import type { InvitationStatus, OrganizationRoleSummary } from '@dcam/contracts';

export function getMemberInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function getMembershipBadgeVariant(
  status: string,
): 'healthy' | 'warning' | 'muted' | 'outline' {
  if (status === 'ACTIVE') return 'healthy';
  if (status === 'SUSPENDED' || status === 'INVITED') return 'warning';
  if (status === 'REVOKED') return 'muted';
  return 'outline';
}

export function getInvitationBadgeVariant(
  status: InvitationStatus,
): 'healthy' | 'warning' | 'muted' | 'outline' {
  if (status === 'ACCEPTED') return 'healthy';
  if (status === 'PENDING') return 'warning';
  return 'muted';
}

export function formatShortTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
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

export function canCallerDelegateRole(
  role: OrganizationRoleSummary,
  delegablePermissions: ReadonlySet<string>,
  callerIsOwner: boolean,
): boolean {
  if (role.slug === 'organization_owner') {
    return false;
  }
  if (callerIsOwner) {
    return true;
  }
  return role.permissionKeys.every((perm) => delegablePermissions.has(perm));
}

export function sanitizeSlugPreview(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 75);
}
