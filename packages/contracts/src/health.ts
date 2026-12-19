import { z } from 'zod';
import { createApiSuccessSchema } from './api-response.js';

/**
 * Dependency readiness values.
 * Unconfigured services MUST report "unconfigured" rather than falsely claiming "healthy".
 */
export const DependencyStateSchema = z.enum(['unconfigured', 'healthy', 'unavailable']);
export type DependencyState = z.infer<typeof DependencyStateSchema>;

export const RuntimeEnvironmentSchema = z.enum(['development', 'test', 'staging', 'production']);
export type RuntimeEnvironment = z.infer<typeof RuntimeEnvironmentSchema>;

export const HealthStatusPayloadSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('dcam-api'),
  version: z.string(),
  environment: RuntimeEnvironmentSchema,
  timestamp: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  dependencies: z.object({
    database: DependencyStateSchema,
    redis: DependencyStateSchema,
    storage: DependencyStateSchema,
  }),
});

export type HealthStatusPayload = z.infer<typeof HealthStatusPayloadSchema>;

export const HealthApiResponseSchema = createApiSuccessSchema(HealthStatusPayloadSchema);
export type HealthApiResponse = z.infer<typeof HealthApiResponseSchema>;
