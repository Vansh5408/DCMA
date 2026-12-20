import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  type AcceptOrganizationInvitationPayload,
  type CreateOrganizationInvitationRequest,
  ERROR_CODES,
  type InvitationDeliveryMode,
  type InvitationStatus,
  type ListOrganizationAuditQuery,
  type ListOrganizationInvitationsQuery,
  type ListOrganizationMembersQuery,
  type OrganizationAuditEventItem,
  type OrganizationAuditListPayload,
  type OrganizationInvitationSummary,
  type OrganizationInvitationsListPayload,
  type OrganizationMemberDetail,
  type OrganizationMemberSummary,
  type OrganizationMembersListPayload,
  type OrganizationRoleBadge,
  SYSTEM_ROLE_SLUGS,
  type UpdateMemberStatusRequest,
} from '@dcam/contracts';
import type { AuthConfig } from '../../config/configuration.js';
import { PrismaService } from '../../database/prisma.service.js';
import { TenantTransactionService } from '../../database/tenant-transaction.service.js';
import type {
  MembershipStatus,
  InvitationStatus as PrismaInvitationStatus,
  UserStatus,
} from '../../generated/prisma/enums.js';
import { OrganizationAuditService } from '../../security/audit/organization-audit.service.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type {
  SecurityAuditOutcome,
  SecurityEventCategory,
} from '../../security/audit/security-audit.types.js';
import type { AuthenticatedPrincipal } from '../../security/auth-principal.contract.js';
import type { AuthorizedTenantContext } from '../../security/context/tenant-context.types.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../security/crypto/token-crypto.utils.js';
import { RbacService } from '../rbac/rbac.service.js';
import {
  assertRouteOrganizationMatchesContext,
  assertValidUuidParam,
  parseRoleBadgesJson,
  parseStringArrayJson,
} from './iam.utils.js';
import { IamNotificationService } from './notifications/iam-notification.service.js';
import { InvitationQueueService } from './queue/invitation-queue.service.js';

interface RawMemberListRow {
  membership_id: string;
  user_id: string;
  display_name: string;
  email: string;
  user_status: UserStatus;
  membership_status: MembershipStatus;
  is_owner: boolean;
  roles_json: unknown;
  joined_at: Date | string | null;
  last_activity_at: Date | string | null;
  created_at: Date | string;
  total_count: bigint | number;
}

interface RawMemberDetailRow {
  membership_id: string;
  user_id: string;
  display_name: string;
  email: string;
  user_status: UserStatus;
  email_verified_at: Date | string | null;
  membership_status: MembershipStatus;
  is_owner: boolean;
  roles_json: unknown;
  permissions_json: unknown;
  joined_at: Date | string | null;
  last_activity_at: Date | string | null;
  created_at: Date | string;
}

interface RawVerifiedMembershipRow {
  membership_id: string;
  user_id: string;
  tenant_id: string;
  membership_status: MembershipStatus;
}

interface RawMemberEmailLookupRow {
  membership_id: string;
  membership_status: MembershipStatus;
}

interface RawPendingInviteForUserRow {
  id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  normalized_email: string;
  status: PrismaInvitationStatus;
  roles_json: unknown;
  invited_by_display_name: string | null;
  message: string | null;
  delivery_mode: string;
  resend_count: number;
  expires_at: Date | string;
  last_sent_at: Date | string | null;
  created_at: Date | string;
}

interface RawAcceptInvitationRow {
  outcome: string;
  invitation_id: string | null;
  tenant_id: string | null;
  organization_name: string | null;
  organization_slug: string | null;
  membership_id: string | null;
  assigned_roles_json: unknown;
}

interface RawUpdateStatusRow {
  outcome: string;
  membership_id: string | null;
  target_user_id: string | null;
  previous_status: MembershipStatus | null;
  next_status: MembershipStatus | null;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return toIso(value);
}

function normalizeMetadataRecord(
  raw: unknown,
): Record<string, string | number | boolean | null> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const result: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      result[key] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function normalizeDeliveryMode(raw: string): InvitationDeliveryMode {
  if (
    raw === 'provider' ||
    raw === 'queue_enqueued' ||
    raw === 'development_sink' ||
    raw === 'unconfigured'
  ) {
    return raw;
  }
  return 'unconfigured';
}

function mapAuditRow(row: {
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
    metadata: normalizeMetadataRecord(row.metadataJson),
    createdAt: toIso(row.createdAt),
  };
}

@Injectable()
export class IamService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly tenantTx: TenantTransactionService,
    private readonly configService: ConfigService,
    private readonly rbacService: RbacService,
    private readonly securityAudit: SecurityAuditService,
    private readonly notificationService: IamNotificationService,
    private readonly invitationQueue: InvitationQueueService,
    @Optional() private readonly orgAudit?: OrganizationAuditService,
  ) {}

  async listMembers(
    context: AuthorizedTenantContext,
    organizationId: string,
    query: ListOrganizationMembersQuery,
  ): Promise<OrganizationMembersListPayload> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const offset = (query.page - 1) * query.limit;

    const rows = await this.tenantTx.withTenantContext(context, async (tx) => {
      return tx.$queryRaw<RawMemberListRow[]>`
        SELECT
          membership_id,
          user_id,
          display_name,
          email,
          user_status::text,
          membership_status::text,
          is_owner,
          roles_json,
          joined_at,
          last_activity_at,
          created_at,
          total_count
        FROM public.dcam_list_organization_members(
          ${query.search ?? null}::text,
          CAST(${query.status ?? null} AS "MembershipStatus"),
          CAST(${query.roleId ?? null} AS uuid),
          ${query.roleSlug?.toLowerCase() ?? null}::text,
          ${query.sortBy}::varchar,
          ${query.sortOrder}::varchar,
          ${query.limit}::integer,
          ${offset}::integer
        )
      `;
    });

    const total = rows.length > 0 ? Number(rows[0]!.total_count) : 0;
    const items: OrganizationMemberSummary[] = rows.map((row) => ({
      membershipId: row.membership_id,
      userId: row.user_id,
      displayName: row.display_name,
      email: row.email,
      userStatus: row.user_status,
      membershipStatus: row.membership_status,
      isOwner: Boolean(row.is_owner),
      roles: parseRoleBadgesJson(row.roles_json),
      joinedAt: toNullableIso(row.joined_at),
      lastActivityAt: toNullableIso(row.last_activity_at),
      createdAt: toIso(row.created_at),
    }));

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      hasMore: offset + items.length < total,
    };
  }

  async getMemberDetail(
    context: AuthorizedTenantContext,
    organizationId: string,
    membershipId: string,
  ): Promise<OrganizationMemberDetail> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const targetMembershipId = assertValidUuidParam(membershipId, 'membership');
    const callerAuth = await this.rbacService.getCallerAuthorization(context);
    const canViewAudit = callerAuth.isOwner || callerAuth.permissionSet.has('audit:read');

    const detail = await this.tenantTx.withTenantContext(context, async (tx) => {
      const rows = await tx.$queryRaw<RawMemberDetailRow[]>`
        SELECT
          membership_id,
          user_id,
          display_name,
          email,
          user_status::text,
          email_verified_at,
          membership_status::text,
          is_owner,
          roles_json,
          permissions_json,
          joined_at,
          last_activity_at,
          created_at
        FROM public.dcam_get_organization_member_detail(${targetMembershipId}::uuid)
      `;
      const row = rows[0];
      if (!row) {
        return null;
      }

      const recentRows = canViewAudit
        ? await tx.organizationAuditEvent.findMany({
            where: {
              tenantId: context.tenantId,
              targetMembershipId,
            },
            orderBy: { createdAt: 'desc' },
            take: 15,
            include: {
              actorUser: {
                select: { displayName: true },
              },
            },
          })
        : [];

      return {
        membershipId: row.membership_id,
        userId: row.user_id,
        displayName: row.display_name,
        email: row.email,
        userStatus: row.user_status,
        emailVerifiedAt: toNullableIso(row.email_verified_at),
        membershipStatus: row.membership_status,
        isOwner: Boolean(row.is_owner),
        roles: parseRoleBadgesJson(row.roles_json),
        effectivePermissions: parseStringArrayJson(row.permissions_json),
        joinedAt: toNullableIso(row.joined_at),
        lastActivityAt: toNullableIso(row.last_activity_at),
        createdAt: toIso(row.created_at),
        recentActivity: recentRows.map(mapAuditRow),
      };
    });

    if (!detail) {
      await this.securityAudit.record({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'MEMBER_NOT_FOUND_IN_ACTIVE_TENANT',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: targetMembershipId,
      });
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Organization member was not found.',
      });
    }

    return detail;
  }

  async getMemberAuditHistory(
    context: AuthorizedTenantContext,
    organizationId: string,
    membershipId: string,
    query: ListOrganizationAuditQuery,
  ): Promise<OrganizationAuditListPayload> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const targetMembershipId = assertValidUuidParam(membershipId, 'membership');
    const offset = (query.page - 1) * query.limit;

    const result = await this.tenantTx.withTenantContext(context, async (tx) => {
      const targetRows = await tx.$queryRaw<RawVerifiedMembershipRow[]>`
        SELECT membership_id, user_id, tenant_id, membership_status::text
        FROM public.dcam_verify_tenant_membership_in_active_tenant(${targetMembershipId}::uuid)
      `;
      const target = targetRows[0];
      if (!target || target.tenant_id !== context.tenantId) {
        return null;
      }

      const where = {
        tenantId: context.tenantId,
        targetMembershipId,
        ...(query.eventCategory ? { eventCategory: query.eventCategory } : {}),
      };

      const [rows, total] = await Promise.all([
        tx.organizationAuditEvent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: offset,
          take: query.limit,
          include: {
            actorUser: { select: { displayName: true } },
          },
        }),
        tx.organizationAuditEvent.count({ where }),
      ]);

      return {
        items: rows.map(mapAuditRow),
        total,
        page: query.page,
        limit: query.limit,
        hasMore: offset + rows.length < total,
      };
    });

    if (!result) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Organization member was not found.',
      });
    }

    return result;
  }

  async getOrganizationAccessHistory(
    context: AuthorizedTenantContext,
    organizationId: string,
    query: ListOrganizationAuditQuery,
  ): Promise<OrganizationAuditListPayload> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const offset = (query.page - 1) * query.limit;

    return this.tenantTx.withTenantContext(context, async (tx) => {
      const where = {
        tenantId: context.tenantId,
        ...(query.eventCategory ? { eventCategory: query.eventCategory } : {}),
      };

      const [rows, total] = await Promise.all([
        tx.organizationAuditEvent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: offset,
          take: query.limit,
          include: {
            actorUser: { select: { displayName: true } },
          },
        }),
        tx.organizationAuditEvent.count({ where }),
      ]);

      return {
        items: rows.map(mapAuditRow),
        total,
        page: query.page,
        limit: query.limit,
        hasMore: offset + rows.length < total,
      };
    });
  }

  async assignMemberRoles(
    context: AuthorizedTenantContext,
    organizationId: string,
    membershipId: string,
    roleIds: readonly string[],
  ): Promise<{ membershipId: string; assignedRoleIds: string[] }> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const result = await this.rbacService.assignMembershipRoles(context, membershipId, roleIds);

    await this.tenantTx.withTenantContext(context, async (tx) => {
      const rows = await tx.$queryRaw<RawMemberDetailRow[]>`
        SELECT
          membership_id,
          user_id,
          display_name,
          email,
          user_status::text,
          email_verified_at,
          membership_status::text,
          is_owner,
          roles_json,
          permissions_json,
          joined_at,
          last_activity_at,
          created_at
        FROM public.dcam_get_organization_member_detail(${result.membershipId}::uuid)
      `;
      const member = rows[0];
      const org = await tx.tenant.findUnique({
        where: { id: context.tenantId },
        select: { name: true },
      });
      if (member && org) {
        await this.notificationService.dispatchMembershipNotification({
          organizationId: context.tenantId,
          organizationName: org.name,
          targetMembershipId: result.membershipId,
          toEmail: member.email,
          kind: 'roles_changed',
          summary: `Your organization roles in "${org.name}" were updated.`,
          correlationId: context.correlationId,
        });
      }
    });

    return result;
  }

  async updateMemberStatus(
    context: AuthorizedTenantContext,
    organizationId: string,
    membershipId: string,
    input: UpdateMemberStatusRequest,
  ): Promise<OrganizationMemberDetail> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const targetMembershipId = assertValidUuidParam(membershipId, 'membership');

    if (targetMembershipId === context.membershipId.toLowerCase()) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'SELF_MEMBERSHIP_STATUS_CHANGE_FORBIDDEN',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: targetMembershipId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'You cannot suspend or revoke your own organization membership.',
      });
    }

    const callerAuth = await this.rbacService.getCallerAuthorization(context);
    const cleanReason = input.reason.trim();

    const txOutcome = await this.tenantTx.withTenantContext(context, async (tx) => {
      const targetDetails = await tx.$queryRaw<RawMemberDetailRow[]>`
        SELECT
          membership_id,
          user_id,
          display_name,
          email,
          user_status::text,
          email_verified_at,
          membership_status::text,
          is_owner,
          roles_json,
          permissions_json,
          joined_at,
          last_activity_at,
          created_at
        FROM public.dcam_get_organization_member_detail(${targetMembershipId}::uuid)
      `;
      const targetMember = targetDetails[0];
      if (!targetMember) {
        return { kind: 'NOT_FOUND' as const };
      }

      const targetRoles = parseRoleBadgesJson(targetMember.roles_json);
      const targetPermissions = parseStringArrayJson(targetMember.permissions_json);
      const targetIsOwner =
        targetMember.is_owner ||
        targetRoles.some((role) => role.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER);

      if (!callerAuth.isOwner) {
        const lacksAuthority =
          targetIsOwner ||
          targetPermissions.some((permission) => !callerAuth.permissionSet.has(permission));
        if (lacksAuthority) {
          await this.orgAudit?.recordInTx(tx, {
            tenantId: context.tenantId,
            actorUserId: context.userId,
            targetMembershipId,
            eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
            outcome: 'DENIED',
            reasonCode: 'CANNOT_DEACTIVATE_HIGHER_AUTHORITY_MEMBER',
            correlationId: context.correlationId,
            resource: `memberships:${targetMembershipId}:status`,
            metadata: { requestedStatus: input.status },
          });
          return { kind: 'HIGHER_AUTHORITY' as const };
        }
      }

      const rows = await tx.$queryRaw<RawUpdateStatusRow[]>`
        SELECT outcome, membership_id, target_user_id, previous_status::text, next_status::text
        FROM public.dcam_admin_update_membership_status(
          ${targetMembershipId}::uuid,
          CAST(${input.status} AS "MembershipStatus"),
          ${cleanReason}::varchar
        )
      `;
      const row = rows[0];
      if (!row || row.outcome === 'NOT_FOUND') {
        return { kind: 'NOT_FOUND' as const };
      }

      if (row.outcome === 'LAST_OWNER_PROTECTED') {
        await this.orgAudit?.recordInTx(tx, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          targetMembershipId,
          eventCategory: 'AUTHORIZATION_FAILURE',
          outcome: 'DENIED',
          reasonCode: 'LAST_OWNER_CANNOT_BE_DEACTIVATED',
          correlationId: context.correlationId,
          resource: `memberships:${targetMembershipId}:status`,
          metadata: { requestedStatus: input.status },
        });
        return { kind: 'LAST_OWNER_PROTECTED' as const };
      }

      if (row.outcome === 'INVALID_TRANSITION') {
        return {
          kind: 'INVALID_TRANSITION' as const,
          previousStatus: row.previous_status,
        };
      }

      const eventCategory: SecurityEventCategory =
        input.status === 'SUSPENDED'
          ? 'MEMBER_SUSPENDED'
          : input.status === 'REVOKED'
            ? 'MEMBER_REVOKED'
            : 'MEMBER_REACTIVATED';

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetMembershipId,
        eventCategory,
        outcome: 'ALLOWED',
        reasonCode: `MEMBERSHIP_${input.status}`,
        correlationId: context.correlationId,
        resource: `memberships:${targetMembershipId}:status`,
        metadata: {
          previousStatus: row.previous_status ?? null,
          nextStatus: row.next_status ?? input.status,
          reason: cleanReason,
        },
      });

      const org = await tx.tenant.findUnique({
        where: { id: context.tenantId },
        select: { name: true },
      });

      return {
        kind: 'UPDATED' as const,
        eventCategory,
        previousStatus: row.previous_status,
        nextStatus: row.next_status ?? input.status,
        targetEmail: targetMember.email,
        organizationName: org?.name ?? 'Organization',
      };
    });

    if (txOutcome.kind === 'NOT_FOUND') {
      await this.securityAudit.record({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'MEMBER_STATUS_TARGET_NOT_FOUND',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: targetMembershipId,
      });
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Organization member was not found.',
      });
    }

    if (txOutcome.kind === 'HIGHER_AUTHORITY') {
      await this.securityAudit.record({
        eventCategory: 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'CANNOT_DEACTIVATE_HIGHER_AUTHORITY_MEMBER',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: targetMembershipId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message:
          'You cannot change membership status for a user with higher administrative authority.',
      });
    }

    if (txOutcome.kind === 'LAST_OWNER_PROTECTED') {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'LAST_OWNER_CANNOT_BE_DEACTIVATED',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        membershipId: targetMembershipId,
      });
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message:
          'The last active Organization Owner cannot be suspended or revoked. Transfer organization ownership first.',
      });
    }

    if (txOutcome.kind === 'INVALID_TRANSITION') {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: `Membership cannot transition from ${txOutcome.previousStatus ?? 'UNKNOWN'} to ${input.status}.`,
      });
    }

    await this.securityAudit.record({
      eventCategory: txOutcome.eventCategory,
      outcome: 'ALLOWED',
      reasonCode: `MEMBERSHIP_${input.status}`,
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      membershipId: targetMembershipId,
      metadata: {
        previousStatus: txOutcome.previousStatus ?? null,
        nextStatus: txOutcome.nextStatus,
      },
    });

    if (txOutcome.previousStatus !== txOutcome.nextStatus) {
      await this.notificationService.dispatchMembershipNotification({
        organizationId: context.tenantId,
        organizationName: txOutcome.organizationName,
        targetMembershipId,
        toEmail: txOutcome.targetEmail,
        kind: 'status_changed',
        summary: `Your membership status in "${txOutcome.organizationName}" changed to ${txOutcome.nextStatus}.`,
        correlationId: context.correlationId,
      });
    }

    return this.getMemberDetail(context, organizationId, targetMembershipId);
  }

  async createInvitation(
    context: AuthorizedTenantContext,
    organizationId: string,
    input: CreateOrganizationInvitationRequest,
  ): Promise<OrganizationInvitationSummary> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const normalizedEmail = input.email.trim().toLowerCase();
    const ttlSeconds = this.configService.get<AuthConfig>('auth')?.invitationTtlSeconds ?? 604_800;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const callerAuth = await this.rbacService.getCallerAuthorization(context);

    const created = await this.tenantTx.withTenantContext(context, async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: context.tenantId },
        select: { id: true, name: true, slug: true, status: true },
      });

      if (!tenant || tenant.status !== 'ACTIVE') {
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Invitations cannot be created when the organization is suspended or archived.',
        });
      }

      const validatedRoles = await this.rbacService.validateDelegableRolesInTx(
        tx,
        context,
        callerAuth,
        input.roleIds,
        {
          forbidOwnerRole: true,
          escalationReason: 'INVITATION_ROLE_PRIVILEGE_ESCALATION',
        },
      );

      const existingMembers = await tx.$queryRaw<RawMemberEmailLookupRow[]>`
        SELECT membership_id, membership_status::text
        FROM public.dcam_find_member_by_email_in_active_tenant(${normalizedEmail})
      `;
      if (existingMembers.length > 0) {
        const status = existingMembers[0]!.membership_status;
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message:
            status === 'ACTIVE'
              ? 'This email already belongs to an active organization member.'
              : `A membership record (${status}) already exists for this email in the organization.`,
        });
      }

      await tx.organizationInvitation.updateMany({
        where: {
          tenantId: context.tenantId,
          normalizedEmail,
          status: 'PENDING',
          expiresAt: { lte: now },
        },
        data: { status: 'EXPIRED' },
      });

      const existingPending = await tx.organizationInvitation.findFirst({
        where: {
          tenantId: context.tenantId,
          normalizedEmail,
          status: 'PENDING',
          expiresAt: { gt: now },
        },
        select: { id: true },
      });

      if (existingPending) {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message:
            'An active pending invitation already exists for this email address. Resend the existing invitation instead.',
        });
      }

      const inviter = await tx.user.findUnique({
        where: { id: context.userId },
        select: { displayName: true },
      });

      const invitation = await tx.organizationInvitation.create({
        data: {
          tenantId: context.tenantId,
          normalizedEmail,
          invitedByMembershipId: context.membershipId,
          invitedByUserId: context.userId,
          invitationTokenHash: tokenHash,
          status: 'PENDING',
          message: input.message ?? null,
          deliveryMode: 'unconfigured',
          resendCount: 0,
          expiresAt,
        },
      });

      await tx.organizationInvitationRole.createMany({
        data: validatedRoles.map((role) => ({
          tenantId: context.tenantId,
          invitationId: invitation.id,
          roleId: role.id,
        })),
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetInvitationId: invitation.id,
        eventCategory: 'MEMBER_INVITED',
        outcome: 'ALLOWED',
        reasonCode: 'ORGANIZATION_INVITATION_CREATED',
        correlationId: context.correlationId,
        resource: `invitations:${invitation.id}`,
        metadata: {
          roleCount: validatedRoles.length,
          expiresAt: expiresAt.toISOString(),
        },
      });

      return {
        invitation,
        tenant,
        inviterDisplayName: inviter?.displayName ?? 'Organization Administrator',
        validatedRoles,
      };
    });

    const delivery = await this.invitationQueue.enqueueInvitation({
      invitationId: created.invitation.id,
      organizationId: context.tenantId,
      organizationName: created.tenant.name,
      toEmail: normalizedEmail,
      invitedByDisplayName: created.inviterDisplayName,
      roleNames: created.validatedRoles.map((r) => r.name),
      invitationToken: rawToken,
      expiresAt,
      resendCount: 0,
      message: created.invitation.message,
      correlationId: context.correlationId,
    });

    const sentAt = new Date();
    const updatedInvitation = await this.tenantTx.withTenantContext(context, async (tx) => {
      return tx.organizationInvitation.update({
        where: { id: created.invitation.id },
        data: {
          deliveryMode: delivery.mode,
          lastSentAt: sentAt,
        },
      });
    });

    await this.securityAudit.record({
      eventCategory: 'MEMBER_INVITED',
      outcome: 'ALLOWED',
      reasonCode: 'ORGANIZATION_INVITATION_CREATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetInvitationId: created.invitation.id,
      metadata: {
        deliveryMode: delivery.mode,
        roleCount: created.validatedRoles.length,
      },
    });

    return {
      id: updatedInvitation.id,
      tenantId: updatedInvitation.tenantId,
      tenantName: created.tenant.name,
      tenantSlug: created.tenant.slug,
      normalizedEmail: updatedInvitation.normalizedEmail,
      status: updatedInvitation.status as InvitationStatus,
      roles: created.validatedRoles.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        scope: r.scope,
      })),
      invitedByDisplayName: created.inviterDisplayName,
      message: updatedInvitation.message,
      deliveryMode: normalizeDeliveryMode(updatedInvitation.deliveryMode),
      resendCount: updatedInvitation.resendCount,
      expiresAt: toIso(updatedInvitation.expiresAt),
      acceptedAt: null,
      revokedAt: null,
      lastSentAt: toNullableIso(updatedInvitation.lastSentAt),
      createdAt: toIso(updatedInvitation.createdAt),
    };
  }

  async listInvitations(
    context: AuthorizedTenantContext,
    organizationId: string,
    query: ListOrganizationInvitationsQuery,
  ): Promise<OrganizationInvitationsListPayload> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const offset = (query.page - 1) * query.limit;
    const now = new Date();

    return this.tenantTx.withTenantContext(context, async (tx) => {
      await tx.organizationInvitation.updateMany({
        where: {
          tenantId: context.tenantId,
          status: 'PENDING',
          expiresAt: { lte: now },
        },
        data: { status: 'EXPIRED' },
      });

      const normalizedSearch = query.search?.trim().toLowerCase();
      const where = {
        tenantId: context.tenantId,
        ...(query.status ? { status: query.status } : {}),
        ...(normalizedSearch ? { normalizedEmail: { contains: normalizedSearch } } : {}),
      };

      const [rows, total] = await Promise.all([
        tx.organizationInvitation.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: offset,
          take: query.limit,
          include: {
            invitedByUser: { select: { displayName: true } },
            roles: {
              include: {
                role: {
                  select: { id: true, slug: true, name: true, scope: true },
                },
              },
            },
          },
        }),
        tx.organizationInvitation.count({ where }),
      ]);

      const items: OrganizationInvitationSummary[] = rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        normalizedEmail: row.normalizedEmail,
        status: row.status as InvitationStatus,
        roles: row.roles.map((ir) => ({
          id: ir.role.id,
          slug: ir.role.slug,
          name: ir.role.name,
          scope: ir.role.scope,
        })),
        invitedByDisplayName: row.invitedByUser?.displayName ?? null,
        message: row.message,
        deliveryMode: normalizeDeliveryMode(row.deliveryMode),
        resendCount: row.resendCount,
        expiresAt: toIso(row.expiresAt),
        acceptedAt: toNullableIso(row.acceptedAt),
        revokedAt: toNullableIso(row.revokedAt),
        lastSentAt: toNullableIso(row.lastSentAt),
        createdAt: toIso(row.createdAt),
      }));

      return {
        items,
        total,
        page: query.page,
        limit: query.limit,
        hasMore: offset + items.length < total,
      };
    });
  }

  async resendInvitation(
    context: AuthorizedTenantContext,
    organizationId: string,
    invitationId: string,
  ): Promise<OrganizationInvitationSummary> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const targetInvitationId = assertValidUuidParam(invitationId, 'invitation');
    const ttlSeconds = this.configService.get<AuthConfig>('auth')?.invitationTtlSeconds ?? 604_800;
    const now = new Date();
    const nextExpiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const rawToken = generateOpaqueToken(32);
    const nextTokenHash = hashOpaqueToken(rawToken);
    const callerAuth = await this.rbacService.getCallerAuthorization(context);

    const updated = await this.tenantTx.withTenantContext(context, async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: context.tenantId },
        select: { id: true, name: true, slug: true, status: true },
      });
      if (!tenant || tenant.status !== 'ACTIVE') {
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Invitations cannot be resent while the organization is inactive.',
        });
      }

      const existing = await tx.organizationInvitation.findFirst({
        where: { id: targetInvitationId, tenantId: context.tenantId },
        include: {
          invitedByUser: { select: { displayName: true } },
          roles: {
            include: {
              role: { select: { id: true, slug: true, name: true, scope: true } },
            },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Organization invitation was not found.',
        });
      }

      if (existing.status === 'ACCEPTED' || existing.status === 'REVOKED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: `Cannot resend an invitation with status ${existing.status}.`,
        });
      }

      const roleIds = existing.roles.map((r) => r.role.id);
      const validatedRoles = await this.rbacService.validateDelegableRolesInTx(
        tx,
        context,
        callerAuth,
        roleIds,
        {
          forbidOwnerRole: true,
          escalationReason: 'INVITATION_RESEND_PRIVILEGE_ESCALATION',
        },
      );

      const nextResendCount = existing.resendCount + 1;
      const saved = await tx.organizationInvitation.update({
        where: { id: existing.id },
        data: {
          invitationTokenHash: nextTokenHash,
          status: 'PENDING',
          expiresAt: nextExpiresAt,
          resendCount: nextResendCount,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetInvitationId: saved.id,
        eventCategory: 'INVITATION_RESENT',
        outcome: 'ALLOWED',
        reasonCode: 'ORGANIZATION_INVITATION_RESENT',
        correlationId: context.correlationId,
        resource: `invitations:${saved.id}`,
        metadata: {
          resendCount: nextResendCount,
          expiresAt: nextExpiresAt.toISOString(),
        },
      });

      return {
        saved,
        tenant,
        inviterDisplayName: existing.invitedByUser?.displayName ?? 'Organization Administrator',
        validatedRoles,
      };
    });

    const delivery = await this.invitationQueue.enqueueInvitation({
      invitationId: updated.saved.id,
      organizationId: context.tenantId,
      organizationName: updated.tenant.name,
      toEmail: updated.saved.normalizedEmail,
      invitedByDisplayName: updated.inviterDisplayName,
      roleNames: updated.validatedRoles.map((r) => r.name),
      invitationToken: rawToken,
      expiresAt: nextExpiresAt,
      resendCount: updated.saved.resendCount,
      message: updated.saved.message,
      correlationId: context.correlationId,
    });

    const finalRecord = await this.tenantTx.withTenantContext(context, async (tx) => {
      return tx.organizationInvitation.update({
        where: { id: updated.saved.id },
        data: {
          deliveryMode: delivery.mode,
          lastSentAt: new Date(),
        },
      });
    });

    await this.securityAudit.record({
      eventCategory: 'INVITATION_RESENT',
      outcome: 'ALLOWED',
      reasonCode: 'ORGANIZATION_INVITATION_RESENT',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetInvitationId: finalRecord.id,
      metadata: {
        resendCount: finalRecord.resendCount,
        deliveryMode: delivery.mode,
      },
    });

    return {
      id: finalRecord.id,
      tenantId: finalRecord.tenantId,
      tenantName: updated.tenant.name,
      tenantSlug: updated.tenant.slug,
      normalizedEmail: finalRecord.normalizedEmail,
      status: finalRecord.status as InvitationStatus,
      roles: updated.validatedRoles.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        scope: r.scope,
      })),
      invitedByDisplayName: updated.inviterDisplayName,
      message: finalRecord.message,
      deliveryMode: normalizeDeliveryMode(finalRecord.deliveryMode),
      resendCount: finalRecord.resendCount,
      expiresAt: toIso(finalRecord.expiresAt),
      acceptedAt: toNullableIso(finalRecord.acceptedAt),
      revokedAt: toNullableIso(finalRecord.revokedAt),
      lastSentAt: toNullableIso(finalRecord.lastSentAt),
      createdAt: toIso(finalRecord.createdAt),
    };
  }

  async revokeInvitation(
    context: AuthorizedTenantContext,
    organizationId: string,
    invitationId: string,
  ): Promise<OrganizationInvitationSummary> {
    await assertRouteOrganizationMatchesContext(organizationId, context, this.securityAudit);
    const targetInvitationId = assertValidUuidParam(invitationId, 'invitation');
    const now = new Date();

    const revoked = await this.tenantTx.withTenantContext(context, async (tx) => {
      const existing = await tx.organizationInvitation.findFirst({
        where: { id: targetInvitationId, tenantId: context.tenantId },
        include: {
          invitedByUser: { select: { displayName: true } },
          roles: {
            include: {
              role: { select: { id: true, slug: true, name: true, scope: true } },
            },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Organization invitation was not found.',
        });
      }

      if (existing.status === 'ACCEPTED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Accepted invitations cannot be revoked. Manage the member lifecycle instead.',
        });
      }

      if (existing.status === 'REVOKED') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'This invitation has already been revoked.',
        });
      }

      const saved = await tx.organizationInvitation.update({
        where: { id: existing.id },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          revokedByUserId: context.userId,
        },
      });

      await this.orgAudit?.recordInTx(tx, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        targetInvitationId: saved.id,
        eventCategory: 'INVITATION_REVOKED',
        outcome: 'ALLOWED',
        reasonCode: 'ORGANIZATION_INVITATION_REVOKED',
        correlationId: context.correlationId,
        resource: `invitations:${saved.id}`,
      });

      return {
        saved,
        inviterDisplayName: existing.invitedByUser?.displayName ?? null,
        roles: existing.roles.map((ir) => ir.role),
      };
    });

    await this.securityAudit.record({
      eventCategory: 'INVITATION_REVOKED',
      outcome: 'ALLOWED',
      reasonCode: 'ORGANIZATION_INVITATION_REVOKED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: context.tenantId,
      targetInvitationId: revoked.saved.id,
    });

    return {
      id: revoked.saved.id,
      tenantId: revoked.saved.tenantId,
      normalizedEmail: revoked.saved.normalizedEmail,
      status: revoked.saved.status as InvitationStatus,
      roles: revoked.roles.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        scope: r.scope,
      })),
      invitedByDisplayName: revoked.inviterDisplayName,
      message: revoked.saved.message,
      deliveryMode: normalizeDeliveryMode(revoked.saved.deliveryMode),
      resendCount: revoked.saved.resendCount,
      expiresAt: toIso(revoked.saved.expiresAt),
      acceptedAt: toNullableIso(revoked.saved.acceptedAt),
      revokedAt: toNullableIso(revoked.saved.revokedAt),
      lastSentAt: toNullableIso(revoked.saved.lastSentAt),
      createdAt: toIso(revoked.saved.createdAt),
    };
  }

  async listPendingInvitationsForPrincipal(
    principal: AuthenticatedPrincipal,
  ): Promise<OrganizationInvitationSummary[]> {
    this.prismaService.ensureConfigured();

    const rows = await this.prismaService.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${principal.userId}, true)`;
      return tx.$queryRaw<RawPendingInviteForUserRow[]>`
        SELECT
          id,
          tenant_id,
          tenant_name,
          tenant_slug,
          normalized_email,
          status::text,
          roles_json,
          invited_by_display_name,
          message,
          delivery_mode,
          resend_count,
          expires_at,
          last_sent_at,
          created_at
        FROM public.dcam_list_pending_invitations_for_authenticated_user()
      `;
    });

    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      tenantSlug: row.tenant_slug,
      normalizedEmail: row.normalized_email,
      status: row.status as InvitationStatus,
      roles: parseRoleBadgesJson(row.roles_json),
      invitedByDisplayName: row.invited_by_display_name,
      message: row.message,
      deliveryMode: normalizeDeliveryMode(row.delivery_mode),
      resendCount: row.resend_count,
      expiresAt: toIso(row.expires_at),
      acceptedAt: null,
      revokedAt: null,
      lastSentAt: toNullableIso(row.last_sent_at),
      createdAt: toIso(row.created_at),
    }));
  }

  async acceptInvitation(
    principal: AuthenticatedPrincipal,
    rawToken: string,
    correlationId: string,
  ): Promise<AcceptOrganizationInvitationPayload> {
    this.prismaService.ensureConfigured();
    const tokenHash = hashOpaqueToken(rawToken.trim());
    const newMembershipId = randomUUID();

    const outcomeRow = await this.prismaService.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${principal.userId}, true)`;
      const rows = await tx.$queryRaw<RawAcceptInvitationRow[]>`
        SELECT
          outcome,
          invitation_id,
          tenant_id,
          organization_name,
          organization_slug,
          membership_id,
          assigned_roles_json
        FROM public.dcam_accept_organization_invitation(
          CAST(${tokenHash} AS char(64)),
          CAST(${principal.userId} AS uuid),
          CAST(${newMembershipId} AS uuid)
        )
      `;
      const row = rows[0] ?? {
        outcome: 'NOT_FOUND',
        invitation_id: null,
        tenant_id: null,
        organization_name: null,
        organization_slug: null,
        membership_id: null,
        assigned_roles_json: [],
      };

      if (row.outcome === 'ACCEPTED' && row.tenant_id && row.invitation_id && row.membership_id) {
        await this.orgAudit?.recordInTx(tx, {
          tenantId: row.tenant_id,
          actorUserId: principal.userId,
          targetMembershipId: row.membership_id,
          targetInvitationId: row.invitation_id,
          eventCategory: 'INVITATION_ACCEPTED',
          outcome: 'ALLOWED',
          reasonCode: 'ORGANIZATION_INVITATION_ACCEPTED',
          correlationId,
          resource: `invitations:${row.invitation_id}:accept`,
          metadata: {
            roleCount: parseRoleBadgesJson(row.assigned_roles_json).length,
          },
        });
      } else if (row.tenant_id) {
        await this.orgAudit?.recordInTx(tx, {
          tenantId: row.tenant_id,
          actorUserId: principal.userId,
          targetInvitationId: row.invitation_id,
          eventCategory: 'INVITATION_ACCEPT_FAILED',
          outcome: 'DENIED',
          reasonCode: `INVITATION_${row.outcome}`,
          correlationId,
          resource: 'invitations:accept',
        });
      }

      return row;
    });

    if (outcomeRow.outcome !== 'ACCEPTED') {
      await this.securityAudit.record({
        eventCategory: 'INVITATION_ACCEPT_FAILED',
        outcome: 'DENIED',
        reasonCode: `INVITATION_${outcomeRow.outcome}`,
        correlationId,
        userId: principal.userId,
        tenantId: outcomeRow.tenant_id,
        targetInvitationId: outcomeRow.invitation_id,
        resource: '/api/v1/invitations/accept',
      });

      switch (outcomeRow.outcome) {
        case 'USER_INACTIVE':
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'Your account must be active to accept an organization invitation.',
          });
        case 'EMAIL_NOT_VERIFIED':
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'Please verify your email address before accepting an invitation.',
          });
        case 'EMAIL_MISMATCH':
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'This invitation was issued to a different email address.',
          });
        case 'REVOKED':
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'This organization invitation has been revoked.',
          });
        case 'ALREADY_ACCEPTED':
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'This organization invitation has already been accepted.',
          });
        case 'ALREADY_MEMBER':
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'You already have a membership in this organization.',
          });
        case 'EXPIRED':
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_ERROR,
            message: 'This organization invitation has expired.',
          });
        case 'ORGANIZATION_INACTIVE':
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'The inviting organization is not active.',
          });
        case 'INVALID_ROLES':
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'One or more invited roles are no longer valid.',
          });
        default:
          throw new NotFoundException({
            code: ERROR_CODES.NOT_FOUND,
            message: 'Invitation token is invalid or unrecognized.',
          });
      }
    }

    const assignedRoles: OrganizationRoleBadge[] = parseRoleBadgesJson(
      outcomeRow.assigned_roles_json,
    );

    await this.securityAudit.record({
      eventCategory: 'INVITATION_ACCEPTED',
      outcome: 'ALLOWED',
      reasonCode: 'ORGANIZATION_INVITATION_ACCEPTED',
      correlationId,
      userId: principal.userId,
      tenantId: outcomeRow.tenant_id,
      membershipId: outcomeRow.membership_id,
      targetInvitationId: outcomeRow.invitation_id,
      metadata: {
        roleCount: assignedRoles.length,
      },
    });

    return {
      invitationId: outcomeRow.invitation_id!,
      tenantId: outcomeRow.tenant_id!,
      organizationName: outcomeRow.organization_name ?? 'Organization',
      organizationSlug: outcomeRow.organization_slug ?? '',
      membershipId: outcomeRow.membership_id!,
      assignedRoles,
      message: `Joined "${outcomeRow.organization_name ?? 'Organization'}" successfully.`,
    };
  }
}
