import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  CrossTenantTransactionConflictException,
  InvalidTenantSelectionException,
  TenantContextMissingException,
} from '../context/tenant-context.exceptions.js';
import { TenantContextService } from '../context/tenant-context.service.js';
import {
  type AuthorizedTenantContext,
  isAuthorizedTenantContext,
  sealAuthorizedTenantContext,
} from '../context/tenant-context.types.js';

function makeContext(label: string): AuthorizedTenantContext {
  return sealAuthorizedTenantContext({
    userId: randomUUID(),
    tenantId: randomUUID(),
    tenantSlug: `tenant-${label}`,
    tenantStatus: 'ACTIVE',
    membershipId: randomUUID(),
    membershipStatus: 'ACTIVE',
    joinedAt: new Date(),
    actorType: 'USER',
    roles: ['ADMIN'],
    permissions: ['sites:read'],
    correlationId: `req-${label}`,
  });
}

describe('TenantContextService', () => {
  it('seals immutable AuthorizedTenantContext and rejects forged or spread-cloned objects', () => {
    const service = new TenantContextService();
    const ctx = makeContext('a');

    expect(isAuthorizedTenantContext(ctx)).toBe(true);
    expect(Object.isFrozen(ctx)).toBe(true);
    expect(Object.isFrozen(ctx.roles)).toBe(true);

    const clonedWithDifferentTenant = {
      ...ctx,
      tenantId: randomUUID(),
    } as unknown as AuthorizedTenantContext;
    expect(isAuthorizedTenantContext(clonedWithDifferentTenant)).toBe(false);
    expect(() => service.runWithContext(clonedWithDifferentTenant, () => 'x')).toThrow(
      InvalidTenantSelectionException,
    );
  });

  it('rejects missing context and cleans up context after completion or thrown errors', async () => {
    const service = new TenantContextService();
    const ctx = makeContext('cleanup');

    expect(service.hasContext()).toBe(false);
    expect(() => service.getRequiredContext()).toThrow(TenantContextMissingException);

    await expect(
      service.runWithContext(ctx, async () => {
        expect(service.hasContext()).toBe(true);
        expect(service.getTenantId()).toBe(ctx.tenantId);
        expect(service.getUserId()).toBe(ctx.userId);
        await delay(5);
        expect(service.getTenantId()).toBe(ctx.tenantId);
        throw new Error('simulated failure');
      }),
    ).rejects.toThrow('simulated failure');

    expect(service.hasContext()).toBe(false);
    expect(service.getContext()).toBeUndefined();
  });

  it('isolates multiple concurrent tenant contexts across async operations', async () => {
    const service = new TenantContextService();
    const ctxA = makeContext('alpha');
    const ctxB = makeContext('beta');

    const [resultA, resultB] = await Promise.all([
      service.runWithContext(ctxA, async () => {
        await delay(15);
        return {
          tenantId: service.getTenantId(),
          userId: service.getUserId(),
          correlationId: service.getCorrelationId(),
        };
      }),
      service.runWithContext(ctxB, async () => {
        await delay(2);
        return {
          tenantId: service.getTenantId(),
          userId: service.getUserId(),
          correlationId: service.getCorrelationId(),
        };
      }),
    ]);

    expect(resultA).toEqual({
      tenantId: ctxA.tenantId,
      userId: ctxA.userId,
      correlationId: 'req-alpha',
    });
    expect(resultB).toEqual({
      tenantId: ctxB.tenantId,
      userId: ctxB.userId,
      correlationId: 'req-beta',
    });
    expect(service.hasContext()).toBe(false);
  });

  it('prevents binding conflicting tenant context inside an already sealed request scope', () => {
    const service = new TenantContextService();
    const ctxA = makeContext('a');
    const ctxB = makeContext('b');

    service.runRequestScope('req-1', () => {
      expect(service.getCorrelationId()).toBe('req-1');
      expect(() => service.getRequiredContext()).toThrow(TenantContextMissingException);

      service.bindRequestContext(ctxA);
      expect(service.getTenantId()).toBe(ctxA.tenantId);

      // Idempotent binding for identical tenant/user succeeds; switching tenant rejects.
      service.bindRequestContext(ctxA);
      expect(() => service.bindRequestContext(ctxB)).toThrow(
        CrossTenantTransactionConflictException,
      );
    });

    expect(service.hasContext()).toBe(false);
  });
});
