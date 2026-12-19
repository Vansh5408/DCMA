import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AssignMembershipRolesRequest,
  AssignMembershipRolesRequestSchema,
  type CreateCustomRoleRequest,
  CreateCustomRoleRequestSchema,
  type PermissionSummary,
  type RoleSummary,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../security/decorators/require-permissions.decorator.js';
import { RbacService } from './rbac.service.js';

@ApiTags('RBAC')
@Controller('rbac')
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get('permissions')
  @RequirePermissions('roles:read')
  @ApiOperation({ summary: 'List granular DCAM permissions catalog' })
  async listPermissions(): Promise<PermissionSummary[]> {
    return this.rbacService.listPermissions();
  }

  @Get('roles')
  @RequirePermissions('roles:read')
  @ApiOperation({ summary: 'List system and tenant-scoped RBAC roles for the active tenant' })
  async listRoles(@CurrentTenant() tenant: AuthorizedTenantContext): Promise<RoleSummary[]> {
    return this.rbacService.listRoles(tenant);
  }

  @Post('roles')
  @RequirePermissions('roles:create')
  @ApiOperation({ summary: 'Create a custom tenant-scoped RBAC role in the active organization' })
  async createCustomRole(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Body(new ZodValidationPipe(CreateCustomRoleRequestSchema)) body: CreateCustomRoleRequest,
  ): Promise<RoleSummary> {
    return this.rbacService.createCustomRole(tenant, body);
  }

  @Put('memberships/:membershipId/roles')
  @RequirePermissions('roles:assign')
  @ApiOperation({
    summary: 'Assign tenant-scoped or system roles to an active organization membership',
  })
  async assignMembershipRoles(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(AssignMembershipRolesRequestSchema))
    body: AssignMembershipRolesRequest,
  ): Promise<{ membershipId: string; assignedRoleIds: string[] }> {
    return this.rbacService.assignMembershipRoles(tenant, membershipId, body.roleIds);
  }
}
