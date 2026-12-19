import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '@dcam/contracts';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import { TenantContextService } from '../context/tenant-context.service.js';
import { IS_AUTHENTICATED_ONLY_KEY } from '../decorators/authenticated-only.decorator.js';
import { IS_PUBLIC_ENDPOINT_KEY } from '../decorators/public-endpoint.decorator.js';
import { REQUIRE_ANY_TENANT_MEMBERSHIP_KEY } from '../decorators/require-any-tenant-membership.decorator.js';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator.js';
import { RbacEvaluationService } from '../rbac/rbac-evaluation.service.js';

export const REQUEST_PERMISSIONS_SYMBOL = Symbol('dcam:evaluated_permissions');

export interface RequestWithPermissions {
  [REQUEST_PERMISSIONS_SYMBOL]?: readonly string[];
}

/**
 * Default-deny RBAC guard evaluating live PostgreSQL MembershipRole permissions
 * after AuthenticationGuard and TenantContextGuard succeed.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContextService: TenantContextService,
    private readonly rbacEvaluation: RbacEvaluationService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async canActivate(executionContext: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ENDPOINT_KEY, [
      executionContext.getHandler(),
      executionContext.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const isAuthOnly = this.reflector.getAllAndOverride<boolean>(IS_AUTHENTICATED_ONLY_KEY, [
      executionContext.getHandler(),
      executionContext.getClass(),
    ]);
    if (isAuthOnly) {
      return true;
    }

    const tenantContext = this.tenantContextService.getRequiredContext();
    const request = executionContext
      .switchToHttp()
      .getRequest<RequestWithId & RequestWithPermissions>();

    const requiredPermissions = this.reflector.getAllAndOverride<readonly string[]>(
      REQUIRE_PERMISSIONS_KEY,
      [executionContext.getHandler(), executionContext.getClass()],
    );

    if (requiredPermissions && requiredPermissions.length > 0) {
      const granted = await this.rbacEvaluation.getPermissionsForMembership(tenantContext);
      const missing = requiredPermissions.filter((perm) => !granted.has(perm));

      if (missing.length > 0) {
        await this.securityAudit.record({
          eventCategory: 'RBAC_PERMISSION_DENIED',
          outcome: 'DENIED',
          reasonCode: 'MISSING_REQUIRED_PERMISSION',
          correlationId: tenantContext.correlationId,
          userId: tenantContext.userId,
          tenantId: tenantContext.tenantId,
          membershipId: tenantContext.membershipId,
          resource: request?.path,
          metadata: {
            missingCount: missing.length,
            firstMissing: missing[0] ?? 'unknown',
          },
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'You do not have permission to perform this action.',
        });
      }

      request[REQUEST_PERMISSIONS_SYMBOL] = [...granted];
      return true;
    }

    const allowAnyMember = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_ANY_TENANT_MEMBERSHIP_KEY,
      [executionContext.getHandler(), executionContext.getClass()],
    );
    if (allowAnyMember) {
      return true;
    }

    await this.securityAudit.record({
      eventCategory: 'RBAC_PERMISSION_DENIED',
      outcome: 'DENIED',
      reasonCode: 'MISSING_ROUTE_PERMISSION_POLICY',
      correlationId: tenantContext.correlationId,
      userId: tenantContext.userId,
      tenantId: tenantContext.tenantId,
      membershipId: tenantContext.membershipId,
      resource: request?.path,
    });

    throw new ForbiddenException({
      code: ERROR_CODES.FORBIDDEN,
      message: 'Access denied: route lacks an explicit permission policy.',
    });
  }
}
