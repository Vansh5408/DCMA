import { BadRequestException, ConflictException } from '@nestjs/common';
import type { TenantTransactionService } from '../../../database/tenant-transaction.service.js';
import { SecurityAuditService } from '../../../security/audit/security-audit.service.js';
import type { SecurityAuditEvent } from '../../../security/audit/security-audit.types.js';
import { sealAuthorizedTenantContext } from '../../../security/context/tenant-context.types.js';
import type { FacilitiesAccessService } from '../../facilities/facilities-access.service.js';
import { FloorPlansRepository } from '../floor-plans.repository.js';
import { FloorPlansService } from '../floor-plans.service.js';

describe('FloorPlansService unit guards & concurrency checks', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const membershipId = '33333333-3333-4333-8333-333333333333';
  const siteId = '44444444-4444-4444-8444-444444444444';
  const buildingId = '55555555-5555-4555-8555-555555555555';
  const floorId = '66666666-6666-4666-8666-666666666666';
  const planId = '77777777-7777-4777-8777-777777777777';
  const versionId = '88888888-8888-4888-8888-888888888888';

  function makeContext() {
    return sealAuthorizedTenantContext({
      userId,
      tenantId,
      tenantSlug: 'org-one',
      tenantStatus: 'ACTIVE',
      membershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: ['data_center_manager'],
      permissions: [
        'floor_plans:read',
        'floor_plans:create',
        'floor_plans:update',
        'floor_plans:publish',
        'floor_plans:export',
      ],
      correlationId: 'corr-fp-unit',
    });
  }

  function buildService(txMock: Record<string, unknown>, events: SecurityAuditEvent[] = []) {
    const securityAudit = new SecurityAuditService({
      record: (ev) => {
        events.push(ev);
      },
    });
    const tenantTx = {
      withTenantContext: async (_ctx: unknown, cb: (tx: unknown) => Promise<unknown>) => cb(txMock),
    } as unknown as TenantTransactionService;
    const repo = new FloorPlansRepository(tenantTx, securityAudit);
    const access = {
      resolveCallerPolicy: async () => ({
        isOwner: false,
        permissions: new Set([
          'floor_plans:read',
          'floor_plans:create',
          'floor_plans:update',
          'floor_plans:publish',
          'floor_plans:export',
        ]),
        canViewContacts: false,
        restrictedSiteIds: null,
      }),
      assertSiteAccess: async () => undefined,
    } as unknown as FacilitiesAccessService;
    return new FloorPlansService(repo, access, securityAudit);
  }

  const baseVersion = {
    id: versionId,
    tenantId,
    floorPlanId: planId,
    versionNumber: 1,
    status: 'DRAFT' as const,
    revision: 2,
    description: 'Draft',
    sourceVersionId: null,
    createdByUserId: userId,
    updatedByUserId: userId,
    publishedByUserId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    publishedAt: null,
    archivedAt: null,
    floorPlan: {
      id: planId,
      tenantId,
      floorId,
      name: 'Hall Layout',
      description: null,
      status: 'DRAFT' as const,
      measurementUnit: 'METERS' as const,
      widthMeters: 40,
      heightMeters: 25,
      gridSizeMeters: 1,
      publishedVersionId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      archivedAt: null,
      floor: {
        id: floorId,
        name: 'Ground',
        floorCode: 'FL-0',
        status: 'ACTIVE',
        buildingId,
        building: {
          id: buildingId,
          name: 'Bldg A',
          siteId,
          status: 'ACTIVE',
          site: { id: siteId, name: 'Ashburn', status: 'ACTIVE' },
        },
      },
    },
  };

  it('rejects stale revision updates with ConflictException', async () => {
    const service = buildService({
      floorPlanVersion: {
        findFirst: async () => baseVersion,
        updateMany: async () => ({ count: 0 }),
      },
    });

    await expect(
      service.createElement(makeContext(), versionId, {
        expectedRevision: 1,
        element: {
          elementType: 'COLUMN',
          shapeType: 'RECTANGLE',
          name: 'Col 1',
          roomId: null,
          rowId: null,
          x: 2,
          y: 2,
          width: 0.6,
          height: 0.6,
          rotation: 0,
          geometryJson: null,
          layer: 'STRUCTURE',
          zIndex: 1,
          isVisible: true,
          isLocked: false,
          metadataJson: null,
        },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs CROSS_TENANT_ACCESS_ATTEMPT when linking a room outside active tenant', async () => {
    const events: SecurityAuditEvent[] = [];
    const service = buildService(
      {
        floorPlanVersion: {
          findFirst: async () => baseVersion,
          updateMany: async () => ({ count: 1 }),
        },
        floorPlanElement: {
          findMany: async () => [],
        },
        room: {
          findFirst: async () => null,
        },
      },
      events,
    );

    await expect(
      service.createElement(makeContext(), versionId, {
        expectedRevision: 2,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Foreign Room',
          roomId: '99999999-9999-4999-8999-999999999999',
          rowId: null,
          x: 2,
          y: 2,
          width: 10,
          height: 10,
          rotation: 0,
          geometryJson: null,
          layer: 'ROOMS',
          zIndex: 1,
          isVisible: true,
          isLocked: false,
          metadataJson: null,
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'INVALID_OR_CROSS_TENANT_ROOM_LINK',
        }),
      ]),
    );
  });
});
