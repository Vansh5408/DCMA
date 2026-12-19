import type { ApiEnv } from './env.schema.js';

export interface DatabaseConfig {
  url: string | null;
  poolMax: number;
  idleTimeoutMs: number;
  connectionTimeoutMs: number;
  sslMode: 'disable' | 'require' | 'verify-full';
  strictStartup: boolean;
}

export interface AppConfig {
  nodeEnv: ApiEnv['NODE_ENV'];
  port: number;
  apiUrl: string;
  webUrl: string;
  corsOrigins: string[];
  logLevel: ApiEnv['LOG_LEVEL'];
  swaggerEnabled: boolean;
  appVersion: string;
  database: DatabaseConfig;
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

  return {
    nodeEnv: env.NODE_ENV,
    port: env.API_PORT,
    apiUrl: env.API_URL,
    webUrl: env.WEB_URL,
    corsOrigins,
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
    configuredDependencies: {
      database: Boolean(env.DATABASE_URL),
      redis: Boolean(env.REDIS_URL),
      storage: Boolean(env.AWS_REGION && env.AWS_S3_BUCKET),
    },
  };
}
