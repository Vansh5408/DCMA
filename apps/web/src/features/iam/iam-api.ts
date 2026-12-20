import {
  AcceptOrganizationInvitationApiResponseSchema,
  type AcceptOrganizationInvitationPayload,
  type AcceptOrganizationInvitationRequest,
  type AssignMembershipRolesRequest,
  CreateCustomRoleApiResponseSchema,
  type CreateCustomRoleRequest,
  type CreateOrganizationInvitationRequest,
  DeleteCustomRoleApiResponseSchema,
  type DeleteCustomRoleResponse,
  type ListOrganizationAuditQuery,
  type ListOrganizationInvitationsQuery,
  type ListOrganizationMembersQuery,
  MembershipRolesUpdatedApiResponseSchema,
  type OrganizationAuditListPayload,
  OrganizationInvitationApiResponseSchema,
  type OrganizationInvitationSummary,
  OrganizationInvitationsListApiResponseSchema,
  type OrganizationInvitationsListPayload,
  OrganizationMemberAuditListApiResponseSchema,
  type OrganizationMemberDetail,
  OrganizationMemberDetailApiResponseSchema,
  OrganizationMembersListApiResponseSchema,
  type OrganizationMembersListPayload,
  OrganizationPermissionsApiResponseSchema,
  type OrganizationPermissionsPayload,
  OrganizationRoleDetailApiResponseSchema,
  type OrganizationRoleSummary,
  OrganizationRolesListApiResponseSchema,
  PendingInvitationsMineApiResponseSchema,
  type RoleSummary,
  type UpdateCustomRoleRequest,
  type UpdateMemberStatusRequest,
} from '@dcam/contracts';
import { apiRequest } from '@/lib/api-client';

export const iamKeys = {
  all: ['iam'] as const,
  members: (orgId: string, query: Partial<ListOrganizationMembersQuery>) =>
    ['iam', 'members', orgId, query] as const,
  memberDetail: (orgId: string, membershipId: string) =>
    ['iam', 'member-detail', orgId, membershipId] as const,
  memberAudit: (orgId: string, membershipId: string, query: Partial<ListOrganizationAuditQuery>) =>
    ['iam', 'member-audit', orgId, membershipId, query] as const,
  orgAudit: (orgId: string, query: Partial<ListOrganizationAuditQuery>) =>
    ['iam', 'org-audit', orgId, query] as const,
  invitations: (orgId: string, query: Partial<ListOrganizationInvitationsQuery>) =>
    ['iam', 'invitations', orgId, query] as const,
  pendingMine: () => ['iam', 'invitations', 'mine'] as const,
  roles: (orgId: string) => ['iam', 'roles', orgId] as const,
  roleDetail: (orgId: string, roleId: string) => ['iam', 'role-detail', orgId, roleId] as const,
  permissions: (orgId: string) => ['iam', 'permissions', orgId] as const,
};

export function fetchOrganizationMembers(
  organizationId: string,
  query: Partial<ListOrganizationMembersQuery> = {},
  signal?: AbortSignal,
): Promise<OrganizationMembersListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.roleId) params.set('roleId', query.roleId);
  if (query.roleSlug) params.set('roleSlug', query.roleSlug);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortOrder) params.set('sortOrder', query.sortOrder);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));

  const qs = params.toString();
  const path = qs
    ? `/api/v1/organizations/${organizationId}/members?${qs}`
    : `/api/v1/organizations/${organizationId}/members`;

  return apiRequest<OrganizationMembersListPayload>(path, {
    method: 'GET',
    responseSchema: OrganizationMembersListApiResponseSchema,
    signal,
  });
}

export function fetchOrganizationMemberDetail(
  organizationId: string,
  membershipId: string,
  signal?: AbortSignal,
): Promise<OrganizationMemberDetail> {
  return apiRequest<OrganizationMemberDetail>(
    `/api/v1/organizations/${organizationId}/members/${membershipId}`,
    {
      method: 'GET',
      responseSchema: OrganizationMemberDetailApiResponseSchema,
      signal,
    },
  );
}

export function fetchOrganizationMemberAudit(
  organizationId: string,
  membershipId: string,
  query: Partial<ListOrganizationAuditQuery> = {},
  signal?: AbortSignal,
): Promise<OrganizationAuditListPayload> {
  const params = new URLSearchParams();
  if (query.eventCategory) params.set('eventCategory', query.eventCategory);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs
    ? `/api/v1/organizations/${organizationId}/members/${membershipId}/audit?${qs}`
    : `/api/v1/organizations/${organizationId}/members/${membershipId}/audit`;

  return apiRequest<OrganizationAuditListPayload>(path, {
    method: 'GET',
    responseSchema: OrganizationMemberAuditListApiResponseSchema,
    signal,
  });
}

export function fetchOrganizationAccessHistory(
  organizationId: string,
  query: Partial<ListOrganizationAuditQuery> = {},
  signal?: AbortSignal,
): Promise<OrganizationAuditListPayload> {
  const params = new URLSearchParams();
  if (query.eventCategory) params.set('eventCategory', query.eventCategory);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs
    ? `/api/v1/organizations/${organizationId}/access-history?${qs}`
    : `/api/v1/organizations/${organizationId}/access-history`;

  return apiRequest<OrganizationAuditListPayload>(path, {
    method: 'GET',
    responseSchema: OrganizationMemberAuditListApiResponseSchema,
    signal,
  });
}

export function assignMemberRoles(
  organizationId: string,
  membershipId: string,
  input: AssignMembershipRolesRequest,
): Promise<{ membershipId: string; assignedRoleIds: string[] }> {
  return apiRequest<{ membershipId: string; assignedRoleIds: string[] }>(
    `/api/v1/organizations/${organizationId}/members/${membershipId}/roles`,
    {
      method: 'PUT',
      body: input,
      responseSchema: MembershipRolesUpdatedApiResponseSchema,
    },
  );
}

export function updateMemberStatus(
  organizationId: string,
  membershipId: string,
  input: UpdateMemberStatusRequest,
): Promise<OrganizationMemberDetail> {
  return apiRequest<OrganizationMemberDetail>(
    `/api/v1/organizations/${organizationId}/members/${membershipId}/status`,
    {
      method: 'PATCH',
      body: input,
      responseSchema: OrganizationMemberDetailApiResponseSchema,
    },
  );
}

export function fetchOrganizationInvitations(
  organizationId: string,
  query: Partial<ListOrganizationInvitationsQuery> = {},
  signal?: AbortSignal,
): Promise<OrganizationInvitationsListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs
    ? `/api/v1/organizations/${organizationId}/invitations?${qs}`
    : `/api/v1/organizations/${organizationId}/invitations`;

  return apiRequest<OrganizationInvitationsListPayload>(path, {
    method: 'GET',
    responseSchema: OrganizationInvitationsListApiResponseSchema,
    signal,
  });
}

export function createOrganizationInvitation(
  organizationId: string,
  input: CreateOrganizationInvitationRequest,
): Promise<OrganizationInvitationSummary> {
  return apiRequest<OrganizationInvitationSummary>(
    `/api/v1/organizations/${organizationId}/invitations`,
    {
      method: 'POST',
      body: input,
      responseSchema: OrganizationInvitationApiResponseSchema,
    },
  );
}

export function resendOrganizationInvitation(
  organizationId: string,
  invitationId: string,
): Promise<OrganizationInvitationSummary> {
  return apiRequest<OrganizationInvitationSummary>(
    `/api/v1/organizations/${organizationId}/invitations/${invitationId}/resend`,
    {
      method: 'POST',
      responseSchema: OrganizationInvitationApiResponseSchema,
    },
  );
}

export function revokeOrganizationInvitation(
  organizationId: string,
  invitationId: string,
): Promise<OrganizationInvitationSummary> {
  return apiRequest<OrganizationInvitationSummary>(
    `/api/v1/organizations/${organizationId}/invitations/${invitationId}`,
    {
      method: 'DELETE',
      responseSchema: OrganizationInvitationApiResponseSchema,
    },
  );
}

export function fetchMyPendingInvitations(
  signal?: AbortSignal,
): Promise<OrganizationInvitationSummary[]> {
  return apiRequest<OrganizationInvitationSummary[]>('/api/v1/invitations/mine', {
    method: 'GET',
    responseSchema: PendingInvitationsMineApiResponseSchema,
    signal,
  });
}

export function acceptOrganizationInvitation(
  input: AcceptOrganizationInvitationRequest,
): Promise<AcceptOrganizationInvitationPayload> {
  return apiRequest<AcceptOrganizationInvitationPayload>('/api/v1/invitations/accept', {
    method: 'POST',
    body: input,
    responseSchema: AcceptOrganizationInvitationApiResponseSchema,
  });
}

export function fetchOrganizationRoles(
  organizationId: string,
  signal?: AbortSignal,
): Promise<OrganizationRoleSummary[]> {
  return apiRequest<OrganizationRoleSummary[]>(`/api/v1/organizations/${organizationId}/roles`, {
    method: 'GET',
    responseSchema: OrganizationRolesListApiResponseSchema,
    signal,
  });
}

export function fetchOrganizationRoleDetail(
  organizationId: string,
  roleId: string,
  signal?: AbortSignal,
): Promise<OrganizationRoleSummary> {
  return apiRequest<OrganizationRoleSummary>(
    `/api/v1/organizations/${organizationId}/roles/${roleId}`,
    {
      method: 'GET',
      responseSchema: OrganizationRoleDetailApiResponseSchema,
      signal,
    },
  );
}

export function fetchOrganizationPermissions(
  organizationId: string,
  signal?: AbortSignal,
): Promise<OrganizationPermissionsPayload> {
  return apiRequest<OrganizationPermissionsPayload>(
    `/api/v1/organizations/${organizationId}/permissions`,
    {
      method: 'GET',
      responseSchema: OrganizationPermissionsApiResponseSchema,
      signal,
    },
  );
}

export function createOrganizationRole(
  organizationId: string,
  input: CreateCustomRoleRequest,
): Promise<RoleSummary> {
  return apiRequest<RoleSummary>(`/api/v1/organizations/${organizationId}/roles`, {
    method: 'POST',
    body: input,
    responseSchema: CreateCustomRoleApiResponseSchema,
  });
}

export function updateOrganizationRole(
  organizationId: string,
  roleId: string,
  input: UpdateCustomRoleRequest,
): Promise<OrganizationRoleSummary> {
  return apiRequest<OrganizationRoleSummary>(
    `/api/v1/organizations/${organizationId}/roles/${roleId}`,
    {
      method: 'PATCH',
      body: input,
      responseSchema: OrganizationRoleDetailApiResponseSchema,
    },
  );
}

export function deleteOrganizationRole(
  organizationId: string,
  roleId: string,
  migrateToRoleId?: string,
): Promise<DeleteCustomRoleResponse> {
  const qs = migrateToRoleId ? `?${new URLSearchParams({ migrateToRoleId }).toString()}` : '';
  return apiRequest<DeleteCustomRoleResponse>(
    `/api/v1/organizations/${organizationId}/roles/${roleId}${qs}`,
    {
      method: 'DELETE',
      responseSchema: DeleteCustomRoleApiResponseSchema,
    },
  );
}
