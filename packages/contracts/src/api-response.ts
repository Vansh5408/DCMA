import { z } from 'zod';

/**
 * Canonical machine-readable API error codes shared across frontend and backend.
 */
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const ApiErrorDetailSchema = z.object({
  field: z.string().optional(),
  reason: z.string(),
});

export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export const ApiErrorBodySchema = z.object({
  code: z.string(),
  message: z.string(),
  status: z.number().int().min(400).max(599),
  requestId: z.string(),
  timestamp: z.string(),
  path: z.string(),
  details: z.array(ApiErrorDetailSchema).optional(),
});

export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;

export const ApiErrorResponseSchema = z.object({
  error: ApiErrorBodySchema,
});

export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const PaginationMetaSchema = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
  total: z.number().int().nonnegative().optional(),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const ApiMetaSchema = z.object({
  requestId: z.string(),
  timestamp: z.string(),
  pagination: PaginationMetaSchema.optional(),
});

export type ApiMeta = z.infer<typeof ApiMetaSchema>;

export interface ApiSuccessResponse<T> {
  data: T;
  meta: ApiMeta;
}

export function createApiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    data: dataSchema,
    meta: ApiMetaSchema,
  });
}
