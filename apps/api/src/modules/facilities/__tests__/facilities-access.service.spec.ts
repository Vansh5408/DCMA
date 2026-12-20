import { ForbiddenException } from '@nestjs/common';
import { SYSTEM_ROLE_SLUGS } from '@dcam/contracts';
import type { PrismaTransactionClient } from '../../../database/tenant-transaction.service.js';
import { SecurityAuditService } from '../../../security/audit/security-audit.service.js';
import type { SecurityAuditEvent } from '../../../security/audit/security-audit.types.js';
import { sealAuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import type { RbacEvaluationService } from '../../../security/rbac/rbac-evaluation.service.js';
import { FacilitiesAccessService } from '../facilities-access.service.js';

describe('FacilitiesAccessService site scope & contact visibility unit checks', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const membershipId = '33333333-3333-4333-8333-333333333333';
  const siteAId = '44444444-4444-4444-8444-444444444444';
  const siteBId = '55555555-5555-4555-8555-555555555555';

  function buildContext(roles: string[], permissions: string[]) {
    return sealAuthorizedTenantContext({
      userId,
      tenantId,
      tenantSlug: 'core-dc',
      tenantStatus: 'ACTIVE',
      membershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles,
      permissions,
      correlationId: 'corr-facilities-unit',
    });
  }

  function createService(
    roles: Array<{ id: string; slug: string; name: string; scope: 'SYSTEM' | 'TENANT' }>,
    permissions: string[],
  ) {
    const events: SecurityAuditEvent[] = [];
    const securityAudit = new SecurityAuditService({
      record: (event) => {
        events.push(event);
      },
    });
    const rbacEvaluation = {
      evaluateForContext: async () => ({
        roles,
        permissions: new Set(permissions),
      }),
    } as unknown as RbacEvaluationService;

    return {
      service: new FacilitiesAccessService(rbacEvaluation, securityAudit),
      events,
    };
  }

  it('grants Organization Owner unrestricted access and full contact visibility even if assignments exist', async () => {
    const { service } = createService(
      [
        {
          id: 'role-owner',
          slug: SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER,
          name: 'Organization Owner',
          scope: 'SYSTEM',
        },
      ],
      ['sites:read'],
    );
    const context = buildContext([SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER], ['sites:read']);
    const tx = {
      membershipSiteAssignment: {
        findMany: async () => [{ siteId: siteAId }],
      },
    } as unknown as PrismaTransactionClient;

    const policy = await service.resolveCallerPolicy(context, tx);
    expect(policy.isOwner).toBe(true);
    expect(policy.canViewContacts).toBe(true);
    expect(policy.restrictedSiteIds).toBeNull();
    await expect(
      service.assertSiteAccess(context, policy, siteBId, `/api/v1/sites/${siteBId}`),
    ).resolves.toBeUndefined();
  });

  it('grants unrestricted site access when member has zero site assignments and enforces contacts permission', async () => {
    const { service } = createService(
      [
        {
          id: 'role-tech',
          slug: SYSTEM_ROLE_SLUGS.ON_SITE_TECHNICIAN,
          name: 'Technician',
          scope: 'SYSTEM',
        },
      ],
      ['sites:read', 'buildings:read'],
    );
    const context = buildContext(
      [SYSTEM_ROLE_SLUGS.ON_SITE_TECHNICIAN],
      ['sites:read', 'buildings:read'],
    );
    const tx = {
      membershipSiteAssignment: {
        findMany: async () => [],
      },
    } as unknown as PrismaTransactionClient;

    const policy = await service.resolveCallerPolicy(context, tx);
    expect(policy.isOwner).toBe(false);
    expect(policy.canViewContacts).toBe(false);
    expect(policy.restrictedSiteIds).toBeNull();
    await expect(
      service.assertSiteAccess(context, policy, siteBId, `/api/v1/sites/${siteBId}`),
    ).resolves.toBeUndefined();
  });

  it('restricts non-owner member with explicit site assignments and audits denied access', async () => {
    const { service, events } = createService(
      [
        {
          id: 'role-mgr',
          slug: SYSTEM_ROLE_SLUGS.FACILITY_ADMIN,
          name: 'Facility Admin',
          scope: 'SYSTEM',
        },
      ],
      ['sites:read', 'sites:contacts:read'],
    );
    const context = buildContext(
      [SYSTEM_ROLE_SLUGS.FACILITY_ADMIN],
      ['sites:read', 'sites:contacts:read'],
    );
    const tx = {
      membershipSiteAssignment: {
        findMany: async () => [{ siteId: siteAId }],
      },
    } as unknown as PrismaTransactionClient;

    const policy = await service.resolveCallerPolicy(context, tx);
    expect(policy.canViewContacts).toBe(true);
    expect(policy.restrictedSiteIds).toEqual([siteAId]);

    await expect(
      service.assertSiteAccess(context, policy, siteAId, `/api/v1/sites/${siteAId}`),
    ).resolves.toBeUndefined();

    await expect(
      service.assertSiteAccess(context, policy, siteBId, `/api/v1/sites/${siteBId}`),
    ).rejects.toThrow(ForbiddenException);

    expect(events).toHaveLength(1);
    expect(events[0]?.eventCategory).toBe('FACILITY_ACCESS_DENIED');
    expect(events[0]?.reasonCode).toBe('SITE_ASSIGNMENT_SCOPE_RESTRICTED');
    expect(events[0]?.metadata?.['requestedSiteId']).toBe(siteBId);
  });
});
