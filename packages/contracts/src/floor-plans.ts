import { z } from 'zod';
import { createApiSuccessSchema } from './api-response.js';
import {
  FLOOR_PLAN_DEFAULT_LAYERS,
  FLOOR_PLAN_ELEMENT_TYPES,
  FLOOR_PLAN_MEASUREMENT_UNITS,
  FLOOR_PLAN_SHAPE_TYPES,
  FLOOR_PLAN_STATUSES,
  FLOOR_PLAN_VERSION_STATUSES,
  FloorPlanElementMetadataSchema,
  FloorPlanGeometrySchema,
} from './floor-plan-geometry.js';
import { ROOM_TYPES, ROW_ORIENTATIONS } from './sites.js';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  return value;
}

function optionalTrimmedString(max: number, label: string) {
  return z
    .union([z.string(), z.null()])
    .transform((val) => {
      if (val === null) return null;
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    })
    .refine(
      (val) => val === null || val.length <= max,
      `${label} must not exceed ${max} characters.`,
    )
    .optional();
}

const DimensionMetersSchema = (options: {
  readonly min: number;
  readonly max: number;
  readonly label: string;
}) =>
  z.coerce
    .number()
    .finite(`${options.label} must be a finite number.`)
    .min(options.min, `${options.label} must be at least ${options.min} meters.`)
    .max(options.max, `${options.label} must not exceed ${options.max} meters.`);

export const CreateFloorPlanRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Floor plan name must be at least 2 characters.')
      .max(180, 'Floor plan name must not exceed 180 characters.'),
    description: optionalTrimmedString(1000, 'Description'),
    measurementUnit: z.enum(FLOOR_PLAN_MEASUREMENT_UNITS).default('METERS'),
    widthMeters: DimensionMetersSchema({ min: 2, max: 5000, label: 'Floor plan width' }),
    heightMeters: DimensionMetersSchema({ min: 2, max: 5000, label: 'Floor plan height' }),
    gridSizeMeters: DimensionMetersSchema({
      min: 0.05,
      max: 50,
      label: 'Grid spacing',
    }).default(1),
  })
  .strict();

export type CreateFloorPlanRequest = z.infer<typeof CreateFloorPlanRequestSchema>;
export type CreateFloorPlanFormInput = z.input<typeof CreateFloorPlanRequestSchema>;

export const UpdateFloorPlanRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(180).optional(),
    description: optionalTrimmedString(1000, 'Description'),
    measurementUnit: z.enum(FLOOR_PLAN_MEASUREMENT_UNITS).optional(),
    widthMeters: DimensionMetersSchema({ min: 2, max: 5000, label: 'Floor plan width' }).optional(),
    heightMeters: DimensionMetersSchema({
      min: 2,
      max: 5000,
      label: 'Floor plan height',
    }).optional(),
    gridSizeMeters: DimensionMetersSchema({
      min: 0.05,
      max: 50,
      label: 'Grid spacing',
    }).optional(),
    status: z.enum(FLOOR_PLAN_STATUSES).optional(),
  })
  .strict();

export type UpdateFloorPlanRequest = z.infer<typeof UpdateFloorPlanRequestSchema>;

export const ListFloorPlansQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(FLOOR_PLAN_STATUSES).optional()),
    includeArchived: z.coerce.boolean().default(false),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListFloorPlansQuery = z.infer<typeof ListFloorPlansQuerySchema>;

export const CreateFloorPlanVersionRequestSchema = z
  .object({
    sourceVersionId: z.uuid().optional(),
    description: optionalTrimmedString(1000, 'Version notes'),
    copyElements: z.boolean().default(true),
  })
  .strict();

export type CreateFloorPlanVersionRequest = z.infer<typeof CreateFloorPlanVersionRequestSchema>;

export const PublishFloorPlanVersionRequestSchema = z
  .object({
    expectedRevision: z.coerce.number().int().min(1),
    description: optionalTrimmedString(1000, 'Publish notes'),
  })
  .strict();

export type PublishFloorPlanVersionRequest = z.infer<typeof PublishFloorPlanVersionRequestSchema>;

export const RestoreFloorPlanDraftRequestSchema = z
  .object({
    description: optionalTrimmedString(1000, 'Draft notes'),
  })
  .strict();

export type RestoreFloorPlanDraftRequest = z.infer<typeof RestoreFloorPlanDraftRequestSchema>;

export const FloorPlanElementPayloadSchema = z
  .object({
    elementType: z.enum(FLOOR_PLAN_ELEMENT_TYPES),
    shapeType: z.enum(FLOOR_PLAN_SHAPE_TYPES),
    name: z.string().trim().min(1, 'Element name is required.').max(180),
    roomId: z.uuid().nullable().optional(),
    rowId: z.uuid().nullable().optional(),
    x: z.number().finite().min(-5000).max(10000),
    y: z.number().finite().min(-5000).max(10000),
    width: z.number().finite().min(0).max(5000),
    height: z.number().finite().min(0).max(5000),
    rotation: z.number().finite().min(-360).max(360).default(0),
    geometryJson: FloorPlanGeometrySchema.nullable().optional(),
    layer: z.string().trim().min(1).max(40).optional(),
    zIndex: z.number().int().min(-10000).max(100000).default(0),
    isVisible: z.boolean().default(true),
    isLocked: z.boolean().default(false),
    metadataJson: FloorPlanElementMetadataSchema.nullable().optional(),
  })
  .strict()
  .transform((val) => ({
    ...val,
    roomId: val.roomId ?? null,
    rowId: val.rowId ?? null,
    geometryJson: val.geometryJson ?? null,
    layer: val.layer ?? FLOOR_PLAN_DEFAULT_LAYERS[val.elementType],
    metadataJson: val.metadataJson ?? null,
  }));

export type FloorPlanElementPayload = z.infer<typeof FloorPlanElementPayloadSchema>;
export type FloorPlanElementInput = z.input<typeof FloorPlanElementPayloadSchema>;

export const CreateFloorPlanElementRequestSchema = z
  .object({
    expectedRevision: z.coerce.number().int().min(1),
    element: FloorPlanElementPayloadSchema,
  })
  .strict();

export type CreateFloorPlanElementRequest = z.infer<typeof CreateFloorPlanElementRequestSchema>;

export const UpdateFloorPlanElementRequestSchema = z
  .object({
    expectedRevision: z.coerce.number().int().min(1),
    elementType: z.enum(FLOOR_PLAN_ELEMENT_TYPES).optional(),
    shapeType: z.enum(FLOOR_PLAN_SHAPE_TYPES).optional(),
    name: z.string().trim().min(1).max(180).optional(),
    roomId: z.uuid().nullable().optional(),
    rowId: z.uuid().nullable().optional(),
    x: z.number().finite().min(-5000).max(10000).optional(),
    y: z.number().finite().min(-5000).max(10000).optional(),
    width: z.number().finite().min(0).max(5000).optional(),
    height: z.number().finite().min(0).max(5000).optional(),
    rotation: z.number().finite().min(-360).max(360).optional(),
    geometryJson: FloorPlanGeometrySchema.nullable().optional(),
    layer: z.string().trim().min(1).max(40).optional(),
    zIndex: z.number().int().min(-10000).max(100000).optional(),
    isVisible: z.boolean().optional(),
    isLocked: z.boolean().optional(),
    metadataJson: FloorPlanElementMetadataSchema.nullable().optional(),
  })
  .strict();

export type UpdateFloorPlanElementRequest = z.infer<typeof UpdateFloorPlanElementRequestSchema>;

export const DeleteFloorPlanElementQuerySchema = z
  .object({
    expectedRevision: z.coerce.number().int().min(1).optional(),
  })
  .strict();

export type DeleteFloorPlanElementQuery = z.infer<typeof DeleteFloorPlanElementQuerySchema>;

export const BulkUpsertFloorPlanElementItemSchema = z
  .object({
    id: z.uuid().optional(),
    elementType: z.enum(FLOOR_PLAN_ELEMENT_TYPES),
    shapeType: z.enum(FLOOR_PLAN_SHAPE_TYPES),
    name: z.string().trim().min(1).max(180),
    roomId: z.uuid().nullable().optional(),
    rowId: z.uuid().nullable().optional(),
    x: z.number().finite().min(-5000).max(10000),
    y: z.number().finite().min(-5000).max(10000),
    width: z.number().finite().min(0).max(5000),
    height: z.number().finite().min(0).max(5000),
    rotation: z.number().finite().min(-360).max(360).default(0),
    geometryJson: FloorPlanGeometrySchema.nullable().optional(),
    layer: z.string().trim().min(1).max(40).optional(),
    zIndex: z.number().int().min(-10000).max(100000).default(0),
    isVisible: z.boolean().default(true),
    isLocked: z.boolean().default(false),
    metadataJson: FloorPlanElementMetadataSchema.nullable().optional(),
  })
  .strict()
  .transform((val) => ({
    ...val,
    roomId: val.roomId ?? null,
    rowId: val.rowId ?? null,
    geometryJson: val.geometryJson ?? null,
    layer: val.layer ?? FLOOR_PLAN_DEFAULT_LAYERS[val.elementType],
    metadataJson: val.metadataJson ?? null,
  }));

export type BulkUpsertFloorPlanElementItem = z.infer<typeof BulkUpsertFloorPlanElementItemSchema>;

export const BulkUpdateFloorPlanElementsRequestSchema = z
  .object({
    expectedRevision: z.coerce.number().int().min(1),
    description: optionalTrimmedString(1000, 'Draft save notes'),
    upserts: z.array(BulkUpsertFloorPlanElementItemSchema).max(1000).default([]),
    deleteIds: z.array(z.uuid()).max(1000).default([]),
  })
  .strict();

export type BulkUpdateFloorPlanElementsRequest = z.infer<
  typeof BulkUpdateFloorPlanElementsRequestSchema
>;

export const ValidateFloorPlanVersionRequestSchema = z
  .object({
    elements: z.array(BulkUpsertFloorPlanElementItemSchema).max(1000).optional(),
  })
  .strict();

export type ValidateFloorPlanVersionRequest = z.infer<typeof ValidateFloorPlanVersionRequestSchema>;

export const FloorPlanValidationIssueSchema = z.object({
  code: z.string(),
  severity: z.enum(['ERROR', 'WARNING']),
  elementId: z.string().optional(),
  elementName: z.string().optional(),
  conflictingElementId: z.string().optional(),
  field: z.string().optional(),
  message: z.string(),
});

export const FloorPlanValidationResultSchema = z.object({
  valid: z.boolean(),
  errors: z.array(FloorPlanValidationIssueSchema),
  warnings: z.array(FloorPlanValidationIssueSchema),
});

export const FloorPlanLinkedRoomInfoSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  roomCode: z.string(),
  roomType: z.enum(ROOM_TYPES),
  status: z.string(),
});

export const FloorPlanLinkedRowInfoSchema = z.object({
  id: z.uuid(),
  roomId: z.uuid(),
  name: z.string(),
  rowCode: z.string(),
  orientation: z.enum(ROW_ORIENTATIONS),
  status: z.string(),
});

export const FloorPlanElementDtoSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  floorPlanVersionId: z.uuid(),
  roomId: z.uuid().nullable(),
  rowId: z.uuid().nullable(),
  elementType: z.enum(FLOOR_PLAN_ELEMENT_TYPES),
  shapeType: z.enum(FLOOR_PLAN_SHAPE_TYPES),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number(),
  geometryJson: FloorPlanGeometrySchema.nullable(),
  layer: z.string(),
  zIndex: z.number().int(),
  isVisible: z.boolean(),
  isLocked: z.boolean(),
  metadataJson: FloorPlanElementMetadataSchema.nullable(),
  linkedRoom: FloorPlanLinkedRoomInfoSchema.nullable(),
  linkedRow: FloorPlanLinkedRowInfoSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type FloorPlanElementDto = z.infer<typeof FloorPlanElementDtoSchema>;

export const FloorPlanVersionSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  floorPlanId: z.uuid(),
  versionNumber: z.number().int(),
  status: z.enum(FLOOR_PLAN_VERSION_STATUSES),
  revision: z.number().int(),
  description: z.string().nullable(),
  sourceVersionId: z.uuid().nullable(),
  createdByUserId: z.uuid().nullable(),
  createdByDisplayName: z.string().nullable(),
  publishedByUserId: z.uuid().nullable(),
  publishedByDisplayName: z.string().nullable(),
  elementCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  publishedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
});

export type FloorPlanVersionSummary = z.infer<typeof FloorPlanVersionSummarySchema>;

export const FloorPlanSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  siteId: z.uuid(),
  siteName: z.string(),
  buildingId: z.uuid(),
  buildingName: z.string(),
  floorId: z.uuid(),
  floorName: z.string(),
  floorCode: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.enum(FLOOR_PLAN_STATUSES),
  measurementUnit: z.enum(FLOOR_PLAN_MEASUREMENT_UNITS),
  widthMeters: z.number(),
  heightMeters: z.number(),
  gridSizeMeters: z.number(),
  publishedVersionId: z.uuid().nullable(),
  latestVersionNumber: z.number().int(),
  latestDraftVersionId: z.uuid().nullable(),
  versionCount: z.number().int().nonnegative(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type FloorPlanSummary = z.infer<typeof FloorPlanSummarySchema>;

export const FloorPlanDetailSchema = FloorPlanSummarySchema.extend({
  versions: z.array(FloorPlanVersionSummarySchema),
  backgroundStorageConfigured: z.boolean(),
});

export type FloorPlanDetail = z.infer<typeof FloorPlanDetailSchema>;

export const FloorPlanVersionDetailSchema = z.object({
  version: FloorPlanVersionSummarySchema,
  floorPlan: FloorPlanSummarySchema,
  elements: z.array(FloorPlanElementDtoSchema),
  validation: FloorPlanValidationResultSchema,
});

export type FloorPlanVersionDetail = z.infer<typeof FloorPlanVersionDetailSchema>;

export const FloorPlanElementsListPayloadSchema = z.object({
  versionId: z.uuid(),
  versionNumber: z.number().int(),
  status: z.enum(FLOOR_PLAN_VERSION_STATUSES),
  revision: z.number().int(),
  items: z.array(FloorPlanElementDtoSchema),
});

export type FloorPlanElementsListPayload = z.infer<typeof FloorPlanElementsListPayloadSchema>;

export const FloorPlanElementMutationPayloadSchema = z.object({
  versionId: z.uuid(),
  revision: z.number().int(),
  element: FloorPlanElementDtoSchema,
  validation: FloorPlanValidationResultSchema,
});

export type FloorPlanElementMutationPayload = z.infer<typeof FloorPlanElementMutationPayloadSchema>;

export const FloorPlanElementDeletePayloadSchema = z.object({
  versionId: z.uuid(),
  deletedElementId: z.uuid(),
  revision: z.number().int(),
  validation: FloorPlanValidationResultSchema,
});

export type FloorPlanElementDeletePayload = z.infer<typeof FloorPlanElementDeletePayloadSchema>;

export const FloorPlanBulkMutationPayloadSchema = z.object({
  versionId: z.uuid(),
  revision: z.number().int(),
  elements: z.array(FloorPlanElementDtoSchema),
  validation: FloorPlanValidationResultSchema,
});

export type FloorPlanBulkMutationPayload = z.infer<typeof FloorPlanBulkMutationPayloadSchema>;

export const FloorPlansListPayloadSchema = z.object({
  items: z.array(FloorPlanSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type FloorPlansListPayload = z.infer<typeof FloorPlansListPayloadSchema>;

export const FloorPlanVersionsListPayloadSchema = z.object({
  floorPlanId: z.uuid(),
  items: z.array(FloorPlanVersionSummarySchema),
});

export type FloorPlanVersionsListPayload = z.infer<typeof FloorPlanVersionsListPayloadSchema>;

export const FloorPlanFacilityContextPayloadSchema = z.object({
  floorPlanId: z.uuid(),
  siteId: z.uuid(),
  siteName: z.string(),
  buildingId: z.uuid(),
  buildingName: z.string(),
  floorId: z.uuid(),
  floorName: z.string(),
  floorCode: z.string(),
  rooms: z.array(
    FloorPlanLinkedRoomInfoSchema.extend({
      areaSqm: z.string().nullable(),
      rows: z.array(FloorPlanLinkedRowInfoSchema),
    }),
  ),
});

export type FloorPlanFacilityContextPayload = z.infer<typeof FloorPlanFacilityContextPayloadSchema>;

export const FloorPlanDeletePayloadSchema = z.object({
  deletedFloorPlanId: z.uuid(),
  name: z.string(),
});

export type FloorPlanDeletePayload = z.infer<typeof FloorPlanDeletePayloadSchema>;

export const FloorPlanSvgExportPayloadSchema = z.object({
  floorPlanId: z.uuid(),
  versionId: z.uuid(),
  versionNumber: z.number().int(),
  status: z.enum(FLOOR_PLAN_VERSION_STATUSES),
  filename: z.string(),
  mimeType: z.literal('image/svg+xml'),
  widthMeters: z.number(),
  heightMeters: z.number(),
  elementCount: z.number().int().nonnegative(),
  svg: z.string(),
  exportedAt: z.string(),
});

export type FloorPlanSvgExportPayload = z.infer<typeof FloorPlanSvgExportPayloadSchema>;

export const FloorPlansListApiResponseSchema = createApiSuccessSchema(FloorPlansListPayloadSchema);
export const FloorPlanDetailApiResponseSchema = createApiSuccessSchema(FloorPlanDetailSchema);
export const FloorPlanDeleteApiResponseSchema = createApiSuccessSchema(
  FloorPlanDeletePayloadSchema,
);
export const FloorPlanVersionsListApiResponseSchema = createApiSuccessSchema(
  FloorPlanVersionsListPayloadSchema,
);
export const FloorPlanVersionDetailApiResponseSchema = createApiSuccessSchema(
  FloorPlanVersionDetailSchema,
);
export const FloorPlanElementsListApiResponseSchema = createApiSuccessSchema(
  FloorPlanElementsListPayloadSchema,
);
export const FloorPlanElementMutationApiResponseSchema = createApiSuccessSchema(
  FloorPlanElementMutationPayloadSchema,
);
export const FloorPlanElementDeleteApiResponseSchema = createApiSuccessSchema(
  FloorPlanElementDeletePayloadSchema,
);
export const FloorPlanBulkMutationApiResponseSchema = createApiSuccessSchema(
  FloorPlanBulkMutationPayloadSchema,
);
export const FloorPlanValidationApiResponseSchema = createApiSuccessSchema(
  FloorPlanValidationResultSchema,
);
export const FloorPlanFacilityContextApiResponseSchema = createApiSuccessSchema(
  FloorPlanFacilityContextPayloadSchema,
);
export const FloorPlanSvgExportApiResponseSchema = createApiSuccessSchema(
  FloorPlanSvgExportPayloadSchema,
);
