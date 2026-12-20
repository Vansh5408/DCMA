import {
  type BulkUpdateFloorPlanElementsRequest,
  type CreateFloorPlanElementRequest,
  type CreateFloorPlanRequest,
  type CreateFloorPlanVersionRequest,
  FloorPlanBulkMutationApiResponseSchema,
  type FloorPlanBulkMutationPayload,
  FloorPlanDeleteApiResponseSchema,
  type FloorPlanDeletePayload,
  type FloorPlanDetail,
  FloorPlanDetailApiResponseSchema,
  FloorPlanElementDeleteApiResponseSchema,
  type FloorPlanElementDeletePayload,
  FloorPlanElementMutationApiResponseSchema,
  type FloorPlanElementMutationPayload,
  FloorPlanElementsListApiResponseSchema,
  type FloorPlanElementsListPayload,
  FloorPlanFacilityContextApiResponseSchema,
  type FloorPlanFacilityContextPayload,
  FloorPlanSvgExportApiResponseSchema,
  type FloorPlanSvgExportPayload,
  FloorPlanValidationApiResponseSchema,
  type FloorPlanValidationResult,
  type FloorPlanVersionDetail,
  FloorPlanVersionDetailApiResponseSchema,
  FloorPlanVersionsListApiResponseSchema,
  type FloorPlanVersionsListPayload,
  FloorPlansListApiResponseSchema,
  type FloorPlansListPayload,
  type ListFloorPlansQuery,
  type PublishFloorPlanVersionRequest,
  type RestoreFloorPlanDraftRequest,
  type UpdateFloorPlanElementRequest,
  type UpdateFloorPlanRequest,
  type ValidateFloorPlanVersionRequest,
} from '@dcam/contracts';
import { apiRequest } from '@/lib/api-client';

export const floorPlanKeys = {
  all: ['floor-plans'] as const,
  byFloor: (tenantId: string | null, floorId: string, query: Partial<ListFloorPlansQuery>) =>
    ['floor-plans', tenantId ?? 'none', 'floor', floorId, query] as const,
  detail: (tenantId: string | null, floorPlanId: string) =>
    ['floor-plans', tenantId ?? 'none', 'detail', floorPlanId] as const,
  facilityContext: (tenantId: string | null, floorPlanId: string) =>
    ['floor-plans', tenantId ?? 'none', 'facility-context', floorPlanId] as const,
  versions: (tenantId: string | null, floorPlanId: string) =>
    ['floor-plans', tenantId ?? 'none', 'versions', floorPlanId] as const,
  versionDetail: (tenantId: string | null, versionId: string) =>
    ['floor-plans', tenantId ?? 'none', 'version-detail', versionId] as const,
};

export function fetchFloorPlans(
  floorId: string,
  query: Partial<ListFloorPlansQuery> = {},
  signal?: AbortSignal,
): Promise<FloorPlansListPayload> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.includeArchived) params.set('includeArchived', 'true');
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  const path = qs
    ? `/api/v1/floors/${floorId}/floor-plans?${qs}`
    : `/api/v1/floors/${floorId}/floor-plans`;
  return apiRequest<FloorPlansListPayload>(path, {
    method: 'GET',
    responseSchema: FloorPlansListApiResponseSchema,
    signal,
  });
}

export function createFloorPlan(
  floorId: string,
  input: CreateFloorPlanRequest,
): Promise<FloorPlanDetail> {
  return apiRequest<FloorPlanDetail>(`/api/v1/floors/${floorId}/floor-plans`, {
    method: 'POST',
    body: input,
    responseSchema: FloorPlanDetailApiResponseSchema,
  });
}

export function fetchFloorPlanDetail(
  floorPlanId: string,
  signal?: AbortSignal,
): Promise<FloorPlanDetail> {
  return apiRequest<FloorPlanDetail>(`/api/v1/floor-plans/${floorPlanId}`, {
    method: 'GET',
    responseSchema: FloorPlanDetailApiResponseSchema,
    signal,
  });
}

export function fetchFloorPlanFacilityContext(
  floorPlanId: string,
  signal?: AbortSignal,
): Promise<FloorPlanFacilityContextPayload> {
  return apiRequest<FloorPlanFacilityContextPayload>(
    `/api/v1/floor-plans/${floorPlanId}/facility-context`,
    {
      method: 'GET',
      responseSchema: FloorPlanFacilityContextApiResponseSchema,
      signal,
    },
  );
}

export function updateFloorPlan(
  floorPlanId: string,
  input: UpdateFloorPlanRequest,
): Promise<FloorPlanDetail> {
  return apiRequest<FloorPlanDetail>(`/api/v1/floor-plans/${floorPlanId}`, {
    method: 'PATCH',
    body: input,
    responseSchema: FloorPlanDetailApiResponseSchema,
  });
}

export function deleteFloorPlan(floorPlanId: string): Promise<FloorPlanDeletePayload> {
  return apiRequest<FloorPlanDeletePayload>(`/api/v1/floor-plans/${floorPlanId}`, {
    method: 'DELETE',
    responseSchema: FloorPlanDeleteApiResponseSchema,
  });
}

export function fetchFloorPlanVersions(
  floorPlanId: string,
  signal?: AbortSignal,
): Promise<FloorPlanVersionsListPayload> {
  return apiRequest<FloorPlanVersionsListPayload>(`/api/v1/floor-plans/${floorPlanId}/versions`, {
    method: 'GET',
    responseSchema: FloorPlanVersionsListApiResponseSchema,
    signal,
  });
}

export function createFloorPlanVersion(
  floorPlanId: string,
  input: CreateFloorPlanVersionRequest,
): Promise<FloorPlanVersionDetail> {
  return apiRequest<FloorPlanVersionDetail>(`/api/v1/floor-plans/${floorPlanId}/versions`, {
    method: 'POST',
    body: input,
    responseSchema: FloorPlanVersionDetailApiResponseSchema,
  });
}

export function fetchFloorPlanVersionDetail(
  versionId: string,
  signal?: AbortSignal,
): Promise<FloorPlanVersionDetail> {
  return apiRequest<FloorPlanVersionDetail>(`/api/v1/floor-plan-versions/${versionId}`, {
    method: 'GET',
    responseSchema: FloorPlanVersionDetailApiResponseSchema,
    signal,
  });
}

export function publishFloorPlanVersion(
  versionId: string,
  input: PublishFloorPlanVersionRequest,
): Promise<FloorPlanVersionDetail> {
  return apiRequest<FloorPlanVersionDetail>(`/api/v1/floor-plan-versions/${versionId}/publish`, {
    method: 'POST',
    body: input,
    responseSchema: FloorPlanVersionDetailApiResponseSchema,
  });
}

export function restoreFloorPlanDraft(
  versionId: string,
  input: RestoreFloorPlanDraftRequest = {},
): Promise<FloorPlanVersionDetail> {
  return apiRequest<FloorPlanVersionDetail>(
    `/api/v1/floor-plan-versions/${versionId}/restore-draft`,
    {
      method: 'POST',
      body: input,
      responseSchema: FloorPlanVersionDetailApiResponseSchema,
    },
  );
}

export function fetchFloorPlanElements(
  versionId: string,
  signal?: AbortSignal,
): Promise<FloorPlanElementsListPayload> {
  return apiRequest<FloorPlanElementsListPayload>(
    `/api/v1/floor-plan-versions/${versionId}/elements`,
    {
      method: 'GET',
      responseSchema: FloorPlanElementsListApiResponseSchema,
      signal,
    },
  );
}

export function createFloorPlanElement(
  versionId: string,
  input: CreateFloorPlanElementRequest,
): Promise<FloorPlanElementMutationPayload> {
  return apiRequest<FloorPlanElementMutationPayload>(
    `/api/v1/floor-plan-versions/${versionId}/elements`,
    {
      method: 'POST',
      body: input,
      responseSchema: FloorPlanElementMutationApiResponseSchema,
    },
  );
}

export function updateFloorPlanElement(
  versionId: string,
  elementId: string,
  input: UpdateFloorPlanElementRequest,
): Promise<FloorPlanElementMutationPayload> {
  return apiRequest<FloorPlanElementMutationPayload>(
    `/api/v1/floor-plan-versions/${versionId}/elements/${elementId}`,
    {
      method: 'PATCH',
      body: input,
      responseSchema: FloorPlanElementMutationApiResponseSchema,
    },
  );
}

export function deleteFloorPlanElement(
  versionId: string,
  elementId: string,
  expectedRevision: number,
): Promise<FloorPlanElementDeletePayload> {
  return apiRequest<FloorPlanElementDeletePayload>(
    `/api/v1/floor-plan-versions/${versionId}/elements/${elementId}?expectedRevision=${expectedRevision}`,
    {
      method: 'DELETE',
      responseSchema: FloorPlanElementDeleteApiResponseSchema,
    },
  );
}

export function bulkSaveFloorPlanElements(
  versionId: string,
  input: BulkUpdateFloorPlanElementsRequest,
): Promise<FloorPlanBulkMutationPayload> {
  return apiRequest<FloorPlanBulkMutationPayload>(
    `/api/v1/floor-plan-versions/${versionId}/elements/bulk`,
    {
      method: 'PATCH',
      body: input,
      responseSchema: FloorPlanBulkMutationApiResponseSchema,
    },
  );
}

export function validateFloorPlanVersion(
  versionId: string,
  input: ValidateFloorPlanVersionRequest = {},
): Promise<FloorPlanValidationResult> {
  return apiRequest<FloorPlanValidationResult>(
    `/api/v1/floor-plan-versions/${versionId}/validate`,
    {
      method: 'POST',
      body: input,
      responseSchema: FloorPlanValidationApiResponseSchema,
    },
  );
}

export function exportFloorPlanVersionSvg(versionId: string): Promise<FloorPlanSvgExportPayload> {
  return apiRequest<FloorPlanSvgExportPayload>(
    `/api/v1/floor-plan-versions/${versionId}/export/svg`,
    {
      method: 'GET',
      responseSchema: FloorPlanSvgExportApiResponseSchema,
    },
  );
}
