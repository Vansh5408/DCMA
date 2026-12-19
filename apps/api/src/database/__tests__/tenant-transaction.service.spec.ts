import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma.service.js';
import { TenantScopedRepositoryBase } from '../tenant-scoped-repository.base.js';
import { TenantTransactionService } from '../tenant-transaction.service.js';
import type { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import {
  CrossTenantTransactionConflictException,
  InvalidTenantSelectionException,
  TenantContextMissingException,
  TenantOwnershipViolationException,
} from '../../security/context/tenant-context.exceptions.js';
import {
  type AuthorizedTenantContext,
  sealAuthorizedTenantContext,
} from '../../security/context/tenant-context.types.js';

function createContext(
  overrides?: Partial<{ userId: string; tenantId: string }>,
): AuthorizedTenantContext {
  return sealAuthorizedTenantContext({
    userId: overrides?.userId ?? randomUUID(),
    tenantId: overrides?.tenantId ?? randomUUID(),
    tenantSlug: 'acme-dc',
    tenantStatus: 'ACTIVE',
    membershipId: randomUUID(),
    membershipStatus: 'ACTIVE',
    joinedAt: new Date(),
    actorType: 'USER',
    correlationId: 'corr-tx-1',
  });
}

class SampleSiteRepository extends TenantScopedRepositoryBase {
  constructor(tenantTx: TenantTransactionService, securityAudit?: SecurityAuditService) {
    super(tenantTx, securityAudit);
  }

  public testScopeWhere<T extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    where?: T,
  ): T & { tenantId: string } {
    return this.scopeWhere(context, where);
  }

  public testBindCreate<T extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    data: T,
  ): Omit<T, 'tenantId'> & { tenantId: string } {
    return this.bindCreateData(context, data);
  }

  public testSanitizeUpdate<T extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    data: T,
  ): Omit<T, 'tenantId'> {
    return this.sanitizeUpdateData(context, data);
  }

  public testAssertBelongs<T extends { tenantId: string }>(
    context: AuthorizedTenantContext,
    record: T | null,
  ): T {
    return this.assertBelongsToTenant(context, record, 'Site');
  }
}

describe('TenantTransactionService & TenantScopedRepositoryBase', () => {
  it('rejects missing or forged unsealed AuthorizedTenantContext', async () => {
    const prisma = {
      ensureConfigured: jest.fn(),
      $transaction: jest.fn(),
    } as unknown as PrismaService;
    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;
    const service = new TenantTransactionService(prisma, audit);

    await expect(
      service.withTenantContext(undefined as unknown as AuthorizedTenantContext, async () => 'ok'),
    ).rejects.toThrow(TenantContextMissingException);

    const forged = {
      userId: randomUUID(),
      tenantId: randomUUID(),
      membershipId: randomUUID(),
      tenantSlug: 'forged',
      tenantStatus: 'ACTIVE',
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: [],
      permissions: [],
      correlationId: 'corr-forged',
      resolvedAt: new Date(),
    } as unknown as AuthorizedTenantContext;

    await expect(service.withTenantContext(forged, async () => 'ok')).rejects.toThrow(
      InvalidTenantSelectionException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('sets transaction-local PostgreSQL GUCs and supports same-tenant nested propagation', async () => {
    const ctx = createContext();
    const txExecuteRaw = jest.fn().mockResolvedValue(1);
    const txMock = { $executeRaw: txExecuteRaw };

    const prisma = {
      ensureConfigured: jest.fn(),
      $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as unknown as PrismaService;

    const service = new TenantTransactionService(prisma);

    const result = await service.withTenantContext(ctx, async (outerTx) => {
      expect(outerTx).toBe(txMock);
      expect(service.getActiveTransactionScope()).toEqual({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        depth: 1,
      });

      const innerResult = await service.withTenantContext(ctx, async (innerTx) => {
        expect(innerTx).toBe(outerTx);
        expect(service.getActiveTransactionScope()?.depth).toBe(2);
        return 'nested-ok';
      });

      expect(service.getActiveTransactionScope()?.depth).toBe(1);
      return innerResult;
    });

    expect(result).toBe('nested-ok');
    expect(service.isInActiveTransaction()).toBe(false);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(txExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it('rejects cross-tenant nested transactions and records security audit event', async () => {
    const ctxA = createContext();
    const ctxB = createContext();
    const txMock = { $executeRaw: jest.fn().mockResolvedValue(1) };

    const prisma = {
      ensureConfigured: jest.fn(),
      $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as unknown as PrismaService;
    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;
    const service = new TenantTransactionService(prisma, audit);

    await expect(
      service.withTenantContext(ctxA, async () => {
        return service.withTenantContext(ctxB, async () => 'should-fail');
      }),
    ).rejects.toThrow(CrossTenantTransactionConflictException);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        outcome: 'DENIED',
        tenantId: ctxA.tenantId,
        requestedTenantId: ctxB.tenantId,
      }),
    );
  });

  it('translates PostgreSQL 42501 RLS violations into sanitized ForbiddenException and logs audit event', async () => {
    const ctx = createContext();
    const txMock = { $executeRaw: jest.fn().mockResolvedValue(1) };

    const prisma = {
      ensureConfigured: jest.fn(),
      $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as unknown as PrismaService;
    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;
    const service = new TenantTransactionService(prisma, audit);

    await expect(
      service.withTenantContext(ctx, async () => {
        throw {
          code: 'P2010',
          meta: {
            driverAdapterError: {
              cause: {
                kind: 'postgres',
                code: '42501',
                message:
                  'new row violates row-level security policy for table "tenant_memberships"',
              },
            },
          },
        };
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'RLS_POLICY_VIOLATION',
        outcome: 'DENIED',
        userId: ctx.userId,
        tenantId: ctx.tenantId,
      }),
    );
  });

  it('enforces tenant ownership invariants in TenantScopedRepositoryBase', () => {
    const ctxA = createContext();
    const ctxB = createContext();
    const prisma = { ensureConfigured: jest.fn() } as unknown as PrismaService;
    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;
    const txService = new TenantTransactionService(prisma, audit);
    const repo = new SampleSiteRepository(txService, audit);

    expect(repo.testScopeWhere(ctxA, { code: 'SFO-01' })).toEqual({
      code: 'SFO-01',
      tenantId: ctxA.tenantId,
    });
    expect(() => repo.testScopeWhere(ctxA, { tenantId: ctxB.tenantId })).toThrow(
      TenantOwnershipViolationException,
    );

    expect(repo.testBindCreate(ctxA, { name: 'Site 1' })).toEqual({
      name: 'Site 1',
      tenantId: ctxA.tenantId,
    });
    expect(() => repo.testBindCreate(ctxA, { name: 'Site 1', tenantId: ctxB.tenantId })).toThrow(
      TenantOwnershipViolationException,
    );

    expect(repo.testSanitizeUpdate(ctxA, { name: 'Updated', tenantId: ctxA.tenantId })).toEqual({
      name: 'Updated',
    });
    expect(() => repo.testSanitizeUpdate(ctxA, { tenantId: ctxB.tenantId })).toThrow(
      TenantOwnershipViolationException,
    );

    expect(() => repo.testAssertBelongs(ctxA, null)).toThrow(NotFoundException);
    expect(() => repo.testAssertBelongs(ctxA, { tenantId: ctxB.tenantId })).toThrow(
      TenantOwnershipViolationException,
    );
  });
});
