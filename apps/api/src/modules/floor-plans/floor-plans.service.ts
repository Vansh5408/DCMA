import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type BulkUpdateFloorPlanElementsRequest,
  type CreateFloorPlanElementRequest,
  type CreateFloorPlanRequest,
  type CreateFloorPlanVersionRequest,
  ERROR_CODES,
  FLOOR_PLAN_DEFAULT_LAYERS,
  type FloorPlanBulkMutationPayload,
  type FloorPlanDeletePayload,
  type FloorPlanDetail,
  type FloorPlanElementDeletePayload,
  type FloorPlanElementDto,
  type FloorPlanElementMutationPayload,
  type FloorPlanElementsListPayload,
  type FloorPlanFacilityContextPayload,
  type FloorPlanStatus,
  type FloorPlanSummary,
  type FloorPlanSvgExportPayload,
  type FloorPlanValidationIssue,
  type FloorPlanValidationResult,
  type FloorPlanVersionDetail,
  type FloorPlanVersionSummary,
  type FloorPlanVersionsListPayload,
  type FloorPlansListPayload,
  type ListFloorPlansQuery,
  type PublishFloorPlanVersionRequest,
  type RestoreFloorPlanDraftRequest,
  type SpatialElementInput,
  type UpdateFloorPlanElementRequest,
  type UpdateFloorPlanRequest,
  type ValidateFloorPlanVersionRequest,
  renderFloorPlanSvgDocument,
  roundMeters,
  validateFloorPlanLayout,
} from '@dcam/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { OrganizationAuditService } from '../../security/audit/organization-audit.service.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';
import { FacilitiesAccessService } from '../facilities/facilities-access.service.js';
import { assertValidUuid } from '../facilities/facilities.utils.js';
import {
  type RawFloorPlanElementRow,
  mapElementRowToDto,
  parseElementGeometry,
  parseElementMetadata,
  sanitizeDownloadFilename,
  throwGeometryValidationError,
  toFiniteNumber,
  toIsoString,
  toNullableIsoString,
  toNullableJsonUpdateValue,
  toNullableJsonValue,
  toSpatialElementInput,
  toSvgExportElementInput,
} from './floor-plans.helpers.js';
import { FloorPlansRepository } from './floor-plans.repository.js';

function isFacilityClosed(status: string): boolean {
  return status === 'DECOMMISSIONED' || status === 'ARCHIVED';
}

const ELEMENT_INCLUDE = {
  room: {
    select: {
      id: true,
      name: true,
      roomCode: true,
      roomType: true,
      status: true,
    },
  },
  row: {
    select: {
      id: true,
      roomId: true,
      name: true,
      rowCode: true,
      orientation: true,
      status: true,
    },
  },
} as const;

@Injectable()
export class FloorPlansService {
  constructor(
    private readonly repo: FloorPlansRepository,
    private readonly access: FacilitiesAccessService,
    private readonly securityAudit: SecurityAuditService,
    @Optional() private readonly orgAudit?: OrganizationAuditService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private isBackgroundStorageConfigured(): boolean {
    const bucket = this.configService?.get<string>('awsS3Bucket');
    const region = this.configService?.get<string>('awsRegion');
    return Boolean(bucket && region);
  }

  async listFloorPlans(
    context: AuthorizedTenantContext,
    floorId: string,
    query: ListFloorPlansQuery,
  ): Promise<FloorPlansListPayload> {
    const normalizedFloorId = assertValidUuid(floorId, 'floor');
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const floor = await this.repo.requireTenantFloor(context, tx, normalizedFloorId);
      await this.access.assertSiteAccess(
        context,
        policy,
        floor.building.siteId,
        `/api/v1/floors/${normalizedFloorId}/floor-plans`,
      );

      const plans = await tx.floorPlan.findMany({
        where: this.repo.scopedWhere(context, { floorId: floor.id }),
        include: {
          versions: {
            select: { id: true, versionNumber: true, status: true, createdAt: true },
            orderBy: { versionNumber: 'desc' },
          },
        },
        orderBy: [{ name: 'asc' }],
      });

      const searchTerm = query.search?.trim().toLowerCase();
      const filtered = plans.filter((plan) => {
        if (!query.includeArchived && query.status !== 'ARCHIVED' && plan.status === 'ARCHIVED') {
          return false;
        }
        if (query.status && plan.status !== query.status) {
          return false;
        }
        if (searchTerm) {
          const hay = `${plan.name} ${plan.description ?? ''}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      });

      const items: FloorPlanSummary[] = filtered.slice(offset, offset + query.limit).map((plan) => {
        const latestVer = plan.versions[0];
        const latestDraft = plan.versions.find((v) => v.status === 'DRAFT');
        return {
          id: plan.id,
          tenantId: plan.tenantId,
          siteId: floor.building.siteId,
          siteName: floor.building.site.name,
          buildingId: floor.buildingId,
          buildingName: floor.building.name,
          floorId: plan.floorId,
          floorName: floor.name,
          floorCode: floor.floorCode,
          name: plan.name,
          description: plan.description,
          status: plan.status as FloorPlanStatus,
          measurementUnit: plan.measurementUnit,
          widthMeters: roundMeters(toFiniteNumber(plan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(plan.heightMeters)),
          gridSizeMeters: roundMeters(toFiniteNumber(plan.gridSizeMeters)),
          publishedVersionId: plan.publishedVersionId,
          latestVersionNumber: latestVer?.versionNumber ?? 1,
          latestDraftVersionId: latestDraft?.id ?? null,
          versionCount: plan.versions.length,
          archivedAt: toNullableIsoString(plan.archivedAt),
          createdAt: toIsoString(plan.createdAt),
          updatedAt: toIsoString(plan.updatedAt),
        };
      });

      return {
        items,
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < filtered.length,
      };
    });
  }

  async createFloorPlan(
    context: AuthorizedTenantContext,
    floorId: string,
    input: CreateFloorPlanRequest,
  ): Promise<FloorPlanDetail> {
    const normalizedFloorId = assertValidUuid(floorId, 'floor');
    const trimmedName = input.name.trim();

    const createdPlanId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const floor = await this.repo.requireTenantFloor(context, tx, normalizedFloorId);
      await this.access.assertSiteAccess(
        context,
        policy,
        floor.building.siteId,
        `/api/v1/floors/${normalizedFloorId}/floor-plans`,
      );

      if (
        isFacilityClosed(floor.status) ||
        isFacilityClosed(floor.building.status) ||
        isFacilityClosed(floor.building.site.status)
      ) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot create floor plans under a decommissioned or archived facility node.',
        });
      }

      const siblings = await tx.floorPlan.findMany({
        where: this.repo.scopedWhere(context, { floorId: floor.id }),
        select: { id: true, name: true },
      });
      if (siblings.some((s) => s.name.trim().toLowerCase() === trimmedName.toLowerCase())) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `A floor plan named "${trimmedName}" already exists on this floor.`,
        });
      }

      try {
        const plan = await tx.floorPlan.create({
          data: this.repo.createPayload(context, {
            floorId: floor.id,
            name: trimmedName,
            description: input.description ?? null,
            status: 'DRAFT' as const,
            measurementUnit: input.measurementUnit,
            widthMeters: input.widthMeters,
            heightMeters: input.heightMeters,
            gridSizeMeters: input.gridSizeMeters,
            createdByUserId: context.userId,
            updatedByUserId: context.userId,
          }),
        });

        const draftVersion = await tx.floorPlanVersion.create({
          data: this.repo.createPayload(context, {
            floorPlanId: plan.id,
            versionNumber: 1,
            status: 'DRAFT' as const,
            revision: 1,
            description: 'Initial draft layout',
            createdByUserId: context.userId,
            updatedByUserId: context.userId,
          }),
        });

        await this.orgAudit?.recordInTx(tx, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          eventCategory: 'FLOOR_PLAN_CREATED',
          outcome: 'ALLOWED',
          reasonCode: 'FLOOR_PLAN_CREATED',
          correlationId: context.correlationId,
          resource: `floor_plans:${plan.id}`,
          metadata: {
            siteId: floor.building.siteId,
            buildingId: floor.buildingId,
            floorId: floor.id,
            floorPlanId: plan.id,
            versionId: draftVersion.id,
            widthMeters: input.widthMeters,
            heightMeters: input.heightMeters,
          },
        });

        await this.orgAudit?.recordInTx(tx, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          eventCategory: 'FLOOR_PLAN_DRAFT_CREATED',
          outcome: 'ALLOWED',
          reasonCode: 'INITIAL_DRAFT_CREATED',
          correlationId: context.correlationId,
          resource: `floor_plan_versions:${draftVersion.id}`,
          metadata: {
            floorPlanId: plan.id,
            versionId: draftVersion.id,
            versionNumber: 1,
          },
        });

        return plan.id;
      } catch (err) {
        this.repo.rethrowDbError(err, 'Floor plan name already exists on this floor.');
      }
    });

    await this.securityAudit.record({
      eventCategory: 'FLOOR_PLAN_CREATED',
      outcome: 'ALLOWED',
      reasonCode: 'FLOOR_PLAN_CREATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/floor-plans/${createdPlanId}`,
      metadata: { floorId: normalizedFloorId, floorPlanId: createdPlanId },
    });

    return this.getFloorPlanDetail(context, createdPlanId);
  }

  async getFloorPlanDetail(
    context: AuthorizedTenantContext,
    floorPlanId: string,
  ): Promise<FloorPlanDetail> {
    const normalizedId = assertValidUuid(floorPlanId, 'floor plan');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const plan = await this.repo.requireTenantFloorPlan(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        plan.floor.building.siteId,
        `/api/v1/floor-plans/${normalizedId}`,
      );

      const versions = await this.loadVersionSummariesInTx(context, tx, plan.id);
      const summary = this.buildFloorPlanSummary(plan, versions);

      return {
        ...summary,
        versions,
        backgroundStorageConfigured: this.isBackgroundStorageConfigured(),
      };
    });
  }

  async updateFloorPlan(
    context: AuthorizedTenantContext,
    floorPlanId: string,
    input: UpdateFloorPlanRequest,
  ): Promise<FloorPlanDetail> {
    const normalizedId = assertValidUuid(floorPlanId, 'floor plan');
    const changedKeys = Object.keys(input).filter(
      (k) => input[k as keyof UpdateFloorPlanRequest] !== undefined,
    );
    if (changedKeys.length === 0) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one floor plan field to update.',
      });
    }

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantFloorPlan(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.floor.building.siteId,
        `/api/v1/floor-plans/${normalizedId}`,
      );

      if (existing.status === 'ARCHIVED' && input.status === undefined) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Archived floor plans cannot be modified unless restored from archive.',
        });
      }

      if (input.name !== undefined) {
        const nextName = input.name.trim();
        if (nextName.toLowerCase() !== existing.name.trim().toLowerCase()) {
          const siblings = await tx.floorPlan.findMany({
            where: this.repo.scopedWhere(context, { floorId: existing.floorId }),
            select: { id: true, name: true },
          });
          if (
            siblings.some(
              (s) => s.id !== existing.id && s.name.trim().toLowerCase() === nextName.toLowerCase(),
            )
          ) {
            throw new ConflictException({
              code: ERROR_CODES.CONFLICT,
              message: `A floor plan named "${nextName}" already exists on this floor.`,
            });
          }
        }
      }

      const nextWidth = input.widthMeters ?? roundMeters(toFiniteNumber(existing.widthMeters));
      const nextHeight = input.heightMeters ?? roundMeters(toFiniteNumber(existing.heightMeters));

      if (input.widthMeters !== undefined || input.heightMeters !== undefined) {
        const activeVersions = await tx.floorPlanVersion.findMany({
          where: this.repo.scopedWhere(context, {
            floorPlanId: existing.id,
            status: { in: ['DRAFT' as const, 'PUBLISHED' as const] },
          }),
          include: {
            elements: true,
          },
        });

        for (const ver of activeVersions) {
          const spatial = ver.elements.map((el) =>
            toSpatialElementInput(mapElementRowToDto(el as unknown as RawFloorPlanElementRow)),
          );
          const validation = validateFloorPlanLayout(
            { widthMeters: nextWidth, heightMeters: nextHeight },
            spatial,
          );
          const outOfBounds = validation.errors.filter((e) => e.code === 'OUT_OF_BOUNDS');
          if (outOfBounds.length > 0) {
            throwGeometryValidationError(
              outOfBounds,
              `Cannot resize floor plan below elements in v${ver.versionNumber} (${ver.status}).`,
            );
          }
        }
      }

      let nextStatus: FloorPlanStatus = existing.status as FloorPlanStatus;
      let nextArchivedAt: Date | null = existing.archivedAt;
      if (input.status !== undefined) {
        if (input.status === 'PUBLISHED' && !existing.publishedVersionId) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'Publish a draft version rather than setting plan status to PUBLISHED.',
          });
        }
        nextStatus = input.status;
        nextArchivedAt = input.status === 'ARCHIVED' ? new Date() : null;
      }

      await tx.floorPlan.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.measurementUnit !== undefined
            ? { measurementUnit: input.measurementUnit }
            : {}),
          ...(input.widthMeters !== undefined ? { widthMeters: input.widthMeters } : {}),
          ...(input.heightMeters !== undefined ? { heightMeters: input.heightMeters } : {}),
          ...(input.gridSizeMeters !== undefined ? { gridSizeMeters: input.gridSizeMeters } : {}),
          status: nextStatus,
          archivedAt: nextArchivedAt,
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'FLOOR_PLAN_METADATA_UPDATED',
        correlationId: context.correlationId,
        resource: `floor_plans:${existing.id}`,
        metadata: {
          floorPlanId: existing.id,
          updatedFields: changedKeys.join(','),
        },
      });
    });

    await this.securityAudit.record({
      eventCategory: 'FLOOR_PLAN_UPDATED',
      outcome: 'ALLOWED',
      reasonCode: 'FLOOR_PLAN_METADATA_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/floor-plans/${normalizedId}`,
      metadata: { floorPlanId: normalizedId },
    });

    return this.getFloorPlanDetail(context, normalizedId);
  }

  async deleteFloorPlan(
    context: AuthorizedTenantContext,
    floorPlanId: string,
  ): Promise<FloorPlanDeletePayload> {
    const normalizedId = assertValidUuid(floorPlanId, 'floor plan');

    const deleted = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantFloorPlan(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.floor.building.siteId,
        `/api/v1/floor-plans/${normalizedId}`,
      );

      const versions = await tx.floorPlanVersion.findMany({
        where: this.repo.scopedWhere(context, { floorPlanId: existing.id }),
        select: { id: true, status: true },
      });

      const hasPublishedOrArchived =
        existing.publishedVersionId !== null || versions.some((v) => v.status !== 'DRAFT');

      if (hasPublishedOrArchived) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message:
            'Floor plans with published or archived version history cannot be deleted; archive the plan instead.',
        });
      }

      const draftVersionIds = versions.map((v) => v.id);
      if (draftVersionIds.length > 0) {
        await tx.floorPlanElement.deleteMany({
          where: this.repo.scopedWhere(context, {
            floorPlanVersionId: { in: draftVersionIds },
          }),
        });
        await tx.floorPlanVersion.deleteMany({
          where: this.repo.scopedWhere(context, {
            floorPlanId: existing.id,
            status: 'DRAFT' as const,
          }),
        });
      }

      await tx.floorPlan.delete({
        where: { id: existing.id },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_DELETED',
        outcome: 'ALLOWED',
        reasonCode: 'UNPUBLISHED_FLOOR_PLAN_DELETED',
        correlationId: context.correlationId,
        resource: `floor_plans:${existing.id}`,
        metadata: {
          floorPlanId: existing.id,
          floorId: existing.floorId,
          name: existing.name,
        },
      });

      return {
        deletedFloorPlanId: existing.id,
        name: existing.name,
      };
    });

    await this.securityAudit.record({
      eventCategory: 'FLOOR_PLAN_DELETED',
      outcome: 'ALLOWED',
      reasonCode: 'UNPUBLISHED_FLOOR_PLAN_DELETED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/floor-plans/${normalizedId}`,
      metadata: { floorPlanId: normalizedId },
    });

    return deleted;
  }

  // ==================== VERSIONS ====================

  async listVersions(
    context: AuthorizedTenantContext,
    floorPlanId: string,
  ): Promise<FloorPlanVersionsListPayload> {
    const normalizedId = assertValidUuid(floorPlanId, 'floor plan');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const plan = await this.repo.requireTenantFloorPlan(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        plan.floor.building.siteId,
        `/api/v1/floor-plans/${normalizedId}/versions`,
      );

      const items = await this.loadVersionSummariesInTx(context, tx, plan.id);
      return { floorPlanId: plan.id, items };
    });
  }

  async createVersion(
    context: AuthorizedTenantContext,
    floorPlanId: string,
    input: CreateFloorPlanVersionRequest,
  ): Promise<FloorPlanVersionDetail> {
    const normalizedId = assertValidUuid(floorPlanId, 'floor plan');

    const newVersionId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const plan = await this.repo.requireTenantFloorPlan(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        plan.floor.building.siteId,
        `/api/v1/floor-plans/${normalizedId}/versions`,
      );

      if (plan.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot create new draft versions on an archived floor plan.',
        });
      }

      const existingVersions = await tx.floorPlanVersion.findMany({
        where: this.repo.scopedWhere(context, { floorPlanId: plan.id }),
        orderBy: { versionNumber: 'desc' },
      });

      const maxVersion = existingVersions[0]?.versionNumber ?? 0;
      const nextVersionNumber = maxVersion + 1;

      let sourceVersionId: string | null = null;
      if (input.sourceVersionId) {
        const requested = existingVersions.find((v) => v.id === input.sourceVersionId);
        if (!requested) {
          throw new NotFoundException({
            code: ERROR_CODES.NOT_FOUND,
            message: 'Source floor plan version was not found for this floor plan.',
          });
        }
        sourceVersionId = requested.id;
      } else if (input.copyElements) {
        sourceVersionId = plan.publishedVersionId ?? existingVersions[0]?.id ?? null;
      }

      const createdVersion = await tx.floorPlanVersion.create({
        data: this.repo.createPayload(context, {
          floorPlanId: plan.id,
          versionNumber: nextVersionNumber,
          status: 'DRAFT' as const,
          revision: 1,
          description: input.description ?? `Draft v${nextVersionNumber}`,
          sourceVersionId,
          createdByUserId: context.userId,
          updatedByUserId: context.userId,
        }),
      });

      if (input.copyElements && sourceVersionId) {
        await this.cloneVersionElementsInTx(
          context,
          tx,
          sourceVersionId,
          createdVersion.id,
          plan.floorId,
        );
      }

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_DRAFT_CREATED',
        outcome: 'ALLOWED',
        reasonCode: 'NEW_DRAFT_VERSION_CREATED',
        correlationId: context.correlationId,
        resource: `floor_plan_versions:${createdVersion.id}`,
        metadata: {
          floorPlanId: plan.id,
          versionId: createdVersion.id,
          versionNumber: nextVersionNumber,
          sourceVersionId,
        },
      });

      return createdVersion.id;
    });

    return this.getVersionDetail(context, newVersionId);
  }

  async getVersionDetail(
    context: AuthorizedTenantContext,
    versionId: string,
  ): Promise<FloorPlanVersionDetail> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}`,
      );

      const [allVersionSummaries, elements] = await Promise.all([
        this.loadVersionSummariesInTx(context, tx, version.floorPlanId),
        this.loadVersionElementDtosInTx(context, tx, version.id),
      ]);

      const versionSummary =
        allVersionSummaries.find((v) => v.id === version.id) ??
        (await this.buildSingleVersionSummaryInTx(context, tx, version));

      const floorPlanSummary = this.buildFloorPlanSummary(version.floorPlan, allVersionSummaries);

      const validation = validateFloorPlanLayout(
        {
          widthMeters: floorPlanSummary.widthMeters,
          heightMeters: floorPlanSummary.heightMeters,
        },
        elements.map(toSpatialElementInput),
      );

      return {
        version: versionSummary,
        floorPlan: floorPlanSummary,
        elements,
        validation,
      };
    });
  }

  async publishVersion(
    context: AuthorizedTenantContext,
    versionId: string,
    input: PublishFloorPlanVersionRequest,
  ): Promise<FloorPlanVersionDetail> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}/publish`,
      );

      if (version.floorPlan.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot publish a version for an archived floor plan.',
        });
      }

      if (
        isFacilityClosed(version.floorPlan.floor.status) ||
        isFacilityClosed(version.floorPlan.floor.building.status) ||
        isFacilityClosed(version.floorPlan.floor.building.site.status)
      ) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot publish floor plans under a decommissioned or archived facility.',
        });
      }

      await this.repo.lockDraftVersionAndBumpRevision(
        context,
        tx,
        version.id,
        input.expectedRevision,
      );

      const elements = await this.loadVersionElementDtosInTx(context, tx, version.id);
      await this.assertFacilityLinksInTx(
        context,
        tx,
        version.floorPlan.floorId,
        elements.map((e) => ({
          id: e.id,
          elementType: e.elementType,
          roomId: e.roomId,
          rowId: e.rowId,
        })),
      );

      const validation = validateFloorPlanLayout(
        {
          widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
        },
        elements.map(toSpatialElementInput),
      );

      if (!validation.valid) {
        throwGeometryValidationError(
          validation.errors,
          'Cannot publish floor plan version with spatial validation errors.',
        );
      }

      const now = new Date();
      await tx.floorPlanVersion.updateMany({
        where: this.repo.scopedWhere(context, {
          floorPlanId: version.floorPlanId,
          status: 'PUBLISHED' as const,
        }),
        data: {
          status: 'ARCHIVED',
          archivedAt: now,
        },
      });

      await tx.floorPlanVersion.update({
        where: { id: version.id },
        data: {
          status: 'PUBLISHED',
          publishedByUserId: context.userId,
          publishedAt: now,
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
      });

      await tx.floorPlan.update({
        where: { id: version.floorPlanId },
        data: {
          status: 'PUBLISHED',
          publishedVersionId: version.id,
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_PUBLISHED',
        outcome: 'ALLOWED',
        reasonCode: 'FLOOR_PLAN_VERSION_PUBLISHED',
        correlationId: context.correlationId,
        resource: `floor_plan_versions:${version.id}`,
        metadata: {
          floorPlanId: version.floorPlanId,
          versionId: version.id,
          versionNumber: version.versionNumber,
          elementCount: elements.length,
          warningCount: validation.warnings.length,
        },
      });
    });

    await this.securityAudit.record({
      eventCategory: 'FLOOR_PLAN_PUBLISHED',
      outcome: 'ALLOWED',
      reasonCode: 'FLOOR_PLAN_VERSION_PUBLISHED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/floor-plan-versions/${normalizedId}/publish`,
      metadata: { versionId: normalizedId },
    });

    return this.getVersionDetail(context, normalizedId);
  }

  async restoreDraftFromVersion(
    context: AuthorizedTenantContext,
    versionId: string,
    input: RestoreFloorPlanDraftRequest,
  ): Promise<FloorPlanVersionDetail> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');

    const restoredVersionId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const sourceVersion = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        sourceVersion.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}/restore-draft`,
      );

      if (sourceVersion.floorPlan.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot restore a draft onto an archived floor plan.',
        });
      }

      const latest = await tx.floorPlanVersion.findFirst({
        where: this.repo.scopedWhere(context, { floorPlanId: sourceVersion.floorPlanId }),
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });

      const nextVersionNumber = (latest?.versionNumber ?? sourceVersion.versionNumber) + 1;
      const newDraft = await tx.floorPlanVersion.create({
        data: this.repo.createPayload(context, {
          floorPlanId: sourceVersion.floorPlanId,
          versionNumber: nextVersionNumber,
          status: 'DRAFT' as const,
          revision: 1,
          description: input.description ?? `Restored draft from v${sourceVersion.versionNumber}`,
          sourceVersionId: sourceVersion.id,
          createdByUserId: context.userId,
          updatedByUserId: context.userId,
        }),
      });

      await this.cloneVersionElementsInTx(
        context,
        tx,
        sourceVersion.id,
        newDraft.id,
        sourceVersion.floorPlan.floorId,
      );

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_VERSION_RESTORED',
        outcome: 'ALLOWED',
        reasonCode: 'DRAFT_RESTORED_FROM_VERSION',
        correlationId: context.correlationId,
        resource: `floor_plan_versions:${newDraft.id}`,
        metadata: {
          floorPlanId: sourceVersion.floorPlanId,
          sourceVersionId: sourceVersion.id,
          sourceVersionNumber: sourceVersion.versionNumber,
          newVersionId: newDraft.id,
          newVersionNumber: nextVersionNumber,
        },
      });

      return newDraft.id;
    });

    await this.securityAudit.record({
      eventCategory: 'FLOOR_PLAN_VERSION_RESTORED',
      outcome: 'ALLOWED',
      reasonCode: 'DRAFT_RESTORED_FROM_VERSION',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/floor-plan-versions/${normalizedId}/restore-draft`,
      metadata: { sourceVersionId: normalizedId, restoredVersionId },
    });

    return this.getVersionDetail(context, restoredVersionId);
  }

  // ==================== ELEMENTS & VALIDATION ====================

  async listElements(
    context: AuthorizedTenantContext,
    versionId: string,
  ): Promise<FloorPlanElementsListPayload> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}/elements`,
      );

      const items = await this.loadVersionElementDtosInTx(context, tx, version.id);
      return {
        versionId: version.id,
        versionNumber: version.versionNumber,
        status: version.status,
        revision: version.revision,
        items,
      };
    });
  }

  async createElement(
    context: AuthorizedTenantContext,
    versionId: string,
    input: CreateFloorPlanElementRequest,
  ): Promise<FloorPlanElementMutationPayload> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');
    const elementInput = input.element;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}/elements`,
      );

      const nextRevision = await this.repo.lockDraftVersionAndBumpRevision(
        context,
        tx,
        version.id,
        input.expectedRevision,
      );

      const existingDtos = await this.loadVersionElementDtosInTx(context, tx, version.id);
      const resolvedLink = await this.resolveAndVerifyElementLinksInTx(
        context,
        tx,
        version.floorPlan.floorId,
        {
          elementType: elementInput.elementType,
          roomId: elementInput.roomId,
          rowId: elementInput.rowId,
        },
      );

      const newElementId = randomUUID();
      const candidateSpatial: SpatialElementInput = {
        id: newElementId,
        elementType: elementInput.elementType,
        shapeType: elementInput.shapeType,
        name: elementInput.name,
        roomId: resolvedLink.roomId,
        rowId: resolvedLink.rowId,
        x: elementInput.x,
        y: elementInput.y,
        width: elementInput.width,
        height: elementInput.height,
        rotation: elementInput.rotation,
        geometryJson: elementInput.geometryJson,
        isVisible: elementInput.isVisible,
        metadataJson: elementInput.metadataJson,
      };

      const validation = validateFloorPlanLayout(
        {
          widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
        },
        [...existingDtos.map(toSpatialElementInput), candidateSpatial],
      );

      if (!validation.valid) {
        throwGeometryValidationError(validation.errors);
      }

      try {
        const created = await tx.floorPlanElement.create({
          data: this.repo.createPayload(context, {
            id: newElementId,
            floorPlanVersionId: version.id,
            roomId: resolvedLink.roomId,
            rowId: resolvedLink.rowId,
            elementType: elementInput.elementType,
            shapeType: elementInput.shapeType,
            name: elementInput.name.trim(),
            x: elementInput.x,
            y: elementInput.y,
            width: elementInput.width,
            height: elementInput.height,
            rotation: elementInput.rotation,
            ...(toNullableJsonValue(elementInput.geometryJson) !== undefined
              ? { geometryJson: toNullableJsonValue(elementInput.geometryJson) }
              : {}),
            layer: elementInput.layer || FLOOR_PLAN_DEFAULT_LAYERS[elementInput.elementType],
            zIndex: elementInput.zIndex,
            isVisible: elementInput.isVisible,
            isLocked: elementInput.isLocked,
            ...(toNullableJsonValue(elementInput.metadataJson) !== undefined
              ? { metadataJson: toNullableJsonValue(elementInput.metadataJson) }
              : {}),
          }),
          include: ELEMENT_INCLUDE,
        });

        await this.orgAudit?.recordInTx(tx, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          eventCategory: 'FLOOR_PLAN_ELEMENT_CREATED',
          outcome: 'ALLOWED',
          reasonCode: 'ELEMENT_CREATED',
          correlationId: context.correlationId,
          resource: `floor_plan_elements:${created.id}`,
          metadata: {
            floorPlanId: version.floorPlanId,
            versionId: version.id,
            elementId: created.id,
            elementType: created.elementType,
          },
        });

        return {
          versionId: version.id,
          revision: nextRevision,
          element: mapElementRowToDto(created as unknown as RawFloorPlanElementRow),
          validation,
        };
      } catch (err) {
        this.repo.rethrowDbError(err, 'Duplicate room or row placement in floor plan version.');
      }
    });
  }

  async updateElement(
    context: AuthorizedTenantContext,
    versionId: string,
    elementId: string,
    input: UpdateFloorPlanElementRequest,
  ): Promise<FloorPlanElementMutationPayload> {
    const normalizedVersionId = assertValidUuid(versionId, 'floor plan version');
    const normalizedElementId = assertValidUuid(elementId, 'floor plan element');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedVersionId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedVersionId}/elements/${normalizedElementId}`,
      );

      const nextRevision = await this.repo.lockDraftVersionAndBumpRevision(
        context,
        tx,
        version.id,
        input.expectedRevision,
      );

      const existingDtos = await this.loadVersionElementDtosInTx(context, tx, version.id);
      const target = existingDtos.find((e) => e.id === normalizedElementId);
      if (!target) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Floor plan element was not found in this version.',
        });
      }

      const nextType = input.elementType ?? target.elementType;
      const nextRoomIdRaw = input.roomId !== undefined ? input.roomId : target.roomId;
      const nextRowIdRaw = input.rowId !== undefined ? input.rowId : target.rowId;
      const resolvedLink = await this.resolveAndVerifyElementLinksInTx(
        context,
        tx,
        version.floorPlan.floorId,
        {
          elementType: nextType,
          roomId: nextRoomIdRaw,
          rowId: nextRowIdRaw,
        },
      );

      const mergedSpatial: SpatialElementInput = {
        id: target.id,
        elementType: nextType,
        shapeType: input.shapeType ?? target.shapeType,
        name: input.name !== undefined ? input.name.trim() : target.name,
        roomId: resolvedLink.roomId,
        rowId: resolvedLink.rowId,
        x: input.x ?? target.x,
        y: input.y ?? target.y,
        width: input.width ?? target.width,
        height: input.height ?? target.height,
        rotation: input.rotation ?? target.rotation,
        geometryJson: input.geometryJson !== undefined ? input.geometryJson : target.geometryJson,
        isVisible: input.isVisible ?? target.isVisible,
        metadataJson: input.metadataJson !== undefined ? input.metadataJson : target.metadataJson,
      };

      const allSpatial = existingDtos.map((d) =>
        d.id === target.id ? mergedSpatial : toSpatialElementInput(d),
      );
      const validation = validateFloorPlanLayout(
        {
          widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
        },
        allSpatial,
      );

      if (!validation.valid) {
        throwGeometryValidationError(validation.errors);
      }

      try {
        const updated = await tx.floorPlanElement.update({
          where: { id: target.id },
          data: {
            elementType: mergedSpatial.elementType,
            shapeType: mergedSpatial.shapeType,
            name: mergedSpatial.name,
            roomId: mergedSpatial.roomId,
            rowId: mergedSpatial.rowId,
            x: mergedSpatial.x,
            y: mergedSpatial.y,
            width: mergedSpatial.width,
            height: mergedSpatial.height,
            rotation: mergedSpatial.rotation,
            ...(input.geometryJson !== undefined
              ? { geometryJson: toNullableJsonUpdateValue(input.geometryJson) }
              : {}),
            ...(input.layer !== undefined ? { layer: input.layer } : {}),
            ...(input.zIndex !== undefined ? { zIndex: input.zIndex } : {}),
            ...(input.isVisible !== undefined ? { isVisible: input.isVisible } : {}),
            ...(input.isLocked !== undefined ? { isLocked: input.isLocked } : {}),
            ...(input.metadataJson !== undefined
              ? { metadataJson: toNullableJsonUpdateValue(input.metadataJson) }
              : {}),
          },
          include: ELEMENT_INCLUDE,
        });

        await this.orgAudit?.recordInTx(tx, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          eventCategory: 'FLOOR_PLAN_ELEMENT_UPDATED',
          outcome: 'ALLOWED',
          reasonCode: 'ELEMENT_UPDATED',
          correlationId: context.correlationId,
          resource: `floor_plan_elements:${target.id}`,
          metadata: {
            floorPlanId: version.floorPlanId,
            versionId: version.id,
            elementId: target.id,
          },
        });

        return {
          versionId: version.id,
          revision: nextRevision,
          element: mapElementRowToDto(updated as unknown as RawFloorPlanElementRow),
          validation,
        };
      } catch (err) {
        this.repo.rethrowDbError(err, 'Element update violates floor plan uniqueness constraints.');
      }
    });
  }

  async deleteElement(
    context: AuthorizedTenantContext,
    versionId: string,
    elementId: string,
    expectedRevision?: number,
  ): Promise<FloorPlanElementDeletePayload> {
    const normalizedVersionId = assertValidUuid(versionId, 'floor plan version');
    const normalizedElementId = assertValidUuid(elementId, 'floor plan element');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedVersionId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedVersionId}/elements/${normalizedElementId}`,
      );

      const nextRevision = await this.repo.lockDraftVersionAndBumpRevision(
        context,
        tx,
        version.id,
        expectedRevision,
      );

      const existingDtos = await this.loadVersionElementDtosInTx(context, tx, version.id);
      const target = existingDtos.find((e) => e.id === normalizedElementId);
      if (!target) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Floor plan element was not found in this version.',
        });
      }

      // If deleting a WALL, unlink dependent DOOR/WINDOW elements so they do not hold stale wall IDs
      if (target.elementType === 'WALL') {
        for (const el of existingDtos) {
          if (
            (el.elementType === 'DOOR' || el.elementType === 'WINDOW') &&
            el.metadataJson?.linkedWallId === target.id
          ) {
            const { linkedWallId: _removed, ...restMeta } = el.metadataJson;
            const hasRemainingMeta = Object.keys(restMeta).length > 0;
            await tx.floorPlanElement.update({
              where: { id: el.id },
              data: {
                metadataJson: toNullableJsonUpdateValue(hasRemainingMeta ? restMeta : null),
              },
            });
          }
        }
      }

      await tx.floorPlanElement.delete({
        where: { id: target.id },
      });

      const remaining = await this.loadVersionElementDtosInTx(context, tx, version.id);
      const validation = validateFloorPlanLayout(
        {
          widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
        },
        remaining.map(toSpatialElementInput),
      );

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_ELEMENT_DELETED',
        outcome: 'ALLOWED',
        reasonCode: 'ELEMENT_REMOVED_FROM_LAYOUT',
        correlationId: context.correlationId,
        resource: `floor_plan_elements:${target.id}`,
        metadata: {
          floorPlanId: version.floorPlanId,
          versionId: version.id,
          elementId: target.id,
          elementType: target.elementType,
        },
      });

      return {
        versionId: version.id,
        deletedElementId: target.id,
        revision: nextRevision,
        validation,
      };
    });
  }

  async bulkUpdateElements(
    context: AuthorizedTenantContext,
    versionId: string,
    input: BulkUpdateFloorPlanElementsRequest,
  ): Promise<FloorPlanBulkMutationPayload> {
    const normalizedVersionId = assertValidUuid(versionId, 'floor plan version');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedVersionId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedVersionId}/elements/bulk`,
      );

      const nextRevision = await this.repo.lockDraftVersionAndBumpRevision(
        context,
        tx,
        version.id,
        input.expectedRevision,
      );

      const existingDtos = await this.loadVersionElementDtosInTx(context, tx, version.id);
      const existingMap = new Map(existingDtos.map((d) => [d.id, d]));

      const uniqueDeleteIds = [...new Set(input.deleteIds.map((id) => id.toLowerCase()))];
      for (const delId of uniqueDeleteIds) {
        if (!existingMap.has(delId)) {
          throw new NotFoundException({
            code: ERROR_CODES.NOT_FOUND,
            message: `Element ${delId} does not belong to version ${version.id}.`,
          });
        }
      }

      const candidateUpsertIds = input.upserts
        .map((u) => u.id?.toLowerCase())
        .filter((id): id is string => Boolean(id));

      if (candidateUpsertIds.length > 0) {
        const collisionRows = await tx.floorPlanElement.findMany({
          where: this.repo.scopedWhere(context, { id: { in: candidateUpsertIds } }),
          select: { id: true, floorPlanVersionId: true },
        });
        const foreign = collisionRows.find((r) => r.floorPlanVersionId !== version.id);
        if (foreign) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Element ${foreign.id} belongs to another floor plan version and cannot be modified here.`,
          });
        }
      }

      const resolvedUpserts = [];
      for (const item of input.upserts) {
        const itemId = item.id ? item.id.toLowerCase() : randomUUID();
        const link = await this.resolveAndVerifyElementLinksInTx(
          context,
          tx,
          version.floorPlan.floorId,
          {
            elementType: item.elementType,
            roomId: item.roomId,
            rowId: item.rowId,
          },
        );
        resolvedUpserts.push({
          ...item,
          id: itemId,
          roomId: link.roomId,
          rowId: link.rowId,
          isExisting: existingMap.has(itemId),
        });
      }

      // Compute resulting layout set deterministically before persisting
      const deleteSet = new Set(uniqueDeleteIds);
      const resultingMap = new Map<string, SpatialElementInput>();
      for (const existing of existingDtos) {
        if (!deleteSet.has(existing.id)) {
          resultingMap.set(existing.id, toSpatialElementInput(existing));
        }
      }
      for (const up of resolvedUpserts) {
        if (deleteSet.has(up.id)) continue;
        resultingMap.set(up.id, {
          id: up.id,
          elementType: up.elementType,
          shapeType: up.shapeType,
          name: up.name.trim(),
          roomId: up.roomId,
          rowId: up.rowId,
          x: up.x,
          y: up.y,
          width: up.width,
          height: up.height,
          rotation: up.rotation,
          geometryJson: up.geometryJson,
          isVisible: up.isVisible,
          metadataJson: up.metadataJson,
        });
      }

      const validation = validateFloorPlanLayout(
        {
          widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
        },
        [...resultingMap.values()],
      );

      if (!validation.valid) {
        throwGeometryValidationError(validation.errors);
      }

      try {
        if (uniqueDeleteIds.length > 0) {
          await tx.floorPlanElement.deleteMany({
            where: this.repo.scopedWhere(context, {
              floorPlanVersionId: version.id,
              id: { in: uniqueDeleteIds },
            }),
          });
        }

        for (const up of resolvedUpserts) {
          if (deleteSet.has(up.id)) continue;
          if (up.isExisting) {
            await tx.floorPlanElement.update({
              where: { id: up.id },
              data: {
                elementType: up.elementType,
                shapeType: up.shapeType,
                name: up.name.trim(),
                roomId: up.roomId,
                rowId: up.rowId,
                x: up.x,
                y: up.y,
                width: up.width,
                height: up.height,
                rotation: up.rotation,
                geometryJson: toNullableJsonUpdateValue(up.geometryJson),
                layer: up.layer || FLOOR_PLAN_DEFAULT_LAYERS[up.elementType],
                zIndex: up.zIndex,
                isVisible: up.isVisible,
                isLocked: up.isLocked,
                metadataJson: toNullableJsonUpdateValue(up.metadataJson),
              },
            });
          } else {
            await tx.floorPlanElement.create({
              data: this.repo.createPayload(context, {
                id: up.id,
                floorPlanVersionId: version.id,
                roomId: up.roomId,
                rowId: up.rowId,
                elementType: up.elementType,
                shapeType: up.shapeType,
                name: up.name.trim(),
                x: up.x,
                y: up.y,
                width: up.width,
                height: up.height,
                rotation: up.rotation,
                ...(toNullableJsonValue(up.geometryJson) !== undefined
                  ? { geometryJson: toNullableJsonValue(up.geometryJson) }
                  : {}),
                layer: up.layer || FLOOR_PLAN_DEFAULT_LAYERS[up.elementType],
                zIndex: up.zIndex,
                isVisible: up.isVisible,
                isLocked: up.isLocked,
                ...(toNullableJsonValue(up.metadataJson) !== undefined
                  ? { metadataJson: toNullableJsonValue(up.metadataJson) }
                  : {}),
              }),
            });
          }
        }

        if (input.description !== undefined) {
          await tx.floorPlanVersion.update({
            where: { id: version.id },
            data: { description: input.description },
          });
        }
      } catch (err) {
        this.repo.rethrowDbError(err, 'Bulk update violates floor plan uniqueness constraints.');
      }

      const elements = await this.loadVersionElementDtosInTx(context, tx, version.id);

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_DRAFT_SAVED',
        outcome: 'ALLOWED',
        reasonCode: 'BULK_DRAFT_SAVED',
        correlationId: context.correlationId,
        resource: `floor_plan_versions:${version.id}`,
        metadata: {
          floorPlanId: version.floorPlanId,
          versionId: version.id,
          upsertedCount: resolvedUpserts.length,
          deletedCount: uniqueDeleteIds.length,
          revision: nextRevision,
        },
      });

      return {
        versionId: version.id,
        revision: nextRevision,
        elements,
        validation,
      };
    });
  }

  async validateVersion(
    context: AuthorizedTenantContext,
    versionId: string,
    input: ValidateFloorPlanVersionRequest,
  ): Promise<FloorPlanValidationResult> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}/validate`,
      );

      let spatialElements: SpatialElementInput[];
      if (input.elements !== undefined) {
        const extraErrors: FloorPlanValidationIssue[] = [];
        spatialElements = [];
        for (let i = 0; i < input.elements.length; i++) {
          const item = input.elements[i]!;
          const elemId = item.id ?? `candidate-${i}`;
          try {
            const link = await this.resolveAndVerifyElementLinksInTx(
              context,
              tx,
              version.floorPlan.floorId,
              {
                elementType: item.elementType,
                roomId: item.roomId,
                rowId: item.rowId,
              },
            );
            spatialElements.push({
              id: elemId,
              elementType: item.elementType,
              shapeType: item.shapeType,
              name: item.name,
              roomId: link.roomId,
              rowId: link.rowId,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              rotation: item.rotation,
              geometryJson: item.geometryJson,
              isVisible: item.isVisible,
              metadataJson: item.metadataJson,
            });
          } catch (err) {
            extraErrors.push({
              code: 'INVALID_FACILITY_LINK',
              severity: 'ERROR',
              elementId: elemId,
              elementName: item.name,
              message: err instanceof Error ? err.message : 'Invalid linked room or row.',
            });
          }
        }
        const result = validateFloorPlanLayout(
          {
            widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
            heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
          },
          spatialElements,
        );
        return {
          valid: extraErrors.length === 0 && result.valid,
          errors: [...extraErrors, ...result.errors],
          warnings: result.warnings,
        };
      }

      const persisted = await this.loadVersionElementDtosInTx(context, tx, version.id);
      return validateFloorPlanLayout(
        {
          widthMeters: roundMeters(toFiniteNumber(version.floorPlan.widthMeters)),
          heightMeters: roundMeters(toFiniteNumber(version.floorPlan.heightMeters)),
        },
        persisted.map(toSpatialElementInput),
      );
    });
  }

  async exportVersionSvg(
    context: AuthorizedTenantContext,
    versionId: string,
  ): Promise<FloorPlanSvgExportPayload> {
    const normalizedId = assertValidUuid(versionId, 'floor plan version');

    const exported = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const version = await this.repo.requireTenantVersion(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        version.floorPlan.floor.building.siteId,
        `/api/v1/floor-plan-versions/${normalizedId}/export/svg`,
      );

      const elements = await this.loadVersionElementDtosInTx(context, tx, version.id);
      const widthMeters = roundMeters(toFiniteNumber(version.floorPlan.widthMeters));
      const heightMeters = roundMeters(toFiniteNumber(version.floorPlan.heightMeters));
      const gridSizeMeters = roundMeters(toFiniteNumber(version.floorPlan.gridSizeMeters));

      const svg = renderFloorPlanSvgDocument({
        planName: version.floorPlan.name,
        floorName: version.floorPlan.floor.name,
        widthMeters,
        heightMeters,
        gridSizeMeters,
        versionNumber: version.versionNumber,
        status: version.status,
        elements: elements.map(toSvgExportElementInput),
      });

      const filename = sanitizeDownloadFilename(version.floorPlan.name, version.versionNumber);

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_PLAN_EXPORTED',
        outcome: 'ALLOWED',
        reasonCode: 'FLOOR_PLAN_SVG_EXPORTED',
        correlationId: context.correlationId,
        resource: `floor_plan_versions:${version.id}`,
        metadata: {
          floorPlanId: version.floorPlanId,
          versionId: version.id,
          versionNumber: version.versionNumber,
          visibleElementCount: elements.filter((e) => e.isVisible).length,
        },
      });

      return {
        floorPlanId: version.floorPlanId,
        versionId: version.id,
        versionNumber: version.versionNumber,
        status: version.status,
        filename,
        mimeType: 'image/svg+xml' as const,
        widthMeters,
        heightMeters,
        elementCount: elements.filter((e) => e.isVisible).length,
        svg,
        exportedAt: new Date().toISOString(),
      };
    });

    await this.securityAudit.record({
      eventCategory: 'FLOOR_PLAN_EXPORTED',
      outcome: 'ALLOWED',
      reasonCode: 'FLOOR_PLAN_SVG_EXPORTED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/floor-plan-versions/${normalizedId}/export/svg`,
      metadata: {
        versionId: normalizedId,
        elementCount: exported.elementCount,
      },
    });

    return exported;
  }

  async getFacilityContext(
    context: AuthorizedTenantContext,
    floorPlanId: string,
  ): Promise<FloorPlanFacilityContextPayload> {
    const normalizedId = assertValidUuid(floorPlanId, 'floor plan');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const plan = await this.repo.requireTenantFloorPlan(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        plan.floor.building.siteId,
        `/api/v1/floor-plans/${normalizedId}/facility-context`,
      );

      const rooms = await tx.room.findMany({
        where: this.repo.scopedWhere(context, {
          floorId: plan.floorId,
          status: { not: 'ARCHIVED' as const },
        }),
        orderBy: [{ name: 'asc' }],
      });

      const roomIds = rooms.map((r) => r.id);
      const rows =
        roomIds.length > 0
          ? await tx.facilityRow.findMany({
              where: this.repo.scopedWhere(context, {
                roomId: { in: roomIds },
                status: { not: 'ARCHIVED' as const },
              }),
              orderBy: [{ rowCode: 'asc' }],
            })
          : [];

      const rowsByRoom = new Map<string, typeof rows>();
      for (const rw of rows) {
        const list = rowsByRoom.get(rw.roomId) ?? [];
        list.push(rw);
        rowsByRoom.set(rw.roomId, list);
      }

      return {
        floorPlanId: plan.id,
        siteId: plan.floor.building.siteId,
        siteName: plan.floor.building.site.name,
        buildingId: plan.floor.buildingId,
        buildingName: plan.floor.building.name,
        floorId: plan.floorId,
        floorName: plan.floor.name,
        floorCode: plan.floor.floorCode,
        rooms: rooms.map((rm) => ({
          id: rm.id,
          name: rm.name,
          roomCode: rm.roomCode,
          roomType: rm.roomType,
          status: rm.status,
          areaSqm: rm.areaSqm !== null ? toFiniteNumber(rm.areaSqm).toFixed(2) : null,
          rows: (rowsByRoom.get(rm.id) ?? []).map((rw) => ({
            id: rw.id,
            roomId: rw.roomId,
            name: rw.name,
            rowCode: rw.rowCode,
            orientation: rw.orientation,
            status: rw.status,
          })),
        })),
      };
    });
  }

  // ==================== INTERNAL HELPERS ====================

  private buildFloorPlanSummary(
    plan: {
      id: string;
      tenantId: string;
      floorId: string;
      name: string;
      description: string | null;
      status: string;
      measurementUnit: 'METERS' | 'FEET';
      widthMeters: unknown;
      heightMeters: unknown;
      gridSizeMeters: unknown;
      publishedVersionId: string | null;
      archivedAt: Date | string | null;
      createdAt: Date | string;
      updatedAt: Date | string;
      floor: {
        id: string;
        name: string;
        floorCode: string;
        buildingId: string;
        building: {
          id: string;
          name: string;
          siteId: string;
          site: { id: string; name: string };
        };
      };
    },
    versions: readonly FloorPlanVersionSummary[],
  ): FloorPlanSummary {
    const latestVer = versions[0];
    const latestDraft = versions.find((v) => v.status === 'DRAFT');

    return {
      id: plan.id,
      tenantId: plan.tenantId,
      siteId: plan.floor.building.siteId,
      siteName: plan.floor.building.site.name,
      buildingId: plan.floor.buildingId,
      buildingName: plan.floor.building.name,
      floorId: plan.floorId,
      floorName: plan.floor.name,
      floorCode: plan.floor.floorCode,
      name: plan.name,
      description: plan.description,
      status: plan.status as FloorPlanStatus,
      measurementUnit: plan.measurementUnit,
      widthMeters: roundMeters(toFiniteNumber(plan.widthMeters)),
      heightMeters: roundMeters(toFiniteNumber(plan.heightMeters)),
      gridSizeMeters: roundMeters(toFiniteNumber(plan.gridSizeMeters)),
      publishedVersionId: plan.publishedVersionId,
      latestVersionNumber: latestVer?.versionNumber ?? 1,
      latestDraftVersionId: latestDraft?.id ?? null,
      versionCount: versions.length,
      archivedAt: toNullableIsoString(plan.archivedAt),
      createdAt: toIsoString(plan.createdAt),
      updatedAt: toIsoString(plan.updatedAt),
    };
  }

  private async loadVersionSummariesInTx(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    floorPlanId: string,
  ): Promise<FloorPlanVersionSummary[]> {
    const [versions, elements] = await Promise.all([
      tx.floorPlanVersion.findMany({
        where: this.repo.scopedWhere(context, { floorPlanId }),
        orderBy: { versionNumber: 'desc' },
      }),
      tx.floorPlanElement.findMany({
        where: this.repo.scopedWhere(context),
        select: { floorPlanVersionId: true },
      }),
    ]);

    const userIds = new Set<string>();
    for (const v of versions) {
      if (v.createdByUserId) userIds.add(v.createdByUserId);
      if (v.publishedByUserId) userIds.add(v.publishedByUserId);
    }

    const users =
      userIds.size > 0
        ? await tx.user.findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, displayName: true },
          })
        : [];
    const nameByUserId = new Map(users.map((u) => [u.id, u.displayName]));

    const countByVersion = new Map<string, number>();
    for (const el of elements) {
      countByVersion.set(
        el.floorPlanVersionId,
        (countByVersion.get(el.floorPlanVersionId) ?? 0) + 1,
      );
    }

    return versions.map((v) => ({
      id: v.id,
      tenantId: v.tenantId,
      floorPlanId: v.floorPlanId,
      versionNumber: v.versionNumber,
      status: v.status,
      revision: v.revision,
      description: v.description,
      sourceVersionId: v.sourceVersionId,
      createdByUserId: v.createdByUserId,
      createdByDisplayName: v.createdByUserId
        ? (nameByUserId.get(v.createdByUserId) ?? null)
        : null,
      publishedByUserId: v.publishedByUserId,
      publishedByDisplayName: v.publishedByUserId
        ? (nameByUserId.get(v.publishedByUserId) ?? null)
        : null,
      elementCount: countByVersion.get(v.id) ?? 0,
      createdAt: toIsoString(v.createdAt),
      updatedAt: toIsoString(v.updatedAt),
      publishedAt: toNullableIsoString(v.publishedAt),
      archivedAt: toNullableIsoString(v.archivedAt),
    }));
  }

  private async buildSingleVersionSummaryInTx(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    version: {
      id: string;
      tenantId: string;
      floorPlanId: string;
      versionNumber: number;
      status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
      revision: number;
      description: string | null;
      sourceVersionId: string | null;
      createdByUserId: string | null;
      publishedByUserId: string | null;
      createdAt: Date | string;
      updatedAt: Date | string;
      publishedAt: Date | string | null;
      archivedAt: Date | string | null;
    },
  ): Promise<FloorPlanVersionSummary> {
    const count = await tx.floorPlanElement.count({
      where: this.repo.scopedWhere(context, { floorPlanVersionId: version.id }),
    });
    return {
      id: version.id,
      tenantId: version.tenantId,
      floorPlanId: version.floorPlanId,
      versionNumber: version.versionNumber,
      status: version.status,
      revision: version.revision,
      description: version.description,
      sourceVersionId: version.sourceVersionId,
      createdByUserId: version.createdByUserId,
      createdByDisplayName: null,
      publishedByUserId: version.publishedByUserId,
      publishedByDisplayName: null,
      elementCount: count,
      createdAt: toIsoString(version.createdAt),
      updatedAt: toIsoString(version.updatedAt),
      publishedAt: toNullableIsoString(version.publishedAt),
      archivedAt: toNullableIsoString(version.archivedAt),
    };
  }

  private async loadVersionElementDtosInTx(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    versionId: string,
  ): Promise<FloorPlanElementDto[]> {
    const rows = await tx.floorPlanElement.findMany({
      where: this.repo.scopedWhere(context, { floorPlanVersionId: versionId }),
      include: ELEMENT_INCLUDE,
      orderBy: [{ zIndex: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => mapElementRowToDto(row as unknown as RawFloorPlanElementRow));
  }

  private async resolveAndVerifyElementLinksInTx(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    expectedFloorId: string,
    params: {
      elementType: string;
      roomId: string | null;
      rowId: string | null;
    },
  ): Promise<{ roomId: string | null; rowId: string | null }> {
    let resolvedRoomId = params.roomId;
    const resolvedRowId = params.rowId;

    if (params.elementType === 'ROOM') {
      if (!resolvedRoomId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Room layout elements must reference an existing Room.',
          details: [{ field: 'roomId', reason: 'roomId is required for ROOM elements.' }],
        });
      }
      if (resolvedRowId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Room elements cannot specify a rowId.',
        });
      }
    } else if (params.elementType === 'ROW_OUTLINE') {
      if (!resolvedRowId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Row outline elements must reference an existing physical Row.',
          details: [{ field: 'rowId', reason: 'rowId is required for ROW_OUTLINE elements.' }],
        });
      }
    } else if (resolvedRowId) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: `${params.elementType} elements cannot link to a physical Row.`,
      });
    }

    if (resolvedRowId) {
      const row = await tx.facilityRow.findFirst({
        where: this.repo.scopedWhere(context, { id: resolvedRowId }),
        include: {
          room: {
            select: { id: true, floorId: true },
          },
        },
      });
      if (!row) {
        await this.securityAudit.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'INVALID_OR_CROSS_TENANT_ROW_LINK',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          metadata: { requestedRowId: resolvedRowId },
        });
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Linked physical Row was not found in this organization.',
          details: [{ field: 'rowId', reason: 'Row does not exist in active organization.' }],
        });
      }
      if (row.room.floorId !== expectedFloorId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Linked physical Row does not belong to this floor plan floor.',
          details: [{ field: 'rowId', reason: 'Row belongs to a different floor.' }],
        });
      }
      if (resolvedRoomId && resolvedRoomId !== row.roomId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Linked row does not belong to the specified room.',
          details: [{ field: 'rowId', reason: 'Row roomId mismatch.' }],
        });
      }
      resolvedRoomId = row.roomId;
    }

    if (resolvedRoomId) {
      const room = await tx.room.findFirst({
        where: this.repo.scopedWhere(context, { id: resolvedRoomId }),
        select: { id: true, floorId: true },
      });
      if (!room) {
        await this.securityAudit.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'INVALID_OR_CROSS_TENANT_ROOM_LINK',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          metadata: { requestedRoomId: resolvedRoomId },
        });
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Linked Room was not found in this organization.',
          details: [{ field: 'roomId', reason: 'Room does not exist in active organization.' }],
        });
      }
      if (room.floorId !== expectedFloorId) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Linked Room does not belong to this floor plan floor.',
          details: [{ field: 'roomId', reason: 'Room belongs to a different floor.' }],
        });
      }
    }

    return { roomId: resolvedRoomId, rowId: resolvedRowId };
  }

  private async assertFacilityLinksInTx(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    expectedFloorId: string,
    elements: ReadonlyArray<{
      id: string;
      elementType: string;
      roomId: string | null;
      rowId: string | null;
    }>,
  ): Promise<void> {
    for (const el of elements) {
      await this.resolveAndVerifyElementLinksInTx(context, tx, expectedFloorId, el);
    }
  }

  private async cloneVersionElementsInTx(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    sourceVersionId: string,
    targetVersionId: string,
    expectedFloorId: string,
  ): Promise<void> {
    const sourceElements = await tx.floorPlanElement.findMany({
      where: this.repo.scopedWhere(context, { floorPlanVersionId: sourceVersionId }),
      orderBy: [{ zIndex: 'asc' }, { createdAt: 'asc' }],
    });

    if (sourceElements.length === 0) return;

    const idMap = new Map<string, string>();
    for (const el of sourceElements) {
      idMap.set(el.id, randomUUID());
    }

    for (const el of sourceElements) {
      const link = await this.resolveAndVerifyElementLinksInTx(context, tx, expectedFloorId, {
        elementType: el.elementType,
        roomId: el.roomId,
        rowId: el.rowId,
      });
      const parsedGeom = parseElementGeometry(el.geometryJson);
      const parsedMeta = parseElementMetadata(el.metadataJson);
      const remappedMeta =
        parsedMeta && parsedMeta.linkedWallId && idMap.has(parsedMeta.linkedWallId)
          ? { ...parsedMeta, linkedWallId: idMap.get(parsedMeta.linkedWallId)! }
          : parsedMeta;

      await tx.floorPlanElement.create({
        data: this.repo.createPayload(context, {
          id: idMap.get(el.id)!,
          floorPlanVersionId: targetVersionId,
          roomId: link.roomId,
          rowId: link.rowId,
          elementType: el.elementType,
          shapeType: el.shapeType,
          name: el.name,
          x: toFiniteNumber(el.x),
          y: toFiniteNumber(el.y),
          width: toFiniteNumber(el.width),
          height: toFiniteNumber(el.height),
          rotation: toFiniteNumber(el.rotation),
          ...(toNullableJsonValue(parsedGeom) !== undefined
            ? { geometryJson: toNullableJsonValue(parsedGeom) }
            : {}),
          layer: el.layer,
          zIndex: el.zIndex,
          isVisible: el.isVisible,
          isLocked: el.isLocked,
          ...(toNullableJsonValue(remappedMeta) !== undefined
            ? { metadataJson: toNullableJsonValue(remappedMeta) }
            : {}),
        }),
      });
    }
  }
}
