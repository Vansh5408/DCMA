import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiErrorResponseSchema, HealthApiResponseSchema } from '@dcam/contracts';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/database/prisma.service.js';

describe('DCAM API Foundation (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    delete process.env['DATABASE_URL'];

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prismaService = app.get(PrismaService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns wrapped health envelope and security headers', async () => {
    const server = app.getHttpServer() as App;
    const response = await request(server)
      .get('/api/v1/health')
      .set('x-request-id', 'test-req-001')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('test-req-001');
    expect(response.headers['x-content-type-options']).toBe('nosniff');

    const parsed = HealthApiResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.data.status).toBe('ok');
      expect(parsed.data.data.dependencies.database).toBe('unconfigured');
      expect(parsed.data.data.dependencies.redis).toBe('unconfigured');
      expect(parsed.data.meta.requestId).toBe('test-req-001');
    }
  });

  it('GET /api/v1/health/ready returns 503 SERVICE_UNAVAILABLE when DB is unconfigured', async () => {
    const server = app.getHttpServer() as App;
    const response = await request(server).get('/api/v1/health/ready').expect(503);

    const parsed = ApiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(parsed.data.error.status).toBe(503);
    }
  });

  it('GET /api/v1/health reports degraded when database check returns unavailable', async () => {
    const spy = jest.spyOn(prismaService, 'checkHealth').mockResolvedValueOnce({
      state: 'unavailable',
      message: 'Database connectivity probe failed.',
    });

    const server = app.getHttpServer() as App;
    const response = await request(server).get('/api/v1/health').expect(200);
    const parsed = HealthApiResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.data.status).toBe('degraded');
      expect(parsed.data.data.dependencies.database).toBe('unavailable');
    }

    spy.mockRestore();
  });

  it('GET /api/v1/unknown returns standardized sanitized error envelope', async () => {
    const server = app.getHttpServer() as App;
    const response = await request(server).get('/api/v1/does-not-exist').expect(404);

    const parsed = ApiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe('NOT_FOUND');
      expect(parsed.data.error.status).toBe(404);
      expect(parsed.data.error.path).toBe('/api/v1/does-not-exist');
    }
  });
});
