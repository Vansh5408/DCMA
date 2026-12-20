import { ForbiddenException, Injectable } from '@nestjs/common';
import { ERROR_CODES, SYSTEM_ROLE_SLUGS } from '@dcam/contracts';
import type { PrismaTransactionClient } from '../../database/tenant-transaction.service.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';
import { RbacEvaluationService } from '../../security/rbac/rbac-evaluation.service.js';

export interface FacilityCallerPolicy {
  readonly isOwner: boolean;
  readonly permissions: ReadonlySet<string>;
  readonly canViewContacts: boolean;
  readonly restrictedSiteIds: readonly string[] | null;
}

@Injectable()
export class FacilitiesAccessService {
  constructor(
    private readonly rbacEvaluation: RbacEvaluationService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async resolveCallerPolicy(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
  ): Promise<FacilityCallerPolicy> {
    const evaluated = await this.rbacEvaluation.evaluateForContext(context);
    const isOwner = evaluated.roles.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER);
    const canViewContacts = isOwner || evaluated.permissions.has('sites:contacts:read');

    if (isOwner) {
      return {
        isOwner: true,
        permissions: evaluated.permissions,
        canViewContacts: true,
        restrictedSiteIds: null,
      };
    }

    const assignmentDelegate = (
      tx as unknown as {
        membershipSiteAssignment?: {
          findMany: (args: {
            where: { tenantId: string; membershipId: string };
            select: { siteId: true };
          }) => Promise<Array<{ siteId: string }>>;
        };
      }
    ).membershipSiteAssignment;

    if (!assignmentDelegate || typeof assignmentDelegate.findMany !== 'function') {
      return {
        isOwner: false,
        permissions: evaluated.permissions,
        canViewContacts,
        restrictedSiteIds: null,
      };
    }

    const rows = await assignmentDelegate.findMany({
      where: {
        tenantId: context.tenantId,
        membershipId: context.membershipId,
      },
      select: { siteId: true },
    });

    return {
      isOwner: false,
      permissions: evaluated.permissions,
      canViewContacts,
      restrictedSiteIds: rows.length > 0 ? rows.map((r) => r.siteId) : null,
    };
  }

  async assertSiteAccess(
    context: AuthorizedTenantContext,
    policy: FacilityCallerPolicy,
    siteId: string,
    resourcePath: string,
  ): Promise<void> {
    if (policy.isOwner || policy.restrictedSiteIds === null) {
      return;
    }

    if (policy.restrictedSiteIds.includes(siteId)) {
      return;
    }

    await this.securityAudit.record({
      eventCategory: 'FACILITY_ACCESS_DENIED',
      outcome: 'DENIED',
      reasonCode: 'SITE_ASSIGNMENT_SCOPE_RESTRICTED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      membershipId: context.membershipId,
      resource: resourcePath,
      metadata: {
        requestedSiteId: siteId,
      },
    });

    throw new ForbiddenException({
      code: ERROR_CODES.FORBIDDEN,
      message: 'Your membership is restricted to specific assigned data center sites.',
    });
  }
}
