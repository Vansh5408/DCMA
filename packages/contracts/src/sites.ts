import { z } from 'zod';
import { createApiSuccessSchema } from './api-response.js';
import { OrganizationAuditEventItemSchema } from './iam.js';
import { isValidIanaTimezone, normalizeOrganizationSlug } from './organizations.js';

export const SITE_TYPES = [
  'COLOCATION_DATA_CENTER',
  'ENTERPRISE_DATA_CENTER',
  'MANAGED_HOSTING_FACILITY',
  'DISASTER_RECOVERY_SITE',
  'EDGE_DATA_CENTER',
  'CORPORATE_SERVER_ROOM',
  'OTHER',
] as const;

export type SiteType = (typeof SITE_TYPES)[number];

export const SITE_TYPE_LABELS: Readonly<Record<SiteType, string>> = {
  COLOCATION_DATA_CENTER: 'Colocation Data Center',
  ENTERPRISE_DATA_CENTER: 'Enterprise Data Center',
  MANAGED_HOSTING_FACILITY: 'Managed Hosting Facility',
  DISASTER_RECOVERY_SITE: 'Disaster Recovery Site',
  EDGE_DATA_CENTER: 'Edge Data Center',
  CORPORATE_SERVER_ROOM: 'Corporate Server Room',
  OTHER: 'Other Facility',
};

export const SITE_STATUSES = [
  'PLANNING',
  'UNDER_CONSTRUCTION',
  'ACTIVE',
  'MAINTENANCE',
  'SUSPENDED',
  'DECOMMISSIONED',
  'ARCHIVED',
] as const;

export type SiteStatus = (typeof SITE_STATUSES)[number];

export const SITE_ALLOWED_TRANSITIONS: Readonly<Record<SiteStatus, readonly SiteStatus[]>> = {
  PLANNING: ['UNDER_CONSTRUCTION', 'ACTIVE', 'ARCHIVED'],
  UNDER_CONSTRUCTION: ['PLANNING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'],
  ACTIVE: ['MAINTENANCE', 'SUSPENDED', 'DECOMMISSIONED', 'ARCHIVED'],
  MAINTENANCE: ['ACTIVE', 'SUSPENDED', 'DECOMMISSIONED'],
  SUSPENDED: ['ACTIVE', 'MAINTENANCE', 'DECOMMISSIONED', 'ARCHIVED'],
  DECOMMISSIONED: ['ARCHIVED'],
  ARCHIVED: [],
};

export const FACILITY_ENTITY_STATUSES = [
  'PLANNING',
  'ACTIVE',
  'MAINTENANCE',
  'INACTIVE',
  'DECOMMISSIONED',
  'ARCHIVED',
] as const;

export type FacilityEntityStatus = (typeof FACILITY_ENTITY_STATUSES)[number];

export const ROOM_TYPES = [
  'DATA_HALL',
  'SERVER_ROOM',
  'NETWORK_ROOM',
  'MEET_ME_ROOM',
  'ELECTRICAL_ROOM',
  'UPS_ROOM',
  'BATTERY_ROOM',
  'COOLING_PLANT_ROOM',
  'STORAGE_ROOM',
  'OFFICE',
  'OTHER',
] as const;

export type RoomType = (typeof ROOM_TYPES)[number];

export const ROOM_TYPE_LABELS: Readonly<Record<RoomType, string>> = {
  DATA_HALL: 'Data Hall',
  SERVER_ROOM: 'Server Room',
  NETWORK_ROOM: 'Network Room',
  MEET_ME_ROOM: 'Meet-Me Room',
  ELECTRICAL_ROOM: 'Electrical Room',
  UPS_ROOM: 'UPS Room',
  BATTERY_ROOM: 'Battery Room',
  COOLING_PLANT_ROOM: 'Cooling Plant Room',
  STORAGE_ROOM: 'Storage Room',
  OFFICE: 'Operations Office',
  OTHER: 'Other Space',
};

export const ROW_ORIENTATIONS = [
  'UNSPECIFIED',
  'NORTH_SOUTH',
  'EAST_WEST',
  'HOT_AISLE_CONTAINMENT',
  'COLD_AISLE_CONTAINMENT',
] as const;

export type RowOrientation = (typeof ROW_ORIENTATIONS)[number];

export const SITE_SORT_FIELDS = ['name', 'siteCode', 'createdAt', 'updatedAt'] as const;
export type SiteSortField = (typeof SITE_SORT_FIELDS)[number];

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
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    })
    .refine(
      (val) => val === undefined || val === null || val.length <= max,
      `${label} must not exceed ${max} characters.`,
    );
}

function optionalDecimalSchema(options: {
  readonly min: number;
  readonly max: number;
  readonly decimals: number;
  readonly label: string;
}) {
  return z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((val, ctx) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === 'number') {
        if (!Number.isFinite(val)) {
          ctx.addIssue({
            code: 'custom',
            message: `${options.label} must be a finite number.`,
          });
          return z.NEVER;
        }
        if (val < options.min || val > options.max) {
          ctx.addIssue({
            code: 'custom',
            message: `${options.label} must be between ${options.min} and ${options.max}.`,
          });
          return z.NEVER;
        }
        return val.toFixed(options.decimals);
      }

      const trimmed = val.trim();
      if (trimmed === '') return null;
      if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
        ctx.addIssue({
          code: 'custom',
          message: `${options.label} must be a valid numeric value.`,
        });
        return z.NEVER;
      }
      const [, frac = ''] = trimmed.split('.');
      if (frac.length > options.decimals) {
        ctx.addIssue({
          code: 'custom',
          message: `${options.label} supports at most ${options.decimals} decimal places.`,
        });
        return z.NEVER;
      }
      const numeric = Number(trimmed);
      if (!Number.isFinite(numeric) || numeric < options.min || numeric > options.max) {
        ctx.addIssue({
          code: 'custom',
          message: `${options.label} must be between ${options.min} and ${options.max}.`,
        });
        return z.NEVER;
      }
      return numeric.toFixed(options.decimals);
    });
}

function optionalEmailSchema(label: string) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((val, ctx) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const trimmed = val.trim().toLowerCase();
      if (trimmed === '') return null;
      if (trimmed.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        ctx.addIssue({ code: 'custom', message: `${label} must be a valid email address.` });
        return z.NEVER;
      }
      return trimmed;
    });
}

const FacilityCodeSchema = z
  .string()
  .trim()
  .min(2, 'Code must be at least 2 characters.')
  .max(40, 'Code must not exceed 40 characters.')
  .transform((val) => val.toUpperCase())
  .refine(
    (val) => /^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(val),
    'Code may use uppercase letters, numbers, hyphens, or underscores.',
  );

export const SiteSlugSchema = z
  .string()
  .trim()
  .transform((val) => normalizeOrganizationSlug(val))
  .refine(
    (val) => val.length >= 2 && val.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(val),
    'Site slug must be 2–100 lowercase alphanumeric characters with hyphens.',
  );

const FloorLevelSchema = z.union([z.number(), z.string()]).transform((val, ctx) => {
  const num = typeof val === 'number' ? val : Number(val.trim());
  if (!Number.isFinite(num) || num < -50 || num > 250) {
    ctx.addIssue({
      code: 'custom',
      message: 'Floor level must be between -50.0 (basement) and 250.0.',
    });
    return z.NEVER;
  }
  const scaled = Math.round(num * 10);
  if (Math.abs(scaled - num * 10) > 1e-6) {
    ctx.addIssue({
      code: 'custom',
      message: 'Floor level supports 0.5 mezzanine steps (at most 1 decimal place).',
    });
    return z.NEVER;
  }
  return Number((scaled / 10).toFixed(1));
});

const OptionalTimezoneSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val, ctx) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    if (trimmed === '') return null;
    if (!isValidIanaTimezone(trimmed)) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid IANA timezone identifier.' });
      return z.NEVER;
    }
    return trimmed;
  });

const PositiveCapacityDecimal = (label: string) =>
  optionalDecimalSchema({ min: 0, max: 9_999_999.99, decimals: 2, label });

const LatitudeSchema = optionalDecimalSchema({ min: -90, max: 90, decimals: 6, label: 'Latitude' });
const LongitudeSchema = optionalDecimalSchema({
  min: -180,
  max: 180,
  decimals: 6,
  label: 'Longitude',
});

export const CreateSiteRequestSchema = z
  .object({
    name: z.string().trim().min(2, 'Site name is required.').max(180),
    siteCode: FacilityCodeSchema,
    slug: z
      .string()
      .optional()
      .transform((val) => {
        if (!val || !val.trim()) return undefined;
        return normalizeOrganizationSlug(val);
      })
      .pipe(SiteSlugSchema.optional()),
    siteType: z.enum(SITE_TYPES),
    status: z.enum(['PLANNING', 'UNDER_CONSTRUCTION', 'ACTIVE']).default('PLANNING'),
    description: optionalTrimmedString(1000, 'Description'),
    country: z.string().trim().min(2, 'Country is required.').max(100),
    state: optionalTrimmedString(100, 'State/Province'),
    city: z.string().trim().min(2, 'City is required.').max(100),
    postalCode: optionalTrimmedString(30, 'Postal code'),
    addressLine1: z.string().trim().min(3, 'Street address is required.').max(250),
    addressLine2: optionalTrimmedString(250, 'Address line 2'),
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    primaryContactName: optionalTrimmedString(150, 'Primary contact name'),
    primaryContactEmail: optionalEmailSchema('Primary contact email'),
    primaryContactPhone: optionalTrimmedString(40, 'Primary contact phone'),
    emergencyContactName: optionalTrimmedString(150, 'Emergency contact name'),
    emergencyContactPhone: optionalTrimmedString(40, 'Emergency contact phone'),
    totalAreaSqm: PositiveCapacityDecimal('Total facility area'),
    usableAreaSqm: PositiveCapacityDecimal('Usable technical floor area'),
    totalPowerCapacityKw: PositiveCapacityDecimal('Total electrical capacity'),
    availablePowerCapacityKw: PositiveCapacityDecimal('Available electrical capacity'),
    coolingCapacityKw: PositiveCapacityDecimal('Cooling capacity'),
    floorLoadCapacityKgPerSqm: optionalDecimalSchema({
      min: 0,
      max: 999_999.99,
      decimals: 2,
      label: 'Floor load capacity',
    }),
    timezone: OptionalTimezoneSchema,
    locale: optionalTrimmedString(35, 'Site locale'),
    operationalHours: optionalTrimmedString(120, 'Operational hours'),
    documentationReference: optionalTrimmedString(300, 'Documentation reference'),
    internalNotes: optionalTrimmedString(2000, 'Internal notes'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if ((data.latitude != null) !== (data.longitude != null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['longitude'],
        message: 'Provide both latitude and longitude together or leave both empty.',
      });
    }
    if (
      data.usableAreaSqm != null &&
      data.totalAreaSqm != null &&
      Number(data.usableAreaSqm) > Number(data.totalAreaSqm)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['usableAreaSqm'],
        message: 'Usable technical floor area cannot exceed total facility area.',
      });
    }
    if (
      data.availablePowerCapacityKw != null &&
      data.totalPowerCapacityKw != null &&
      Number(data.availablePowerCapacityKw) > Number(data.totalPowerCapacityKw)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['availablePowerCapacityKw'],
        message: 'Available electrical capacity cannot exceed total electrical capacity.',
      });
    }
  });

export type CreateSiteRequest = z.infer<typeof CreateSiteRequestSchema>;
export type CreateSiteFormInput = z.input<typeof CreateSiteRequestSchema>;

export const UpdateSiteRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(180).optional(),
    siteCode: FacilityCodeSchema.optional(),
    slug: SiteSlugSchema.optional(),
    siteType: z.enum(SITE_TYPES).optional(),
    description: optionalTrimmedString(1000, 'Description'),
    country: z.string().trim().min(2).max(100).optional(),
    state: optionalTrimmedString(100, 'State/Province'),
    city: z.string().trim().min(2).max(100).optional(),
    postalCode: optionalTrimmedString(30, 'Postal code'),
    addressLine1: z.string().trim().min(3).max(250).optional(),
    addressLine2: optionalTrimmedString(250, 'Address line 2'),
    latitude: LatitudeSchema,
    longitude: LongitudeSchema,
    primaryContactName: optionalTrimmedString(150, 'Primary contact name'),
    primaryContactEmail: optionalEmailSchema('Primary contact email'),
    primaryContactPhone: optionalTrimmedString(40, 'Primary contact phone'),
    emergencyContactName: optionalTrimmedString(150, 'Emergency contact name'),
    emergencyContactPhone: optionalTrimmedString(40, 'Emergency contact phone'),
    totalAreaSqm: PositiveCapacityDecimal('Total facility area'),
    usableAreaSqm: PositiveCapacityDecimal('Usable technical floor area'),
    totalPowerCapacityKw: PositiveCapacityDecimal('Total electrical capacity'),
    availablePowerCapacityKw: PositiveCapacityDecimal('Available electrical capacity'),
    coolingCapacityKw: PositiveCapacityDecimal('Cooling capacity'),
    floorLoadCapacityKgPerSqm: optionalDecimalSchema({
      min: 0,
      max: 999_999.99,
      decimals: 2,
      label: 'Floor load capacity',
    }),
    timezone: OptionalTimezoneSchema,
    locale: optionalTrimmedString(35, 'Site locale'),
    operationalHours: optionalTrimmedString(120, 'Operational hours'),
    documentationReference: optionalTrimmedString(300, 'Documentation reference'),
    internalNotes: optionalTrimmedString(2000, 'Internal notes'),
  })
  .strict();

export type UpdateSiteRequest = z.infer<typeof UpdateSiteRequestSchema>;

export const UpdateSiteStatusRequestSchema = z
  .object({
    status: z.enum(SITE_STATUSES),
    reason: z
      .string()
      .trim()
      .min(5, 'Lifecycle change reason must be at least 5 characters.')
      .max(500),
  })
  .strict();

export type UpdateSiteStatusRequest = z.infer<typeof UpdateSiteStatusRequestSchema>;

export const ListSitesQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    country: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    city: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    siteType: z.preprocess(emptyToUndefined, z.enum(SITE_TYPES).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(SITE_STATUSES).optional()),
    roomType: z.preprocess(emptyToUndefined, z.enum(ROOM_TYPES).optional()),
    operationalStatus: z.preprocess(emptyToUndefined, z.enum(FACILITY_ENTITY_STATUSES).optional()),
    includeArchived: z.coerce.boolean().default(false),
    sortBy: z.enum(SITE_SORT_FIELDS).default('name'),
    sortOrder: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListSitesQuery = z.infer<typeof ListSitesQuerySchema>;

export const SiteSlugAvailabilityQuerySchema = z
  .object({
    slug: z.string().trim().min(2).max(100),
    excludeSiteId: z.preprocess(emptyToUndefined, z.uuid().optional()),
  })
  .strict();

export type SiteSlugAvailabilityQuery = z.infer<typeof SiteSlugAvailabilityQuerySchema>;

export const CreateBuildingRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Building name is required.').max(150),
    buildingCode: FacilityCodeSchema,
    description: optionalTrimmedString(1000, 'Description'),
    status: z.enum(['PLANNING', 'ACTIVE', 'MAINTENANCE', 'INACTIVE']).default('ACTIVE'),
  })
  .strict();

export type CreateBuildingRequest = z.infer<typeof CreateBuildingRequestSchema>;
export type CreateBuildingFormInput = z.input<typeof CreateBuildingRequestSchema>;

export const UpdateBuildingRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    buildingCode: FacilityCodeSchema.optional(),
    description: optionalTrimmedString(1000, 'Description'),
    status: z.enum(FACILITY_ENTITY_STATUSES).optional(),
  })
  .strict();

export type UpdateBuildingRequest = z.infer<typeof UpdateBuildingRequestSchema>;

export const ListBuildingsQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(FACILITY_ENTITY_STATUSES).optional()),
    includeArchived: z.coerce.boolean().default(false),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListBuildingsQuery = z.infer<typeof ListBuildingsQuerySchema>;

export const CreateFloorRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Floor name is required.').max(150),
    floorCode: FacilityCodeSchema,
    floorLevel: FloorLevelSchema,
    description: optionalTrimmedString(1000, 'Description'),
    status: z.enum(['PLANNING', 'ACTIVE', 'MAINTENANCE', 'INACTIVE']).default('ACTIVE'),
  })
  .strict();

export type CreateFloorRequest = z.infer<typeof CreateFloorRequestSchema>;
export type CreateFloorFormInput = z.input<typeof CreateFloorRequestSchema>;

export const UpdateFloorRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    floorCode: FacilityCodeSchema.optional(),
    floorLevel: FloorLevelSchema.optional(),
    description: optionalTrimmedString(1000, 'Description'),
    status: z.enum(FACILITY_ENTITY_STATUSES).optional(),
  })
  .strict();

export type UpdateFloorRequest = z.infer<typeof UpdateFloorRequestSchema>;

export const ListFloorsQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(FACILITY_ENTITY_STATUSES).optional()),
    includeArchived: z.coerce.boolean().default(false),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();

export type ListFloorsQuery = z.infer<typeof ListFloorsQuerySchema>;

export const CreateRoomRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Room or hall name is required.').max(150),
    roomCode: FacilityCodeSchema,
    roomType: z.enum(ROOM_TYPES),
    description: optionalTrimmedString(1000, 'Description'),
    areaSqm: PositiveCapacityDecimal('Room area'),
    status: z.enum(['PLANNING', 'ACTIVE', 'MAINTENANCE', 'INACTIVE']).default('ACTIVE'),
  })
  .strict();

export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;
export type CreateRoomFormInput = z.input<typeof CreateRoomRequestSchema>;

export const UpdateRoomRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    roomCode: FacilityCodeSchema.optional(),
    roomType: z.enum(ROOM_TYPES).optional(),
    description: optionalTrimmedString(1000, 'Description'),
    areaSqm: PositiveCapacityDecimal('Room area'),
    status: z.enum(FACILITY_ENTITY_STATUSES).optional(),
  })
  .strict();

export type UpdateRoomRequest = z.infer<typeof UpdateRoomRequestSchema>;

export const ListRoomsQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    roomType: z.preprocess(emptyToUndefined, z.enum(ROOM_TYPES).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(FACILITY_ENTITY_STATUSES).optional()),
    includeArchived: z.coerce.boolean().default(false),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();

export type ListRoomsQuery = z.infer<typeof ListRoomsQuerySchema>;

export const CreateRowRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Row name is required.').max(150),
    rowCode: FacilityCodeSchema,
    description: optionalTrimmedString(1000, 'Description'),
    orientation: z.enum(ROW_ORIENTATIONS).default('UNSPECIFIED'),
    status: z.enum(['PLANNING', 'ACTIVE', 'MAINTENANCE', 'INACTIVE']).default('ACTIVE'),
  })
  .strict();

export type CreateRowRequest = z.infer<typeof CreateRowRequestSchema>;
export type CreateRowFormInput = z.input<typeof CreateRowRequestSchema>;

export const UpdateRowRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    rowCode: FacilityCodeSchema.optional(),
    description: optionalTrimmedString(1000, 'Description'),
    orientation: z.enum(ROW_ORIENTATIONS).optional(),
    status: z.enum(FACILITY_ENTITY_STATUSES).optional(),
  })
  .strict();

export type UpdateRowRequest = z.infer<typeof UpdateRowRequestSchema>;

export const ListRowsQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(FACILITY_ENTITY_STATUSES).optional()),
    includeArchived: z.coerce.boolean().default(false),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();

export type ListRowsQuery = z.infer<typeof ListRowsQuerySchema>;

export const SetMembershipSiteAssignmentsRequestSchema = z
  .object({
    siteIds: z.array(z.uuid('Each site ID must be a valid UUID.')).max(100),
  })
  .strict();

export type SetMembershipSiteAssignmentsRequest = z.infer<
  typeof SetMembershipSiteAssignmentsRequestSchema
>;

export const SiteSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  name: z.string(),
  siteCode: z.string(),
  slug: z.string(),
  siteType: z.enum(SITE_TYPES),
  status: z.enum(SITE_STATUSES),
  country: z.string(),
  state: z.string().nullable(),
  city: z.string(),
  buildingCount: z.number().int().nonnegative(),
  floorCount: z.number().int().nonnegative(),
  roomCount: z.number().int().nonnegative(),
  rowCount: z.number().int().nonnegative(),
  effectiveTimezone: z.string(),
  updatedAt: z.string(),
  createdAt: z.string(),
});

export type SiteSummary = z.infer<typeof SiteSummarySchema>;

export const SiteDetailSchema = SiteSummarySchema.extend({
  description: z.string().nullable(),
  postalCode: z.string().nullable(),
  addressLine1: z.string(),
  addressLine2: z.string().nullable(),
  latitude: z.string().nullable(),
  longitude: z.string().nullable(),
  contactsVisible: z.boolean(),
  primaryContactName: z.string().nullable(),
  primaryContactEmail: z.string().nullable(),
  primaryContactPhone: z.string().nullable(),
  emergencyContactName: z.string().nullable(),
  emergencyContactPhone: z.string().nullable(),
  totalAreaSqm: z.string().nullable(),
  usableAreaSqm: z.string().nullable(),
  totalPowerCapacityKw: z.string().nullable(),
  availablePowerCapacityKw: z.string().nullable(),
  coolingCapacityKw: z.string().nullable(),
  floorLoadCapacityKgPerSqm: z.string().nullable(),
  timezone: z.string().nullable(),
  locale: z.string().nullable(),
  effectiveLocale: z.string(),
  operationalHours: z.string().nullable(),
  documentationReference: z.string().nullable(),
  internalNotes: z.string().nullable(),
  suspendedAt: z.string().nullable(),
  decommissionedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  allowedNextStatuses: z.array(z.enum(SITE_STATUSES)),
});

export type SiteDetail = z.infer<typeof SiteDetailSchema>;

export const SitesListPayloadSchema = z.object({
  items: z.array(SiteSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
  restrictedSiteIds: z.array(z.uuid()).nullable(),
});

export type SitesListPayload = z.infer<typeof SitesListPayloadSchema>;

export const SiteSlugAvailabilityPayloadSchema = z.object({
  slug: z.string(),
  available: z.boolean(),
  reason: z.string().optional(),
});

export type SiteSlugAvailabilityPayload = z.infer<typeof SiteSlugAvailabilityPayloadSchema>;

export const BuildingSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  siteId: z.uuid(),
  name: z.string(),
  buildingCode: z.string(),
  description: z.string().nullable(),
  status: z.enum(FACILITY_ENTITY_STATUSES),
  floorCount: z.number().int().nonnegative(),
  roomCount: z.number().int().nonnegative(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type BuildingSummary = z.infer<typeof BuildingSummarySchema>;

export const BuildingsListPayloadSchema = z.object({
  items: z.array(BuildingSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type BuildingsListPayload = z.infer<typeof BuildingsListPayloadSchema>;

export const FloorSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  siteId: z.uuid().optional(),
  buildingId: z.uuid(),
  name: z.string(),
  floorCode: z.string(),
  floorLevel: z.number(),
  description: z.string().nullable(),
  status: z.enum(FACILITY_ENTITY_STATUSES),
  roomCount: z.number().int().nonnegative(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type FloorSummary = z.infer<typeof FloorSummarySchema>;

export const FloorsListPayloadSchema = z.object({
  items: z.array(FloorSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type FloorsListPayload = z.infer<typeof FloorsListPayloadSchema>;

export const RoomSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  siteId: z.uuid().optional(),
  buildingId: z.uuid().optional(),
  floorId: z.uuid(),
  name: z.string(),
  roomCode: z.string(),
  roomType: z.enum(ROOM_TYPES),
  description: z.string().nullable(),
  areaSqm: z.string().nullable(),
  status: z.enum(FACILITY_ENTITY_STATUSES),
  rowCount: z.number().int().nonnegative(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type RoomSummary = z.infer<typeof RoomSummarySchema>;

export const RoomsListPayloadSchema = z.object({
  items: z.array(RoomSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type RoomsListPayload = z.infer<typeof RoomsListPayloadSchema>;

export const RowSummarySchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  siteId: z.uuid().optional(),
  buildingId: z.uuid().optional(),
  floorId: z.uuid().optional(),
  roomId: z.uuid(),
  name: z.string(),
  rowCode: z.string(),
  description: z.string().nullable(),
  orientation: z.enum(ROW_ORIENTATIONS),
  status: z.enum(FACILITY_ENTITY_STATUSES),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type RowSummary = z.infer<typeof RowSummarySchema>;

export const RowsListPayloadSchema = z.object({
  items: z.array(RowSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type RowsListPayload = z.infer<typeof RowsListPayloadSchema>;

export const HierarchyRowNodeSchema = RowSummarySchema;
export const HierarchyRoomNodeSchema = RoomSummarySchema.extend({
  rows: z.array(HierarchyRowNodeSchema),
});
export const HierarchyFloorNodeSchema = FloorSummarySchema.extend({
  rooms: z.array(HierarchyRoomNodeSchema),
});
export const HierarchyBuildingNodeSchema = BuildingSummarySchema.extend({
  floors: z.array(HierarchyFloorNodeSchema),
});
export const SiteHierarchyPayloadSchema = z.object({
  site: SiteDetailSchema,
  buildings: z.array(HierarchyBuildingNodeSchema),
});

export type SiteHierarchyPayload = z.infer<typeof SiteHierarchyPayloadSchema>;

export const MembershipSiteAssignmentsPayloadSchema = z.object({
  membershipId: z.uuid(),
  unrestrictedAccess: z.boolean(),
  assignedSites: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      siteCode: z.string(),
      status: z.enum(SITE_STATUSES),
    }),
  ),
});

export type MembershipSiteAssignmentsPayload = z.infer<
  typeof MembershipSiteAssignmentsPayloadSchema
>;

export const SitesListApiResponseSchema = createApiSuccessSchema(SitesListPayloadSchema);
export const SiteDetailApiResponseSchema = createApiSuccessSchema(SiteDetailSchema);
export const SiteSlugAvailabilityApiResponseSchema = createApiSuccessSchema(
  SiteSlugAvailabilityPayloadSchema,
);
export const SiteHierarchyApiResponseSchema = createApiSuccessSchema(SiteHierarchyPayloadSchema);
export const BuildingsListApiResponseSchema = createApiSuccessSchema(BuildingsListPayloadSchema);
export const BuildingDetailApiResponseSchema = createApiSuccessSchema(BuildingSummarySchema);
export const FloorsListApiResponseSchema = createApiSuccessSchema(FloorsListPayloadSchema);
export const FloorDetailApiResponseSchema = createApiSuccessSchema(FloorSummarySchema);
export const RoomsListApiResponseSchema = createApiSuccessSchema(RoomsListPayloadSchema);
export const RoomDetailApiResponseSchema = createApiSuccessSchema(RoomSummarySchema);
export const RowsListApiResponseSchema = createApiSuccessSchema(RowsListPayloadSchema);
export const RowDetailApiResponseSchema = createApiSuccessSchema(RowSummarySchema);
export const SiteAuditListApiResponseSchema = createApiSuccessSchema(
  z.object({
    items: z.array(OrganizationAuditEventItemSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    hasMore: z.boolean(),
  }),
);
export const MembershipSiteAssignmentsApiResponseSchema = createApiSuccessSchema(
  MembershipSiteAssignmentsPayloadSchema,
);
