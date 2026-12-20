import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import {
  type BuildingSummary,
  type BuildingsListPayload,
  type CreateBuildingRequest,
  type CreateFloorRequest,
  type CreateRoomRequest,
  type CreateRowRequest,
  type CreateSiteRequest,
  ERROR_CODES,
  type FloorSummary,
  type FloorsListPayload,
  type ListBuildingsQuery,
  type ListFloorsQuery,
  type ListOrganizationAuditQuery,
  type ListRoomsQuery,
  type ListRowsQuery,
  type ListSitesQuery,
  type MembershipSiteAssignmentsPayload,
  type OrganizationAuditEventItem,
  type OrganizationAuditListPayload,
  type RoomSummary,
  type RoomsListPayload,
  type RowSummary,
  type RowsListPayload,
  SITE_ALLOWED_TRANSITIONS,
  SYSTEM_ROLE_SLUGS,
  type SiteDetail,
  type SiteHierarchyPayload,
  type SiteSlugAvailabilityPayload,
  type SiteSlugAvailabilityQuery,
  type SiteStatus,
  type SiteSummary,
  type SitesListPayload,
  type UpdateBuildingRequest,
  type UpdateFloorRequest,
  type UpdateRoomRequest,
  type UpdateRowRequest,
  type UpdateSiteRequest,
  type UpdateSiteStatusRequest,
} from '@dcam/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import type { MembershipStatus } from '../../generated/prisma/enums.js';
import { OrganizationAuditService } from '../../security/audit/organization-audit.service.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type { SecurityAuditOutcome } from '../../security/audit/security-audit.types.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';
import { FacilitiesAccessService } from './facilities-access.service.js';
import { FacilitiesRepository } from './facilities.repository.js';
import {
  assertValidUuid,
  deriveSiteSlug,
  getAllowedNextSiteStatuses,
  normalizeCode,
  toDecimalString,
  toIso,
  toNullableIso,
  toNumber,
} from './facilities.utils.js';

interface SiteCounts {
  buildingCount: number;
  floorCount: number;
  roomCount: number;
  rowCount: number;
}

interface VerifiedMembershipRow {
  membership_id: string;
  user_id: string;
  tenant_id: string;
  membership_status: MembershipStatus;
}

function isParentClosed(status: string): boolean {
  return status === 'DECOMMISSIONED' || status === 'ARCHIVED';
}

function toRecordMetadata(raw: unknown): Record<string, string | number | boolean | null> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function mapAuditEvent(row: {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  targetMembershipId: string | null;
  targetRoleId: string | null;
  targetInvitationId: string | null;
  eventCategory: string;
  outcome: string;
  reasonCode: string;
  correlationId: string;
  resource: string | null;
  metadataJson: unknown;
  createdAt: Date | string;
  actorUser?: { displayName: string } | null;
}): OrganizationAuditEventItem {
  const outcome: SecurityAuditOutcome =
    row.outcome === 'ALLOWED' || row.outcome === 'DENIED' || row.outcome === 'ERROR'
      ? row.outcome
      : 'ALLOWED';
  return {
    id: row.id,
    tenantId: row.tenantId,
    actorUserId: row.actorUserId,
    actorDisplayName: row.actorUser?.displayName ?? null,
    targetMembershipId: row.targetMembershipId,
    targetRoleId: row.targetRoleId,
    targetInvitationId: row.targetInvitationId,
    eventCategory: row.eventCategory,
    outcome,
    reasonCode: row.reasonCode,
    correlationId: row.correlationId,
    resource: row.resource,
    metadata: toRecordMetadata(row.metadataJson),
    createdAt: toIso(row.createdAt),
  };
}

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly repo: FacilitiesRepository,
    private readonly access: FacilitiesAccessService,
    private readonly securityAudit: SecurityAuditService,
    @Optional() private readonly orgAudit?: OrganizationAuditService,
  ) {}

  async checkSiteSlugAvailability(
    context: AuthorizedTenantContext,
    query: SiteSlugAvailabilityQuery,
  ): Promise<SiteSlugAvailabilityPayload> {
    const slug = deriveSiteSlug(query.slug, query.slug);
    const excludeSiteId = query.excludeSiteId
      ? assertValidUuid(query.excludeSiteId, 'site')
      : undefined;

    return this.repo.runTx(context, async (tx) => {
      const existing = await tx.site.findFirst({
        where: this.repo.scopedWhere(context, { slug }),
        select: { id: true },
      });
      const conflict = Boolean(existing && existing.id !== excludeSiteId);
      return {
        slug,
        available: !conflict,
        ...(conflict ? { reason: 'Site slug is already in use within this organization.' } : {}),
      };
    });
  }

  async listSites(
    context: AuthorizedTenantContext,
    query: ListSitesQuery,
  ): Promise<SitesListPayload> {
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const orgSettings = await tx.organizationSettings.findUnique({
        where: { tenantId: context.tenantId },
        select: { timezone: true, defaultLocale: true },
      });
      const defaultTimezone = orgSettings?.timezone ?? 'UTC';

      const [allSites, buildings, floors, rooms, rows] = await Promise.all([
        tx.site.findMany({
          where: this.repo.scopedWhere(context),
        }),
        tx.building.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, siteId: true, status: true },
        }),
        tx.floor.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, buildingId: true, status: true },
        }),
        tx.room.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, floorId: true, roomType: true, status: true },
        }),
        tx.facilityRow.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, roomId: true, status: true },
        }),
      ]);

      const buildingToSite = new Map<string, string>();
      const countsBySite = new Map<string, SiteCounts>();
      const siteHasMatchingRoomFilter = new Set<string>();

      const getCounts = (siteId: string): SiteCounts => {
        let entry = countsBySite.get(siteId);
        if (!entry) {
          entry = { buildingCount: 0, floorCount: 0, roomCount: 0, rowCount: 0 };
          countsBySite.set(siteId, entry);
        }
        return entry;
      };

      for (const b of buildings) {
        buildingToSite.set(b.id, b.siteId);
        if (b.status !== 'ARCHIVED') {
          getCounts(b.siteId).buildingCount++;
        }
      }

      const floorToSite = new Map<string, string>();
      for (const f of floors) {
        const sid = buildingToSite.get(f.buildingId);
        if (!sid) continue;
        floorToSite.set(f.id, sid);
        if (f.status !== 'ARCHIVED') {
          getCounts(sid).floorCount++;
        }
      }

      const roomToSite = new Map<string, string>();
      for (const r of rooms) {
        const sid = floorToSite.get(r.floorId);
        if (!sid) continue;
        roomToSite.set(r.id, sid);
        if (r.status !== 'ARCHIVED') {
          getCounts(sid).roomCount++;
        }
        const matchesRoomType = !query.roomType || r.roomType === query.roomType;
        const matchesOpStatus = !query.operationalStatus || r.status === query.operationalStatus;
        if (matchesRoomType && matchesOpStatus && r.status !== 'ARCHIVED') {
          siteHasMatchingRoomFilter.add(sid);
        }
      }

      for (const row of rows) {
        const sid = roomToSite.get(row.roomId);
        if (!sid) continue;
        if (row.status !== 'ARCHIVED') {
          getCounts(sid).rowCount++;
        }
      }

      const searchTerm = query.search?.trim().toLowerCase();
      const countryFilter = query.country?.trim().toLowerCase();
      const cityFilter = query.city?.trim().toLowerCase();
      const needsRoomMatch = Boolean(query.roomType || query.operationalStatus);

      const filtered = allSites
        .filter((s) => {
          if (policy.restrictedSiteIds !== null && !policy.restrictedSiteIds.includes(s.id)) {
            return false;
          }
          if (!query.includeArchived && query.status !== 'ARCHIVED' && s.status === 'ARCHIVED') {
            return false;
          }
          if (query.status && s.status !== query.status) {
            return false;
          }
          if (query.siteType && s.siteType !== query.siteType) {
            return false;
          }
          if (countryFilter && !s.country.toLowerCase().includes(countryFilter)) {
            return false;
          }
          if (cityFilter && !s.city.toLowerCase().includes(cityFilter)) {
            return false;
          }
          if (needsRoomMatch && !siteHasMatchingRoomFilter.has(s.id)) {
            return false;
          }
          if (searchTerm) {
            const hay = `${s.name} ${s.siteCode} ${s.slug} ${s.city} ${s.country}`.toLowerCase();
            if (!hay.includes(searchTerm)) {
              return false;
            }
          }
          return true;
        })
        .sort((a, b) => {
          const dir = query.sortOrder === 'desc' ? -1 : 1;
          if (query.sortBy === 'siteCode') return a.siteCode.localeCompare(b.siteCode) * dir;
          if (query.sortBy === 'createdAt') {
            return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
          }
          if (query.sortBy === 'updatedAt') {
            return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
          }
          return a.name.localeCompare(b.name) * dir;
        });

      const items: SiteSummary[] = filtered.slice(offset, offset + query.limit).map((s) => {
        const counts = countsBySite.get(s.id) ?? {
          buildingCount: 0,
          floorCount: 0,
          roomCount: 0,
          rowCount: 0,
        };
        return {
          id: s.id,
          tenantId: s.tenantId,
          name: s.name,
          siteCode: s.siteCode,
          slug: s.slug,
          siteType: s.siteType,
          status: s.status,
          country: s.country,
          state: s.state,
          city: s.city,
          buildingCount: counts.buildingCount,
          floorCount: counts.floorCount,
          roomCount: counts.roomCount,
          rowCount: counts.rowCount,
          effectiveTimezone: s.timezone ?? defaultTimezone,
          updatedAt: toIso(s.updatedAt),
          createdAt: toIso(s.createdAt),
        };
      });

      return {
        items,
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < filtered.length,
        restrictedSiteIds: policy.restrictedSiteIds ? [...policy.restrictedSiteIds] : null,
      };
    });
  }

  async createSite(
    context: AuthorizedTenantContext,
    input: CreateSiteRequest,
  ): Promise<SiteDetail> {
    const siteCode = normalizeCode(input.siteCode);
    const slug = deriveSiteSlug(input.name, input.slug);

    const createdId = await this.repo.runTx(context, async (tx) => {
      const existingSites = await tx.site.findMany({
        where: this.repo.scopedWhere(context),
        select: { id: true, siteCode: true, slug: true },
      });

      if (existingSites.some((s) => s.siteCode.toUpperCase() === siteCode)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `A site with code "${siteCode}" already exists in this organization.`,
          details: [{ field: 'siteCode', reason: 'Duplicate siteCode in tenant.' }],
        });
      }

      if (existingSites.some((s) => s.slug.toLowerCase() === slug)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `A site with slug "${slug}" already exists in this organization.`,
          details: [{ field: 'slug', reason: 'Duplicate slug in tenant.' }],
        });
      }

      try {
        const site = await tx.site.create({
          data: this.repo.createPayload(context, {
            name: input.name.trim(),
            siteCode,
            slug,
            description: input.description ?? null,
            siteType: input.siteType,
            status: input.status,
            country: input.country.trim(),
            state: input.state ?? null,
            city: input.city.trim(),
            postalCode: input.postalCode ?? null,
            addressLine1: input.addressLine1.trim(),
            addressLine2: input.addressLine2 ?? null,
            latitude: input.latitude ?? null,
            longitude: input.longitude ?? null,
            primaryContactName: input.primaryContactName ?? null,
            primaryContactEmail: input.primaryContactEmail ?? null,
            primaryContactPhone: input.primaryContactPhone ?? null,
            emergencyContactName: input.emergencyContactName ?? null,
            emergencyContactPhone: input.emergencyContactPhone ?? null,
            totalAreaSqm: input.totalAreaSqm ?? null,
            usableAreaSqm: input.usableAreaSqm ?? null,
            totalPowerCapacityKw: input.totalPowerCapacityKw ?? null,
            availablePowerCapacityKw: input.availablePowerCapacityKw ?? null,
            coolingCapacityKw: input.coolingCapacityKw ?? null,
            floorLoadCapacityKgPerSqm: input.floorLoadCapacityKgPerSqm ?? null,
            timezone: input.timezone ?? null,
            locale: input.locale ?? null,
            operationalHours: input.operationalHours ?? null,
            documentationReference: input.documentationReference ?? null,
            internalNotes: input.internalNotes ?? null,
            createdByUserId: context.userId,
            updatedByUserId: context.userId,
          }),
        });

        await this.orgAudit?.recordInTx(tx, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          eventCategory: 'SITE_CREATED',
          outcome: 'ALLOWED',
          reasonCode: 'SITE_PROVISIONED',
          correlationId: context.correlationId,
          resource: `sites:${site.id}`,
          metadata: {
            siteId: site.id,
            siteCode: site.siteCode,
            siteType: site.siteType,
            status: site.status,
          },
        });

        return site.id;
      } catch (err) {
        this.repo.rethrowDbError(err, 'Site code or slug already exists in this organization.');
      }
    });

    await this.securityAudit.record({
      eventCategory: 'SITE_CREATED',
      outcome: 'ALLOWED',
      reasonCode: 'SITE_PROVISIONED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      membershipId: context.membershipId,
      resource: `/api/v1/sites/${createdId}`,
      metadata: { siteId: createdId, siteCode, slug },
    });

    return this.getSiteDetail(context, createdId);
  }

  async getSiteDetail(context: AuthorizedTenantContext, siteId: string): Promise<SiteDetail> {
    const normalizedId = assertValidUuid(siteId, 'site');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const site = await this.repo.requireTenantSite(context, tx, normalizedId);
      await this.access.assertSiteAccess(context, policy, site.id, `/api/v1/sites/${normalizedId}`);

      return this.serializeSiteDetail(context, tx, site, policy.canViewContacts);
    });
  }

  async updateSite(
    context: AuthorizedTenantContext,
    siteId: string,
    input: UpdateSiteRequest,
  ): Promise<SiteDetail> {
    const normalizedId = assertValidUuid(siteId, 'site');
    const changedKeys = Object.keys(input).filter(
      (k) => input[k as keyof UpdateSiteRequest] !== undefined,
    );
    if (changedKeys.length === 0) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one site field to update.',
      });
    }

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantSite(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.id,
        `/api/v1/sites/${normalizedId}`,
      );

      if (existing.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Archived sites cannot be modified.',
        });
      }

      const nextLat =
        input.latitude !== undefined ? input.latitude : toDecimalString(existing.latitude, 6);
      const nextLng =
        input.longitude !== undefined ? input.longitude : toDecimalString(existing.longitude, 6);
      if ((nextLat !== null) !== (nextLng !== null)) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Latitude and longitude must both be set or both cleared.',
        });
      }

      const nextTotalArea =
        input.totalAreaSqm !== undefined
          ? input.totalAreaSqm
          : toDecimalString(existing.totalAreaSqm, 2);
      const nextUsableArea =
        input.usableAreaSqm !== undefined
          ? input.usableAreaSqm
          : toDecimalString(existing.usableAreaSqm, 2);
      if (
        nextTotalArea !== null &&
        nextUsableArea !== null &&
        Number(nextUsableArea) > Number(nextTotalArea)
      ) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Usable technical floor area cannot exceed total facility area.',
        });
      }

      const nextTotalPower =
        input.totalPowerCapacityKw !== undefined
          ? input.totalPowerCapacityKw
          : toDecimalString(existing.totalPowerCapacityKw, 2);
      const nextAvailablePower =
        input.availablePowerCapacityKw !== undefined
          ? input.availablePowerCapacityKw
          : toDecimalString(existing.availablePowerCapacityKw, 2);
      if (
        nextTotalPower !== null &&
        nextAvailablePower !== null &&
        Number(nextAvailablePower) > Number(nextTotalPower)
      ) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Available electrical capacity cannot exceed total electrical capacity.',
        });
      }

      const nextCode =
        input.siteCode !== undefined ? normalizeCode(input.siteCode) : existing.siteCode;
      const nextSlug =
        input.slug !== undefined ? deriveSiteSlug(existing.name, input.slug) : existing.slug;

      if (nextCode !== existing.siteCode || nextSlug !== existing.slug) {
        const siblings = await tx.site.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, siteCode: true, slug: true },
        });
        if (siblings.some((s) => s.id !== existing.id && s.siteCode.toUpperCase() === nextCode)) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Site code "${nextCode}" is already used in this organization.`,
          });
        }
        if (siblings.some((s) => s.id !== existing.id && s.slug.toLowerCase() === nextSlug)) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Site slug "${nextSlug}" is already used in this organization.`,
          });
        }
      }

      await tx.site.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          siteCode: nextCode,
          slug: nextSlug,
          ...(input.siteType !== undefined ? { siteType: input.siteType } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.country !== undefined ? { country: input.country.trim() } : {}),
          ...(input.state !== undefined ? { state: input.state } : {}),
          ...(input.city !== undefined ? { city: input.city.trim() } : {}),
          ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
          ...(input.addressLine1 !== undefined ? { addressLine1: input.addressLine1.trim() } : {}),
          ...(input.addressLine2 !== undefined ? { addressLine2: input.addressLine2 } : {}),
          ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
          ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
          ...(input.primaryContactName !== undefined
            ? { primaryContactName: input.primaryContactName }
            : {}),
          ...(input.primaryContactEmail !== undefined
            ? { primaryContactEmail: input.primaryContactEmail }
            : {}),
          ...(input.primaryContactPhone !== undefined
            ? { primaryContactPhone: input.primaryContactPhone }
            : {}),
          ...(input.emergencyContactName !== undefined
            ? { emergencyContactName: input.emergencyContactName }
            : {}),
          ...(input.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: input.emergencyContactPhone }
            : {}),
          ...(input.totalAreaSqm !== undefined ? { totalAreaSqm: input.totalAreaSqm } : {}),
          ...(input.usableAreaSqm !== undefined ? { usableAreaSqm: input.usableAreaSqm } : {}),
          ...(input.totalPowerCapacityKw !== undefined
            ? { totalPowerCapacityKw: input.totalPowerCapacityKw }
            : {}),
          ...(input.availablePowerCapacityKw !== undefined
            ? { availablePowerCapacityKw: input.availablePowerCapacityKw }
            : {}),
          ...(input.coolingCapacityKw !== undefined
            ? { coolingCapacityKw: input.coolingCapacityKw }
            : {}),
          ...(input.floorLoadCapacityKgPerSqm !== undefined
            ? { floorLoadCapacityKgPerSqm: input.floorLoadCapacityKgPerSqm }
            : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.locale !== undefined ? { locale: input.locale } : {}),
          ...(input.operationalHours !== undefined
            ? { operationalHours: input.operationalHours }
            : {}),
          ...(input.documentationReference !== undefined
            ? { documentationReference: input.documentationReference }
            : {}),
          ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes } : {}),
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'SITE_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'SITE_METADATA_UPDATED',
        correlationId: context.correlationId,
        resource: `sites:${existing.id}`,
        metadata: {
          siteId: existing.id,
          updatedFieldCount: changedKeys.length,
        },
      });
    });

    await this.securityAudit.record({
      eventCategory: 'SITE_UPDATED',
      outcome: 'ALLOWED',
      reasonCode: 'SITE_METADATA_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/sites/${normalizedId}`,
      metadata: { updatedFields: changedKeys.join(',') },
    });

    return this.getSiteDetail(context, normalizedId);
  }

  async updateSiteStatus(
    context: AuthorizedTenantContext,
    siteId: string,
    input: UpdateSiteStatusRequest,
  ): Promise<SiteDetail> {
    const normalizedId = assertValidUuid(siteId, 'site');
    const cleanReason = input.reason.trim();

    const transitionOutcome = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantSite(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.id,
        `/api/v1/sites/${normalizedId}/status`,
      );

      const allowed = SITE_ALLOWED_TRANSITIONS[existing.status as SiteStatus];
      if (!allowed.includes(input.status)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Cannot transition site from ${existing.status} to ${input.status}.`,
        });
      }

      if (
        (input.status === 'SUSPENDED' || existing.status === 'SUSPENDED') &&
        !policy.isOwner &&
        !policy.permissions.has('sites:suspend') &&
        !policy.permissions.has('sites:manage')
      ) {
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Requires sites:suspend permission to suspend or resume an operational site.',
        });
      }

      if (
        (input.status === 'DECOMMISSIONED' || input.status === 'ARCHIVED') &&
        !policy.isOwner &&
        !policy.permissions.has('sites:archive') &&
        !policy.permissions.has('sites:delete')
      ) {
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Requires sites:archive permission to decommission or archive a site.',
        });
      }

      const now = new Date();
      await tx.site.update({
        where: { id: existing.id },
        data: {
          status: input.status,
          updatedByUserId: context.userId,
          ...(input.status === 'SUSPENDED' ? { suspendedAt: now } : {}),
          ...(input.status === 'ACTIVE' && existing.status === 'SUSPENDED'
            ? { suspendedAt: null }
            : {}),
          ...(input.status === 'DECOMMISSIONED' ? { decommissionedAt: now } : {}),
          ...(input.status === 'ARCHIVED' ? { archivedAt: now } : {}),
        },
      });

      const eventCategory = (
        input.status === 'ARCHIVED' ? 'SITE_ARCHIVED' : 'SITE_STATUS_CHANGED'
      ) as 'SITE_ARCHIVED' | 'SITE_STATUS_CHANGED';
      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory,
        outcome: 'ALLOWED',
        reasonCode: `SITE_STATUS_${input.status}`,
        correlationId: context.correlationId,
        resource: `sites:${existing.id}:status`,
        metadata: {
          siteId: existing.id,
          previousStatus: existing.status,
          nextStatus: input.status,
          reason: cleanReason,
        },
      });

      return { eventCategory, previousStatus: existing.status };
    });

    await this.securityAudit.record({
      eventCategory: transitionOutcome.eventCategory,
      outcome: 'ALLOWED',
      reasonCode: `SITE_STATUS_${input.status}`,
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/sites/${normalizedId}/status`,
      metadata: {
        siteId: normalizedId,
        previousStatus: transitionOutcome.previousStatus,
        nextStatus: input.status,
      },
    });

    return this.getSiteDetail(context, normalizedId);
  }

  async getSiteHierarchy(
    context: AuthorizedTenantContext,
    siteId: string,
    includeArchived = false,
  ): Promise<SiteHierarchyPayload> {
    const normalizedId = assertValidUuid(siteId, 'site');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const site = await this.repo.requireTenantSite(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        site.id,
        `/api/v1/sites/${normalizedId}/hierarchy`,
      );

      const siteDetail = await this.serializeSiteDetail(context, tx, site, policy.canViewContacts);

      const [buildings, floors, rooms, rows] = await Promise.all([
        tx.building.findMany({
          where: this.repo.scopedWhere(context, { siteId: site.id }),
          orderBy: [{ name: 'asc' }],
        }),
        tx.floor.findMany({
          where: this.repo.scopedWhere(context),
          orderBy: [{ floorLevel: 'asc' }],
        }),
        tx.room.findMany({
          where: this.repo.scopedWhere(context),
          orderBy: [{ name: 'asc' }],
        }),
        tx.facilityRow.findMany({
          where: this.repo.scopedWhere(context),
          orderBy: [{ rowCode: 'asc' }],
        }),
      ]);

      const visibleBuildings = buildings.filter((b) => includeArchived || b.status !== 'ARCHIVED');
      const buildingIds = new Set(visibleBuildings.map((b) => b.id));
      const visibleFloors = floors.filter(
        (f) => buildingIds.has(f.buildingId) && (includeArchived || f.status !== 'ARCHIVED'),
      );
      const floorIds = new Set(visibleFloors.map((f) => f.id));
      const visibleRooms = rooms.filter(
        (r) => floorIds.has(r.floorId) && (includeArchived || r.status !== 'ARCHIVED'),
      );
      const roomIds = new Set(visibleRooms.map((r) => r.id));
      const visibleRows = rows.filter(
        (rw) => roomIds.has(rw.roomId) && (includeArchived || rw.status !== 'ARCHIVED'),
      );

      const rowsByRoom = new Map<string, RowSummary[]>();
      for (const rw of visibleRows) {
        const list = rowsByRoom.get(rw.roomId) ?? [];
        list.push({
          id: rw.id,
          tenantId: rw.tenantId,
          roomId: rw.roomId,
          name: rw.name,
          rowCode: rw.rowCode,
          description: rw.description,
          orientation: rw.orientation,
          status: rw.status,
          archivedAt: toNullableIso(rw.archivedAt),
          createdAt: toIso(rw.createdAt),
          updatedAt: toIso(rw.updatedAt),
        });
        rowsByRoom.set(rw.roomId, list);
      }

      const roomsByFloor = new Map<string, Array<RoomSummary & { rows: RowSummary[] }>>();
      for (const rm of visibleRooms) {
        const childRows = rowsByRoom.get(rm.id) ?? [];
        const list = roomsByFloor.get(rm.floorId) ?? [];
        list.push({
          id: rm.id,
          tenantId: rm.tenantId,
          floorId: rm.floorId,
          name: rm.name,
          roomCode: rm.roomCode,
          roomType: rm.roomType,
          description: rm.description,
          areaSqm: toDecimalString(rm.areaSqm, 2),
          status: rm.status,
          rowCount: childRows.length,
          archivedAt: toNullableIso(rm.archivedAt),
          createdAt: toIso(rm.createdAt),
          updatedAt: toIso(rm.updatedAt),
          rows: childRows,
        });
        roomsByFloor.set(rm.floorId, list);
      }

      const floorsByBuilding = new Map<
        string,
        Array<FloorSummary & { rooms: Array<RoomSummary & { rows: RowSummary[] }> }>
      >();
      for (const fl of visibleFloors) {
        const childRooms = roomsByFloor.get(fl.id) ?? [];
        const list = floorsByBuilding.get(fl.buildingId) ?? [];
        list.push({
          id: fl.id,
          tenantId: fl.tenantId,
          buildingId: fl.buildingId,
          name: fl.name,
          floorCode: fl.floorCode,
          floorLevel: toNumber(fl.floorLevel),
          description: fl.description,
          status: fl.status,
          roomCount: childRooms.length,
          archivedAt: toNullableIso(fl.archivedAt),
          createdAt: toIso(fl.createdAt),
          updatedAt: toIso(fl.updatedAt),
          rooms: childRooms,
        });
        floorsByBuilding.set(fl.buildingId, list);
      }

      return {
        site: siteDetail,
        buildings: visibleBuildings.map((b) => {
          const childFloors = floorsByBuilding.get(b.id) ?? [];
          const totalRooms = childFloors.reduce((acc, fl) => acc + fl.roomCount, 0);
          return {
            id: b.id,
            tenantId: b.tenantId,
            siteId: b.siteId,
            name: b.name,
            buildingCode: b.buildingCode,
            description: b.description,
            status: b.status,
            floorCount: childFloors.length,
            roomCount: totalRooms,
            archivedAt: toNullableIso(b.archivedAt),
            createdAt: toIso(b.createdAt),
            updatedAt: toIso(b.updatedAt),
            floors: childFloors,
          };
        }),
      };
    });
  }

  async getSiteAuditHistory(
    context: AuthorizedTenantContext,
    siteId: string,
    query: ListOrganizationAuditQuery,
  ): Promise<OrganizationAuditListPayload> {
    const normalizedId = assertValidUuid(siteId, 'site');
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const site = await this.repo.requireTenantSite(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        site.id,
        `/api/v1/sites/${normalizedId}/audit`,
      );

      const rows = await tx.organizationAuditEvent.findMany({
        where: this.repo.scopedWhere(context, {
          ...(query.eventCategory ? { eventCategory: query.eventCategory } : {}),
        }),
        orderBy: { createdAt: 'desc' },
        include: {
          actorUser: { select: { displayName: true } },
        },
      });

      const matching = rows.filter((evt) => {
        if (evt.resource?.includes(normalizedId)) return true;
        const meta = toRecordMetadata(evt.metadataJson);
        return meta?.['siteId'] === normalizedId;
      });

      const paged = matching.slice(offset, offset + query.limit).map(mapAuditEvent);
      return {
        items: paged,
        total: matching.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + paged.length < matching.length,
      };
    });
  }

  async getMembershipSiteAssignments(
    context: AuthorizedTenantContext,
    membershipId: string,
  ): Promise<MembershipSiteAssignmentsPayload> {
    const targetMembershipId = assertValidUuid(membershipId, 'membership');

    return this.repo.runTx(context, async (tx) => {
      const targetRows = await tx.$queryRaw<VerifiedMembershipRow[]>`
        SELECT membership_id, user_id, tenant_id, membership_status::text
        FROM public.dcam_verify_tenant_membership_in_active_tenant(${targetMembershipId}::uuid)
      `;
      const target = targetRows[0];
      if (!target || target.tenant_id !== context.tenantId) {
        throw new BadRequestException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Organization membership was not found in the active tenant.',
        });
      }

      const assignments = await tx.membershipSiteAssignment.findMany({
        where: this.repo.scopedWhere(context, { membershipId: targetMembershipId }),
        include: {
          site: { select: { id: true, name: true, siteCode: true, status: true } },
        },
      });

      return {
        membershipId: targetMembershipId,
        unrestrictedAccess: assignments.length === 0,
        assignedSites: assignments.map((a) => ({
          id: a.site.id,
          name: a.site.name,
          siteCode: a.site.siteCode,
          status: a.site.status,
        })),
      };
    });
  }

  async setMembershipSiteAssignments(
    context: AuthorizedTenantContext,
    membershipId: string,
    siteIds: readonly string[],
  ): Promise<MembershipSiteAssignmentsPayload> {
    const targetMembershipId = assertValidUuid(membershipId, 'membership');
    const uniqueSiteIds = [...new Set(siteIds.map((id) => assertValidUuid(id, 'site')))];

    const updated = await this.repo.runTx(context, async (tx) => {
      const targetRows = await tx.$queryRaw<VerifiedMembershipRow[]>`
        SELECT membership_id, user_id, tenant_id, membership_status::text
        FROM public.dcam_verify_tenant_membership_in_active_tenant(${targetMembershipId}::uuid)
      `;
      const target = targetRows[0];
      if (!target || target.tenant_id !== context.tenantId) {
        throw new ForbiddenException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Organization membership was not found in the active tenant.',
        });
      }

      const [tenantRecord, memberRoles] = await Promise.all([
        tx.tenant.findUnique({
          where: { id: context.tenantId },
          select: { ownerMembershipId: true },
        }),
        tx.membershipRole.findMany({
          where: { tenantId: context.tenantId, membershipId: targetMembershipId },
          include: { role: { select: { slug: true } } },
        }),
      ]);

      const isTargetOwner =
        tenantRecord?.ownerMembershipId === targetMembershipId ||
        memberRoles.some((mr) => mr.role.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER);

      if (isTargetOwner && uniqueSiteIds.length > 0) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Organization Owners always retain full organization-wide site access.',
        });
      }

      const validSites =
        uniqueSiteIds.length > 0
          ? await tx.site.findMany({
              where: this.repo.scopedWhere(context, { id: { in: uniqueSiteIds } }),
              select: { id: true, name: true, siteCode: true, status: true },
            })
          : [];

      if (validSites.length !== uniqueSiteIds.length) {
        await this.securityAudit.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'CROSS_TENANT_SITE_ASSIGNMENT_ATTEMPT',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          membershipId: targetMembershipId,
        });
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'One or more specified sites do not belong to the active organization.',
        });
      }

      await tx.membershipSiteAssignment.deleteMany({
        where: this.repo.scopedWhere(context, { membershipId: targetMembershipId }),
      });

      if (validSites.length > 0) {
        await tx.membershipSiteAssignment.createMany({
          data: validSites.map((s) =>
            this.repo.createPayload(context, {
              membershipId: targetMembershipId,
              siteId: s.id,
              assignedByUserId: context.userId,
            }),
          ),
        });
      }

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetMembershipId,
        eventCategory: 'FACILITY_ACCESS_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'MEMBERSHIP_SITE_ASSIGNMENTS_UPDATED',
        correlationId: context.correlationId,
        resource: `memberships:${targetMembershipId}:sites`,
        metadata: {
          assignedSiteCount: validSites.length,
        },
      });

      return {
        membershipId: targetMembershipId,
        unrestrictedAccess: validSites.length === 0,
        assignedSites: validSites,
      };
    });

    await this.securityAudit.record({
      eventCategory: 'FACILITY_ACCESS_UPDATED',
      outcome: 'ALLOWED',
      reasonCode: 'MEMBERSHIP_SITE_ASSIGNMENTS_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      membershipId: targetMembershipId,
      metadata: { assignedSiteCount: updated.assignedSites.length },
    });

    return updated;
  }

  // ==================== BUILDINGS ====================

  async listBuildings(
    context: AuthorizedTenantContext,
    siteId: string,
    query: ListBuildingsQuery,
  ): Promise<BuildingsListPayload> {
    const normalizedSiteId = assertValidUuid(siteId, 'site');
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const site = await this.repo.requireTenantSite(context, tx, normalizedSiteId);
      await this.access.assertSiteAccess(
        context,
        policy,
        site.id,
        `/api/v1/sites/${normalizedSiteId}/buildings`,
      );

      const [buildings, floors, rooms] = await Promise.all([
        tx.building.findMany({
          where: this.repo.scopedWhere(context, { siteId: site.id }),
          orderBy: [{ name: 'asc' }],
        }),
        tx.floor.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, buildingId: true, status: true },
        }),
        tx.room.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, floorId: true, status: true },
        }),
      ]);

      const floorToBuilding = new Map<string, string>();
      const floorCountByBuilding = new Map<string, number>();
      const roomCountByBuilding = new Map<string, number>();

      for (const fl of floors) {
        floorToBuilding.set(fl.id, fl.buildingId);
        if (fl.status !== 'ARCHIVED') {
          floorCountByBuilding.set(
            fl.buildingId,
            (floorCountByBuilding.get(fl.buildingId) ?? 0) + 1,
          );
        }
      }
      for (const rm of rooms) {
        const bid = floorToBuilding.get(rm.floorId);
        if (bid && rm.status !== 'ARCHIVED') {
          roomCountByBuilding.set(bid, (roomCountByBuilding.get(bid) ?? 0) + 1);
        }
      }

      const searchTerm = query.search?.trim().toLowerCase();
      const filtered = buildings.filter((b) => {
        if (!query.includeArchived && query.status !== 'ARCHIVED' && b.status === 'ARCHIVED') {
          return false;
        }
        if (query.status && b.status !== query.status) return false;
        if (searchTerm) {
          const hay = `${b.name} ${b.buildingCode}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      });

      const items: BuildingSummary[] = filtered.slice(offset, offset + query.limit).map((b) => ({
        id: b.id,
        tenantId: b.tenantId,
        siteId: b.siteId,
        name: b.name,
        buildingCode: b.buildingCode,
        description: b.description,
        status: b.status,
        floorCount: floorCountByBuilding.get(b.id) ?? 0,
        roomCount: roomCountByBuilding.get(b.id) ?? 0,
        archivedAt: toNullableIso(b.archivedAt),
        createdAt: toIso(b.createdAt),
        updatedAt: toIso(b.updatedAt),
      }));

      return {
        items,
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < filtered.length,
      };
    });
  }

  async createBuilding(
    context: AuthorizedTenantContext,
    siteId: string,
    input: CreateBuildingRequest,
  ): Promise<BuildingSummary> {
    const normalizedSiteId = assertValidUuid(siteId, 'site');
    const code = normalizeCode(input.buildingCode);

    const createdId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const site = await this.repo.requireTenantSite(context, tx, normalizedSiteId);
      await this.access.assertSiteAccess(
        context,
        policy,
        site.id,
        `/api/v1/sites/${normalizedSiteId}/buildings`,
      );

      if (isParentClosed(site.status)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Cannot create buildings inside a ${site.status} site.`,
        });
      }

      const existing = await tx.building.findMany({
        where: this.repo.scopedWhere(context, { siteId: site.id }),
        select: { id: true, buildingCode: true },
      });
      if (existing.some((b) => b.buildingCode.toUpperCase() === code)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Building code "${code}" already exists inside this site.`,
        });
      }

      const building = await tx.building.create({
        data: this.repo.createPayload(context, {
          siteId: site.id,
          name: input.name.trim(),
          buildingCode: code,
          description: input.description ?? null,
          status: input.status,
          createdByUserId: context.userId,
          updatedByUserId: context.userId,
        }),
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'BUILDING_CREATED',
        outcome: 'ALLOWED',
        reasonCode: 'BUILDING_CREATED',
        correlationId: context.correlationId,
        resource: `buildings:${building.id}`,
        metadata: { siteId: site.id, buildingId: building.id, buildingCode: code },
      });

      return building.id;
    });

    await this.securityAudit.record({
      eventCategory: 'BUILDING_CREATED',
      outcome: 'ALLOWED',
      reasonCode: 'BUILDING_CREATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      resource: `/api/v1/buildings/${createdId}`,
      metadata: { siteId: normalizedSiteId, buildingId: createdId },
    });

    return this.getBuilding(context, createdId);
  }

  async getBuilding(
    context: AuthorizedTenantContext,
    buildingId: string,
  ): Promise<BuildingSummary> {
    const normalizedId = assertValidUuid(buildingId, 'building');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const building = await this.repo.requireTenantBuilding(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        building.siteId,
        `/api/v1/buildings/${normalizedId}`,
      );

      const [floors, rooms] = await Promise.all([
        tx.floor.findMany({
          where: this.repo.scopedWhere(context, { buildingId: building.id }),
          select: { id: true, status: true },
        }),
        tx.room.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, floorId: true, status: true },
        }),
      ]);

      const floorIds = new Set(floors.map((f) => f.id));
      return {
        id: building.id,
        tenantId: building.tenantId,
        siteId: building.siteId,
        name: building.name,
        buildingCode: building.buildingCode,
        description: building.description,
        status: building.status,
        floorCount: floors.filter((f) => f.status !== 'ARCHIVED').length,
        roomCount: rooms.filter((r) => floorIds.has(r.floorId) && r.status !== 'ARCHIVED').length,
        archivedAt: toNullableIso(building.archivedAt),
        createdAt: toIso(building.createdAt),
        updatedAt: toIso(building.updatedAt),
      };
    });
  }

  async updateBuilding(
    context: AuthorizedTenantContext,
    buildingId: string,
    input: UpdateBuildingRequest,
  ): Promise<BuildingSummary> {
    const normalizedId = assertValidUuid(buildingId, 'building');
    if (Object.keys(input).every((k) => input[k as keyof UpdateBuildingRequest] === undefined)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one building field to update.',
      });
    }

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantBuilding(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.siteId,
        `/api/v1/buildings/${normalizedId}`,
      );

      if (existing.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Archived buildings cannot be modified.',
        });
      }

      const nextCode =
        input.buildingCode !== undefined
          ? normalizeCode(input.buildingCode)
          : existing.buildingCode;
      if (nextCode !== existing.buildingCode) {
        const siblings = await tx.building.findMany({
          where: this.repo.scopedWhere(context, { siteId: existing.siteId }),
          select: { id: true, buildingCode: true },
        });
        if (
          siblings.some((b) => b.id !== existing.id && b.buildingCode.toUpperCase() === nextCode)
        ) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Building code "${nextCode}" already exists inside this site.`,
          });
        }
      }

      await tx.building.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          buildingCode: nextCode,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                archivedAt: input.status === 'ARCHIVED' ? new Date() : null,
              }
            : {}),
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'BUILDING_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'BUILDING_UPDATED',
        correlationId: context.correlationId,
        resource: `buildings:${existing.id}`,
        metadata: {
          siteId: existing.siteId,
          buildingId: existing.id,
          ...(input.status ? { status: input.status } : {}),
        },
      });
    });

    return this.getBuilding(context, normalizedId);
  }

  // ==================== FLOORS ====================

  async listFloors(
    context: AuthorizedTenantContext,
    buildingId: string,
    query: ListFloorsQuery,
  ): Promise<FloorsListPayload> {
    const normalizedBuildingId = assertValidUuid(buildingId, 'building');
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const building = await this.repo.requireTenantBuilding(context, tx, normalizedBuildingId);
      await this.access.assertSiteAccess(
        context,
        policy,
        building.siteId,
        `/api/v1/buildings/${normalizedBuildingId}/floors`,
      );

      const [floors, rooms] = await Promise.all([
        tx.floor.findMany({
          where: this.repo.scopedWhere(context, { buildingId: building.id }),
          orderBy: [{ floorLevel: 'asc' }],
        }),
        tx.room.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, floorId: true, status: true },
        }),
      ]);

      const roomCountByFloor = new Map<string, number>();
      for (const r of rooms) {
        if (r.status !== 'ARCHIVED') {
          roomCountByFloor.set(r.floorId, (roomCountByFloor.get(r.floorId) ?? 0) + 1);
        }
      }

      const searchTerm = query.search?.trim().toLowerCase();
      const filtered = floors
        .filter((f) => {
          if (!query.includeArchived && query.status !== 'ARCHIVED' && f.status === 'ARCHIVED') {
            return false;
          }
          if (query.status && f.status !== query.status) return false;
          if (searchTerm) {
            const hay = `${f.name} ${f.floorCode} ${toNumber(f.floorLevel)}`.toLowerCase();
            if (!hay.includes(searchTerm)) return false;
          }
          return true;
        })
        .sort((a, b) => toNumber(a.floorLevel) - toNumber(b.floorLevel));

      const items: FloorSummary[] = filtered.slice(offset, offset + query.limit).map((f) => ({
        id: f.id,
        tenantId: f.tenantId,
        siteId: building.siteId,
        buildingId: f.buildingId,
        name: f.name,
        floorCode: f.floorCode,
        floorLevel: toNumber(f.floorLevel),
        description: f.description,
        status: f.status,
        roomCount: roomCountByFloor.get(f.id) ?? 0,
        archivedAt: toNullableIso(f.archivedAt),
        createdAt: toIso(f.createdAt),
        updatedAt: toIso(f.updatedAt),
      }));

      return {
        items,
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < filtered.length,
      };
    });
  }

  async createFloor(
    context: AuthorizedTenantContext,
    buildingId: string,
    input: CreateFloorRequest,
  ): Promise<FloorSummary> {
    const normalizedBuildingId = assertValidUuid(buildingId, 'building');
    const code = normalizeCode(input.floorCode);

    const createdId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const building = await this.repo.requireTenantBuilding(context, tx, normalizedBuildingId);
      await this.access.assertSiteAccess(
        context,
        policy,
        building.siteId,
        `/api/v1/buildings/${normalizedBuildingId}/floors`,
      );

      if (isParentClosed(building.status) || isParentClosed(building.site.status)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot add floors under a decommissioned or archived building or site.',
        });
      }

      const siblings = await tx.floor.findMany({
        where: this.repo.scopedWhere(context, { buildingId: building.id }),
        select: { id: true, floorCode: true, floorLevel: true },
      });

      if (siblings.some((f) => f.floorCode.toUpperCase() === code)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Floor code "${code}" already exists in this building.`,
        });
      }
      if (siblings.some((f) => Math.abs(toNumber(f.floorLevel) - input.floorLevel) < 1e-6)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Floor level ${input.floorLevel} already exists in this building.`,
        });
      }

      const floor = await tx.floor.create({
        data: this.repo.createPayload(context, {
          buildingId: building.id,
          name: input.name.trim(),
          floorCode: code,
          floorLevel: input.floorLevel,
          description: input.description ?? null,
          status: input.status,
          createdByUserId: context.userId,
          updatedByUserId: context.userId,
        }),
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_CREATED',
        outcome: 'ALLOWED',
        reasonCode: 'FLOOR_CREATED',
        correlationId: context.correlationId,
        resource: `floors:${floor.id}`,
        metadata: {
          siteId: building.siteId,
          buildingId: building.id,
          floorId: floor.id,
          floorCode: code,
          floorLevel: input.floorLevel,
        },
      });

      return floor.id;
    });

    return this.getFloor(context, createdId);
  }

  async getFloor(context: AuthorizedTenantContext, floorId: string): Promise<FloorSummary> {
    const normalizedId = assertValidUuid(floorId, 'floor');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const floor = await this.repo.requireTenantFloor(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        floor.building.siteId,
        `/api/v1/floors/${normalizedId}`,
      );

      const rooms = await tx.room.findMany({
        where: this.repo.scopedWhere(context, { floorId: floor.id }),
        select: { id: true, status: true },
      });

      return {
        id: floor.id,
        tenantId: floor.tenantId,
        siteId: floor.building.siteId,
        buildingId: floor.buildingId,
        name: floor.name,
        floorCode: floor.floorCode,
        floorLevel: toNumber(floor.floorLevel),
        description: floor.description,
        status: floor.status,
        roomCount: rooms.filter((r) => r.status !== 'ARCHIVED').length,
        archivedAt: toNullableIso(floor.archivedAt),
        createdAt: toIso(floor.createdAt),
        updatedAt: toIso(floor.updatedAt),
      };
    });
  }

  async updateFloor(
    context: AuthorizedTenantContext,
    floorId: string,
    input: UpdateFloorRequest,
  ): Promise<FloorSummary> {
    const normalizedId = assertValidUuid(floorId, 'floor');
    if (Object.keys(input).every((k) => input[k as keyof UpdateFloorRequest] === undefined)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one floor field to update.',
      });
    }

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantFloor(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.building.siteId,
        `/api/v1/floors/${normalizedId}`,
      );

      if (existing.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Archived floors cannot be modified.',
        });
      }

      const nextCode =
        input.floorCode !== undefined ? normalizeCode(input.floorCode) : existing.floorCode;
      const nextLevel =
        input.floorLevel !== undefined ? input.floorLevel : toNumber(existing.floorLevel);

      const siblings = await tx.floor.findMany({
        where: this.repo.scopedWhere(context, { buildingId: existing.buildingId }),
        select: { id: true, floorCode: true, floorLevel: true },
      });

      if (siblings.some((f) => f.id !== existing.id && f.floorCode.toUpperCase() === nextCode)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Floor code "${nextCode}" already exists in this building.`,
        });
      }
      if (
        siblings.some(
          (f) => f.id !== existing.id && Math.abs(toNumber(f.floorLevel) - nextLevel) < 1e-6,
        )
      ) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Floor level ${nextLevel} already exists in this building.`,
        });
      }

      await tx.floor.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          floorCode: nextCode,
          floorLevel: nextLevel,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                archivedAt: input.status === 'ARCHIVED' ? new Date() : null,
              }
            : {}),
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'FLOOR_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'FLOOR_UPDATED',
        correlationId: context.correlationId,
        resource: `floors:${existing.id}`,
        metadata: {
          siteId: existing.building.siteId,
          buildingId: existing.buildingId,
          floorId: existing.id,
        },
      });
    });

    return this.getFloor(context, normalizedId);
  }

  // ==================== ROOMS ====================

  async listRooms(
    context: AuthorizedTenantContext,
    floorId: string,
    query: ListRoomsQuery,
  ): Promise<RoomsListPayload> {
    const normalizedFloorId = assertValidUuid(floorId, 'floor');
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const floor = await this.repo.requireTenantFloor(context, tx, normalizedFloorId);
      await this.access.assertSiteAccess(
        context,
        policy,
        floor.building.siteId,
        `/api/v1/floors/${normalizedFloorId}/rooms`,
      );

      const [rooms, rows] = await Promise.all([
        tx.room.findMany({
          where: this.repo.scopedWhere(context, { floorId: floor.id }),
          orderBy: [{ name: 'asc' }],
        }),
        tx.facilityRow.findMany({
          where: this.repo.scopedWhere(context),
          select: { id: true, roomId: true, status: true },
        }),
      ]);

      const rowCountByRoom = new Map<string, number>();
      for (const rw of rows) {
        if (rw.status !== 'ARCHIVED') {
          rowCountByRoom.set(rw.roomId, (rowCountByRoom.get(rw.roomId) ?? 0) + 1);
        }
      }

      const searchTerm = query.search?.trim().toLowerCase();
      const filtered = rooms.filter((r) => {
        if (!query.includeArchived && query.status !== 'ARCHIVED' && r.status === 'ARCHIVED') {
          return false;
        }
        if (query.roomType && r.roomType !== query.roomType) return false;
        if (query.status && r.status !== query.status) return false;
        if (searchTerm) {
          const hay = `${r.name} ${r.roomCode}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      });

      const items: RoomSummary[] = filtered.slice(offset, offset + query.limit).map((r) => ({
        id: r.id,
        tenantId: r.tenantId,
        siteId: floor.building.siteId,
        buildingId: floor.buildingId,
        floorId: r.floorId,
        name: r.name,
        roomCode: r.roomCode,
        roomType: r.roomType,
        description: r.description,
        areaSqm: toDecimalString(r.areaSqm, 2),
        status: r.status,
        rowCount: rowCountByRoom.get(r.id) ?? 0,
        archivedAt: toNullableIso(r.archivedAt),
        createdAt: toIso(r.createdAt),
        updatedAt: toIso(r.updatedAt),
      }));

      return {
        items,
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < filtered.length,
      };
    });
  }

  async createRoom(
    context: AuthorizedTenantContext,
    floorId: string,
    input: CreateRoomRequest,
  ): Promise<RoomSummary> {
    const normalizedFloorId = assertValidUuid(floorId, 'floor');
    const code = normalizeCode(input.roomCode);

    const createdId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const floor = await this.repo.requireTenantFloor(context, tx, normalizedFloorId);
      await this.access.assertSiteAccess(
        context,
        policy,
        floor.building.siteId,
        `/api/v1/floors/${normalizedFloorId}/rooms`,
      );

      if (
        isParentClosed(floor.status) ||
        isParentClosed(floor.building.status) ||
        isParentClosed(floor.building.site.status)
      ) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot add rooms under a decommissioned or archived parent hierarchy.',
        });
      }

      const siblings = await tx.room.findMany({
        where: this.repo.scopedWhere(context, { floorId: floor.id }),
        select: { id: true, roomCode: true },
      });
      if (siblings.some((r) => r.roomCode.toUpperCase() === code)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Room code "${code}" already exists on this floor.`,
        });
      }

      const room = await tx.room.create({
        data: this.repo.createPayload(context, {
          floorId: floor.id,
          name: input.name.trim(),
          roomCode: code,
          roomType: input.roomType,
          description: input.description ?? null,
          areaSqm: input.areaSqm ?? null,
          status: input.status,
          createdByUserId: context.userId,
          updatedByUserId: context.userId,
        }),
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'ROOM_CREATED',
        outcome: 'ALLOWED',
        reasonCode: 'ROOM_CREATED',
        correlationId: context.correlationId,
        resource: `rooms:${room.id}`,
        metadata: {
          siteId: floor.building.siteId,
          buildingId: floor.buildingId,
          floorId: floor.id,
          roomId: room.id,
          roomCode: code,
          roomType: input.roomType,
        },
      });

      return room.id;
    });

    return this.getRoom(context, createdId);
  }

  async getRoom(context: AuthorizedTenantContext, roomId: string): Promise<RoomSummary> {
    const normalizedId = assertValidUuid(roomId, 'room');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const room = await this.repo.requireTenantRoom(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        room.floor.building.siteId,
        `/api/v1/rooms/${normalizedId}`,
      );

      const rows = await tx.facilityRow.findMany({
        where: this.repo.scopedWhere(context, { roomId: room.id }),
        select: { id: true, status: true },
      });

      return {
        id: room.id,
        tenantId: room.tenantId,
        siteId: room.floor.building.siteId,
        buildingId: room.floor.buildingId,
        floorId: room.floorId,
        name: room.name,
        roomCode: room.roomCode,
        roomType: room.roomType,
        description: room.description,
        areaSqm: toDecimalString(room.areaSqm, 2),
        status: room.status,
        rowCount: rows.filter((rw) => rw.status !== 'ARCHIVED').length,
        archivedAt: toNullableIso(room.archivedAt),
        createdAt: toIso(room.createdAt),
        updatedAt: toIso(room.updatedAt),
      };
    });
  }

  async updateRoom(
    context: AuthorizedTenantContext,
    roomId: string,
    input: UpdateRoomRequest,
  ): Promise<RoomSummary> {
    const normalizedId = assertValidUuid(roomId, 'room');
    if (Object.keys(input).every((k) => input[k as keyof UpdateRoomRequest] === undefined)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one room field to update.',
      });
    }

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantRoom(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.floor.building.siteId,
        `/api/v1/rooms/${normalizedId}`,
      );

      if (existing.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Archived rooms cannot be modified.',
        });
      }

      const nextCode =
        input.roomCode !== undefined ? normalizeCode(input.roomCode) : existing.roomCode;
      if (nextCode !== existing.roomCode) {
        const siblings = await tx.room.findMany({
          where: this.repo.scopedWhere(context, { floorId: existing.floorId }),
          select: { id: true, roomCode: true },
        });
        if (siblings.some((r) => r.id !== existing.id && r.roomCode.toUpperCase() === nextCode)) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Room code "${nextCode}" already exists on this floor.`,
          });
        }
      }

      await tx.room.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          roomCode: nextCode,
          ...(input.roomType !== undefined ? { roomType: input.roomType } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.areaSqm !== undefined ? { areaSqm: input.areaSqm } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                archivedAt: input.status === 'ARCHIVED' ? new Date() : null,
              }
            : {}),
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'ROOM_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'ROOM_UPDATED',
        correlationId: context.correlationId,
        resource: `rooms:${existing.id}`,
        metadata: {
          siteId: existing.floor.building.siteId,
          roomId: existing.id,
        },
      });
    });

    return this.getRoom(context, normalizedId);
  }

  // ==================== ROWS ====================

  async listRows(
    context: AuthorizedTenantContext,
    roomId: string,
    query: ListRowsQuery,
  ): Promise<RowsListPayload> {
    const normalizedRoomId = assertValidUuid(roomId, 'room');
    const offset = (query.page - 1) * query.limit;

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const room = await this.repo.requireTenantRoom(context, tx, normalizedRoomId);
      await this.access.assertSiteAccess(
        context,
        policy,
        room.floor.building.siteId,
        `/api/v1/rooms/${normalizedRoomId}/rows`,
      );

      const rows = await tx.facilityRow.findMany({
        where: this.repo.scopedWhere(context, { roomId: room.id }),
        orderBy: [{ rowCode: 'asc' }],
      });

      const searchTerm = query.search?.trim().toLowerCase();
      const filtered = rows.filter((rw) => {
        if (!query.includeArchived && query.status !== 'ARCHIVED' && rw.status === 'ARCHIVED') {
          return false;
        }
        if (query.status && rw.status !== query.status) return false;
        if (searchTerm) {
          const hay = `${rw.name} ${rw.rowCode}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      });

      const items: RowSummary[] = filtered.slice(offset, offset + query.limit).map((rw) => ({
        id: rw.id,
        tenantId: rw.tenantId,
        siteId: room.floor.building.siteId,
        buildingId: room.floor.buildingId,
        floorId: room.floorId,
        roomId: rw.roomId,
        name: rw.name,
        rowCode: rw.rowCode,
        description: rw.description,
        orientation: rw.orientation,
        status: rw.status,
        archivedAt: toNullableIso(rw.archivedAt),
        createdAt: toIso(rw.createdAt),
        updatedAt: toIso(rw.updatedAt),
      }));

      return {
        items,
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < filtered.length,
      };
    });
  }

  async createRow(
    context: AuthorizedTenantContext,
    roomId: string,
    input: CreateRowRequest,
  ): Promise<RowSummary> {
    const normalizedRoomId = assertValidUuid(roomId, 'room');
    const code = normalizeCode(input.rowCode);

    const createdId = await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const room = await this.repo.requireTenantRoom(context, tx, normalizedRoomId);
      await this.access.assertSiteAccess(
        context,
        policy,
        room.floor.building.siteId,
        `/api/v1/rooms/${normalizedRoomId}/rows`,
      );

      if (
        isParentClosed(room.status) ||
        isParentClosed(room.floor.status) ||
        isParentClosed(room.floor.building.status) ||
        isParentClosed(room.floor.building.site.status)
      ) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Cannot create physical rows under an archived or decommissioned facility node.',
        });
      }

      const siblings = await tx.facilityRow.findMany({
        where: this.repo.scopedWhere(context, { roomId: room.id }),
        select: { id: true, rowCode: true },
      });
      if (siblings.some((rw) => rw.rowCode.toUpperCase() === code)) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Row code "${code}" already exists in this room.`,
        });
      }

      const row = await tx.facilityRow.create({
        data: this.repo.createPayload(context, {
          roomId: room.id,
          name: input.name.trim(),
          rowCode: code,
          description: input.description ?? null,
          orientation: input.orientation,
          status: input.status,
          createdByUserId: context.userId,
          updatedByUserId: context.userId,
        }),
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'ROW_CREATED',
        outcome: 'ALLOWED',
        reasonCode: 'ROW_CREATED',
        correlationId: context.correlationId,
        resource: `rows:${row.id}`,
        metadata: {
          siteId: room.floor.building.siteId,
          roomId: room.id,
          rowId: row.id,
          rowCode: code,
        },
      });

      return row.id;
    });

    return this.getRow(context, createdId);
  }

  async getRow(context: AuthorizedTenantContext, rowId: string): Promise<RowSummary> {
    const normalizedId = assertValidUuid(rowId, 'row');

    return this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const row = await this.repo.requireTenantRow(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        row.room.floor.building.siteId,
        `/api/v1/rows/${normalizedId}`,
      );

      return {
        id: row.id,
        tenantId: row.tenantId,
        siteId: row.room.floor.building.siteId,
        buildingId: row.room.floor.buildingId,
        floorId: row.room.floorId,
        roomId: row.roomId,
        name: row.name,
        rowCode: row.rowCode,
        description: row.description,
        orientation: row.orientation,
        status: row.status,
        archivedAt: toNullableIso(row.archivedAt),
        createdAt: toIso(row.createdAt),
        updatedAt: toIso(row.updatedAt),
      };
    });
  }

  async updateRow(
    context: AuthorizedTenantContext,
    rowId: string,
    input: UpdateRowRequest,
  ): Promise<RowSummary> {
    const normalizedId = assertValidUuid(rowId, 'row');
    if (Object.keys(input).every((k) => input[k as keyof UpdateRowRequest] === undefined)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one row field to update.',
      });
    }

    await this.repo.runTx(context, async (tx) => {
      const policy = await this.access.resolveCallerPolicy(context, tx);
      const existing = await this.repo.requireTenantRow(context, tx, normalizedId);
      await this.access.assertSiteAccess(
        context,
        policy,
        existing.room.floor.building.siteId,
        `/api/v1/rows/${normalizedId}`,
      );

      if (existing.status === 'ARCHIVED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Archived physical rows cannot be modified.',
        });
      }

      const nextCode =
        input.rowCode !== undefined ? normalizeCode(input.rowCode) : existing.rowCode;
      if (nextCode !== existing.rowCode) {
        const siblings = await tx.facilityRow.findMany({
          where: this.repo.scopedWhere(context, { roomId: existing.roomId }),
          select: { id: true, rowCode: true },
        });
        if (siblings.some((rw) => rw.id !== existing.id && rw.rowCode.toUpperCase() === nextCode)) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Row code "${nextCode}" already exists in this room.`,
          });
        }
      }

      await tx.facilityRow.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          rowCode: nextCode,
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.orientation !== undefined ? { orientation: input.orientation } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                archivedAt: input.status === 'ARCHIVED' ? new Date() : null,
              }
            : {}),
          updatedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        eventCategory: 'ROW_UPDATED',
        outcome: 'ALLOWED',
        reasonCode: 'ROW_UPDATED',
        correlationId: context.correlationId,
        resource: `rows:${existing.id}`,
        metadata: {
          siteId: existing.room.floor.building.siteId,
          rowId: existing.id,
        },
      });
    });

    return this.getRow(context, normalizedId);
  }

  private async serializeSiteDetail(
    context: AuthorizedTenantContext,
    tx: Prisma.TransactionClient,
    site: Prisma.SiteGetPayload<object>,
    canViewContacts: boolean,
  ): Promise<SiteDetail> {
    const [orgSettings, buildings, floors, rooms, rows] = await Promise.all([
      tx.organizationSettings.findUnique({
        where: { tenantId: context.tenantId },
        select: { timezone: true, defaultLocale: true },
      }),
      tx.building.findMany({
        where: this.repo.scopedWhere(context, { siteId: site.id }),
        select: { id: true, status: true },
      }),
      tx.floor.findMany({
        where: this.repo.scopedWhere(context),
        select: { id: true, buildingId: true, status: true },
      }),
      tx.room.findMany({
        where: this.repo.scopedWhere(context),
        select: { id: true, floorId: true, status: true },
      }),
      tx.facilityRow.findMany({
        where: this.repo.scopedWhere(context),
        select: { id: true, roomId: true, status: true },
      }),
    ]);

    const buildingIds = new Set(buildings.map((b) => b.id));
    const siteFloors = floors.filter((f) => buildingIds.has(f.buildingId));
    const floorIds = new Set(siteFloors.map((f) => f.id));
    const siteRooms = rooms.filter((r) => floorIds.has(r.floorId));
    const roomIds = new Set(siteRooms.map((r) => r.id));
    const siteRows = rows.filter((rw) => roomIds.has(rw.roomId));

    const defaultTimezone = orgSettings?.timezone ?? 'UTC';
    const defaultLocale = orgSettings?.defaultLocale ?? 'en-US';

    return {
      id: site.id,
      tenantId: site.tenantId,
      name: site.name,
      siteCode: site.siteCode,
      slug: site.slug,
      siteType: site.siteType,
      status: site.status,
      country: site.country,
      state: site.state,
      city: site.city,
      buildingCount: buildings.filter((b) => b.status !== 'ARCHIVED').length,
      floorCount: siteFloors.filter((f) => f.status !== 'ARCHIVED').length,
      roomCount: siteRooms.filter((r) => r.status !== 'ARCHIVED').length,
      rowCount: siteRows.filter((rw) => rw.status !== 'ARCHIVED').length,
      effectiveTimezone: site.timezone ?? defaultTimezone,
      createdAt: toIso(site.createdAt),
      updatedAt: toIso(site.updatedAt),
      description: site.description,
      postalCode: site.postalCode,
      addressLine1: site.addressLine1,
      addressLine2: site.addressLine2,
      latitude: toDecimalString(site.latitude, 6),
      longitude: toDecimalString(site.longitude, 6),
      contactsVisible: canViewContacts,
      primaryContactName: canViewContacts ? site.primaryContactName : null,
      primaryContactEmail: canViewContacts ? site.primaryContactEmail : null,
      primaryContactPhone: canViewContacts ? site.primaryContactPhone : null,
      emergencyContactName: canViewContacts ? site.emergencyContactName : null,
      emergencyContactPhone: canViewContacts ? site.emergencyContactPhone : null,
      totalAreaSqm: toDecimalString(site.totalAreaSqm, 2),
      usableAreaSqm: toDecimalString(site.usableAreaSqm, 2),
      totalPowerCapacityKw: toDecimalString(site.totalPowerCapacityKw, 2),
      availablePowerCapacityKw: toDecimalString(site.availablePowerCapacityKw, 2),
      coolingCapacityKw: toDecimalString(site.coolingCapacityKw, 2),
      floorLoadCapacityKgPerSqm: toDecimalString(site.floorLoadCapacityKgPerSqm, 2),
      timezone: site.timezone,
      locale: site.locale,
      effectiveLocale: site.locale ?? defaultLocale,
      operationalHours: site.operationalHours,
      documentationReference: site.documentationReference,
      internalNotes: site.internalNotes,
      suspendedAt: toNullableIso(site.suspendedAt),
      decommissionedAt: toNullableIso(site.decommissionedAt),
      archivedAt: toNullableIso(site.archivedAt),
      allowedNextStatuses: getAllowedNextSiteStatuses(site.status as SiteStatus),
    };
  }
}
