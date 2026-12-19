import { z } from 'zod';

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const booleanString = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return value;
}, z.boolean());

const postgresUrlSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .url()
    .refine(
      (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
      'DATABASE_URL must use the postgresql:// or postgres:// scheme.',
    )
    .optional(),
);

export const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_URL: z.string().url().default('http://localhost:4000'),
    WEB_URL: z.string().url().default('http://localhost:3000'),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SWAGGER_ENABLED: booleanString.optional(),
    APP_VERSION: z.string().min(1).default('0.1.0'),
    // PostgreSQL & Pooling configuration
    DATABASE_URL: postgresUrlSchema,
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
    DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(5_000),
    DATABASE_SSL_MODE: z.enum(['disable', 'require', 'verify-full']).optional(),
    DATABASE_STRICT_STARTUP: booleanString.optional(),
    // Reserved infrastructure variables (optional in current phase; validated when supplied)
    REDIS_URL: optionalNonEmptyString,
    JWT_SECRET: optionalNonEmptyString,
    AWS_REGION: optionalNonEmptyString,
    AWS_S3_BUCKET: optionalNonEmptyString,
    OPENAI_API_KEY: optionalNonEmptyString,
  })
  .superRefine((env, ctx) => {
    const origins = env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);

    if (origins.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'CORS_ORIGINS must specify at least one allowed origin.',
      });
    }

    if (env.NODE_ENV === 'production' && origins.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'Wildcard (*) CORS_ORIGINS is forbidden in production.',
      });
    }

    if (env.NODE_ENV === 'production' && env.DATABASE_SSL_MODE === 'disable') {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_SSL_MODE'],
        message: 'DATABASE_SSL_MODE=disable is forbidden in production.',
      });
    }

    if (env.JWT_SECRET && env.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 characters when provided.',
      });
    }

    if (
      env.NODE_ENV === 'production' &&
      env.JWT_SECRET &&
      /^(change[-_]?me|secret|dev|test|default)/i.test(env.JWT_SECRET)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'Insecure placeholder JWT_SECRET is forbidden in production.',
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function validateApiEnv(rawEnv: Record<string, unknown>): ApiEnv {
  const parsed = apiEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${formatted}`);
  }
  return parsed.data;
}
