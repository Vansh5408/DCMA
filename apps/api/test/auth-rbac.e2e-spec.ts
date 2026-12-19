import { createHash, randomUUID } from 'node:crypto';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  ALL_PERMISSION_KEYS,
  DCAM_PERMISSION_CATALOG,
  SYSTEM_ROLE_SLUGS,
  SYSTEM_ROLE_TEMPLATES,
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
import { SecurityAuditService } from '../src/security/audit/security-audit.service.js';
import {
  SECURITY_AUDIT_SINK,
  type SecurityAuditEvent,
} from '../src/security/audit/security-audit.types.js';
import type { AuthorizedTenantContext } from '../src/security/context/tenant-context.types.js';
import { CurrentTenant } from '../src/security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../src/security/decorators/require-permissions.decorator.js';

@Controller('__rbac-probe')
class RbacProbeController {
  @Get('assets')
  @RequirePermissions('assets:read')
  readAssets(@CurrentTenant() tenant: AuthorizedTenantContext) {
    return { tenantId: tenant.tenantId, resource: 'assets' };
  }

  @Get('sites-create')
  @RequirePermissions('sites:create')
  createSite(@CurrentTenant() tenant: AuthorizedTenantContext) {
    return { tenantId: tenant.tenantId, resource: 'sites:create' };
  }

  @Get('audit')
  @RequirePermissions('audit:read')
  readAudit(@CurrentTenant() tenant: AuthorizedTenantContext) {
    return { tenantId: tenant.tenantId, resource: 'audit' };
  }

  @Get('unannotated-default-deny')
  defaultDenyRoute() {
    return { reachable: true };
  }
}

interface StoreTenant {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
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

interface StoreResetToken {
  id: string;
  userId: string;
  tokenHash: string;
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
  createdAt: Date;
  updatedAt: Date;
}

interface StoreRolePermission {
  id: string;
  roleId: string;
  permissionId: string;
  tenantId: string | null;
  createdAt: Date;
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

function deterministicUuid(ns: string, key: string): string {
  const h = createHash('sha256').update(`${ns}:${key}`).digest('hex');
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    `4${h.slice(13, 16)}`,
    `8${h.slice(17, 20)}`,
    h.slice(20, 32),
  ].join('-');
}

function createInMemoryPrismaHarness() {
  const tenants = new Map<string, StoreTenant>();
  const users = new Map<string, StoreUser>();
  const credentials = new Map<string, StoreCredential>();
  const memberships = new Map<string, StoreMembership>();
  const sessions = new Map<string, StoreSession>();
  const refreshTokens = new Map<string, StoreRefreshToken>();
  const resetTokens = new Map<string, StoreResetToken>();
  const verifyTokens = new Map<string, StoreVerifyToken>();
  const roles = new Map<string, StoreRole>();
  const permissions = new Map<string, StorePermission>();
  const rolePermissions = new Map<string, StoreRolePermission>();
  const membershipRoles = new Map<string, StoreMembershipRole>();

  let currentSqlUserId: string | null = null;
  let currentSqlTenantId: string | null = null;

  function seedCatalog() {
    const now = new Date();
    const permByKey = new Map<string, StorePermission>();
    for (const entry of DCAM_PERMISSION_CATALOG) {
      const perm: StorePermission = {
        id: deterministicUuid('dcam-perm', entry.key),
        permissionKey: entry.key,
        module: entry.module,
        action: entry.action,
        description: entry.description,
        createdAt: now,
        updatedAt: now,
      };
      permissions.set(perm.id, perm);
      permByKey.set(perm.permissionKey, perm);
    }

    for (const template of SYSTEM_ROLE_TEMPLATES) {
      const role: StoreRole = {
        id: deterministicUuid('dcam-role', template.slug),
        tenantId: null,
        slug: template.slug,
        name: template.name,
        description: template.description,
        scope: 'SYSTEM',
        isSystemRole: true,
        createdAt: now,
        updatedAt: now,
      };
      roles.set(role.id, role);
      for (const pk of template.permissions) {
        const perm = permByKey.get(pk);
        if (!perm) continue;
        const rp: StoreRolePermission = {
          id: deterministicUuid('dcam-rp', `${template.slug}:${pk}`),
          roleId: role.id,
          permissionId: perm.id,
          tenantId: null,
          createdAt: now,
        };
        rolePermissions.set(rp.id, rp);
      }
    }
  }

  seedCatalog();

  function parseCookieList(setCookieHeader: string[] | string | undefined): Record<string, string> {
    const arr = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : [];
    const out: Record<string, string> = {};
    for (const cookie of arr) {
      const firstPart = cookie.split(';')[0] ?? '';
      const idx = firstPart.indexOf('=');
      if (idx > 0) {
        out[firstPart.slice(0, idx).trim()] = decodeURIComponent(firstPart.slice(idx + 1).trim());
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
      if (sql.includes('FROM "refresh_tokens"')) {
        const hash = String(values[0]);
        const row = [...refreshTokens.values()].find((r) => r.tokenHash === hash);
        return row
          ? [
              {
                id: row.id,
                session_id: row.sessionId,
                token_family_id: row.tokenFamilyId,
                token_hash: row.tokenHash,
                expires_at: row.expiresAt,
                consumed_at: row.consumedAt,
                revoked_at: row.revokedAt,
              },
            ]
          : [];
      }
      if (sql.includes('FROM "password_reset_tokens"')) {
        const hash = String(values[0]);
        const row = [...resetTokens.values()].find((r) => r.tokenHash === hash);
        return row
          ? [
              {
                id: row.id,
                user_id: row.userId,
                expires_at: row.expiresAt,
                consumed_at: row.consumedAt,
                revoked_at: row.revokedAt,
              },
            ]
          : [];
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
        const now = new Date();
        const u: StoreUser = {
          id: data.id ?? randomUUID(),
          email: data.email,
          displayName: data.displayName,
          status: data.status ?? 'PENDING_VERIFICATION',
          isPlatformAdmin: data.isPlatformAdmin ?? false,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          lastLoginAt: data.lastLoginAt ?? null,
          createdAt: now,
          updatedAt: now,
          archivedAt: null,
        };
        users.set(u.id, u);
        return { ...u };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreUser> }) => {
        const existing = users.get(where.id);
        if (!existing) throw new Error('User not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        users.set(updated.id, updated);
        return { ...updated };
      },
    },
    userCredential: {
      create: async ({
        data,
      }: {
        data: { userId: string; passwordHash: string; passwordUpdatedAt?: Date };
      }) => {
        const now = new Date();
        const c: StoreCredential = {
          id: randomUUID(),
          userId: data.userId,
          passwordHash: data.passwordHash,
          passwordUpdatedAt: data.passwordUpdatedAt ?? now,
          createdAt: now,
          updatedAt: now,
        };
        credentials.set(c.id, c);
        return { ...c };
      },
      update: async ({
        where,
        data,
      }: {
        where: { userId: string };
        data: Partial<StoreCredential>;
      }) => {
        const existing = [...credentials.values()].find((c) => c.userId === where.userId);
        if (!existing) throw new Error('Credential not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        credentials.set(updated.id, updated);
        return { ...updated };
      },
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { userId: string };
        update: Partial<StoreCredential>;
        create: { userId: string; passwordHash: string; passwordUpdatedAt?: Date };
      }) => {
        const existing = [...credentials.values()].find((c) => c.userId === where.userId);
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          credentials.set(updated.id, updated);
          return { ...updated };
        }
        return client.userCredential.create({ data: create });
      },
    },
    tenant: {
      findUnique: async ({ where }: { where: { id: string } }) => tenants.get(where.id) ?? null,
    },
    tenantMembership: {
      findMany: async ({ where }: { where: { tenantId: string; userId: string } }) => {
        return [...memberships.values()]
          .filter((m) => m.tenantId === where.tenantId && m.userId === where.userId)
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
        include?: { user?: boolean | { select?: Record<string, boolean> } };
      }) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        const u = users.get(s.userId)!;
        return include?.user ? { ...s, user: { ...u } } : { ...s };
      },
      findMany: async ({
        where,
      }: {
        where: {
          userId?: string;
          status?: SessionStatus;
          revokedAt?: null;
          expiresAt?: { gt?: Date };
        };
      }) => {
        return [...sessions.values()]
          .filter((s) => {
            if (where.userId && s.userId !== where.userId) return false;
            if (where.status && s.status !== where.status) return false;
            if (where.revokedAt === null && s.revokedAt !== null) return false;
            if (where.expiresAt?.gt && s.expiresAt <= where.expiresAt.gt) return false;
            return true;
          })
          .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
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
        const now = new Date();
        const s: StoreSession = {
          id: data.id ?? randomUUID(),
          userId: data.userId,
          status: data.status ?? 'ACTIVE',
          activeTenantId: data.activeTenantId ?? null,
          refreshTokenFamilyId: data.refreshTokenFamilyId,
          csrfTokenHash: data.csrfTokenHash ?? null,
          userAgentSummary: data.userAgentSummary ?? null,
          ipAddressHash: data.ipAddressHash ?? null,
          createdAt: now,
          lastUsedAt: data.lastUsedAt ?? now,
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
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          id?: string | { in: string[] };
          userId?: string;
          status?: SessionStatus;
          revokedAt?: null;
        };
        data: Partial<StoreSession>;
      }) => {
        let count = 0;
        for (const [id, s] of sessions.entries()) {
          if (typeof where.id === 'string' && s.id !== where.id) continue;
          if (typeof where.id === 'object' && !where.id.in.includes(s.id)) continue;
          if (where.userId && s.userId !== where.userId) continue;
          if (where.status && s.status !== where.status) continue;
          if (where.revokedAt === null && s.revokedAt !== null) continue;
          sessions.set(id, { ...s, ...data });
          count++;
        }
        return { count };
      },
    },
    refreshToken: {
      create: async ({
        data,
      }: {
        data: {
          id?: string;
          sessionId: string;
          tokenFamilyId: string;
          tokenHash: string;
          expiresAt: Date;
        };
      }) => {
        const rt: StoreRefreshToken = {
          id: data.id ?? randomUUID(),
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
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoreRefreshToken>;
      }) => {
        const rt = refreshTokens.get(where.id)!;
        const updated = { ...rt, ...data };
        refreshTokens.set(updated.id, updated);
        return { ...updated };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          sessionId?: string | { in: string[] };
          tokenFamilyId?: string;
          revokedAt?: null;
        };
        data: Partial<StoreRefreshToken>;
      }) => {
        let count = 0;
        for (const [id, rt] of refreshTokens.entries()) {
          if (typeof where.sessionId === 'string' && rt.sessionId !== where.sessionId) continue;
          if (typeof where.sessionId === 'object' && !where.sessionId.in.includes(rt.sessionId))
            continue;
          if (where.tokenFamilyId && rt.tokenFamilyId !== where.tokenFamilyId) continue;
          if (where.revokedAt === null && rt.revokedAt !== null) continue;
          refreshTokens.set(id, { ...rt, ...data });
          count++;
        }
        return { count };
      },
    },
    passwordResetToken: {
      create: async ({
        data,
      }: {
        data: { userId: string; tokenHash: string; expiresAt: Date };
      }) => {
        const row: StoreResetToken = {
          id: randomUUID(),
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          consumedAt: null,
          revokedAt: null,
          createdAt: new Date(),
        };
        resetTokens.set(row.id, row);
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoreResetToken>;
      }) => {
        const existing = resetTokens.get(where.id)!;
        const updated = { ...existing, ...data };
        resetTokens.set(updated.id, updated);
        return { ...updated };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { userId: string; consumedAt: null; revokedAt: null };
        data: Partial<StoreResetToken>;
      }) => {
        let count = 0;
        for (const [id, row] of resetTokens.entries()) {
          if (row.userId !== where.userId || row.consumedAt !== null || row.revokedAt !== null) {
            continue;
          }
          resetTokens.set(id, { ...row, ...data });
          count++;
        }
        return { count };
      },
    },
    emailVerificationToken: {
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
        const existing = verifyTokens.get(where.id)!;
        const updated = { ...existing, ...data };
        verifyTokens.set(updated.id, updated);
        return { ...updated };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { userId: string; consumedAt: null; revokedAt: null };
        data: Partial<StoreVerifyToken>;
      }) => {
        let count = 0;
        for (const [id, row] of verifyTokens.entries()) {
          if (row.userId !== where.userId || row.consumedAt !== null || row.revokedAt !== null) {
            continue;
          }
          verifyTokens.set(id, { ...row, ...data });
          count++;
        }
        return { count };
      },
    },
    permission: {
      findMany: async ({ where }: { where?: { permissionKey?: { in: string[] } } } = {}) => {
        const list = [...permissions.values()];
        if (where?.permissionKey?.in) {
          const set = new Set(where.permissionKey.in);
          return list.filter((p) => set.has(p.permissionKey));
        }
        return list;
      },
    },
    role: {
      findFirst: async ({ where }: { where: { tenantId: string; slug: string } }) =>
        [...roles.values()].find((r) => r.tenantId === where.tenantId && r.slug === where.slug) ??
        null,
      findMany: async ({
        where,
      }: {
        where: {
          id?: { in: string[] };
          OR?: Array<{ isSystemRole: boolean; tenantId: string | null }>;
        };
      }) => {
        return [...roles.values()]
          .filter((r) => {
            if (where.id?.in && !where.id.in.includes(r.id)) return false;
            if (where.OR) {
              return where.OR.some(
                (cond) => cond.isSystemRole === r.isSystemRole && cond.tenantId === r.tenantId,
              );
            }
            return true;
          })
          .map((r) => ({
            ...r,
            rolePermissions: [...rolePermissions.values()]
              .filter((rp) => rp.roleId === r.id)
              .map((rp) => ({
                ...rp,
                permission: permissions.get(rp.permissionId)!,
              })),
          }));
      },
      create: async ({
        data,
      }: {
        data: {
          tenantId: string | null;
          slug: string;
          name: string;
          description: string;
          scope: RoleScope;
          isSystemRole: boolean;
        };
      }) => {
        const now = new Date();
        const r: StoreRole = {
          id: randomUUID(),
          tenantId: data.tenantId,
          slug: data.slug,
          name: data.name,
          description: data.description,
          scope: data.scope,
          isSystemRole: data.isSystemRole,
          createdAt: now,
          updatedAt: now,
        };
        roles.set(r.id, r);
        return { ...r };
      },
    },
    rolePermission: {
      createMany: async ({
        data,
      }: {
        data: Array<{ roleId: string; permissionId: string; tenantId: string | null }>;
      }) => {
        for (const item of data) {
          const rp: StoreRolePermission = {
            id: randomUUID(),
            roleId: item.roleId,
            permissionId: item.permissionId,
            tenantId: item.tenantId,
            createdAt: new Date(),
          };
          rolePermissions.set(rp.id, rp);
        }
        return { count: data.length };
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
      deleteMany: async ({ where }: { where: { tenantId: string; membershipId: string } }) => {
        let count = 0;
        for (const [id, mr] of membershipRoles.entries()) {
          if (mr.tenantId === where.tenantId && mr.membershipId === where.membershipId) {
            membershipRoles.delete(id);
            count++;
          }
        }
        return { count };
      },
      createMany: async ({
        data,
      }: {
        data: Array<{
          tenantId: string;
          membershipId: string;
          roleId: string;
          assignedByUserId: string | null;
        }>;
      }) => {
        const now = new Date();
        for (const item of data) {
          const mr: StoreMembershipRole = {
            id: randomUUID(),
            tenantId: item.tenantId,
            membershipId: item.membershipId,
            roleId: item.roleId,
            assignedByUserId: item.assignedByUserId,
            createdAt: now,
            updatedAt: now,
          };
          membershipRoles.set(mr.id, mr);
        }
        return { count: data.length };
      },
    },
  };

  const client = {
    ...clientCore,
    $transaction: async <T>(cb: (tx: typeof clientCore) => Promise<T>): Promise<T> => {
      return cb(clientCore);
    },
  };

  const tenantTxMock = {
    withTenantContext: async <T>(
      context: AuthorizedTenantContext,
      cb: (tx: typeof client) => Promise<T>,
    ): Promise<T> => {
      currentSqlUserId = context.userId;
      currentSqlTenantId = context.tenantId;
      try {
        return await cb(client);
      } finally {
        currentSqlUserId = null;
        currentSqlTenantId = null;
      }
    },
    executeScopedVerificationTransaction: async <T>(
      params: { userId: string; tenantId: string },
      cb: (tx: typeof client) => Promise<T>,
    ): Promise<T> => {
      currentSqlUserId = params.userId;
      currentSqlTenantId = params.tenantId;
      try {
        return await cb(client);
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
    stores: {
      tenants,
      users,
      credentials,
      memberships,
      sessions,
      refreshTokens,
      resetTokens,
      verifyTokens,
      roles,
      permissions,
      membershipRoles,
    },
  };
}

describe('Enterprise AuthN, Sessions, Cookies/CSRF, Password/Email & Tenant-Scoped RBAC (e2e)', () => {
  let app: INestApplication;
  let harness: ReturnType<typeof createInMemoryPrismaHarness>;
  let emailDelivery: AuthEmailDeliveryService;
  let jwtService: JwtService;
  const auditEvents: SecurityAuditEvent[] = [];

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_SECRET'] = 'test_jwt_secret_key_for_e2e_suite_at_least_32_chars';
    process.env['AUTH_RATE_LIMIT_MAX'] = '200';
    delete process.env['DATABASE_URL'];

    harness = createInMemoryPrismaHarness();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [RbacProbeController],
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
    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    auditEvents.length = 0;
    emailDelivery.clearOutboxForTesting();
    harness.stores.tenants.clear();
    harness.stores.users.clear();
    harness.stores.credentials.clear();
    harness.stores.memberships.clear();
    harness.stores.sessions.clear();
    harness.stores.refreshTokens.clear();
    harness.stores.resetTokens.clear();
    harness.stores.verifyTokens.clear();
    harness.stores.membershipRoles.clear();
    for (const [id, role] of harness.stores.roles.entries()) {
      if (!role.isSystemRole) harness.stores.roles.delete(id);
    }
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  async function registerAndVerifyUser(email: string, password: string, displayName: string) {
    const server = app.getHttpServer() as App;
    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({ email, password, displayName })
      .expect(201);

    expect(reg.body.data.user.accountStatus).toBe('PENDING_VERIFICATION');
    expect(reg.body.data.user.isPlatformAdmin).toBe(false);
    expect(JSON.stringify(reg.body)).not.toContain(password);

    const outbox = emailDelivery.getOutboxForTesting();
    const verifyItem = [...outbox].reverse().find((item) => item.kind === 'email_verification');
    expect(verifyItem).toBeDefined();

    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: verifyItem!.token })
      .expect(200);

    // Single-use verification token replay must fail.
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: verifyItem!.token })
      .expect(400);

    return reg.body.data.user.id as string;
  }

  function addMembership(params: {
    tenantId: string;
    userId: string;
    roleSlug?: string;
    status?: MembershipStatus;
  }) {
    const id = randomUUID();
    const now = new Date();
    harness.stores.memberships.set(id, {
      id,
      tenantId: params.tenantId,
      userId: params.userId,
      status: params.status ?? 'ACTIVE',
      joinedAt: params.status === 'INVITED' ? null : now,
      createdAt: now,
      updatedAt: now,
    });
    if (params.roleSlug) {
      const role = [...harness.stores.roles.values()].find((r) => r.slug === params.roleSlug)!;
      const mrId = randomUUID();
      harness.stores.membershipRoles.set(mrId, {
        id: mrId,
        tenantId: params.tenantId,
        membershipId: id,
        roleId: role.id,
        assignedByUserId: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    return id;
  }

  it('handles registration validation, duplicate email rejection, and non-admin default', async () => {
    const server = app.getHttpServer() as App;

    await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'StrongPassword!99', displayName: 'Bad Email' })
      .expect(400);

    await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'weak@dcam.io', password: 'weak', displayName: 'Weak Pass' })
      .expect(400);

    const userId = await registerAndVerifyUser(
      '  First.User@DCAM.io ',
      'Enterprise!Pass99',
      'First User',
    );
    expect(harness.stores.users.get(userId)?.isPlatformAdmin).toBe(false);

    // Duplicate email rejected cleanly.
    await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'first.user@dcam.io', password: 'Enterprise!Pass99', displayName: 'Dup' })
      .expect(409);
  }, 25_000);

  it('enforces login failures, suspended account denial, HTTP-only cookies, CSRF, refresh rotation & reuse detection', async () => {
    const server = app.getHttpServer() as App;
    const email = 'auth.flow@dcam.io';
    const password = 'Enterprise!Vault99';
    const userId = await registerAndVerifyUser(email, password, 'Auth Flow');

    // Wrong password and unknown account return identical generic 401 message.
    const wrongPass = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Wrong!Password99' })
      .expect(401);
    const unknownAcc = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'doesnotexist@dcam.io', password: 'Wrong!Password99' })
      .expect(401);
    expect(wrongPass.body.error.message).toBe(unknownAcc.body.error.message);

    // Login succeeds and issues HttpOnly cookies + CSRF token (never exposes refresh token in JSON).
    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    expect(JSON.stringify(loginRes.body)).not.toContain('refreshToken');
    const cookies1 = harness.parseCookieList(loginRes.headers['set-cookie']);
    expect(cookies1['dcam_access_token']).toBeDefined();
    expect(cookies1['dcam_refresh_token']).toBeDefined();
    expect(cookies1['dcam_csrf_token']).toBeDefined();
    const rawSetCookies = (loginRes.headers['set-cookie'] ?? []) as unknown as string[];
    expect(
      rawSetCookies.some((c) => c.includes('dcam_access_token=') && c.includes('HttpOnly')),
    ).toBe(true);
    expect(
      rawSetCookies.some((c) => c.includes('dcam_refresh_token=') && c.includes('HttpOnly')),
    ).toBe(true);

    // Expired JWT rejected with 401.
    const expiredJwt = await jwtService.signAsync(
      {
        sub: userId,
        sid: loginRes.body.data.session.id,
        jti: randomUUID(),
        tid: null,
        typ: 'access',
      },
      { expiresIn: -10 },
    );
    await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`)
      .expect(401);

    // Cookie-authenticated state-changing request without X-CSRF-Token rejected (403).
    await request(server)
      .post('/api/v1/auth/logout')
      .set(
        'Cookie',
        `dcam_access_token=${cookies1['dcam_access_token']}; dcam_csrf_token=${cookies1['dcam_csrf_token']}`,
      )
      .expect(403);

    // Refresh rotates tokens cleanly when CSRF matches.
    const refreshRes = await request(server)
      .post('/api/v1/auth/refresh')
      .set(
        'Cookie',
        `dcam_refresh_token=${cookies1['dcam_refresh_token']}; dcam_csrf_token=${cookies1['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookies1['dcam_csrf_token']!)
      .expect(200);

    const cookies2 = harness.parseCookieList(refreshRes.headers['set-cookie']);
    expect(cookies2['dcam_refresh_token']).not.toBe(cookies1['dcam_refresh_token']);

    // Replay of OLD consumed refresh token triggers reuse detection -> revokes ENTIRE family & session!
    await request(server)
      .post('/api/v1/auth/refresh')
      .set(
        'Cookie',
        `dcam_refresh_token=${cookies1['dcam_refresh_token']}; dcam_csrf_token=${cookies2['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookies2['dcam_csrf_token']!)
      .expect(401);

    expect(auditEvents).toContainEqual(
      expect.objectContaining({
        eventCategory: 'AUTH_REFRESH_REUSE_DETECTED',
        userId,
      }),
    );

    // Even the newer rotated token is now revoked because family was compromised.
    await request(server)
      .post('/api/v1/auth/refresh')
      .set(
        'Cookie',
        `dcam_refresh_token=${cookies2['dcam_refresh_token']}; dcam_csrf_token=${cookies2['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookies2['dcam_csrf_token']!)
      .expect(401);

    // Suspended account login rejected.
    const userObj = harness.stores.users.get(userId)!;
    userObj.status = 'SUSPENDED';
    await request(server).post('/api/v1/auth/login').send({ email, password }).expect(403);
  }, 25_000);

  it('supports password change, forgot/reset non-enumeration, and session management across devices', async () => {
    const server = app.getHttpServer() as App;
    const emailA = 'user.a@dcam.io';
    const passA1 = 'PasswordAlpha!99';
    const passA2 = 'PasswordAlpha!100';
    const passA3 = 'PasswordAlpha!101';
    const userA = await registerAndVerifyUser(emailA, passA1, 'User Alpha');
    const userB = await registerAndVerifyUser('user.b@dcam.io', 'PasswordBeta!99', 'User Beta');

    const loginA1 = await request(server)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Browser-One')
      .send({ email: emailA, password: passA1 })
      .expect(200);
    const cookiesA1 = harness.parseCookieList(loginA1.headers['set-cookie']);

    const loginA2 = await request(server)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Browser-Two')
      .send({ email: emailA, password: passA1 })
      .expect(200);
    const cookiesA2 = harness.parseCookieList(loginA2.headers['set-cookie']);

    const loginB = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'user.b@dcam.io', password: 'PasswordBeta!99' })
      .expect(200);
    const cookiesB = harness.parseCookieList(loginB.headers['set-cookie']);

    // Session list shows A's 2 active sessions without exposing hashes.
    const listRes = await request(server)
      .get('/api/v1/auth/sessions')
      .set('Cookie', `dcam_access_token=${cookiesA1['dcam_access_token']}`)
      .expect(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(JSON.stringify(listRes.body)).not.toContain('csrfTokenHash');

    // User B cannot revoke User A's session (404).
    const sessionA2Id = loginA2.body.data.session.id as string;
    await request(server)
      .delete(`/api/v1/auth/sessions/${sessionA2Id}`)
      .set(
        'Cookie',
        `dcam_access_token=${cookiesB['dcam_access_token']}; dcam_csrf_token=${cookiesB['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesB['dcam_csrf_token']!)
      .expect(404);

    // User A revokes session A2; A2 immediately fails /auth/me.
    await request(server)
      .delete(`/api/v1/auth/sessions/${sessionA2Id}`)
      .set(
        'Cookie',
        `dcam_access_token=${cookiesA1['dcam_access_token']}; dcam_csrf_token=${cookiesA1['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesA1['dcam_csrf_token']!)
      .expect(200);
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', `dcam_access_token=${cookiesA2['dcam_access_token']}`)
      .expect(401);

    // Wrong current password rejected; valid password change revokes remaining sessions.
    await request(server)
      .post('/api/v1/auth/password/change')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesA1['dcam_access_token']}; dcam_csrf_token=${cookiesA1['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesA1['dcam_csrf_token']!)
      .send({ currentPassword: 'WrongCurrent!99', newPassword: passA2 })
      .expect(401);

    await request(server)
      .post('/api/v1/auth/password/change')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesA1['dcam_access_token']}; dcam_csrf_token=${cookiesA1['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesA1['dcam_csrf_token']!)
      .send({ currentPassword: passA1, newPassword: passA2 })
      .expect(200);

    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', `dcam_access_token=${cookiesA1['dcam_access_token']}`)
      .expect(401);

    // Forgot password returns identical generic message for known & unknown emails.
    const forgotKnown = await request(server)
      .post('/api/v1/auth/password/forgot')
      .send({ email: emailA })
      .expect(200);
    const forgotUnknown = await request(server)
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'nonexistent@dcam.io' })
      .expect(200);
    expect(forgotKnown.body.data.message).toBe(forgotUnknown.body.data.message);

    const resetItem = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((item) => item.kind === 'password_reset' && item.userId === userA);
    expect(resetItem).toBeDefined();

    // Expired reset token rejected.
    const expiredRaw = 'expired_reset_token_value_1234567890';
    harness.stores.resetTokens.set('expired-id', {
      id: 'expired-id',
      userId: userA,
      tokenHash: createHash('sha256').update(expiredRaw).digest('hex'),
      expiresAt: new Date(Date.now() - 60_000),
      consumedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    });
    await request(server)
      .post('/api/v1/auth/password/reset')
      .send({ token: expiredRaw, newPassword: passA3 })
      .expect(400);

    // Valid reset succeeds once, revokes existing sessions, and rejects replay.
    const loginBeforeReset = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: emailA, password: passA2 })
      .expect(200);
    const cookiesBeforeReset = harness.parseCookieList(loginBeforeReset.headers['set-cookie']);

    await request(server)
      .post('/api/v1/auth/password/reset')
      .send({ token: resetItem!.token, newPassword: passA3 })
      .expect(200);

    await request(server)
      .post('/api/v1/auth/password/reset')
      .send({ token: resetItem!.token, newPassword: passA3 })
      .expect(400);

    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', `dcam_access_token=${cookiesBeforeReset['dcam_access_token']}`)
      .expect(401);

    // User B still untouched; logout-all works cleanly.
    expect(userB).toBeDefined();
    await request(server)
      .post('/api/v1/auth/logout-all')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesB['dcam_access_token']}; dcam_csrf_token=${cookiesB['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesB['dcam_csrf_token']!)
      .expect(200);

    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', `dcam_access_token=${cookiesB['dcam_access_token']}`)
      .expect(401);
  }, 25_000);

  it('enforces tenant-scoped RBAC, tenant switching, custom roles, default-deny, and cross-tenant isolation', async () => {
    const server = app.getHttpServer() as App;
    const now = new Date();
    const tenantAId = randomUUID();
    const tenantBId = randomUUID();
    harness.stores.tenants.set(tenantAId, {
      id: tenantAId,
      name: 'Org Alpha',
      slug: 'org-alpha',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    });
    harness.stores.tenants.set(tenantBId, {
      id: tenantBId,
      name: 'Org Beta',
      slug: 'org-beta',
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    });

    const multiUser = await registerAndVerifyUser(
      'multi.rbac@dcam.io',
      'RbacStrong!99',
      'Multi RBAC',
    );
    const techUser = await registerAndVerifyUser('tech.rbac@dcam.io', 'RbacStrong!99', 'Tech RBAC');
    const invitedUser = await registerAndVerifyUser('invited@dcam.io', 'RbacStrong!99', 'Invited');

    // multiUser is Organization Owner in Tenant A, and ONLY Client Viewer in Tenant B.
    addMembership({
      tenantId: tenantAId,
      userId: multiUser,
      roleSlug: SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER,
    });
    addMembership({
      tenantId: tenantBId,
      userId: multiUser,
      roleSlug: SYSTEM_ROLE_SLUGS.CLIENT_VIEWER,
    });
    const techMembershipA = addMembership({
      tenantId: tenantAId,
      userId: techUser,
      roleSlug: SYSTEM_ROLE_SLUGS.ON_SITE_TECHNICIAN,
    });
    addMembership({
      tenantId: tenantAId,
      userId: invitedUser,
      roleSlug: SYSTEM_ROLE_SLUGS.AUDITOR,
      status: 'INVITED',
    });

    // Inactive membership cannot switch or access tenant A.
    const invitedLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'invited@dcam.io', password: 'RbacStrong!99' })
      .expect(200);
    const invitedCookies = harness.parseCookieList(invitedLogin.headers['set-cookie']);
    await request(server)
      .post('/api/v1/auth/tenant/switch')
      .set(
        'Cookie',
        `dcam_access_token=${invitedCookies['dcam_access_token']}; dcam_csrf_token=${invitedCookies['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', invitedCookies['dcam_csrf_token']!)
      .send({ tenantId: tenantAId })
      .expect(403);

    // Multi-org user logs into Tenant A (Owner).
    const ownerLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'multi.rbac@dcam.io', password: 'RbacStrong!99', tenantId: tenantAId })
      .expect(200);
    const ownerCookies = harness.parseCookieList(ownerLogin.headers['set-cookie']);
    expect(ownerLogin.body.data.activeTenantId).toBe(tenantAId);
    expect(ownerLogin.body.data.activePermissions).toHaveLength(ALL_PERMISSION_KEYS.length);

    // Owner can access assets, sites:create, audit:read; default-deny route is STILL denied (403).
    await request(server)
      .get('/api/v1/__rbac-probe/assets')
      .set('Cookie', `dcam_access_token=${ownerCookies['dcam_access_token']}`)
      .expect(200);
    await request(server)
      .get('/api/v1/__rbac-probe/sites-create')
      .set('Cookie', `dcam_access_token=${ownerCookies['dcam_access_token']}`)
      .expect(200);
    await request(server)
      .get('/api/v1/__rbac-probe/audit')
      .set('Cookie', `dcam_access_token=${ownerCookies['dcam_access_token']}`)
      .expect(200);
    await request(server)
      .get('/api/v1/__rbac-probe/unannotated-default-deny')
      .set('Cookie', `dcam_access_token=${ownerCookies['dcam_access_token']}`)
      .expect(403);

    // Create custom role in Tenant A and assign it to techUser.
    const customRoleRes = await request(server)
      .post('/api/v1/rbac/roles')
      .set(
        'Cookie',
        `dcam_access_token=${ownerCookies['dcam_access_token']}; dcam_csrf_token=${ownerCookies['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({
        name: 'Site Creator Custom',
        slug: 'site_creator_custom',
        description: 'Custom role granting sites:create and assets:read.',
        permissionKeys: ['sites:create', 'assets:read'],
      })
      .expect(201);
    const customRoleId = customRoleRes.body.data.id as string;

    // Technician initially lacks sites:create (403) and roles:assign (403).
    const techLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'tech.rbac@dcam.io', password: 'RbacStrong!99' })
      .expect(200);
    const techCookies = harness.parseCookieList(techLogin.headers['set-cookie']);

    await request(server)
      .get('/api/v1/__rbac-probe/sites-create')
      .set('Cookie', `dcam_access_token=${techCookies['dcam_access_token']}`)
      .expect(403);
    await request(server)
      .put(`/api/v1/rbac/memberships/${techMembershipA}/roles`)
      .set(
        'Cookie',
        `dcam_access_token=${techCookies['dcam_access_token']}; dcam_csrf_token=${techCookies['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', techCookies['dcam_csrf_token']!)
      .send({ roleIds: [customRoleId] })
      .expect(403);

    // Owner assigns custom role to techUser -> live DB evaluation immediately grants sites:create!
    await request(server)
      .put(`/api/v1/rbac/memberships/${techMembershipA}/roles`)
      .set(
        'Cookie',
        `dcam_access_token=${ownerCookies['dcam_access_token']}; dcam_csrf_token=${ownerCookies['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ roleIds: [customRoleId] })
      .expect(200);

    await request(server)
      .get('/api/v1/__rbac-probe/sites-create')
      .set('Cookie', `dcam_access_token=${techCookies['dcam_access_token']}`)
      .expect(200);

    // Multi-org user switches to Tenant B where they are ONLY Client Viewer -> loses sites:create & audit:read!
    const switchRes = await request(server)
      .post('/api/v1/auth/tenant/switch')
      .set(
        'Cookie',
        `dcam_access_token=${ownerCookies['dcam_access_token']}; dcam_csrf_token=${ownerCookies['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ tenantId: tenantBId })
      .expect(200);

    const switchedCookies = harness.parseCookieList(switchRes.headers['set-cookie']);
    expect(switchRes.body.data.activeTenantId).toBe(tenantBId);

    // Client Viewer can read assets, but is denied sites:create & audit:read in Tenant B.
    await request(server)
      .get('/api/v1/__rbac-probe/assets')
      .set('Cookie', `dcam_access_token=${switchedCookies['dcam_access_token']}`)
      .expect(200);
    await request(server)
      .get('/api/v1/__rbac-probe/sites-create')
      .set('Cookie', `dcam_access_token=${switchedCookies['dcam_access_token']}`)
      .expect(403);
    await request(server)
      .get('/api/v1/__rbac-probe/audit')
      .set('Cookie', `dcam_access_token=${switchedCookies['dcam_access_token']}`)
      .expect(403);

    // Client Viewer in Tenant B cannot read/assign Tenant A's custom role or membership.
    await request(server)
      .get('/api/v1/rbac/roles')
      .set('Cookie', `dcam_access_token=${switchedCookies['dcam_access_token']}`)
      .expect(403);
  }, 25_000);

  it('enforces authentication rate limiting returning 429 RATE_LIMITED', async () => {
    process.env['AUTH_RATE_LIMIT_MAX'] = '3';
    const throttledHarness = createInMemoryPrismaHarness();
    const throttledModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(buildAppConfig(validateApiEnv(process.env))))
      .overrideProvider(PrismaService)
      .useValue(throttledHarness.client)
      .overrideProvider(TenantTransactionService)
      .useValue(throttledHarness.tenantTxMock)
      .overrideProvider(SecurityAuditService)
      .useValue({ record: jest.fn().mockResolvedValue(undefined) })
      .compile();

    const throttledApp = throttledModule.createNestApplication();
    configureApp(throttledApp);
    await throttledApp.init();

    try {
      const srv = throttledApp.getHttpServer() as App;
      // With AUTH_RATE_LIMIT_MAX=3 and AuthRateLimitScale(0.75) on login,
      // Math.max(1, Math.floor(3 * 0.75)) = 2 login attempts are permitted before 429.
      for (let i = 0; i < 2; i++) {
        await request(srv)
          .post('/api/v1/auth/login')
          .send({ email: 'spam@dcam.io', password: 'Wrong!Password99' })
          .expect(401);
      }

      const limited = await request(srv)
        .post('/api/v1/auth/login')
        .send({ email: 'spam@dcam.io', password: 'Wrong!Password99' })
        .expect(429);

      expect(limited.body.error.code).toBe('RATE_LIMITED');
    } finally {
      await throttledApp.close();
      process.env['AUTH_RATE_LIMIT_MAX'] = '200';
    }
  }, 25_000);
});
