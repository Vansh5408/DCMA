import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';

export class AuthenticationRequiredException extends UnauthorizedException {
  constructor(message = 'Authentication is required.') {
    super({
      code: ERROR_CODES.UNAUTHORIZED,
      message,
    });
  }
}

export class TenantContextMissingException extends ForbiddenException {
  constructor(message = 'Active tenant context is required.') {
    super({
      code: ERROR_CODES.FORBIDDEN,
      message,
    });
  }
}

export class InvalidTenantSelectionException extends BadRequestException {
  constructor(message = 'Invalid tenant context identifier.') {
    super({
      code: ERROR_CODES.VALIDATION_ERROR,
      message,
    });
  }
}

/**
 * Intentionally uses a uniform external error message to prevent tenant ID enumeration.
 */
export class TenantAccessDeniedException extends ForbiddenException {
  readonly internalReason: string;

  constructor(internalReason = 'TENANT_ACCESS_DENIED') {
    super({
      code: ERROR_CODES.FORBIDDEN,
      message: 'Access to the requested tenant is denied.',
    });
    this.internalReason = internalReason;
  }
}

export class TenantOwnershipViolationException extends ForbiddenException {
  constructor(message = 'Cross-tenant operation is not permitted.') {
    super({
      code: ERROR_CODES.FORBIDDEN,
      message,
    });
  }
}

export class CrossTenantTransactionConflictException extends ForbiddenException {
  constructor(message = 'Cross-tenant context switching is not permitted within an active scope.') {
    super({
      code: ERROR_CODES.FORBIDDEN,
      message,
    });
  }
}
