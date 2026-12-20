import { Body, Controller, Get, Param, Patch, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AssignMembershipRolesRequest,
  AssignMembershipRolesRequestSchema,
  type ListOrganizationAuditQuery,
  ListOrganizationAuditQuerySchema,
  type ListOrganizationMembersQuery,
  ListOrganizationMembersQuerySchema,
  type OrganizationAuditListPayload,
  type OrganizationMemberDetail,
  type OrganizationMembersListPayload,
  type UpdateMemberStatusRequest,
  UpdateMemberStatusRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { IamService } from '../iam.service.js';

@ApiTags('Organization Members & Access History')
@Controller('organizations/:organizationId')
export class MembersController {
  constructor(private readonly iamService: IamService) {}

  @Get('members')
  @RequirePermissions('users:read')
  @ApiOperation({
    summary: 'List paginated organization members with search, role, and status filters',
  })
  async listMembers(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(ListOrganizationMembersQuerySchema))
    query: ListOrganizationMembersQuery,
  ): Promise<OrganizationMembersListPayload> {
    return this.iamService.listMembers(tenant, organizationId, query);
  }

  @Get('members/:membershipId')
  @RequirePermissions('users:read')
  @ApiOperation({
    summary: 'Get organization member details, assigned roles, and effective permissions',
  })
  async getMemberDetail(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
  ): Promise<OrganizationMemberDetail> {
    return this.iamService.getMemberDetail(tenant, organizationId, membershipId);
  }

  @Get('members/:membershipId/audit')
  @RequirePermissions('audit:read')
  @ApiOperation({
    summary: 'Get append-only organization access and role change history for a member',
  })
  async getMemberAuditHistory(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Query(new ZodValidationPipe(ListOrganizationAuditQuerySchema))
    query: ListOrganizationAuditQuery,
  ): Promise<OrganizationAuditListPayload> {
    return this.iamService.getMemberAuditHistory(tenant, organizationId, membershipId, query);
  }

  @Put('members/:membershipId/roles')
  @RequirePermissions('roles:assign')
  @ApiOperation({
    summary:
      'Assign organization roles to an active or suspended member respecting delegation ceiling',
  })
  async assignMemberRoles(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(AssignMembershipRolesRequestSchema))
    body: AssignMembershipRolesRequest,
  ): Promise<{ membershipId: string; assignedRoleIds: string[] }> {
    return this.iamService.assignMemberRoles(tenant, organizationId, membershipId, body.roleIds);
  }

  @Patch('members/:membershipId/status')
  @RequirePermissions('users:disable')
  @ApiOperation({
    summary: 'Suspend, reactivate, or revoke an organization membership with last-owner protection',
  })
  async updateMemberStatus(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(UpdateMemberStatusRequestSchema))
    body: UpdateMemberStatusRequest,
  ): Promise<OrganizationMemberDetail> {
    return this.iamService.updateMemberStatus(tenant, organizationId, membershipId, body);
  }

  @Get('access-history')
  @RequirePermissions('audit:read')
  @ApiOperation({ summary: 'Get append-only organization IAM, RBAC, and invitation audit history' })
  async getOrganizationAccessHistory(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(ListOrganizationAuditQuerySchema))
    query: ListOrganizationAuditQuery,
  ): Promise<OrganizationAuditListPayload> {
    return this.iamService.getOrganizationAccessHistory(tenant, organizationId, query);
  }
}
