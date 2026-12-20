import { z } from 'zod';
import { createApiSuccessSchema } from './api-response.js';
import { EmailSchema } from './auth.js';
import { OrganizationRoleBadgeSchema } from './organizations.js';
import { PermissionSummarySchema, RoleSummarySchema } from './rbac.js';

export const INVITATION_STATUSES = ['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const INVITATION_DELIVERY_MODES = [
  'provider',
  'queue_enqueued',
  'development_sink',
  'unconfigured',
] as const;
export type InvitationDeliveryMode = (typeof INVITATION_DELIVERY_MODES)[number];

export const MEMBER_SORT_FIELDS = [
  'displayName',
  'email',
  'joinedAt',
  'createdAt',
  'lastActivityAt',
] as const;
export type MemberSortField = (typeof MEMBER_SORT_FIELDS)[number];

export const MEMBER_LIFECYCLE_STATUSES = ['ACTIVE', 'SUSPENDED', 'REVOKED'] as const;
export type MemberLifecycleTargetStatus = (typeof MEMBER_LIFECYCLE_STATUSES)[number];

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  return value;
}

export const ListOrganizationMembersQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(
      emptyToUndefined,
      z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED']).optional(),
    ),
    roleId: z.preprocess(emptyToUndefined, z.uuid('Invalid role identifier.').optional()),
    roleSlug: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
    sortBy: z.enum(MEMBER_SORT_FIELDS).default('displayName'),
    sortOrder: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListOrganizationMembersQuery = z.infer<typeof ListOrganizationMembersQuerySchema>;

export const OrganizationAuditEventItemSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  actorUserId: z.uuid().nullable(),
  actorDisplayName: z.string().nullable(),
  targetMembershipId: z.uuid().nullable(),
  targetRoleId: z.uuid().nullable(),
  targetInvitationId: z.uuid().nullable(),
  eventCategory: z.string(),
  outcome: z.enum(['ALLOWED', 'DENIED', 'ERROR']),
  reasonCode: z.string(),
  correlationId: z.string(),
  resource: z.string().nullable(),
  metadata: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .nullable(),
  createdAt: z.string(),
});

export type OrganizationAuditEventItem = z.infer<typeof OrganizationAuditEventItemSchema>;

export const OrganizationAuditListPayloadSchema = z.object({
  items: z.array(OrganizationAuditEventItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type OrganizationAuditListPayload = z.infer<typeof OrganizationAuditListPayloadSchema>;

export const OrganizationMemberSummarySchema = z.object({
  membershipId: z.uuid(),
  userId: z.uuid(),
  displayName: z.string(),
  email: z.string(),
  userStatus: z.enum(['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED']),
  membershipStatus: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED']),
  isOwner: z.boolean(),
  roles: z.array(OrganizationRoleBadgeSchema),
  joinedAt: z.string().nullable(),
  lastActivityAt: z.string().nullable(),
  createdAt: z.string(),
});

export type OrganizationMemberSummary = z.infer<typeof OrganizationMemberSummarySchema>;

export const OrganizationMemberDetailSchema = OrganizationMemberSummarySchema.extend({
  emailVerifiedAt: z.string().nullable(),
  effectivePermissions: z.array(z.string()),
  recentActivity: z.array(OrganizationAuditEventItemSchema),
});

export type OrganizationMemberDetail = z.infer<typeof OrganizationMemberDetailSchema>;

export const OrganizationMembersListPayloadSchema = z.object({
  items: z.array(OrganizationMemberSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type OrganizationMembersListPayload = z.infer<typeof OrganizationMembersListPayloadSchema>;

export const UpdateMemberStatusRequestSchema = z
  .object({
    status: z.enum(MEMBER_LIFECYCLE_STATUSES, {
      error: 'Select ACTIVE, SUSPENDED, or REVOKED status.',
    }),
    reason: z
      .string()
      .trim()
      .min(5, 'Audit reason must be at least 5 characters.')
      .max(500, 'Audit reason must not exceed 500 characters.'),
  })
  .strict();

export type UpdateMemberStatusRequest = z.infer<typeof UpdateMemberStatusRequestSchema>;

export const CreateOrganizationInvitationRequestSchema = z
  .object({
    email: EmailSchema,
    roleIds: z
      .array(z.uuid('Each selected role must be a valid UUID.'))
      .min(1, 'Select at least one role for the invited user.')
      .max(10, 'Select at most 10 roles per invitation.'),
    message: z
      .string()
      .optional()
      .transform((val) => {
        if (val === undefined) return undefined;
        const trimmed = val.trim();
        return trimmed === '' ? undefined : trimmed;
      })
      .pipe(z.string().max(500, 'Invitation note must not exceed 500 characters.').optional()),
  })
  .strict();

export type CreateOrganizationInvitationRequest = z.infer<
  typeof CreateOrganizationInvitationRequestSchema
>;
export type CreateOrganizationInvitationFormInput = z.input<
  typeof CreateOrganizationInvitationRequestSchema
>;

export const ListOrganizationInvitationsQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(INVITATION_STATUSES).optional()),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListOrganizationInvitationsQuery = z.infer<
  typeof ListOrganizationInvitationsQuerySchema
>;

export const AcceptOrganizationInvitationRequestSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(16, 'Invitation token is invalid.')
      .max(512, 'Invitation token format is invalid.'),
  })
  .strict();

export type AcceptOrganizationInvitationRequest = z.infer<
  typeof AcceptOrganizationInvitationRequestSchema
>;

export const OrganizationInvitationSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  tenantName: z.string().optional(),
  tenantSlug: z.string().optional(),
  normalizedEmail: z.string(),
  status: z.enum(INVITATION_STATUSES),
  roles: z.array(OrganizationRoleBadgeSchema),
  invitedByDisplayName: z.string().nullable(),
  message: z.string().nullable(),
  deliveryMode: z.enum(INVITATION_DELIVERY_MODES),
  resendCount: z.number().int().nonnegative(),
  expiresAt: z.string(),
  acceptedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  lastSentAt: z.string().nullable(),
  createdAt: z.string(),
});

export type OrganizationInvitationSummary = z.infer<typeof OrganizationInvitationSummarySchema>;

export const OrganizationInvitationsListPayloadSchema = z.object({
  items: z.array(OrganizationInvitationSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type OrganizationInvitationsListPayload = z.infer<
  typeof OrganizationInvitationsListPayloadSchema
>;

export const AcceptOrganizationInvitationPayloadSchema = z.object({
  invitationId: z.uuid(),
  tenantId: z.uuid(),
  organizationName: z.string(),
  organizationSlug: z.string(),
  membershipId: z.uuid(),
  assignedRoles: z.array(OrganizationRoleBadgeSchema),
  message: z.string(),
});

export type AcceptOrganizationInvitationPayload = z.infer<
  typeof AcceptOrganizationInvitationPayloadSchema
>;

export const OrganizationRoleSummarySchema = RoleSummarySchema.extend({
  assignedMemberCount: z.number().int().nonnegative(),
});

export type OrganizationRoleSummary = z.infer<typeof OrganizationRoleSummarySchema>;

export const UpdateCustomRoleRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().min(4).max(500).optional(),
    permissionKeys: z.array(z.string().min(3)).min(1).optional(),
  })
  .strict();

export type UpdateCustomRoleRequest = z.infer<typeof UpdateCustomRoleRequestSchema>;

export const DeleteCustomRoleQuerySchema = z
  .object({
    migrateToRoleId: z.preprocess(
      emptyToUndefined,
      z.uuid('Migration role identifier must be a valid UUID.').optional(),
    ),
  })
  .strict();

export type DeleteCustomRoleQuery = z.infer<typeof DeleteCustomRoleQuerySchema>;

export const DeleteCustomRoleResponseSchema = z.object({
  deletedRoleId: z.uuid(),
  migratedMembershipCount: z.number().int().nonnegative(),
  migratedToRoleId: z.uuid().nullable(),
});

export type DeleteCustomRoleResponse = z.infer<typeof DeleteCustomRoleResponseSchema>;

export const OrganizationPermissionsPayloadSchema = z.object({
  catalog: z.array(PermissionSummarySchema),
  delegablePermissionKeys: z.array(z.string()),
  callerIsOwner: z.boolean(),
});

export type OrganizationPermissionsPayload = z.infer<typeof OrganizationPermissionsPayloadSchema>;

export const ListOrganizationAuditQuerySchema = z
  .object({
    eventCategory: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListOrganizationAuditQuery = z.infer<typeof ListOrganizationAuditQuerySchema>;

export const OrganizationMembersListApiResponseSchema = createApiSuccessSchema(
  OrganizationMembersListPayloadSchema,
);
export const OrganizationMemberDetailApiResponseSchema = createApiSuccessSchema(
  OrganizationMemberDetailSchema,
);
export const OrganizationMemberAuditListApiResponseSchema = createApiSuccessSchema(
  OrganizationAuditListPayloadSchema,
);
export const OrganizationInvitationsListApiResponseSchema = createApiSuccessSchema(
  OrganizationInvitationsListPayloadSchema,
);
export const OrganizationInvitationApiResponseSchema = createApiSuccessSchema(
  OrganizationInvitationSummarySchema,
);
export const AcceptOrganizationInvitationApiResponseSchema = createApiSuccessSchema(
  AcceptOrganizationInvitationPayloadSchema,
);
export const PendingInvitationsMineApiResponseSchema = createApiSuccessSchema(
  z.array(OrganizationInvitationSummarySchema),
);
export const OrganizationRolesListApiResponseSchema = createApiSuccessSchema(
  z.array(OrganizationRoleSummarySchema),
);
export const OrganizationRoleDetailApiResponseSchema = createApiSuccessSchema(
  OrganizationRoleSummarySchema,
);
export const CreateCustomRoleApiResponseSchema = createApiSuccessSchema(RoleSummarySchema);
export const DeleteCustomRoleApiResponseSchema = createApiSuccessSchema(
  DeleteCustomRoleResponseSchema,
);
export const OrganizationPermissionsApiResponseSchema = createApiSuccessSchema(
  OrganizationPermissionsPayloadSchema,
);
export const MembershipRolesUpdatedApiResponseSchema = createApiSuccessSchema(
  z.object({
    membershipId: z.uuid(),
    assignedRoleIds: z.array(z.uuid()),
  }),
);
