import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthStatePayload,
  type CreateOrganizationRequest,
  CreateOrganizationRequestSchema,
  type CreateOrganizationResponse,
  type ListOrganizationsQuery,
  ListOrganizationsQuerySchema,
  type OrganizationDetail,
  type OrganizationListPayload,
  type OrganizationSettingsPayload,
  type OrganizationStatus,
  type SlugAvailabilityPayload,
  type SlugAvailabilityQuery,
  SlugAvailabilityQuerySchema,
  type TransferOrganizationOwnershipRequest,
  TransferOrganizationOwnershipRequestSchema,
  type UpdateOrganizationRequest,
  UpdateOrganizationRequestSchema,
  type UpdateOrganizationSettingsRequest,
  UpdateOrganizationSettingsRequestSchema,
  type UpdateOrganizationStatusRequest,
  UpdateOrganizationStatusRequestSchema,
} from '@dcam/contracts';
import type { Response } from 'express';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedPrincipal } from '../../security/auth-principal.contract.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';
import { AuthenticatedOnly } from '../../security/decorators/authenticated-only.decorator.js';
import { CurrentTenant } from '../../security/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../security/decorators/current-user.decorator.js';
import { RequirePermissions } from '../../security/decorators/require-permissions.decorator.js';
import {
  AuthRateLimitScale,
  AuthThrottlerGuard,
} from '../../security/http/auth-throttler.guard.js';
import { AuthService } from '../auth/auth.service.js';
import {
  type OrganizationTransferCandidate,
  OrganizationsService,
} from './organizations.service.js';

@ApiTags('Organizations')
@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly authService: AuthService,
  ) {}

  @AuthenticatedOnly()
  @UseGuards(AuthThrottlerGuard)
  @Get('slug-availability')
  @ApiOperation({
    summary: 'Check normalized organization slug availability without leaking tenant data',
  })
  async checkSlugAvailability(
    @Query(new ZodValidationPipe(SlugAvailabilityQuerySchema)) query: SlugAvailabilityQuery,
  ): Promise<SlugAvailabilityPayload> {
    return this.organizationsService.checkSlugAvailability(query.slug);
  }

  @AuthenticatedOnly()
  @UseGuards(AuthThrottlerGuard)
  @AuthRateLimitScale(0.5)
  @Post()
  @ApiOperation({
    summary: 'Provision a new customer organization with atomic Organization Owner assignment',
  })
  @ApiResponse({ status: 201, description: 'Organization provisioned and owner role assigned.' })
  async createOrganization(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(CreateOrganizationRequestSchema)) body: CreateOrganizationRequest,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateOrganizationResponse> {
    return this.organizationsService.createOrganization(
      principal,
      body,
      res,
      req.requestId ?? 'unknown',
    );
  }

  @AuthenticatedOnly()
  @Get()
  @ApiOperation({
    summary: 'List organizations accessible through the authenticated user memberships',
  })
  async listOrganizations(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query(new ZodValidationPipe(ListOrganizationsQuerySchema)) query: ListOrganizationsQuery,
  ): Promise<OrganizationListPayload> {
    return this.organizationsService.listAccessibleOrganizations(principal, query);
  }

  @Get(':organizationId')
  @RequirePermissions('organization:read')
  @ApiOperation({ summary: 'Retrieve authorized organization profile and regional settings' })
  async getOrganization(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationDetail> {
    return this.organizationsService.getOrganizationDetail(tenant, organizationId);
  }

  @Patch(':organizationId')
  @RequirePermissions('organization:update')
  @ApiOperation({ summary: 'Update permitted organization profile and contact fields' })
  async updateOrganization(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(UpdateOrganizationRequestSchema)) body: UpdateOrganizationRequest,
  ): Promise<OrganizationDetail> {
    return this.organizationsService.updateOrganization(tenant, organizationId, body);
  }

  @Get(':organizationId/settings')
  @RequirePermissions('organization:read')
  @ApiOperation({ summary: 'Retrieve organization timezone, locale, currency, and unit settings' })
  async getSettings(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationSettingsPayload> {
    return this.organizationsService.getOrganizationSettings(tenant, organizationId);
  }

  @Patch(':organizationId/settings')
  @RequirePermissions('organization:settings:manage')
  @ApiOperation({ summary: 'Update organization regional and display settings' })
  async updateSettings(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(UpdateOrganizationSettingsRequestSchema))
    body: UpdateOrganizationSettingsRequest,
  ): Promise<OrganizationSettingsPayload> {
    return this.organizationsService.updateOrganizationSettings(tenant, organizationId, body);
  }

  @AuthenticatedOnly()
  @Patch(':organizationId/status')
  @ApiOperation({
    summary:
      'Execute controlled organization lifecycle transition (suspension, activation, archival)',
  })
  async updateStatus(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(UpdateOrganizationStatusRequestSchema))
    body: UpdateOrganizationStatusRequest,
    @Req() req: RequestWithId,
  ): Promise<OrganizationDetail | { id: string; status: OrganizationStatus; updatedAt: string }> {
    return this.organizationsService.updateOrganizationStatus(
      principal,
      organizationId,
      body,
      req.requestId ?? 'unknown',
    );
  }

  @Get(':organizationId/ownership/candidates')
  @RequirePermissions('organization:settings:manage')
  @ApiOperation({
    summary: 'List active member candidates eligible for organization ownership transfer',
  })
  async listTransferCandidates(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationTransferCandidate[]> {
    return this.organizationsService.listTransferCandidates(tenant, organizationId);
  }

  @Post(':organizationId/ownership/transfer')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('organization:settings:manage')
  @ApiOperation({
    summary:
      'Atomically transfer organization ownership to another active member in the same organization',
  })
  async transferOwnership(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(TransferOrganizationOwnershipRequestSchema))
    body: TransferOrganizationOwnershipRequest,
  ): Promise<OrganizationDetail> {
    return this.organizationsService.transferOwnership(tenant, organizationId, body);
  }

  @AuthenticatedOnly()
  @Post(':organizationId/switch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Switch active organization for the authenticated session via Prompt 05 AuthService',
  })
  async switchOrganization(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('organizationId') organizationId: string,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthStatePayload> {
    const validatedId = this.organizationsService.assertValidOrganizationUuid(organizationId);
    return this.authService.switchTenant(principal, validatedId, res, req.requestId ?? 'unknown');
  }
}
