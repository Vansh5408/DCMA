import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DatabaseConfig } from '../../config/configuration.js';
import { PrismaService } from '../prisma.service.js';

function createMockConfigService(database: DatabaseConfig): ConfigService {
  return {
    get: jest.fn((key: string) => (key === 'database' ? database : undefined)),
  } as unknown as ConfigService;
}

describe('PrismaService lifecycle & error handling', () => {
  it('handles unconfigured DATABASE_URL gracefully without opening connections', async () => {
    const service = new PrismaService(
      createMockConfigService({
        url: null,
        poolMax: 10,
        idleTimeoutMs: 30_000,
        connectionTimeoutMs: 1_000,
        sslMode: 'disable',
        strictStartup: false,
      }),
    );

    expect(service.isConfigured()).toBe(false);
    expect(() => service.ensureConfigured()).toThrow(ServiceUnavailableException);

    await expect(service.onModuleInit()).resolves.toBeUndefined();
    await expect(service.checkHealth()).resolves.toEqual({
      state: 'unconfigured',
      message: 'DATABASE_URL is not configured.',
    });
    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
  });

  it('reports unavailable safely when PostgreSQL is unreachable and strictStartup is false', async () => {
    const service = new PrismaService(
      createMockConfigService({
        url: 'postgresql://dcam_test:secret_pw@127.0.0.1:1/dcam_test',
        poolMax: 2,
        idleTimeoutMs: 1_000,
        connectionTimeoutMs: 500,
        sslMode: 'disable',
        strictStartup: false,
      }),
    );

    expect(service.isConfigured()).toBe(true);
    await expect(service.onModuleInit()).resolves.toBeUndefined();

    const health = await service.checkHealth();
    expect(health.state).toBe('unavailable');
    expect(health.message).not.toContain('secret_pw');

    await service.onModuleDestroy();
  });

  it('throws ServiceUnavailableException during strictStartup if database is unreachable', async () => {
    const service = new PrismaService(
      createMockConfigService({
        url: 'postgresql://dcam_test:secret_pw@127.0.0.1:1/dcam_test',
        poolMax: 2,
        idleTimeoutMs: 1_000,
        connectionTimeoutMs: 500,
        sslMode: 'disable',
        strictStartup: true,
      }),
    );

    await expect(service.onModuleInit()).rejects.toThrow(ServiceUnavailableException);
    await service.onModuleDestroy();
  });
});
