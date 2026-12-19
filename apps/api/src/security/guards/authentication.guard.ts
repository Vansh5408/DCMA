import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import { AUTH_PRINCIPAL_RESOLVER, type AuthPrincipalResolver } from '../auth-principal.contract.js';
import { AuthenticationRequiredException } from '../context/tenant-context.exceptions.js';
import {
  REQUEST_PRINCIPAL_SYMBOL,
  type RequestWithPrincipal,
} from '../decorators/current-user.decorator.js';
import { IS_PUBLIC_ENDPOINT_KEY } from '../decorators/public-endpoint.decorator.js';

/**
 * Global authentication guard executing prior to TenantContextGuard and PermissionsGuard.
 * Rejects unauthenticated requests on all routes not decorated with @PublicEndpoint().
 */
@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH_PRINCIPAL_RESOLVER)
    private readonly principalResolver: AuthPrincipalResolver,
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

    const request = executionContext
      .switchToHttp()
      .getRequest<RequestWithId & RequestWithPrincipal>();

    const principal = await this.principalResolver.resolvePrincipal(request);
    if (!principal) {
      await this.securityAudit.record({
        eventCategory: 'AUTH_MISSING',
        outcome: 'DENIED',
        reasonCode: 'MISSING_AUTHENTICATED_PRINCIPAL',
        correlationId: request.requestId ?? 'unknown',
        resource: request.path,
      });
      throw new AuthenticationRequiredException();
    }

    request[REQUEST_PRINCIPAL_SYMBOL] = principal;
    return true;
  }
}
