import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateOrganizationInvitationRequest,
  CreateOrganizationInvitationRequestSchema,
  type ListOrganizationInvitationsQuery,
  ListOrganizationInvitationsQuerySchema,
  type OrganizationInvitationSummary,
  type OrganizationInvitationsListPayload,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import {
  AuthRateLimitScale,
  AuthThrottlerGuard,
} from '../../../security/http/auth-throttler.guard.js';
import { IamService } from '../iam.service.js';

@ApiTags('Organization Invitations')
@Controller('organizations/:organizationId/invitations')
export class InvitationsController {
  constructor(private readonly iamService: IamService) {}

  @Post()
  @UseGuards(AuthThrottlerGuard)
  @AuthRateLimitScale(0.75)
  @RequirePermissions('users:create')
  @ApiOperation({
    summary: 'Create an email-based organization invitation with hashed single-use token',
  })
  async createInvitation(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(CreateOrganizationInvitationRequestSchema))
    body: CreateOrganizationInvitationRequest,
  ): Promise<OrganizationInvitationSummary> {
    return this.iamService.createInvitation(tenant, organizationId, body);
  }

  @Get()
  @RequirePermissions('users:read')
  @ApiOperation({ summary: 'List organization invitations by status and email search' })
  async listInvitations(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(ListOrganizationInvitationsQuerySchema))
    query: ListOrganizationInvitationsQuery,
  ): Promise<OrganizationInvitationsListPayload> {
    return this.iamService.listInvitations(tenant, organizationId, query);
  }

  @Post(':invitationId/resend')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthThrottlerGuard)
  @AuthRateLimitScale(0.5)
  @RequirePermissions('users:create')
  @ApiOperation({ summary: 'Rotate invitation token and resend an active or expired invitation' })
  async resendInvitation(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<OrganizationInvitationSummary> {
    return this.iamService.resendInvitation(tenant, organizationId, invitationId);
  }

  @Delete(':invitationId')
  @RequirePermissions('users:disable')
  @ApiOperation({
    summary: 'Atomically revoke an organization invitation and invalidate its token',
  })
  async revokeInvitation(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<OrganizationInvitationSummary> {
    return this.iamService.revokeInvitation(tenant, organizationId, invitationId);
  }
}
