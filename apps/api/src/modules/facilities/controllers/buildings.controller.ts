import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type BuildingSummary,
  type BuildingsListPayload,
  type CreateBuildingRequest,
  CreateBuildingRequestSchema,
  type ListBuildingsQuery,
  ListBuildingsQuerySchema,
  type UpdateBuildingRequest,
  UpdateBuildingRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FacilitiesService } from '../facilities.service.js';

@ApiTags('Facility Buildings')
@Controller()
export class BuildingsController {
  constructor(private readonly facilitiesService: FacilitiesService) {}

  @Get('sites/:siteId/buildings')
  @RequirePermissions('buildings:read')
  @ApiOperation({ summary: 'List buildings under an authorized data center site' })
  async listBuildings(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
    @Query(new ZodValidationPipe(ListBuildingsQuerySchema)) query: ListBuildingsQuery,
  ): Promise<BuildingsListPayload> {
    return this.facilitiesService.listBuildings(tenant, siteId, query);
  }

  @Post('sites/:siteId/buildings')
  @RequirePermissions('buildings:create')
  @ApiOperation({ summary: 'Create a building within an active, authorized data center site' })
  async createBuilding(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('siteId') siteId: string,
    @Body(new ZodValidationPipe(CreateBuildingRequestSchema)) body: CreateBuildingRequest,
  ): Promise<BuildingSummary> {
    return this.facilitiesService.createBuilding(tenant, siteId, body);
  }

  @Get('buildings/:buildingId')
  @RequirePermissions('buildings:read')
  @ApiOperation({ summary: 'Get building details and derived floor/room counts' })
  async getBuilding(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('buildingId') buildingId: string,
  ): Promise<BuildingSummary> {
    return this.facilitiesService.getBuilding(tenant, buildingId);
  }

  @Patch('buildings/:buildingId')
  @RequirePermissions('buildings:update')
  @ApiOperation({ summary: 'Update building attributes or operational status' })
  async updateBuilding(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('buildingId') buildingId: string,
    @Body(new ZodValidationPipe(UpdateBuildingRequestSchema)) body: UpdateBuildingRequest,
  ): Promise<BuildingSummary> {
    return this.facilitiesService.updateBuilding(tenant, buildingId, body);
  }
}
