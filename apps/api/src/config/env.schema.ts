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
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    JWT_ISSUER: z.string().min(1).default('dcam-api'),
    JWT_AUDIENCE: z.string().min(1).default('dcam-platform'),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(604_800),
    SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(604_800),
    PASSWORD_RESET_TTL_SECONDS: z.coerce.number().int().min(300).max(3600).default(1800),
    EMAIL_VERIFICATION_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(86_400),
    INVITATION_TTL_SECONDS: z.coerce.number().int().min(3600).max(2_592_000).default(604_800),
    COOKIE_DOMAIN: optionalNonEmptyString,
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_SECURE: booleanString.optional(),
    IP_HASH_SECRET: optionalNonEmptyString,
    AUTH_RATE_LIMIT_TTL_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(20),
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

    if ((env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') && !env.JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: `JWT_SECRET is required in ${env.NODE_ENV}.`,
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
      (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') &&
      env.JWT_SECRET &&
      /^(change[-_]?me|secret|dev|test|default)/i.test(env.JWT_SECRET)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'Insecure placeholder JWT_SECRET is forbidden in production.',
      });
    }

    if (env.COOKIE_SAME_SITE === 'none' && env.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE=false is invalid when COOKIE_SAME_SITE=none.',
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
