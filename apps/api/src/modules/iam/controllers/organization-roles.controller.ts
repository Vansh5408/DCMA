import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateCustomRoleRequest,
  CreateCustomRoleRequestSchema,
  type DeleteCustomRoleQuery,
  DeleteCustomRoleQuerySchema,
  type DeleteCustomRoleResponse,
  type OrganizationPermissionsPayload,
  type OrganizationRoleSummary,
  type RoleSummary,
  type UpdateCustomRoleRequest,
  UpdateCustomRoleRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { SecurityAuditService } from '../../../security/audit/security-audit.service.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { RbacService } from '../../rbac/rbac.service.js';
import { assertRouteOrganizationMatchesContext } from '../iam.utils.js';

@ApiTags('Organization Roles & Permissions')
@Controller('organizations/:organizationId')
export class OrganizationRolesController {
  constructor(
    private readonly rbacService: RbacService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  @Get('permissions')
  @RequirePermissions('roles:read')
  @ApiOperation({
    summary: 'List global permission catalog and caller delegable permission subset',
  })
  async getOrganizationPermissions(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationPermissionsPayload> {
    await assertRouteOrganizationMatchesContext(organizationId, tenant, this.securityAudit);
    return this.rbacService.getOrganizationPermissionsForCaller(tenant);
  }

  @Get('roles')
  @RequirePermissions('roles:read')
  @ApiOperation({ summary: 'List system templates and custom tenant roles with assignment counts' })
  async listOrganizationRoles(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationRoleSummary[]> {
    await assertRouteOrganizationMatchesContext(organizationId, tenant, this.securityAudit);
    return this.rbacService.listOrganizationRoles(tenant);
  }

  @Post('roles')
  @RequirePermissions('roles:create')
  @ApiOperation({
    summary: 'Create a custom organization role within caller delegation privileges',
  })
  async createOrganizationRole(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(CreateCustomRoleRequestSchema)) body: CreateCustomRoleRequest,
  ): Promise<RoleSummary> {
    await assertRouteOrganizationMatchesContext(organizationId, tenant, this.securityAudit);
    return this.rbacService.createCustomRole(tenant, body);
  }

  @Get('roles/:roleId')
  @RequirePermissions('roles:read')
  @ApiOperation({ summary: 'Get system or custom role details within the active organization' })
  async getOrganizationRole(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('roleId') roleId: string,
  ): Promise<OrganizationRoleSummary> {
    await assertRouteOrganizationMatchesContext(organizationId, tenant, this.securityAudit);
    return this.rbacService.getOrganizationRole(tenant, roleId);
  }

  @Patch('roles/:roleId')
  @RequirePermissions('roles:update')
  @ApiOperation({ summary: 'Update a custom organization role (system roles are protected)' })
  async updateOrganizationRole(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('roleId') roleId: string,
    @Body(new ZodValidationPipe(UpdateCustomRoleRequestSchema)) body: UpdateCustomRoleRequest,
  ): Promise<OrganizationRoleSummary> {
    await assertRouteOrganizationMatchesContext(organizationId, tenant, this.securityAudit);
    return this.rbacService.updateCustomRole(tenant, roleId, body);
  }

  @Delete('roles/:roleId')
  @RequirePermissions('roles:delete')
  @ApiOperation({
    summary:
      'Delete a custom organization role, optionally migrating existing members to another role',
  })
  async deleteOrganizationRole(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('roleId') roleId: string,
    @Query(new ZodValidationPipe(DeleteCustomRoleQuerySchema)) query: DeleteCustomRoleQuery,
  ): Promise<DeleteCustomRoleResponse> {
    await assertRouteOrganizationMatchesContext(organizationId, tenant, this.securityAudit);
    return this.rbacService.deleteCustomRole(tenant, roleId, query.migrateToRoleId);
  }
}
