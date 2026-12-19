import { randomUUID } from 'node:crypto';
import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { SecurityAuditService } from '../audit/security-audit.service.js';
import type { TenantContextService } from '../context/tenant-context.service.js';
import { sealAuthorizedTenantContext } from '../context/tenant-context.types.js';
import { IS_AUTHENTICATED_ONLY_KEY } from '../decorators/authenticated-only.decorator.js';
import { IS_PUBLIC_ENDPOINT_KEY } from '../decorators/public-endpoint.decorator.js';
import { REQUIRE_ANY_TENANT_MEMBERSHIP_KEY } from '../decorators/require-any-tenant-membership.decorator.js';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator.js';
import { PermissionsGuard } from '../guards/permissions.guard.js';
import type { RbacEvaluationService } from '../rbac/rbac-evaluation.service.js';

describe('PermissionsGuard (Default-Deny RBAC Enforcement)', () => {
  const ctx = sealAuthorizedTenantContext({
    userId: randomUUID(),
    tenantId: randomUUID(),
    tenantSlug: 'acme',
    tenantStatus: 'ACTIVE',
    membershipId: randomUUID(),
    membershipStatus: 'ACTIVE',
    joinedAt: new Date(),
    actorType: 'USER',
    correlationId: 'corr-rbac',
  });

  function createExecutionContext(): ExecutionContext {
    const req = { path: '/api/v1/assets' };
    return {
      getHandler: () => (() => undefined) as unknown,
      getClass: () => class Dummy {} as unknown,
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as unknown as ExecutionContext;
  }

  function buildGuard(opts: { metadata: Record<string, unknown>; grantedPermissions: string[] }) {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => opts.metadata[key]),
    } as unknown as Reflector;

    const tenantContextService = {
      getRequiredContext: jest.fn(() => ctx),
    } as unknown as TenantContextService;

    const rbacEval = {
      getPermissionsForMembership: jest.fn().mockResolvedValue(new Set(opts.grantedPermissions)),
    } as unknown as RbacEvaluationService;

    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;

    return {
      guard: new PermissionsGuard(reflector, tenantContextService, rbacEval, audit),
      audit,
    };
  }

  it('denies access by default when route lacks @RequirePermissions or opt-out metadata', async () => {
    const { guard, audit } = buildGuard({
      metadata: {},
      grantedPermissions: ['assets:read'],
    });

    await expect(guard.canActivate(createExecutionContext())).rejects.toThrow(ForbiddenException);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'RBAC_PERMISSION_DENIED',
        reasonCode: 'MISSING_ROUTE_PERMISSION_POLICY',
      }),
    );
  });

  it('permits routes when user holds all required database permissions and denies missing ones', async () => {
    const allowedHarness = buildGuard({
      metadata: { [REQUIRE_PERMISSIONS_KEY]: ['assets:read', 'assets:move'] },
      grantedPermissions: ['assets:read', 'assets:move', 'racks:read'],
    });
    await expect(allowedHarness.guard.canActivate(createExecutionContext())).resolves.toBe(true);

    const deniedHarness = buildGuard({
      metadata: { [REQUIRE_PERMISSIONS_KEY]: ['assets:read', 'sites:create'] },
      grantedPermissions: ['assets:read'],
    });
    await expect(deniedHarness.guard.canActivate(createExecutionContext())).rejects.toThrow(
      ForbiddenException,
    );
    expect(deniedHarness.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'RBAC_PERMISSION_DENIED',
        reasonCode: 'MISSING_REQUIRED_PERMISSION',
      }),
    );
  });

  it('skips permission evaluation for @PublicEndpoint, @AuthenticatedOnly, and @RequireAnyTenantMembership', async () => {
    const publicGuard = buildGuard({
      metadata: { [IS_PUBLIC_ENDPOINT_KEY]: true },
      grantedPermissions: [],
    });
    await expect(publicGuard.guard.canActivate(createExecutionContext())).resolves.toBe(true);

    const authOnlyGuard = buildGuard({
      metadata: { [IS_AUTHENTICATED_ONLY_KEY]: true },
      grantedPermissions: [],
    });
    await expect(authOnlyGuard.guard.canActivate(createExecutionContext())).resolves.toBe(true);

    const memberOnlyGuard = buildGuard({
      metadata: { [REQUIRE_ANY_TENANT_MEMBERSHIP_KEY]: true },
      grantedPermissions: [],
    });
    await expect(memberOnlyGuard.guard.canActivate(createExecutionContext())).resolves.toBe(true);
  });
});
