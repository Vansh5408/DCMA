import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateRowRequest,
  CreateRowRequestSchema,
  type ListRowsQuery,
  ListRowsQuerySchema,
  type RowSummary,
  type RowsListPayload,
  type UpdateRowRequest,
  UpdateRowRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FacilitiesService } from '../facilities.service.js';

@ApiTags('Facility Rows')
@Controller()
export class RowsController {
  constructor(private readonly facilitiesService: FacilitiesService) {}

  @Get('rooms/:roomId/rows')
  @RequirePermissions('rows:read')
  @ApiOperation({ summary: 'List physical cabinet rows inside a room or data hall' })
  async listRows(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('roomId') roomId: string,
    @Query(new ZodValidationPipe(ListRowsQuerySchema)) query: ListRowsQuery,
  ): Promise<RowsListPayload> {
    return this.facilitiesService.listRows(tenant, roomId, query);
  }

  @Post('rooms/:roomId/rows')
  @RequirePermissions('rows:create')
  @ApiOperation({ summary: 'Create a physical cabinet row inside a room or data hall' })
  async createRow(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('roomId') roomId: string,
    @Body(new ZodValidationPipe(CreateRowRequestSchema)) body: CreateRowRequest,
  ): Promise<RowSummary> {
    return this.facilitiesService.createRow(tenant, roomId, body);
  }

  @Get('rows/:rowId')
  @RequirePermissions('rows:read')
  @ApiOperation({ summary: 'Get physical cabinet row details and parent location chain' })
  async getRow(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('rowId') rowId: string,
  ): Promise<RowSummary> {
    return this.facilitiesService.getRow(tenant, rowId);
  }

  @Patch('rows/:rowId')
  @RequirePermissions('rows:update')
  @ApiOperation({ summary: 'Update physical row orientation, code, or operational status' })
  async updateRow(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('rowId') rowId: string,
    @Body(new ZodValidationPipe(UpdateRowRequestSchema)) body: UpdateRowRequest,
  ): Promise<RowSummary> {
    return this.facilitiesService.updateRow(tenant, rowId, body);
  }
}
