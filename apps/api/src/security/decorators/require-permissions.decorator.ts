import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '@dcam/contracts';

export const REQUIRE_PERMISSIONS_KEY = 'dcam:require_permissions';

/**
 * Enforces that the active organization membership holds ALL specified permissions
 * evaluated from PostgreSQL RBAC tables (membership_roles -> role_permissions -> permissions).
 */
export const RequirePermissions = (
  ...permissions: readonly (PermissionKey | (string & {}))[]
): MethodDecorator & ClassDecorator => SetMetadata(REQUIRE_PERMISSIONS_KEY, permissions);
