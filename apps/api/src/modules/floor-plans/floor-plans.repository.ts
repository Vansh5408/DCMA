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
export class FloorPlansRepository extends TenantScopedRepositoryBase {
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
            name: true,
            siteId: true,
            status: true,
            site: { select: { id: true, name: true, status: true } },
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

  async requireTenantFloorPlan(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    floorPlanId: string,
  ) {
    const plan = await tx.floorPlan.findFirst({
      where: this.scopeWhere(context, { id: floorPlanId }),
      include: {
        floor: {
          select: {
            id: true,
            name: true,
            floorCode: true,
            status: true,
            buildingId: true,
            building: {
              select: {
                id: true,
                name: true,
                siteId: true,
                status: true,
                site: { select: { id: true, name: true, status: true } },
              },
            },
          },
        },
      },
    });
    if (!plan) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Floor plan was not found in this organization.',
      });
    }
    return plan;
  }

  async requireTenantVersion(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    versionId: string,
  ) {
    const version = await tx.floorPlanVersion.findFirst({
      where: this.scopeWhere(context, { id: versionId }),
      include: {
        floorPlan: {
          include: {
            floor: {
              select: {
                id: true,
                name: true,
                floorCode: true,
                status: true,
                buildingId: true,
                building: {
                  select: {
                    id: true,
                    name: true,
                    siteId: true,
                    status: true,
                    site: { select: { id: true, name: true, status: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!version) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Floor plan version was not found in this organization.',
      });
    }
    return version;
  }

  /**
   * Acquires an atomic row-level lock on a DRAFT version via compare-and-swap revision increment.
   * Rejects immutable published/archived versions and stale concurrent revisions with 409 CONFLICT.
   */
  async lockDraftVersionAndBumpRevision(
    context: AuthorizedTenantContext,
    tx: PrismaTransactionClient,
    versionId: string,
    expectedRevision?: number,
  ): Promise<number> {
    const whereClause = this.scopeWhere(context, {
      id: versionId,
      status: 'DRAFT' as const,
      ...(expectedRevision !== undefined ? { revision: expectedRevision } : {}),
    });

    const result = await tx.floorPlanVersion.updateMany({
      where: whereClause,
      data: {
        revision: { increment: 1 },
        updatedByUserId: context.userId,
      },
    });

    if (result.count === 1) {
      const updated = await tx.floorPlanVersion.findFirst({
        where: this.scopeWhere(context, { id: versionId }),
        select: { revision: true },
      });
      return updated?.revision ?? (expectedRevision !== undefined ? expectedRevision + 1 : 2);
    }

    const current = await tx.floorPlanVersion.findFirst({
      where: this.scopeWhere(context, { id: versionId }),
      select: { id: true, status: true, revision: true },
    });

    if (!current) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Floor plan version was not found in this organization.',
      });
    }

    if (current.status !== 'DRAFT') {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: `Version has status ${current.status} and is immutable. Create a new draft version to make changes.`,
      });
    }

    throw new ConflictException({
      code: ERROR_CODES.CONFLICT,
      message: `Draft revision conflict: expected revision ${expectedRevision}, but server is at revision ${current.revision}. Reload latest changes before saving.`,
      details: [
        {
          field: 'expectedRevision',
          reason: `Current server revision is ${current.revision}.`,
        },
      ],
    });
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
