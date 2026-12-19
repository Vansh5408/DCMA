import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type DependencyState, ERROR_CODES } from '@dcam/contracts';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool, type PoolConfig } from 'pg';
import type { DatabaseConfig } from '../config/configuration.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { redactDatabaseUrl } from './database.utils.js';

export interface DatabaseHealthCheckResult {
  state: DependencyState;
  latencyMs?: number;
  message?: string;
}

function buildPoolConfig(dbConfig: DatabaseConfig): PoolConfig {
  const ssl =
    dbConfig.sslMode === 'disable'
      ? false
      : {
          rejectUnauthorized: dbConfig.sslMode === 'verify-full',
        };

  return {
    connectionString: dbConfig.url ?? undefined,
    max: dbConfig.poolMax,
    idleTimeoutMillis: dbConfig.idleTimeoutMs,
    connectionTimeoutMillis: dbConfig.connectionTimeoutMs,
    ssl,
  };
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool | null;
  private readonly configured: boolean;
  private readonly strictStartup: boolean;
  private readonly sanitizedUrl: string;

  constructor(configService: ConfigService) {
    const dbConfig: DatabaseConfig = configService.get<DatabaseConfig>('database') ?? {
      url: process.env['DATABASE_URL']?.trim() || null,
      poolMax: 10,
      idleTimeoutMs: 30_000,
      connectionTimeoutMs: 5_000,
      sslMode: 'disable',
      strictStartup: false,
    };

    const isConfigured = Boolean(dbConfig.url);
    // When DATABASE_URL is absent (e.g., Phase 1 health checks or tests without DB),
    // pg.Pool is created with an inert local address and NEVER connected.
    const pool = isConfigured
      ? new Pool(buildPoolConfig(dbConfig))
      : new Pool({
          host: '127.0.0.1',
          port: 1,
          database: 'unconfigured',
          user: 'unconfigured',
          connectionTimeoutMillis: 100,
          max: 1,
        });

    const adapter = new PrismaPg(pool);
    super({ adapter });

    this.pool = isConfigured ? pool : null;
    this.configured = isConfigured;
    this.strictStartup = dbConfig.strictStartup;
    this.sanitizedUrl = dbConfig.url ? redactDatabaseUrl(dbConfig.url) : 'unconfigured';

    pool.on('error', (error) => {
      this.logger.error(
        `Unexpected idle PostgreSQL pool error (${this.sanitizedUrl}): ${error.message}`,
      );
    });
  }

  isConfigured(): boolean {
    return this.configured;
  }

  ensureConfigured(): void {
    if (!this.configured || !this.pool) {
      throw new ServiceUnavailableException({
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Database is not configured.',
      });
    }
  }

  async onModuleInit(): Promise<void> {
    if (!this.configured || !this.pool) {
      this.logger.warn(
        'DATABASE_URL is not configured; skipping PostgreSQL pool connection at startup.',
      );
      return;
    }

    try {
      await this.$connect();
      await this.pool.query('SELECT 1');
      this.logger.log(`PostgreSQL connection pool initialized (${this.sanitizedUrl}).`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown connection error';
      this.logger.error(`PostgreSQL startup check failed (${this.sanitizedUrl}): ${reason}`);
      if (this.strictStartup) {
        throw new ServiceUnavailableException({
          code: ERROR_CODES.SERVICE_UNAVAILABLE,
          message: 'Database is unavailable during strict startup.',
        });
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.configured || !this.pool) {
      return;
    }

    try {
      await this.$disconnect();
    } finally {
      await this.pool.end();
      this.logger.log('PostgreSQL connection pool closed cleanly.');
    }
  }

  async checkHealth(): Promise<DatabaseHealthCheckResult> {
    if (!this.configured || !this.pool) {
      return {
        state: 'unconfigured',
        message: 'DATABASE_URL is not configured.',
      };
    }

    const startedAt = performance.now();
    try {
      await this.pool.query('SELECT 1');
      return {
        state: 'healthy',
        latencyMs: Number((performance.now() - startedAt).toFixed(2)),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown database probe error';
      this.logger.warn(`PostgreSQL health probe failed (${this.sanitizedUrl}): ${reason}`);
      return {
        state: 'unavailable',
        message: 'Database connectivity probe failed.',
      };
    }
  }
}
