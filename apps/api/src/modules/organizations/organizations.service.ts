import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AuthStatePayload,
  type CreateOrganizationRequest,
  type CreateOrganizationResponse,
  ERROR_CODES,
  type ListOrganizationsQuery,
  type OrganizationDateFormat,
  type OrganizationDetail,
  type OrganizationListPayload,
  type OrganizationPowerUnit,
  type OrganizationRoleBadge,
  type OrganizationSettingsPayload,
  type OrganizationStatus,
  type OrganizationTemperatureUnit,
  type OrganizationType,
  type OrganizationWeekStartDay,
  SYSTEM_ROLE_SLUGS,
  type SlugAvailabilityPayload,
  type TransferOrganizationOwnershipRequest,
  type UpdateOrganizationRequest,
  type UpdateOrganizationSettingsRequest,
  type UpdateOrganizationStatusRequest,
  isReservedOrganizationSlug,
  normalizeOrganizationSlug,
} from '@dcam/contracts';
import type { Response } from 'express';
import { mapDatabaseError } from '../../database/database.utils.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  type PrismaTransactionClient,
  TenantTransactionService,
} from '../../database/tenant-transaction.service.js';
import type { MembershipStatus, RoleScope, TenantStatus } from '../../generated/prisma/enums.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type { AuthenticatedPrincipal } from '../../security/auth-principal.contract.js';
import {
  type AuthorizedTenantContext,
  isValidUuid,
} from '../../security/context/tenant-context.types.js';
import { TenantMembershipService } from '../../security/membership/tenant-membership.service.js';
import { RbacEvaluationService } from '../../security/rbac/rbac-evaluation.service.js';
import { AuthService } from '../auth/auth.service.js';
import { OrganizationNotificationService } from './notifications/organization-notification.service.js';

interface RawOrganizationListRow {
  id: string;
  name: string;
  slug: string;
  organization_code: string | null;
  organization_type: OrganizationType;
  logo_url: string | null;
  status: TenantStatus;
  owner_membership_id: string | null;
  created_at: Date;
  updated_at: Date;
  membership_id: string;
  membership_status: MembershipStatus;
  joined_at: Date | null;
  roles_json: string | OrganizationRoleBadge[];
  total_count: bigint | number;
}

interface RawTransferCandidateRow {
  membership_id: string;
  user_id: string;
  display_name: string;
  email: string;
}

interface RawVerifiedMembershipRow {
  membership_id: string;
  user_id: string;
  tenant_id: string;
  membership_status: MembershipStatus;
}

export interface OrganizationTransferCandidate {
  readonly membershipId: string;
  readonly displayName: string;
  readonly email: string;
}

function parseRolesJson(raw: string | OrganizationRoleBadge[]): OrganizationRoleBadge[] {
  if (typeof raw === 'string') {
    return JSON.parse(raw) as OrganizationRoleBadge[];
  }
  return Array.isArray(raw) ? raw : [];
}

function serializeSettings(row: {
  id: string;
  tenantId: string;
  timezone: string;
  defaultLocale: string;
  defaultCurrency: string;
  dateFormat: string;
  powerUnit: string;
  temperatureUnit: string;
  weekStartsOn: string;
  updatedAt: Date;
}): OrganizationSettingsPayload {
  return {
    id: row.id,
    tenantId: row.tenantId,
    timezone: row.timezone,
    defaultLocale: row.defaultLocale,
    defaultCurrency: row.defaultCurrency,
    dateFormat: row.dateFormat as OrganizationDateFormat,
    powerUnit: row.powerUnit as OrganizationPowerUnit,
    temperatureUnit: row.temperatureUnit as OrganizationTemperatureUnit,
    weekStartsOn: row.weekStartsOn as OrganizationWeekStartDay,
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly tenantTx: TenantTransactionService,
    private readonly tenantMembershipService: TenantMembershipService,
    private readonly rbacEvaluation: RbacEvaluationService,
    private readonly authService: AuthService,
    private readonly securityAudit: SecurityAuditService,
    private readonly notifications: OrganizationNotificationService,
  ) {}

  assertValidOrganizationUuid(organizationId: string): string {
    if (!isValidUuid(organizationId)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Organization identifier must be a valid UUID.',
        details: [{ field: 'organizationId', reason: 'Invalid UUID format.' }],
      });
    }
    return organizationId.toLowerCase();
  }

  private async assertRouteMatchesActiveContext(
    context: AuthorizedTenantContext,
    organizationId: string,
  ): Promise<string> {
    const normalizedParam = this.assertValidOrganizationUuid(organizationId);
    if (normalizedParam !== context.tenantId.toLowerCase()) {
      await this.securityAudit.record({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'ORGANIZATION_ROUTE_CONTEXT_MISMATCH',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        requestedTenantId: normalizedParam,
        membershipId: context.membershipId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Requested organization does not match your active authorized tenant context.',
      });
    }
    return normalizedParam;
  }

  async checkSlugAvailability(rawSlug: string): Promise<SlugAvailabilityPayload> {
    this.prismaService.ensureConfigured();
    const normalizedSlug = normalizeOrganizationSlug(rawSlug);
    const validFormat =
      normalizedSlug.length >= 3 &&
      normalizedSlug.length <= 63 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug);

    if (!validFormat) {
      return {
        normalizedSlug,
        validFormat: false,
        reserved: false,
        available: false,
        reason: 'Slug must be 3-63 lowercase letters, numbers, or single hyphens.',
      };
    }

    if (isReservedOrganizationSlug(normalizedSlug)) {
      return {
        normalizedSlug,
        validFormat: true,
        reserved: true,
        available: false,
        reason: 'This organization slug is reserved by the platform.',
      };
    }

    const rows = await this.prismaService.$queryRaw<Array<{ available: boolean }>>`
      SELECT public.dcam_check_organization_slug_available(${normalizedSlug}::text) AS available
    `;
    const available = Boolean(rows[0]?.available);

    return {
      normalizedSlug,
      validFormat: true,
      reserved: false,
      available,
      reason: available ? 'Slug is available.' : 'Slug is already in use by another organization.',
    };
  }

  async createOrganization(
    principal: AuthenticatedPrincipal,
    input: CreateOrganizationRequest,
    res: Response,
    correlationId: string,
  ): Promise<CreateOrganizationResponse> {
    this.prismaService.ensureConfigured();

    const user = await this.prismaService.user.findUnique({
      where: { id: principal.userId },
      select: { id: true, status: true, isPlatformAdmin: true },
    });

    if (!user || user.status !== 'ACTIVE') {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INACTIVE_USER_ORG_PROVISIONING',
        correlationId,
        userId: principal.userId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Your user account must be active and verified before creating an organization.',
      });
    }

    const slug = input.slug
      ? input.slug.trim().toLowerCase()
      : normalizeOrganizationSlug(input.name);
    if (slug.length < 3 || slug.length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Could not derive a valid organization slug; specify a custom URL slug.',
        details: [
          { field: 'slug', reason: 'Slug must be 3-63 lowercase alphanumeric characters.' },
        ],
      });
    }

    if (isReservedOrganizationSlug(slug)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'The chosen or derived organization slug is reserved by the platform.',
        details: [{ field: 'slug', reason: 'Reserved platform slug cannot be registered.' }],
      });
    }

    const slugAvailability = await this.checkSlugAvailability(slug);
    if (!slugAvailability.available) {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: 'An organization with this slug already exists.',
        details: [{ field: 'slug', reason: 'Slug is already taken.' }],
      });
    }

    const newTenantId = randomUUID();
    const newMembershipId = randomUUID();
    const newMembershipRoleId = randomUUID();
    const newSettingsId = randomUUID();

    try {
      await this.tenantTx.executeScopedVerificationTransaction(
        {
          userId: principal.userId,
          tenantId: newTenantId,
          correlationId,
        },
        async (tx) => {
          await tx.$queryRaw<Array<{ tenant_id: string; membership_id: string }>>`
            SELECT tenant_id, membership_id
            FROM public.dcam_provision_organization(
              CAST(${newTenantId} AS uuid),
              CAST(${newMembershipId} AS uuid),
              CAST(${newMembershipRoleId} AS uuid),
              CAST(${newSettingsId} AS uuid),
              CAST(${principal.userId} AS uuid),
              ${input.name.trim()}::varchar,
              ${slug}::varchar,
              CAST(${input.organizationType} AS "OrganizationType"),
              ${input.legalName ?? null}::varchar,
              ${input.organizationCode ?? null}::varchar,
              ${input.logoUrl ?? null}::varchar,
              ${input.description ?? null}::varchar,
              ${input.primaryEmail ?? null}::varchar,
              ${input.contactPhone ?? null}::varchar,
              ${input.website ?? null}::varchar,
              ${input.country ?? null}::varchar,
              ${input.state ?? null}::varchar,
              ${input.city ?? null}::varchar,
              ${input.postalCode ?? null}::varchar,
              ${input.businessAddress ?? null}::varchar,
              ${input.timezone}::varchar,
              ${input.defaultLocale}::varchar,
              CAST(${input.defaultCurrency} AS char(3)),
              ${input.dateFormat}::varchar
            )
          `;
        },
      );
    } catch (err) {
      const mapped = mapDatabaseError(err);
      if (mapped) {
        throw mapped;
      }
      throw err;
    }

    const authorizedContext = await this.tenantMembershipService.validateAndCreateContext({
      principal: {
        ...principal,
        userStatus: user.status,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      requestedTenantId: newTenantId,
      correlationId,
    });

    const organization = await this.loadOrganizationDetailInContext(authorizedContext);

    let authState: AuthStatePayload | null = null;
    if (input.activateInSession && principal.authSessionId) {
      authState = await this.authService.switchTenant(principal, newTenantId, res, correlationId);
    }

    await this.securityAudit.record({
      eventCategory: 'ORGANIZATION_CREATED',
      outcome: 'ALLOWED',
      reasonCode: 'ORGANIZATION_PROVISIONED',
      correlationId,
      userId: principal.userId,
      tenantId: newTenantId,
      membershipId: newMembershipId,
      resource: `/api/v1/organizations/${newTenantId}`,
      metadata: {
        slug,
        organizationType: input.organizationType,
      },
    });

    await this.notifications.publish({
      eventType: 'ORGANIZATION_CREATED',
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      actorUserId: principal.userId,
      correlationId,
      summary: `Organization "${organization.name}" was provisioned with active owner role.`,
    });

    return {
      organization,
      authState,
    };
  }

  async listAccessibleOrganizations(
    principal: AuthenticatedPrincipal,
    query: ListOrganizationsQuery,
  ): Promise<OrganizationListPayload> {
    this.prismaService.ensureConfigured();
    const effectiveIncludeArchived = Boolean(principal.isPlatformAdmin && query.includeArchived);
    const offset = (query.page - 1) * query.limit;

    const rows = await this.prismaService.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${principal.userId}, true)`;
      return tx.$queryRaw<RawOrganizationListRow[]>`
        SELECT
          id,
          name,
          slug,
          organization_code,
          organization_type::text,
          logo_url,
          status::text,
          owner_membership_id,
          created_at,
          updated_at,
          membership_id,
          membership_status::text,
          joined_at,
          roles_json,
          total_count
        FROM public.dcam_list_authenticated_user_organizations(
          ${query.search ?? null}::text,
          CAST(${query.status ?? null} AS "TenantStatus"),
          CAST(${query.organizationType ?? null} AS "OrganizationType"),
          ${effectiveIncludeArchived}::boolean,
          ${query.limit}::integer,
          ${offset}::integer
        )
      `;
    });

    const total = rows.length > 0 ? Number(rows[0]!.total_count) : 0;
    const items = rows.map((row) => {
      const roles = parseRolesJson(row.roles_json);
      const isOwner =
        row.owner_membership_id === row.membership_id ||
        roles.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER);

      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        organizationCode: row.organization_code,
        organizationType: row.organization_type,
        logoUrl: row.logo_url,
        status: row.status,
        membershipId: row.membership_id,
        membershipStatus: row.membership_status,
        joinedAt: row.joined_at ? new Date(row.joined_at).toISOString() : null,
        roles,
        isOwner,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      };
    });

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      hasMore: offset + items.length < total,
    };
  }

  async getOrganizationDetail(
    context: AuthorizedTenantContext,
    organizationId: string,
  ): Promise<OrganizationDetail> {
    await this.assertRouteMatchesActiveContext(context, organizationId);
    return this.loadOrganizationDetailInContext(context);
  }

  async updateOrganization(
    context: AuthorizedTenantContext,
    organizationId: string,
    input: UpdateOrganizationRequest,
  ): Promise<OrganizationDetail> {
    const targetOrgId = await this.assertRouteMatchesActiveContext(context, organizationId);

    const changedKeys = Object.keys(input).filter(
      (k) => input[k as keyof UpdateOrganizationRequest] !== undefined,
    );
    if (changedKeys.length === 0) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'At least one organization field must be provided for update.',
      });
    }

    if (input.slug !== undefined) {
      const current = await this.tenantTx.withTenantContext(context, async (tx) =>
        tx.tenant.findUnique({ where: { id: targetOrgId }, select: { slug: true } }),
      );
      if (current && input.slug !== current.slug) {
        const availability = await this.checkSlugAvailability(input.slug);
        if (!availability.available) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: availability.reason,
            details: [{ field: 'slug', reason: availability.reason }],
          });
        }
      }
    }

    try {
      await this.tenantTx.withTenantContext(context, async (tx) => {
        await tx.tenant.update({
          where: { id: targetOrgId },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.slug !== undefined ? { slug: input.slug } : {}),
            ...(input.organizationType !== undefined
              ? { organizationType: input.organizationType }
              : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
            ...(input.organizationCode !== undefined
              ? { organizationCode: input.organizationCode }
              : {}),
            ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
            ...(input.primaryEmail !== undefined ? { primaryEmail: input.primaryEmail } : {}),
            ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
            ...(input.website !== undefined ? { website: input.website } : {}),
            ...(input.country !== undefined ? { country: input.country } : {}),
            ...(input.state !== undefined ? { state: input.state } : {}),
            ...(input.city !== undefined ? { city: input.city } : {}),
            ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
            ...(input.businessAddress !== undefined
              ? { businessAddress: input.businessAddress }
              : {}),
          },
        });
      });
    } catch (err) {
      const mapped = mapDatabaseError(err);
      if (mapped) {
        throw mapped;
      }
      throw err;
    }

    await this.securityAudit.record({
      eventCategory: 'ORGANIZATION_PROFILE_UPDATED',
      outcome: 'ALLOWED',
      reasonCode: 'PROFILE_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: targetOrgId,
      membershipId: context.membershipId,
      resource: `/api/v1/organizations/${targetOrgId}`,
      metadata: {
        updatedFields: changedKeys.join(','),
      },
    });

    return this.loadOrganizationDetailInContext(context);
  }

  async getOrganizationSettings(
    context: AuthorizedTenantContext,
    organizationId: string,
  ): Promise<OrganizationSettingsPayload> {
    const targetOrgId = await this.assertRouteMatchesActiveContext(context, organizationId);

    const row = await this.tenantTx.withTenantContext(context, async (tx) =>
      this.ensureSettingsInTx(tx, targetOrgId),
    );

    return serializeSettings(row);
  }

  async updateOrganizationSettings(
    context: AuthorizedTenantContext,
    organizationId: string,
    input: UpdateOrganizationSettingsRequest,
  ): Promise<OrganizationSettingsPayload> {
    const targetOrgId = await this.assertRouteMatchesActiveContext(context, organizationId);

    const changedKeys = Object.keys(input).filter(
      (k) => input[k as keyof UpdateOrganizationSettingsRequest] !== undefined,
    );
    if (changedKeys.length === 0) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least one setting to update.',
      });
    }

    const { tenantSummary, updated } = await this.tenantTx.withTenantContext(
      context,
      async (tx) => {
        await this.ensureSettingsInTx(tx, targetOrgId);
        const settingsRow = await tx.organizationSettings.update({
          where: { tenantId: targetOrgId },
          data: {
            ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
            ...(input.defaultLocale !== undefined ? { defaultLocale: input.defaultLocale } : {}),
            ...(input.defaultCurrency !== undefined
              ? { defaultCurrency: input.defaultCurrency }
              : {}),
            ...(input.dateFormat !== undefined ? { dateFormat: input.dateFormat } : {}),
            ...(input.powerUnit !== undefined ? { powerUnit: input.powerUnit } : {}),
            ...(input.temperatureUnit !== undefined
              ? { temperatureUnit: input.temperatureUnit }
              : {}),
            ...(input.weekStartsOn !== undefined ? { weekStartsOn: input.weekStartsOn } : {}),
          },
        });
        const tenant = await tx.tenant.findUniqueOrThrow({
          where: { id: targetOrgId },
          select: { id: true, name: true, slug: true },
        });
        return { tenantSummary: tenant, updated: settingsRow };
      },
    );

    await this.securityAudit.record({
      eventCategory: 'ORGANIZATION_SETTINGS_UPDATED',
      outcome: 'ALLOWED',
      reasonCode: 'SETTINGS_UPDATED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: targetOrgId,
      membershipId: context.membershipId,
      resource: `/api/v1/organizations/${targetOrgId}/settings`,
      metadata: {
        updatedFields: changedKeys.join(','),
      },
    });

    await this.notifications.publish({
      eventType: 'ORGANIZATION_SETTINGS_UPDATED',
      organizationId: tenantSummary.id,
      organizationName: tenantSummary.name,
      organizationSlug: tenantSummary.slug,
      actorUserId: context.userId,
      correlationId: context.correlationId,
      summary: `Organization settings updated (${changedKeys.join(', ')}).`,
    });

    return serializeSettings(updated);
  }

  async updateOrganizationStatus(
    principal: AuthenticatedPrincipal,
    organizationId: string,
    input: UpdateOrganizationStatusRequest,
    correlationId: string,
  ): Promise<OrganizationDetail | { id: string; status: OrganizationStatus; updatedAt: string }> {
    this.prismaService.ensureConfigured();
    const targetOrgId = this.assertValidOrganizationUuid(organizationId);

    const user = await this.prismaService.user.findUnique({
      where: { id: principal.userId },
      select: { id: true, status: true, isPlatformAdmin: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Active authenticated user account required.',
      });
    }

    const isPlatformAdmin = Boolean(user.isPlatformAdmin);

    if (!isPlatformAdmin) {
      const authorizedContext = await this.tenantMembershipService.validateAndCreateContext({
        principal: {
          ...principal,
          userStatus: user.status,
          isPlatformAdmin: false,
        },
        requestedTenantId: targetOrgId,
        correlationId,
      });

      const evaluated = await this.rbacEvaluation.evaluateForContext(authorizedContext);
      const isOwnerRole = evaluated.roles.some(
        (r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER,
      );
      if (!evaluated.permissions.has('organization:settings:manage') || !isOwnerRole) {
        await this.securityAudit.record({
          eventCategory: 'AUTHORIZATION_FAILURE',
          outcome: 'DENIED',
          reasonCode: 'UNAUTHORIZED_LIFECYCLE_CHANGE',
          correlationId,
          userId: principal.userId,
          tenantId: targetOrgId,
          membershipId: authorizedContext.membershipId,
          metadata: { requestedStatus: input.status },
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message:
            'Only the organization owner or platform administrator may manage lifecycle status.',
        });
      }
    }

    const now = new Date();
    const transitionResult = await this.tenantTx.executeScopedVerificationTransaction(
      { userId: principal.userId, tenantId: targetOrgId, correlationId },
      async (tx) => {
        const tenant = await tx.tenant.findUnique({
          where: { id: targetOrgId },
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            ownerMembershipId: true,
            suspendedAt: true,
            archivedAt: true,
          },
        });

        if (!tenant) {
          throw new NotFoundException({
            code: ERROR_CODES.NOT_FOUND,
            message: 'Organization was not found.',
          });
        }

        if (tenant.status === 'ARCHIVED') {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message:
              'Archived organizations are retained for historical audit and cannot be changed.',
          });
        }

        if (tenant.status === input.status) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Organization is already ${input.status}.`,
          });
        }

        if (input.status === 'ARCHIVED' && !isPlatformAdmin) {
          await this.securityAudit.record({
            eventCategory: 'AUTHORIZATION_FAILURE',
            outcome: 'DENIED',
            reasonCode: 'PLATFORM_ADMIN_REQUIRED_FOR_ARCHIVAL',
            correlationId,
            userId: principal.userId,
            tenantId: targetOrgId,
          });
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'Organization archival requires an approved platform administrator process.',
          });
        }

        if (tenant.status === 'SUSPENDED' && input.status === 'ACTIVE' && !isPlatformAdmin) {
          await this.securityAudit.record({
            eventCategory: 'AUTHORIZATION_FAILURE',
            outcome: 'DENIED',
            reasonCode: 'SUSPENSION_BYPASS_FORBIDDEN',
            correlationId,
            userId: principal.userId,
            tenantId: targetOrgId,
          });
          throw new ForbiddenException({
            code: ERROR_CODES.FORBIDDEN,
            message: 'Suspended organizations can only be reactivated by platform administration.',
          });
        }

        const isAllowedTransition =
          (tenant.status === 'PROVISIONING' &&
            (input.status === 'ACTIVE' || input.status === 'ARCHIVED')) ||
          (tenant.status === 'ACTIVE' &&
            (input.status === 'SUSPENDED' || input.status === 'ARCHIVED')) ||
          (tenant.status === 'SUSPENDED' &&
            (input.status === 'ACTIVE' || input.status === 'ARCHIVED'));

        if (!isAllowedTransition) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: `Invalid organization lifecycle transition from ${tenant.status} to ${input.status}.`,
          });
        }

        if (
          tenant.status === 'PROVISIONING' &&
          input.status === 'ACTIVE' &&
          !tenant.ownerMembershipId
        ) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'Cannot activate organization without an assigned owner membership.',
          });
        }

        const updated = await tx.tenant.update({
          where: { id: targetOrgId },
          data: {
            status: input.status,
            suspendedAt:
              input.status === 'SUSPENDED'
                ? now
                : input.status === 'ACTIVE'
                  ? null
                  : tenant.suspendedAt,
            archivedAt: input.status === 'ARCHIVED' ? now : tenant.archivedAt,
          },
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            updatedAt: true,
          },
        });

        return {
          previousStatus: tenant.status,
          updated,
        };
      },
    );

    const category =
      input.status === 'SUSPENDED'
        ? 'ORGANIZATION_SUSPENDED'
        : input.status === 'ARCHIVED'
          ? 'ORGANIZATION_ARCHIVED'
          : 'ORGANIZATION_STATUS_CHANGED';

    await this.securityAudit.record({
      eventCategory: category,
      outcome: 'ALLOWED',
      reasonCode: `${transitionResult.previousStatus}_TO_${input.status}`,
      correlationId,
      userId: principal.userId,
      tenantId: targetOrgId,
      resource: `/api/v1/organizations/${targetOrgId}/status`,
      metadata: {
        previousStatus: transitionResult.previousStatus,
        nextStatus: input.status,
        reason: input.reason,
        actorScope: isPlatformAdmin ? 'PLATFORM_ADMIN' : 'ORGANIZATION_OWNER',
      },
    });

    await this.notifications.publish({
      eventType:
        input.status === 'SUSPENDED'
          ? 'ORGANIZATION_SUSPENDED'
          : input.status === 'ARCHIVED'
            ? 'ORGANIZATION_ARCHIVED'
            : 'ORGANIZATION_STATUS_CHANGED',
      organizationId: transitionResult.updated.id,
      organizationName: transitionResult.updated.name,
      organizationSlug: transitionResult.updated.slug,
      actorUserId: principal.userId,
      correlationId,
      summary: `Organization "${transitionResult.updated.name}" status changed from ${transitionResult.previousStatus} to ${input.status}.`,
    });

    if (input.status === 'ACTIVE') {
      try {
        const ctx = await this.tenantMembershipService.validateAndCreateContext({
          principal: { ...principal, userStatus: 'ACTIVE', isPlatformAdmin },
          requestedTenantId: targetOrgId,
          correlationId,
        });
        return this.loadOrganizationDetailInContext(ctx);
      } catch {
        // Platform admin without tenant membership returns lightweight lifecycle summary.
      }
    }

    return {
      id: transitionResult.updated.id,
      status: transitionResult.updated.status as OrganizationStatus,
      updatedAt: transitionResult.updated.updatedAt.toISOString(),
    };
  }

  async listTransferCandidates(
    context: AuthorizedTenantContext,
    organizationId: string,
  ): Promise<OrganizationTransferCandidate[]> {
    await this.assertRouteMatchesActiveContext(context, organizationId);
    const evaluated = await this.rbacEvaluation.evaluateForContext(context);
    const isOwner = evaluated.roles.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER);
    if (!isOwner) {
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Only the current organization owner can inspect ownership transfer candidates.',
      });
    }

    const rows = await this.tenantTx.withTenantContext(
      context,
      async (tx) =>
        tx.$queryRaw<RawTransferCandidateRow[]>`
        SELECT membership_id, user_id, display_name, email
        FROM public.dcam_list_active_org_transfer_candidates()
      `,
    );

    return rows.map((row) => ({
      membershipId: row.membership_id,
      displayName: row.display_name,
      email: row.email,
    }));
  }

  async transferOwnership(
    context: AuthorizedTenantContext,
    organizationId: string,
    input: TransferOrganizationOwnershipRequest,
  ): Promise<OrganizationDetail> {
    const targetOrgId = await this.assertRouteMatchesActiveContext(context, organizationId);
    const evaluatedCaller = await this.rbacEvaluation.evaluateForContext(context);
    const callerIsOwnerRole = evaluatedCaller.roles.some(
      (r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER,
    );

    if (!callerIsOwnerRole) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'NON_OWNER_OWNERSHIP_TRANSFER_ATTEMPT',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: targetOrgId,
        membershipId: context.membershipId,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Only the active organization owner may transfer organization ownership.',
      });
    }

    const normalizedTargetMembershipId = input.targetMembershipId.toLowerCase();
    if (normalizedTargetMembershipId === context.membershipId.toLowerCase()) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Target membership is already the current organization owner.',
        details: [{ field: 'targetMembershipId', reason: 'Select another active member.' }],
      });
    }

    const orgMeta = await this.tenantTx.withTenantContext(context, async (tx) => {
      const tenant = await tx.tenant.findUniqueOrThrow({
        where: { id: targetOrgId },
        select: { id: true, name: true, slug: true, ownerMembershipId: true, status: true },
      });

      if (tenant.ownerMembershipId && tenant.ownerMembershipId !== context.membershipId) {
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Only the designated organization owner can transfer ownership.',
        });
      }

      if (input.confirmationSlug.trim().toLowerCase() !== tenant.slug) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Confirmation slug does not match this organization.',
          details: [{ field: 'confirmationSlug', reason: 'Type the exact organization slug.' }],
        });
      }

      const verifiedRows = await tx.$queryRaw<RawVerifiedMembershipRow[]>`
        SELECT membership_id, user_id, tenant_id, membership_status::text
        FROM public.dcam_verify_tenant_membership_in_active_tenant(CAST(${normalizedTargetMembershipId} AS uuid))
      `;

      const targetMembership = verifiedRows[0];
      if (!targetMembership || targetMembership.tenant_id !== targetOrgId) {
        await this.securityAudit.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'INVALID_TRANSFER_TARGET_MEMBERSHIP',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: targetOrgId,
          membershipId: context.membershipId,
          metadata: { targetMembershipId: normalizedTargetMembershipId },
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Target membership does not belong to this organization.',
        });
      }

      if (targetMembership.membership_status !== 'ACTIVE') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Target user must hold an ACTIVE membership before receiving ownership.',
        });
      }

      const targetUser = await tx.user.findUnique({
        where: { id: targetMembership.user_id },
        select: { id: true, status: true },
      });
      if (!targetUser || targetUser.status !== 'ACTIVE') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'Target user account must be ACTIVE to become organization owner.',
        });
      }

      const ownerRole = await tx.role.findFirst({
        where: { slug: SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER, isSystemRole: true },
        select: { id: true },
      });
      const adminRole = await tx.role.findFirst({
        where: { slug: SYSTEM_ROLE_SLUGS.ORGANIZATION_ADMIN, isSystemRole: true },
        select: { id: true },
      });

      if (!ownerRole || !adminRole) {
        throw new Error('Required RBAC system roles are missing.');
      }

      // Grant Organization Owner role to target membership if not yet assigned.
      const existingTargetRoles = await tx.membershipRole.findMany({
        where: { tenantId: targetOrgId, membershipId: normalizedTargetMembershipId },
        select: { roleId: true },
      });
      if (!existingTargetRoles.some((r) => r.roleId === ownerRole.id)) {
        await tx.membershipRole.create({
          data: {
            tenantId: targetOrgId,
            membershipId: normalizedTargetMembershipId,
            roleId: ownerRole.id,
            assignedByUserId: context.userId,
          },
        });
      }

      // Demote previous owner role -> Organization Administrator while preserving active membership history.
      const existingCallerRoles = await tx.membershipRole.findMany({
        where: { tenantId: targetOrgId, membershipId: context.membershipId },
        select: { id: true, roleId: true },
      });
      const callerOwnerRoleRow = existingCallerRoles.find((r) => r.roleId === ownerRole.id);
      if (!existingCallerRoles.some((r) => r.roleId === adminRole.id)) {
        await tx.membershipRole.create({
          data: {
            tenantId: targetOrgId,
            membershipId: context.membershipId,
            roleId: adminRole.id,
            assignedByUserId: context.userId,
          },
        });
      }
      if (callerOwnerRoleRow) {
        await tx.membershipRole.deleteMany({
          where: {
            tenantId: targetOrgId,
            membershipId: context.membershipId,
            roleId: ownerRole.id,
          },
        });
      }

      await tx.tenant.update({
        where: { id: targetOrgId },
        data: { ownerMembershipId: normalizedTargetMembershipId },
      });

      return {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        previousOwnerMembershipId: context.membershipId,
        newOwnerMembershipId: normalizedTargetMembershipId,
      };
    });

    await this.securityAudit.record({
      eventCategory: 'ORGANIZATION_OWNERSHIP_TRANSFERRED',
      outcome: 'ALLOWED',
      reasonCode: 'OWNERSHIP_TRANSFERRED',
      correlationId: context.correlationId,
      userId: context.userId,
      tenantId: targetOrgId,
      membershipId: context.membershipId,
      resource: `/api/v1/organizations/${targetOrgId}/ownership/transfer`,
      metadata: {
        previousOwnerMembershipId: orgMeta.previousOwnerMembershipId,
        newOwnerMembershipId: orgMeta.newOwnerMembershipId,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });

    await this.notifications.publish({
      eventType: 'ORGANIZATION_OWNERSHIP_TRANSFERRED',
      organizationId: orgMeta.id,
      organizationName: orgMeta.name,
      organizationSlug: orgMeta.slug,
      actorUserId: context.userId,
      correlationId: context.correlationId,
      summary: `Ownership of "${orgMeta.name}" transferred from membership ${orgMeta.previousOwnerMembershipId} to ${orgMeta.newOwnerMembershipId}.`,
    });

    return this.loadOrganizationDetailInContext(context);
  }

  private async ensureSettingsInTx(tx: PrismaTransactionClient, tenantId: string) {
    const existing = await tx.organizationSettings.findUnique({
      where: { tenantId },
    });
    if (existing) {
      return existing;
    }
    return tx.organizationSettings.create({
      data: {
        tenantId,
        timezone: 'UTC',
        defaultLocale: 'en-US',
        defaultCurrency: 'USD',
        dateFormat: 'YYYY-MM-DD',
        powerUnit: 'kW',
        temperatureUnit: 'C',
        weekStartsOn: 'MONDAY',
      },
    });
  }

  private async loadOrganizationDetailInContext(
    context: AuthorizedTenantContext,
  ): Promise<OrganizationDetail> {
    const { tenant, settings } = await this.tenantTx.withTenantContext(context, async (tx) => {
      const tenantRow = await tx.tenant.findUnique({
        where: { id: context.tenantId },
      });
      if (!tenantRow) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Organization was not found.',
        });
      }
      const settingsRow = await this.ensureSettingsInTx(tx, context.tenantId);
      return { tenant: tenantRow, settings: settingsRow };
    });

    const evaluated = await this.rbacEvaluation.evaluateForContext(context);
    const roles: OrganizationRoleBadge[] = evaluated.roles.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      scope: r.scope as RoleScope,
    }));

    return {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      legalName: tenant.legalName,
      organizationCode: tenant.organizationCode,
      organizationType: tenant.organizationType,
      logoUrl: tenant.logoUrl,
      description: tenant.description,
      primaryEmail: tenant.primaryEmail,
      contactPhone: tenant.contactPhone,
      website: tenant.website,
      country: tenant.country,
      state: tenant.state,
      city: tenant.city,
      postalCode: tenant.postalCode,
      businessAddress: tenant.businessAddress,
      status: tenant.status,
      ownerMembershipId: tenant.ownerMembershipId,
      suspendedAt: tenant.suspendedAt ? tenant.suspendedAt.toISOString() : null,
      archivedAt: tenant.archivedAt ? tenant.archivedAt.toISOString() : null,
      createdAt: tenant.createdAt.toISOString(),
      updatedAt: tenant.updatedAt.toISOString(),
      callerMembership: {
        membershipId: context.membershipId,
        membershipStatus: context.membershipStatus as MembershipStatus,
        joinedAt: context.joinedAt ? context.joinedAt.toISOString() : null,
        isOwner:
          tenant.ownerMembershipId === context.membershipId ||
          roles.some((r) => r.slug === SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER),
        roles,
        permissions: [...evaluated.permissions],
      },
      settings: serializeSettings(settings),
    };
  }
}
