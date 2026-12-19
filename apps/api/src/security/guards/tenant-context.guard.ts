import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import { AUTH_PRINCIPAL_RESOLVER, type AuthPrincipalResolver } from '../auth-principal.contract.js';
import { TenantContextResolverService } from '../context/tenant-context-resolver.service.js';
import { InvalidTenantSelectionException } from '../context/tenant-context.exceptions.js';
import { TenantContextService } from '../context/tenant-context.service.js';
import { IS_AUTHENTICATED_ONLY_KEY } from '../decorators/authenticated-only.decorator.js';
import {
  REQUEST_TENANT_CONTEXT_SYMBOL,
  type RequestWithTenantContext,
} from '../decorators/current-tenant.decorator.js';
import {
  REQUEST_PRINCIPAL_SYMBOL,
  type RequestWithPrincipal,
} from '../decorators/current-user.decorator.js';
import { IS_PUBLIC_ENDPOINT_KEY } from '../decorators/public-endpoint.decorator.js';

/**
 * Global fail-closed NestJS guard enforcing authenticated principal resolution and
 * database-verified tenant membership on tenant-scoped routes.
 */
@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH_PRINCIPAL_RESOLVER)
    private readonly principalResolver: AuthPrincipalResolver,
    private readonly resolver: TenantContextResolverService,
    private readonly tenantContextService: TenantContextService,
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

    const request = executionContext
      .switchToHttp()
      .getRequest<RequestWithId & RequestWithTenantContext & RequestWithPrincipal>();

    const correlationId =
      request.requestId ?? this.tenantContextService.getCorrelationId() ?? 'unknown';

    const rawTenantHeader = request.headers['x-tenant-id'];
    if (Array.isArray(rawTenantHeader)) {
      await this.securityAudit.record({
        eventCategory: 'INVALID_TENANT_SELECTION',
        outcome: 'DENIED',
        reasonCode: 'DUPLICATE_TENANT_HEADER',
        correlationId,
      });
      throw new InvalidTenantSelectionException();
    }

    const principal =
      request[REQUEST_PRINCIPAL_SYMBOL] !== undefined
        ? request[REQUEST_PRINCIPAL_SYMBOL]
        : await this.principalResolver.resolvePrincipal(request);

    const hasTenantHeader = typeof rawTenantHeader === 'string';
    const requestedTenantId = typeof rawTenantHeader === 'string' ? rawTenantHeader : undefined;

    const authorizedContext = await this.resolver.resolveForPrincipal({
      principal,
      requestedTenantId,
      hasTenantHeader,
      correlationId,
    });

    request[REQUEST_TENANT_CONTEXT_SYMBOL] = authorizedContext;
    this.tenantContextService.bindRequestContext(authorizedContext);

    return true;
  }
}
