import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type DependencyState, ERROR_CODES, type HealthStatusPayload } from '@dcam/contracts';
import type { AppConfig } from '../../config/configuration.js';
import { PrismaService } from '../../database/prisma.service.js';

@Injectable()
export class HealthService {
  constructor(
    private readonly configService: ConfigService,
    private readonly prismaService: PrismaService,
  ) {}

  async getHealthStatus(): Promise<HealthStatusPayload> {
    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    const appVersion = this.configService.get<string>('appVersion') ?? '0.1.0';

    const dbHealth = await this.prismaService.checkHealth();
    const databaseState: DependencyState = dbHealth.state;
    // Redis and S3 clients are not wired until Phases 3/6/7; report unconfigured honestly.
    const redisState: DependencyState = 'unconfigured';
    const storageState: DependencyState = 'unconfigured';

    return {
      status: databaseState === 'unavailable' ? 'degraded' : 'ok',
      service: 'dcam-api',
      version: appVersion,
      environment: nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Number(process.uptime().toFixed(3)),
      dependencies: {
        database: databaseState,
        redis: redisState,
        storage: storageState,
      },
    };
  }

  async getReadiness(): Promise<{ ready: true; databaseLatencyMs?: number }> {
    const dbHealth = await this.prismaService.checkHealth();
    if (dbHealth.state !== 'healthy') {
      throw new ServiceUnavailableException({
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message:
          dbHealth.state === 'unconfigured'
            ? 'Database is not configured.'
            : 'Database dependency is unavailable.',
      });
    }

    return {
      ready: true,
      databaseLatencyMs: dbHealth.latencyMs,
    };
  }
}
