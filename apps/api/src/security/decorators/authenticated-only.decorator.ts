import { SetMetadata } from '@nestjs/common';

export const IS_AUTHENTICATED_ONLY_KEY = 'dcam:is_authenticated_only';

/**
 * Requires an authenticated User and active AuthSession without requiring an active TenantContext.
 * Used for pre-tenant endpoints such as GET /auth/me, tenant switching, and session management.
 */
export const AuthenticatedOnly = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_AUTHENTICATED_ONLY_KEY, true);
