import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  DCAM_PERMISSION_CATALOG,
  type OrganizationType,
  SYSTEM_ROLE_SLUGS,
  SYSTEM_ROLE_TEMPLATES,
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
import { OrganizationNotificationService } from '../src/modules/organizations/notifications/organization-notification.service.js';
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

function deterministicUuid(prefix: string, seed: string): string {
  const hex = createHash('sha256').update(`${prefix}:${seed}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function createOrganizationsInMemoryHarness() {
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

  let currentSqlUserId: string | null = null;
  let currentSqlTenantId: string | null = null;
  let simulateProvisionFailure = false;

  const now = new Date();
  const permByKey = new Map<string, StorePermission>();
  for (const entry of DCAM_PERMISSION_CATALOG) {
    const p: StorePermission = {
      id: deterministicUuid('org-perm', entry.key),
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
      id: deterministicUuid('org-role', template.slug),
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
        id: deterministicUuid('org-rp', `${template.slug}:${pk}`),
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

        const snapshotTenants = new Map(tenants);
        const snapshotMemberships = new Map(memberships);
        const snapshotMembershipRoles = new Map(membershipRoles);
        const snapshotSettings = new Map(settingsMap);

        try {
          if ([...tenants.values()].some((t) => t.slug === slug)) {
            throw { code: 'P2002', meta: { target: ['slug'] } };
          }
          if (
            organizationCode &&
            [...tenants.values()].some(
              (t) => t.organizationCode?.toUpperCase() === organizationCode.toUpperCase(),
            )
          ) {
            throw { code: 'P2002', meta: { target: ['organization_code'] } };
          }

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
            ownerMembershipId: null,
            createdAt: ts,
            updatedAt: ts,
            suspendedAt: null,
            archivedAt: null,
          };
          tenants.set(tenantRow.id, tenantRow);

          const membershipRow: StoreMembership = {
            id: membershipId,
            tenantId,
            userId,
            status: 'ACTIVE',
            joinedAt: ts,
            createdAt: ts,
            updatedAt: ts,
          };
          memberships.set(membershipRow.id, membershipRow);

          if (simulateProvisionFailure) {
            throw new Error('Simulated provisioning rollback failure');
          }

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

          tenants.set(tenantId, { ...tenantRow, ownerMembershipId: membershipId });
          return [{ tenant_id: tenantId, membership_id: membershipId }];
        } catch (err) {
          // Restore atomic snapshot on rollback
          tenants.clear();
          snapshotTenants.forEach((v, k) => tenants.set(k, v));
          memberships.clear();
          snapshotMemberships.forEach((v, k) => memberships.set(k, v));
          membershipRoles.clear();
          snapshotMembershipRoles.forEach((v, k) => membershipRoles.set(k, v));
          settingsMap.clear();
          snapshotSettings.forEach((v, k) => settingsMap.set(k, v));
          throw err;
        }
      }

      if (sql.includes('FROM public.dcam_list_authenticated_user_organizations')) {
        const uid = currentSqlUserId;
        if (!uid) return [];
        const [search, status, orgType, includeArchived, limit, offset] = values as [
          string | null,
          TenantStatus | null,
          OrganizationType | null,
          boolean,
          number,
          number,
        ];
        const filtered = [...memberships.values()]
          .filter((m) => m.userId === uid)
          .map((m) => ({ m, t: tenants.get(m.tenantId)! }))
          .filter(({ t }) => Boolean(t))
          .filter(({ t }) => includeArchived || status === 'ARCHIVED' || t.status !== 'ARCHIVED')
          .filter(({ t }) => (!status ? true : t.status === status))
          .filter(({ t }) => (!orgType ? true : t.organizationType === orgType))
          .filter(({ t }) => {
            if (!search || !search.trim()) return true;
            const s = search.trim().toLowerCase();
            return (
              t.name.toLowerCase().includes(s) ||
              t.slug.toLowerCase().includes(s) ||
              (t.organizationCode?.toLowerCase().includes(s) ?? false)
            );
          })
          .sort((a, b) => a.t.name.localeCompare(b.t.name));

        const totalCount = filtered.length;
        return filtered.slice(offset, offset + limit).map(({ m, t }) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          organization_code: t.organizationCode,
          organization_type: t.organizationType,
          logo_url: t.logoUrl,
          status: t.status,
          owner_membership_id: t.ownerMembershipId,
          created_at: t.createdAt,
          updated_at: t.updatedAt,
          membership_id: m.id,
          membership_status: m.status,
          joined_at: m.joinedAt,
          roles_json: [...membershipRoles.values()]
            .filter((mr) => mr.membershipId === m.id && mr.tenantId === m.tenantId)
            .map((mr) => roles.get(mr.roleId)!)
            .filter(Boolean)
            .map((r) => ({ id: r.id, slug: r.slug, name: r.name, scope: r.scope })),
          total_count: totalCount,
        }));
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

      if (sql.includes('FROM public.dcam_list_active_org_transfer_candidates()')) {
        const tid = currentSqlTenantId;
        const uid = currentSqlUserId;
        if (!tid || !uid) return [];
        return [...memberships.values()]
          .filter((m) => m.tenantId === tid && m.status === 'ACTIVE' && m.userId !== uid)
          .map((m) => {
            const u = users.get(m.userId)!;
            return {
              membership_id: m.id,
              user_id: u.id,
              display_name: u.displayName,
              email: u.email,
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
        const u = users.get(where.id);
        if (!u) throw new Error('User not found');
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
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const t = tenants.get(where.id);
        if (!t) throw new Error('Tenant not found');
        return { ...t };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreTenant> }) => {
        const existing = tenants.get(where.id);
        if (!existing) throw new Error('Tenant not found');
        if (
          data.slug &&
          data.slug !== existing.slug &&
          [...tenants.values()].some((t) => t.id !== existing.id && t.slug === data.slug)
        ) {
          throw { code: 'P2002', meta: { target: ['slug'] } };
        }
        if (
          data.organizationCode &&
          data.organizationCode !== existing.organizationCode &&
          [...tenants.values()].some(
            (t) =>
              t.id !== existing.id &&
              t.organizationCode?.toUpperCase() === data.organizationCode?.toUpperCase(),
          )
        ) {
          throw { code: 'P2002', meta: { target: ['organization_code'] } };
        }
        const updated: StoreTenant = { ...existing, ...data, updatedAt: new Date() };
        tenants.set(existing.id, updated);
        return { ...updated };
      },
    },
    organizationSettings: {
      findUnique: async ({ where }: { where: { tenantId: string } }) => {
        const s = settingsMap.get(where.tenantId);
        return s ? { ...s } : null;
      },
      create: async ({ data }: { data: Partial<StoreSettings> & { tenantId: string } }) => {
        const ts = new Date();
        const s: StoreSettings = {
          id: randomUUID(),
          tenantId: data.tenantId,
          timezone: data.timezone ?? 'UTC',
          defaultLocale: data.defaultLocale ?? 'en-US',
          defaultCurrency: data.defaultCurrency ?? 'USD',
          dateFormat: data.dateFormat ?? 'YYYY-MM-DD',
          powerUnit: data.powerUnit ?? 'kW',
          temperatureUnit: data.temperatureUnit ?? 'C',
          weekStartsOn: data.weekStartsOn ?? 'MONDAY',
          createdAt: ts,
          updatedAt: ts,
        };
        settingsMap.set(data.tenantId, s);
        return { ...s };
      },
      update: async ({
        where,
        data,
      }: {
        where: { tenantId: string };
        data: Partial<StoreSettings>;
      }) => {
        const s = settingsMap.get(where.tenantId);
        if (!s) throw new Error('Settings not found');
        const updated: StoreSettings = { ...s, ...data, updatedAt: new Date() };
        settingsMap.set(where.tenantId, updated);
        return { ...updated };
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
        const s = sessions.get(where.id);
        if (!s) throw new Error('Session not found');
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
      updateMany: async ({
        where,
        data,
      }: {
        where: { userId?: string; consumedAt?: null; revokedAt?: null };
        data: Partial<StoreVerifyToken>;
      }) => {
        let count = 0;
        for (const [id, row] of verifyTokens.entries()) {
          if (where.userId && row.userId !== where.userId) continue;
          if (where.consumedAt === null && row.consumedAt !== null) continue;
          if (where.revokedAt === null && row.revokedAt !== null) continue;
          verifyTokens.set(id, { ...row, ...data });
          count++;
        }
        return { count };
      },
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
      create: async ({
        data,
      }: {
        data: {
          tenantId: string;
          membershipId: string;
          roleId: string;
          assignedByUserId: string | null;
        };
      }) => {
        const ts = new Date();
        const mr: StoreMembershipRole = {
          id: randomUUID(),
          tenantId: data.tenantId,
          membershipId: data.membershipId,
          roleId: data.roleId,
          assignedByUserId: data.assignedByUserId,
          createdAt: ts,
          updatedAt: ts,
        };
        membershipRoles.set(mr.id, mr);
        return { ...mr };
      },
      deleteMany: async ({
        where,
      }: {
        where: { tenantId: string; membershipId: string; roleId?: string };
      }) => {
        let count = 0;
        for (const [id, mr] of membershipRoles.entries()) {
          if (mr.tenantId !== where.tenantId || mr.membershipId !== where.membershipId) continue;
          if (where.roleId && mr.roleId !== where.roleId) continue;
          membershipRoles.delete(id);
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
      currentSqlUserId = context.userId;
      currentSqlTenantId = context.tenantId;
      try {
        return await cb(clientCore);
      } finally {
        currentSqlUserId = null;
        currentSqlTenantId = null;
      }
    },
    executeScopedVerificationTransaction: async <T>(
      params: { userId: string; tenantId: string },
      cb: (tx: typeof clientCore) => Promise<T>,
    ): Promise<T> => {
      currentSqlUserId = params.userId;
      currentSqlTenantId = params.tenantId;
      try {
        return await cb(clientCore);
      } finally {
        currentSqlUserId = null;
        currentSqlTenantId = null;
      }
    },
  };

  return {
    client,
    tenantTxMock,
    parseCookieList,
    setProvisionFailure(val: boolean) {
      simulateProvisionFailure = val;
    },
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
    },
  };
}

describe('Module 02: Organization Onboarding, Isolation, Lifecycle & Ownership (e2e)', () => {
  let app: INestApplication;
  let harness: ReturnType<typeof createOrganizationsInMemoryHarness>;
  let emailDelivery: AuthEmailDeliveryService;
  let orgNotifications: OrganizationNotificationService;
  const auditEvents: SecurityAuditEvent[] = [];

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_SECRET'] = 'test_org_module_jwt_secret_key_at_least_32_chars';
    process.env['AUTH_RATE_LIMIT_MAX'] = '200';
    delete process.env['DATABASE_URL'];

    harness = createOrganizationsInMemoryHarness();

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
    orgNotifications = app.get(OrganizationNotificationService);
  });

  beforeEach(() => {
    auditEvents.length = 0;
    harness.setProvisionFailure(false);
    emailDelivery.clearOutboxForTesting();
    orgNotifications.clearOutboxForTesting();
    harness.stores.tenants.clear();
    harness.stores.settingsMap.clear();
    harness.stores.users.clear();
    harness.stores.credentials.clear();
    harness.stores.memberships.clear();
    harness.stores.sessions.clear();
    harness.stores.refreshTokens.clear();
    harness.stores.verifyTokens.clear();
    harness.stores.membershipRoles.clear();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  async function registerVerifyAndLogin(
    email: string,
    displayName: string,
    isPlatformAdmin = false,
  ) {
    const server = app.getHttpServer() as App;
    const password = 'OrgStrong!Password99';

    const regRes = await request(server)
      .post('/api/v1/auth/register')
      .send({ email, password, displayName })
      .expect(201);

    const userId = regRes.body.data.user.id as string;
    const verifyMsg = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((m) => m.kind === 'email_verification' && m.userId === userId);
    expect(verifyMsg).toBeDefined();

    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: verifyMsg!.token })
      .expect(200);

    if (isPlatformAdmin) {
      const u = harness.stores.users.get(userId)!;
      u.isPlatformAdmin = true;
    }

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const cookies = harness.parseCookieList(loginRes.headers['set-cookie']);
    return { userId, cookies };
  }

  function addMemberWithRole(params: {
    tenantId: string;
    userId: string;
    roleSlug: string;
    status?: MembershipStatus;
  }): string {
    const id = randomUUID();
    const ts = new Date();
    harness.stores.memberships.set(id, {
      id,
      tenantId: params.tenantId,
      userId: params.userId,
      status: params.status ?? 'ACTIVE',
      joinedAt: params.status === 'INVITED' ? null : ts,
      createdAt: ts,
      updatedAt: ts,
    });
    const role = [...harness.stores.roles.values()].find((r) => r.slug === params.roleSlug)!;
    const mrId = randomUUID();
    harness.stores.membershipRoles.set(mrId, {
      id: mrId,
      tenantId: params.tenantId,
      membershipId: id,
      roleId: role.id,
      assignedByUserId: null,
      createdAt: ts,
      updatedAt: ts,
    });
    return id;
  }

  function authCookieHeader(cookies: Record<string, string>): string {
    return `dcam_access_token=${cookies['dcam_access_token']}; dcam_csrf_token=${cookies['dcam_csrf_token']}`;
  }

  it('provisions an organization atomically, assigns Organization Owner, checks slug availability, and rolls back failures', async () => {
    const server = app.getHttpServer() as App;

    // Unauthenticated creation rejected cleanly.
    await request(server)
      .post('/api/v1/organizations')
      .send({ name: 'Unauth Org', organizationType: 'ENTERPRISE_IT' })
      .expect(401);

    const owner = await registerVerifyAndLogin('founder@dcam.io', 'Founder One');

    // Reserved slug availability returns non-leaking rejection.
    const reservedCheck = await request(server)
      .get('/api/v1/organizations/slug-availability?slug=admin')
      .set('Cookie', authCookieHeader(owner.cookies))
      .expect(200);
    expect(reservedCheck.body.data.reserved).toBe(true);
    expect(reservedCheck.body.data.available).toBe(false);

    const freeCheck = await request(server)
      .get('/api/v1/organizations/slug-availability?slug=equinix-metro-west')
      .set('Cookie', authCookieHeader(owner.cookies))
      .expect(200);
    expect(freeCheck.body.data.available).toBe(true);

    // Simulated atomic failure must leave ZERO orphan tenant or membership records.
    harness.setProvisionFailure(true);
    await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Rollback Org',
        organizationType: 'COLOCATION_PROVIDER',
      })
      .expect(500);
    expect(harness.stores.tenants.size).toBe(0);
    expect(harness.stores.memberships.size).toBe(0);

    harness.setProvisionFailure(false);

    // Create valid organization -> auto-creates Tenant, Owner Membership, Owner Role, Settings & binds active session!
    const created = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Equinix Metro West',
        organizationType: 'COLOCATION_PROVIDER',
        legalName: 'Equinix Metro Holdings LLC',
        organizationCode: 'eqx_west',
        primaryEmail: 'ops@equinix-west.example',
        country: 'United States',
        timezone: 'America/Los_Angeles',
        defaultCurrency: 'USD',
      })
      .expect(201);

    const org = created.body.data.organization;
    expect(org.slug).toBe('equinix-metro-west');
    expect(org.organizationCode).toBe('EQX_WEST');
    expect(org.ownerMembershipId).toBe(org.callerMembership.membershipId);
    expect(org.callerMembership.isOwner).toBe(true);
    expect(org.callerMembership.roles[0].slug).toBe('organization_owner');
    expect(org.settings.timezone).toBe('America/Los_Angeles');
    expect(created.body.data.authState.activeTenantId).toBe(org.id);

    // Verify notification hook + audit event captured without secrets.
    expect(auditEvents).toContainEqual(
      expect.objectContaining({
        eventCategory: 'ORGANIZATION_CREATED',
        tenantId: org.id,
        userId: owner.userId,
      }),
    );
    expect(orgNotifications.getOutboxForTesting()).toContainEqual(
      expect.objectContaining({
        eventType: 'ORGANIZATION_CREATED',
        organizationId: org.id,
      }),
    );

    // Duplicate slug rejected cleanly (409).
    await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Equinix Metro West Duplicate',
        slug: 'equinix-metro-west',
        organizationType: 'COLOCATION_PROVIDER',
      })
      .expect(409);

    // Reserved slug rejected cleanly (400).
    await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Admin',
        organizationType: 'ENTERPRISE_IT',
      })
      .expect(400);
  }, 25_000);

  it('enforces multi-tenant isolation, RBAC field updates, settings validation, and safe switching', async () => {
    const server = app.getHttpServer() as App;
    const userA = await registerVerifyAndLogin('org.a@dcam.io', 'Owner Alpha');
    const userB = await registerVerifyAndLogin('org.b@dcam.io', 'Owner Beta');
    const viewerA = await registerVerifyAndLogin('viewer.a@dcam.io', 'Viewer Alpha');

    const createARes = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(userA.cookies))
      .set('X-CSRF-Token', userA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Alpha Infra Corp',
        organizationType: 'ENTERPRISE_IT',
        timezone: 'UTC',
      })
      .expect(201);
    const orgAId = createARes.body.data.organization.id as string;
    const cookiesA = {
      ...userA.cookies,
      ...harness.parseCookieList(createARes.headers['set-cookie']),
    };

    const createBRes = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(userB.cookies))
      .set('X-CSRF-Token', userB.cookies['dcam_csrf_token']!)
      .send({
        name: 'Beta Hosting Group',
        organizationType: 'HOSTING_PROVIDER',
        timezone: 'Europe/London',
      })
      .expect(201);
    const orgBId = createBRes.body.data.organization.id as string;
    const cookiesB = {
      ...userB.cookies,
      ...harness.parseCookieList(createBRes.headers['set-cookie']),
    };

    addMemberWithRole({
      tenantId: orgAId,
      userId: viewerA.userId,
      roleSlug: SYSTEM_ROLE_SLUGS.CLIENT_VIEWER,
    });

    // List only returns caller's own organizations.
    const listA = await request(server)
      .get('/api/v1/organizations')
      .set('Cookie', authCookieHeader(cookiesA))
      .expect(200);
    expect(listA.body.data.items.map((i: { id: string }) => i.id)).toEqual([orgAId]);

    // Tenant A cannot read or update Tenant B's details or settings.
    await request(server)
      .get(`/api/v1/organizations/${orgBId}`)
      .set('Cookie', authCookieHeader(cookiesA))
      .expect(403);
    await request(server)
      .patch(`/api/v1/organizations/${orgBId}`)
      .set('Cookie', authCookieHeader(cookiesA))
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({ name: 'Hijacked Name' })
      .expect(403);
    await request(server)
      .post(`/api/v1/organizations/${orgBId}/switch`)
      .set('Cookie', authCookieHeader(cookiesA))
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({})
      .expect(403);

    // Owner updates Alpha profile & regional settings; protected identity/status fields rejected cleanly.
    const updatedA = await request(server)
      .patch(`/api/v1/organizations/${orgAId}`)
      .set('Cookie', authCookieHeader(cookiesA))
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({ city: 'New York', primaryEmail: 'dc-team@alpha.example' })
      .expect(200);
    expect(updatedA.body.data.city).toBe('New York');

    await request(server)
      .patch(`/api/v1/organizations/${orgAId}`)
      .set('Cookie', authCookieHeader(cookiesA))
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({ status: 'ARCHIVED' })
      .expect(400);

    await request(server)
      .patch(`/api/v1/organizations/${orgAId}/settings`)
      .set('Cookie', authCookieHeader(cookiesA))
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({ timezone: 'Mars/Olympus' })
      .expect(400);

    const updatedSettings = await request(server)
      .patch(`/api/v1/organizations/${orgAId}/settings`)
      .set('Cookie', authCookieHeader(cookiesA))
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({ timezone: 'America/New_York', powerUnit: 'W' })
      .expect(200);
    expect(updatedSettings.body.data.timezone).toBe('America/New_York');
    expect(updatedSettings.body.data.powerUnit).toBe('W');

    // Client Viewer lacks organization:read and organization:update.
    const switchViewer = await request(server)
      .post(`/api/v1/organizations/${orgAId}/switch`)
      .set('Cookie', authCookieHeader(viewerA.cookies))
      .set('X-CSRF-Token', viewerA.cookies['dcam_csrf_token']!)
      .send({})
      .expect(200);
    const viewerCookies = {
      ...viewerA.cookies,
      ...harness.parseCookieList(switchViewer.headers['set-cookie']),
    };

    await request(server)
      .get(`/api/v1/organizations/${orgAId}`)
      .set('Cookie', authCookieHeader(viewerCookies))
      .expect(403);
    await request(server)
      .patch(`/api/v1/organizations/${orgAId}/settings`)
      .set('Cookie', authCookieHeader(viewerCookies))
      .set('X-CSRF-Token', viewerCookies['dcam_csrf_token']!)
      .send({ timezone: 'UTC' })
      .expect(403);

    expect(cookiesB['dcam_access_token']).toBeDefined();
  }, 25_000);

  it('supports transactional ownership transfer and enforces lifecycle transition policies', async () => {
    const server = app.getHttpServer() as App;
    const owner = await registerVerifyAndLogin('gov.owner@dcam.io', 'Gov Owner');
    const successor = await registerVerifyAndLogin('gov.successor@dcam.io', 'Successor Ops');
    const otherOrgOwner = await registerVerifyAndLogin('other.owner@dcam.io', 'Other Owner');
    const platformAdmin = await registerVerifyAndLogin('sys.admin@dcam.io', 'Platform Admin', true);

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(owner.cookies))
      .set('X-CSRF-Token', owner.cookies['dcam_csrf_token']!)
      .send({
        name: 'Governance Holdings',
        slug: 'governance-holdings',
        organizationType: 'FINANCIAL_INSTITUTION',
      })
      .expect(201);
    const orgId = orgRes.body.data.organization.id as string;
    const ownerCookies = {
      ...owner.cookies,
      ...harness.parseCookieList(orgRes.headers['set-cookie']),
    };

    const otherOrgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', authCookieHeader(otherOrgOwner.cookies))
      .set('X-CSRF-Token', otherOrgOwner.cookies['dcam_csrf_token']!)
      .send({ name: 'Foreign Org', organizationType: 'OTHER' })
      .expect(201);
    const foreignMembershipId = otherOrgRes.body.data.organization.callerMembership
      .membershipId as string;

    const invitedUser = await registerVerifyAndLogin('invited.gov@dcam.io', 'Invited User');
    const invitedMembershipId = addMemberWithRole({
      tenantId: orgId,
      userId: invitedUser.userId,
      roleSlug: SYSTEM_ROLE_SLUGS.OPERATIONS_MANAGER,
      status: 'INVITED',
    });
    const successorMembershipId = addMemberWithRole({
      tenantId: orgId,
      userId: successor.userId,
      roleSlug: SYSTEM_ROLE_SLUGS.ORGANIZATION_ADMIN,
      status: 'ACTIVE',
    });

    // Reject cross-tenant, inactive, or wrong-slug ownership transfer.
    await request(server)
      .post(`/api/v1/organizations/${orgId}/ownership/transfer`)
      .set('Cookie', authCookieHeader(ownerCookies))
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ targetMembershipId: foreignMembershipId, confirmationSlug: 'governance-holdings' })
      .expect(403);

    await request(server)
      .post(`/api/v1/organizations/${orgId}/ownership/transfer`)
      .set('Cookie', authCookieHeader(ownerCookies))
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ targetMembershipId: invitedMembershipId, confirmationSlug: 'governance-holdings' })
      .expect(409);

    await request(server)
      .post(`/api/v1/organizations/${orgId}/ownership/transfer`)
      .set('Cookie', authCookieHeader(ownerCookies))
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ targetMembershipId: successorMembershipId, confirmationSlug: 'wrong-slug' })
      .expect(400);

    // Valid transfer shifts owner role atomically & keeps previous owner active as admin.
    const transferred = await request(server)
      .post(`/api/v1/organizations/${orgId}/ownership/transfer`)
      .set('Cookie', authCookieHeader(ownerCookies))
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({
        targetMembershipId: successorMembershipId,
        confirmationSlug: 'governance-holdings',
        reason: 'Annual executive rotation',
      })
      .expect(200);
    expect(transferred.body.data.ownerMembershipId).toBe(successorMembershipId);
    expect(transferred.body.data.callerMembership.isOwner).toBe(false);
    expect(
      transferred.body.data.callerMembership.roles.some(
        (r: { slug: string }) => r.slug === 'organization_admin',
      ),
    ).toBe(true);

    // Previous owner (now org admin) CANNOT suspend or archive organization!
    await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(ownerCookies))
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'Unauthorized suspension test' })
      .expect(403);

    // Successor (current active Owner) switches into org and suspends it validly.
    const switchSuccessor = await request(server)
      .post(`/api/v1/organizations/${orgId}/switch`)
      .set('Cookie', authCookieHeader(successor.cookies))
      .set('X-CSRF-Token', successor.cookies['dcam_csrf_token']!)
      .send({})
      .expect(200);
    const successorCookies = {
      ...successor.cookies,
      ...harness.parseCookieList(switchSuccessor.headers['set-cookie']),
    };

    await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(successorCookies))
      .set('X-CSRF-Token', successorCookies['dcam_csrf_token']!)
      .send({ status: 'ARCHIVED', reason: 'Owners cannot self-archive without platform process' })
      .expect(403);

    const suspended = await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(successorCookies))
      .set('X-CSRF-Token', successorCookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'Voluntary compliance maintenance freeze' })
      .expect(200);
    expect(suspended.body.data.status).toBe('SUSPENDED');

    // Access & switching into SUSPENDED org denied; ordinary owner CANNOT lift suspension!
    await request(server)
      .get(`/api/v1/organizations/${orgId}`)
      .set('Cookie', authCookieHeader(successorCookies))
      .expect(403);
    await request(server)
      .post(`/api/v1/organizations/${orgId}/switch`)
      .set('Cookie', authCookieHeader(successorCookies))
      .set('X-CSRF-Token', successorCookies['dcam_csrf_token']!)
      .send({})
      .expect(403);
    await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(successorCookies))
      .set('X-CSRF-Token', successorCookies['dcam_csrf_token']!)
      .send({ status: 'ACTIVE', reason: 'Attempting to bypass suspension' })
      .expect(403);

    // Platform Admin reactivates SUSPENDED -> ACTIVE, then archives -> ARCHIVED (terminal!).
    const reactivated = await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(platformAdmin.cookies))
      .set('X-CSRF-Token', platformAdmin.cookies['dcam_csrf_token']!)
      .send({ status: 'ACTIVE', reason: 'Compliance audit cleared by platform team' })
      .expect(200);
    expect(reactivated.body.data.status).toBe('ACTIVE');

    const archived = await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(platformAdmin.cookies))
      .set('X-CSRF-Token', platformAdmin.cookies['dcam_csrf_token']!)
      .send({ status: 'ARCHIVED', reason: 'Customer offboarded cleanly' })
      .expect(200);
    expect(archived.body.data.status).toBe('ARCHIVED');

    // Archived org cannot transition back to ACTIVE and is excluded from ordinary GET /organizations!
    await request(server)
      .patch(`/api/v1/organizations/${orgId}/status`)
      .set('Cookie', authCookieHeader(platformAdmin.cookies))
      .set('X-CSRF-Token', platformAdmin.cookies['dcam_csrf_token']!)
      .send({ status: 'ACTIVE', reason: 'Attempt to unarchive' })
      .expect(409);

    const successorList = await request(server)
      .get('/api/v1/organizations')
      .set('Cookie', authCookieHeader(successorCookies))
      .expect(200);
    expect(successorList.body.data.items).toEqual([]);
  }, 30_000);
});
