import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { HealthStatusPayloadSchema } from '@dcam/contracts';
import type { PrismaService } from '../../../database/prisma.service.js';
import { HealthService } from '../health.service.js';

function createMockConfig(): ConfigService {
  return {
    get: jest.fn((key: string) => {
      if (key === 'nodeEnv') return 'test';
      if (key === 'appVersion') return '0.1.0';
      return undefined;
    }),
  } as unknown as ConfigService;
}

describe('HealthService', () => {
  it('returns ok and reports unconfigured database when DATABASE_URL is absent', async () => {
    const mockPrisma = {
      checkHealth: jest.fn().mockResolvedValue({ state: 'unconfigured' }),
    } as unknown as PrismaService;

    const service = new HealthService(createMockConfig(), mockPrisma);
    const result = await service.getHealthStatus();

    expect(result.status).toBe('ok');
    expect(result.dependencies.database).toBe('unconfigured');
    expect(HealthStatusPayloadSchema.safeParse(result).success).toBe(true);
    await expect(service.getReadiness()).rejects.toThrow(ServiceUnavailableException);
  });

  it('returns ok and ready=true when PostgreSQL responds healthy', async () => {
    const mockPrisma = {
      checkHealth: jest.fn().mockResolvedValue({ state: 'healthy', latencyMs: 1.8 }),
    } as unknown as PrismaService;

    const service = new HealthService(createMockConfig(), mockPrisma);
    const result = await service.getHealthStatus();

    expect(result.status).toBe('ok');
    expect(result.dependencies.database).toBe('healthy');
    await expect(service.getReadiness()).resolves.toEqual({
      ready: true,
      databaseLatencyMs: 1.8,
    });
  });

  it('returns degraded and rejects readiness when PostgreSQL is unavailable', async () => {
    const mockPrisma = {
      checkHealth: jest.fn().mockResolvedValue({
        state: 'unavailable',
        message: 'Database connectivity probe failed.',
      }),
    } as unknown as PrismaService;

    const service = new HealthService(createMockConfig(), mockPrisma);
    const result = await service.getHealthStatus();

    expect(result.status).toBe('degraded');
    expect(result.dependencies.database).toBe('unavailable');
    await expect(service.getReadiness()).rejects.toThrow(ServiceUnavailableException);
  });
});
