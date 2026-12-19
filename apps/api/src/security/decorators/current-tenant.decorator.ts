import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import { TenantContextMissingException } from '../context/tenant-context.exceptions.js';
import {
  type AuthorizedTenantContext,
  isAuthorizedTenantContext,
} from '../context/tenant-context.types.js';

export const REQUEST_TENANT_CONTEXT_SYMBOL = Symbol('dcam:authorized_tenant_context');

export interface RequestWithTenantContext {
  [REQUEST_TENANT_CONTEXT_SYMBOL]?: AuthorizedTenantContext;
}

/**
 * Extracts the verified, sealed AuthorizedTenantContext attached by TenantContextGuard.
 * Fails closed if invoked on an unauthenticated or tenantless route.
 */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthorizedTenantContext => {
    const request = ctx.switchToHttp().getRequest<RequestWithTenantContext>();
    const context = request?.[REQUEST_TENANT_CONTEXT_SYMBOL];
    if (!isAuthorizedTenantContext(context)) {
      throw new TenantContextMissingException();
    }
    return context;
  },
);
