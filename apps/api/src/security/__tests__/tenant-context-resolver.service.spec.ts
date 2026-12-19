import { randomUUID } from 'node:crypto';
import type { SecurityAuditService } from '../audit/security-audit.service.js';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import { TenantContextResolverService } from '../context/tenant-context-resolver.service.js';
import {
  AuthenticationRequiredException,
  InvalidTenantSelectionException,
  TenantAccessDeniedException,
  TenantContextMissingException,
} from '../context/tenant-context.exceptions.js';
import { sealAuthorizedTenantContext } from '../context/tenant-context.types.js';
import type { TenantMembershipService } from '../membership/tenant-membership.service.js';

describe('TenantContextResolverService', () => {
  const userId = randomUUID();
  const tenantId = randomUUID();
  const otherTenantId = randomUUID();

  function createResolver() {
    const sealed = sealAuthorizedTenantContext({
      userId,
      tenantId,
      tenantSlug: 'org-a',
      tenantStatus: 'ACTIVE',
      membershipId: randomUUID(),
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      correlationId: 'corr-1',
    });

    const membershipService = {
      validateAndCreateContext: jest.fn().mockResolvedValue(sealed),
    } as unknown as TenantMembershipService;

    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;

    return {
      resolver: new TenantContextResolverService(membershipService, audit),
      membershipService,
      audit,
    };
  }

  it('rejects unauthenticated requests with AuthenticationRequiredException', async () => {
    const { resolver, audit } = createResolver();
    await expect(
      resolver.resolveForPrincipal({
        principal: null,
        requestedTenantId: tenantId,
        correlationId: 'corr-unauth',
      }),
    ).rejects.toThrow(AuthenticationRequiredException);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ eventCategory: 'AUTH_MISSING', outcome: 'DENIED' }),
    );
  });

  it('rejects missing, empty, malformed, and mismatched tenant selections', async () => {
    const { resolver, audit } = createResolver();
    const principal: AuthenticatedPrincipal = {
      userId,
      actorType: 'USER',
    };

    await expect(
      resolver.resolveForPrincipal({
        principal,
        correlationId: 'corr-missing-tenant',
      }),
    ).rejects.toThrow(TenantContextMissingException);

    await expect(
      resolver.resolveForPrincipal({
        principal,
        requestedTenantId: '   ',
        hasTenantHeader: true,
        correlationId: 'corr-empty-header',
      }),
    ).rejects.toThrow(InvalidTenantSelectionException);

    await expect(
      resolver.resolveForPrincipal({
        principal,
        requestedTenantId: 'not-a-uuid',
        hasTenantHeader: true,
        correlationId: 'corr-bad-uuid',
      }),
    ).rejects.toThrow(InvalidTenantSelectionException);

    await expect(
      resolver.resolveForPrincipal({
        principal: { ...principal, sessionTenantId: tenantId },
        requestedTenantId: otherTenantId,
        hasTenantHeader: true,
        correlationId: 'corr-mismatch',
      }),
    ).rejects.toThrow(TenantAccessDeniedException);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        reasonCode: 'SESSION_AND_HEADER_TENANT_MISMATCH',
      }),
    );
  });

  it('resolves and validates membership when principal and tenant selection are valid', async () => {
    const { resolver, membershipService, audit } = createResolver();
    const principal: AuthenticatedPrincipal = {
      userId,
      actorType: 'USER',
      sessionTenantId: tenantId,
    };

    const ctx = await resolver.resolveForPrincipal({
      principal,
      correlationId: 'corr-ok',
    });

    expect(ctx.tenantId).toBe(tenantId);
    expect(membershipService.validateAndCreateContext).toHaveBeenCalledWith({
      principal,
      requestedTenantId: tenantId,
      correlationId: 'corr-ok',
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'TENANT_CONTEXT_RESOLVED',
        outcome: 'ALLOWED',
        tenantId,
      }),
    );
  });
});
