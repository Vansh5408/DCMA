import { Injectable } from '@nestjs/common';
import { TenantTransactionService } from '../../database/tenant-transaction.service.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import {
  AuthenticationRequiredException,
  InvalidTenantSelectionException,
  TenantAccessDeniedException,
} from '../context/tenant-context.exceptions.js';
import {
  type AuthorizedTenantContext,
  isValidUuid,
  sealAuthorizedTenantContext,
} from '../context/tenant-context.types.js';

export interface ValidateTenantMembershipInput {
  readonly principal: AuthenticatedPrincipal;
  readonly requestedTenantId: string;
  readonly correlationId: string;
}

/**
 * Validates that an authenticated user holds an active, non-revoked membership in the requested tenant
 * inside an RLS-scoped PostgreSQL transaction using the existing TenantMembership model.
 */
@Injectable()
export class TenantMembershipService {
  constructor(
    private readonly tenantTx: TenantTransactionService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async validateAndCreateContext(
    input: ValidateTenantMembershipInput,
  ): Promise<AuthorizedTenantContext> {
    const { principal, requestedTenantId, correlationId } = input;

    if (!isValidUuid(principal.userId)) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_PRINCIPAL_USER_ID',
        correlationId,
      });
      throw new AuthenticationRequiredException('Authenticated user identity is invalid.');
    }

    if (!isValidUuid(requestedTenantId)) {
      await this.securityAudit.record({
        eventCategory: 'INVALID_TENANT_SELECTION',
        outcome: 'DENIED',
        reasonCode: 'INVALID_TENANT_ID_FORMAT',
        correlationId,
        userId: principal.userId,
      });
      throw new InvalidTenantSelectionException();
    }

    const userId = principal.userId.toLowerCase();
    const tenantId = requestedTenantId.toLowerCase();

    if (principal.userStatus && principal.userStatus !== 'ACTIVE') {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: `PRINCIPAL_USER_${principal.userStatus}`,
        correlationId,
        userId,
        requestedTenantId: tenantId,
      });
      throw new TenantAccessDeniedException(`PRINCIPAL_USER_${principal.userStatus}`);
    }

    return this.tenantTx.executeScopedVerificationTransaction(
      { userId, tenantId, correlationId },
      async (tx) => {
        const memberships = await tx.tenantMembership.findMany({
          where: { tenantId, userId },
          include: {
            tenant: {
              select: {
                id: true,
                slug: true,
                status: true,
              },
            },
            user: {
              select: {
                id: true,
                status: true,
              },
            },
          },
        });

        if (memberships.length === 0) {
          const tenant = await tx.tenant.findUnique({
            where: { id: tenantId },
            select: { id: true },
          });

          if (!tenant) {
            await this.securityAudit.record({
              eventCategory: 'INVALID_TENANT_SELECTION',
              outcome: 'DENIED',
              reasonCode: 'UNKNOWN_TENANT',
              correlationId,
              userId,
              requestedTenantId: tenantId,
            });
            throw new TenantAccessDeniedException('UNKNOWN_TENANT');
          }

          await this.securityAudit.record({
            eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
            outcome: 'DENIED',
            reasonCode: 'UNAUTHORIZED_TENANT_MEMBERSHIP',
            correlationId,
            userId,
            requestedTenantId: tenantId,
          });
          throw new TenantAccessDeniedException('UNAUTHORIZED_TENANT_MEMBERSHIP');
        }

        if (memberships.length > 1) {
          await this.securityAudit.record({
            eventCategory: 'AUTHORIZATION_FAILURE',
            outcome: 'DENIED',
            reasonCode: 'DUPLICATE_MEMBERSHIP_ANOMALY',
            correlationId,
            userId,
            requestedTenantId: tenantId,
          });
          throw new TenantAccessDeniedException('DUPLICATE_MEMBERSHIP_ANOMALY');
        }

        const [membership] = memberships;
        if (!membership) {
          throw new TenantAccessDeniedException('MEMBERSHIP_NOT_FOUND');
        }

        if (
          membership.tenantId.toLowerCase() !== tenantId ||
          membership.userId.toLowerCase() !== userId
        ) {
          await this.securityAudit.record({
            eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
            outcome: 'DENIED',
            reasonCode: 'MEMBERSHIP_IDENTITY_MISMATCH',
            correlationId,
            userId,
            tenantId,
            requestedTenantId: membership.tenantId,
            membershipId: membership.id,
          });
          throw new TenantAccessDeniedException('MEMBERSHIP_IDENTITY_MISMATCH');
        }

        if (membership.user.status !== 'ACTIVE') {
          await this.securityAudit.record({
            eventCategory: 'AUTHORIZATION_FAILURE',
            outcome: 'DENIED',
            reasonCode: `USER_${membership.user.status}`,
            correlationId,
            userId,
            requestedTenantId: tenantId,
            membershipId: membership.id,
          });
          throw new TenantAccessDeniedException(`USER_${membership.user.status}`);
        }

        if (membership.tenant.status !== 'ACTIVE') {
          await this.securityAudit.record({
            eventCategory: 'AUTHORIZATION_FAILURE',
            outcome: 'DENIED',
            reasonCode: `TENANT_${membership.tenant.status}`,
            correlationId,
            userId,
            requestedTenantId: tenantId,
            membershipId: membership.id,
          });
          throw new TenantAccessDeniedException(`TENANT_${membership.tenant.status}`);
        }

        if (membership.status === 'REVOKED') {
          await this.securityAudit.record({
            eventCategory: 'REVOKED_MEMBERSHIP_ACCESS',
            outcome: 'DENIED',
            reasonCode: 'MEMBERSHIP_REVOKED',
            correlationId,
            userId,
            requestedTenantId: tenantId,
            membershipId: membership.id,
          });
          throw new TenantAccessDeniedException('MEMBERSHIP_REVOKED');
        }

        if (membership.status !== 'ACTIVE') {
          await this.securityAudit.record({
            eventCategory: 'INACTIVE_MEMBERSHIP_ACCESS',
            outcome: 'DENIED',
            reasonCode: `MEMBERSHIP_${membership.status}`,
            correlationId,
            userId,
            requestedTenantId: tenantId,
            membershipId: membership.id,
          });
          throw new TenantAccessDeniedException(`MEMBERSHIP_${membership.status}`);
        }

        if (!membership.joinedAt) {
          await this.securityAudit.record({
            eventCategory: 'INACTIVE_MEMBERSHIP_ACCESS',
            outcome: 'DENIED',
            reasonCode: 'MEMBERSHIP_MISSING_JOINED_AT',
            correlationId,
            userId,
            requestedTenantId: tenantId,
            membershipId: membership.id,
          });
          throw new TenantAccessDeniedException('MEMBERSHIP_MISSING_JOINED_AT');
        }

        return sealAuthorizedTenantContext({
          userId,
          tenantId,
          tenantSlug: membership.tenant.slug,
          tenantStatus: membership.tenant.status,
          membershipId: membership.id,
          membershipStatus: membership.status,
          joinedAt: membership.joinedAt,
          actorType: principal.actorType,
          roles: principal.roles,
          permissions: principal.permissions,
          correlationId,
          authSessionId: principal.authSessionId,
        });
      },
    );
  }
}
