import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import { AuthenticationRequiredException } from '../context/tenant-context.exceptions.js';

export const REQUEST_PRINCIPAL_SYMBOL = Symbol('dcam:authenticated_principal');

export interface RequestWithPrincipal {
  [REQUEST_PRINCIPAL_SYMBOL]?: AuthenticatedPrincipal | null;
}

/**
 * Extracts the verified AuthenticatedPrincipal attached by AuthenticationGuard.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedPrincipal => {
    const request = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = request?.[REQUEST_PRINCIPAL_SYMBOL];
    if (!principal) {
      throw new AuthenticationRequiredException();
    }
    return principal;
  },
);
