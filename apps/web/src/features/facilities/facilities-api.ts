import {
  BuildingDetailApiResponseSchema,
  type BuildingSummary,
  BuildingsListApiResponseSchema,
  type BuildingsListPayload,
  type CreateBuildingRequest,
  type CreateFloorRequest,
  type CreateRoomRequest,
  type CreateRowRequest,
  type CreateSiteRequest,
  FloorDetailApiResponseSchema,
  type FloorSummary,
  FloorsListApiResponseSchema,
  type FloorsListPayload,
  type ListBuildingsQuery,
  type ListFloorsQuery,
  type ListOrganizationAuditQuery,
  type ListRoomsQuery,
  type ListRowsQuery,
  type ListSitesQuery,
  MembershipSiteAssignmentsApiResponseSchema,
  type MembershipSiteAssignmentsPayload,
  type OrganizationAuditListPayload,
  RoomDetailApiResponseSchema,
  type RoomSummary,
  RoomsListApiResponseSchema,
  type RoomsListPayload,
  RowDetailApiResponseSchema,
  type RowSummary,
  RowsListApiResponseSchema,
  type RowsListPayload,
  type SetMembershipSiteAssignmentsRequest,
  SiteAuditListApiResponseSchema,
  type SiteDetail,
  SiteDetailApiResponseSchema,
  SiteHierarchyApiResponseSchema,
  type SiteHierarchyPayload,
  SiteSlugAvailabilityApiResponseSchema,
  type SiteSlugAvailabilityPayload,
  SitesListApiResponseSchema,
  type SitesListPayload,
  type UpdateBuildingRequest,
  type UpdateFloorRequest,
  type UpdateRoomRequest,
  type UpdateRowRequest,
  type UpdateSiteRequest,
  type UpdateSiteStatusRequest,
} from '@dcam/contracts';
import { apiRequest } from '@/lib/api-client';

export const facilityKeys = {
  all: ['facilities'] as const,
  sites: (query: Partial<ListSitesQuery>) => ['facilities', 'sites', query] as const,
  siteDetail: (siteId: string) => ['facilities', 'site-detail', siteId] as const,
  siteHierarchy: (siteId: string, includeArchived: boolean) =>
    ['facilities', 'site-hierarchy', siteId, includeArchived] as const,
  siteAudit: (siteId: string, query: Partial<ListOrganizationAuditQuery>) =>
    ['facilities', 'site-audit', siteId, query] as const,
  slugAvailability: (slug: string, excludeSiteId?: string) =>
    ['facilities', 'slug', slug, excludeSiteId] as const,
  buildings: (siteId: string, query: Partial<ListBuildingsQuery>) =>
    ['facilities', 'buildings', siteId, query] as const,
  buildingDetail: (buildingId: string) => ['facilities', 'building-detail', buildingId] as const,
  floors: (buildingId: string, query: Partial<ListFloorsQuery>) =>
    ['facilities', 'floors', buildingId, query] as const,
  floorDetail: (floorId: string) => ['facilities', 'floor-detail', floorId] as const,
  rooms: (floorId: string, query: Partial<ListRoomsQuery>) =>
    ['facilities', 'rooms', floorId, query] as const,
  roomDetail: (roomId: string) => ['facilities', 'room-detail', roomId] as const,
  rows: (roomId: string, query: Partial<ListRowsQuery>) =>
    ['facilities', 'rows', roomId, query] as const,
  membershipAssignments: (membershipId: string) =>
    ['facilities', 'member-site-assignments', membershipId] as const,
};

export function fetchSites(
  query: Partial<ListSitesQuery> = {},
  signal?: AbortSignal,
): Promise<SitesListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.country) params.set('country', query.country);
  if (query.city) params.set('city', query.city);
  if (query.siteType) params.set('siteType', query.siteType);
  if (query.status) params.set('status', query.status);
  if (query.roomType) params.set('roomType', query.roomType);
  if (query.operationalStatus) params.set('operationalStatus', query.operationalStatus);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortOrder) params.set('sortOrder', query.sortOrder);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));

  const qs = params.toString();
  const path = qs ? `/api/v1/sites?${qs}` : '/api/v1/sites';
  return apiRequest<SitesListPayload>(path, {
    method: 'GET',
    responseSchema: SitesListApiResponseSchema,
    signal,
  });
}

export function checkSiteSlugAvailability(
  slug: string,
  excludeSiteId?: string,
  signal?: AbortSignal,
): Promise<SiteSlugAvailabilityPayload> {
  const params = new URLSearchParams({ slug });
  if (excludeSiteId) params.set('excludeSiteId', excludeSiteId);
  return apiRequest<SiteSlugAvailabilityPayload>(
    `/api/v1/sites/slug-availability?${params.toString()}`,
    {
      method: 'GET',
      responseSchema: SiteSlugAvailabilityApiResponseSchema,
      signal,
    },
  );
}

export function createSite(input: CreateSiteRequest): Promise<SiteDetail> {
  return apiRequest<SiteDetail>('/api/v1/sites', {
    method: 'POST',
    body: input,
    responseSchema: SiteDetailApiResponseSchema,
  });
}

export function fetchSiteDetail(siteId: string, signal?: AbortSignal): Promise<SiteDetail> {
  return apiRequest<SiteDetail>(`/api/v1/sites/${siteId}`, {
    method: 'GET',
    responseSchema: SiteDetailApiResponseSchema,
    signal,
  });
}

export function updateSite(siteId: string, input: UpdateSiteRequest): Promise<SiteDetail> {
  return apiRequest<SiteDetail>(`/api/v1/sites/${siteId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: SiteDetailApiResponseSchema,
  });
}

export function updateSiteStatus(
  siteId: string,
  input: UpdateSiteStatusRequest,
): Promise<SiteDetail> {
  return apiRequest<SiteDetail>(`/api/v1/sites/${siteId}/status`, {
    method: 'PATCH',
    body: input,
    responseSchema: SiteDetailApiResponseSchema,
  });
}

export function fetchSiteHierarchy(
  siteId: string,
  includeArchived = false,
  signal?: AbortSignal,
): Promise<SiteHierarchyPayload> {
  const qs = includeArchived ? '?includeArchived=true' : '';
  return apiRequest<SiteHierarchyPayload>(`/api/v1/sites/${siteId}/hierarchy${qs}`, {
    method: 'GET',
    responseSchema: SiteHierarchyApiResponseSchema,
    signal,
  });
}

export function fetchSiteAuditHistory(
  siteId: string,
  query: Partial<ListOrganizationAuditQuery> = {},
  signal?: AbortSignal,
): Promise<OrganizationAuditListPayload> {
  const params = new URLSearchParams();
  if (query.eventCategory) params.set('eventCategory', query.eventCategory);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs ? `/api/v1/sites/${siteId}/audit?${qs}` : `/api/v1/sites/${siteId}/audit`;
  return apiRequest<OrganizationAuditListPayload>(path, {
    method: 'GET',
    responseSchema: SiteAuditListApiResponseSchema,
    signal,
  });
}

export function fetchBuildings(
  siteId: string,
  query: Partial<ListBuildingsQuery> = {},
  signal?: AbortSignal,
): Promise<BuildingsListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs ? `/api/v1/sites/${siteId}/buildings?${qs}` : `/api/v1/sites/${siteId}/buildings`;
  return apiRequest<BuildingsListPayload>(path, {
    method: 'GET',
    responseSchema: BuildingsListApiResponseSchema,
    signal,
  });
}

export function createBuilding(
  siteId: string,
  input: CreateBuildingRequest,
): Promise<BuildingSummary> {
  return apiRequest<BuildingSummary>(`/api/v1/sites/${siteId}/buildings`, {
    method: 'POST',
    body: input,
    responseSchema: BuildingDetailApiResponseSchema,
  });
}

export function fetchBuildingDetail(
  buildingId: string,
  signal?: AbortSignal,
): Promise<BuildingSummary> {
  return apiRequest<BuildingSummary>(`/api/v1/buildings/${buildingId}`, {
    method: 'GET',
    responseSchema: BuildingDetailApiResponseSchema,
    signal,
  });
}

export function updateBuilding(
  buildingId: string,
  input: UpdateBuildingRequest,
): Promise<BuildingSummary> {
  return apiRequest<BuildingSummary>(`/api/v1/buildings/${buildingId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: BuildingDetailApiResponseSchema,
  });
}

export function fetchFloors(
  buildingId: string,
  query: Partial<ListFloorsQuery> = {},
  signal?: AbortSignal,
): Promise<FloorsListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs
    ? `/api/v1/buildings/${buildingId}/floors?${qs}`
    : `/api/v1/buildings/${buildingId}/floors`;
  return apiRequest<FloorsListPayload>(path, {
    method: 'GET',
    responseSchema: FloorsListApiResponseSchema,
    signal,
  });
}

export function createFloor(buildingId: string, input: CreateFloorRequest): Promise<FloorSummary> {
  return apiRequest<FloorSummary>(`/api/v1/buildings/${buildingId}/floors`, {
    method: 'POST',
    body: input,
    responseSchema: FloorDetailApiResponseSchema,
  });
}

export function fetchFloorDetail(floorId: string, signal?: AbortSignal): Promise<FloorSummary> {
  return apiRequest<FloorSummary>(`/api/v1/floors/${floorId}`, {
    method: 'GET',
    responseSchema: FloorDetailApiResponseSchema,
    signal,
  });
}

export function updateFloor(floorId: string, input: UpdateFloorRequest): Promise<FloorSummary> {
  return apiRequest<FloorSummary>(`/api/v1/floors/${floorId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: FloorDetailApiResponseSchema,
  });
}

export function fetchRooms(
  floorId: string,
  query: Partial<ListRoomsQuery> = {},
  signal?: AbortSignal,
): Promise<RoomsListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.roomType) params.set('roomType', query.roomType);
  if (query.status) params.set('status', query.status);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs ? `/api/v1/floors/${floorId}/rooms?${qs}` : `/api/v1/floors/${floorId}/rooms`;
  return apiRequest<RoomsListPayload>(path, {
    method: 'GET',
    responseSchema: RoomsListApiResponseSchema,
    signal,
  });
}

export function createRoom(floorId: string, input: CreateRoomRequest): Promise<RoomSummary> {
  return apiRequest<RoomSummary>(`/api/v1/floors/${floorId}/rooms`, {
    method: 'POST',
    body: input,
    responseSchema: RoomDetailApiResponseSchema,
  });
}

export function fetchRoomDetail(roomId: string, signal?: AbortSignal): Promise<RoomSummary> {
  return apiRequest<RoomSummary>(`/api/v1/rooms/${roomId}`, {
    method: 'GET',
    responseSchema: RoomDetailApiResponseSchema,
    signal,
  });
}

export function updateRoom(roomId: string, input: UpdateRoomRequest): Promise<RoomSummary> {
  return apiRequest<RoomSummary>(`/api/v1/rooms/${roomId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: RoomDetailApiResponseSchema,
  });
}

export function fetchRows(
  roomId: string,
  query: Partial<ListRowsQuery> = {},
  signal?: AbortSignal,
): Promise<RowsListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs ? `/api/v1/rooms/${roomId}/rows?${qs}` : `/api/v1/rooms/${roomId}/rows`;
  return apiRequest<RowsListPayload>(path, {
    method: 'GET',
    responseSchema: RowsListApiResponseSchema,
    signal,
  });
}

export function createRow(roomId: string, input: CreateRowRequest): Promise<RowSummary> {
  return apiRequest<RowSummary>(`/api/v1/rooms/${roomId}/rows`, {
    method: 'POST',
    body: input,
    responseSchema: RowDetailApiResponseSchema,
  });
}

export function updateRow(rowId: string, input: UpdateRowRequest): Promise<RowSummary> {
  return apiRequest<RowSummary>(`/api/v1/rows/${rowId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: RowDetailApiResponseSchema,
  });
}

export function fetchMembershipSiteAssignments(
  membershipId: string,
  signal?: AbortSignal,
): Promise<MembershipSiteAssignmentsPayload> {
  return apiRequest<MembershipSiteAssignmentsPayload>(
    `/api/v1/sites/memberships/${membershipId}/assignments`,
    {
      method: 'GET',
      responseSchema: MembershipSiteAssignmentsApiResponseSchema,
      signal,
    },
  );
}

export function setMembershipSiteAssignments(
  membershipId: string,
  input: SetMembershipSiteAssignmentsRequest,
): Promise<MembershipSiteAssignmentsPayload> {
  return apiRequest<MembershipSiteAssignmentsPayload>(
    `/api/v1/sites/memberships/${membershipId}/assignments`,
    {
      method: 'PUT',
      body: input,
      responseSchema: MembershipSiteAssignmentsApiResponseSchema,
    },
  );
}
