import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateRoomRequest,
  CreateRoomRequestSchema,
  type ListRoomsQuery,
  ListRoomsQuerySchema,
  type RoomSummary,
  type RoomsListPayload,
  type UpdateRoomRequest,
  UpdateRoomRequestSchema,
} from '@dcam/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import { CurrentTenant } from '../../../security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../../../security/decorators/require-permissions.decorator.js';
import { FacilitiesService } from '../facilities.service.js';

@ApiTags('Facility Rooms & Data Halls')
@Controller()
export class RoomsController {
  constructor(private readonly facilitiesService: FacilitiesService) {}

  @Get('floors/:floorId/rooms')
  @RequirePermissions('rooms:read')
  @ApiOperation({
    summary: 'List rooms and data halls on a floor with room type and status filters',
  })
  async listRooms(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorId') floorId: string,
    @Query(new ZodValidationPipe(ListRoomsQuerySchema)) query: ListRoomsQuery,
  ): Promise<RoomsListPayload> {
    return this.facilitiesService.listRooms(tenant, floorId, query);
  }

  @Post('floors/:floorId/rooms')
  @RequirePermissions('rooms:create')
  @ApiOperation({ summary: 'Create a data hall or technical room on a building floor' })
  async createRoom(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('floorId') floorId: string,
    @Body(new ZodValidationPipe(CreateRoomRequestSchema)) body: CreateRoomRequest,
  ): Promise<RoomSummary> {
    return this.facilitiesService.createRoom(tenant, floorId, body);
  }

  @Get('rooms/:roomId')
  @RequirePermissions('rooms:read')
  @ApiOperation({ summary: 'Get room or data hall details and row count' })
  async getRoom(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('roomId') roomId: string,
  ): Promise<RoomSummary> {
    return this.facilitiesService.getRoom(tenant, roomId);
  }

  @Patch('rooms/:roomId')
  @RequirePermissions('rooms:update')
  @ApiOperation({ summary: 'Update room type, technical area, or operational status' })
  async updateRoom(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Param('roomId') roomId: string,
    @Body(new ZodValidationPipe(UpdateRoomRequestSchema)) body: UpdateRoomRequest,
  ): Promise<RoomSummary> {
    return this.facilitiesService.updateRoom(tenant, roomId, body);
  }
}
