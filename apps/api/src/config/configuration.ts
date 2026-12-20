import { randomBytes } from 'node:crypto';
import type { ApiEnv } from './env.schema.js';

export interface DatabaseConfig {
  url: string | null;
  poolMax: number;
  idleTimeoutMs: number;
  connectionTimeoutMs: number;
  sslMode: 'disable' | 'require' | 'verify-full';
  strictStartup: boolean;
}

export interface AuthConfig {
  jwtSecret: string;
  jwtSecretIsEphemeral: boolean;
  accessTtlSeconds: number;
  jwtIssuer: string;
  jwtAudience: string;
  refreshTokenTtlSeconds: number;
  sessionTtlSeconds: number;
  passwordResetTtlSeconds: number;
  emailVerificationTtlSeconds: number;
  invitationTtlSeconds: number;
  cookieDomain: string | undefined;
  cookieSameSite: 'lax' | 'strict' | 'none';
  cookieSecure: boolean;
  ipHashSecret: string;
  rateLimitTtlMs: number;
  rateLimitMax: number;
}

export interface AppConfig {
  nodeEnv: ApiEnv['NODE_ENV'];
  port: number;
  apiUrl: string;
  webUrl: string;
  corsOrigins: string[];
  redisUrl: string | null;
  logLevel: ApiEnv['LOG_LEVEL'];
  swaggerEnabled: boolean;
  appVersion: string;
  database: DatabaseConfig;
  auth: AuthConfig;
  configuredDependencies: {
    database: boolean;
    redis: boolean;
    storage: boolean;
  };
}

export function buildAppConfig(env: ApiEnv): AppConfig {
  const corsOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const defaultSslMode = env.NODE_ENV === 'production' ? 'require' : 'disable';
  const jwtSecretIsEphemeral = !env.JWT_SECRET;
  // In dev/test without JWT_SECRET, mint a per-process CSPRNG secret so no static key ever exists in source.
  const jwtSecret = env.JWT_SECRET ?? randomBytes(48).toString('hex');
  const cookieSecure =
    env.COOKIE_SECURE ??
    (env.NODE_ENV === 'production' ||
      env.NODE_ENV === 'staging' ||
      env.COOKIE_SAME_SITE === 'none');

  return {
    nodeEnv: env.NODE_ENV,
    port: env.API_PORT,
    apiUrl: env.API_URL,
    webUrl: env.WEB_URL,
    corsOrigins,
    redisUrl: env.REDIS_URL ?? null,
    logLevel: env.NODE_ENV === 'test' && !process.env['LOG_LEVEL'] ? 'silent' : env.LOG_LEVEL,
    swaggerEnabled: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    appVersion: env.APP_VERSION,
    database: {
      url: env.DATABASE_URL ?? null,
      poolMax: env.DATABASE_POOL_MAX,
      idleTimeoutMs: env.DATABASE_POOL_IDLE_TIMEOUT_MS,
      connectionTimeoutMs: env.DATABASE_CONNECTION_TIMEOUT_MS,
      sslMode: env.DATABASE_SSL_MODE ?? defaultSslMode,
      strictStartup: env.DATABASE_STRICT_STARTUP ?? false,
    },
    auth: {
      jwtSecret,
      jwtSecretIsEphemeral,
      accessTtlSeconds: env.JWT_ACCESS_TTL_SECONDS,
      jwtIssuer: env.JWT_ISSUER,
      jwtAudience: env.JWT_AUDIENCE,
      refreshTokenTtlSeconds: env.REFRESH_TOKEN_TTL_SECONDS,
      sessionTtlSeconds: env.SESSION_TTL_SECONDS,
      passwordResetTtlSeconds: env.PASSWORD_RESET_TTL_SECONDS,
      emailVerificationTtlSeconds: env.EMAIL_VERIFICATION_TTL_SECONDS,
      invitationTtlSeconds: env.INVITATION_TTL_SECONDS,
      cookieDomain: env.COOKIE_DOMAIN,
      cookieSameSite: env.COOKIE_SAME_SITE,
      cookieSecure,
      ipHashSecret: env.IP_HASH_SECRET ?? jwtSecret,
      rateLimitTtlMs: env.AUTH_RATE_LIMIT_TTL_MS,
      rateLimitMax: env.AUTH_RATE_LIMIT_MAX,
    },
    configuredDependencies: {
      database: Boolean(env.DATABASE_URL),
      redis: Boolean(env.REDIS_URL),
      storage: Boolean(env.AWS_REGION && env.AWS_S3_BUCKET),
    },
  };
}
