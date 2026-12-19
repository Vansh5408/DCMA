import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateCustomRoleRequest,
  ERROR_CODES,
  type PermissionSummary,
  type RoleSummary,
  SYSTEM_ROLE_SLUGS,
} from '@dcam/contracts';
import { PrismaService } from '../../database/prisma.service.js';
import { TenantTransactionService } from '../../database/tenant-transaction.service.js';
import type { MembershipStatus } from '../../generated/prisma/enums.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import {
  type AuthorizedTenantContext,
  isValidUuid,
} from '../../security/context/tenant-context.types.js';

const RESERVED_SYSTEM_SLUGS = new Set<string>(Object.values(SYSTEM_ROLE_SLUGS));

interface VerifiedMembershipRow {
  membership_id: string;
  user_id: string;
  tenant_id: string;
  membership_status: MembershipStatus;
}

@Injectable()
export class RbacService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly tenantTx: TenantTransactionService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async listPermissions(): Promise<PermissionSummary[]> {
    this.prismaService.ensureConfigured();
    const rows = await this.prismaService.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });

    return rows.map((row) => ({
      id: row.id,
      permissionKey: row.permissionKey,
      module: row.module,
      action: row.action,
      description: row.description,
    }));
  }

  async listRoles(context: AuthorizedTenantContext): Promise<RoleSummary[]> {
    return this.tenantTx.withTenantContext(context, async (tx) => {
      const roles = await tx.role.findMany({
        where: {
          OR: [
            { isSystemRole: true, tenantId: null },
            { isSystemRole: false, tenantId: context.tenantId },
          ],
        },
        include: {
          rolePermissions: {
            include: {
              permission: {
                select: { permissionKey: true },
              },
            },
          },
        },
        orderBy: [{ isSystemRole: 'desc' }, { name: 'asc' }],
      });

      return roles.map((role) => ({
        id: role.id,
        tenantId: role.tenantId,
        slug: role.slug,
        name: role.name,
        description: role.description,
        scope: role.scope,
        isSystemRole: role.isSystemRole,
        permissionKeys: role.rolePermissions.map((rp) => rp.permission.permissionKey).sort(),
      }));
    });
  }

  async createCustomRole(
    context: AuthorizedTenantContext,
    input: CreateCustomRoleRequest,
  ): Promise<RoleSummary> {
    const slug = input.slug.trim().toLowerCase();
    if (RESERVED_SYSTEM_SLUGS.has(slug)) {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: 'Custom role slug cannot shadow a built-in system role.',
      });
    }

    const requestedKeys = [...new Set(input.permissionKeys.map((k) => k.trim()))];

    const created = await this.tenantTx.withTenantContext(context, async (tx) => {
      const existing = await tx.role.findFirst({
        where: { tenantId: context.tenantId, slug },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'A custom role with this slug already exists in the organization.',
        });
      }

      const permissions = await tx.permission.findMany({
        where: { permissionKey: { in: requestedKeys } },
      });

      if (permissions.length !== requestedKeys.length) {
        const foundSet = new Set(permissions.map((p) => p.permissionKey));
        const unknown = requestedKeys.filter((k) => !foundSet.has(k));
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'One or more permission keys are invalid.',
          details: unknown.map((key) => ({
            field: 'permissionKeys',
            reason: `Unknown permission key: ${key}`,
          })),
        });
      }

      const role = await tx.role.create({
        data: {
          tenantId: context.tenantId,
          slug,
          name: input.name.trim(),
          description: input.description.trim(),
          scope: 'TENANT',
          isSystemRole: false,
        },
      });

      await tx.rolePermission.createMany({
        data: permissions.map((perm) => ({
          roleId: role.id,
          permissionId: perm.id,
          tenantId: context.tenantId,
        })),
      });

      return {
        id: role.id,
        tenantId: role.tenantId,
        slug: role.slug,
        name: role.name,
        description: role.description,
        scope: role.scope,
        isSystemRole: role.isSystemRole,
        permissionKeys: permissions.map((p) => p.permissionKey).sort(),
      };
    });

    await this.securityAudit.record({
      eventCategory: 'RBAC_ROLE_CHANGED',
      outcome: 'ALLOWED',
      reasonCode: 'CUSTOM_ROLE_CREATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      metadata: {
        roleId: created.id,
        slug: created.slug,
        permissionCount: created.permissionKeys.length,
      },
    });

    return created;
  }

  async assignMembershipRoles(
    context: AuthorizedTenantContext,
    membershipId: string,
    roleIds: readonly string[],
  ): Promise<{ membershipId: string; assignedRoleIds: string[] }> {
    if (!isValidUuid(membershipId)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid membership identifier.',
      });
    }

    const uniqueRoleIds = [...new Set(roleIds.map((id) => id.toLowerCase()))];
    if (uniqueRoleIds.length === 0 || uniqueRoleIds.some((id) => !isValidUuid(id))) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'At least one valid roleId UUID is required.',
      });
    }

    const targetMembershipId = membershipId.toLowerCase();

    await this.tenantTx.withTenantContext(context, async (tx) => {
      const targetMemberships = await tx.$queryRaw<VerifiedMembershipRow[]>`
        SELECT membership_id, user_id, tenant_id, membership_status::text
        FROM public.dcam_verify_tenant_membership_in_active_tenant(${targetMembershipId}::uuid)
      `;
      const targetMembership = targetMemberships[0];

      if (!targetMembership || targetMembership.tenant_id !== context.tenantId) {
        await this.securityAudit.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'TARGET_MEMBERSHIP_NOT_IN_TENANT',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
        });
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Organization membership was not found in the active tenant.',
        });
      }

      const validRoles = await tx.role.findMany({
        where: {
          id: { in: uniqueRoleIds },
          OR: [
            { isSystemRole: true, tenantId: null },
            { isSystemRole: false, tenantId: context.tenantId },
          ],
        },
        select: { id: true, tenantId: true, isSystemRole: true },
      });

      if (validRoles.length !== uniqueRoleIds.length) {
        await this.securityAudit.record({
          eventCategory: 'RBAC_ROLE_CHANGED',
          outcome: 'DENIED',
          reasonCode: 'INVALID_OR_CROSS_TENANT_ROLE_ASSIGNMENT',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
        });
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'One or more specified roles do not belong to this tenant.',
        });
      }

      await tx.membershipRole.deleteMany({
        where: {
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
        },
      });

      await tx.membershipRole.createMany({
        data: validRoles.map((role) => ({
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
          roleId: role.id,
          assignedByUserId: context.userId,
        })),
      });
    });

    await this.securityAudit.record({
      eventCategory: 'RBAC_ROLE_CHANGED',
      outcome: 'ALLOWED',
      reasonCode: 'MEMBERSHIP_ROLES_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      membershipId: targetMembershipId,
      metadata: {
        roleCount: uniqueRoleIds.length,
      },
    });

    return {
      membershipId: targetMembershipId,
      assignedRoleIds: uniqueRoleIds,
    };
  }
}
