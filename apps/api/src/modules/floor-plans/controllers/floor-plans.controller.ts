import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateFloorPlanRequest,
  CreateFloorPlanRequestSchema,
  type FloorPlanDeletePayload,
  type FloorPlanDetail,
  type FloorPlanFacilityContextPayload,
  type FloorPlansListPayload,
  type ListFloorPlansQuery,
  ListFloorPlansQuerySchema,
  type UpdateFloorPlanRequest,
  UpdateFloorPlanRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FloorPlansService } from '../floor-plans.service.js';

@ApiTags('Floor Plans')
@Controller()
export class FloorPlansController {
  constructor(private readonly floorPlansService: FloorPlansService) {}

  @Get('floors/:floorId/floor-plans')
  @RequirePermissions('floor_plans:read')
  @ApiOperation({ summary: 'List floor plans defined on a facility floor' })
  async listFloorPlans(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorId') floorId: string,
    @Query(new ZodValidationPipe(ListFloorPlansQuerySchema)) query: ListFloorPlansQuery,
  ): Promise<FloorPlansListPayload> {
    return this.floorPlansService.listFloorPlans(tenant, floorId, query);
  }

  @Post('floors/:floorId/floor-plans')
  @RequirePermissions('floor_plans:create')
  @ApiOperation({ summary: 'Create a floor plan and initial draft version on an existing floor' })
  async createFloorPlan(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorId') floorId: string,
    @Body(new ZodValidationPipe(CreateFloorPlanRequestSchema)) body: CreateFloorPlanRequest,
  ): Promise<FloorPlanDetail> {
    return this.floorPlansService.createFloorPlan(tenant, floorId, body);
  }

  @Get('floor-plans/:floorPlanId')
  @RequirePermissions('floor_plans:read')
  @ApiOperation({
    summary: 'Get floor plan metadata, facility context summary, and version history',
  })
  async getFloorPlan(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorPlanId') floorPlanId: string,
  ): Promise<FloorPlanDetail> {
    return this.floorPlansService.getFloorPlanDetail(tenant, floorPlanId);
  }

  @Get('floor-plans/:floorPlanId/facility-context')
  @RequirePermissions('floor_plans:read')
  @ApiOperation({
    summary: 'List existing floor rooms and physical rows eligible for linking in the floor plan',
  })
  async getFacilityContext(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorPlanId') floorPlanId: string,
  ): Promise<FloorPlanFacilityContextPayload> {
    return this.floorPlansService.getFacilityContext(tenant, floorPlanId);
  }

  @Patch('floor-plans/:floorPlanId')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({
    summary: 'Update floor plan dimensions, unit preference, name, or archive status',
  })
  async updateFloorPlan(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorPlanId') floorPlanId: string,
    @Body(new ZodValidationPipe(UpdateFloorPlanRequestSchema)) body: UpdateFloorPlanRequest,
  ): Promise<FloorPlanDetail> {
    return this.floorPlansService.updateFloorPlan(tenant, floorPlanId, body);
  }

  @Delete('floor-plans/:floorPlanId')
  @RequirePermissions('floor_plans:delete')
  @ApiOperation({
    summary: 'Delete an unpublished draft floor plan while preserving immutable audit events',
  })
  async deleteFloorPlan(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorPlanId') floorPlanId: string,
  ): Promise<FloorPlanDeletePayload> {
    return this.floorPlansService.deleteFloorPlan(tenant, floorPlanId);
  }
}
