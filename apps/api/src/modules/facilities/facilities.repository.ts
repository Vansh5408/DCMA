import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';
import { mapDatabaseError } from '../../database/database.utils.js';
import { TenantScopedRepositoryBase } from '../../database/tenant-scoped-repository.base.js';
import {
  type PrismaTransactionClient,
  TenantTransactionService,
} from '../../database/tenant-transaction.service.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';

@Injectable()
export class FacilitiesRepository extends TenantScopedRepositoryBase {
  constructor(tenantTx: TenantTransactionService, securityAudit: SecurityAuditService) {
    super(tenantTx, securityAudit);
  }

  runTx<T>(
    context: AuthorizedTenantContext,
    work: (tx: PrismaTransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.executeInTenantTx(context, work);
  }

  scopedWhere<TWhere extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    where?: TWhere,
  ): TWhere & { tenantId: string } {
    return this.scopeWhere(context, where);
  }

  createPayload<TData extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    data: TData,
  ): Omit<TData, 'tenantId'> & { tenantId: string } {
    return this.bindCreateData(context, data);
  }

  async requireTenantSite(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    siteId: string,
  ) {
    const site = await tx.site.findFirst({
      where: this.scopeWhere(context, { id: siteId }),
    });
    if (!site) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Data center site was not found in this organization.',
      });
    }
    return site;
  }

  async requireTenantBuilding(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    buildingId: string,
  ) {
    const building = await tx.building.findFirst({
      where: this.scopeWhere(context, { id: buildingId }),
      include: {
        site: { select: { id: true, status: true, name: true } },
      },
    });
    if (!building) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Building was not found in this organization.',
      });
    }
    return building;
  }

  async requireTenantFloor(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    floorId: string,
  ) {
    const floor = await tx.floor.findFirst({
      where: this.scopeWhere(context, { id: floorId }),
      include: {
        building: {
          select: {
            id: true,
            siteId: true,
            status: true,
            site: { select: { id: true, status: true } },
          },
        },
      },
    });
    if (!floor) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Floor was not found in this organization.',
      });
    }
    return floor;
  }

  async requireTenantRoom(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    roomId: string,
  ) {
    const room = await tx.room.findFirst({
      where: this.scopeWhere(context, { id: roomId }),
      include: {
        floor: {
          select: {
            id: true,
            buildingId: true,
            status: true,
            building: {
              select: {
                id: true,
                siteId: true,
                status: true,
                site: { select: { id: true, status: true } },
              },
            },
          },
        },
      },
    });
    if (!room) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Room or data hall was not found in this organization.',
      });
    }
    return room;
  }

  async requireTenantRow(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    rowId: string,
  ) {
    const row = await tx.facilityRow.findFirst({
      where: this.scopeWhere(context, { id: rowId }),
      include: {
        room: {
          select: {
            id: true,
            floorId: true,
            status: true,
            floor: {
              select: {
                id: true,
                buildingId: true,
                status: true,
                building: {
                  select: {
                    id: true,
                    siteId: true,
                    status: true,
                    site: { select: { id: true, status: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!row) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Physical row was not found in this organization.',
      });
    }
    return row;
  }

  rethrowDbError(err: unknown, duplicateMessage?: string): never {
    const mapped = mapDatabaseError(err);
    if (mapped instanceof ConflictException && duplicateMessage) {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: duplicateMessage,
      });
    }
    if (mapped) {
      throw mapped;
    }
    throw err;
  }
}
