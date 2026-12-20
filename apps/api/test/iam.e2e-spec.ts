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
  InvitationStatus,
  MembershipStatus,
  RoleScope,
  SessionStatus,
  TenantStatus,
  UserStatus,
} from '../src/generated/prisma/enums.js';
import { AuthEmailDeliveryService } from '../src/modules/auth/email/auth-email.service.js';
import { IamNotificationService } from '../src/modules/iam/notifications/iam-notification.service.js';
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

interface StoreInvitation {
  id: string;
  tenantId: string;
  normalizedEmail: string;
  invitedByMembershipId: string;
  invitedByUserId: string | null;
  invitationTokenHash: string;
  status: InvitationStatus;
  message: string | null;
  deliveryMode: string;
  resendCount: number;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
  acceptedMembershipId: string | null;
  revokedAt: Date | null;
  revokedByUserId: string | null;
  lastSentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoreInvitationRole {
  id: string;
  tenantId: string;
  invitationId: string;
  roleId: string;
  createdAt: Date;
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

function deterministicUuid(prefix: string, seed: string): string {
  const hex = createHash('sha256').update(`${prefix}:${seed}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function createIamInMemoryHarness() {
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
  const invitations = new Map<string, StoreInvitation>();
  const invitationRoles = new Map<string, StoreInvitationRole>();
  const orgAuditEvents = new Map<string, StoreOrgAuditEvent>();

  let currentSqlUserId: string | null = null;
  let currentSqlTenantId: string | null = null;

  const initTs = new Date();
  const permByKey = new Map<string, StorePermission>();
  for (const entry of DCAM_PERMISSION_CATALOG) {
    const p: StorePermission = {
      id: deterministicUuid('iam-perm', entry.key),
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
      id: deterministicUuid('iam-role', template.slug),
      tenantId: null,
      slug: template.slug,
      name: template.name,
      description: template.description,
      scope: 'SYSTEM',
      isSystemRole: true,
      createdAt: initTs,
      updatedAt: initTs,
    };
    roles.set(r.id, r);
    for (const pk of template.permissions) {
      const p = permByKey.get(pk);
      if (!p) continue;
      const rp: StoreRolePermission = {
        id: deterministicUuid('iam-rp', `${template.slug}:${pk}`),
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

  function roleBadgesForMembership(membershipId: string, tenantId: string) {
    return [...membershipRoles.values()]
      .filter((mr) => mr.membershipId === membershipId && mr.tenantId === tenantId)
      .map((mr) => roles.get(mr.roleId)!)
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ id: r.id, slug: r.slug, name: r.name, scope: r.scope }));
  }

  function permissionsForMembership(membershipId: string, tenantId: string): string[] {
    const set = new Set<string>();
    for (const mr of membershipRoles.values()) {
      if (mr.membershipId !== membershipId || mr.tenantId !== tenantId) continue;
      for (const rp of rolePermissions.values()) {
        if (rp.roleId !== mr.roleId) continue;
        const p = permissions.get(rp.permissionId);
        if (p) set.add(p.permissionKey);
      }
    }
    return [...set].sort();
  }

  const clientCore = {
    isConfigured: () => true,
    ensureConfigured: () => undefined,
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes("set_config('app.current_user_id'")) {
        currentSqlUserId = typeof values[0] === 'string' ? values[0] : null;
      }
      if (sql.includes("set_config('app.current_tenant_id'")) {
        currentSqlTenantId = typeof values[0] === 'string' ? values[0] : null;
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
        tenants.set(tenantId, tenantRow);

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

      if (sql.includes('FROM public.dcam_list_authenticated_user_organizations')) {
        const uid = currentSqlUserId;
        if (!uid) return [];
        const [, status, , includeArchived, limit, offset] = values as [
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
          .filter(({ t }) => includeArchived || status === 'ARCHIVED' || t.status !== 'ARCHIVED');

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
          roles_json: roleBadgesForMembership(m.id, m.tenantId),
          total_count: filtered.length,
        }));
      }

      if (sql.includes('FROM public.dcam_list_authenticated_user_memberships()')) {
        const uid = currentSqlUserId;
        if (!uid) return [];
        return [...memberships.values()]
          .filter((m) => m.userId === uid)
          .map((m) => {
            const tenant = tenants.get(m.tenantId)!;
            return {
              membership_id: m.id,
              tenant_id: m.tenantId,
              tenant_name: tenant.name,
              tenant_slug: tenant.slug,
              tenant_status: tenant.status,
              membership_status: m.status,
              joined_at: m.joinedAt,
              roles_json: roleBadgesForMembership(m.id, m.tenantId),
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

      if (sql.includes('FROM public.dcam_list_organization_members')) {
        const tid = currentSqlTenantId;
        if (!tid) return [];
        const [search, status, roleId, roleSlug, sortBy, sortOrder, limit, offset] = values as [
          string | null,
          MembershipStatus | null,
          string | null,
          string | null,
          string,
          string,
          number,
          number,
        ];
        const tenant = tenants.get(tid)!;
        const rows = [...memberships.values()]
          .filter((m) => m.tenantId === tid)
          .map((m) => {
            const user = users.get(m.userId)!;
            const roleBadges = roleBadgesForMembership(m.id, m.tenantId);
            const activeSessionTimes = [...sessions.values()]
              .filter((s) => s.userId === m.userId && s.activeTenantId === tid)
              .map((s) => s.lastUsedAt.getTime());
            const lastActivityAt =
              activeSessionTimes.length > 0 ? new Date(Math.max(...activeSessionTimes)) : null;
            return {
              membership_id: m.id,
              user_id: m.userId,
              display_name: user.displayName,
              email: user.email,
              user_status: user.status,
              membership_status: m.status,
              is_owner: tenant.ownerMembershipId === m.id,
              roles_json: roleBadges,
              joined_at: m.joinedAt,
              last_activity_at: lastActivityAt,
              created_at: m.createdAt,
            };
          })
          .filter((row) => (!status ? true : row.membership_status === status))
          .filter((row) => {
            if (!search || !search.trim()) return true;
            const s = search.trim().toLowerCase();
            return (
              row.display_name.toLowerCase().includes(s) || row.email.toLowerCase().includes(s)
            );
          })
          .filter((row) => (!roleId ? true : row.roles_json.some((r) => r.id === roleId)))
          .filter((row) =>
            !roleSlug ? true : row.roles_json.some((r) => r.slug === roleSlug.toLowerCase()),
          )
          .sort((a, b) => {
            const dir = sortOrder === 'desc' ? -1 : 1;
            if (sortBy === 'email') return a.email.localeCompare(b.email) * dir;
            if (sortBy === 'joinedAt') {
              return ((a.joined_at?.getTime() ?? 0) - (b.joined_at?.getTime() ?? 0)) * dir;
            }
            return a.display_name.localeCompare(b.display_name) * dir;
          });

        return rows.slice(offset, offset + limit).map((row) => ({
          ...row,
          total_count: rows.length,
        }));
      }

      if (sql.includes('FROM public.dcam_get_organization_member_detail')) {
        const targetId = String(values[0]);
        const tid = currentSqlTenantId;
        if (!tid) return [];
        const m = memberships.get(targetId);
        if (!m || m.tenantId !== tid) return [];
        const user = users.get(m.userId)!;
        const tenant = tenants.get(tid)!;
        const activeSessionTimes = [...sessions.values()]
          .filter((s) => s.userId === m.userId && s.activeTenantId === tid)
          .map((s) => s.lastUsedAt.getTime());
        return [
          {
            membership_id: m.id,
            user_id: m.userId,
            display_name: user.displayName,
            email: user.email,
            user_status: user.status,
            email_verified_at: user.emailVerifiedAt,
            membership_status: m.status,
            is_owner: tenant.ownerMembershipId === m.id,
            roles_json: roleBadgesForMembership(m.id, m.tenantId),
            permissions_json: permissionsForMembership(m.id, m.tenantId),
            joined_at: m.joinedAt,
            last_activity_at:
              activeSessionTimes.length > 0 ? new Date(Math.max(...activeSessionTimes)) : null,
            created_at: m.createdAt,
          },
        ];
      }

      if (sql.includes('FROM public.dcam_find_member_by_email_in_active_tenant')) {
        const normalizedEmail = String(values[0]).trim().toLowerCase();
        const tid = currentSqlTenantId;
        if (!tid) return [];
        const found = [...memberships.values()].find((m) => {
          if (m.tenantId !== tid) return false;
          const u = users.get(m.userId);
          return u?.email.toLowerCase() === normalizedEmail;
        });
        return found ? [{ membership_id: found.id, membership_status: found.status }] : [];
      }

      if (sql.includes('FROM public.dcam_list_pending_invitations_for_authenticated_user()')) {
        const uid = currentSqlUserId;
        if (!uid) return [];
        const user = users.get(uid);
        if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) return [];
        const now = new Date();
        return [...invitations.values()]
          .filter(
            (inv) =>
              inv.normalizedEmail === user.email.toLowerCase() &&
              inv.status === 'PENDING' &&
              inv.expiresAt > now &&
              tenants.get(inv.tenantId)?.status === 'ACTIVE',
          )
          .map((inv) => {
            const tenant = tenants.get(inv.tenantId)!;
            const creator = inv.invitedByUserId ? users.get(inv.invitedByUserId) : null;
            return {
              id: inv.id,
              tenant_id: inv.tenantId,
              tenant_name: tenant.name,
              tenant_slug: tenant.slug,
              normalized_email: inv.normalizedEmail,
              status: inv.status,
              roles_json: [...invitationRoles.values()]
                .filter((ir) => ir.invitationId === inv.id)
                .map((ir) => roles.get(ir.roleId)!)
                .filter(Boolean)
                .map((r) => ({ id: r.id, slug: r.slug, name: r.name, scope: r.scope })),
              invited_by_display_name: creator?.displayName ?? null,
              message: inv.message,
              delivery_mode: inv.deliveryMode,
              resend_count: inv.resendCount,
              expires_at: inv.expiresAt,
              last_sent_at: inv.lastSentAt,
              created_at: inv.createdAt,
            };
          });
      }

      if (sql.includes('FROM public.dcam_accept_organization_invitation')) {
        const [tokenHash, userId, newMembershipId] = values as [string, string, string];
        const now = new Date();
        const user = users.get(userId);
        if (!user || user.status !== 'ACTIVE') {
          return [
            {
              outcome: 'USER_INACTIVE',
              invitation_id: null,
              tenant_id: null,
              organization_name: null,
              organization_slug: null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        if (!user.emailVerifiedAt) {
          return [
            {
              outcome: 'EMAIL_NOT_VERIFIED',
              invitation_id: null,
              tenant_id: null,
              organization_name: null,
              organization_slug: null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        const inv = [...invitations.values()].find((i) => i.invitationTokenHash === tokenHash);
        if (!inv) {
          return [
            {
              outcome: 'NOT_FOUND',
              invitation_id: null,
              tenant_id: null,
              organization_name: null,
              organization_slug: null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        const tenant = tenants.get(inv.tenantId);
        if (user.email.trim().toLowerCase() !== inv.normalizedEmail) {
          return [
            {
              outcome: 'EMAIL_MISMATCH',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: null,
              organization_slug: null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        if (inv.status === 'REVOKED') {
          return [
            {
              outcome: 'REVOKED',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: tenant?.name ?? null,
              organization_slug: tenant?.slug ?? null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        if (inv.status === 'ACCEPTED') {
          return [
            {
              outcome: 'ALREADY_ACCEPTED',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: tenant?.name ?? null,
              organization_slug: tenant?.slug ?? null,
              membership_id: inv.acceptedMembershipId,
              assigned_roles_json: [],
            },
          ];
        }
        if (inv.status === 'EXPIRED' || inv.expiresAt <= now) {
          invitations.set(inv.id, { ...inv, status: 'EXPIRED', updatedAt: now });
          return [
            {
              outcome: 'EXPIRED',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: tenant?.name ?? null,
              organization_slug: tenant?.slug ?? null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        if (!tenant || tenant.status !== 'ACTIVE') {
          return [
            {
              outcome: 'ORGANIZATION_INACTIVE',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: null,
              organization_slug: null,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }
        const existingMem = [...memberships.values()].find(
          (m) => m.tenantId === inv.tenantId && m.userId === userId,
        );
        if (existingMem) {
          return [
            {
              outcome: 'ALREADY_MEMBER',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: tenant.name,
              organization_slug: tenant.slug,
              membership_id: existingMem.id,
              assigned_roles_json: [],
            },
          ];
        }
        const invRoleRows = [...invitationRoles.values()]
          .filter((ir) => ir.invitationId === inv.id)
          .map((ir) => roles.get(ir.roleId)!)
          .filter(Boolean);
        if (
          invRoleRows.length === 0 ||
          invRoleRows.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER)
        ) {
          return [
            {
              outcome: 'INVALID_ROLES',
              invitation_id: inv.id,
              tenant_id: inv.tenantId,
              organization_name: tenant.name,
              organization_slug: tenant.slug,
              membership_id: null,
              assigned_roles_json: [],
            },
          ];
        }

        memberships.set(newMembershipId, {
          id: newMembershipId,
          tenantId: inv.tenantId,
          userId,
          status: 'ACTIVE',
          joinedAt: now,
          createdAt: now,
          updatedAt: now,
        });
        for (const r of invRoleRows) {
          const mrId = randomUUID();
          membershipRoles.set(mrId, {
            id: mrId,
            tenantId: inv.tenantId,
            membershipId: newMembershipId,
            roleId: r.id,
            assignedByUserId: inv.invitedByUserId,
            createdAt: now,
            updatedAt: now,
          });
        }
        invitations.set(inv.id, {
          ...inv,
          status: 'ACCEPTED',
          acceptedAt: now,
          acceptedByUserId: userId,
          acceptedMembershipId: newMembershipId,
          updatedAt: now,
        });

        return [
          {
            outcome: 'ACCEPTED',
            invitation_id: inv.id,
            tenant_id: inv.tenantId,
            organization_name: tenant.name,
            organization_slug: tenant.slug,
            membership_id: newMembershipId,
            assigned_roles_json: invRoleRows.map((r) => ({
              id: r.id,
              slug: r.slug,
              name: r.name,
              scope: r.scope,
            })),
          },
        ];
      }

      if (sql.includes('FROM public.dcam_admin_update_membership_status')) {
        const [targetId, nextStatus] = values as [string, MembershipStatus, string];
        const tid = currentSqlTenantId;
        const target = memberships.get(targetId);
        if (!target || target.tenantId !== tid) {
          return [
            {
              outcome: 'NOT_FOUND',
              membership_id: null,
              target_user_id: null,
              previous_status: null,
              next_status: null,
            },
          ];
        }
        if (nextStatus === 'INVITED') {
          return [
            {
              outcome: 'INVALID_TRANSITION',
              membership_id: target.id,
              target_user_id: target.userId,
              previous_status: target.status,
              next_status: nextStatus,
            },
          ];
        }
        if (target.status === 'REVOKED' && nextStatus === 'SUSPENDED') {
          return [
            {
              outcome: 'INVALID_TRANSITION',
              membership_id: target.id,
              target_user_id: target.userId,
              previous_status: target.status,
              next_status: nextStatus,
            },
          ];
        }
        const tenant = tenants.get(tid)!;
        const targetRoles = roleBadgesForMembership(target.id, tid);
        const targetIsOwner =
          tenant.ownerMembershipId === target.id ||
          targetRoles.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER);

        if (targetIsOwner && (nextStatus === 'SUSPENDED' || nextStatus === 'REVOKED')) {
          const activeOwnerCount = [...memberships.values()].filter((m) => {
            if (m.tenantId !== tid || m.status !== 'ACTIVE') return false;
            return (
              tenant.ownerMembershipId === m.id ||
              roleBadgesForMembership(m.id, tid).some(
                (r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER,
              )
            );
          }).length;
          if (tenant.ownerMembershipId === target.id || activeOwnerCount <= 1) {
            return [
              {
                outcome: 'LAST_OWNER_PROTECTED',
                membership_id: target.id,
                target_user_id: target.userId,
                previous_status: target.status,
                next_status: nextStatus,
              },
            ];
          }
        }

        const prevStatus = target.status;
        const now = new Date();
        memberships.set(target.id, {
          ...target,
          status: nextStatus,
          joinedAt: nextStatus === 'ACTIVE' && !target.joinedAt ? now : target.joinedAt,
          updatedAt: now,
        });

        if (nextStatus === 'SUSPENDED' || nextStatus === 'REVOKED') {
          for (const [sid, sess] of sessions.entries()) {
            if (sess.userId === target.userId && sess.activeTenantId === tid && !sess.revokedAt) {
              sessions.set(sid, { ...sess, activeTenantId: null });
            }
          }
        }

        return [
          {
            outcome: 'UPDATED',
            membership_id: target.id,
            target_user_id: target.userId,
            previous_status: prevStatus,
            next_status: nextStatus,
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
    permission: {
      findMany: async ({
        where,
      }: {
        where?: { permissionKey?: { in: string[] } };
      } = {}) => {
        return [...permissions.values()]
          .filter((p) =>
            where?.permissionKey?.in ? where.permissionKey.in.includes(p.permissionKey) : true,
          )
          .sort((a, b) => a.module.localeCompare(b.module) || a.action.localeCompare(b.action));
      },
    },
    role: {
      findFirst: async ({
        where,
        include,
      }: {
        where: {
          id?: string;
          slug?: string;
          isSystemRole?: boolean;
          tenantId?: string | null;
          OR?: Array<{ isSystemRole?: boolean; tenantId?: string | null }>;
        };
        include?: { rolePermissions?: unknown };
      }) => {
        const match = [...roles.values()].find((r) => {
          if (where.id && r.id !== where.id) return false;
          if (where.slug && r.slug !== where.slug) return false;
          if (where.isSystemRole !== undefined && r.isSystemRole !== where.isSystemRole)
            return false;
          if (where.tenantId !== undefined && r.tenantId !== where.tenantId) return false;
          if (where.OR) {
            const matchesOr = where.OR.some(
              (cond) =>
                (cond.isSystemRole === undefined || r.isSystemRole === cond.isSystemRole) &&
                (cond.tenantId === undefined || r.tenantId === cond.tenantId),
            );
            if (!matchesOr) return false;
          }
          return true;
        });
        if (!match) return null;
        return include?.rolePermissions
          ? {
              ...match,
              rolePermissions: [...rolePermissions.values()]
                .filter((rp) => rp.roleId === match.id)
                .map((rp) => ({ ...rp, permission: permissions.get(rp.permissionId)! })),
            }
          : { ...match };
      },
      findMany: async ({
        where,
        include,
      }: {
        where?: {
          id?: { in: string[] };
          tenantId?: string;
          OR?: Array<{ isSystemRole?: boolean; tenantId?: string | null }>;
        };
        include?: { rolePermissions?: unknown };
      } = {}) => {
        const list = [...roles.values()].filter((r) => {
          if (where?.id?.in && !where.id.in.includes(r.id)) return false;
          if (where?.tenantId !== undefined && r.tenantId !== where.tenantId) return false;
          if (where?.OR) {
            const matchesOr = where.OR.some(
              (cond) =>
                (cond.isSystemRole === undefined || r.isSystemRole === cond.isSystemRole) &&
                (cond.tenantId === undefined || r.tenantId === cond.tenantId),
            );
            if (!matchesOr) return false;
          }
          return true;
        });
        return list.map((r) =>
          include?.rolePermissions
            ? {
                ...r,
                rolePermissions: [...rolePermissions.values()]
                  .filter((rp) => rp.roleId === r.id)
                  .map((rp) => ({ ...rp, permission: permissions.get(rp.permissionId)! })),
              }
            : { ...r },
        );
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
        const ts = new Date();
        const r: StoreRole = {
          id: randomUUID(),
          tenantId: data.tenantId,
          slug: data.slug,
          name: data.name,
          description: data.description,
          scope: data.scope,
          isSystemRole: data.isSystemRole,
          createdAt: ts,
          updatedAt: ts,
        };
        roles.set(r.id, r);
        return { ...r };
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoreRole> }) => {
        const existing = roles.get(where.id)!;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        roles.set(updated.id, updated);
        return { ...updated };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const existing = roles.get(where.id)!;
        roles.delete(where.id);
        return { ...existing };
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
          };
          rolePermissions.set(rp.id, rp);
        }
        return { count: data.length };
      },
      deleteMany: async ({ where }: { where: { roleId: string; tenantId?: string } }) => {
        let count = 0;
        for (const [id, rp] of rolePermissions.entries()) {
          if (rp.roleId !== where.roleId) continue;
          if (where.tenantId && rp.tenantId !== where.tenantId) continue;
          rolePermissions.delete(id);
          count++;
        }
        return { count };
      },
    },
    membershipRole: {
      findMany: async ({
        where,
      }: {
        where: {
          tenantId: string;
          membershipId?: string | { in: string[] };
          roleId?: string;
        };
      }) => {
        return [...membershipRoles.values()]
          .filter((mr) => {
            if (mr.tenantId !== where.tenantId) return false;
            if (typeof where.membershipId === 'string' && mr.membershipId !== where.membershipId) {
              return false;
            }
            if (
              where.membershipId &&
              typeof where.membershipId === 'object' &&
              !where.membershipId.in.includes(mr.membershipId)
            ) {
              return false;
            }
            if (where.roleId && mr.roleId !== where.roleId) return false;
            return true;
          })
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
        const ts = new Date();
        for (const item of data) {
          const mr: StoreMembershipRole = {
            id: randomUUID(),
            tenantId: item.tenantId,
            membershipId: item.membershipId,
            roleId: item.roleId,
            assignedByUserId: item.assignedByUserId,
            createdAt: ts,
            updatedAt: ts,
          };
          membershipRoles.set(mr.id, mr);
        }
        return { count: data.length };
      },
      deleteMany: async ({
        where,
      }: {
        where: { tenantId: string; membershipId?: string; roleId?: string };
      }) => {
        let count = 0;
        for (const [id, mr] of membershipRoles.entries()) {
          if (mr.tenantId !== where.tenantId) continue;
          if (where.membershipId && mr.membershipId !== where.membershipId) continue;
          if (where.roleId && mr.roleId !== where.roleId) continue;
          membershipRoles.delete(id);
          count++;
        }
        return { count };
      },
    },
    organizationInvitation: {
      findFirst: async ({
        where,
        include,
      }: {
        where: {
          id?: string;
          tenantId: string;
          normalizedEmail?: string;
          status?: InvitationStatus;
          expiresAt?: { gt?: Date };
        };
        include?: { roles?: unknown; invitedByUser?: unknown };
      }) => {
        const match = [...invitations.values()].find((inv) => {
          if (inv.tenantId !== where.tenantId) return false;
          if (where.id && inv.id !== where.id) return false;
          if (where.normalizedEmail && inv.normalizedEmail !== where.normalizedEmail) return false;
          if (where.status && inv.status !== where.status) return false;
          if (where.expiresAt?.gt && !(inv.expiresAt > where.expiresAt.gt)) return false;
          return true;
        });
        if (!match) return null;
        return {
          ...match,
          ...(include?.invitedByUser
            ? {
                invitedByUser: match.invitedByUserId
                  ? (users.get(match.invitedByUserId) ?? null)
                  : null,
              }
            : {}),
          ...(include?.roles
            ? {
                roles: [...invitationRoles.values()]
                  .filter((ir) => ir.invitationId === match.id)
                  .map((ir) => ({ ...ir, role: roles.get(ir.roleId)! })),
              }
            : {}),
        };
      },
      findMany: async ({
        where,
        skip = 0,
        take = 20,
        include,
      }: {
        where: {
          tenantId: string;
          status?: InvitationStatus;
          normalizedEmail?: { contains: string };
        };
        skip?: number;
        take?: number;
        include?: { roles?: unknown; invitedByUser?: unknown };
      }) => {
        const filtered = [...invitations.values()]
          .filter((inv) => inv.tenantId === where.tenantId)
          .filter((inv) => (!where.status ? true : inv.status === where.status))
          .filter((inv) =>
            where.normalizedEmail?.contains
              ? inv.normalizedEmail.includes(where.normalizedEmail.contains)
              : true,
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

        return filtered.slice(skip, skip + take).map((inv) => ({
          ...inv,
          ...(include?.invitedByUser
            ? {
                invitedByUser: inv.invitedByUserId
                  ? (users.get(inv.invitedByUserId) ?? null)
                  : null,
              }
            : {}),
          ...(include?.roles
            ? {
                roles: [...invitationRoles.values()]
                  .filter((ir) => ir.invitationId === inv.id)
                  .map((ir) => ({ ...ir, role: roles.get(ir.roleId)! })),
              }
            : {}),
        }));
      },
      count: async ({
        where,
      }: {
        where: {
          tenantId: string;
          status?: InvitationStatus;
          normalizedEmail?: { contains: string };
        };
      }) => {
        return [...invitations.values()]
          .filter((inv) => inv.tenantId === where.tenantId)
          .filter((inv) => (!where.status ? true : inv.status === where.status))
          .filter((inv) =>
            where.normalizedEmail?.contains
              ? inv.normalizedEmail.includes(where.normalizedEmail.contains)
              : true,
          ).length;
      },
      create: async ({
        data,
      }: {
        data: Omit<
          StoreInvitation,
          | 'id'
          | 'acceptedAt'
          | 'acceptedByUserId'
          | 'acceptedMembershipId'
          | 'revokedAt'
          | 'revokedByUserId'
          | 'lastSentAt'
          | 'createdAt'
          | 'updatedAt'
        >;
      }) => {
        const ts = new Date();
        const row: StoreInvitation = {
          id: randomUUID(),
          tenantId: data.tenantId,
          normalizedEmail: data.normalizedEmail,
          invitedByMembershipId: data.invitedByMembershipId,
          invitedByUserId: data.invitedByUserId,
          invitationTokenHash: data.invitationTokenHash,
          status: data.status,
          message: data.message,
          deliveryMode: data.deliveryMode,
          resendCount: data.resendCount,
          expiresAt: data.expiresAt,
          acceptedAt: null,
          acceptedByUserId: null,
          acceptedMembershipId: null,
          revokedAt: null,
          revokedByUserId: null,
          lastSentAt: null,
          createdAt: ts,
          updatedAt: ts,
        };
        invitations.set(row.id, row);
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoreInvitation>;
      }) => {
        const existing = invitations.get(where.id)!;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        invitations.set(updated.id, updated);
        return { ...updated };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          tenantId: string;
          normalizedEmail?: string;
          status?: InvitationStatus;
          expiresAt?: { lte?: Date };
        };
        data: Partial<StoreInvitation>;
      }) => {
        let count = 0;
        for (const [id, inv] of invitations.entries()) {
          if (inv.tenantId !== where.tenantId) continue;
          if (where.normalizedEmail && inv.normalizedEmail !== where.normalizedEmail) continue;
          if (where.status && inv.status !== where.status) continue;
          if (where.expiresAt?.lte && !(inv.expiresAt <= where.expiresAt.lte)) continue;
          invitations.set(id, { ...inv, ...data, updatedAt: new Date() });
          count++;
        }
        return { count };
      },
    },
    organizationInvitationRole: {
      createMany: async ({
        data,
      }: {
        data: Array<{ tenantId: string; invitationId: string; roleId: string }>;
      }) => {
        const ts = new Date();
        for (const item of data) {
          const row: StoreInvitationRole = {
            id: randomUUID(),
            tenantId: item.tenantId,
            invitationId: item.invitationId,
            roleId: item.roleId,
            createdAt: ts,
          };
          invitationRoles.set(row.id, row);
        }
        return { count: data.length };
      },
    },
    organizationAuditEvent: {
      findMany: async ({
        where,
        skip = 0,
        take = 20,
      }: {
        where: { tenantId: string; targetMembershipId?: string; eventCategory?: string };
        skip?: number;
        take?: number;
      }) => {
        const filtered = [...orgAuditEvents.values()]
          .filter((evt) => evt.tenantId === where.tenantId)
          .filter((evt) =>
            where.targetMembershipId ? evt.targetMembershipId === where.targetMembershipId : true,
          )
          .filter((evt) => (where.eventCategory ? evt.eventCategory === where.eventCategory : true))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return filtered.slice(skip, skip + take).map((evt) => ({
          ...evt,
          actorUser: evt.actorUserId ? (users.get(evt.actorUserId) ?? null) : null,
        }));
      },
      count: async ({
        where,
      }: {
        where: { tenantId: string; targetMembershipId?: string; eventCategory?: string };
      }) => {
        return [...orgAuditEvents.values()]
          .filter((evt) => evt.tenantId === where.tenantId)
          .filter((evt) =>
            where.targetMembershipId ? evt.targetMembershipId === where.targetMembershipId : true,
          )
          .filter((evt) => (where.eventCategory ? evt.eventCategory === where.eventCategory : true))
          .length;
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
    stores: {
      tenants,
      users,
      memberships,
      sessions,
      roles,
      membershipRoles,
      invitations,
      orgAuditEvents,
    },
  };
}

describe('Module 03 User, Identity & Access Management E2E Suite', () => {
  let app: INestApplication;
  let server: App;
  let authEmail: AuthEmailDeliveryService;
  let iamNotifications: IamNotificationService;
  const auditEvents: SecurityAuditEvent[] = [];
  const harness = createIamInMemoryHarness();

  async function registerVerifyAndLogin(params: {
    email: string;
    password: string;
    displayName: string;
    verifyEmail?: boolean | 'active_without_verified_timestamp';
  }): Promise<Record<string, string>> {
    await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: params.email,
        password: params.password,
        displayName: params.displayName,
      })
      .expect(201);

    if (params.verifyEmail === 'active_without_verified_timestamp') {
      for (const [id, u] of harness.stores.users.entries()) {
        if (u.email === params.email.toLowerCase()) {
          harness.stores.users.set(id, { ...u, status: 'ACTIVE', emailVerifiedAt: null });
        }
      }
    } else if (params.verifyEmail !== false) {
      const verifyMsg = authEmail
        .getOutboxForTesting()
        .filter((item) => item.toEmail === params.email.toLowerCase())
        .pop();
      expect(verifyMsg).toBeDefined();
      await request(server)
        .post('/api/v1/auth/verify-email/confirm')
        .send({ token: verifyMsg!.token })
        .expect(200);
    }

    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: params.email, password: params.password })
      .expect(200);
    return harness.parseCookieList(loginRes.headers['set-cookie']);
  }

  function cookieHeader(cookies: Record<string, string>): string {
    return `dcam_access_token=${encodeURIComponent(cookies['dcam_access_token'] ?? '')}; dcam_csrf_token=${encodeURIComponent(cookies['dcam_csrf_token'] ?? '')}`;
  }

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_SECRET'] = 'iam_module_e2e_test_secret_at_least_32_characters';
    process.env['AUTH_RATE_LIMIT_MAX'] = '500';
    process.env['AUTH_RATE_LIMIT_TTL_MS'] = '60000';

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
        record(event: SecurityAuditEvent) {
          auditEvents.push(event);
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    authEmail = app.get(AuthEmailDeliveryService);
    iamNotifications = app.get(IamNotificationService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('executes complete Module 03 IAM, Invitation, RBAC Delegation, Lifecycle, Audit & Cross-Tenant workflows', async () => {
    // 1. Setup Owner A (Org A), Owner B (Org B), Admin A, Invited Engineer, Unverified User
    let ownerACookies = await registerVerifyAndLogin({
      email: 'owner.a@iam-e2e.io',
      password: 'V3rify!Str0ng#Vault88',
      displayName: 'Owner Alpha',
    });

    const orgACreate = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({
        name: 'Alpha Core Data Centers',
        organizationType: 'COLOCATION_PROVIDER',
        activateInSession: true,
      })
      .expect(201);

    const orgAId = orgACreate.body.data.organization.id as string;
    ownerACookies = {
      ...ownerACookies,
      ...harness.parseCookieList(orgACreate.headers['set-cookie']),
    };

    let ownerBCookies = await registerVerifyAndLogin({
      email: 'owner.b@iam-e2e.io',
      password: 'B3ta!Str0ng#Vault99',
      displayName: 'Owner Beta',
    });
    const orgBCreate = await request(server)
      .post('/api/v1/organizations')
      .set('Cookie', cookieHeader(ownerBCookies))
      .set('X-CSRF-Token', ownerBCookies['dcam_csrf_token']!)
      .send({
        name: 'Beta Hosting Group',
        organizationType: 'HOSTING_PROVIDER',
        activateInSession: true,
      })
      .expect(201);
    const orgBId = orgBCreate.body.data.organization.id as string;
    ownerBCookies = {
      ...ownerBCookies,
      ...harness.parseCookieList(orgBCreate.headers['set-cookie']),
    };

    const engineerCookies = await registerVerifyAndLogin({
      email: 'noc.engineer@iam-e2e.io',
      password: 'N0c!S3cure#Rack77',
      displayName: 'Nadia Engineer',
    });

    const adminCookies = await registerVerifyAndLogin({
      email: 'org.admin@iam-e2e.io',
      password: 'Adm1n!S3cure#Vault66',
      displayName: 'Alex Admin',
    });

    const unverifiedCookies = await registerVerifyAndLogin({
      email: 'unverified.user@iam-e2e.io',
      password: 'Unv3r!S3cure#Vault55',
      displayName: 'Unverified User',
      verifyEmail: 'active_without_verified_timestamp',
    });

    // 2. Permissions & Roles inspection
    const permsRes = await request(server)
      .get(`/api/v1/organizations/${orgAId}/permissions`)
      .set('Cookie', cookieHeader(ownerACookies))
      .expect(200);
    expect(permsRes.body.data.callerIsOwner).toBe(true);
    expect(permsRes.body.data.catalog).toHaveLength(DCAM_PERMISSION_CATALOG.length);
    expect(permsRes.body.data.delegablePermissionKeys).toHaveLength(DCAM_PERMISSION_CATALOG.length);

    const rolesRes = await request(server)
      .get(`/api/v1/organizations/${orgAId}/roles`)
      .set('Cookie', cookieHeader(ownerACookies))
      .expect(200);
    const roleList = rolesRes.body.data as Array<{
      id: string;
      slug: string;
      isSystemRole: boolean;
    }>;
    const ownerRole = roleList.find((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER)!;
    const orgAdminRole = roleList.find((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_ADMIN)!;
    const nocRole = roleList.find((r) => r.slug === SYSTEM_ROLE_SLUGS.NOC_ENGINEER)!;
    const dcmRole = roleList.find((r) => r.slug === SYSTEM_ROLE_SLUGS.DATA_CENTER_MANAGER)!;

    // 3. System role protection (cannot update or delete built-in roles)
    await request(server)
      .patch(`/api/v1/organizations/${orgAId}/roles/${nocRole.id}`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({ name: 'Mutated System Role' })
      .expect(403);

    await request(server)
      .delete(`/api/v1/organizations/${orgAId}/roles/${nocRole.id}`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .expect(403);

    // 4. Invitation Creation Security Checks
    // 4a. Cannot invite directly with organization_owner role
    await request(server)
      .post(`/api/v1/organizations/${orgAId}/invitations`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({
        email: 'noc.engineer@iam-e2e.io',
        roleIds: [ownerRole.id],
      })
      .expect(403);

    // 4b. Invite Nadia Engineer with NOC Engineer role (raw token NOT leaked in response)
    const invCreateRes = await request(server)
      .post(`/api/v1/organizations/${orgAId}/invitations`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({
        email: 'noc.engineer@iam-e2e.io',
        roleIds: [nocRole.id],
        message: 'Welcome to NOC operations',
      })
      .expect(201);

    const engineerInviteId = invCreateRes.body.data.id as string;
    expect(invCreateRes.body.data.status).toBe('PENDING');
    expect(invCreateRes.body.data.deliveryMode).toBe('development_sink');
    expect(JSON.stringify(invCreateRes.body)).not.toContain('invitationToken');

    // Duplicate active pending invitation rejected with 409
    await request(server)
      .post(`/api/v1/organizations/${orgAId}/invitations`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({
        email: 'noc.engineer@iam-e2e.io',
        roleIds: [nocRole.id],
      })
      .expect(409);

    // Capture raw token v0 from test-only outbox
    const firstToken = iamNotifications
      .getOutboxForTesting()
      .find((item) => item.invitationId === engineerInviteId)?.token;
    expect(firstToken).toBeDefined();

    // 5. Resend rotates token (v0 becomes invalid, v1 becomes active)
    const resendRes = await request(server)
      .post(`/api/v1/organizations/${orgAId}/invitations/${engineerInviteId}/resend`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .expect(200);
    expect(resendRes.body.data.resendCount).toBe(1);

    const secondToken = iamNotifications
      .getOutboxForTesting()
      .filter((item) => item.invitationId === engineerInviteId)
      .pop()?.token;
    expect(secondToken).toBeDefined();
    expect(secondToken).not.toBe(firstToken);

    // Old rotated token rejected
    await request(server)
      .post('/api/v1/invitations/accept')
      .set('Cookie', cookieHeader(engineerCookies))
      .set('X-CSRF-Token', engineerCookies['dcam_csrf_token']!)
      .send({ token: firstToken })
      .expect(404);

    // Wrong recipient email rejected (Owner B cannot accept Nadia's token)
    await request(server)
      .post('/api/v1/invitations/accept')
      .set('Cookie', cookieHeader(ownerBCookies))
      .set('X-CSRF-Token', ownerBCookies['dcam_csrf_token']!)
      .send({ token: secondToken })
      .expect(403);

    // GET /invitations/mine returns pending invitation safely without exposing token hashes
    const mineRes = await request(server)
      .get('/api/v1/invitations/mine')
      .set('Cookie', cookieHeader(engineerCookies))
      .expect(200);
    expect(mineRes.body.data).toHaveLength(1);
    expect(mineRes.body.data[0].tenantId).toBe(orgAId);

    // 6. Concurrent acceptance allows strictly one acceptance and zero duplicate memberships
    const [acc1, acc2] = await Promise.all([
      request(server)
        .post('/api/v1/invitations/accept')
        .set('Cookie', cookieHeader(engineerCookies))
        .set('X-CSRF-Token', engineerCookies['dcam_csrf_token']!)
        .send({ token: secondToken }),
      request(server)
        .post('/api/v1/invitations/accept')
        .set('Cookie', cookieHeader(engineerCookies))
        .set('X-CSRF-Token', engineerCookies['dcam_csrf_token']!)
        .send({ token: secondToken }),
    ]);

    const statuses = [acc1.status, acc2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const engineerMembershipId = (acc1.status === 200 ? acc1 : acc2).body.data
      .membershipId as string;

    // 7. Revoked & Unverified Email Invitation Edge Cases
    const unverifiedInvite = await request(server)
      .post(`/api/v1/organizations/${orgAId}/invitations`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({
        email: 'unverified.user@iam-e2e.io',
        roleIds: [nocRole.id],
      })
      .expect(201);
    const unverifiedToken = iamNotifications
      .getOutboxForTesting()
      .filter((i) => i.invitationId === unverifiedInvite.body.data.id)
      .pop()?.token;

    await request(server)
      .post('/api/v1/invitations/accept')
      .set('Cookie', cookieHeader(unverifiedCookies))
      .set('X-CSRF-Token', unverifiedCookies['dcam_csrf_token']!)
      .send({ token: unverifiedToken })
      .expect(403);

    // Revoke unverified user's invitation and verify token ceases working
    await request(server)
      .delete(`/api/v1/organizations/${orgAId}/invitations/${unverifiedInvite.body.data.id}`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .expect(200);

    // 8. Onboard Org Admin into Org A and verify non-owner privilege escalation protection
    const adminInviteRes = await request(server)
      .post(`/api/v1/organizations/${orgAId}/invitations`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({
        email: 'org.admin@iam-e2e.io',
        roleIds: [orgAdminRole.id],
      })
      .expect(201);
    const adminInviteToken = iamNotifications
      .getOutboxForTesting()
      .filter((i) => i.invitationId === adminInviteRes.body.data.id)
      .pop()?.token;
    const adminAccept = await request(server)
      .post('/api/v1/invitations/accept')
      .set('Cookie', cookieHeader(adminCookies))
      .set('X-CSRF-Token', adminCookies['dcam_csrf_token']!)
      .send({ token: adminInviteToken })
      .expect(200);
    const adminMembershipId = adminAccept.body.data.membershipId as string;

    const adminSwitchRes = await request(server)
      .post(`/api/v1/organizations/${orgAId}/switch`)
      .set('Cookie', cookieHeader(adminCookies))
      .set('X-CSRF-Token', adminCookies['dcam_csrf_token']!)
      .expect(200);
    const activeAdminCookies = {
      ...adminCookies,
      ...harness.parseCookieList(adminSwitchRes.headers['set-cookie']),
    };

    // Organization Administrator lacks `subscription:manage`: creating a custom role with it must fail with 403!
    await request(server)
      .post(`/api/v1/organizations/${orgAId}/roles`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .send({
        name: 'Escalated Billing Role',
        slug: 'escalated_billing_role',
        description: 'Attempt to gain subscription:manage',
        permissionKeys: ['sites:read', 'subscription:manage'],
      })
      .expect(403);

    // Self-role modification rejected even for Admin
    await request(server)
      .put(`/api/v1/organizations/${orgAId}/members/${adminMembershipId}/roles`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .send({ roleIds: [dcmRole.id] })
      .expect(403);

    // Valid Custom Role Creation, Assignment, Update & Safe Migration Delete
    const customCreate = await request(server)
      .post(`/api/v1/organizations/${orgAId}/roles`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .send({
        name: 'Night Shift Lead',
        slug: 'night_shift_lead',
        description: 'Handles overnight rack checks and incident triage',
        permissionKeys: ['dashboard:read', 'racks:read', 'incidents:read'],
      })
      .expect(201);
    const customRoleId = customCreate.body.data.id as string;

    // Assign custom role + NOC role to Nadia Engineer
    await request(server)
      .put(`/api/v1/organizations/${orgAId}/members/${engineerMembershipId}/roles`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .send({ roleIds: [customRoleId, nocRole.id] })
      .expect(200);

    // Deleting custom role without migrateToRoleId fails with 409 because Nadia holds it
    await request(server)
      .delete(`/api/v1/organizations/${orgAId}/roles/${customRoleId}`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .expect(409);

    // Deleting WITH migrateToRoleId moves Nadia cleanly and succeeds
    const deleteRes = await request(server)
      .delete(`/api/v1/organizations/${orgAId}/roles/${customRoleId}?migrateToRoleId=${dcmRole.id}`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .expect(200);
    expect(deleteRes.body.data.migratedMembershipCount).toBe(1);

    // 9. Cross-Tenant Isolation Checks: Owner B (in Org B) cannot read/mutate Org A members, invitations, or roles!
    await request(server)
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set('Cookie', cookieHeader(ownerBCookies))
      .expect(403);

    await request(server)
      .get(`/api/v1/organizations/${orgAId}/invitations`)
      .set('Cookie', cookieHeader(ownerBCookies))
      .expect(403);

    const orgBMembersRes = await request(server)
      .get(`/api/v1/organizations/${orgBId}/members`)
      .set('Cookie', cookieHeader(ownerBCookies))
      .expect(200);
    expect(orgBMembersRes.body.data.total).toBe(1);
    expect(orgBMembersRes.body.data.items[0].email).toBe('owner.b@iam-e2e.io');

    // 10. Member Directory Search, Detail, Last-Owner Protection & Lifecycle Transitions
    const dirRes = await request(server)
      .get(`/api/v1/organizations/${orgAId}/members?search=Nadia`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .expect(200);
    expect(dirRes.body.data.total).toBe(1);
    expect(dirRes.body.data.items[0].membershipId).toBe(engineerMembershipId);

    const ownerMemRes = await request(server)
      .get(`/api/v1/organizations/${orgAId}/members?roleSlug=organization_owner`)
      .set('Cookie', cookieHeader(ownerACookies))
      .expect(200);
    const ownerMembershipId = ownerMemRes.body.data.items[0].membershipId as string;

    // Non-owner Admin cannot suspend Owner (403 higher authority) AND Owner cannot be suspended via last-owner protection
    await request(server)
      .patch(`/api/v1/organizations/${orgAId}/members/${ownerMembershipId}/status`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'Attempt to suspend organization owner' })
      .expect(403);

    // Nadia switches into Org A, gets suspended by Owner A -> subsequent Org A API request denied!
    const engSwitch = await request(server)
      .post(`/api/v1/organizations/${orgAId}/switch`)
      .set('Cookie', cookieHeader(engineerCookies))
      .set('X-CSRF-Token', engineerCookies['dcam_csrf_token']!)
      .expect(200);
    const activeEngCookies = {
      ...engineerCookies,
      ...harness.parseCookieList(engSwitch.headers['set-cookie']),
    };

    await request(server)
      .patch(`/api/v1/organizations/${orgAId}/members/${engineerMembershipId}/status`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'Temporary leave of absence' })
      .expect(200);

    // Suspended member cannot call any tenant route anymore
    await request(server)
      .get(`/api/v1/organizations/${orgAId}/settings`)
      .set('Cookie', cookieHeader(activeEngCookies))
      .expect(403);

    // Reactivate Nadia
    const reactivated = await request(server)
      .patch(`/api/v1/organizations/${orgAId}/members/${engineerMembershipId}/status`)
      .set('Cookie', cookieHeader(ownerACookies))
      .set('X-CSRF-Token', ownerACookies['dcam_csrf_token']!)
      .send({ status: 'ACTIVE', reason: 'Returned from approved leave' })
      .expect(200);
    expect(reactivated.body.data.membershipStatus).toBe('ACTIVE');

    // Audit History preserves all IAM events
    const memberAuditRes = await request(server)
      .get(`/api/v1/organizations/${orgAId}/members/${engineerMembershipId}/audit`)
      .set('Cookie', cookieHeader(ownerACookies))
      .expect(200);
    const categories = (memberAuditRes.body.data.items as Array<{ eventCategory: string }>).map(
      (i) => i.eventCategory,
    );
    expect(categories).toContain('MEMBER_SUSPENDED');
    expect(categories).toContain('MEMBER_REACTIVATED');
    expect(categories).toContain('RBAC_ROLE_CHANGED');

    const orgAuditRes = await request(server)
      .get(`/api/v1/organizations/${orgAId}/access-history`)
      .set('Cookie', cookieHeader(ownerACookies))
      .expect(200);
    expect(orgAuditRes.body.data.total).toBeGreaterThanOrEqual(5);

    // Security audit log also captured escalation & cross-tenant denial events without tokens
    expect(auditEvents.some((e) => e.eventCategory === 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT')).toBe(
      true,
    );
    expect(auditEvents.some((e) => e.eventCategory === 'CROSS_TENANT_ACCESS_ATTEMPT')).toBe(true);
    expect(JSON.stringify(auditEvents)).not.toContain(secondToken!);

    // Verify primary/last active owner cannot be revoked even by a co-owner holding organization_owner
    harness.stores.membershipRoles.set(randomUUID(), {
      id: randomUUID(),
      tenantId: orgAId,
      membershipId: adminMembershipId,
      roleId: ownerRole.id,
      assignedByUserId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const lastOwnerRes = await request(server)
      .patch(`/api/v1/organizations/${orgAId}/members/${ownerMembershipId}/status`)
      .set('Cookie', cookieHeader(activeAdminCookies))
      .set('X-CSRF-Token', activeAdminCookies['dcam_csrf_token']!)
      .send({ status: 'REVOKED', reason: 'Attempt to revoke primary organization owner' })
      .expect(409);
    expect(lastOwnerRes.body.error.message).toContain('Organization Owner');
  }, 30_000);
});
