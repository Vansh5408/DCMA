import { Injectable } from '@nestjs/common';
import { TenantTransactionService } from '../../database/tenant-transaction.service.js';
import type { AuthorizedTenantContext } from '../context/tenant-context.types.js';

export interface EvaluatedMembershipRbac {
  readonly roles: readonly {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly scope: 'SYSTEM' | 'TENANT';
  }[];
  readonly permissions: ReadonlySet<string>;
}

/**
 * Evaluates live tenant-scoped RBAC roles and granular permissions from PostgreSQL
 * under RLS inside TenantTransactionService (never relying solely on JWT claims).
 */
@Injectable()
export class RbacEvaluationService {
  constructor(private readonly tenantTx: TenantTransactionService) {}

  async evaluateForContext(context: AuthorizedTenantContext): Promise<EvaluatedMembershipRbac> {
    return this.tenantTx.withTenantContext(context, async (tx) => {
      const assignments = await tx.membershipRole.findMany({
        where: {
          tenantId: context.tenantId,
          membershipId: context.membershipId,
        },
        include: {
          role: {
            include: {
              rolePermissions: {
                include: {
                  permission: {
                    select: {
                      permissionKey: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      const roles: Array<{
        id: string;
        slug: string;
        name: string;
        scope: 'SYSTEM' | 'TENANT';
      }> = [];
      const permissionSet = new Set<string>();

      for (const assignment of assignments) {
        if (!assignment.role.isSystemRole && assignment.role.tenantId !== context.tenantId) {
          continue;
        }
        roles.push({
          id: assignment.role.id,
          slug: assignment.role.slug,
          name: assignment.role.name,
          scope: assignment.role.scope,
        });
        for (const rp of assignment.role.rolePermissions) {
          permissionSet.add(rp.permission.permissionKey);
        }
      }

      return {
        roles: Object.freeze(roles),
        permissions: permissionSet,
      };
    });
  }

  async getPermissionsForMembership(
    context: AuthorizedTenantContext,
  ): Promise<ReadonlySet<string>> {
    const evaluated = await this.evaluateForContext(context);
    return evaluated.permissions;
  }
}
