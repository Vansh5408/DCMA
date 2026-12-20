import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  DCAM_PERMISSION_CATALOG,
  type FacilityEntityStatus,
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

function deterministicUuid(prefix: string, seed: string): string {
  const hex = createHash('sha256').update(`${prefix}:${seed}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function createFacilitiesInMemoryHarness() {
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

  let currentSqlUserId: string | null = null;
  let currentSqlTenantId: string | null = null;

  const now = new Date();
  const permByKey = new Map<string, StorePermission>();
  for (const entry of DCAM_PERMISSION_CATALOG) {
    const p: StorePermission = {
      id: deterministicUuid('fac-perm', entry.key),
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
      id: deterministicUuid('fac-role', template.slug),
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
        id: deterministicUuid('fac-rp', `${template.slug}:${pk}`),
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
    if (!currentSqlUserId || !currentSqlTenantId) {
      return '__RLS_DENIED__';
    }
    if (tenantId && tenantId !== currentSqlTenantId) {
      return '__RLS_DENIED__';
    }
    return currentSqlTenantId;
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
          organizationType,
          legalName,
          organizationCode,
          logoUrl,
          description,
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
          string | null,
          string | null,
          string,
          string,
          string,
          string,
        ];

        const ts = new Date();
        const tenantRow: StoreTenant = {
          id: tenantId,
          name,
          slug,
          legalName,
          organizationCode,
          organizationType,
          logoUrl,
          description,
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
        };
        tenants.set(tenantRow.id, tenantRow);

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
      findMany: async ({
        where,
      }: {
        where?: { tenantId?: string; userId?: string };
      } = {}) => {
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
        const found = [...sites.values()].find((s) => {
          if (s.tenantId !== tid) return false;
          if (where.id && s.id !== where.id) return false;
          if (where.slug && s.slug !== where.slug) return false;
          return true;
        });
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
        if (tid !== data.tenantId) {
          throw new Error('RLS violation on site create');
        }
        if (
          [...sites.values()].some(
            (s) => s.tenantId === tid && s.slug.toLowerCase() === data.slug.toLowerCase(),
          )
        ) {
          throw { code: 'P2002', meta: { target: ['slug'] } };
        }
        if (
          [...sites.values()].some(
            (s) => s.tenantId === tid && s.siteCode.toUpperCase() === data.siteCode.toUpperCase(),
          )
        ) {
          throw { code: 'P2002', meta: { target: ['site_code'] } };
        }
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
          primaryContactName: data.primaryContactName ?? null,
          primaryContactEmail: data.primaryContactEmail ?? null,
          primaryContactPhone: data.primaryContactPhone ?? null,
          emergencyContactName: data.emergencyContactName ?? null,
          emergencyContactPhone: data.emergencyContactPhone ?? null,
          totalAreaSqm: data.totalAreaSqm ?? null,
          usableAreaSqm: data.usableAreaSqm ?? null,
          totalPowerCapacityKw: data.totalPowerCapacityKw ?? null,
          availablePowerCapacityKw: data.availablePowerCapacityKw ?? null,
          coolingCapacityKw: data.coolingCapacityKw ?? null,
          floorLoadCapacityKgPerSqm: data.floorLoadCapacityKgPerSqm ?? null,
          timezone: data.timezone ?? null,
          locale: data.locale ?? null,
          operationalHours: data.operationalHours ?? null,
          documentationReference: data.documentationReference ?? null,
          internalNotes: data.internalNotes ?? null,
          metadataJson: data.metadataJson ?? null,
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
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreSite> }) => {
        const existing = sites.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) {
          throw new Error('RLS violation on site update');
        }
        const updated: StoreSite = { ...existing, ...data, updatedAt: new Date() };
        sites.set(updated.id, updated);
        return { ...updated };
      },
    },
    building: {
      findMany: async ({ where }: { where: { tenantId: string; siteId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...buildings.values()]
          .filter((b) => b.tenantId === tid)
          .filter((b) => (!where.siteId ? true : b.siteId === where.siteId))
          .sort((a, b) => a.name.localeCompare(b.name))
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
        return {
          ...b,
          ...(include?.site ? { site: sites.get(b.siteId)! } : {}),
        };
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
        if (!parentSite || parentSite.tenantId !== tid) {
          throw { code: 'P2003' };
        }
        if (
          [...buildings.values()].some(
            (b) =>
              b.tenantId === tid &&
              b.siteId === data.siteId &&
              b.buildingCode.toUpperCase() === data.buildingCode.toUpperCase(),
          )
        ) {
          throw { code: 'P2002', meta: { target: ['site_id', 'building_code'] } };
        }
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
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreBuilding> }) => {
        const existing = buildings.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const updated: StoreBuilding = { ...existing, ...data, updatedAt: new Date() };
        buildings.set(updated.id, updated);
        return { ...updated };
      },
    },
    floor: {
      findMany: async ({ where }: { where: { tenantId: string; buildingId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...floors.values()]
          .filter((f) => f.tenantId === tid)
          .filter((f) => (!where.buildingId ? true : f.buildingId === where.buildingId))
          .sort((a, b) => a.floorLevel - b.floorLevel || a.floorCode.localeCompare(b.floorCode))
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
          ...(include?.building
            ? {
                building: {
                  ...b,
                  site: sites.get(b.siteId)!,
                },
              }
            : {}),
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
        if (!parentBuilding || parentBuilding.tenantId !== tid) {
          throw { code: 'P2003' };
        }
        const levelNum = Number(data.floorLevel);
        if (
          [...floors.values()].some(
            (f) =>
              f.buildingId === data.buildingId &&
              (f.floorCode.toUpperCase() === data.floorCode.toUpperCase() ||
                f.floorLevel === levelNum),
          )
        ) {
          throw { code: 'P2002' };
        }
        const ts = new Date();
        const row: StoreFloor = {
          id: randomUUID(),
          tenantId: data.tenantId,
          buildingId: data.buildingId,
          name: data.name,
          floorCode: data.floorCode,
          floorLevel: levelNum,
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
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreFloor> }) => {
        const existing = floors.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const updated: StoreFloor = {
          ...existing,
          ...data,
          floorLevel: data.floorLevel !== undefined ? Number(data.floorLevel) : existing.floorLevel,
          updatedAt: new Date(),
        };
        floors.set(updated.id, updated);
        return { ...updated };
      },
    },
    room: {
      findMany: async ({ where }: { where: { tenantId: string; floorId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...rooms.values()]
          .filter((r) => r.tenantId === tid)
          .filter((r) => (!where.floorId ? true : r.floorId === where.floorId))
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
            ? {
                floor: {
                  ...fl,
                  building: {
                    ...b,
                    site: sites.get(b.siteId)!,
                  },
                },
              }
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
        if (!parentFloor || parentFloor.tenantId !== tid) {
          throw { code: 'P2003' };
        }
        if (
          [...rooms.values()].some(
            (r) =>
              r.floorId === data.floorId &&
              r.roomCode.toUpperCase() === data.roomCode.toUpperCase(),
          )
        ) {
          throw { code: 'P2002' };
        }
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
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreRoom> }) => {
        const existing = rooms.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const updated: StoreRoom = { ...existing, ...data, updatedAt: new Date() };
        rooms.set(updated.id, updated);
        return { ...updated };
      },
    },
    facilityRow: {
      findMany: async ({ where }: { where: { tenantId: string; roomId?: string } }) => {
        const tid = requireRlsScope(where.tenantId);
        return [...facilityRows.values()]
          .filter((rw) => rw.tenantId === tid)
          .filter((rw) => (!where.roomId ? true : rw.roomId === where.roomId))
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
                  floor: {
                    ...fl,
                    building: {
                      ...b,
                      site: sites.get(b.siteId)!,
                    },
                  },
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
        if (!parentRoom || parentRoom.tenantId !== tid) {
          throw { code: 'P2003' };
        }
        if (
          [...facilityRows.values()].some(
            (rw) =>
              rw.roomId === data.roomId && rw.rowCode.toUpperCase() === data.rowCode.toUpperCase(),
          )
        ) {
          throw { code: 'P2002' };
        }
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
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoreFacilityRow>;
      }) => {
        const existing = facilityRows.get(where.id)!;
        const tid = requireRlsScope(existing.tenantId);
        if (tid !== existing.tenantId) throw new Error('RLS violation');
        const updated: StoreFacilityRow = { ...existing, ...data, updatedAt: new Date() };
        facilityRows.set(updated.id, updated);
        return { ...updated };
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
      currentSqlUserId = context.userId;
      currentSqlTenantId = context.tenantId;
      try {
        return await cb(clientCore);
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
    },
  };
}

describe('Module 04: Data Center Site & Facility Management API (e2e)', () => {
  let app: INestApplication;
  let harness: ReturnType<typeof createFacilitiesInMemoryHarness>;
  let emailDelivery: AuthEmailDeliveryService;
  const auditEvents: SecurityAuditEvent[] = [];

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_SECRET'] = 'test_facilities_jwt_secret_key_at_least_32_chars';
    process.env['AUTH_RATE_LIMIT_MAX'] = '300';
    delete process.env['DATABASE_URL'];

    harness = createFacilitiesInMemoryHarness();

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
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  function cookieHeader(cookies: Record<string, string>): string {
    return `dcam_access_token=${cookies['dcam_access_token']}; dcam_csrf_token=${cookies['dcam_csrf_token']}`;
  }

  async function registerAndCreateOrg(email: string, displayName: string, orgName: string) {
    const server = app.getHttpServer() as App;
    const password = 'Facility!StrongPassword99';

    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({ email, password, displayName })
      .expect(201);

    const userId = reg.body.data.user.id as string;
    const msg = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((m) => m.kind === 'email_verification' && m.userId === userId);
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: msg!.token })
      .expect(200);

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    let cookies = harness.parseCookieList(loginRes.headers['set-cookie']);

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', cookieHeader(cookies))
      .set('x-csrf-token', cookies['dcam_csrf_token']!)
      .send({
        name: orgName,
        organizationType: 'COLOCATION_PROVIDER',
        timezone: 'America/New_York',
      })
      .expect(201);

    cookies = {
      ...cookies,
      ...harness.parseCookieList(orgRes.headers['set-cookie']),
    };

    const org = orgRes.body.data.organization as { id: string; ownerMembershipId: string };
    return {
      userId,
      orgId: org.id,
      membershipId: org.ownerMembershipId,
      cookies,
    };
  }

  async function addVerifiedTenantMember(
    orgId: string,
    email: string,
    displayName: string,
    roleSlug: string,
  ) {
    const server = app.getHttpServer() as App;
    const password = 'Facility!StrongPassword99';

    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({ email, password, displayName })
      .expect(201);

    const userId = reg.body.data.user.id as string;
    const msg = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((m) => m.kind === 'email_verification' && m.userId === userId);
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: msg!.token })
      .expect(200);

    const membershipId = randomUUID();
    const ts = new Date();
    harness.stores.memberships.set(membershipId, {
      id: membershipId,
      tenantId: orgId,
      userId,
      status: 'ACTIVE',
      joinedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    });
    const role = [...harness.stores.roles.values()].find((r) => r.slug === roleSlug)!;
    const mrId = randomUUID();
    harness.stores.membershipRoles.set(mrId, {
      id: mrId,
      tenantId: orgId,
      membershipId,
      roleId: role.id,
      assignedByUserId: null,
      createdAt: ts,
      updatedAt: ts,
    });

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    let cookies = harness.parseCookieList(loginRes.headers['set-cookie']);

    const sw = await request(server)
      .post(`/api/v1/organizations/${orgId}/switch`)
      .set('Cookie', cookieHeader(cookies))
      .set('x-csrf-token', cookies['dcam_csrf_token']!)
      .expect(200);

    cookies = { ...cookies, ...harness.parseCookieList(sw.headers['set-cookie']) };
    return { userId, membershipId, cookies };
  }

  it('creates complete 5-level facility hierarchy, enforces floor sorting, decimals, and search filters', async () => {
    const server = app.getHttpServer() as App;
    await request(server).get('/api/v1/sites').expect(401);

    const owner = await registerAndCreateOrg('owner.dc@dcam.io', 'Owner DC', 'Equinix East');

    // Slug availability check
    const slugOk = await request(server)
      .get('/api/v1/sites/slug-availability?slug=ashburn-campus-1')
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(slugOk.body.data.available).toBe(true);

    // Reject usableArea > totalArea and unpaired coordinates
    await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Invalid Area Site',
        siteCode: 'BAD-01',
        siteType: 'COLOCATION_DATA_CENTER',
        country: 'US',
        city: 'Ashburn',
        addressLine1: '100 Loudoun Pkwy',
        totalAreaSqm: '1000',
        usableAreaSqm: '1500',
      })
      .expect(400);

    await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Partial Geo Site',
        siteCode: 'BAD-02',
        siteType: 'COLOCATION_DATA_CENTER',
        country: 'US',
        city: 'Ashburn',
        addressLine1: '100 Loudoun Pkwy',
        latitude: '39.043757',
      })
      .expect(400);

    // Valid site creation inherits America/New_York default when site timezone is omitted
    const createSiteRes = await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Ashburn Campus One',
        siteCode: 'iad-01',
        slug: 'ashburn-campus-1',
        siteType: 'COLOCATION_DATA_CENTER',
        status: 'ACTIVE',
        country: 'United States',
        state: 'VA',
        city: 'Ashburn',
        addressLine1: '21715 Filigree Court',
        latitude: '39.016500',
        longitude: '-77.459000',
        primaryContactName: 'NOC Ashburn Lead',
        primaryContactEmail: 'noc-iad1@dcam.io',
        primaryContactPhone: '+1-703-555-0190',
        emergencyContactName: '24x7 Security Desk',
        emergencyContactPhone: '+1-703-555-0911',
        totalAreaSqm: '25000.00',
        usableAreaSqm: '18500.50',
        totalPowerCapacityKw: '40000.00',
        availablePowerCapacityKw: '12500.25',
        coolingCapacityKw: '38000.00',
        floorLoadCapacityKgPerSqm: '1450.00',
      })
      .expect(201);

    const site = createSiteRes.body.data;
    expect(site.siteCode).toBe('IAD-01');
    expect(site.effectiveTimezone).toBe('America/New_York');
    expect(site.usableAreaSqm).toBe('18500.50');
    expect(site.availablePowerCapacityKw).toBe('12500.25');
    expect(site.contactsVisible).toBe(true);
    expect(site.primaryContactEmail).toBe('noc-iad1@dcam.io');

    // Duplicate slug/code rejected cleanly
    const slugTaken = await request(server)
      .get('/api/v1/sites/slug-availability?slug=ashburn-campus-1')
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(slugTaken.body.data.available).toBe(false);

    // Building creation & duplicate code rejection
    const bldgRes = await request(server)
      .post(`/api/v1/sites/${site.id}/buildings`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Building Alpha', buildingCode: 'bldg-a', status: 'ACTIVE' })
      .expect(201);
    const bldgId = bldgRes.body.data.id as string;
    expect(bldgRes.body.data.buildingCode).toBe('BLDG-A');

    await request(server)
      .post(`/api/v1/sites/${site.id}/buildings`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Dup Building', buildingCode: 'BLDG-A' })
      .expect(409);

    // Floors: create out-of-order including basement (-1), mezzanine (1.5), ground (0), level 4
    await request(server)
      .post(`/api/v1/buildings/${bldgId}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Level 4 Cloud Pod', floorCode: 'FL-04', floorLevel: 4 })
      .expect(201);

    await request(server)
      .post(`/api/v1/buildings/${bldgId}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Mechanical Basement', floorCode: 'FL-B1', floorLevel: -1 })
      .expect(201);

    await request(server)
      .post(`/api/v1/buildings/${bldgId}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Gallery Mezzanine', floorCode: 'FL-1M', floorLevel: 1.5 })
      .expect(201);

    const fl0 = await request(server)
      .post(`/api/v1/buildings/${bldgId}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Ground Concourse', floorCode: 'FL-00', floorLevel: 0 })
      .expect(201);
    const groundFloorId = fl0.body.data.id as string;

    // Duplicate floor level rejected
    await request(server)
      .post(`/api/v1/buildings/${bldgId}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({ name: 'Another Mezzanine', floorCode: 'FL-1X', floorLevel: 1.5 })
      .expect(409);

    const floorsList = await request(server)
      .get(`/api/v1/buildings/${bldgId}/floors`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(floorsList.body.data.items.map((f: { floorLevel: number }) => f.floorLevel)).toEqual([
      -1, 0, 1.5, 4,
    ]);

    // Room & Row creation
    const roomRes = await request(server)
      .post(`/api/v1/floors/${groundFloorId}/rooms`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Data Hall 1A',
        roomCode: 'DH-1A',
        roomType: 'DATA_HALL',
        areaSqm: '1800.75',
        status: 'ACTIVE',
      })
      .expect(201);
    const roomId = roomRes.body.data.id as string;

    const rowRes = await request(server)
      .post(`/api/v1/rooms/${roomId}/rows`)
      .set('Cookie', cookieHeader(owner.cookies))
      .set('x-csrf-token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Row Alpha',
        rowCode: 'ROW-A',
        orientation: 'COLD_AISLE_CONTAINMENT',
        status: 'ACTIVE',
      })
      .expect(201);
    const rowId = rowRes.body.data.id as string;
    expect(rowRes.body.data.orientation).toBe('COLD_AISLE_CONTAINMENT');

    // Hierarchy endpoint returns nested tree
    const hierarchy = await request(server)
      .get(`/api/v1/sites/${site.id}/hierarchy`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(hierarchy.body.data.site.buildingCount).toBe(1);
    expect(hierarchy.body.data.site.floorCount).toBe(4);
    expect(hierarchy.body.data.site.roomCount).toBe(1);
    expect(hierarchy.body.data.site.rowCount).toBe(1);

    // Search sites by roomType & city
    const roomSearchHit = await request(server)
      .get('/api/v1/sites?roomType=DATA_HALL&city=Ashburn')
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(roomSearchHit.body.data.total).toBe(1);

    const roomSearchMiss = await request(server)
      .get('/api/v1/sites?roomType=BATTERY_ROOM')
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(roomSearchMiss.body.data.total).toBe(0);

    // Audit history contains creations
    const auditRes = await request(server)
      .get(`/api/v1/sites/${site.id}/audit`)
      .set('Cookie', cookieHeader(owner.cookies))
      .expect(200);
    expect(auditRes.body.data.items.length).toBeGreaterThanOrEqual(7);
    expect(rowId).toBeDefined();
  }, 30_000);

  it('enforces permission boundaries, contact redaction, site-scoped assignments, lifecycle rules, and cross-tenant isolation', async () => {
    const server = app.getHttpServer() as App;
    const ownerA = await registerAndCreateOrg('owner.a@dcam.io', 'Owner A', 'Alpha DC');
    const ownerB = await registerAndCreateOrg('owner.b@dcam.io', 'Owner B', 'Beta DC');

    // Owner A creates Site A1 and Site A2 with sensitive emergency contacts
    const siteA1Res = await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Alpha Site One',
        siteCode: 'ALP-01',
        siteType: 'ENTERPRISE_DATA_CENTER',
        status: 'ACTIVE',
        country: 'DE',
        city: 'Frankfurt',
        addressLine1: 'Hanauer Landstr 302',
        primaryContactName: 'Hans Security',
        primaryContactEmail: 'hans@alpha-dc.de',
        emergencyContactPhone: '+49-69-555-9911',
      })
      .expect(201);
    const siteA1Id = siteA1Res.body.data.id as string;

    const siteA2Res = await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Alpha Site Two',
        siteCode: 'ALP-02',
        siteType: 'EDGE_DATA_CENTER',
        status: 'PLANNING',
        country: 'DE',
        city: 'Munich',
        addressLine1: 'Campus Strasse 4',
      })
      .expect(201);
    const siteA2Id = siteA2Res.body.data.id as string;

    const bldgA1 = await request(server)
      .post(`/api/v1/sites/${siteA1Id}/buildings`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Alpha Hall', buildingCode: 'B1' })
      .expect(201);
    const bldgA1Id = bldgA1.body.data.id as string;

    // Cross-tenant isolation: Owner B cannot read or modify Site A1 or attach Building under Site A1
    await request(server)
      .get(`/api/v1/sites/${siteA1Id}`)
      .set('Cookie', cookieHeader(ownerB.cookies))
      .expect(404);

    await request(server)
      .post(`/api/v1/sites/${siteA1Id}/buildings`)
      .set('Cookie', cookieHeader(ownerB.cookies))
      .set('x-csrf-token', ownerB.cookies['dcam_csrf_token']!)
      .send({ name: 'Hijack Building', buildingCode: 'HJ-01' })
      .expect(404);

    await request(server)
      .post(`/api/v1/buildings/${bldgA1Id}/floors`)
      .set('Cookie', cookieHeader(ownerB.cookies))
      .set('x-csrf-token', ownerB.cookies['dcam_csrf_token']!)
      .send({ name: 'Hijack Floor', floorCode: 'HF-1', floorLevel: 1 })
      .expect(404);

    // Owner B cannot assign Site A1 into Tenant B member scope
    await request(server)
      .put(`/api/v1/sites/memberships/${ownerB.membershipId}/assignments`)
      .set('Cookie', cookieHeader(ownerB.cookies))
      .set('x-csrf-token', ownerB.cookies['dcam_csrf_token']!)
      .send({ siteIds: [siteA1Id] })
      .expect(409); // Owner B is Owner, blocked first; test with non-owner in Tenant B too!

    const techB = await addVerifiedTenantMember(
      ownerB.orgId,
      'tech.b@dcam.io',
      'Tech Beta',
      SYSTEM_ROLE_SLUGS.ON_SITE_TECHNICIAN,
    );
    await request(server)
      .put(`/api/v1/sites/memberships/${techB.membershipId}/assignments`)
      .set('Cookie', cookieHeader(ownerB.cookies))
      .set('x-csrf-token', ownerB.cookies['dcam_csrf_token']!)
      .send({ siteIds: [siteA1Id] })
      .expect(400);

    // Read-only member in Tenant A: cannot view contacts (lacks sites:contacts:read) and cannot mutate
    const readOnlyA = await addVerifiedTenantMember(
      ownerA.orgId,
      'viewer.a@dcam.io',
      'Viewer Alpha',
      SYSTEM_ROLE_SLUGS.READ_ONLY_USER,
    );

    const viewerSiteDetail = await request(server)
      .get(`/api/v1/sites/${siteA1Id}`)
      .set('Cookie', cookieHeader(readOnlyA.cookies))
      .expect(200);
    expect(viewerSiteDetail.body.data.contactsVisible).toBe(false);
    expect(viewerSiteDetail.body.data.primaryContactEmail).toBeNull();
    expect(viewerSiteDetail.body.data.emergencyContactPhone).toBeNull();

    await request(server)
      .post('/api/v1/sites')
      .set('Cookie', cookieHeader(readOnlyA.cookies))
      .set('x-csrf-token', readOnlyA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Denied Site',
        siteCode: 'DENY-1',
        siteType: 'OTHER',
        country: 'DE',
        city: 'Berlin',
        addressLine1: '1 Denied Way',
      })
      .expect(403);

    // Facility Admin lacks sites:archive -> suspended allowed, archive rejected with 403
    const facAdminA = await addVerifiedTenantMember(
      ownerA.orgId,
      'facadmin.a@dcam.io',
      'Facility Admin A',
      SYSTEM_ROLE_SLUGS.FACILITY_ADMIN,
    );

    // Assign Facility Admin strictly to siteA1Id
    await request(server)
      .put(`/api/v1/sites/memberships/${facAdminA.membershipId}/assignments`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({ siteIds: [siteA1Id] })
      .expect(200);

    // Facility Admin sees ONLY siteA1Id in list and gets 403 if navigating to siteA2Id URL
    const scopedList = await request(server)
      .get('/api/v1/sites')
      .set('Cookie', cookieHeader(facAdminA.cookies))
      .expect(200);
    expect(scopedList.body.data.items.map((s: { id: string }) => s.id)).toEqual([siteA1Id]);
    expect(scopedList.body.data.restrictedSiteIds).toEqual([siteA1Id]);

    await request(server)
      .get(`/api/v1/sites/${siteA2Id}`)
      .set('Cookie', cookieHeader(facAdminA.cookies))
      .expect(403);

    await request(server)
      .post(`/api/v1/sites/${siteA2Id}/buildings`)
      .set('Cookie', cookieHeader(facAdminA.cookies))
      .set('x-csrf-token', facAdminA.cookies['dcam_csrf_token']!)
      .send({ name: 'Unauthorized Bldg', buildingCode: 'UB-1' })
      .expect(403);

    // Facility Admin CAN view contacts on authorized Site A1
    const mgrDetailA1 = await request(server)
      .get(`/api/v1/sites/${siteA1Id}`)
      .set('Cookie', cookieHeader(facAdminA.cookies))
      .expect(200);
    expect(mgrDetailA1.body.data.contactsVisible).toBe(true);
    expect(mgrDetailA1.body.data.primaryContactEmail).toBe('hans@alpha-dc.de');

    // Facility Admin lacks sites:archive
    await request(server)
      .patch(`/api/v1/sites/${siteA1Id}/status`)
      .set('Cookie', cookieHeader(facAdminA.cookies))
      .set('x-csrf-token', facAdminA.cookies['dcam_csrf_token']!)
      .send({ status: 'ARCHIVED', reason: 'Attempt archive without permission' })
      .expect(403);

    // Invalid lifecycle transition rejected (PLANNING -> SUSPENDED)
    await request(server)
      .patch(`/api/v1/sites/${siteA2Id}/status`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'Cannot suspend before active' })
      .expect(409);

    // Owner A suspends then archives Site A1 -> historical buildings remain readable, new children blocked (409)
    await request(server)
      .patch(`/api/v1/sites/${siteA1Id}/status`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'Power feeder upgrade' })
      .expect(200);

    await request(server)
      .patch(`/api/v1/sites/${siteA1Id}/status`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({ status: 'ARCHIVED', reason: 'Facility retired after migration' })
      .expect(200);

    await request(server)
      .post(`/api/v1/sites/${siteA1Id}/buildings`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .set('x-csrf-token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Post Archive Bldg', buildingCode: 'PAB-1' })
      .expect(409);

    const archivedBldgs = await request(server)
      .get(`/api/v1/sites/${siteA1Id}/buildings`)
      .set('Cookie', cookieHeader(ownerA.cookies))
      .expect(200);
    expect(archivedBldgs.body.data.items).toHaveLength(1);
  }, 30_000);
});
