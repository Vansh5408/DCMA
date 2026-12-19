import {
  CreateOrganizationApiResponseSchema,
  type CreateOrganizationRequest,
  type CreateOrganizationResponse,
  type ListOrganizationsQuery,
  type OrganizationDetail,
  OrganizationDetailApiResponseSchema,
  OrganizationListApiResponseSchema,
  type OrganizationListPayload,
  OrganizationSettingsApiResponseSchema,
  type OrganizationSettingsPayload,
  type OrganizationStatusSummary,
  OrganizationStatusTransitionApiResponseSchema,
  type OrganizationTransferCandidate,
  OrganizationTransferCandidatesApiResponseSchema,
  SlugAvailabilityApiResponseSchema,
  type SlugAvailabilityPayload,
  type TransferOrganizationOwnershipRequest,
  type UpdateOrganizationRequest,
  type UpdateOrganizationSettingsRequest,
  type UpdateOrganizationStatusRequest,
} from '@dcam/contracts';
import { AuthStateApiResponseSchema, type AuthStatePayload } from '@dcam/contracts';
import { apiRequest } from '@/lib/api-client';

export const organizationKeys = {
  all: ['organizations'] as const,
  list: (query: Partial<ListOrganizationsQuery>) => ['organizations', 'list', query] as const,
  detail: (organizationId: string) => ['organizations', 'detail', organizationId] as const,
  settings: (organizationId: string) => ['organizations', 'settings', organizationId] as const,
  slugAvailability: (slug: string) => ['organizations', 'slug-availability', slug] as const,
  transferCandidates: (organizationId: string) =>
    ['organizations', 'transfer-candidates', organizationId] as const,
};

export function fetchOrganizations(
  query: Partial<ListOrganizationsQuery> = {},
  signal?: AbortSignal,
): Promise<OrganizationListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.organizationType) params.set('organizationType', query.organizationType);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));

  const qs = params.toString();
  const path = qs ? `/api/v1/organizations?${qs}` : '/api/v1/organizations';
  return apiRequest<OrganizationListPayload>(path, {
    method: 'GET',
    responseSchema: OrganizationListApiResponseSchema,
    signal,
  });
}

export function checkOrganizationSlugAvailability(
  slug: string,
  signal?: AbortSignal,
): Promise<SlugAvailabilityPayload> {
  const qs = new URLSearchParams({ slug }).toString();
  return apiRequest<SlugAvailabilityPayload>(`/api/v1/organizations/slug-availability?${qs}`, {
    method: 'GET',
    responseSchema: SlugAvailabilityApiResponseSchema,
    signal,
  });
}

export function createOrganization(
  input: CreateOrganizationRequest,
): Promise<CreateOrganizationResponse> {
  return apiRequest<CreateOrganizationResponse>('/api/v1/organizations', {
    method: 'POST',
    body: input,
    responseSchema: CreateOrganizationApiResponseSchema,
  });
}

export function fetchOrganizationDetail(
  organizationId: string,
  signal?: AbortSignal,
): Promise<OrganizationDetail> {
  return apiRequest<OrganizationDetail>(`/api/v1/organizations/${organizationId}`, {
    method: 'GET',
    responseSchema: OrganizationDetailApiResponseSchema,
    signal,
  });
}

export function updateOrganization(
  organizationId: string,
  input: UpdateOrganizationRequest,
): Promise<OrganizationDetail> {
  return apiRequest<OrganizationDetail>(`/api/v1/organizations/${organizationId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: OrganizationDetailApiResponseSchema,
  });
}

export function fetchOrganizationSettings(
  organizationId: string,
  signal?: AbortSignal,
): Promise<OrganizationSettingsPayload> {
  return apiRequest<OrganizationSettingsPayload>(
    `/api/v1/organizations/${organizationId}/settings`,
    {
      method: 'GET',
      responseSchema: OrganizationSettingsApiResponseSchema,
      signal,
    },
  );
}

export function updateOrganizationSettings(
  organizationId: string,
  input: UpdateOrganizationSettingsRequest,
): Promise<OrganizationSettingsPayload> {
  return apiRequest<OrganizationSettingsPayload>(
    `/api/v1/organizations/${organizationId}/settings`,
    {
      method: 'PATCH',
      body: input,
      responseSchema: OrganizationSettingsApiResponseSchema,
    },
  );
}

export function updateOrganizationStatus(
  organizationId: string,
  input: UpdateOrganizationStatusRequest,
): Promise<OrganizationDetail | OrganizationStatusSummary> {
  return apiRequest<OrganizationDetail | OrganizationStatusSummary>(
    `/api/v1/organizations/${organizationId}/status`,
    {
      method: 'PATCH',
      body: input,
      responseSchema: OrganizationStatusTransitionApiResponseSchema,
    },
  );
}

export function fetchTransferCandidates(
  organizationId: string,
  signal?: AbortSignal,
): Promise<OrganizationTransferCandidate[]> {
  return apiRequest<OrganizationTransferCandidate[]>(
    `/api/v1/organizations/${organizationId}/ownership/candidates`,
    {
      method: 'GET',
      responseSchema: OrganizationTransferCandidatesApiResponseSchema,
      signal,
    },
  );
}

export function transferOrganizationOwnership(
  organizationId: string,
  input: TransferOrganizationOwnershipRequest,
): Promise<OrganizationDetail> {
  return apiRequest<OrganizationDetail>(
    `/api/v1/organizations/${organizationId}/ownership/transfer`,
    {
      method: 'POST',
      body: input,
      responseSchema: OrganizationDetailApiResponseSchema,
    },
  );
}

export function switchActiveOrganization(organizationId: string): Promise<AuthStatePayload> {
  return apiRequest<AuthStatePayload>(`/api/v1/organizations/${organizationId}/switch`, {
    method: 'POST',
    body: {},
    responseSchema: AuthStateApiResponseSchema,
  });
}
