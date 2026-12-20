import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ERROR_CODES, type OrganizationRoleBadge } from '@dcam/contracts';
import type { RoleScope } from '../../generated/prisma/enums.js';
import type { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import {
  type AuthorizedTenantContext,
  isValidUuid,
} from '../../security/context/tenant-context.types.js';

export function assertValidUuidParam(value: string, label: string): string {
  if (!isValidUuid(value)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: `Invalid ${label} identifier.`,
    });
  }
  return value.toLowerCase();
}

export async function assertRouteOrganizationMatchesContext(
  organizationId: string,
  context: AuthorizedTenantContext,
  securityAudit: SecurityAuditService,
): Promise<string> {
  const normalizedOrgId = assertValidUuidParam(organizationId, 'organization');
  if (normalizedOrgId !== context.tenantId.toLowerCase()) {
    await securityAudit.record({
      eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
      outcome: 'DENIED',
      reasonCode: 'ROUTE_TENANT_MISMATCH',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      requestedTenantId: normalizedOrgId,
    });
    throw new ForbiddenException({
      code: ERROR_CODES.FORBIDDEN,
      message: 'Requested organization does not match your active tenant context.',
    });
  }
  return normalizedOrgId;
}

export function parseRoleBadgesJson(raw: unknown): OrganizationRoleBadge[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const badges: OrganizationRoleBadge[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === 'object' &&
      'id' in item &&
      'slug' in item &&
      'name' in item &&
      'scope' in item
    ) {
      const record = item as Record<string, unknown>;
      if (
        typeof record['id'] === 'string' &&
        typeof record['slug'] === 'string' &&
        typeof record['name'] === 'string' &&
        (record['scope'] === 'SYSTEM' || record['scope'] === 'TENANT')
      ) {
        badges.push({
          id: record['id'],
          slug: record['slug'],
          name: record['name'],
          scope: record['scope'] as RoleScope,
        });
      }
    }
  }
  return badges;
}

export function parseStringArrayJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is string => typeof item === 'string').sort();
}
