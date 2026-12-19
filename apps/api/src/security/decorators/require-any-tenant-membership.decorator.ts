import { SetMetadata } from '@nestjs/common';

export const REQUIRE_ANY_TENANT_MEMBERSHIP_KEY = 'dcam:require_any_tenant_membership';

/**
 * Allows access to any active TenantMembership in the active tenant when no granular RBAC
 * permission applies yet (e.g., core tenant isolation verification endpoints).
 */
export const RequireAnyTenantMembership = (): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRE_ANY_TENANT_MEMBERSHIP_KEY, true);
