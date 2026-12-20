import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateSiteRequest,
  CreateSiteRequestSchema,
  type ListOrganizationAuditQuery,
  ListOrganizationAuditQuerySchema,
  type ListSitesQuery,
  ListSitesQuerySchema,
  type MembershipSiteAssignmentsPayload,
  type OrganizationAuditListPayload,
  type SetMembershipSiteAssignmentsRequest,
  SetMembershipSiteAssignmentsRequestSchema,
  type SiteDetail,
  type SiteHierarchyPayload,
  type SiteSlugAvailabilityPayload,
  type SiteSlugAvailabilityQuery,
  SiteSlugAvailabilityQuerySchema,
  type SitesListPayload,
  type UpdateSiteRequest,
  UpdateSiteRequestSchema,
  type UpdateSiteStatusRequest,
  UpdateSiteStatusRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FacilitiesService } from '../facilities.service.js';

@ApiTags('Data Center Sites')
@Controller('sites')
export class SitesController {
  constructor(private readonly facilitiesService: FacilitiesService) {}

  @Get()
  @RequirePermissions('sites:read')
  @ApiOperation({
    summary: 'List authorized data center sites with search, filters, and hierarchy counts',
  })
  async listSites(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Query(new ZodValidationPipe(ListSitesQuerySchema)) query: ListSitesQuery,
  ): Promise<SitesListPayload> {
    return this.facilitiesService.listSites(tenant, query);
  }

  @Post()
  @RequirePermissions('sites:create')
  @ApiOperation({ summary: 'Create a data center site under the active organization tenant' })
  async createSite(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Body(new ZodValidationPipe(CreateSiteRequestSchema)) body: CreateSiteRequest,
  ): Promise<SiteDetail> {
    return this.facilitiesService.createSite(tenant, body);
  }

  @Get('slug-availability')
  @RequirePermissions('sites:read')
  @ApiOperation({
    summary: 'Check normalized site URL slug availability within the active organization',
  })
  async checkSlugAvailability(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Query(new ZodValidationPipe(SiteSlugAvailabilityQuerySchema)) query: SiteSlugAvailabilityQuery,
  ): Promise<SiteSlugAvailabilityPayload> {
    return this.facilitiesService.checkSiteSlugAvailability(tenant, query);
  }

  @Get('memberships/:membershipId/assignments')
  @RequirePermissions('sites:read')
  @ApiOperation({
    summary: 'Get authorized site assignments restricting a member within this organization',
  })
  async getMembershipSiteAssignments(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('membershipId') membershipId: string,
  ): Promise<MembershipSiteAssignmentsPayload> {
    return this.facilitiesService.getMembershipSiteAssignments(tenant, membershipId);
  }

  @Put('memberships/:membershipId/assignments')
  @RequirePermissions('roles:assign')
  @ApiOperation({
    summary: 'Set or clear site-specific access assignments for a tenant membership',
  })
  async setMembershipSiteAssignments(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(SetMembershipSiteAssignmentsRequestSchema))
    body: SetMembershipSiteAssignmentsRequest,
  ): Promise<MembershipSiteAssignmentsPayload> {
    return this.facilitiesService.setMembershipSiteAssignments(tenant, membershipId, body.siteIds);
  }

  @Get(':siteId')
  @RequirePermissions('sites:read')
  @ApiOperation({
    summary: 'Get data center site profile, technical capacity, and permission-gated contacts',
  })
  async getSiteDetail(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
  ): Promise<SiteDetail> {
    return this.facilitiesService.getSiteDetail(tenant, siteId);
  }

  @Patch(':siteId')
  @RequirePermissions('sites:update')
  @ApiOperation({
    summary: 'Update data center site profile, address, contacts, and technical capacities',
  })
  async updateSite(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
    @Body(new ZodValidationPipe(UpdateSiteRequestSchema)) body: UpdateSiteRequest,
  ): Promise<SiteDetail> {
    return this.facilitiesService.updateSite(tenant, siteId, body);
  }

  @Patch(':siteId/status')
  @RequirePermissions('sites:update')
  @ApiOperation({
    summary: 'Transition site lifecycle state with granular suspend/archive permission checks',
  })
  async updateSiteStatus(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
    @Body(new ZodValidationPipe(UpdateSiteStatusRequestSchema)) body: UpdateSiteStatusRequest,
  ): Promise<SiteDetail> {
    return this.facilitiesService.updateSiteStatus(tenant, siteId, body);
  }

  @Get(':siteId/hierarchy')
  @RequirePermissions('sites:read')
  @ApiOperation({
    summary: 'Retrieve full facility tree (Site -> Building -> Floor -> Room -> Row)',
  })
  async getSiteHierarchy(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<SiteHierarchyPayload> {
    return this.facilitiesService.getSiteHierarchy(
      tenant,
      siteId,
      includeArchived === 'true' || includeArchived === '1',
    );
  }

  @Get(':siteId/audit')
  @RequirePermissions('audit:read')
  @ApiOperation({
    summary:
      'List immutable audit history events scoped to a specific site and its child facilities',
  })
  async getSiteAuditHistory(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
    @Query(new ZodValidationPipe(ListOrganizationAuditQuerySchema))
    query: ListOrganizationAuditQuery,
  ): Promise<OrganizationAuditListPayload> {
    return this.facilitiesService.getSiteAuditHistory(tenant, siteId, query);
  }
}
