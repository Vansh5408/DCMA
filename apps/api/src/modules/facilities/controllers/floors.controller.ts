import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateFloorRequest,
  CreateFloorRequestSchema,
  type FloorSummary,
  type FloorsListPayload,
  type ListFloorsQuery,
  ListFloorsQuerySchema,
  type UpdateFloorRequest,
  UpdateFloorRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FacilitiesService } from '../facilities.service.js';

@ApiTags('Facility Floors')
@Controller()
export class FloorsController {
  constructor(private readonly facilitiesService: FacilitiesService) {}

  @Get('buildings/:buildingId/floors')
  @RequirePermissions('floors:read')
  @ApiOperation({ summary: 'List building floors sorted by physical elevation level' })
  async listFloors(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('buildingId') buildingId: string,
    @Query(new ZodValidationPipe(ListFloorsQuerySchema)) query: ListFloorsQuery,
  ): Promise<FloorsListPayload> {
    return this.facilitiesService.listFloors(tenant, buildingId, query);
  }

  @Post('buildings/:buildingId/floors')
  @RequirePermissions('floors:create')
  @ApiOperation({
    summary: 'Create a floor inside a building (basement, ground, mezzanine, or upper)',
  })
  async createFloor(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('buildingId') buildingId: string,
    @Body(new ZodValidationPipe(CreateFloorRequestSchema)) body: CreateFloorRequest,
  ): Promise<FloorSummary> {
    return this.facilitiesService.createFloor(tenant, buildingId, body);
  }

  @Get('floors/:floorId')
  @RequirePermissions('floors:read')
  @ApiOperation({ summary: 'Get floor details and room count' })
  async getFloor(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorId') floorId: string,
  ): Promise<FloorSummary> {
    return this.facilitiesService.getFloor(tenant, floorId);
  }

  @Patch('floors/:floorId')
  @RequirePermissions('floors:update')
  @ApiOperation({ summary: 'Update floor metadata, unique floor level, or lifecycle status' })
  async updateFloor(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorId') floorId: string,
    @Body(new ZodValidationPipe(UpdateFloorRequestSchema)) body: UpdateFloorRequest,
  ): Promise<FloorSummary> {
    return this.facilitiesService.updateFloor(tenant, floorId, body);
  }
}
