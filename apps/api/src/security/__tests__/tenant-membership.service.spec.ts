import { randomUUID } from 'node:crypto';
import type { TenantTransactionService } from '../../database/tenant-transaction.service.js';
import type { SecurityAuditService } from '../audit/security-audit.service.js';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import {
  AuthenticationRequiredException,
  InvalidTenantSelectionException,
  TenantAccessDeniedException,
} from '../context/tenant-context.exceptions.js';
import { isAuthorizedTenantContext } from '../context/tenant-context.types.js';
import { TenantMembershipService } from '../membership/tenant-membership.service.js';

interface MockMembershipRow {
  id: string;
  tenantId: string;
  userId: string;
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  joinedAt: Date | null;
  tenant: {
    id: string;
    slug: string;
    status: 'PROVISIONING' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  };
  user: { id: string; status: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' };
}

function createHarness(opts: { memberships: MockMembershipRow[]; tenantExists?: boolean }) {
  const txMock = {
    tenantMembership: {
      findMany: jest.fn(async ({ where }: { where: { tenantId: string; userId: string } }) =>
        opts.memberships.filter((m) => m.tenantId === where.tenantId && m.userId === where.userId),
      ),
    },
    tenant: {
      findUnique: jest.fn(async () => (opts.tenantExists ? { id: randomUUID() } : null)),
    },
  };

  const tenantTx = {
    executeScopedVerificationTransaction: jest.fn(
      async (_params: unknown, cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
    ),
  } as unknown as TenantTransactionService;

  const audit = {
    record: jest.fn().mockResolvedValue(undefined),
  } as unknown as SecurityAuditService;

  const service = new TenantMembershipService(tenantTx, audit);
  return { service, audit, tenantTx };
}

describe('TenantMembershipService', () => {
  const userId = randomUUID();
  const tenantA = randomUUID();
  const tenantB = randomUUID();

  const principal: AuthenticatedPrincipal = {
    userId,
    userStatus: 'ACTIVE',
    actorType: 'USER',
    roles: ['ENGINEER'],
  };

  it('authorizes active membership for single and multi-organization users', async () => {
    const memberships: MockMembershipRow[] = [
      {
        id: randomUUID(),
        tenantId: tenantA,
        userId,
        status: 'ACTIVE',
        joinedAt: new Date('2026-01-01T00:00:00Z'),
        tenant: { id: tenantA, slug: 'org-alpha', status: 'ACTIVE' },
        user: { id: userId, status: 'ACTIVE' },
      },
      {
        id: randomUUID(),
        tenantId: tenantB,
        userId,
        status: 'ACTIVE',
        joinedAt: new Date('2026-02-01T00:00:00Z'),
        tenant: { id: tenantB, slug: 'org-beta', status: 'ACTIVE' },
        user: { id: userId, status: 'ACTIVE' },
      },
    ];

    const { service } = createHarness({ memberships });

    const ctxA = await service.validateAndCreateContext({
      principal,
      requestedTenantId: tenantA,
      correlationId: 'corr-1',
    });
    expect(isAuthorizedTenantContext(ctxA)).toBe(true);
    expect(ctxA.tenantId).toBe(tenantA);
    expect(ctxA.tenantSlug).toBe('org-alpha');

    const ctxB = await service.validateAndCreateContext({
      principal,
      requestedTenantId: tenantB,
      correlationId: 'corr-2',
    });
    expect(isAuthorizedTenantContext(ctxB)).toBe(true);
    expect(ctxB.tenantId).toBe(tenantB);
    expect(ctxB.tenantSlug).toBe('org-beta');
  });

  it('rejects inactive (INVITED / SUSPENDED) and REVOKED memberships securely', async () => {
    for (const status of ['INVITED', 'SUSPENDED', 'REVOKED'] as const) {
      const { service, audit } = createHarness({
        memberships: [
          {
            id: randomUUID(),
            tenantId: tenantA,
            userId,
            status,
            joinedAt: status === 'INVITED' ? null : new Date(),
            tenant: { id: tenantA, slug: 'org-alpha', status: 'ACTIVE' },
            user: { id: userId, status: 'ACTIVE' },
          },
        ],
      });

      await expect(
        service.validateAndCreateContext({
          principal,
          requestedTenantId: tenantA,
          correlationId: `corr-${status}`,
        }),
      ).rejects.toThrow(TenantAccessDeniedException);

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventCategory:
            status === 'REVOKED' ? 'REVOKED_MEMBERSHIP_ACCESS' : 'INACTIVE_MEMBERSHIP_ACCESS',
          outcome: 'DENIED',
        }),
      );
    }
  });

  it('rejects unknown tenant and unauthorized tenant selection without tenant enumeration', async () => {
    const unknownHarness = createHarness({ memberships: [], tenantExists: false });
    const unknownError = await unknownHarness.service
      .validateAndCreateContext({
        principal,
        requestedTenantId: randomUUID(),
        correlationId: 'corr-unknown',
      })
      .catch((err: unknown) => err);

    expect(unknownError).toBeInstanceOf(TenantAccessDeniedException);
    expect(unknownHarness.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'INVALID_TENANT_SELECTION',
        reasonCode: 'UNKNOWN_TENANT',
      }),
    );

    const unauthorizedHarness = createHarness({ memberships: [], tenantExists: true });
    const unauthorizedError = await unauthorizedHarness.service
      .validateAndCreateContext({
        principal,
        requestedTenantId: tenantB,
        correlationId: 'corr-unauth',
      })
      .catch((err: unknown) => err);

    expect(unauthorizedError).toBeInstanceOf(TenantAccessDeniedException);
    expect((unauthorizedError as TenantAccessDeniedException).getResponse()).toEqual(
      (unknownError as TenantAccessDeniedException).getResponse(),
    );
    expect(unauthorizedHarness.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        reasonCode: 'UNAUTHORIZED_TENANT_MEMBERSHIP',
      }),
    );
  });

  it('rejects invalid UUID inputs and suspended tenants/users', async () => {
    const { service } = createHarness({ memberships: [] });

    await expect(
      service.validateAndCreateContext({
        principal: { ...principal, userId: 'not-a-uuid' },
        requestedTenantId: tenantA,
        correlationId: 'corr-bad-user',
      }),
    ).rejects.toThrow(AuthenticationRequiredException);

    await expect(
      service.validateAndCreateContext({
        principal,
        requestedTenantId: 'bad-tenant-id',
        correlationId: 'corr-bad-tenant',
      }),
    ).rejects.toThrow(InvalidTenantSelectionException);

    const suspendedTenantHarness = createHarness({
      memberships: [
        {
          id: randomUUID(),
          tenantId: tenantA,
          userId,
          status: 'ACTIVE',
          joinedAt: new Date(),
          tenant: { id: tenantA, slug: 'org-alpha', status: 'SUSPENDED' },
          user: { id: userId, status: 'ACTIVE' },
        },
      ],
    });

    await expect(
      suspendedTenantHarness.service.validateAndCreateContext({
        principal,
        requestedTenantId: tenantA,
        correlationId: 'corr-suspended-tenant',
      }),
    ).rejects.toThrow(TenantAccessDeniedException);
  });
});
