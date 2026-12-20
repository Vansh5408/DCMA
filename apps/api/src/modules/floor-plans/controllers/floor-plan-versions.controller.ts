import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type BulkUpdateFloorPlanElementsRequest,
  BulkUpdateFloorPlanElementsRequestSchema,
  type CreateFloorPlanElementRequest,
  CreateFloorPlanElementRequestSchema,
  type CreateFloorPlanVersionRequest,
  CreateFloorPlanVersionRequestSchema,
  type DeleteFloorPlanElementQuery,
  DeleteFloorPlanElementQuerySchema,
  type FloorPlanBulkMutationPayload,
  type FloorPlanElementDeletePayload,
  type FloorPlanElementMutationPayload,
  type FloorPlanElementsListPayload,
  type FloorPlanSvgExportPayload,
  type FloorPlanValidationResult,
  type FloorPlanVersionDetail,
  type FloorPlanVersionsListPayload,
  type PublishFloorPlanVersionRequest,
  PublishFloorPlanVersionRequestSchema,
  type RestoreFloorPlanDraftRequest,
  RestoreFloorPlanDraftRequestSchema,
  type UpdateFloorPlanElementRequest,
  UpdateFloorPlanElementRequestSchema,
  type ValidateFloorPlanVersionRequest,
  ValidateFloorPlanVersionRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FloorPlansService } from '../floor-plans.service.js';

@ApiTags('Floor Plan Versions & Spatial Elements')
@Controller()
export class FloorPlanVersionsController {
  constructor(private readonly floorPlansService: FloorPlansService) {}

  @Get('floor-plans/:floorPlanId/versions')
  @RequirePermissions('floor_plans:read')
  @ApiOperation({ summary: 'List immutable and draft versions for a floor plan' })
  async listVersions(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorPlanId') floorPlanId: string,
  ): Promise<FloorPlanVersionsListPayload> {
    return this.floorPlansService.listVersions(tenant, floorPlanId);
  }

  @Post('floor-plans/:floorPlanId/versions')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({ summary: 'Create a new editable draft version for a floor plan' })
  async createVersion(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorPlanId') floorPlanId: string,
    @Body(new ZodValidationPipe(CreateFloorPlanVersionRequestSchema))
    body: CreateFloorPlanVersionRequest,
  ): Promise<FloorPlanVersionDetail> {
    return this.floorPlansService.createVersion(tenant, floorPlanId, body);
  }

  @Get('floor-plan-versions/:versionId')
  @RequirePermissions('floor_plans:read')
  @ApiOperation({
    summary: 'Get version details, spatial elements, and deterministic validation report',
  })
  async getVersion(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
  ): Promise<FloorPlanVersionDetail> {
    return this.floorPlansService.getVersionDetail(tenant, versionId);
  }

  @Post('floor-plan-versions/:versionId/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('floor_plans:publish')
  @ApiOperation({
    summary: 'Validate geometry and publish a draft version atomically as the official floor plan',
  })
  async publishVersion(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Body(new ZodValidationPipe(PublishFloorPlanVersionRequestSchema))
    body: PublishFloorPlanVersionRequest,
  ): Promise<FloorPlanVersionDetail> {
    return this.floorPlansService.publishVersion(tenant, versionId, body);
  }

  @Post('floor-plan-versions/:versionId/restore-draft')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({
    summary:
      'Create a new editable draft version by cloning an existing published or archived version',
  })
  async restoreDraft(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Body(new ZodValidationPipe(RestoreFloorPlanDraftRequestSchema))
    body: RestoreFloorPlanDraftRequest,
  ): Promise<FloorPlanVersionDetail> {
    return this.floorPlansService.restoreDraftFromVersion(tenant, versionId, body);
  }

  @Get('floor-plan-versions/:versionId/elements')
  @RequirePermissions('floor_plans:read')
  @ApiOperation({ summary: 'List spatial layout elements belonging to a floor plan version' })
  async listElements(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
  ): Promise<FloorPlanElementsListPayload> {
    return this.floorPlansService.listElements(tenant, versionId);
  }

  @Post('floor-plan-versions/:versionId/elements')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({ summary: 'Add a validated spatial element to a draft floor plan version' })
  async createElement(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Body(new ZodValidationPipe(CreateFloorPlanElementRequestSchema))
    body: CreateFloorPlanElementRequest,
  ): Promise<FloorPlanElementMutationPayload> {
    return this.floorPlansService.createElement(tenant, versionId, body);
  }

  @Patch('floor-plan-versions/:versionId/elements/bulk')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({
    summary:
      'Atomically save batched draft element additions, updates, and removals with optimistic concurrency',
  })
  async bulkUpdateElements(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Body(new ZodValidationPipe(BulkUpdateFloorPlanElementsRequestSchema))
    body: BulkUpdateFloorPlanElementsRequest,
  ): Promise<FloorPlanBulkMutationPayload> {
    return this.floorPlansService.bulkUpdateElements(tenant, versionId, body);
  }

  @Patch('floor-plan-versions/:versionId/elements/:elementId')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({ summary: 'Update a single spatial element in a draft floor plan version' })
  async updateElement(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Param('elementId') elementId: string,
    @Body(new ZodValidationPipe(UpdateFloorPlanElementRequestSchema))
    body: UpdateFloorPlanElementRequest,
  ): Promise<FloorPlanElementMutationPayload> {
    return this.floorPlansService.updateElement(tenant, versionId, elementId, body);
  }

  @Delete('floor-plan-versions/:versionId/elements/:elementId')
  @RequirePermissions('floor_plans:update')
  @ApiOperation({
    summary:
      'Remove a visual element from a draft version without deleting underlying Room or Row records',
  })
  async deleteElement(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Param('elementId') elementId: string,
    @Query(new ZodValidationPipe(DeleteFloorPlanElementQuerySchema))
    query: DeleteFloorPlanElementQuery,
    @Body() body?: unknown,
  ): Promise<FloorPlanElementDeletePayload> {
    const bodyRevision =
      body && typeof body === 'object' && 'expectedRevision' in body
        ? DeleteFloorPlanElementQuerySchema.parse(body).expectedRevision
        : undefined;
    return this.floorPlansService.deleteElement(
      tenant,
      versionId,
      elementId,
      query.expectedRevision ?? bodyRevision,
    );
  }

  @Post('floor-plan-versions/:versionId/validate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('floor_plans:read')
  @ApiOperation({ summary: 'Run deterministic server-side geometry and facility link validation' })
  async validateVersion(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
    @Body(new ZodValidationPipe(ValidateFloorPlanVersionRequestSchema))
    body: ValidateFloorPlanVersionRequest,
  ): Promise<FloorPlanValidationResult> {
    return this.floorPlansService.validateVersion(tenant, versionId, body);
  }

  @Get('floor-plan-versions/:versionId/export/svg')
  @RequirePermissions('floor_plans:export')
  @ApiOperation({
    summary:
      'Export authorized floor plan version as sanitized vector SVG in physical meter coordinates',
  })
  async exportSvg(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('versionId') versionId: string,
  ): Promise<FloorPlanSvgExportPayload> {
    return this.floorPlansService.exportVersionSvg(tenant, versionId);
  }
}
