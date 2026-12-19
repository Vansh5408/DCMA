import { Injectable } from '@nestjs/common';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import { TenantMembershipService } from '../membership/tenant-membership.service.js';
import {
  AuthenticationRequiredException,
  InvalidTenantSelectionException,
  TenantAccessDeniedException,
  TenantContextMissingException,
} from './tenant-context.exceptions.js';
import { type AuthorizedTenantContext, isValidUuid } from './tenant-context.types.js';

export interface ResolveTenantContextInput {
  readonly principal: AuthenticatedPrincipal | null;
  readonly requestedTenantId?: string | null;
  readonly hasTenantHeader?: boolean;
  readonly correlationId: string;
}

/**
 * Resolves a verified AuthenticatedPrincipal and untrusted tenant selection hint into a
 * sealed, membership-validated AuthorizedTenantContext.
 */
@Injectable()
export class TenantContextResolverService {
  constructor(
    private readonly membershipService: TenantMembershipService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async resolveForPrincipal(input: ResolveTenantContextInput): Promise<AuthorizedTenantContext> {
    const { principal, requestedTenantId, hasTenantHeader, correlationId } = input;

    if (!principal) {
      await this.securityAudit.record({
        eventCategory: 'AUTH_MISSING',
        outcome: 'DENIED',
        reasonCode: 'MISSING_AUTHENTICATED_PRINCIPAL',
        correlationId,
      });
      throw new AuthenticationRequiredException();
    }

    if (!isValidUuid(principal.userId)) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_PRINCIPAL_USER_ID',
        correlationId,
      });
      throw new AuthenticationRequiredException('Authenticated user identity is invalid.');
    }

    const normalizedUserId = principal.userId.toLowerCase();
    const trimmedRequested = requestedTenantId?.trim();

    if (hasTenantHeader && !trimmedRequested) {
      await this.securityAudit.record({
        eventCategory: 'INVALID_TENANT_SELECTION',
        outcome: 'DENIED',
        reasonCode: 'EMPTY_TENANT_HEADER',
        correlationId,
        userId: normalizedUserId,
      });
      throw new InvalidTenantSelectionException();
    }

    if (trimmedRequested !== undefined && !isValidUuid(trimmedRequested)) {
      await this.securityAudit.record({
        eventCategory: 'INVALID_TENANT_SELECTION',
        outcome: 'DENIED',
        reasonCode: 'INVALID_REQUESTED_TENANT_ID',
        correlationId,
        userId: normalizedUserId,
      });
      throw new InvalidTenantSelectionException();
    }

    const sessionTenantId = principal.sessionTenantId?.trim();
    if (principal.sessionTenantId !== undefined && principal.sessionTenantId !== null) {
      if (!sessionTenantId || !isValidUuid(sessionTenantId)) {
        await this.securityAudit.record({
          eventCategory: 'INVALID_TENANT_SELECTION',
          outcome: 'DENIED',
          reasonCode: 'INVALID_SESSION_TENANT_ID',
          correlationId,
          userId: normalizedUserId,
        });
        throw new InvalidTenantSelectionException();
      }
    }

    if (
      sessionTenantId &&
      trimmedRequested &&
      sessionTenantId.toLowerCase() !== trimmedRequested.toLowerCase()
    ) {
      await this.securityAudit.record({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'SESSION_AND_HEADER_TENANT_MISMATCH',
        correlationId,
        userId: normalizedUserId,
        tenantId: sessionTenantId.toLowerCase(),
        requestedTenantId: trimmedRequested.toLowerCase(),
      });
      throw new TenantAccessDeniedException('SESSION_AND_HEADER_TENANT_MISMATCH');
    }

    const effectiveTenantId = (sessionTenantId ?? trimmedRequested)?.toLowerCase() ?? null;
    if (!effectiveTenantId) {
      await this.securityAudit.record({
        eventCategory: 'TENANT_CONTEXT_MISSING',
        outcome: 'DENIED',
        reasonCode: 'MISSING_TENANT_SELECTION',
        correlationId,
        userId: normalizedUserId,
      });
      throw new TenantContextMissingException();
    }

    const context = await this.membershipService.validateAndCreateContext({
      principal,
      requestedTenantId: effectiveTenantId,
      correlationId,
    });

    await this.securityAudit.record({
      eventCategory: 'TENANT_CONTEXT_RESOLVED',
      outcome: 'ALLOWED',
      reasonCode: 'MEMBERSHIP_VERIFIED',
      correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      membershipId: context.membershipId,
    });

    return context;
  }
}
