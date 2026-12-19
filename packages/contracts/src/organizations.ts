import { z } from 'zod';
import { createApiSuccessSchema } from './api-response.js';
import { AuthStatePayloadSchema } from './auth.js';

export const ORGANIZATION_TYPES = [
  'COLOCATION_PROVIDER',
  'MANAGED_SERVICE_PROVIDER',
  'ENTERPRISE_IT',
  'CORPORATE_DATA_CENTER',
  'HOSTING_PROVIDER',
  'FINANCIAL_INSTITUTION',
  'HEALTHCARE_INFRASTRUCTURE',
  'OTHER',
] as const;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export const ORGANIZATION_TYPE_LABELS: Readonly<Record<OrganizationType, string>> = {
  COLOCATION_PROVIDER: 'Colocation Provider',
  MANAGED_SERVICE_PROVIDER: 'Managed Service Provider (MSP)',
  ENTERPRISE_IT: 'Enterprise IT Department',
  CORPORATE_DATA_CENTER: 'Corporate Data Center Operator',
  HOSTING_PROVIDER: 'Hosting Provider',
  FINANCIAL_INSTITUTION: 'Banking & Financial Institution',
  HEALTHCARE_INFRASTRUCTURE: 'Healthcare Infrastructure Operator',
  OTHER: 'Other Infrastructure Operator',
};

export const ORGANIZATION_STATUSES = ['PROVISIONING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const ORGANIZATION_DATE_FORMATS = [
  'YYYY-MM-DD',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'DD MMM YYYY',
] as const;
export type OrganizationDateFormat = (typeof ORGANIZATION_DATE_FORMATS)[number];

export const ORGANIZATION_POWER_UNITS = ['kW', 'W'] as const;
export type OrganizationPowerUnit = (typeof ORGANIZATION_POWER_UNITS)[number];

export const ORGANIZATION_TEMPERATURE_UNITS = ['C', 'F'] as const;
export type OrganizationTemperatureUnit = (typeof ORGANIZATION_TEMPERATURE_UNITS)[number];

export const ORGANIZATION_WEEK_START_DAYS = ['MONDAY', 'SUNDAY'] as const;
export type OrganizationWeekStartDay = (typeof ORGANIZATION_WEEK_START_DAYS)[number];

export const RESERVED_ORGANIZATION_SLUGS = new Set<string>([
  'admin',
  'api',
  'app',
  'assets',
  'auth',
  'billing',
  'dashboard',
  'dcam',
  'default',
  'docs',
  'health',
  'internal',
  'login',
  'logout',
  'metrics',
  'new',
  'null',
  'org',
  'organization',
  'organizations',
  'overview',
  'platform',
  'portal',
  'public',
  'racks',
  'rbac',
  'register',
  'root',
  'settings',
  'sites',
  'static',
  'status',
  'support',
  'system',
  'tenant',
  'tenants',
  'undefined',
  'user',
  'users',
  'www',
]);

export const ORGANIZATION_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ORGANIZATION_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,39}$/;
export const ORGANIZATION_CURRENCY_REGEX = /^[A-Z]{3}$/;
export const ORGANIZATION_LOCALE_REGEX =
  /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/;

export function normalizeOrganizationSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 63)
    .replace(/-+$/g, '');
}

export function isReservedOrganizationSlug(slug: string): boolean {
  return RESERVED_ORGANIZATION_SLUGS.has(slug.trim().toLowerCase());
}

export function isValidIanaTimezone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) {
    return false;
  }
  if (trimmed !== 'UTC' && !trimmed.includes('/')) {
    return false;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function isValidBcp47Locale(value: string): boolean {
  const trimmed = value.trim();
  if (!ORGANIZATION_LOCALE_REGEX.test(trimmed)) {
    return false;
  }
  try {
    new Intl.Locale(trimmed);
    return true;
  } catch {
    return false;
  }
}

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  return value;
}

function createOptionalTrimmedString(max: number, min = 1) {
  return optionalField(z.string().trim().min(min).max(max));
}

function createNullableTrimmedString(max: number, min = 1) {
  return nullableField(z.string().trim().min(min).max(max));
}

function optionalField<TOutput>(schema: z.ZodType<TOutput, string>) {
  return z
    .string()
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      const trimmed = value.trim();
      return trimmed === '' ? undefined : trimmed;
    })
    .pipe(schema.optional());
}

function nullableField<TOutput>(schema: z.ZodType<TOutput, string>) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    })
    .pipe(schema.nullable().optional());
}

export const OrganizationSlugInputSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Organization slug must be at least 3 characters.')
  .max(63, 'Organization slug must not exceed 63 characters.')
  .regex(
    ORGANIZATION_SLUG_REGEX,
    'Slug may contain lowercase letters, numbers, and single hyphens only.',
  )
  .refine((slug) => !isReservedOrganizationSlug(slug), {
    message: 'This organization slug is reserved by the platform.',
  });

const SafeHttpUrlBaseSchema = z
  .string()
  .trim()
  .max(300, 'URL must not exceed 300 characters.')
  .url('Enter a valid URL.')
  .refine(
    (value) => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(value),
    'Enter a valid http:// or https:// URL.',
  );

const OrganizationCodeBaseSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => ORGANIZATION_CODE_REGEX.test(value),
    'Organization code must be 2-40 characters using A-Z, 0-9, hyphen, or underscore.',
  );

const OrganizationEmailBaseSchema = z
  .string()
  .trim()
  .min(3, 'Email address is invalid.')
  .max(320, 'Email address must not exceed 320 characters.')
  .email('Enter a valid email address.')
  .transform((value) => value.toLowerCase());

const OrganizationPhoneBaseSchema = z
  .string()
  .trim()
  .regex(/^[+0-9()\-\s.]{5,40}$/, 'Enter a valid phone number (5-40 digits and phone symbols).');

export const TimezoneSchema = z
  .string()
  .trim()
  .min(1, 'Timezone is required.')
  .max(64, 'Timezone must not exceed 64 characters.')
  .refine(isValidIanaTimezone, 'Enter a valid IANA timezone (e.g., UTC or America/New_York).');

export const LocaleSchema = z
  .string()
  .trim()
  .min(2, 'Locale is required.')
  .max(35, 'Locale must not exceed 35 characters.')
  .refine(isValidBcp47Locale, 'Enter a valid locale code (e.g., en-US or en-GB).');

export const CurrencySchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => ORGANIZATION_CURRENCY_REGEX.test(value),
    'Enter a valid 3-letter ISO currency code (e.g., USD, EUR).',
  );

export const CreateOrganizationRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Organization name must be at least 2 characters.')
      .max(200, 'Organization name must not exceed 200 characters.'),
    slug: optionalField(OrganizationSlugInputSchema),
    organizationType: z.enum(ORGANIZATION_TYPES, {
      error: 'Select a valid organization type.',
    }),
    description: createOptionalTrimmedString(1000),
    legalName: createOptionalTrimmedString(250, 2),
    organizationCode: optionalField(OrganizationCodeBaseSchema),
    logoUrl: optionalField(SafeHttpUrlBaseSchema.max(500)),
    website: optionalField(SafeHttpUrlBaseSchema),
    primaryEmail: optionalField(OrganizationEmailBaseSchema),
    contactPhone: optionalField(OrganizationPhoneBaseSchema),
    country: createOptionalTrimmedString(100, 2),
    state: createOptionalTrimmedString(100),
    city: createOptionalTrimmedString(100),
    postalCode: createOptionalTrimmedString(30),
    businessAddress: createOptionalTrimmedString(500),
    timezone: TimezoneSchema.default('UTC'),
    defaultLocale: LocaleSchema.default('en-US'),
    defaultCurrency: CurrencySchema.default('USD'),
    dateFormat: z.enum(ORGANIZATION_DATE_FORMATS).default('YYYY-MM-DD'),
    activateInSession: z.boolean().default(true),
  })
  .strict();

export type CreateOrganizationRequest = z.infer<typeof CreateOrganizationRequestSchema>;
export type CreateOrganizationFormInput = z.input<typeof CreateOrganizationRequestSchema>;

export const UpdateOrganizationRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Organization name must be at least 2 characters.')
      .max(200, 'Organization name must not exceed 200 characters.')
      .optional(),
    slug: OrganizationSlugInputSchema.optional(),
    organizationType: z.enum(ORGANIZATION_TYPES).optional(),
    description: createNullableTrimmedString(1000),
    legalName: createNullableTrimmedString(250, 2),
    organizationCode: nullableField(OrganizationCodeBaseSchema),
    logoUrl: nullableField(SafeHttpUrlBaseSchema.max(500)),
    website: nullableField(SafeHttpUrlBaseSchema),
    primaryEmail: nullableField(OrganizationEmailBaseSchema),
    contactPhone: nullableField(OrganizationPhoneBaseSchema),
    country: createNullableTrimmedString(100, 2),
    state: createNullableTrimmedString(100),
    city: createNullableTrimmedString(100),
    postalCode: createNullableTrimmedString(30),
    businessAddress: createNullableTrimmedString(500),
  })
  .strict();

export type UpdateOrganizationRequest = z.infer<typeof UpdateOrganizationRequestSchema>;
export type UpdateOrganizationFormInput = z.input<typeof UpdateOrganizationRequestSchema>;

export const UpdateOrganizationSettingsRequestSchema = z
  .object({
    timezone: TimezoneSchema.optional(),
    defaultLocale: LocaleSchema.optional(),
    defaultCurrency: CurrencySchema.optional(),
    dateFormat: z.enum(ORGANIZATION_DATE_FORMATS).optional(),
    powerUnit: z.enum(ORGANIZATION_POWER_UNITS).optional(),
    temperatureUnit: z.enum(ORGANIZATION_TEMPERATURE_UNITS).optional(),
    weekStartsOn: z.enum(ORGANIZATION_WEEK_START_DAYS).optional(),
  })
  .strict();

export type UpdateOrganizationSettingsRequest = z.infer<
  typeof UpdateOrganizationSettingsRequestSchema
>;

export const UpdateOrganizationStatusRequestSchema = z
  .object({
    status: z.enum(ORGANIZATION_STATUSES),
    reason: z
      .string()
      .trim()
      .min(5, 'Lifecycle change reason must be at least 5 characters.')
      .max(500, 'Lifecycle change reason must not exceed 500 characters.'),
  })
  .strict();

export type UpdateOrganizationStatusRequest = z.infer<typeof UpdateOrganizationStatusRequestSchema>;

export const TransferOrganizationOwnershipRequestSchema = z
  .object({
    targetMembershipId: z.uuid('Select a valid target active membership UUID.'),
    confirmationSlug: z
      .string()
      .trim()
      .min(1, 'Enter the organization slug to confirm ownership transfer.'),
    reason: createOptionalTrimmedString(500, 3),
  })
  .strict();

export type TransferOrganizationOwnershipRequest = z.infer<
  typeof TransferOrganizationOwnershipRequestSchema
>;
export type TransferOrganizationOwnershipFormInput = z.input<
  typeof TransferOrganizationOwnershipRequestSchema
>;

export const ListOrganizationsQuerySchema = z
  .object({
    search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(ORGANIZATION_STATUSES).optional()),
    organizationType: z.preprocess(emptyToUndefined, z.enum(ORGANIZATION_TYPES).optional()),
    includeArchived: z.preprocess((value) => {
      if (typeof value === 'boolean') return value;
      if (typeof value === 'string') return value.trim().toLowerCase() === 'true';
      return false;
    }, z.boolean().default(false)),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListOrganizationsQuery = z.infer<typeof ListOrganizationsQuerySchema>;

export const SlugAvailabilityQuerySchema = z
  .object({
    slug: z.string().trim().min(1, 'Slug query parameter is required.').max(100),
  })
  .strict();

export type SlugAvailabilityQuery = z.infer<typeof SlugAvailabilityQuerySchema>;

export const OrganizationRoleBadgeSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  scope: z.enum(['SYSTEM', 'TENANT']),
});

export type OrganizationRoleBadge = z.infer<typeof OrganizationRoleBadgeSchema>;

export const OrganizationSettingsPayloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  timezone: z.string(),
  defaultLocale: z.string(),
  defaultCurrency: z.string(),
  dateFormat: z.enum(ORGANIZATION_DATE_FORMATS),
  powerUnit: z.enum(ORGANIZATION_POWER_UNITS),
  temperatureUnit: z.enum(ORGANIZATION_TEMPERATURE_UNITS),
  weekStartsOn: z.enum(ORGANIZATION_WEEK_START_DAYS),
  updatedAt: z.string(),
});

export type OrganizationSettingsPayload = z.infer<typeof OrganizationSettingsPayloadSchema>;

export const OrganizationSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  organizationCode: z.string().nullable(),
  organizationType: z.enum(ORGANIZATION_TYPES),
  logoUrl: z.string().nullable(),
  status: z.enum(ORGANIZATION_STATUSES),
  membershipId: z.uuid(),
  membershipStatus: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED']),
  joinedAt: z.string().nullable(),
  roles: z.array(OrganizationRoleBadgeSchema),
  isOwner: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type OrganizationSummary = z.infer<typeof OrganizationSummarySchema>;

export const OrganizationDetailSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  legalName: z.string().nullable(),
  organizationCode: z.string().nullable(),
  organizationType: z.enum(ORGANIZATION_TYPES),
  logoUrl: z.string().nullable(),
  description: z.string().nullable(),
  primaryEmail: z.string().nullable(),
  contactPhone: z.string().nullable(),
  website: z.string().nullable(),
  country: z.string().nullable(),
  state: z.string().nullable(),
  city: z.string().nullable(),
  postalCode: z.string().nullable(),
  businessAddress: z.string().nullable(),
  status: z.enum(ORGANIZATION_STATUSES),
  ownerMembershipId: z.uuid().nullable(),
  suspendedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  callerMembership: z.object({
    membershipId: z.uuid(),
    membershipStatus: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED']),
    joinedAt: z.string().nullable(),
    isOwner: z.boolean(),
    roles: z.array(OrganizationRoleBadgeSchema),
    permissions: z.array(z.string()),
  }),
  settings: OrganizationSettingsPayloadSchema,
});

export type OrganizationDetail = z.infer<typeof OrganizationDetailSchema>;

export const OrganizationListPayloadSchema = z.object({
  items: z.array(OrganizationSummarySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  hasMore: z.boolean(),
});

export type OrganizationListPayload = z.infer<typeof OrganizationListPayloadSchema>;

export const CreateOrganizationResponseSchema = z.object({
  organization: OrganizationDetailSchema,
  authState: AuthStatePayloadSchema.nullable(),
});

export type CreateOrganizationResponse = z.infer<typeof CreateOrganizationResponseSchema>;

export const SlugAvailabilityPayloadSchema = z.object({
  normalizedSlug: z.string(),
  validFormat: z.boolean(),
  reserved: z.boolean(),
  available: z.boolean(),
  reason: z.string(),
});

export type SlugAvailabilityPayload = z.infer<typeof SlugAvailabilityPayloadSchema>;

export const OrganizationTransferCandidateSchema = z.object({
  membershipId: z.uuid(),
  displayName: z.string(),
  email: z.string(),
});

export type OrganizationTransferCandidate = z.infer<typeof OrganizationTransferCandidateSchema>;

export const OrganizationStatusSummarySchema = z.object({
  id: z.uuid(),
  status: z.enum(ORGANIZATION_STATUSES),
  updatedAt: z.string(),
});

export type OrganizationStatusSummary = z.infer<typeof OrganizationStatusSummarySchema>;

export const OrganizationListApiResponseSchema = createApiSuccessSchema(
  OrganizationListPayloadSchema,
);
export const OrganizationDetailApiResponseSchema = createApiSuccessSchema(OrganizationDetailSchema);
export const CreateOrganizationApiResponseSchema = createApiSuccessSchema(
  CreateOrganizationResponseSchema,
);
export const OrganizationSettingsApiResponseSchema = createApiSuccessSchema(
  OrganizationSettingsPayloadSchema,
);
export const SlugAvailabilityApiResponseSchema = createApiSuccessSchema(
  SlugAvailabilityPayloadSchema,
);
export const OrganizationTransferCandidatesApiResponseSchema = createApiSuccessSchema(
  z.array(OrganizationTransferCandidateSchema),
);
export const OrganizationStatusTransitionApiResponseSchema = createApiSuccessSchema(
  z.union([OrganizationDetailSchema, OrganizationStatusSummarySchema]),
);
