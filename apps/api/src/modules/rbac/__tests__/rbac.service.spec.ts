import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { PrismaService } from '../../../database/prisma.service.js';
import type { TenantTransactionService } from '../../../database/tenant-transaction.service.js';
import { SecurityAuditService } from '../../../security/audit/security-audit.service.js';
import type { SecurityAuditEvent } from '../../../security/audit/security-audit.types.js';
import { sealAuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import type { RbacEvaluationService } from '../../../security/rbac/rbac-evaluation.service.js';
import { RbacService } from '../rbac.service.js';

describe('RbacService delegation ceiling & role migration unit checks', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const actorUserId = '22222222-2222-4222-8222-222222222222';
  const actorMembershipId = '33333333-3333-4333-8333-333333333333';
  const customRoleId = '44444444-4444-4444-8444-444444444444';
  const systemRoleId = '55555555-5555-4555-8555-555555555555';

  function makeContext() {
    return sealAuthorizedTenantContext({
      userId: actorUserId,
      tenantId,
      tenantSlug: 'org-one',
      tenantStatus: 'ACTIVE',
      membershipId: actorMembershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: ['organization_admin'],
      permissions: ['roles:read', 'roles:create', 'roles:update', 'roles:delete', 'roles:assign'],
      correlationId: 'corr-unit',
    });
  }

  it('rejects custom role creation requesting permissions outside caller authority', async () => {
    const events: SecurityAuditEvent[] = [];
    const securityAudit = new SecurityAuditService({
      record: (event) => {
        events.push(event);
      },
    });

    const rbacEval = {
      evaluateForContext: async () => ({
        roles: [
          {
            id: 'r1',
            slug: 'organization_admin',
            name: 'Organization Administrator',
            scope: 'SYSTEM' as const,
          },
        ],
        permissions: new Set(['roles:create', 'roles:read', 'assets:read']),
      }),
    } as unknown as RbacEvaluationService;

    const tenantTx = {
      withTenantContext: async () => undefined,
    } as unknown as TenantTransactionService;

    const service = new RbacService({} as PrismaService, tenantTx, securityAudit, rbacEval);

    await expect(
      service.createCustomRole(makeContext(), {
        name: 'Privilege Escalator',
        slug: 'privilege_escalator',
        description: 'Tries to add subscription:manage without holding it',
        permissionKeys: ['assets:read', 'subscription:manage'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
          outcome: 'DENIED',
        }),
      ]),
    );
  });

  it('blocks self-role modification before opening a transaction', async () => {
    const securityAudit = new SecurityAuditService();
    const service = new RbacService(
      {} as PrismaService,
      { withTenantContext: async () => undefined } as unknown as TenantTransactionService,
      securityAudit,
    );

    await expect(
      service.assignMembershipRoles(makeContext(), actorMembershipId, [customRoleId]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires migrateToRoleId when deleting a custom role with active member assignments', async () => {
    const securityAudit = new SecurityAuditService();

    const txMock = {
      role: {
        findFirst: async () => ({
          id: customRoleId,
          slug: 'field_supervisor',
          name: 'Field Supervisor',
          isSystemRole: false,
        }),
      },
      membershipRole: {
        findMany: async () => [{ id: 'mr1', membershipId: 'mem-other' }],
      },
    };

    const tenantTx = {
      withTenantContext: async (_ctx: unknown, cb: (tx: typeof txMock) => Promise<unknown>) =>
        cb(txMock),
    } as unknown as TenantTransactionService;

    const rbacEval = {
      evaluateForContext: async () => ({
        roles: [
          {
            id: 'r0',
            slug: 'organization_owner',
            name: 'Organization Owner',
            scope: 'SYSTEM' as const,
          },
        ],
        permissions: new Set(['roles:delete']),
      }),
    } as unknown as RbacEvaluationService;

    const service = new RbacService({} as PrismaService, tenantTx, securityAudit, rbacEval);

    await expect(service.deleteCustomRole(makeContext(), customRoleId)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('forbids mutating or deleting built-in system roles', async () => {
    const securityAudit = new SecurityAuditService();

    const txMock = {
      role: {
        findFirst: async () => ({
          id: systemRoleId,
          slug: 'auditor',
          name: 'Auditor',
          description: 'System',
          scope: 'SYSTEM',
          isSystemRole: true,
          rolePermissions: [{ permission: { permissionKey: 'audit:read' } }],
        }),
      },
    };

    const tenantTx = {
      withTenantContext: async (_ctx: unknown, cb: (tx: typeof txMock) => Promise<unknown>) =>
        cb(txMock),
    } as unknown as TenantTransactionService;

    const rbacEval = {
      evaluateForContext: async () => ({
        roles: [
          {
            id: 'r0',
            slug: 'organization_owner',
            name: 'Organization Owner',
            scope: 'SYSTEM' as const,
          },
        ],
        permissions: new Set(['roles:update', 'roles:delete', 'audit:read']),
      }),
    } as unknown as RbacEvaluationService;

    const service = new RbacService({} as PrismaService, tenantTx, securityAudit, rbacEval);

    await expect(
      service.updateCustomRole(makeContext(), systemRoleId, { name: 'Hacked Auditor' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(service.deleteCustomRole(makeContext(), systemRoleId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
