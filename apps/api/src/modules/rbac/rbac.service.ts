import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  type CreateCustomRoleRequest,
  type DeleteCustomRoleResponse,
  ERROR_CODES,
  type OrganizationPermissionsPayload,
  type OrganizationRoleSummary,
  type PermissionSummary,
  type RoleSummary,
  SYSTEM_ROLE_SLUGS,
  type UpdateCustomRoleRequest,
} from '@dcam/contracts';
import { PrismaService } from '../../database/prisma.service.js';
import {
  type PrismaTransactionClient,
  TenantTransactionService,
} from '../../database/tenant-transaction.service.js';
import type { MembershipStatus, RoleScope } from '../../generated/prisma/enums.js';
import { OrganizationAuditService } from '../../security/audit/organization-audit.service.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import {
  type AuthorizedTenantContext,
  isValidUuid,
} from '../../security/context/tenant-context.types.js';
import { RbacEvaluationService } from '../../security/rbac/rbac-evaluation.service.js';

const RESERVED_SYSTEM_SLUGS = new Set<string>(Object.values(SYSTEM_ROLE_SLUGS));

interface VerifiedMembershipRow {
  membership_id: string;
  user_id: string;
  tenant_id: string;
  membership_status: MembershipStatus;
}

export interface ValidatedRoleSelection {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly scope: RoleScope;
  readonly isSystemRole: boolean;
  readonly permissionKeys: string[];
}

export interface CallerAuthorizationSummary {
  readonly roles: readonly string[];
  readonly permissionSet: ReadonlySet<string>;
  readonly isOwner: boolean;
}

@Injectable()
export class RbacService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly tenantTx: TenantTransactionService,
    private readonly securityAudit: SecurityAuditService,
    @Optional() private readonly rbacEvaluation?: RbacEvaluationService,
    @Optional() private readonly orgAudit?: OrganizationAuditService,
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

  async getOrganizationPermissionsForCaller(
    context: AuthorizedTenantContext,
  ): Promise<OrganizationPermissionsPayload> {
    const [catalog, callerAuth] = await Promise.all([
      this.listPermissions(),
      this.getCallerAuthorization(context),
    ]);

    const delegablePermissionKeys = callerAuth.isOwner
      ? catalog.map((p) => p.permissionKey).sort()
      : [...callerAuth.permissionSet].sort();

    return {
      catalog,
      delegablePermissionKeys,
      callerIsOwner: callerAuth.isOwner,
    };
  }

  async listRoles(context: AuthorizedTenantContext): Promise<RoleSummary[]> {
    const roles = await this.listOrganizationRoles(context);
    return roles.map(({ assignedMemberCount: _count, ...base }) => base);
  }

  async listOrganizationRoles(
    context: AuthorizedTenantContext,
  ): Promise<OrganizationRoleSummary[]> {
    return this.tenantTx.withTenantContext(context, async (tx) => {
      const [roles, assignmentRows] = await Promise.all([
        tx.role.findMany({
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
        }),
        tx.membershipRole.findMany({
          where: { tenantId: context.tenantId },
          select: { roleId: true },
        }),
      ]);

      const countByRoleId = new Map<string, number>();
      for (const row of assignmentRows) {
        countByRoleId.set(row.roleId, (countByRoleId.get(row.roleId) ?? 0) + 1);
      }

      return roles.map((role) => ({
        id: role.id,
        tenantId: role.tenantId,
        slug: role.slug,
        name: role.name,
        description: role.description,
        scope: role.scope,
        isSystemRole: role.isSystemRole,
        permissionKeys: role.rolePermissions.map((rp) => rp.permission.permissionKey).sort(),
        assignedMemberCount: countByRoleId.get(role.id) ?? 0,
      }));
    });
  }

  async getOrganizationRole(
    context: AuthorizedTenantContext,
    roleId: string,
  ): Promise<OrganizationRoleSummary> {
    if (!isValidUuid(roleId)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid role identifier.',
      });
    }

    const normalizedRoleId = roleId.toLowerCase();

    return this.tenantTx.withTenantContext(context, async (tx) => {
      const [role, assignmentRows] = await Promise.all([
        tx.role.findFirst({
          where: {
            id: normalizedRoleId,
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
        }),
        tx.membershipRole.findMany({
          where: { tenantId: context.tenantId, roleId: normalizedRoleId },
          select: { roleId: true },
        }),
      ]);

      if (!role) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Role was not found in this organization.',
        });
      }

      return {
        id: role.id,
        tenantId: role.tenantId,
        slug: role.slug,
        name: role.name,
        description: role.description,
        scope: role.scope,
        isSystemRole: role.isSystemRole,
        permissionKeys: role.rolePermissions.map((rp) => rp.permission.permissionKey).sort(),
        assignedMemberCount: assignmentRows.length,
      };
    });
  }

  async createCustomRole(
    context: AuthorizedTenantContext,
    input: CreateCustomRoleRequest,
  ): Promise<RoleSummary> {
    const slug = input.slug.trim().toLowerCase();
    const trimmedName = input.name.trim();
    if (RESERVED_SYSTEM_SLUGS.has(slug)) {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: 'Custom role slug cannot shadow a built-in system role.',
      });
    }

    const requestedKeys = [...new Set(input.permissionKeys.map((k) => k.trim()))];
    const callerAuth = await this.getCallerAuthorization(context);
    await this.assertPermissionDelegationAllowed(
      context,
      callerAuth,
      requestedKeys,
      'CUSTOM_ROLE_CREATE_PRIVILEGE_ESCALATION',
    );

    const created = await this.tenantTx.withTenantContext(context, async (tx) => {
      const existingRoles = await tx.role.findMany({
        where: { tenantId: context.tenantId },
        select: { id: true, slug: true, name: true },
      });

      const normalizedTargetName = trimmedName.toLowerCase();
      if (existingRoles.some((r) => r.slug.toLowerCase() === slug)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'A custom role with this slug already exists in the organization.',
        });
      }
      if (existingRoles.some((r) => r.name.trim().toLowerCase() === normalizedTargetName)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'A custom role with this name already exists in the organization.',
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
          name: trimmedName,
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

      const sortedKeys = permissions.map((p) => p.permissionKey).sort();
      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetRoleId: role.id,
        eventCategory: 'RBAC_ROLE_CREATED',
        outcome: 'ALLOWED',
        reasonCode: 'CUSTOM_ROLE_CREATED',
        correlationId: context.correlationId,
        resource: `roles:${role.id}`,
        metadata: {
          slug: role.slug,
          name: role.name,
          permissionCount: sortedKeys.length,
        },
      });

      return {
        id: role.id,
        tenantId: role.tenantId,
        slug: role.slug,
        name: role.name,
        description: role.description,
        scope: role.scope,
        isSystemRole: role.isSystemRole,
        permissionKeys: sortedKeys,
      };
    });

    await this.securityAudit.record({
      eventCategory: 'RBAC_ROLE_CREATED',
      outcome: 'ALLOWED',
      reasonCode: 'CUSTOM_ROLE_CREATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetRoleId: created.id,
      metadata: {
        roleId: created.id,
        slug: created.slug,
        permissionCount: created.permissionKeys.length,
      },
    });

    return created;
  }

  async updateCustomRole(
    context: AuthorizedTenantContext,
    roleId: string,
    input: UpdateCustomRoleRequest,
  ): Promise<OrganizationRoleSummary> {
    if (!isValidUuid(roleId)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid role identifier.',
      });
    }

    if (
      input.name === undefined &&
      input.description === undefined &&
      input.permissionKeys === undefined
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one field to update on the custom role.',
      });
    }

    const normalizedRoleId = roleId.toLowerCase();
    const callerAuth = await this.getCallerAuthorization(context);
    const requestedKeys =
      input.permissionKeys !== undefined
        ? [...new Set(input.permissionKeys.map((k) => k.trim()))]
        : undefined;

    if (requestedKeys !== undefined) {
      await this.assertPermissionDelegationAllowed(
        context,
        callerAuth,
        requestedKeys,
        'CUSTOM_ROLE_UPDATE_PRIVILEGE_ESCALATION',
        normalizedRoleId,
      );
    }

    const updated = await this.tenantTx.withTenantContext(context, async (tx) => {
      const existingRole = await tx.role.findFirst({
        where: {
          id: normalizedRoleId,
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
      });

      if (!existingRole) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Role was not found in this organization.',
        });
      }

      if (existingRole.isSystemRole) {
        await this.securityAudit.record({
          eventCategory: 'RBAC_ROLE_UPDATED',
          outcome: 'DENIED',
          reasonCode: 'SYSTEM_ROLE_IMMUTABLE',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          targetRoleId: existingRole.id,
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Built-in system roles cannot be modified.',
        });
      }

      const nextName = input.name !== undefined ? input.name.trim() : existingRole.name;
      if (input.name !== undefined && nextName.toLowerCase() !== existingRole.name.toLowerCase()) {
        const siblingRoles = await tx.role.findMany({
          where: { tenantId: context.tenantId },
          select: { id: true, name: true },
        });
        const duplicateName = siblingRoles.find(
          (r) => r.id !== existingRole.id && r.name.trim().toLowerCase() === nextName.toLowerCase(),
        );
        if (duplicateName) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'Another custom role with this name already exists in the organization.',
          });
        }
      }

      let finalPermissionKeys = existingRole.rolePermissions
        .map((rp) => rp.permission.permissionKey)
        .sort();

      if (requestedKeys !== undefined) {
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

        await tx.rolePermission.deleteMany({
          where: { roleId: existingRole.id, tenantId: context.tenantId },
        });
        await tx.rolePermission.createMany({
          data: permissions.map((perm) => ({
            roleId: existingRole.id,
            permissionId: perm.id,
            tenantId: context.tenantId,
          })),
        });
        finalPermissionKeys = permissions.map((p) => p.permissionKey).sort();
      }

      const updatedRole = await tx.role.update({
        where: { id: existingRole.id },
        data: {
          name: nextName,
          description:
            input.description !== undefined ? input.description.trim() : existingRole.description,
        },
      });

      const assignedRows = await tx.membershipRole.findMany({
        where: { tenantId: context.tenantId, roleId: existingRole.id },
        select: { roleId: true },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetRoleId: updatedRole.id,
        eventCategory: 'RBAC_ROLE_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'CUSTOM_ROLE_UPDATED',
        correlationId: context.correlationId,
        resource: `roles:${updatedRole.id}`,
        metadata: {
          name: updatedRole.name,
          permissionCount: finalPermissionKeys.length,
        },
      });

      return {
        id: updatedRole.id,
        tenantId: updatedRole.tenantId,
        slug: updatedRole.slug,
        name: updatedRole.name,
        description: updatedRole.description,
        scope: updatedRole.scope,
        isSystemRole: updatedRole.isSystemRole,
        permissionKeys: finalPermissionKeys,
        assignedMemberCount: assignedRows.length,
      };
    });

    await this.securityAudit.record({
      eventCategory: 'RBAC_ROLE_UPDATED',
      outcome: 'ALLOWED',
      reasonCode: 'CUSTOM_ROLE_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetRoleId: updated.id,
      metadata: {
        roleId: updated.id,
        permissionCount: updated.permissionKeys.length,
      },
    });

    return updated;
  }

  async deleteCustomRole(
    context: AuthorizedTenantContext,
    roleId: string,
    migrateToRoleId?: string,
  ): Promise<DeleteCustomRoleResponse> {
    if (!isValidUuid(roleId)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid role identifier.',
      });
    }

    const normalizedRoleId = roleId.toLowerCase();
    const normalizedMigrateRoleId = migrateToRoleId ? migrateToRoleId.toLowerCase() : undefined;

    if (normalizedMigrateRoleId !== undefined) {
      if (!isValidUuid(normalizedMigrateRoleId)) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Invalid migration role identifier.',
        });
      }
      if (normalizedMigrateRoleId === normalizedRoleId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Migration role cannot be the role being deleted.',
        });
      }
    }

    const callerAuth = await this.getCallerAuthorization(context);

    const result = await this.tenantTx.withTenantContext(context, async (tx) => {
      const targetRole = await tx.role.findFirst({
        where: {
          id: normalizedRoleId,
          OR: [
            { isSystemRole: true, tenantId: null },
            { isSystemRole: false, tenantId: context.tenantId },
          ],
        },
        select: { id: true, slug: true, name: true, isSystemRole: true },
      });

      if (!targetRole) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Role was not found in this organization.',
        });
      }

      if (targetRole.isSystemRole) {
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Built-in system roles cannot be deleted.',
        });
      }

      const assignedRows = await tx.membershipRole.findMany({
        where: { tenantId: context.tenantId, roleId: targetRole.id },
        select: { id: true, membershipId: true },
      });

      if (assignedRows.length > 0) {
        if (!normalizedMigrateRoleId) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message:
              'This custom role is assigned to active members. Specify migrateToRoleId to migrate members before deletion.',
          });
        }

        const validatedReplacement = await this.validateDelegableRolesInTx(
          tx,
          context,
          callerAuth,
          [normalizedMigrateRoleId],
          {
            forbidOwnerRole: true,
            escalationReason: 'ROLE_DELETE_MIGRATION_PRIVILEGE_ESCALATION',
          },
        );
        const replacement = validatedReplacement[0];
        if (!replacement) {
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_ERROR,
            message: 'Replacement role was not found in this organization.',
          });
        }

        const affectedMembershipIds = [...new Set(assignedRows.map((row) => row.membershipId))];
        const existingTargetLinks = await tx.membershipRole.findMany({
          where: {
            tenantId: context.tenantId,
            membershipId: { in: affectedMembershipIds },
            roleId: replacement.id,
          },
          select: { membershipId: true },
        });
        const alreadyLinked = new Set(existingTargetLinks.map((row) => row.membershipId));
        const toAssign = affectedMembershipIds.filter((id) => !alreadyLinked.has(id));

        await tx.membershipRole.deleteMany({
          where: { tenantId: context.tenantId, roleId: targetRole.id },
        });

        if (toAssign.length > 0) {
          await tx.membershipRole.createMany({
            data: toAssign.map((membershipId) => ({
              tenantId: context.tenantId,
              membershipId,
              roleId: replacement.id,
              assignedByUserId: context.userId,
            })),
          });
        }
      }

      await tx.rolePermission.deleteMany({
        where: { roleId: targetRole.id, tenantId: context.tenantId },
      });
      await tx.role.delete({
        where: { id: targetRole.id },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetRoleId: targetRole.id,
        eventCategory: 'RBAC_ROLE_DELETED',
        outcome: 'ALLOWED',
        reasonCode: 'CUSTOM_ROLE_DELETED',
        correlationId: context.correlationId,
        resource: `roles:${targetRole.id}`,
        metadata: {
          deletedRoleSlug: targetRole.slug,
          migratedMembershipCount: assignedRows.length,
          migratedToRoleId: assignedRows.length > 0 ? (normalizedMigrateRoleId ?? null) : null,
        },
      });

      return {
        deletedRoleId: targetRole.id,
        migratedMembershipCount: assignedRows.length,
        migratedToRoleId: assignedRows.length > 0 ? (normalizedMigrateRoleId ?? null) : null,
      };
    });

    await this.securityAudit.record({
      eventCategory: 'RBAC_ROLE_DELETED',
      outcome: 'ALLOWED',
      reasonCode: 'CUSTOM_ROLE_DELETED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetRoleId: result.deletedRoleId,
      metadata: {
        migratedMembershipCount: result.migratedMembershipCount,
        migratedToRoleId: result.migratedToRoleId,
      },
    });

    return result;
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
    if (targetMembershipId === context.membershipId.toLowerCase()) {
      await this.securityAudit.record({
        eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'SELF_ROLE_MODIFICATION_FORBIDDEN',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: targetMembershipId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'You cannot modify your own organization role assignments.',
      });
    }

    const callerAuth = await this.getCallerAuthorization(context);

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

      if (targetMembership.membership_status === 'REVOKED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot update roles for a revoked organization membership.',
        });
      }

      const [tenantRecord, currentTargetRoles] = await Promise.all([
        tx.tenant.findUnique({
          where: { id: context.tenantId },
          select: { ownerMembershipId: true },
        }),
        tx.membershipRole.findMany({
          where: {
            tenantId: context.tenantId,
            membershipId: targetMembershipId,
          },
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: {
                    permission: {
                      select: { permissionKey: true },
                    },
                  },
                },
              },
            },
          },
        }),
      ]);

      const targetExistingPermSet = new Set<string>();
      let targetHasOwnerRole = tenantRecord?.ownerMembershipId === targetMembershipId;
      for (const link of currentTargetRoles) {
        if (link.role.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER) {
          targetHasOwnerRole = true;
        }
        for (const rp of link.role.rolePermissions) {
          targetExistingPermSet.add(rp.permission.permissionKey);
        }
      }

      if (!callerAuth.isOwner) {
        if (targetHasOwnerRole) {
          await this.securityAudit.record({
            eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
            outcome: 'DENIED',
            reasonCode: 'NON_OWNER_CANNOT_MODIFY_OWNER_ROLES',
            correlationId: context.correlationId,
            userId: context.userId,
            tenantId: context.tenantId,
            membershipId: targetMembershipId,
          });
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'Only an organization owner may adjust roles for an organization owner.',
          });
        }

        const higherPermissions = [...targetExistingPermSet].filter(
          (perm) => !callerAuth.permissionSet.has(perm),
        );
        if (higherPermissions.length > 0) {
          await this.securityAudit.record({
            eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
            outcome: 'DENIED',
            reasonCode: 'CANNOT_MODIFY_HIGHER_AUTHORITY_MEMBER',
            correlationId: context.correlationId,
            userId: context.userId,
            tenantId: context.tenantId,
            membershipId: targetMembershipId,
          });
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'You cannot modify roles of a member holding higher privileges than yours.',
          });
        }
      }

      const validatedRoles = await this.validateDelegableRolesInTx(
        tx,
        context,
        callerAuth,
        uniqueRoleIds,
        {
          forbidOwnerRole: !targetHasOwnerRole,
          escalationReason: 'MEMBERSHIP_ROLE_ASSIGNMENT_PRIVILEGE_ESCALATION',
          targetMembershipId,
        },
      );

      if (
        targetHasOwnerRole &&
        !validatedRoles.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER)
      ) {
        await this.securityAudit.record({
          eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'OWNER_ROLE_REMOVAL_REQUIRES_OWNERSHIP_TRANSFER',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message:
            'Organization Owner status cannot be removed here; use the ownership transfer workflow.',
        });
      }

      await tx.membershipRole.deleteMany({
        where: {
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
        },
      });

      await tx.membershipRole.createMany({
        data: validatedRoles.map((role) => ({
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
          roleId: role.id,
          assignedByUserId: context.userId,
        })),
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetMembershipId,
        eventCategory: 'RBAC_ROLE_CHANGED',
        outcome: 'ALLOWED',
        reasonCode: 'MEMBERSHIP_ROLES_UPDATED',
        correlationId: context.correlationId,
        resource: `memberships:${targetMembershipId}:roles`,
        metadata: {
          roleCount: validatedRoles.length,
          assignedRoleSlugs: validatedRoles.map((r) => r.slug).join(','),
        },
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

  async getCallerAuthorization(
    context: AuthorizedTenantContext,
  ): Promise<CallerAuthorizationSummary> {
    if (this.rbacEvaluation) {
      const evaluated = await this.rbacEvaluation.evaluateForContext(context);
      const roleSlugs = evaluated.roles.map((r) => r.slug);
      return {
        roles: roleSlugs,
        permissionSet: new Set(evaluated.permissions),
        isOwner: roleSlugs.includes(SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER),
      };
    }

    return {
      roles: context.roles,
      permissionSet: new Set(context.permissions),
      isOwner: context.roles.includes(SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER),
    };
  }

  async validateDelegableRolesInTx(
    tx: PrismaTransactionClient,
    context: AuthorizedTenantContext,
    callerAuth: CallerAuthorizationSummary,
    roleIds: readonly string[],
    options?: {
      readonly forbidOwnerRole?: boolean;
      readonly escalationReason?: string;
      readonly targetMembershipId?: string;
    },
  ): Promise<ValidatedRoleSelection[]> {
    const uniqueRoleIds = [...new Set(roleIds.map((id) => id.toLowerCase()))];
    if (uniqueRoleIds.length === 0 || uniqueRoleIds.some((id) => !isValidUuid(id))) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'At least one valid roleId UUID is required.',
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
      include: {
        rolePermissions: {
          include: {
            permission: {
              select: { permissionKey: true },
            },
          },
        },
      },
    });

    if (validRoles.length !== uniqueRoleIds.length) {
      await this.securityAudit.record({
        eventCategory: 'RBAC_ROLE_CHANGED',
        outcome: 'DENIED',
        reasonCode: 'INVALID_OR_CROSS_TENANT_ROLE_ASSIGNMENT',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: options?.targetMembershipId,
      });
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'One or more specified roles do not belong to this tenant.',
      });
    }

    const selected: ValidatedRoleSelection[] = validRoles.map((role) => ({
      id: role.id,
      slug: role.slug,
      name: role.name,
      scope: role.scope,
      isSystemRole: role.isSystemRole,
      permissionKeys: role.rolePermissions.map((rp) => rp.permission.permissionKey),
    }));

    if (
      options?.forbidOwnerRole &&
      selected.some((role) => role.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER)
    ) {
      await this.securityAudit.record({
        eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'OWNER_ROLE_DIRECT_DELEGATION_FORBIDDEN',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: options?.targetMembershipId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message:
          'Organization Owner role cannot be granted here; use the organization ownership transfer workflow.',
      });
    }

    const allRolePerms = [...new Set(selected.flatMap((role) => role.permissionKeys))];
    await this.assertPermissionDelegationAllowed(
      context,
      callerAuth,
      allRolePerms,
      options?.escalationReason ?? 'ROLE_DELEGATION_PRIVILEGE_ESCALATION',
      undefined,
      options?.targetMembershipId,
    );

    return selected;
  }

  private async assertPermissionDelegationAllowed(
    context: AuthorizedTenantContext,
    callerAuth: CallerAuthorizationSummary,
    requestedPermissionKeys: readonly string[],
    reasonCode: string,
    targetRoleId?: string,
    targetMembershipId?: string,
  ): Promise<void> {
    if (callerAuth.isOwner) {
      return;
    }

    const missing = requestedPermissionKeys.filter((key) => !callerAuth.permissionSet.has(key));
    if (missing.length === 0) {
      return;
    }

    await this.securityAudit.record({
      eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
      outcome: 'DENIED',
      reasonCode,
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetRoleId,
      membershipId: targetMembershipId,
      metadata: {
        deniedPermissionCount: missing.length,
        deniedSample: missing.slice(0, 5).join(','),
      },
    });

    throw new ForbiddenException({
      code: ERROR_CODES.FORBIDDEN,
      message: 'You cannot create or assign permissions that you do not hold.',
      details: missing.slice(0, 10).map((key) => ({
        field: 'permissionKeys',
        reason: `Caller lacks permission to delegate: ${key}`,
      })),
    });
  }
}
