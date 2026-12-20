import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  DCAM_PERMISSION_CATALOG,
  type FacilityEntityStatus,
  type FloorPlanElementType,
  type FloorPlanMeasurementUnit,
  type FloorPlanShapeType,
  type FloorPlanStatus,
  type FloorPlanVersionStatus,
  type OrganizationType,
  type RoomType,
  type RowOrientation,
  SYSTEM_ROLE_SLUGS,
  SYSTEM_ROLE_TEMPLATES,
  type SiteStatus,
  type SiteType,
  isReservedOrganizationSlug,
} from '@dcam/contracts';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { buildAppConfig } from '../src/config/configuration.js';
import { validateApiEnv } from '../src/config/env.schema.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { TenantTransactionService } from '../src/database/tenant-transaction.service.js';
import { Prisma as PrismaNamespace } from '../src/generated/prisma/client.js';
import type {
  MembershipStatus,
  RoleScope,
  SessionStatus,
  TenantStatus,
  UserStatus,
} from '../src/generated/prisma/enums.js';
import { AuthEmailDeliveryService } from '../src/modules/auth/email/auth-email.service.js';
import {
  SECURITY_AUDIT_SINK,
  type SecurityAuditEvent,
} from '../src/security/audit/security-audit.types.js';
import type { AuthorizedTenantContext } from '../src/security/context/tenant-context.types.js';

interface StoreTenant {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  organizationCode: string | null;
  organizationType: OrganizationType;
  logoUrl: string | null;
  description: string | null;
  primaryEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  postalCode: string | null;
  businessAddress: string | null;
  status: TenantStatus;
  ownerMembershipId: string | null;
  createdAt: Date;
  updatedAt: Date;
  suspendedAt: Date | null;
  archivedAt: Date | null;
}

interface StoreSettings {
  id: string;
  tenantId: string;
  timezone: string;
  defaultLocale: string;
  defaultCurrency: string;
  dateFormat: string;
  powerUnit: string;
  temperatureUnit: string;
  weekStartsOn: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreUser {
  id: string;
  email: string;
  displayName: string;
  status: UserStatus;
  isPlatformAdmin: boolean;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
}

interface StoreCredential {
  id: string;
  userId: string;
  passwordHash: string;
  passwordUpdatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreMembership {
  id: string;
  tenantId: string;
  userId: string;
  status: MembershipStatus;
  joinedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreSession {
  id: string;
  userId: string;
  status: SessionStatus;
  activeTenantId: string | null;
  refreshTokenFamilyId: string;
  csrfTokenHash: string | null;
  userAgentSummary: string | null;
  ipAddressHash: string | null;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
}

interface StoreRefreshToken {
  id: string;
  sessionId: string;
  tokenFamilyId: string;
  tokenHash: string;
  replacedByTokenId: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

interface StoreVerifyToken {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

interface StoreRole {
  id: string;
  tenantId: string | null;
  slug: string;
  name: string;
  description: string;
  scope: RoleScope;
  isSystemRole: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface StorePermission {
  id: string;
  permissionKey: string;
  module: string;
  action: string;
  description: string;
}

interface StoreRolePermission {
  id: string;
  roleId: string;
  permissionId: string;
  tenantId: string | null;
}

interface StoreMembershipRole {
  id: string;
  tenantId: string;
  membershipId: string;
  roleId: string;
  assignedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreOrgAuditEvent {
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
  createdAt: Date;
}

interface StoreSite {
  id: string;
  tenantId: string;
  name: string;
  siteCode: string;
  slug: string;
  description: string | null;
  siteType: SiteType;
  status: SiteStatus;
  country: string;
  state: string | null;
  city: string;
  postalCode: string | null;
  addressLine1: string;
  addressLine2: string | null;
  latitude: string | null;
  longitude: string | null;
  primaryContactName: string | null;
  primaryContactEmail: string | null;
  primaryContactPhone: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  totalAreaSqm: string | null;
  usableAreaSqm: string | null;
  totalPowerCapacityKw: string | null;
  availablePowerCapacityKw: string | null;
  coolingCapacityKw: string | null;
  floorLoadCapacityKgPerSqm: string | null;
  timezone: string | null;
  locale: string | null;
  operationalHours: string | null;
  documentationReference: string | null;
  internalNotes: string | null;
  metadataJson: unknown;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  suspendedAt: Date | null;
  decommissionedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreBuilding {
  id: string;
  tenantId: string;
  siteId: string;
  name: string;
  buildingCode: string;
  description: string | null;
  status: FacilityEntityStatus;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreFloor {
  id: string;
  tenantId: string;
  buildingId: string;
  name: string;
  floorCode: string;
  floorLevel: number;
  description: string | null;
  status: FacilityEntityStatus;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreRoom {
  id: string;
  tenantId: string;
  floorId: string;
  name: string;
  roomCode: string;
  roomType: RoomType;
  description: string | null;
  areaSqm: string | null;
  status: FacilityEntityStatus;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreFacilityRow {
  id: string;
  tenantId: string;
  roomId: string;
  name: string;
  rowCode: string;
  description: string | null;
  orientation: RowOrientation;
  status: FacilityEntityStatus;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreMembershipSiteAssignment {
  id: string;
  tenantId: string;
  membershipId: string;
  siteId: string;
  assignedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreFloorPlan {
  id: string;
  tenantId: string;
  floorId: string;
  name: string;
  description: string | null;
  status: FloorPlanStatus;
  measurementUnit: FloorPlanMeasurementUnit;
  widthMeters: number;
  heightMeters: number;
  gridSizeMeters: number;
  publishedVersionId: string | null;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreFloorPlanVersion {
  id: string;
  tenantId: string;
  floorPlanId: string;
  versionNumber: number;
  status: FloorPlanVersionStatus;
  revision: number;
  description: string | null;
  sourceVersionId: string | null;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  publishedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  archivedAt: Date | null;
}

interface StoreFloorPlanElement {
  id: string;
  tenantId: string;
  floorPlanVersionId: string;
  roomId: string | null;
  rowId: string | null;
  elementType: FloorPlanElementType;
  shapeType: FloorPlanShapeType;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  geometryJson: unknown;
  layer: string;
  zIndex: number;
  isVisible: boolean;
  isLocked: boolean;
  metadataJson: unknown;
  createdAt: Date;
  updatedAt: Date;
}

function deterministicUuid(prefix: string, seed: string): string {
  const hex = createHash('sha256').update(`${prefix}:${seed}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function normalizeJsonValue(v: unknown): unknown {
  if (v === PrismaNamespace.DbNull || v === PrismaNamespace.JsonNull || v === null) {
    return null;
  }
  return v;
}

function createFloorPlansInMemoryHarness() {
  const tenants = new Map<string, StoreTenant>();
  const settingsMap = new Map<string, StoreSettings>();
  const users = new Map<string, StoreUser>();
  const credentials = new Map<string, StoreCredential>();
  const memberships = new Map<string, StoreMembership>();
  const sessions = new Map<string, StoreSession>();
  const refreshTokens = new Map<string, StoreRefreshToken>();
  const verifyTokens = new Map<string, StoreVerifyToken>();
  const roles = new Map<string, StoreRole>();
  const permissions = new Map<string, StorePermission>();
  const rolePermissions = new Map<string, StoreRolePermission>();
  const membershipRoles = new Map<string, StoreMembershipRole>();
  const orgAuditEvents = new Map<string, StoreOrgAuditEvent>();
  const sites = new Map<string, StoreSite>();
  const buildings = new Map<string, StoreBuilding>();
  const floors = new Map<string, StoreFloor>();
  const rooms = new Map<string, StoreRoom>();
  const facilityRows = new Map<string, StoreFacilityRow>();
  const membershipSiteAssignments = new Map<string, StoreMembershipSiteAssignment>();
  const floorPlans = new Map<string, StoreFloorPlan>();
  const floorPlanVersions = new Map<string, StoreFloorPlanVersion>();
  const floorPlanElements = new Map<string, StoreFloorPlanElement>();

  let currentSqlUserId: string | null = null;
  let currentSqlTenantId: string | null = null;

  const now = new Date();
  const permByKey = new Map<string, StorePermission>();
  for (const entry of DCAM_PERMISSION_CATALOG) {
    const p: StorePermission = {
      id: deterministicUuid('fp-perm', entry.key),
      permissionKey: entry.key,
      module: entry.module,
      action: entry.action,
      description: entry.description,
    };
    permissions.set(p.id, p);
    permByKey.set(entry.key, p);
  }
  for (const template of SYSTEM_ROLE_TEMPLATES) {
    const r: StoreRole = {
      id: deterministicUuid('fp-role', template.slug),
      tenantId: null,
      slug: template.slug,
      name: template.name,
      description: template.description,
      scope: 'SYSTEM',
      isSystemRole: true,
      createdAt: now,
      updatedAt: now,
    };
    roles.set(r.id, r);
    for (const pk of template.permissions) {
      const p = permByKey.get(pk);
      if (!p) continue;
      const rp: StoreRolePermission = {
        id: deterministicUuid('fp-rp', `${template.slug}:${pk}`),
        roleId: r.id,
        permissionId: p.id,
        tenantId: null,
      };
      rolePermissions.set(rp.id, rp);
    }
  }

  function parseCookieList(setCookieHeader: string[] | string | undefined): Record<string, string> {
    const arr = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : [];
    const out: Record<string, string> = {};
    for (const cookie of arr) {
      const first = cookie.split(';')[0] ?? '';
      const eq = first.indexOf('=');
      if (eq > 0) {
        out[first.slice(0, eq).trim()] = decodeURIComponent(first.slice(eq + 1).trim());
      }
    }
    return out;
  }

  function requireRlsScope(tenantId: string | undefined): string {
    if (!currentSqlUserId || !currentSqlTenantId) return '__RLS_DENIED__';
    if (tenantId && tenantId !== currentSqlTenantId) return '__RLS_DENIED__';
    return currentSqlTenantId;
  }

  function cloneMap<V extends object>(source: Map<string, V>): Map<string, V> {
    const out = new Map<string, V>();
    for (const [k, v] of source.entries()) {
      out.set(k, { ...v });
    }
    return out;
  }

  function restoreMap<V>(target: Map<string, V>, snap: Map<string, V>) {
    target.clear();
    for (const [k, v] of snap.entries()) {
      target.set(k, v);
    }
  }

  const clientCore = {
    isConfigured: () => true,
    ensureConfigured: () => undefined,
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes("set_config('app.current_user_id'")) {
        currentSqlUserId = typeof values[0] === 'string' ? values[0] : null;
      }
      return 1;
    },
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('dcam_check_organization_slug_available')) {
        const slug = String(values[0]).trim().toLowerCase();
        const exists = [...tenants.values()].some((t) => t.slug === slug);
        return [{ available: !exists && !isReservedOrganizationSlug(slug) }];
      }
      if (sql.includes('FROM public.dcam_provision_organization')) {
        const [
          tenantId,
          membershipId,
          membershipRoleId,
          settingsId,
          userId,
          name,
          slug,
          orgType,
          legalName,
          orgCode,
          primaryEmail,
          contactPhone,
          website,
          country,
          state,
          city,
          postalCode,
          businessAddress,
          timezone,
          defaultLocale,
          defaultCurrency,
          dateFormat,
        ] = values as [
          string,
          string,
          string,
          string,
          string,
          string,
          string,
          OrganizationType,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
          string,
          string,
          string,
          string,
        ];
        const ts = new Date();
        tenants.set(tenantId, {
          id: tenantId,
          name,
          slug,
          legalName,
          organizationCode: orgCode,
          organizationType: orgType,
          logoUrl: null,
          description: null,
          primaryEmail,
          contactPhone,
          website,
          country,
          state,
          city,
          postalCode,
          businessAddress,
          status: 'ACTIVE',
          ownerMembershipId: membershipId,
          createdAt: ts,
          updatedAt: ts,
          suspendedAt: null,
          archivedAt: null,
        });
        memberships.set(membershipId, {
          id: membershipId,
          tenantId,
          userId,
          status: 'ACTIVE',
          joinedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        const ownerRole = [...roles.values()].find(
          (r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER && r.isSystemRole,
        )!;
        membershipRoles.set(membershipRoleId, {
          id: membershipRoleId,
          tenantId,
          membershipId,
          roleId: ownerRole.id,
          assignedByUserId: userId,
          createdAt: ts,
          updatedAt: ts,
        });
        settingsMap.set(tenantId, {
          id: settingsId,
          tenantId,
          timezone,
          defaultLocale,
          defaultCurrency,
          dateFormat,
          powerUnit: 'kW',
          temperatureUnit: 'C',
          weekStartsOn: 'MONDAY',
          createdAt: ts,
          updatedAt: ts,
        });
        return [{ tenant_id: tenantId, membership_id: membershipId }];
      }
      if (sql.includes('FROM public.dcam_list_authenticated_user_memberships()')) {
        const uid = currentSqlUserId;
        if (!uid) return [];
        return [...memberships.values()]
          .filter((m) => m.userId === uid)
          .map((m) => {
            const tenant = tenants.get(m.tenantId)!;
            const assignedRoles = [...membershipRoles.values()]
              .filter((mr) => mr.membershipId === m.id && mr.tenantId === m.tenantId)
              .map((mr) => roles.get(mr.roleId)!)
              .filter(Boolean)
              .map((r) => ({ id: r.id, slug: r.slug, name: r.name, scope: r.scope }));
            return {
              membership_id: m.id,
              tenant_id: m.tenantId,
              tenant_name: tenant.name,
              tenant_slug: tenant.slug,
              tenant_status: tenant.status,
              membership_status: m.status,
              joined_at: m.joinedAt,
              roles_json: assignedRoles,
            };
          });
      }
      if (sql.includes('FROM public.dcam_verify_tenant_membership_in_active_tenant')) {
        const mid = String(values[0]);
        const tid = currentSqlTenantId;
        const m = memberships.get(mid);
        if (!m || m.tenantId !== tid) return [];
        return [
          {
            membership_id: m.id,
            user_id: m.userId,
            tenant_id: m.tenantId,
            membership_status: m.status,
          },
        ];
      }
      if (sql.includes('FROM "email_verification_tokens"')) {
        const hash = String(values[0]);
        const row = [...verifyTokens.values()].find((r) => r.tokenHash === hash);
        return row
          ? [
              {
                id: row.id,
                user_id: row.userId,
                email: row.email,
                expires_at: row.expiresAt,
                consumed_at: row.consumedAt,
                revoked_at: row.revokedAt,
              },
            ]
          : [];
      }
      return [];
    },
    user: {
      findUnique: async ({
        where,
        include,
      }: {
        where: { id?: string; email?: string };
        include?: { credential?: boolean };
      }) => {
        const u = where.id
          ? users.get(where.id)
          : [...users.values()].find((cand) => cand.email === where.email);
        if (!u) return null;
        const cred = [...credentials.values()].find((c) => c.userId === u.id) ?? null;
        return include?.credential ? { ...u, credential: cred } : { ...u };
      },
      findMany: async ({ where }: { where?: { id?: { in: string[] } } } = {}) => {
        return [...users.values()]
          .filter((u) => (!where?.id?.in ? true : where.id.in.includes(u.id)))
          .map((u) => ({ ...u }));
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreUser> & { email: string; displayName: string };
      }) => {
        const ts = new Date();
        const u: StoreUser = {
          id: data.id ?? randomUUID(),
          email: data.email,
          displayName: data.displayName,
          status: data.status ?? 'PENDING_VERIFICATION',
          isPlatformAdmin: data.isPlatformAdmin ?? false,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          lastLoginAt: null,
          createdAt: ts,
          updatedAt: ts,
          archivedAt: null,
        };
        users.set(u.id, u);
        return { ...u };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreUser> }) => {
        const u = users.get(where.id)!;
        const updated = { ...u, ...data, updatedAt: new Date() };
        users.set(updated.id, updated);
        return { ...updated };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id?: string; status?: UserStatus };
        data: Partial<StoreUser>;
      }) => {
        let count = 0;
        for (const [id, u] of users.entries()) {
          if (where.id && u.id !== where.id) continue;
          if (where.status && u.status !== where.status) continue;
          users.set(id, { ...u, ...data, updatedAt: new Date() });
          count++;
        }
        return { count };
      },
    },
    userCredential: {
      create: async ({ data }: { data: { userId: string; passwordHash: string } }) => {
        const ts = new Date();
        const cred: StoreCredential = {
          id: randomUUID(),
          userId: data.userId,
          passwordHash: data.passwordHash,
          passwordUpdatedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        };
        credentials.set(cred.id, cred);
        return { ...cred };
      },
    },
    tenant: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const t = tenants.get(where.id);
        return t ? { ...t } : null;
      },
    },
    organizationSettings: {
      findUnique: async ({ where }: { where: { tenantId: string } }) => {
        const s = settingsMap.get(where.tenantId);
        return s ? { ...s } : null;
      },
    },
    tenantMembership: {
      findMany: async ({ where }: { where?: { tenantId?: string; userId?: string } } = {}) => {
        return [...memberships.values()]
          .filter((m) => (!where?.tenantId ? true : m.tenantId === where.tenantId))
          .filter((m) => (!where?.userId ? true : m.userId === where.userId))
          .map((m) => ({
            ...m,
            tenant: tenants.get(m.tenantId)!,
            user: users.get(m.userId)!,
          }));
      },
    },
    authSession: {
      findUnique: async ({
        where,
        include,
      }: {
        where: { id: string };
        include?: { user?: boolean };
      }) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        const u = users.get(s.userId)!;
        return include?.user ? { ...s, user: { ...u } } : { ...s };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreSession> & {
          userId: string;
          refreshTokenFamilyId: string;
          expiresAt: Date;
        };
      }) => {
        const ts = new Date();
        const s: StoreSession = {
          id: data.id ?? randomUUID(),
          userId: data.userId,
          status: data.status ?? 'ACTIVE',
          activeTenantId: data.activeTenantId ?? null,
          refreshTokenFamilyId: data.refreshTokenFamilyId,
          csrfTokenHash: data.csrfTokenHash ?? null,
          userAgentSummary: data.userAgentSummary ?? null,
          ipAddressHash: data.ipAddressHash ?? null,
          createdAt: ts,
          lastUsedAt: data.lastUsedAt ?? ts,
          expiresAt: data.expiresAt,
          revokedAt: null,
          revokedReason: null,
        };
        sessions.set(s.id, s);
        return { ...s };
      },
      update: async ({
        where,
        data,
        include,
      }: {
        where: { id: string };
        data: Partial<StoreSession>;
        include?: { user?: boolean };
      }) => {
        const s = sessions.get(where.id)!;
        const updated = { ...s, ...data };
        sessions.set(updated.id, updated);
        const u = users.get(updated.userId)!;
        return include?.user ? { ...updated, user: { ...u } } : { ...updated };
      },
    },
    refreshToken: {
      create: async ({
        data,
      }: {
        data: { sessionId: string; tokenFamilyId: string; tokenHash: string; expiresAt: Date };
      }) => {
        const rt: StoreRefreshToken = {
          id: randomUUID(),
          sessionId: data.sessionId,
          tokenFamilyId: data.tokenFamilyId,
          tokenHash: data.tokenHash,
          replacedByTokenId: null,
          expiresAt: data.expiresAt,
          consumedAt: null,
          revokedAt: null,
          createdAt: new Date(),
        };
        refreshTokens.set(rt.id, rt);
        return { ...rt };
      },
    },
    emailVerificationToken: {
      updateMany: async () => ({ count: 0 }),
      create: async ({
        data,
      }: {
        data: { userId: string; email: string; tokenHash: string; expiresAt: Date };
      }) => {
        const row: StoreVerifyToken = {
          id: randomUUID(),
          userId: data.userId,
          email: data.email,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          consumedAt: null,
          revokedAt: null,
          createdAt: new Date(),
        };
        verifyTokens.set(row.id, row);
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoreVerifyToken>;
      }) => {
        const row = verifyTokens.get(where.id)!;
        const updated = { ...row, ...data };
        verifyTokens.set(row.id, updated);
        return { ...updated };
      },
    },
    role: {
      findFirst: async ({ where }: { where: { slug?: string; isSystemRole?: boolean } }) => {
        return (
          [...roles.values()].find(
            (r) =>
              (where.slug === undefined || r.slug === where.slug) &&
              (where.isSystemRole === undefined || r.isSystemRole === where.isSystemRole),
          ) ?? null
        );
      },
    },
    membershipRole: {
      findMany: async ({ where }: { where: { tenantId: string; membershipId: string } }) => {
        return [...membershipRoles.values()]
          .filter((mr) => mr.tenantId === where.tenantId && mr.membershipId === where.membershipId)
          .map((mr) => {
            const role = roles.get(mr.roleId)!;
            return {
              ...mr,
              role: {
                ...role,
                rolePermissions: [...rolePermissions.values()]
                  .filter((rp) => rp.roleId === role.id)
                  .map((rp) => ({
                    ...rp,
                    permission: permissions.get(rp.permissionId)!,
                  })),
              },
            };
          });
      },
    },
    organizationAuditEvent: {
      findMany: async ({ where }: { where: { tenantId: string; eventCategory?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...orgAuditEvents.values()]
          .filter((evt) => evt.tenantId === tid)
          .filter((evt) =>
            !where.eventCategory ? true : evt.eventCategory === where.eventCategory,
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((evt) => ({
            ...evt,
            actorUser: evt.actorUserId ? (users.get(evt.actorUserId) ?? null) : null,
          }));
      },
      create: async ({
        data,
      }: {
        data: Omit<StoreOrgAuditEvent, 'id' | 'createdAt' | 'metadataJson'> & {
          metadataJson?: unknown;
        };
      }) => {
        const row: StoreOrgAuditEvent = {
          id: randomUUID(),
          tenantId: data.tenantId,
          actorUserId: data.actorUserId ?? null,
          targetMembershipId: data.targetMembershipId ?? null,
          targetRoleId: data.targetRoleId ?? null,
          targetInvitationId: data.targetInvitationId ?? null,
          eventCategory: data.eventCategory,
          outcome: data.outcome,
          reasonCode: data.reasonCode,
          correlationId: data.correlationId,
          resource: data.resource ?? null,
          metadataJson: data.metadataJson ?? null,
          createdAt: new Date(),
        };
        orgAuditEvents.set(row.id, row);
        return { ...row };
      },
    },
    site: {
      findMany: async ({ where }: { where: { tenantId: string; id?: { in: string[] } } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...sites.values()]
          .filter((s) => s.tenantId === tid)
          .filter((s) => (!where.id?.in ? true : where.id.in.includes(s.id)))
          .map((s) => ({ ...s }));
      },
      findFirst: async ({ where }: { where: { tenantId: string; id?: string; slug?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        const found = [...sites.values()].find(
          (s) =>
            s.tenantId === tid &&
            (!where.id || s.id === where.id) &&
            (!where.slug || s.slug === where.slug),
        );
        return found ? { ...found } : null;
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreSite> & {
          tenantId: string;
          name: string;
          siteCode: string;
          slug: string;
          siteType: SiteType;
          country: string;
          city: string;
          addressLine1: string;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        if (tid !== data.tenantId) throw new Error('RLS violation');
        const ts = new Date();
        const row: StoreSite = {
          id: randomUUID(),
          tenantId: data.tenantId,
          name: data.name,
          siteCode: data.siteCode,
          slug: data.slug,
          description: data.description ?? null,
          siteType: data.siteType,
          status: data.status ?? 'ACTIVE',
          country: data.country,
          state: data.state ?? null,
          city: data.city,
          postalCode: data.postalCode ?? null,
          addressLine1: data.addressLine1,
          addressLine2: data.addressLine2 ?? null,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          primaryContactName: null,
          primaryContactEmail: null,
          primaryContactPhone: null,
          emergencyContactName: null,
          emergencyContactPhone: null,
          totalAreaSqm: null,
          usableAreaSqm: null,
          totalPowerCapacityKw: null,
          availablePowerCapacityKw: null,
          coolingCapacityKw: null,
          floorLoadCapacityKgPerSqm: null,
          timezone: null,
          locale: null,
          operationalHours: null,
          documentationReference: null,
          internalNotes: null,
          metadataJson: null,
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          suspendedAt: null,
          decommissionedAt: null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        sites.set(row.id, row);
        return { ...row };
      },
    },
    building: {
      findMany: async ({ where }: { where: { tenantId: string; siteId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...buildings.values()]
          .filter((b) => b.tenantId === tid && (!where.siteId || b.siteId === where.siteId))
          .map((b) => ({ ...b }));
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { tenantId: string; id?: string };
        include?: { site?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        const b = [...buildings.values()].find(
          (item) => item.tenantId === tid && (!where.id || item.id === where.id),
        );
        if (!b) return null;
        return { ...b, ...(include?.site ? { site: sites.get(b.siteId)! } : {}) };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreBuilding> & {
          tenantId: string;
          siteId: string;
          name: string;
          buildingCode: string;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const parentSite = sites.get(data.siteId);
        if (!parentSite || parentSite.tenantId !== tid) throw { code: 'P2003' };
        const ts = new Date();
        const row: StoreBuilding = {
          id: randomUUID(),
          tenantId: data.tenantId,
          siteId: data.siteId,
          name: data.name,
          buildingCode: data.buildingCode,
          description: data.description ?? null,
          status: data.status ?? 'ACTIVE',
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        buildings.set(row.id, row);
        return { ...row };
      },
    },
    floor: {
      findMany: async ({ where }: { where: { tenantId: string; buildingId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...floors.values()]
          .filter(
            (f) => f.tenantId === tid && (!where.buildingId || f.buildingId === where.buildingId),
          )
          .map((f) => ({ ...f }));
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { tenantId: string; id?: string };
        include?: { building?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        const fl = [...floors.values()].find(
          (item) => item.tenantId === tid && (!where.id || item.id === where.id),
        );
        if (!fl) return null;
        const b = buildings.get(fl.buildingId)!;
        return {
          ...fl,
          ...(include?.building ? { building: { ...b, site: sites.get(b.siteId)! } } : {}),
        };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreFloor> & {
          tenantId: string;
          buildingId: string;
          name: string;
          floorCode: string;
          floorLevel: number;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const parentBuilding = buildings.get(data.buildingId);
        if (!parentBuilding || parentBuilding.tenantId !== tid) throw { code: 'P2003' };
        const ts = new Date();
        const row: StoreFloor = {
          id: randomUUID(),
          tenantId: data.tenantId,
          buildingId: data.buildingId,
          name: data.name,
          floorCode: data.floorCode,
          floorLevel: Number(data.floorLevel),
          description: data.description ?? null,
          status: data.status ?? 'ACTIVE',
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        floors.set(row.id, row);
        return { ...row };
      },
    },
    room: {
      findMany: async ({
        where,
      }: {
        where: { tenantId: string; floorId?: string; status?: { not?: FacilityEntityStatus } };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...rooms.values()]
          .filter((r) => r.tenantId === tid)
          .filter((r) => (!where.floorId ? true : r.floorId === where.floorId))
          .filter((r) => (!where.status?.not ? true : r.status !== where.status.not))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((r) => ({ ...r }));
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { tenantId: string; id?: string };
        include?: { floor?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        const rm = [...rooms.values()].find(
          (item) => item.tenantId === tid && (!where.id || item.id === where.id),
        );
        if (!rm) return null;
        const fl = floors.get(rm.floorId)!;
        const b = buildings.get(fl.buildingId)!;
        return {
          ...rm,
          ...(include?.floor
            ? { floor: { ...fl, building: { ...b, site: sites.get(b.siteId)! } } }
            : {}),
        };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreRoom> & {
          tenantId: string;
          floorId: string;
          name: string;
          roomCode: string;
          roomType: RoomType;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const parentFloor = floors.get(data.floorId);
        if (!parentFloor || parentFloor.tenantId !== tid) throw { code: 'P2003' };
        const ts = new Date();
        const row: StoreRoom = {
          id: randomUUID(),
          tenantId: data.tenantId,
          floorId: data.floorId,
          name: data.name,
          roomCode: data.roomCode,
          roomType: data.roomType,
          description: data.description ?? null,
          areaSqm: data.areaSqm ?? null,
          status: data.status ?? 'ACTIVE',
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        rooms.set(row.id, row);
        return { ...row };
      },
    },
    facilityRow: {
      findMany: async ({
        where,
      }: {
        where: {
          tenantId: string;
          roomId?: string | { in: string[] };
          status?: { not?: FacilityEntityStatus };
        };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...facilityRows.values()]
          .filter((rw) => rw.tenantId === tid)
          .filter((rw) => {
            if (!where.roomId) return true;
            if (typeof where.roomId === 'string') return rw.roomId === where.roomId;
            return where.roomId.in.includes(rw.roomId);
          })
          .filter((rw) => (!where.status?.not ? true : rw.status !== where.status.not))
          .sort((a, b) => a.rowCode.localeCompare(b.rowCode))
          .map((rw) => ({ ...rw }));
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { tenantId: string; id?: string };
        include?: { room?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        const rw = [...facilityRows.values()].find(
          (item) => item.tenantId === tid && (!where.id || item.id === where.id),
        );
        if (!rw) return null;
        const rm = rooms.get(rw.roomId)!;
        const fl = floors.get(rm.floorId)!;
        const b = buildings.get(fl.buildingId)!;
        return {
          ...rw,
          ...(include?.room
            ? {
                room: {
                  ...rm,
                  floor: { ...fl, building: { ...b, site: sites.get(b.siteId)! } },
                },
              }
            : {}),
        };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreFacilityRow> & {
          tenantId: string;
          roomId: string;
          name: string;
          rowCode: string;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const parentRoom = rooms.get(data.roomId);
        if (!parentRoom || parentRoom.tenantId !== tid) throw { code: 'P2003' };
        const ts = new Date();
        const row: StoreFacilityRow = {
          id: randomUUID(),
          tenantId: data.tenantId,
          roomId: data.roomId,
          name: data.name,
          rowCode: data.rowCode,
          description: data.description ?? null,
          orientation: data.orientation ?? 'UNSPECIFIED',
          status: data.status ?? 'ACTIVE',
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        facilityRows.set(row.id, row);
        return { ...row };
      },
    },
    membershipSiteAssignment: {
      findMany: async ({
        where,
        include,
      }: {
        where: { tenantId: string; membershipId?: string };
        include?: { site?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...membershipSiteAssignments.values()]
          .filter((a) => a.tenantId === tid)
          .filter((a) => (!where.membershipId ? true : a.membershipId === where.membershipId))
          .map((a) => ({
            ...a,
            ...(include?.site ? { site: sites.get(a.siteId)! } : {}),
          }));
      },
      deleteMany: async ({ where }: { where: { tenantId: string; membershipId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        let count = 0;
        for (const [id, item] of membershipSiteAssignments.entries()) {
          if (item.tenantId !== tid) continue;
          if (where.membershipId && item.membershipId !== where.membershipId) continue;
          membershipSiteAssignments.delete(id);
          count++;
        }
        return { count };
      },
      createMany: async ({
        data,
      }: {
        data: Array<{
          tenantId: string;
          membershipId: string;
          siteId: string;
          assignedByUserId: string | null;
        }>;
      }) => {
        const ts = new Date();
        for (const item of data) {
          const tid = requireRlsScope(item.tenantId);
          if (tid !== item.tenantId) throw new Error('RLS violation');
          const row: StoreMembershipSiteAssignment = {
            id: randomUUID(),
            tenantId: item.tenantId,
            membershipId: item.membershipId,
            siteId: item.siteId,
            assignedByUserId: item.assignedByUserId,
            createdAt: ts,
            updatedAt: ts,
          };
          membershipSiteAssignments.set(row.id, row);
        }
        return { count: data.length };
      },
    },
    floorPlan: {
      findMany: async ({
        where,
        include,
      }: {
        where: { tenantId: string; floorId?: string };
        include?: { versions?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...floorPlans.values()]
          .filter((fp) => fp.tenantId === tid && (!where.floorId || fp.floorId === where.floorId))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((fp) => ({
            ...fp,
            ...(include?.versions
              ? {
                  versions: [...floorPlanVersions.values()]
                    .filter((v) => v.floorPlanId === fp.id)
                    .sort((a, b) => b.versionNumber - a.versionNumber),
                }
              : {}),
          }));
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { tenantId: string; id?: string };
        include?: { floor?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        const fp = [...floorPlans.values()].find(
          (item) => item.tenantId === tid && (!where.id || item.id === where.id),
        );
        if (!fp) return null;
        const fl = floors.get(fp.floorId)!;
        const b = buildings.get(fl.buildingId)!;
        return {
          ...fp,
          ...(include?.floor
            ? {
                floor: {
                  ...fl,
                  building: { ...b, site: sites.get(b.siteId)! },
                },
              }
            : {}),
        };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreFloorPlan> & {
          tenantId: string;
          floorId: string;
          name: string;
          widthMeters: number;
          heightMeters: number;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const fl = floors.get(data.floorId);
        if (!fl || fl.tenantId !== tid) throw { code: 'P2003' };
        if (
          [...floorPlans.values()].some(
            (p) =>
              p.floorId === data.floorId &&
              p.name.trim().toLowerCase() === data.name.trim().toLowerCase(),
          )
        ) {
          throw { code: 'P2002' };
        }
        const ts = new Date();
        const row: StoreFloorPlan = {
          id: data.id ?? randomUUID(),
          tenantId: data.tenantId,
          floorId: data.floorId,
          name: data.name,
          description: data.description ?? null,
          status: data.status ?? 'DRAFT',
          measurementUnit: data.measurementUnit ?? 'METERS',
          widthMeters: Number(data.widthMeters),
          heightMeters: Number(data.heightMeters),
          gridSizeMeters: Number(data.gridSizeMeters ?? 1),
          publishedVersionId: null,
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        floorPlans.set(row.id, row);
        return { ...row };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreFloorPlan> }) => {
        const existing = floorPlans.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const updated: StoreFloorPlan = { ...existing, ...data, updatedAt: new Date() };
        floorPlans.set(updated.id, updated);
        return { ...updated };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const existing = floorPlans.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        floorPlans.delete(where.id);
        return { ...existing };
      },
    },
    floorPlanVersion: {
      findMany: async ({
        where,
        include,
      }: {
        where: {
          tenantId: string;
          floorPlanId?: string;
          status?: FloorPlanVersionStatus | { in: FloorPlanVersionStatus[] };
        };
        include?: { elements?: boolean };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...floorPlanVersions.values()]
          .filter((v) => v.tenantId === tid)
          .filter((v) => (!where.floorPlanId ? true : v.floorPlanId === where.floorPlanId))
          .filter((v) => {
            if (!where.status) return true;
            if (typeof where.status === 'string') return v.status === where.status;
            return where.status.in.includes(v.status);
          })
          .sort((a, b) => b.versionNumber - a.versionNumber)
          .map((v) => ({
            ...v,
            ...(include?.elements
              ? {
                  elements: [...floorPlanElements.values()]
                    .filter((el) => el.floorPlanVersionId === v.id)
                    .map((el) => ({ ...el })),
                }
              : {}),
          }));
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { tenantId: string; id?: string; floorPlanId?: string };
        include?: { floorPlan?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        const list = [...floorPlanVersions.values()]
          .filter((v) => v.tenantId === tid)
          .filter((v) => (!where.id ? true : v.id === where.id))
          .filter((v) => (!where.floorPlanId ? true : v.floorPlanId === where.floorPlanId))
          .sort((a, b) => b.versionNumber - a.versionNumber);
        const v = list[0];
        if (!v) return null;
        const fp = floorPlans.get(v.floorPlanId)!;
        const fl = floors.get(fp.floorId)!;
        const b = buildings.get(fl.buildingId)!;
        return {
          ...v,
          ...(include?.floorPlan
            ? {
                floorPlan: {
                  ...fp,
                  floor: { ...fl, building: { ...b, site: sites.get(b.siteId)! } },
                },
              }
            : {}),
        };
      },
      create: async ({
        data,
      }: {
        data: Partial<StoreFloorPlanVersion> & {
          tenantId: string;
          floorPlanId: string;
          versionNumber: number;
        };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const fp = floorPlans.get(data.floorPlanId);
        if (!fp || fp.tenantId !== tid) throw { code: 'P2003' };
        const ts = new Date();
        const row: StoreFloorPlanVersion = {
          id: data.id ?? randomUUID(),
          tenantId: data.tenantId,
          floorPlanId: data.floorPlanId,
          versionNumber: data.versionNumber,
          status: data.status ?? 'DRAFT',
          revision: data.revision ?? 1,
          description: data.description ?? null,
          sourceVersionId: data.sourceVersionId ?? null,
          createdByUserId: data.createdByUserId ?? null,
          updatedByUserId: data.updatedByUserId ?? null,
          publishedByUserId: data.publishedByUserId ?? null,
          createdAt: ts,
          updatedAt: ts,
          publishedAt: data.publishedAt ?? null,
          archivedAt: data.archivedAt ?? null,
        };
        floorPlanVersions.set(row.id, row);
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoreFloorPlanVersion>;
      }) => {
        const existing = floorPlanVersions.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const updated: StoreFloorPlanVersion = { ...existing, ...data, updatedAt: new Date() };
        floorPlanVersions.set(updated.id, updated);
        return { ...updated };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          tenantId: string;
          id?: string;
          floorPlanId?: string;
          status?: FloorPlanVersionStatus;
          revision?: number;
        };
        data: {
          revision?: number | { increment: number };
          status?: FloorPlanVersionStatus;
          archivedAt?: Date | null;
          updatedByUserId?: string | null;
        };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        let count = 0;
        for (const [id, v] of floorPlanVersions.entries()) {
          if (v.tenantId !== tid) continue;
          if (where.id && v.id !== where.id) continue;
          if (where.floorPlanId && v.floorPlanId !== where.floorPlanId) continue;
          if (where.status && v.status !== where.status) continue;
          if (where.revision !== undefined && v.revision !== where.revision) continue;
          const nextRev =
            typeof data.revision === 'object' && 'increment' in data.revision
              ? v.revision + data.revision.increment
              : (data.revision ?? v.revision);
          floorPlanVersions.set(id, {
            ...v,
            revision: nextRev,
            status: data.status ?? v.status,
            archivedAt: data.archivedAt !== undefined ? data.archivedAt : v.archivedAt,
            updatedByUserId:
              data.updatedByUserId !== undefined ? data.updatedByUserId : v.updatedByUserId,
            updatedAt: new Date(),
          });
          count++;
        }
        return { count };
      },
      deleteMany: async ({
        where,
      }: {
        where: { tenantId: string; floorPlanId?: string; status?: FloorPlanVersionStatus };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        let count = 0;
        for (const [id, v] of floorPlanVersions.entries()) {
          if (v.tenantId !== tid) continue;
          if (where.floorPlanId && v.floorPlanId !== where.floorPlanId) continue;
          if (where.status && v.status !== where.status) continue;
          floorPlanVersions.delete(id);
          count++;
        }
        return { count };
      },
    },
    floorPlanElement: {
      count: async ({ where }: { where: { tenantId: string; floorPlanVersionId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...floorPlanElements.values()].filter(
          (el) =>
            el.tenantId === tid &&
            (!where.floorPlanVersionId || el.floorPlanVersionId === where.floorPlanVersionId),
        ).length;
      },
      findMany: async ({
        where,
        include,
      }: {
        where: {
          tenantId: string;
          floorPlanVersionId?: string;
          id?: { in: string[] };
        };
        include?: { room?: unknown; row?: unknown };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...floorPlanElements.values()]
          .filter((el) => el.tenantId === tid)
          .filter((el) =>
            !where.floorPlanVersionId ? true : el.floorPlanVersionId === where.floorPlanVersionId,
          )
          .filter((el) => (!where.id?.in ? true : where.id.in.includes(el.id)))
          .sort((a, b) => a.zIndex - b.zIndex || a.createdAt.getTime() - b.createdAt.getTime())
          .map((el) => ({
            ...el,
            ...(include?.room ? { room: el.roomId ? (rooms.get(el.roomId) ?? null) : null } : {}),
            ...(include?.row
              ? { row: el.rowId ? (facilityRows.get(el.rowId) ?? null) : null }
              : {}),
          }));
      },
      create: async ({
        data,
        include,
      }: {
        data: Partial<StoreFloorPlanElement> & {
          tenantId: string;
          floorPlanVersionId: string;
          elementType: FloorPlanElementType;
          shapeType: FloorPlanShapeType;
          name: string;
          x: number;
          y: number;
          width: number;
          height: number;
        };
        include?: { room?: unknown; row?: unknown };
      }) => {
        const tid = requireRlsScope(data.tenantId);
        const ver = floorPlanVersions.get(data.floorPlanVersionId);
        if (!ver || ver.tenantId !== tid) throw { code: 'P2003' };
        if (ver.status !== 'DRAFT') throw { code: '42501', message: 'row-level security policy' };
        if (
          data.elementType === 'ROOM' &&
          data.roomId &&
          [...floorPlanElements.values()].some(
            (e) =>
              e.floorPlanVersionId === data.floorPlanVersionId &&
              e.elementType === 'ROOM' &&
              e.roomId === data.roomId,
          )
        ) {
          throw { code: 'P2002' };
        }
        if (
          data.elementType === 'ROW_OUTLINE' &&
          data.rowId &&
          [...floorPlanElements.values()].some(
            (e) =>
              e.floorPlanVersionId === data.floorPlanVersionId &&
              e.elementType === 'ROW_OUTLINE' &&
              e.rowId === data.rowId,
          )
        ) {
          throw { code: 'P2002' };
        }
        const ts = new Date();
        const row: StoreFloorPlanElement = {
          id: data.id ?? randomUUID(),
          tenantId: data.tenantId,
          floorPlanVersionId: data.floorPlanVersionId,
          roomId: data.roomId ?? null,
          rowId: data.rowId ?? null,
          elementType: data.elementType,
          shapeType: data.shapeType,
          name: data.name,
          x: Number(data.x),
          y: Number(data.y),
          width: Number(data.width),
          height: Number(data.height),
          rotation: Number(data.rotation ?? 0),
          geometryJson: normalizeJsonValue(data.geometryJson) ?? null,
          layer: data.layer ?? 'FACILITY',
          zIndex: data.zIndex ?? 0,
          isVisible: data.isVisible ?? true,
          isLocked: data.isLocked ?? false,
          metadataJson: normalizeJsonValue(data.metadataJson) ?? null,
          createdAt: ts,
          updatedAt: ts,
        };
        floorPlanElements.set(row.id, row);
        return {
          ...row,
          ...(include?.room ? { room: row.roomId ? (rooms.get(row.roomId) ?? null) : null } : {}),
          ...(include?.row
            ? { row: row.rowId ? (facilityRows.get(row.rowId) ?? null) : null }
            : {}),
        };
      },
      update: async ({
        where,
        data,
        include,
      }: {
        where: { id: string };
        data: Partial<StoreFloorPlanElement>;
        include?: { room?: unknown; row?: unknown };
      }) => {
        const existing = floorPlanElements.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const ver = floorPlanVersions.get(existing.floorPlanVersionId)!;
        if (ver.status !== 'DRAFT') throw { code: '42501', message: 'row-level security policy' };
        const updated: StoreFloorPlanElement = {
          ...existing,
          ...data,
          geometryJson:
            data.geometryJson !== undefined
              ? normalizeJsonValue(data.geometryJson)
              : existing.geometryJson,
          metadataJson:
            data.metadataJson !== undefined
              ? normalizeJsonValue(data.metadataJson)
              : existing.metadataJson,
          updatedAt: new Date(),
        };
        floorPlanElements.set(updated.id, updated);
        return {
          ...updated,
          ...(include?.room
            ? { room: updated.roomId ? (rooms.get(updated.roomId) ?? null) : null }
            : {}),
          ...(include?.row
            ? { row: updated.rowId ? (facilityRows.get(updated.rowId) ?? null) : null }
            : {}),
        };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const existing = floorPlanElements.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const ver = floorPlanVersions.get(existing.floorPlanVersionId)!;
        if (ver.status !== 'DRAFT') throw { code: '42501', message: 'row-level security policy' };
        floorPlanElements.delete(where.id);
        return { ...existing };
      },
      deleteMany: async ({
        where,
      }: {
        where: { tenantId: string; floorPlanVersionId?: string; id?: { in: string[] } };
      }) => {
        const tid = requireRlsScope(where.tenantId);
        let count = 0;
        for (const [id, el] of floorPlanElements.entries()) {
          if (el.tenantId !== tid) continue;
          if (where.floorPlanVersionId && el.floorPlanVersionId !== where.floorPlanVersionId) {
            continue;
          }
          if (where.id?.in && !where.id.in.includes(el.id)) continue;
          floorPlanElements.delete(id);
          count++;
        }
        return { count };
      },
    },
  };

  const client = {
    ...clientCore,
    $transaction: async <T>(cb: (tx: typeof clientCore) => Promise<T>): Promise<T> =>
      cb(clientCore),
  };

  const tenantTxMock = {
    withTenantContext: async <T>(
      context: AuthorizedTenantContext,
      cb: (tx: typeof clientCore) => Promise<T>,
    ): Promise<T> => {
      const prevUserId = currentSqlUserId;
      const prevTenantId = currentSqlTenantId;
      const snapPlans = cloneMap(floorPlans);
      const snapVersions = cloneMap(floorPlanVersions);
      const snapElements = cloneMap(floorPlanElements);
      const snapAudit = cloneMap(orgAuditEvents);
      currentSqlUserId = context.userId;
      currentSqlTenantId = context.tenantId;
      try {
        return await cb(clientCore);
      } catch (err) {
        restoreMap(floorPlans, snapPlans);
        restoreMap(floorPlanVersions, snapVersions);
        restoreMap(floorPlanElements, snapElements);
        restoreMap(orgAuditEvents, snapAudit);
        throw err;
      } finally {
        currentSqlUserId = prevUserId;
        currentSqlTenantId = prevTenantId;
      }
    },
    executeScopedVerificationTransaction: async <T>(
      params: { userId: string; tenantId: string },
      cb: (tx: typeof clientCore) => Promise<T>,
    ): Promise<T> => {
      const prevUserId = currentSqlUserId;
      const prevTenantId = currentSqlTenantId;
      currentSqlUserId = params.userId;
      currentSqlTenantId = params.tenantId;
      try {
        return await cb(clientCore);
      } finally {
        currentSqlUserId = prevUserId;
        currentSqlTenantId = prevTenantId;
      }
    },
  };

  return {
    client,
    tenantTxMock,
    parseCookieList,
    stores: {
      tenants,
      settingsMap,
      users,
      credentials,
      memberships,
      sessions,
      refreshTokens,
      verifyTokens,
      roles,
      membershipRoles,
      orgAuditEvents,
      sites,
      buildings,
      floors,
      rooms,
      facilityRows,
      membershipSiteAssignments,
      floorPlans,
      floorPlanVersions,
      floorPlanElements,
    },
  };
}

describe('Module 05: Interactive Floor Plan Management API (e2e)', () => {
  let app: INestApplication;
  let harness: ReturnType<typeof createFloorPlansInMemoryHarness>;
  let emailDelivery: AuthEmailDeliveryService;
  const auditEvents: SecurityAuditEvent[] = [];

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_SECRET'] = 'test_floor_plans_jwt_secret_key_at_least_32_chars';
    process.env['AUTH_RATE_LIMIT_MAX'] = '300';
    delete process.env['DATABASE_URL'];

    harness = createFloorPlansInMemoryHarness();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(buildAppConfig(validateApiEnv(process.env))))
      .overrideProvider(PrismaService)
      .useValue(harness.client)
      .overrideProvider(TenantTransactionService)
      .useValue(harness.tenantTxMock)
      .overrideProvider(SECURITY_AUDIT_SINK)
      .useValue({
        record: (ev: SecurityAuditEvent) => {
          auditEvents.push(ev);
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    emailDelivery = app.get(AuthEmailDeliveryService);
  });

  beforeEach(() => {
    auditEvents.length = 0;
    emailDelivery.clearOutboxForTesting();
    harness.stores.tenants.clear();
    harness.stores.settingsMap.clear();
    harness.stores.users.clear();
    harness.stores.credentials.clear();
    harness.stores.memberships.clear();
    harness.stores.sessions.clear();
    harness.stores.refreshTokens.clear();
    harness.stores.verifyTokens.clear();
    harness.stores.membershipRoles.clear();
    harness.stores.orgAuditEvents.clear();
    harness.stores.sites.clear();
    harness.stores.buildings.clear();
    harness.stores.floors.clear();
    harness.stores.rooms.clear();
    harness.stores.facilityRows.clear();
    harness.stores.membershipSiteAssignments.clear();
    harness.stores.floorPlans.clear();
    harness.stores.floorPlanVersions.clear();
    harness.stores.floorPlanElements.clear();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  function cookieHeader(cookies: Record<string, string>): string {
    return `dcam_access_token=${cookies['dcam_access_token']}; dcam_csrf_token=${cookies['dcam_csrf_token']}`;
  }

  async function registerAndCreateOrg(email: string, displayName: string, orgName: string) {
    const server = app.getHttpServer() as App;
    const password = 'FloorPlan!StrongPassword99';

    await request(server)
      .post('/api/v1/auth/register')
      .send({ email, password, displayName })
      .expect(201);

    const token = emailDelivery.getOutboxForTesting().find((m) => m.toEmail === email)!.token!;
    await request(server).post('/api/v1/auth/verify-email/confirm').send({ token }).expect(200);

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    let cookies = harness.parseCookieList(loginRes.headers['set-cookie']);

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', cookieHeader(cookies))
      .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
      .send({ name: orgName, organizationType: 'COLOCATION_PROVIDER', activateInSession: true })
      .expect(201);

    cookies = { ...cookies, ...harness.parseCookieList(orgRes.headers['set-cookie']) };
    return {
      userId: loginRes.body.data.user.id as string,
      orgId: orgRes.body.data.organization.id as string,
      ownerMembershipId: orgRes.body.data.organization.ownerMembershipId as string,
      cookies,
    };
  }

  async function createMemberWithRole(
    orgId: string,
    email: string,
    displayName: string,
    roleSlug: string,
  ) {
    const server = app.getHttpServer() as App;
    const password = 'Member!StrongPassword99';

    await request(server)
      .post('/api/v1/auth/register')
      .send({ email, password, displayName })
      .expect(201);
    const token = emailDelivery.getOutboxForTesting().find((m) => m.toEmail === email)!.token!;
    await request(server).post('/api/v1/auth/verify-email/confirm').send({ token }).expect(200);

    const user = [...harness.stores.users.values()].find((u) => u.email === email)!;
    const membershipId = randomUUID();
    const role = [...harness.stores.roles.values()].find((r) => r.slug === roleSlug)!;
    const now = new Date();
    harness.stores.memberships.set(membershipId, {
      id: membershipId,
      tenantId: orgId,
      userId: user.id,
      status: 'ACTIVE',
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    harness.stores.membershipRoles.set(randomUUID(), {
      id: randomUUID(),
      tenantId: orgId,
      membershipId,
      roleId: role.id,
      assignedByUserId: null,
      createdAt: now,
      updatedAt: now,
    });

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    let cookies = harness.parseCookieList(loginRes.headers['set-cookie']);

    const switchRes = await request(server)
      .post('/api/v1/auth/tenant/switch')
      .set('Cookie', cookieHeader(cookies))
      .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
      .send({ tenantId: orgId })
      .expect(200);
    cookies = { ...cookies, ...harness.parseCookieList(switchRes.headers['set-cookie']) };

    return { userId: user.id, membershipId, cookies };
  }

  it('executes full spatial lifecycle: create plan, link real rooms & rows, validate geometry, handle concurrency, publish immutably, restore, export SVG, and delete unpublished', async () => {
    const server = app.getHttpServer() as App;
    const owner = await registerAndCreateOrg('owner@dcam.io', 'DC Owner', 'Equinix Core');

    // Provision Site -> Building -> Floor -> Rooms (2) -> Row
    const siteRes = await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Ashburn One',
        siteCode: 'IAD-1',
        siteType: 'COLOCATION_DATA_CENTER',
        country: 'US',
        city: 'Ashburn',
        addressLine1: '100 Data Way',
      })
      .expect(201);
    const siteId = siteRes.body.data.id as string;

    const bldgRes = await request(server)
      .post(`/api/v1/sites/${siteId}/buildings`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Hall A', buildingCode: 'BLDG-A' })
      .expect(201);
    const floorRes = await request(server)
      .post(`/api/v1/buildings/${bldgRes.body.data.id}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Ground Floor', floorCode: 'FL-0', floorLevel: 0 })
      .expect(201);
    const floorId = floorRes.body.data.id as string;

    const room1 = await request(server)
      .post(`/api/v1/floors/${floorId}/rooms`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Data Hall 1', roomCode: 'DH-1', roomType: 'DATA_HALL', areaSqm: '400.00' })
      .expect(201);
    const room1Id = room1.body.data.id as string;

    const room2 = await request(server)
      .post(`/api/v1/floors/${floorId}/rooms`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Power Room <Main>',
        roomCode: 'PWR-1',
        roomType: 'ELECTRICAL_ROOM',
        areaSqm: '120.00',
      })
      .expect(201);
    const room2Id = room2.body.data.id as string;

    const row1 = await request(server)
      .post(`/api/v1/rooms/${room1Id}/rows`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Row A', rowCode: 'ROW-A', orientation: 'COLD_AISLE_CONTAINMENT' })
      .expect(201);
    const row1Id = row1.body.data.id as string;

    // 1. Create Floor Plan
    const planRes = await request(server)
      .post(`/api/v1/floors/${floorId}/floor-plans`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Ground Master Layout',
        widthMeters: 40,
        heightMeters: 30,
        gridSizeMeters: 1,
      })
      .expect(201);
    const planId = planRes.body.data.id as string;
    const v1Id = planRes.body.data.latestDraftVersionId as string;
    expect(planRes.body.data.backgroundStorageConfigured).toBe(false);

    // Facility context lists real existing rooms and rows
    const ctxRes = await request(server)
      .get(`/api/v1/floor-plans/${planId}/facility-context`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(ctxRes.body.data.rooms).toHaveLength(2);

    // 2. Reject invalid geometry (room without roomId, out-of-bounds, overlapping rooms)
    await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 1,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Unlinked Room',
          x: 1,
          y: 1,
          width: 10,
          height: 10,
        },
      })
      .expect(400);

    // Place Room 1
    const elRoom1 = await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 1,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Data Hall 1',
          roomId: room1Id,
          x: 2,
          y: 2,
          width: 20,
          height: 15,
        },
      })
      .expect(201);
    expect(elRoom1.body.data.revision).toBe(2);

    // Overlap Room 2 with Room 1 -> rejected with 400 and revision rolls back to 2
    await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 2,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Power Room <Main>',
          roomId: room2Id,
          x: 15,
          y: 10,
          width: 8,
          height: 8,
        },
      })
      .expect(400);

    // 3. Bulk save valid physical layout: adjacent Room 2, Row A, Wall, Door linked to Wall, Window, Column, Aisle, Restricted Zone, Utility Zone, Annotation
    const wallId = randomUUID();
    const bulkRes = await request(server)
      .patch(`/api/v1/floor-plan-versions/${v1Id}/elements/bulk`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 2,
        upserts: [
          {
            elementType: 'ROOM',
            shapeType: 'RECTANGLE',
            name: 'Power Room <Main>',
            roomId: room2Id,
            x: 22, // touches Room 1 at x=22 without overlapping!
            y: 2,
            width: 10,
            height: 12,
          },
          {
            elementType: 'ROW_OUTLINE',
            shapeType: 'RECTANGLE',
            name: 'Row A',
            rowId: row1Id,
            x: 4,
            y: 4,
            width: 10,
            height: 1.5,
          },
          {
            id: wallId,
            elementType: 'WALL',
            shapeType: 'LINE',
            name: 'South Corridor Wall',
            x: 2,
            y: 16.9,
            width: 20,
            height: 0.2,
            rotation: 0,
            geometryJson: { kind: 'LINE', x1: 2, y1: 17, x2: 22, y2: 17, thickness: 0.2 },
          },
          {
            elementType: 'DOOR',
            shapeType: 'RECTANGLE',
            name: 'Hall Entry Door',
            x: 10,
            y: 16.8,
            width: 1.2,
            height: 0.4,
            metadataJson: { linkedWallId: wallId, swingDirection: 'LEFT_IN' },
          },
          {
            elementType: 'WINDOW',
            shapeType: 'RECTANGLE',
            name: 'Corridor Window',
            x: 15,
            y: 16.85,
            width: 2.0,
            height: 0.3,
            metadataJson: { linkedWallId: wallId },
          },
          {
            elementType: 'COLUMN',
            shapeType: 'RECTANGLE',
            name: 'Column C1',
            x: 19,
            y: 10,
            width: 0.6,
            height: 0.6,
            metadataJson: { columnShape: 'CIRCLE' },
          },
          {
            elementType: 'AISLE',
            shapeType: 'RECTANGLE',
            name: 'Cold Aisle A',
            roomId: room1Id,
            x: 4,
            y: 6,
            width: 10,
            height: 1.8,
            metadataJson: { aisleType: 'COLD' },
          },
          {
            elementType: 'RESTRICTED_ZONE',
            shapeType: 'RECTANGLE',
            name: 'HV Cage',
            x: 23,
            y: 4,
            width: 4,
            height: 4,
            metadataJson: { zoneStatus: 'RESTRICTED' },
          },
          {
            elementType: 'UTILITY_ZONE',
            shapeType: 'RECTANGLE',
            name: 'UPS Zone',
            x: 23,
            y: 9,
            width: 4,
            height: 4,
            metadataJson: { utilityType: 'UPS' },
          },
          {
            elementType: 'ANNOTATION',
            shapeType: 'POINT',
            name: 'Main Staging Corridor',
            x: 12,
            y: 20,
            width: 0,
            height: 0,
            geometryJson: { kind: 'POINT', x: 12, y: 20 },
            isVisible: true,
          },
          {
            elementType: 'ANNOTATION',
            shapeType: 'POINT',
            name: 'Hidden Internal Note',
            x: 15,
            y: 22,
            width: 0,
            height: 0,
            geometryJson: { kind: 'POINT', x: 15, y: 22 },
            isVisible: false,
          },
        ],
      })
      .expect(200);

    expect(bulkRes.body.data.revision).toBe(3);
    expect(bulkRes.body.data.elements).toHaveLength(12);
    expect(bulkRes.body.data.validation.valid).toBe(true);

    // 4. Stale concurrent edit fails with 409 CONFLICT
    await request(server)
      .patch(`/api/v1/floor-plan-versions/${v1Id}/elements/bulk`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 2,
        upserts: [],
      })
      .expect(409);

    // 5. Publish v1
    const pubRes = await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/publish`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ expectedRevision: 3, description: 'Initial release' })
      .expect(200);
    expect(pubRes.body.data.version.status).toBe('PUBLISHED');
    expect(pubRes.body.data.floorPlan.publishedVersionId).toBe(v1Id);

    // Mutating published version is rejected (409)
    await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 4,
        element: {
          elementType: 'COLUMN',
          shapeType: 'RECTANGLE',
          name: 'Illegal Column',
          x: 35,
          y: 25,
          width: 0.6,
          height: 0.6,
        },
      })
      .expect(409);

    // Deleting a published floor plan is rejected (409)
    await request(server)
      .delete(`/api/v1/floor-plans/${planId}`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .expect(409);

    // 6. Export SVG (sanitized labels, omits hidden elements, preserves physical coordinates)
    const exportRes = await request(server)
      .get(`/api/v1/floor-plan-versions/${v1Id}/export/svg`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(exportRes.body.data.mimeType).toBe('image/svg+xml');
    expect(exportRes.body.data.svg).toContain('viewBox="0 0 40 30"');
    expect(exportRes.body.data.svg).toContain('PWR-1 · Power Room &lt;Main&gt;');
    expect(exportRes.body.data.svg).not.toContain('Hidden Internal Note');
    expect(exportRes.body.data.svg).not.toContain('owner@dcam.io');

    // 7. Create Draft v2 from published v1, remove Room 1 visual element, verify DB Room 1 still exists!
    const v2Res = await request(server)
      .post(`/api/v1/floor-plans/${planId}/versions`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ sourceVersionId: v1Id, copyElements: true })
      .expect(201);
    const v2Id = v2Res.body.data.version.id as string;
    expect(v2Res.body.data.version.versionNumber).toBe(2);
    expect(v2Res.body.data.elements).toHaveLength(12);

    const v2Room1El = (
      v2Res.body.data.elements as Array<{ id: string; roomId: string | null }>
    ).find((e) => e.roomId === room1Id)!;
    await request(server)
      .delete(`/api/v1/floor-plan-versions/${v2Id}/elements/${v2Room1El.id}?expectedRevision=1`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .expect(200);

    // Physical Room & Row records remain untouched in Facility Management
    await request(server)
      .get(`/api/v1/rooms/${room1Id}`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    await request(server)
      .get(`/api/v1/rows/${row1Id}`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);

    // 8. Restore v1 as v3 draft
    const v3Res = await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/restore-draft`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ description: 'Rollback to v1' })
      .expect(201);
    expect(v3Res.body.data.version.versionNumber).toBe(3);
    expect(v3Res.body.data.elements).toHaveLength(12);

    // 9. Create a second unpublished draft floor plan and delete it cleanly while preserving audit history
    const draftPlanRes = await request(server)
      .post(`/api/v1/floors/${floorId}/floor-plans`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Scratch Draft Plan', widthMeters: 20, heightMeters: 20 })
      .expect(201);
    const draftPlanId = draftPlanRes.body.data.id as string;

    await request(server)
      .delete(`/api/v1/floor-plans/${draftPlanId}`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .expect(200);

    await request(server)
      .get(`/api/v1/floor-plans/${draftPlanId}`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(404);

    // Audit trail contains deletion & lifecycle events
    const deleteAudit = [...harness.stores.orgAuditEvents.values()].find(
      (evt) => evt.eventCategory === 'FLOOR_PLAN_DELETED',
    );
    expect(deleteAudit).toBeDefined();
    expect(deleteAudit?.resource).toBe(`floor_plans:${draftPlanId}`);
  }, 30_000);

  it('enforces RBAC permissions, site-assignment scope, and cross-tenant isolation on all floor plan endpoints', async () => {
    const server = app.getHttpServer() as App;
    const ownerA = await registerAndCreateOrg('own-a@dcam.io', 'Owner A', 'Alpha Org');
    const ownerB = await registerAndCreateOrg('own-b@dcam.io', 'Owner B', 'Beta Org');

    const createSiteFloor = async (cookies: Record<string, string>, code: string) => {
      const s = await request(server)
        .post('/api/v1/sites')
        .set('Cookie', cookieHeader(cookies))
        .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
        .send({
          name: `Site ${code}`,
          siteCode: code,
          siteType: 'COLOCATION_DATA_CENTER',
          country: 'US',
          city: 'Dallas',
          addressLine1: '100 Main',
        })
        .expect(201);
      const b = await request(server)
        .post(`/api/v1/sites/${s.body.data.id}/buildings`)
        .set('Cookie', cookieHeader(cookies))
        .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
        .send({ name: `Bldg ${code}`, buildingCode: `B-${code}` })
        .expect(201);
      const f = await request(server)
        .post(`/api/v1/buildings/${b.body.data.id}/floors`)
        .set('Cookie', cookieHeader(cookies))
        .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
        .send({ name: `Floor ${code}`, floorCode: `F-${code}`, floorLevel: 0 })
        .expect(201);
      const rm = await request(server)
        .post(`/api/v1/floors/${f.body.data.id}/rooms`)
        .set('Cookie', cookieHeader(cookies))
        .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
        .send({ name: `Room ${code}`, roomCode: `RM-${code}`, roomType: 'DATA_HALL' })
        .expect(201);
      return {
        siteId: s.body.data.id as string,
        floorId: f.body.data.id as string,
        roomId: rm.body.data.id as string,
      };
    };

    const site1 = await createSiteFloor(ownerA.cookies, 'S1');
    const site2 = await createSiteFloor(ownerA.cookies, 'S2');
    const tenantB = await createSiteFloor(ownerB.cookies, 'TB');

    const fp1 = await request(server)
      .post(`/api/v1/floors/${site1.floorId}/floor-plans`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Site 1 Plan', widthMeters: 30, heightMeters: 20 })
      .expect(201);
    const fp1Id = fp1.body.data.id as string;
    const fp1VerId = fp1.body.data.latestDraftVersionId as string;

    const fp2 = await request(server)
      .post(`/api/v1/floors/${site2.floorId}/floor-plans`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Site 2 Plan', widthMeters: 30, heightMeters: 20 })
      .expect(201);
    const fp2Id = fp2.body.data.id as string;

    // Read-only user in Org A can read & validate, but CANNOT create/edit/publish/delete/export
    const reader = await createMemberWithRole(
      ownerA.orgId,
      'reader@dcam.io',
      'Read Only',
      SYSTEM_ROLE_SLUGS.READ_ONLY_USER,
    );

    await request(server)
      .get(`/api/v1/floor-plans/${fp1Id}`)
      .set('Cookie', cookieHeader(reader.cookies))
      .expect(200);
    await request(server)
      .post(`/api/v1/floor-plan-versions/${fp1VerId}/validate`)
      .set('Cookie', cookieHeader(reader.cookies))
      .set('X-CSRF-Token', reader.cookies['dcam_csrf_token']!)
      .send({})
      .expect(200);

    await request(server)
      .post(`/api/v1/floors/${site1.floorId}/floor-plans`)
      .set('Cookie', cookieHeader(reader.cookies))
      .set('X-CSRF-Token', reader.cookies['dcam_csrf_token']!)
      .send({ name: 'Unauthorized Plan', widthMeters: 20, heightMeters: 20 })
      .expect(403);
    await request(server)
      .post(`/api/v1/floor-plan-versions/${fp1VerId}/elements`)
      .set('Cookie', cookieHeader(reader.cookies))
      .set('X-CSRF-Token', reader.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 1,
        element: {
          elementType: 'COLUMN',
          shapeType: 'RECTANGLE',
          name: 'C',
          x: 2,
          y: 2,
          width: 0.6,
          height: 0.6,
        },
      })
      .expect(403);
    await request(server)
      .post(`/api/v1/floor-plan-versions/${fp1VerId}/publish`)
      .set('Cookie', cookieHeader(reader.cookies))
      .set('X-CSRF-Token', reader.cookies['dcam_csrf_token']!)
      .send({ expectedRevision: 1 })
      .expect(403);
    await request(server)
      .get(`/api/v1/floor-plan-versions/${fp1VerId}/export/svg`)
      .set('Cookie', cookieHeader(reader.cookies))
      .expect(403);

    // Site-scoped Facility Admin restricted strictly to Site 1 cannot read/edit Site 2 floor plans (403)
    const siteAdmin = await createMemberWithRole(
      ownerA.orgId,
      'fac-site1@dcam.io',
      'Site 1 Admin',
      SYSTEM_ROLE_SLUGS.FACILITY_ADMIN,
    );
    await request(server)
      .put(`/api/v1/sites/memberships/${siteAdmin.membershipId}/assignments`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ siteIds: [site1.siteId] })
      .expect(200);

    await request(server)
      .get(`/api/v1/floor-plans/${fp1Id}`)
      .set('Cookie', cookieHeader(siteAdmin.cookies))
      .expect(200);
    await request(server)
      .get(`/api/v1/floor-plans/${fp2Id}`)
      .set('Cookie', cookieHeader(siteAdmin.cookies))
      .expect(403);

    // Cross-tenant access & cross-tenant room linking rejected
    await request(server)
      .get(`/api/v1/floor-plans/${fp1Id}`)
      .set('Cookie', cookieHeader(ownerB.cookies))
      .expect(404);

    await request(server)
      .post(`/api/v1/floor-plan-versions/${fp1VerId}/elements`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 1,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Cross Tenant Room',
          roomId: tenantB.roomId,
          x: 2,
          y: 2,
          width: 8,
          height: 8,
        },
      })
      .expect(400);

    // Wrong-floor room linking inside same tenant rejected
    await request(server)
      .post(`/api/v1/floor-plan-versions/${fp1VerId}/elements`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 1,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Wrong Floor Room',
          roomId: site2.roomId,
          x: 2,
          y: 2,
          width: 8,
          height: 8,
        },
      })
      .expect(400);
  }, 30_000);
});
